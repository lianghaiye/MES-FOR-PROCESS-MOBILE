<template>
  <view class="page">
    <view class="hint">按工作中心交接。班报仍在「交班能耗」填写。接班确认后才算交完。</view>

    <scroll-view scroll-x class="tabs">
      <view class="tab" :class="{ active: statusFilter === '' }" @tap="statusFilter = ''">全部</view>
      <view
        v-for="item in statusOptions"
        :key="item.value"
        class="tab"
        :class="{ active: statusFilter === item.value }"
        @tap="statusFilter = item.value"
      >
        {{ item.label }}
      </view>
    </scroll-view>

    <view v-if="!list.length" class="empty">暂无交接班记录</view>

    <view v-for="item in list" :key="item.id" class="card" @tap="goDetail(item)">
      <view class="card-head">
        <text class="no">{{ item.docNo }}</text>
        <text class="status">{{ statusLabel[item.status] || '—' }}</text>
      </view>
      <view class="row">
        <text class="label">日期班次</text>
        <text class="val">{{ item.date }} · {{ shiftLabel[item.shift] }}</text>
      </view>
      <view class="row">
        <text class="label">工作中心</text>
        <text class="val">{{ item.workCenterName || '—' }}</text>
      </view>
      <view class="row">
        <text class="label">未关闭遗留</text>
        <text class="val">{{ openCount(item) }}</text>
      </view>
    </view>

    <view class="footer">
      <button class="btn" @tap="goCreate">新增交接班</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { isLoggedIn } from '@/utils/auth'
import {
  HANDOVER_STATUS_LABEL,
  SHIFT_LABEL,
  listShiftHandovers,
} from '@/utils/shiftHandoverBridge'

const statusLabel = HANDOVER_STATUS_LABEL
const shiftLabel = SHIFT_LABEL
const statusFilter = ref('')
const rows = ref([])
const statusOptions = Object.entries(HANDOVER_STATUS_LABEL).map(([value, label]) => ({ value, label }))

const list = computed(() =>
  rows.value.filter((row) => !statusFilter.value || row.status === statusFilter.value),
)

function reload() {
  rows.value = listShiftHandovers()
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

function openCount(item) {
  return (item.leftovers || []).filter((row) => row.status !== 'closed').length
}

function goCreate() {
  uni.navigateTo({ url: '/pages/shift-handover/form' })
}

function goDetail(item) {
  uni.navigateTo({ url: `/pages/shift-handover/detail?id=${item.id}` })
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx 24rpx 140rpx;
}
.hint {
  padding: 20rpx 24rpx;
  border-radius: $radius;
  background: $primary-light;
  color: $primary;
  font-size: 24rpx;
  line-height: 1.5;
}
.tabs {
  white-space: nowrap;
  margin-top: 16rpx;
}
.tab {
  display: inline-block;
  margin-right: 12rpx;
  padding: 10rpx 22rpx;
  border-radius: 999rpx;
  background: $bg-card;
  color: $text-secondary;
  font-size: 24rpx;
}
.tab.active {
  color: $primary;
  background: $primary-light;
  font-weight: 600;
}
.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
.card {
  margin-top: 20rpx;
  padding: 24rpx;
  background: $bg-card;
  border-radius: $radius;
}
.card-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 12rpx;
}
.no {
  font-weight: 600;
}
.status {
  color: $primary;
}
.row {
  display: flex;
  justify-content: space-between;
  margin-top: 8rpx;
  font-size: 26rpx;
}
.label {
  color: $text-secondary;
}
.footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx 32rpx;
  background: $bg-page;
}
.btn {
  background: $primary;
  color: #fff;
}
</style>
