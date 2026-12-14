<template>
  <view v-if="order" class="page">
    <view class="card">
      <view class="card-head">
        <text class="no">{{ order.batchNo }}</text>
        <StatusTag :text="statusText" />
      </view>
      <view class="row"><text class="label">产品</text><text class="val">{{ order.productName }}</text></view>
      <view class="row"><text class="label">产品编码</text><text class="val">{{ order.productCode || '—' }}</text></view>
      <view class="row"><text class="label">工作中心</text><text class="val">{{ order.workCenter || '—' }}</text></view>
      <view class="row"><text class="label">数量</text><text class="val">{{ qtyText }}</text></view>
      <view v-if="order.tankName" class="row"><text class="label">反应槽</text><text class="val">{{ order.tankName }}</text></view>
      <view v-if="order.feedPlanText" class="row"><text class="label">投料计划</text><text class="val">{{ order.feedPlanText }}</text></view>
      <view class="row"><text class="label">来源</text><text class="val">{{ order.sourceLabel || '—' }}</text></view>
      <view v-if="order.parentOrderId" class="row">
        <text class="label">上游指令</text>
        <text class="val link" @tap="openDownstream(order.parentOrderId)">{{ order.parentBatchNo || '查看' }}</text>
      </view>
    </view>

    <view v-if="order.status === 'pending_release'" class="banner">下发、作废留在 Web。下发后才能在这里执行。</view>
    <view v-if="denied" class="banner">本指令不在您的岗位/工作中心范围内。</view>

    <view class="card">
      <text class="section">投入产出</text>
      <view class="row"><text class="label">目标投料</text><text class="val">{{ balance.targetFeed }}</text></view>
      <view class="row"><text class="label">实投</text><text class="val">{{ balance.actualFeed }}</text></view>
      <view class="row"><text class="label">目标产出</text><text class="val">{{ balance.targetOutput }}</text></view>
      <view class="row"><text class="label">实产</text><text class="val">{{ balance.actualOutput }}</text></view>
      <view class="row"><text class="label">产出投入比</text><text class="val">{{ balance.ratio }}</text></view>
      <view class="row"><text class="label">得率差</text><text class="val">{{ balance.yieldGap }}</text></view>
      <text class="hint">产出投入比 = 主产实产 ÷ 同单位实投。得率差 = 主产实产 − 主产目标。没有主产时按本单单位的产出计算。</text>
    </view>

    <view v-if="spawnedOrders.length || pendingSpawnRows.length" class="card">
      <view class="section-row">
        <text class="section">下游指令</text>
        <text v-if="pendingSpawnRows.length" class="link" @tap="goSpawnPage">去开下游</text>
      </view>
      <view
        v-for="item in spawnedOrders"
        :key="item.id"
        class="child-card"
        @tap="openDownstream(item.id)"
      >
        <view class="step-head">
          <text class="step-name">{{ item.batchNo }}</text>
          <text class="step-state">{{ item.statusText }}</text>
        </view>
        <text class="hint">{{ item.productName }} · {{ item.qtyText }}</text>
        <text class="hint">{{ item.formulaName }}</text>
        <text class="hint">来自 {{ item.fromText }}</text>
        <text class="link">查看这条指令</text>
      </view>
      <view v-if="selectedSpawnRows.length > 1" class="section-row">
        <text class="hint">已选 {{ selectedSpawnRows.length }} 笔同物料可合批</text>
        <text class="link" @tap="openSpawn(selectedSpawnRows)">合并开下游</text>
      </view>
      <view v-for="row in pendingSpawnRows" :key="row.batchId" class="downstream-row">
        <view class="step-head">
          <text class="step-name">{{ row.itemName }} 可开 {{ row.remainQty }} {{ row.unit || '' }}</text>
          <text v-if="row.canSpawn" class="link" @tap="toggleSpawn(row)">{{ selectedSpawnIds.includes(row.batchId) ? '取消' : '选择' }}</text>
        </view>
        <text class="hint">产出批 {{ row.batchNo || '—' }}{{ row.canSpawn ? '，可开下游' : `，${row.reason}` }}</text>
        <button v-if="row.canSpawn" class="btn" @tap="openSpawn([row])">开下游指令</button>
      </view>
    </view>
    <SpawnDownstreamSheet
      :open="spawnOpen"
      :order-id="orderId"
      :records="spawnRecords"
      :choices="spawnChoices"
      @close="spawnOpen = false"
      @done="reload"
    />

    <view v-if="canConfirmQty" class="card">
      <text class="section">确认下达数量</text>
      <text class="hint">罐容 {{ order.tankCapacity }} {{ order.tankUnit }}，运行上限 {{ order.tankOperating }} {{ order.tankUnit }}。未确认前，固定量和配比显示待确认。</text>
      <input v-model="qtyInput" class="input" type="digit" placeholder="请输入本槽数量" />
      <button class="btn" @tap="saveQty">确认数量</button>
    </view>

    <view class="card">
      <text class="section">步骤</text>
      <view
        v-for="step in order.steps"
        :key="step.stepNo"
        class="step"
        :class="{ locked: !stepOperable(step) }"
        @tap="openStep(step)"
      >
        <view class="step-head">
          <text class="step-name">{{ step.stepNo }}. {{ step.name }}</text>
          <text class="step-state">{{ stepState(step) }}</text>
        </view>
        <text class="step-meta">{{ gateText(step) }} · {{ positionText(step) }}</text>
        <text v-if="!stepOperable(step)" class="step-meta lock-tip">非本岗，仅可查看进度</text>
        <text v-if="stepBlocker(step)" class="step-blocker">{{ stepBlocker(step) }}</text>
      </view>
    </view>

    <view class="card">
      <view class="section-row">
        <text class="section">投料流水</text>
        <text v-if="feedGroups.length" class="section-link" @tap="feedLogCollapsed = !feedLogCollapsed">
          {{ feedLogCollapsed ? '展开 ▾' : '收起 ▴' }}
        </text>
      </view>
      <text v-if="!feedGroups.length" class="hint">暂无投料过账</text>
      <template v-else-if="!feedLogCollapsed">
        <view v-for="group in feedGroups" :key="group.stepNo" class="feed-group">
          <text class="feed-group-title">
            {{ group.stepNo }}. {{ group.stepName }}（{{ group.rows.length }}）
          </text>
          <view v-for="row in group.rows" :key="row.id" class="feed-item">
            <text class="feed-main">
              #{{ row.seq }} {{ row.itemName || '—' }} {{ row.qtyText }}
              <text v-if="row.unplannedLabel"> · {{ row.unplannedLabel }}</text>
            </text>
            <text class="hint">
              {{ row.batchNo }} · {{ row.sourceLabel }} · {{ row.deductLabel }}
              <text v-if="row.locationText !== '—'"> · {{ row.locationText }}</text>
            </text>
            <text class="hint">
              {{ row.at }}
              <text v-if="row.operator"> · {{ row.operator }}</text>
              · 含量 {{ row.contentText }}
            </text>
          </view>
        </view>
      </template>
    </view>

    <view v-if="order.status === 'running' && !denied" class="card">
      <text class="section">完成指令</text>
      <text class="hint">{{ completeHint }}</text>
      <button
        v-if="canSeeAll"
        class="btn"
        :disabled="completeHint !== '可以完成'"
        @tap="finish"
      >
        完成指令
      </button>
    </view>
  </view>
  <view v-else class="page"><view class="empty">未找到批次指令</view></view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import SpawnDownstreamSheet from '@/components/SpawnDownstreamSheet.vue'
