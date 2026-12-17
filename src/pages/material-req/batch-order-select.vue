<template>
  <view class="select-page">
    <text class="hint">选 1 张为单指令领料，选多张为合并领料。列表为待下发 / 执行中的批次指令。</text>

    <view class="filter-bar">
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索指令号 / 产品 / 编号 / 配方名"
        confirm-type="search"
      />
      <view class="filter-selectors">
        <view class="filter-cell" :class="{ active: !!status }" @tap="openStatusPicker">
          <text class="filter-cell-text">{{ statusLabel }}</text>
          <text class="filter-arrow">▾</text>
        </view>
        <text v-if="status" class="filter-reset" @tap="status = ''">重置</text>
      </view>
    </view>

    <view class="quick-actions">
      <text class="quick-btn" @tap="selectAllVisible">全选当前列表</text>
    </view>

    <view
      v-for="item in list"
      :key="item.id"
      class="wo-card"
      @tap="toggleItem(item)"
    >
      <view class="checkbox" :class="{ checked: selectedIds.has(item.id) }">
        <text v-if="selectedIds.has(item.id)">✓</text>
      </view>
      <view class="wo-body">
        <view class="wo-head">
          <view class="wo-head-left">
            <text class="wo-code">{{ item.batchNo }}</text>
            <text v-if="appliedBatchNos.has(item.batchNo)" class="applied-badge">已申请领料</text>
            <text v-if="!hasFeedPlan(item)" class="applied-badge muted">无计划投料</text>
          </view>
          <text class="wo-tag">{{ statusText(item.status) }}</text>
        </view>
        <text class="wo-product">{{ item.productName || '—' }} · {{ item.productCode || '—' }}</text>
        <view class="wo-detail">
          <text>配方：{{ item.formulaName || '—' }}</text>
          <text>开工时间：{{ startText(item) }}</text>
        </view>
        <view class="wo-meta">
          <text>{{ qtyText(item) }}</text>
          <text>{{ item.workCenter || item.workshop || '—' }}</text>
        </view>
      </view>
    </view>

    <view v-if="!openOrders.length" class="empty">暂无可领料的批次指令</view>
    <view v-else-if="!list.length" class="empty">没有匹配的批次指令</view>

    <view class="footer-bar">
      <text class="footer-text">已选 {{ selectedIds.size }} 张指令</text>
      <button class="confirm-btn" :disabled="!selectedIds.size" @tap="goCreate">
        {{ confirmLabel }}
      </button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { listAllOrders } from '@/store/batchOrderStore'
import { listAppliedBatchNos } from '@/store/materialRequisitionStore'

const keyword = ref('')
const status = ref('')
const selectedIds = ref(new Set())
const listTick = ref(0)

const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'pending_release', label: '待下发' },
  { value: 'running', label: '执行中' },
]

const openOrders = computed(() =>
  listAllOrders().filter((row) => row.status === 'pending_release' || row.status === 'running'),
)

const list = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return openOrders.value.filter((order) => {
    if (status.value && order.status !== status.value) return false
    if (!kw) return true
    return [order.batchNo, order.productName, order.productCode, order.formulaName].some((value) =>
      String(value || '')
        .toLowerCase()
        .includes(kw),
    )
  })
})

const appliedBatchNos = computed(() => {
  listTick.value
  return listAppliedBatchNos()
})

const statusLabel = computed(() => {
  if (!status.value) return '状态'
  return statusOptions.find((o) => o.value === status.value)?.label || '状态'
})

const confirmLabel = computed(() => {
  const n = selectedIds.value.size
  if (!n) return '请选择批次指令'
  if (n === 1) return '去领料'
  return `合并领料（${n}）`
})

onShow(() => {
  listTick.value += 1
})

function startText(order) {
  if (order.status === 'pending_release') return '未开工'
  return String(order.createdAt || '').slice(0, 16) || '—'
}

function statusText(value) {
  if (value === 'pending_release') return '待下发'
  if (value === 'running') return '执行中'
  return value || '—'
}

function qtyText(order) {
  if (!order.qtyConfirmed || order.qty == null) return '缺下达数量'
  return `${order.qty} ${order.unit || ''}`
}

function hasFeedPlan(order) {
  return (order.feedLines || []).some((line) => line.itemId || line.itemName)
}

function openStatusPicker() {
  uni.showActionSheet({
    itemList: statusOptions.map((o) => o.label),
    success: (res) => {
      status.value = statusOptions[res.tapIndex]?.value || ''
    },
  })
}

