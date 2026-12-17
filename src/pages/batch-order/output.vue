<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <text class="section">产出登记</text>
      <text class="hint">{{ order.batchNo }} · {{ step.name }}。这一次只登记当前这一条，登记过的还可以再登。</text>
    </view>
    <view v-if="!visibleOutputs.length" class="card">
      <text class="hint">请从本步产出列表点登记进入。</text>
    </view>
    <view v-for="output in visibleOutputs" :key="output.id" class="card">
      <text class="name">{{ roleText(output.role) }} · {{ output.itemName }}</text>
      <text class="hint">预期 {{ expectedText(output) }}<text v-if="output.destination"> · 计划 {{ output.destination }}</text></text>
      <text v-if="postingsOf(output).length" class="posted-total">累计已产 {{ postedQtyText(output) }}</text>
      <text v-for="(row, index) in postingsOf(output)" :key="row.batchId || index" class="hint">
        第 {{ index + 1 }} 次 {{ row.qty }} {{ output.unit || '' }} · {{ wayText(row) }}
      </text>

      <text class="field-label">处理方式</text>
      <view class="chips">
        <view
          v-for="opt in dispositionOptions(output)"
          :key="opt.value"
          class="chip"
          :class="{ active: draftOf(output).disposition === opt.value }"
          @tap="setDisposition(output, opt.value)"
        >
          {{ opt.label }}
        </view>
      </view>

      <text class="field-label">位置</text>
      <view v-if="!placesOf(output).length" class="hint">没有可选的{{ placeHint(draftOf(output).disposition) }}</view>
      <view v-else class="chips">
        <view
          v-for="place in placesOf(output)"
          :key="place.id"
          class="chip"
          :class="{ active: draftOf(output).locationId === place.id }"
          @tap="draftOf(output).locationId = place.id"
        >
          {{ place.name }}
        </view>
      </view>

      <text class="field-label">实际产出</text>
      <input v-model="draftOf(output).qty" class="input" type="digit" placeholder="本次实产" />

      <text class="field-label">有效含量 (%)</text>
      <input
        v-model="draftOf(output).content"
        class="input"
        type="digit"
        placeholder="选填，可后补或等产出化验回填"
      />

      <text class="field-label">门禁</text>
      <text v-if="!draftOf(output).startAssay" class="hint">—</text>
      <text v-else-if="output.assayLocked" class="hint">{{ draftOf(output).assayHardGate ? '硬门禁' : '记录' }}</text>
      <view v-else class="chips">
        <view class="chip" :class="{ active: draftOf(output).assayHardGate }" @tap="draftOf(output).assayHardGate = true">硬门禁</view>
        <view class="chip" :class="{ active: !draftOf(output).assayHardGate }" @tap="draftOf(output).assayHardGate = false">记录</view>
      </view>

      <view class="assay-row" @tap="toggleAssay(output)">
        <view class="check" :class="{ on: draftOf(output).startAssay, locked: output.assayLocked }">{{ draftOf(output).startAssay ? '✓' : '' }}</view>
        <view class="assay-copy">
          <text class="assay-title">{{ output.assayLocked ? '配方必检' : '发起化验' }}</text>
          <text class="hint">勾选后生成成品检，同物料同阶段默认复用已有检单。硬门禁不挡登记；未合格前不能开下游（废弃本来就不能开）。</text>
        </view>
      </view>
      <view
        v-if="draftOf(output).startAssay && hasExistingAssay(output)"
        class="assay-row"
        @tap="draftOf(output).forceNew = !draftOf(output).forceNew"
      >
        <view class="check" :class="{ on: draftOf(output).forceNew }">{{ draftOf(output).forceNew ? '✓' : '' }}</view>
        <text class="assay-title">强制新建</text>
      </view>
      <text v-if="hasCompletedAssay(output) && !draftOf(output).startAssay" class="hint">已有完成检单，可不发起</text>

      <template v-if="!order.productionRouteId">
        <text class="field-label">可否开下游</text>
        <text class="hint">{{ spawnOf(output).preview }}。登记只过账，开下游在下方已登记明细里做，可多笔合批。</text>
      </template>
    </view>

    <view v-if="postedRows.length" class="card">
      <view class="section-row">
        <text class="section">本步已登记</text>
        <text v-if="!order.productionRouteId && selectedRows.length" class="section-link" @tap="openSpawn(selectedRows)">
          {{ selectedRows.length > 1 ? `合并开下游 (${selectedRows.length})` : '开下游' }}
        </text>
      </view>
      <view v-for="row in postedRows" :key="row.batchId" class="posted-row">
        <view class="assay-row" @tap="toggleSelect(row)">
          <view v-if="row.canSpawn" class="check" :class="{ on: selectedIds.includes(row.batchId) }">
            {{ selectedIds.includes(row.batchId) ? '✓' : '' }}
          </view>
          <view class="assay-copy">
            <text class="assay-title">{{ row.batchNo }} · {{ row.qty }} {{ row.unit || '' }}</text>
            <text class="hint">{{ wayText(row) }}</text>
            <text v-if="row.branchBatchNo" class="hint">下游 {{ row.branchBatchNo }}</text>
            <text v-else-if="row.reason && !order.productionRouteId" class="hint">{{ row.reason }}</text>
          </view>
        </view>
        <text v-if="!order.productionRouteId && row.canSpawn" class="section-link" @tap="openSpawn([row])">开下游</text>
      </view>
    </view>

    <button v-if="visibleOutputs.length" class="btn" :disabled="saving" @tap="submit">确认登记</button>
    <SpawnDownstreamSheet
      :open="spawnOpen"
      :order-id="orderId"
      :records="spawnRecords"
      :choices="spawnChoices"
      @close="spawnOpen = false"
      @done="onSpawned"
    />
  </view>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import SpawnDownstreamSheet from '@/components/SpawnDownstreamSheet.vue'
