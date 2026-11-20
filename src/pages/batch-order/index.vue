<template>
  <view class="page">
    <view class="search-bar">
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索批次号 / 产品 / 来源"
        confirm-type="search"
      />
    </view>

    <scroll-view scroll-x class="tabs">
      <view
        v-for="tab in tabs"
        :key="tab.value"
        class="tab"
        :class="{ active: statusFilter === tab.value }"
        @tap="statusFilter = tab.value"
      >
        {{ tab.label }}
        <text class="tab-count">({{ tab.count }})</text>
      </view>
    </scroll-view>

    <view v-if="!list.length" class="empty">暂无批次指令</view>

    <view v-for="item in list" :key="item.id" class="card" @tap="goDetail(item)">
      <view class="card-head">
        <text class="no">{{ item.batchNo }}</text>
        <StatusTag :text="statusText(item.status)" />
      </view>
      <view class="row">
        <text class="label">产品</text>
        <text class="val">{{ item.productName }}</text>
      </view>
      <view class="row">
        <text class="label">类型</text>
        <text class="val">{{ item.sizing === 'charge' ? '槽次' : '整批' }}</text>
      </view>
      <view class="row">
        <text class="label">数量</text>
        <text class="val">{{ qtyText(item) }}</text>
      </view>
      <view class="row">
        <text class="label">当前步骤</text>
        <text class="val">{{ stepText(item) }}</text>
      </view>
      <view class="row">
        <text class="label">来源</text>
        <text class="val">{{ item.sourceLabel || '—' }}</text>
      </view>
      <view v-if="item.status === 'running'" class="card-foot">
        <button class="btn-sm" size="mini" @tap.stop="goExecute(item)">去执行</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { listOrders } from '@/store/batchOrderStore'
import { ORDER_STATUS_LABEL, currentStep } from '@/utils/batchExecution'
import { isLoggedIn } from '@/utils/auth'

const keyword = ref('')
const statusFilter = ref('running')
const orders = ref([])

const tabs = computed(() => {
  const all = orders.value
  const count = (status) => all.filter((row) => row.status === status).length
  return [
    { label: '执行中', value: 'running', count: count('running') },
    { label: '待下发', value: 'pending_release', count: count('pending_release') },
    { label: '完成', value: 'done', count: count('done') },
    { label: '全部', value: '', count: all.length },
  ]
})

const list = computed(() => {
  const text = keyword.value.trim()
  return orders.value.filter((row) => {
    if (statusFilter.value && row.status !== statusFilter.value) return false
    if (!text) return true
    return [row.batchNo, row.productName, row.sourceLabel, row.formulaName]
      .join(' ')
      .includes(text)
  })
})

function reload() {
  orders.value = listOrders()
}

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  reload()
})

onPullDownRefresh(() => {
  reload()
  uni.stopPullDownRefresh()
})

function statusText(status) {
  return ORDER_STATUS_LABEL[status] || status
}

function qtyText(item) {
  if (!item.qtyConfirmed || item.qty == null) return '待确认'
  return `${item.qty} ${item.unit}`
}

function stepText(item) {
  if (item.status === 'done') return '已完成'
  if (item.status === 'pending_release') return '待 Web 下发'
  return currentStep(item)?.name || '—'
}

function goDetail(item) {
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${item.id}` })
}

function goExecute(item) {
  const step = currentStep(item)
  if (!step) {
    goDetail(item)
    return
  }
  uni.navigateTo({ url: `/pages/batch-order/execute?id=${item.id}&stepNo=${step.stepNo}` })
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
}

.search-bar {
  background: $bg-card;
  border-radius: $radius;
  padding: 8rpx 20rpx;
}

.search-input {
  height: 72rpx;
  font-size: 28rpx;
}

.tabs {
  white-space: nowrap;
  margin: 20rpx 0;
}

.tab {
  display: inline-block;
  margin-right: 16rpx;
  padding: 10rpx 24rpx;
  border-radius: 999rpx;
  background: $bg-card;
  color: $text-secondary;
  font-size: 26rpx;
}

.tab.active {
  color: $primary;
  background: $primary-light;
  font-weight: 600;
}

.tab-count {
  margin-left: 4rpx;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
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
}

.no {
  font-size: 32rpx;
  font-weight: 600;
}

.row {
  display: flex;
  margin-top: 12rpx;
  font-size: 26rpx;
}

.label {
  width: 140rpx;
  color: $text-secondary;
}

.val {
  flex: 1;
  text-align: right;
}

.card-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 16rpx;
}

.btn-sm {
  margin: 0;
  background: $primary;
  color: #fff;
}
</style>