function toggleItem(item) {
  if (!hasFeedPlan(item) && !selectedIds.value.has(item.id)) {
    uni.showToast({ title: '该批次指令没有计划投料', icon: 'none' })
    return
  }
  const next = new Set(selectedIds.value)
  if (next.has(item.id)) next.delete(item.id)
  else next.add(item.id)
  selectedIds.value = next
}

function selectAllVisible() {
  const ids = list.value.filter(hasFeedPlan).map((row) => row.id)
  if (!ids.length) {
    uni.showToast({ title: '当前列表没有可领料指令', icon: 'none' })
    return
  }
  const allSelected = ids.every((id) => selectedIds.value.has(id))
  selectedIds.value = allSelected ? new Set() : new Set(ids)
}

function goCreate() {
  const ids = [...selectedIds.value]
  if (!ids.length) {
    uni.showToast({ title: '请选择批次指令', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/material-req/create-by-batch?ids=${ids.join(',')}`,
  })
}
</script>

<style lang="scss" scoped>
$primary: #307068;

.select-page {
  min-height: 100vh;
  background: #f5f6f8;
  padding: 24rpx 24rpx 180rpx;
}

.hint {
  display: block;
  font-size: 24rpx;
  color: #8c8c8c;
  margin-bottom: 16rpx;
  line-height: 1.5;
}

.filter-bar {
  margin-bottom: 12rpx;
}

.search-input {
  width: 100%;
  background: #fff;
  border-radius: 12rpx;
  padding: 20rpx 24rpx;
  font-size: 28rpx;
  box-sizing: border-box;
}

.filter-selectors {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 12rpx;
}

.filter-cell {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4rpx;
  background: #fff;
  border-radius: 10rpx;
  padding: 14rpx 10rpx;
  border: 1rpx solid #f0f0f0;
}

.filter-cell.active {
  border-color: rgba(48, 112, 104, 0.35);
  background: #e7f3f1;
}

.filter-cell-text {
  font-size: 24rpx;
  color: #595959;
}

.filter-cell.active .filter-cell-text {
  color: $primary;
  font-weight: 500;
}

.filter-arrow {
  font-size: 20rpx;
  color: #bfbfbf;
}

.filter-reset {
  flex-shrink: 0;
  font-size: 24rpx;
  color: $primary;
}

.quick-actions {
  margin-bottom: 16rpx;
}

.quick-btn {
  font-size: 26rpx;
  color: $primary;
}

.wo-card {
  display: flex;
  gap: 16rpx;
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.checkbox {
  width: 40rpx;
  height: 40rpx;
  border: 2rpx solid #d9d9d9;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  color: #fff;
  flex-shrink: 0;
  margin-top: 4rpx;
}

.checkbox.checked {
  background: $primary;
  border-color: $primary;
}

.wo-body {
  flex: 1;
  min-width: 0;
}

.wo-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12rpx;
}

.wo-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx 12rpx;
  min-width: 0;
}

.wo-code {
  font-size: 28rpx;
  font-weight: 600;
  color: $primary;
}

.applied-badge {
  font-size: 20rpx;
  color: #d46b08;
  background: #fff7e6;
  border: 1rpx solid #ffd591;
  padding: 2rpx 10rpx;
  border-radius: 6rpx;
}

.applied-badge.muted {
  color: #86909c;
  background: #f5f6f8;
  border-color: #e5e6eb;
}

.wo-tag {
  font-size: 22rpx;
  color: #8c8c8c;
  background: #f5f6f8;
  padding: 4rpx 10rpx;
  border-radius: 6rpx;
  flex-shrink: 0;
}

.wo-product {
  display: block;
  font-size: 26rpx;
  color: #262626;
  margin-top: 8rpx;
}

.wo-detail,
.wo-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx 16rpx;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #8c8c8c;
}

.empty {
  text-align: center;
  color: #bfbfbf;
  font-size: 26rpx;
  padding: 80rpx 0;
}

.footer-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #fff;
  border-top: 1rpx solid #f0f0f0;
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.04);
}

.footer-text {
  font-size: 26rpx;
  color: #595959;
}

.confirm-btn {
  margin: 0;
  min-width: 280rpx;
  height: 72rpx;
  line-height: 72rpx;
  border-radius: 12rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  font-weight: 600;
}

.confirm-btn[disabled] {
  opacity: 0.45;
}
</style>
