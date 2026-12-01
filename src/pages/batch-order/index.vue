<template>
  <view class="page">
    <view class="search-bar">
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索批次号 / 产品 / 编码 / 来源"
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

    <view v-if="scopeHint" class="scope-hint">{{ scopeHint }}</view>
    <view v-if="!list.length" class="empty">暂无本岗可见的批次指令</view>

    <view
      v-for="item in list"
      :key="item.id"
      class="card"
      @tap="onCardTap(item)"
    >
      <view class="card-top">
        <view class="title-row">
          <text class="title">{{ cardTitle(item) }}</text>
          <StatusTag :text="statusText(item.status)" />
        </view>
        <text class="sub">批次指令 {{ item.batchNo }}</text>
        <text class="meta">{{ cardMeta(item) }}</text>
      </view>

      <view class="divider" />

      <view class="card-process">
        <view class="process-row">
          <view class="step-badge">
            <text class="step-no">{{ displayStepNo(item) }}</text>
          </view>
          <text class="process-name">{{ displayStepName(item) }}</text>
        </view>
        <text class="process-meta">{{ processMeta(item) }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { listOrders } from '@/store/batchOrderStore'
import {
  ORDER_STATUS_LABEL,
  currentStep,
  gateLabel,
  isStepConfirmed,
} from '@/utils/batchExecution'
import { firstOperableOpenStep, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const keyword = ref('')
const statusFilter = ref('running')
const orders = ref([])
const user = ref(getUser())

const scopeHint = computed(() => {
  const row = user.value
  if (!row) return ''
  if (row.seeAll) return '当前账号可查看全部批次指令'
  const positions = (row.positions || []).join('、') || '—'
  const centers = (row.workCenters || []).join('、') || '—'
  return `按岗位「${positions}」· 工作中心「${centers}」过滤`
})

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
    return [row.batchNo, row.productName, row.productCode, row.sourceLabel]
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
  user.value = getUser()
  if (user.value && !user.value.seeAll && !(user.value.positions || []).length) {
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

function cardTitle(item) {
  if (item.productCode) return `${item.productName} · ${item.productCode}`
  return item.productName || item.batchNo
}

function qtyText(item) {
  if (!item.qtyConfirmed || item.qty == null) return '待确认'
  return `${item.qty} ${item.unit}`
}

function cardMeta(item) {
  const parts = [
    `数量: ${qtyText(item)}`,
    item.workCenter ? `工作中心: ${item.workCenter}` : '',
    item.tankName ? `反应槽: ${item.tankName}` : '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function resolveStep(item) {
  if (item.status === 'done') {
    const steps = item.steps || []
    return steps[steps.length - 1] || null
  }
  if (item.status === 'pending_release') return item.steps?.[0] || null
  return firstOperableOpenStep(item, user.value, isStepConfirmed) || currentStep(item)
}

function displayStepNo(item) {
  const step = resolveStep(item)
  return step?.stepNo != null ? String(step.stepNo) : '—'
}

function displayStepName(item) {
  if (item.status === 'done') return '已完成'
  if (item.status === 'pending_release') return '待 Web 下发'
  return resolveStep(item)?.name || '—'
}

function processMeta(item) {
  const step = resolveStep(item)
  if (!step) return item.sourceLabel || '—'
  const positions = stepPositionNames(step)
  const parts = [
    positions.length ? `岗位: ${positions.join('、')}` : '',
    gateLabel(step.releaseMode),
    item.sourceLabel || '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function onCardTap(item) {
  if (item.status === 'running') {
    goExecute(item)
    return
  }
  goDetail(item)
}

function goDetail(item) {
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${item.id}` })
}

function goExecute(item) {
  const step =
    firstOperableOpenStep(item, user.value, isStepConfirmed) || currentStep(item)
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

.scope-hint {
  margin-bottom: 16rpx;
  padding: 16rpx 20rpx;
  background: $primary-light;
  color: $primary;
  border-radius: 24rpx;
  font-size: 24rpx;
  line-height: 1.5;
}

.search-bar {
  background: $bg-card;
  border-radius: 24rpx;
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
  border-radius: 28rpx;
  padding: 28rpx 28rpx 24rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 4rpx 20rpx rgba(31, 35, 41, 0.04);
}

.card-top {
  padding-bottom: 4rpx;
}

.title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.title {
  flex: 1;
  font-size: 32rpx;
  font-weight: 700;
  color: $text-primary;
  line-height: 1.4;
}

.sub {
  display: block;
  margin-top: 10rpx;
  font-size: 26rpx;
  color: $text-secondary;
  line-height: 1.4;
}

.meta {
  display: block;
  margin-top: 10rpx;
  font-size: 24rpx;
  color: #86909c;
  line-height: 1.5;
}

.divider {
  height: 1rpx;
  margin: 22rpx 0 20rpx;
  background: #f0f0f0;
}

.card-process {
  padding-top: 0;
}

.process-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.step-badge {
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background: #f2f3f5;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.step-no {
  font-size: 22rpx;
  color: $text-secondary;
  font-weight: 600;
  line-height: 1;
}

.process-name {
  font-size: 30rpx;
  font-weight: 700;
  color: $text-primary;
  line-height: 1.3;
}

.process-meta {
  display: block;
  margin-top: 10rpx;
  margin-left: 54rpx;
  font-size: 24rpx;
  color: #86909c;
  line-height: 1.5;
}
</style>