import { completeOrder, confirmChargeQty, getOrder, getVisibleOrder, outputSpawnView, postedSpawnState } from '@/store/batchOrderStore'
import { canMergeSpawnOutputs, intersectDownstreamFormulaIds, outputDownstreamRemainQty } from '@/utils/downstreamSpawn'
import {
  ORDER_STATUS_LABEL,
  completionErrors,
  gateLabel,
  isStepConfirmed,
  listFeedPostings,
  outputExpectedQty,
  referenceQty,
  round3,
  stepWorkBlockers,
} from '@/utils/batchExecution'
import { isBatchStepSequential } from '@/store/batchOrderStore'
import { canOperateStep, canSeeAllOrders, orderVisibleToUser, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const order = ref(null)
const denied = ref(false)
const qtyInput = ref('')
const user = ref(getUser())
const feedLogCollapsed = ref(false)
const selectedSpawnIds = ref([])
const spawnOpen = ref(false)
const spawnRecords = ref([])

const statusText = computed(() => ORDER_STATUS_LABEL[order.value?.status] || '')
const qtyText = computed(() => {
  const row = order.value
  if (!row) return '—'
  if (!row.qtyConfirmed || row.qty == null) return '待确认'
  return `${row.qty} ${row.unit}`
})
function addQty(map, qty, unit) {
  const n = Number(qty)
  if (!Number.isFinite(n)) return
  const key = unit || ''
  map.set(key, round3((map.get(key) || 0) + n))
}

function formatQtyMap(map) {
  const rows = [...map.entries()].filter(([, qty]) => qty != null)
  if (!rows.length) return '—'
  return rows.map(([unit, qty]) => `${qty}${unit ? ` ${unit}` : ''}`).join(' + ')
}

function formatGap(map) {
  const rows = [...map.entries()]
  if (!rows.length) return '—'
  return rows
    .map(([unit, qty]) => {
      const text = qty > 0 ? `+${qty}` : String(qty)
      return `${text}${unit ? ` ${unit}` : ''}`
    })
    .join(' + ')
}

const balance = computed(() => {
  const row = order.value
  const empty = {
    targetFeed: '—',
    actualFeed: '—',
    targetOutput: '—',
    actualOutput: '—',
    ratio: '—',
    yieldGap: '—',
  }
  if (!row) return empty
  const targetFeed = new Map()
  let feedPending = false
  ;(row.feedLines || []).forEach((line) => {
    if (line.unplanned || line.calcMode === 'assay') return
    const qty = referenceQty(line, row)
    if (qty == null) {
      feedPending = true
      return
    }
    addQty(targetFeed, qty, line.unit || row.unit || '')
  })
  const actualFeed = new Map()
  ;(row.feeds || []).forEach((feed) => addQty(actualFeed, feed.actualQty, feed.unit || row.unit || ''))

  const outputs = (row.steps || []).flatMap((step) => step.outputs || [])
  const mains = outputs.filter((output) => output.role === 'main')
  const yieldOutputs = mains.length
    ? mains
    : outputs.filter((output) => (output.unit || row.unit || '') === (row.unit || ''))
  const yieldIds = new Set((yieldOutputs.length ? yieldOutputs : outputs).map((output) => output.id))
  const targetOutput = new Map()
  let outputPending = false
  outputs.forEach((output) => {
    const qty = outputExpectedQty(output, row)
    if (qty == null) {
      outputPending = true
      return
    }
    addQty(targetOutput, qty, output.unit || row.unit || '')
  })
  const actualOutput = new Map()
  ;(row.outputsPosted || []).forEach((posted) => addQty(actualOutput, posted.qty, posted.unit || row.unit || ''))

  const yieldTarget = new Map()
  const yieldActual = new Map()
  ;(yieldOutputs.length ? yieldOutputs : outputs).forEach((output) => {
    const qty = outputExpectedQty(output, row)
    if (qty == null) return
    addQty(yieldTarget, qty, output.unit || row.unit || '')
  })
  ;(row.outputsPosted || []).forEach((posted) => {
    if (!yieldIds.has(posted.outputId)) return
    addQty(yieldActual, posted.qty, posted.unit || row.unit || '')
  })
  const gap = new Map()
  const units = new Set([...yieldTarget.keys(), ...yieldActual.keys()])
  units.forEach((unit) => {
    if (!yieldTarget.has(unit)) return
    gap.set(unit, round3((yieldActual.get(unit) || 0) - yieldTarget.get(unit)))
  })

  let ratio = '—'
  if (gap.size === 1) {
    const [unit] = gap.keys()
    const produced = yieldActual.get(unit) || 0
    const fed = actualFeed.get(unit) || 0
    if (produced > 0 && fed > 0) ratio = String(round3(produced / fed))
  }

  return {
    targetFeed: targetFeed.size ? formatQtyMap(targetFeed) : feedPending ? '待确认' : '—',
    actualFeed: formatQtyMap(actualFeed),
    targetOutput: targetOutput.size ? formatQtyMap(targetOutput) : outputPending ? '待确认' : '—',
    actualOutput: formatQtyMap(actualOutput),
    ratio,
    yieldGap: formatGap(gap),
  }
})

const feedGroups = computed(() => {
  const rows = listFeedPostings(order.value)
  if (!rows.length) return []
  const stepName = (stepNo) =>
    order.value?.steps?.find((step) => step.stepNo === Number(stepNo))?.name || `步骤${stepNo}`
  const map = new Map()
  rows.forEach((row) => {
    const key = Number(row.stepNo) || 0
    if (!map.has(key)) {
      map.set(key, { stepNo: key, stepName: stepName(key), rows: [] })
    }
    map.get(key).rows.push(row)
  })
  return [...map.values()]
    .sort((a, b) => a.stepNo - b.stepNo)
    .map((group) => ({
      ...group,
      rows: group.rows.map((row, index) => ({ ...row, seq: index + 1 })),
    }))
})
const canConfirmQty = computed(() => {
  if (!order.value || denied.value) return false
  if (!(order.value.status === 'running' && order.value.sizing === 'charge' && !order.value.qtyConfirmed)) {
    return false
  }
  const first = order.value.steps?.[0]
  return first ? canOperateStep(first, user.value) : canSeeAllOrders(user.value)
})
const canSeeAll = computed(() => canSeeAllOrders(user.value))
const downstreamRows = computed(() =>
  (order.value?.outputsPosted || [])
    .filter((row) => row.downstreamSpawnEnabled || row.branchOrderId)
    .map((row) => ({
      ...row,
      canSpawn: postedSpawnState(order.value, row).canSpawn,
      reason: postedSpawnState(order.value, row).reason,
      choices: outputSpawnView(row).choices,
    })),
)
const spawnedOrders = computed(() => {
  const map = new Map()
  downstreamRows.value.forEach((row) => {
    const allocations = Array.isArray(row.downstreamAllocations) && row.downstreamAllocations.length
      ? row.downstreamAllocations
      : row.branchOrderId
        ? [{ orderId: row.branchOrderId, batchNo: row.branchBatchNo, qty: row.qty }]
        : []
    allocations.forEach((item) => {
      const from = `${row.itemName || '产出'} · ${row.batchNo || '—'}`
      const prev = map.get(item.orderId)
      if (prev) {
        prev.fromText = `${prev.fromText}；${from}`
        return
      }
      const child = getOrder(item.orderId)
      map.set(item.orderId, {
        id: item.orderId,
        batchNo: child?.batchNo || item.batchNo || '—',
        statusText: ORDER_STATUS_LABEL[child?.status] || '待下发',
        productName: child?.productName || '—',
        qtyText: child?.qty != null ? `${child.qty} ${child.unit || ''}`.trim() : `${item.qty || row.qty} ${row.unit || ''}`.trim(),
        formulaName: child?.formulaName || row.branchFormulaName || '—',
        fromText: from,
      })
    })
  })
  return [...map.values()]
})
const pendingSpawnRows = computed(() =>
  downstreamRows.value
    .filter((row) => row.canSpawn)
    .map((row) => ({ ...row, remainQty: outputDownstreamRemainQty(row) })),
)
const selectedSpawnRows = computed(() =>
  pendingSpawnRows.value.filter((row) => selectedSpawnIds.value.includes(row.batchId) && row.canSpawn),
)
const spawnChoices = computed(() => {
  const ids = intersectDownstreamFormulaIds(spawnRecords.value)
  return ids
    .map((id) => outputSpawnView({ downstreamSpawnEnabled: true, downstreamFormulaIds: [id] }).choices[0])
    .filter(Boolean)
})
const completeHint = computed(() => {
  if (!order.value) return ''
  if (!canSeeAll.value) return '完成指令请由班长/管理员在 Web 或全权限账号操作'
  const errors = completionErrors(order.value)
  return errors[0] || '可以完成'
})

onLoad((query) => {
  orderId.value = query.id || ''
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  user.value = getUser()
  const raw = getOrder(orderId.value)
  denied.value = Boolean(
    raw &&
      !orderVisibleToUser(raw, user.value, {
        sequential: isBatchStepSequential(),
        isStepConfirmed,
      }),
  )
  order.value = denied.value ? raw : getVisibleOrder(orderId.value, user.value) || raw
})

function stepOperable(step) {
  if (denied.value) return false
  return canOperateStep(step, user.value)
}

function stepBlocker(step) {
  if (!order.value || denied.value) return ''
  if (order.value.status !== 'running') return ''
  if (isStepConfirmed(order.value, step.stepNo)) return ''
  if (!stepOperable(step)) return ''
  const current = (order.value.steps || []).find((row) => !isStepConfirmed(order.value, row.stepNo))
  if (current?.stepNo !== step.stepNo) return ''
  const blockers = stepWorkBlockers(order.value, step)
  return blockers[0] || ''
}

function stepState(step) {
  if (isStepConfirmed(order.value, step.stepNo)) return '已确认'
  const current = (order.value.steps || []).find((row) => !isStepConfirmed(order.value, row.stepNo))
  return current?.stepNo === step.stepNo ? '当前' : '未开始'
}

function gateText(step) {
  return gateLabel(step.releaseMode)
}

function positionText(step) {
  const names = stepPositionNames(step)
  return names.length ? names.join('、') : '未指定岗位'
}

function openStep(step) {
  if (denied.value) {
    uni.showToast({ title: '不在本岗/工作中心范围内', icon: 'none' })
    return
  }
  if (order.value.status !== 'running') {
    uni.showToast({ title: '请先在 Web 下发后再执行', icon: 'none' })
    return
  }
  if (!stepOperable(step)) {
    uni.showToast({ title: '该阶段非本岗负责', icon: 'none' })
    return
  }
  uni.navigateTo({ url: `/pages/batch-order/execute?id=${order.value.id}&stepNo=${step.stepNo}` })
}

function saveQty() {
  try {
    if (!canConfirmQty.value) throw new Error('本岗不可确认本槽数量')
    const result = confirmChargeQty(orderId.value, qtyInput.value, getUser()?.displayName || '')
    order.value = getOrder(orderId.value)
    uni.showToast({ title: result.warning || '数量已确认', icon: 'none' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function openDownstream(id) {
  if (!id) return
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${id}` })
}

function goSpawnPage() {
  uni.navigateTo({ url: `/pages/batch-order/spawn?id=${orderId.value}` })
}

function reload() {
  selectedSpawnIds.value = []
  order.value = getOrder(orderId.value)
}

function toggleSpawn(row) {
  if (!row?.canSpawn) return
  if (selectedSpawnIds.value.includes(row.batchId)) {
    selectedSpawnIds.value = selectedSpawnIds.value.filter((id) => id !== row.batchId)
    return
  }
  selectedSpawnIds.value = [...selectedSpawnIds.value, row.batchId]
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

function finish() {
  try {
    if (!canSeeAllOrders(user.value)) throw new Error('本岗不可完成整张指令')
    completeOrder(orderId.value, getUser()?.displayName || '')
    order.value = getOrder(orderId.value)
    uni.showToast({ title: '指令已完成', icon: 'success' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
}

.section-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}

.section-row .section {
  margin-bottom: 0;
}

.section-link {
  font-size: 24rpx;
  color: $primary;
}

.feed-group {
  margin-top: 12rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid #f0f0f0;
}

.feed-group:first-of-type {
  border-top: none;
  padding-top: 0;
}

.feed-group-title {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
  margin-bottom: 8rpx;
}

.feed-item {
  padding: 10rpx 0;
}

.feed-main {
  display: block;
  font-size: 26rpx;
  color: $text-primary;
  font-weight: 500;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}

.no,
.section {
  font-size: 32rpx;
  font-weight: 600;
}

.section {
  display: block;
  margin-bottom: 12rpx;
}

.row,
.step-head {
  display: flex;
  justify-content: space-between;
  margin-top: 12rpx;
  font-size: 26rpx;
}

.label,
.step-meta,
.hint {
  color: $text-secondary;
}

.hint {
  display: block;
  font-size: 24rpx;
  line-height: 1.5;
}

.downstream-row,
.child-card {
  margin-top: 16rpx;
}

.child-card {
  padding: 16rpx;
  border: 1rpx solid #e5e6eb;
  border-radius: 12rpx;
}

.link {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  color: $primary;
}

.step {
  padding: 16rpx 0;
  border-top: 1rpx solid $border;
}

.step.locked {
  opacity: 0.72;
}

.lock-tip {
  color: $warning !important;
}

.step-blocker {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #ad6800;
  line-height: 1.4;
}

.step-name {
  font-size: 28rpx;
}

.step-state {
  color: $primary;
}

.banner {
  margin-bottom: 20rpx;
  padding: 20rpx 24rpx;
  border-radius: $radius;
  background: #fff7e6;
  color: #ad6800;
  font-size: 26rpx;
}

.input {
  margin: 16rpx 0;
  height: 72rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.btn {
  margin-top: 12rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