import { getOrder, listOutputLocations, outputSpawnView, postedSpawnState, postOutput } from '@/store/batchOrderStore'
import { getQcById } from '@/utils/qcTaskBridge'
import { canMergeSpawnOutputs, intersectDownstreamFormulaIds } from '@/utils/downstreamSpawn'
import {
  defaultOutputDisposition,
  defaultOutputLocation,
  isStockOutputDisposition,
  OUTPUT_DISPOSITION_LABEL,
  outputDispositionOptions,
  outputExpectedQty,
} from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const outputId = ref('')
const order = ref(null)
const draft = reactive({})
const saving = ref(false)
const selectedIds = ref([])
const spawnOpen = ref(false)
const spawnRecords = ref([])

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)
const visibleOutputs = computed(() => {
  const list = step.value?.outputs || []
  if (!outputId.value) return []
  return list.filter((row) => row.id === outputId.value)
})

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  outputId.value = query.outputId || ''
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  order.value = getOrder(orderId.value)
  visibleOutputs.value.forEach((output) => {
    if (draft[output.id]) return
    const spawn = outputSpawnView(output)
    const disposition = defaultOutputDisposition(output.role, output.itemName, {
      ...output,
      downstreamSpawnEnabled: spawn.enabled,
      downstreamFormulaIds: (spawn.choices || []).map((c) => c.id),
    })
    const locked = Boolean(output.assayLocked) || (output.assayScopes || []).includes('成品检')
    const completed = completedAssay(output)
    const places = listOutputLocations(disposition)
    draft[output.id] = {
      // 与 Web 一致：本次实产默认空，须现场填写
      qty: '',
      disposition,
      locationId: defaultOutputLocation(places, {
        disposition,
        role: output.role,
        itemName: output.itemName,
      }),
      content: completed.content || '',
      startAssay: locked,
      assayHardGate: locked ? output.assayHardGate !== false : true,
      forceNew: false,
    }
  })
})

function draftOf(output) {
  return (
    draft[output.id] || {
      qty: '',
      disposition: '',
      locationId: '',
      startAssay: false,
      assayHardGate: true,
    }
  )
}

