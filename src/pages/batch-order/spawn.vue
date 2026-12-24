<template>
  <view v-if="order && spawnEnabled" class="page">
    <view class="card">
      <text class="section">{{ titleText }}</text>
      <text class="hint">勾选同一种物料后，按下游基准批量开槽。够几槽开几张，不够一槽的留在这里，可以等后面的产出再合。</text>
      <text class="hint">可开 {{ canRows.length }} 笔<text v-if="selectedRows.length"> · 已选 {{ selectedRows.length }}</text></text>
    </view>

    <view v-if="!rows.length" class="card">
      <text class="hint">还没有配了下游、并且已经登记的产出。</text>
    </view>

    <view v-for="row in rows" :key="row.batchId" class="card" @tap="toggle(row)">
      <view class="head">
        <view v-if="row.canSpawn" class="check" :class="{ on: selectedIds.includes(row.batchId) }">
          {{ selectedIds.includes(row.batchId) ? '✓' : '' }}
        </view>
        <view class="main">
          <text class="name">{{ row.itemName }} · 可开 {{ row.remainQty }} {{ row.unit || '' }}</text>
          <text class="hint">{{ row.batchNo || '—' }} · {{ wayText(row) }}</text>
          <text v-if="row.locationName" class="hint">{{ row.locationName }}</text>
          <view v-if="row.assay" class="assay-line" @tap.stop="openAssay(row.assay)">
            <text class="hint">{{ row.assay.gateText }}</text>
            <text v-if="row.assay.qcNo" class="hint link">{{ row.assay.qcNo }}</text>
            <StatusTag v-if="row.assay.status" :text="row.assay.status" />
            <text v-else class="hint">—</text>
            <text class="hint">{{ row.assay.result || '—' }}</text>
          </view>
          <text v-if="row.openedText" class="hint link" @tap.stop="openChild(row)">{{ row.openedText }}</text>
          <text v-if="row.canSpawn" class="hint ok">可开下游</text>
          <text v-else-if="!row.openedText" class="hint">{{ row.reason }}</text>
        </view>
      </view>
    </view>

    <view class="footer">
      <button class="btn" :disabled="!selectedRows.length" @tap="openSheet">
        {{ selectedRows.length > 1 ? `合并开下游 (${selectedRows.length})` : '开下游' }}
      </button>
    </view>

    <SpawnDownstreamSheet
      :open="spawnOpen"
      :order-id="orderId"
      :records="spawnRecords"
      :choices="spawnChoices"
      @close="spawnOpen = false"
      @done="reload"
    />
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import SpawnDownstreamSheet from '@/components/SpawnDownstreamSheet.vue'
import StatusTag from '@/components/StatusTag.vue'
import { getOrder, outputSpawnView, postedSpawnState } from '@/store/batchOrderStore'
import { canMergeSpawnOutputs, intersectDownstreamFormulaIds, outputDownstreamRemainQty } from '@/utils/downstreamSpawn'
import { OUTPUT_DISPOSITION_LABEL } from '@/utils/batchExecution'
import { getQcById } from '@/utils/qcTaskBridge'
import { isLoggedIn } from '@/utils/auth'
import { isSpawnBranchOrderEnabled } from '@/config/featureFlags'

const orderId = ref('')
const stepNo = ref(0)
const outputId = ref('')
const order = ref(null)
const selectedIds = ref([])
const spawnOpen = ref(false)
const spawnRecords = ref([])
const spawnEnabled = isSpawnBranchOrderEnabled()