function spawnOf(output) {
  return outputSpawnView(output, draftOf(output).disposition)
}

const postedRows = computed(() =>
  (order.value?.outputsPosted || [])
    .filter((row) => Number(row.stepNo) === Number(stepNo.value) && row.outputId === outputId.value)
    .map((row) => {
      const state = postedSpawnState(order.value, row)
      return { ...row, canSpawn: state.canSpawn, reason: state.reason }
    }),
)
const selectedRows = computed(() => postedRows.value.filter((row) => selectedIds.value.includes(row.batchId) && row.canSpawn))
const spawnChoices = computed(() => {
  const ids = intersectDownstreamFormulaIds(spawnRecords.value)
  return ids
    .map((id) => outputSpawnView({ downstreamSpawnEnabled: true, downstreamFormulaIds: [id] }).choices[0])
    .filter(Boolean)
})

function postingsOf(output) {
  return (order.value?.outputsPosted || []).filter((row) => row.outputId === output.id)
}

function postedQty(output) {
  return postingsOf(output).reduce((sum, row) => sum + (Number(row.qty) || 0), 0)
}

function postedQtyText(output) {
  return `${postedQty(output)} ${output.unit || ''}`
}

function wayText(row) {
  const way = OUTPUT_DISPOSITION_LABEL[row.disposition] || '已登记'
  return row.locationName ? `${way} · ${row.locationName}` : way
}

function roleText(role) {
  return { main: '主产品', co: '联产品', by: '副产品', recycle: '回收料', waste: '废弃物' }[role] || '产出'
}

function dispositionOptions(output) {
  return outputDispositionOptions(output)
}

function assayRecords(output) {
  return (order.value?.outputQcRecords || []).filter((row) => {
    if (output.itemId && row.itemId && row.itemId !== output.itemId) return false
    if (output.role && row.role && row.role !== output.role) return false
    if (Number(row.stepNo) !== Number(stepNo.value)) return false
    const task = row.taskId ? getQcById(row.taskId) : null
    return task?.qcStatus !== '已终止'
  })
}

function hasExistingAssay(output) {
  return assayRecords(output).length > 0
}

function completedAssay(output) {
  const rows = assayRecords(output)
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const task = rows[i].taskId ? getQcById(rows[i].taskId) : null
    if ((task?.qcStatus || rows[i].qcStatus) !== '已完成') continue
    const values = task?.lineItems?.[0]?.fieldValues || []
    const hit = values.find((item) => {
      const code = String(item.fieldCode || '')
      if (!code || code.startsWith('QC_')) return false
      return Number(item.value) > 0
    })
    return { done: true, content: hit ? String(hit.value) : '' }
  }
  return { done: false, content: '' }
}

function hasCompletedAssay(output) {
  return completedAssay(output).done
}

function toggleAssay(output) {
  if (output.assayLocked || (output.assayScopes || []).includes('成品检')) return
  const row = draftOf(output)
  row.startAssay = !row.startAssay
  if (!row.startAssay) row.forceNew = false
  else if (row.assayHardGate == null) row.assayHardGate = true
}

function toggleSelect(row) {
  if (!row.canSpawn) return
  if (selectedIds.value.includes(row.batchId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== row.batchId)
    return
  }
  selectedIds.value = [...selectedIds.value, row.batchId]
}

function openSpawn(rows) {
  const list = (rows || []).filter((row) => row.canSpawn)
  if (!list.length) return
  if (!canMergeSpawnOutputs(list)) {
    uni.showToast({ title: '只能合并同一物料且下游配方有交集的产出', icon: 'none' })
    return
  }
  spawnRecords.value = list
  spawnOpen.value = true
}

function onSpawned() {
  selectedIds.value = []
  order.value = getOrder(orderId.value)
}

function placesOf(output) {
  return listOutputLocations(draftOf(output).disposition)
}

function placeHint(disposition) {
  if (disposition === 'hold_feed') return '下游待投位置'
  if (disposition === 'tank') return '储罐'
  if (disposition === 'warehouse') return '仓库'
  if (disposition === 'reuse') return '回流位置'
  return '位置'
}

function setDisposition(output, value) {
  const row = draftOf(output)
  row.disposition = value
  const places = listOutputLocations(value)
  if (!places.some((placeRow) => placeRow.id === row.locationId)) {
    row.locationId = defaultOutputLocation(places, {
      disposition: value,
      role: output.role,
      itemName: output.itemName,
    })
  }
}

function expectedText(output) {
  const qty = outputExpectedQty(output, order.value)
  if (qty == null) return '待确认数量'
  return `${qty} ${output.unit}`
}

function submit() {
  if (saving.value) return
  saving.value = true
  try {
    const user = getUser()
    if (!orderVisibleToUser(order.value, user) || !canOperateStep(step.value, user)) {
      throw new Error('非本岗阶段，不可产出过账')
    }
    const rows = visibleOutputs.value.map((output) => ({
      outputId: output.id,
      qty: draftOf(output).qty,
      disposition: draftOf(output).disposition,
      locationId: draftOf(output).locationId,
      content: draftOf(output).content,
      startAssay: draftOf(output).startAssay,
      assayHardGate: draftOf(output).assayHardGate,
      forceNew: draftOf(output).forceNew,
    }))
    if (!rows.length) throw new Error('请从本步选择要登记的产出')
    const result = postOutput(orderId.value, stepNo.value, rows, user?.displayName || '')
    if (result.qcNotes?.length) {
      uni.showToast({ title: result.qcNotes[0], icon: 'none', duration: 2500 })
      setTimeout(() => uni.navigateBack(), 800)
      return
    }
    const stock = rows.filter((row) => isStockOutputDisposition(row.disposition)).length
    const linked = result.linked || []
    const title = result.qcNotes?.length
      ? result.qcNotes[0]
      : linked.length
        ? `已登记，${linked[0]}`
        : stock === rows.length
          ? '产出已入库'
          : '产出已登记'
    uni.showToast({
      title,
      icon: result.qcNotes?.length ? 'none' : 'success',
    })
    setTimeout(() => uni.navigateBack(), 400)
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  } finally {
    setTimeout(() => {
      saving.value = false
    }, 400)
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
  padding-bottom: 48rpx;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card.skipped {
  opacity: 0.55;
}

.section,
.name {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
}

.section-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-link {
  color: $primary;
  font-size: 26rpx;
}

.posted-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 16rpx;
}

.check.locked {
  opacity: 0.7;
}

.include-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.include-row .name {
  flex: 1;
}

.include-label {
  color: $text-secondary;
  font-size: 24rpx;
}

.hint,
.field-label {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.posted-total {
  display: inline-block;
  margin-top: 8rpx;
  padding: 4rpx 16rpx;
  border-radius: 999rpx;
  background: $primary-light;
  color: $primary;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.6;
}

.field-label {
  margin-top: 20rpx;
  color: $text-primary;
  font-size: 26rpx;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 12rpx;
}

.chip {
  padding: 10rpx 20rpx;
  border-radius: 999rpx;
  background: $bg-page;
  color: $text-primary;
  font-size: 24rpx;
}

.chip.active {
  background: rgba(48, 112, 104, 0.12);
  color: $primary;
  font-weight: 600;
}

.assay-row {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
  margin-top: 20rpx;
}

.check {
  width: 36rpx;
  height: 36rpx;
  margin-top: 4rpx;
  border: 2rpx solid #c9cdd4;
  border-radius: 8rpx;
  text-align: center;
  line-height: 32rpx;
  font-size: 24rpx;
  color: #fff;
  flex-shrink: 0;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.assay-copy {
  flex: 1;
}

.assay-title {
  display: block;
  font-size: 28rpx;
  color: $text-primary;
}

.input {
  margin-top: 12rpx;
  height: 72rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.btn {
  background: $primary;
  color: #fff;
  font-size: 28rpx;
}
</style>