const rows = computed(() =>
  (order.value?.outputsPosted || [])
    .filter((row) => {
      if (outputId.value && row.outputId !== outputId.value) return false
      if (!outputId.value && stepNo.value && Number(row.stepNo) !== Number(stepNo.value)) return false
      return Boolean(row.downstreamSpawnEnabled || row.branchOrderId)
    })
    .map((row) => {
      const state = postedSpawnState(order.value, row)
      const allocations = Array.isArray(row.downstreamAllocations) ? row.downstreamAllocations : []
      const openedText = allocations.length
        ? `已开 ${allocations.map((item) => item.batchNo).filter(Boolean).join('、')}`
        : row.branchBatchNo
          ? `已开下游 ${row.branchBatchNo}`
          : ''
      return {
        ...row,
        canSpawn: state.canSpawn,
        reason: state.reason,
        assay: assayOf(row),
        remainQty: outputDownstreamRemainQty(row),
        openedText,
        openOrderId: allocations[0]?.orderId || row.branchOrderId || '',
      }
    }),
)
const canRows = computed(() => rows.value.filter((row) => row.canSpawn))
const selectedRows = computed(() => rows.value.filter((row) => selectedIds.value.includes(row.batchId) && row.canSpawn))
const titleText = computed(() => {
  const name = rows.value[0]?.itemName
  if (outputId.value && name) return name
  return order.value?.batchNo || '开下游'
})
const spawnChoices = computed(() => {
  const ids = intersectDownstreamFormulaIds(spawnRecords.value)
  return ids
    .map((id) => outputSpawnView({ downstreamSpawnEnabled: true, downstreamFormulaIds: [id] }).choices[0])
    .filter(Boolean)
})

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 0)
  outputId.value = query.outputId || ''
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (!isSpawnBranchOrderEnabled()) {
    uni.navigateBack({
      fail() {
        uni.redirectTo({ url: `/pages/batch-order/detail?id=${orderId.value}` })
      },
    })
    return
  }
  reload()
})

function reload() {
  selectedIds.value = []
  order.value = getOrder(orderId.value)
}

function wayText(row) {
  return OUTPUT_DISPOSITION_LABEL[row.disposition] || '已登记'
}

function planOutput(row) {
  const step = (order.value?.steps || []).find((item) => Number(item.stepNo) === Number(row.stepNo))
  return (step?.outputs || []).find((item) => item.id === row.outputId) || null
}

function assayOf(row) {
  const plan = planOutput(row)
  const scopes = plan?.assayScopes || []
  const configured = Boolean(plan?.assayLocked) || scopes.length > 0
  if (!configured) return null
  const records = (order.value?.outputQcRecords || []).filter((item) => {
    if (row.qcTaskId) return item.taskId === row.qcTaskId
    if (row.itemId && item.itemId && item.itemId !== row.itemId) return false
    if (row.role && item.role && item.role !== row.role) return false
    if (row.stepNo && item.stepNo && Number(item.stepNo) !== Number(row.stepNo)) return false
    return Boolean(item.taskId || item.qcNo)
  })
  const record = row.qcTaskId
    ? records[0] || { taskId: row.qcTaskId, qcNo: row.qcNo }
    : records[records.length - 1]
  const task = record?.taskId ? getQcById(record.taskId) : null
  return {
    taskId: task?.id || record?.taskId || '',
    qcNo: task?.qcNo || record?.qcNo || row.qcNo || '',
    status: task?.qcStatus || record?.qcStatus || '',
    result: task?.qcResult || record?.qcResult || '',
    gateText: plan.assayHardGate === false ? '记录' : '硬门禁',
  }
}

function openAssay(assay) {
  if (!assay?.taskId && !assay?.qcNo) return
  const id = assay.taskId ? `id=${assay.taskId}` : `qcNo=${encodeURIComponent(assay.qcNo)}`
  uni.navigateTo({ url: `/pages/qc-task/detail?${id}&from=batch` })
}

function toggle(row) {
  if (!row.canSpawn) return
  if (selectedIds.value.includes(row.batchId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== row.batchId)
    return
  }
  selectedIds.value = [...selectedIds.value, row.batchId]
}

function openSheet() {
  const list = selectedRows.value
  if (!list.length) return
  if (!canMergeSpawnOutputs(list)) {
    uni.showToast({ title: '只能合并同一物料且下游配方有交集的产出', icon: 'none' })
    return
  }
  spawnRecords.value = list
  spawnOpen.value = true
}

function openChild(row) {
  const id = row.openOrderId || row.branchOrderId
  if (!id) return
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${id}` })
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
  padding-bottom: 160rpx;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.section,
.name {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
}

.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.hint.ok {
  color: $primary;
}

.hint.link {
  color: $primary;
}

.assay-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
  margin-top: 8rpx;
}

.assay-line .hint {
  margin-top: 0;
}

.head {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
}

.main {
  flex: 1;
}

.check {
  width: 36rpx;
  height: 36rpx;
  margin-top: 6rpx;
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

.footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx 32rpx;
  background: #fff;
}

.btn {
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.btn[disabled] {
  opacity: 0.45;
}
</style>
