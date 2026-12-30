<template>
  <view class="page">
    <view class="hint">工人交岗位交班，班组长汇总班组交班。提交后按规则接班确认。</view>

    <view class="mode-tabs">
      <view class="mode" :class="{ active: mode === 'post' }" @tap="mode = 'post'">岗位交班</view>
      <view class="mode" :class="{ active: mode === 'team' }" @tap="mode = 'team'">班组交班</view>
    </view>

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

    <view v-if="!list.length" class="empty">暂无交班记录</view>

    <view v-for="item in list" :key="item.id" class="card" @tap="goDetail(item)">
      <view class="card-head">
        <text class="no">{{ item.date }} · {{ shiftLabel[item.shift] }}</text>
        <text class="status">{{ statusText(item) }}</text>
      </view>
      <view class="row">
        <text class="label">工作中心</text>
        <text class="val">{{ item.workCenterName || workshopLabel[item.workshop] || '—' }}</text>
      </view>
      <view v-if="mode === 'post'" class="row">
        <text class="label">岗位</text>
        <text class="val">{{ item.position || '—' }} · {{ item.reporter || '—' }}</text>
      </view>
      <view v-if="mode === 'post'" class="row">
        <text class="label">接班人</text>
        <text class="val">{{ item.incomingBy || '未指定' }}</text>
      </view>
      <view v-if="mode === 'team'" class="row">
        <text class="label">用电</text>
        <text class="val">{{ num(item.electricityKwh, 2) }} kWh</text>
      </view>
      <view v-if="mode === 'team'" class="row">
        <text class="label">未关闭遗留</text>
        <text class="val">{{ openCount(item) }}</text>
      </view>
    </view>

    <view class="footer">
      <button class="btn" @tap="goCreate">{{ mode === 'post' ? '岗位交班' : '班组交班' }}</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { getUser, isLoggedIn } from '@/utils/auth'
import {
  SHIFT_LABEL,
  SHIFT_REPORT_STATUS_LABEL,
  WORKSHOP_LABEL,
  ensureShiftEnergySeed,
  listShiftEnergyReports,
} from '@/utils/shiftEnergyReportBridge'
import {
  POST_HANDOVER_STATUS_LABEL,
  canViewPostHandover,
  listShiftPostHandovers,
} from '@/utils/shiftPostHandoverBridge'

const shiftLabel = SHIFT_LABEL
const workshopLabel = WORKSHOP_LABEL
const mode = ref('post')
const statusFilter = ref('')
const teamRows = ref([])
const postRows = ref([])

const statusOptions = computed(() => {
  const map = mode.value === 'post' ? POST_HANDOVER_STATUS_LABEL : SHIFT_REPORT_STATUS_LABEL
  return Object.entries(map).map(([value, label]) => ({ value, label }))
})

const list = computed(() => {
  const rows = mode.value === 'post' ? postRows.value : teamRows.value
  return rows.filter((row) => !statusFilter.value || row.status === statusFilter.value)
})

function statusText(item) {
  const map = mode.value === 'post' ? POST_HANDOVER_STATUS_LABEL : SHIFT_REPORT_STATUS_LABEL
  return map[item.status] || '草稿'
}

function reload() {
  ensureShiftEnergySeed()
  teamRows.value = listShiftEnergyReports()
  const user = getUser() || {}
  postRows.value = listShiftPostHandovers().filter((row) => canViewPostHandover(row, user))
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

function num(val, digits) {
  const n = Number(val)
  if (!Number.isFinite(n)) return '—'
  return n.toFixed(digits)
}

function openCount(item) {
  return (item.leftovers || []).filter((row) => row.status !== 'closed').length
}

function goCreate() {
  uni.navigateTo({
    url: mode.value === 'post' ? '/pages/shift-energy/post-form' : '/pages/shift-energy/form',
  })
}

function goDetail(item) {
  uni.navigateTo({
    url:
      mode.value === 'post'
        ? `/pages/shift-energy/post-detail?id=${item.id}`
        : `/pages/shift-energy/detail?id=${item.id}`,
  })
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
.mode-tabs {
  display: flex;
  gap: 12rpx;
  margin-top: 16rpx;
}
.mode {
  flex: 1;
  text-align: center;
  padding: 16rpx 0;
  border-radius: $radius;
  background: $bg-card;
  color: $text-secondary;
  font-size: 28rpx;
}
.mode.active {
  background: $primary;
  color: #fff;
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
  background: $primary-light;
  color: $primary;
}
.empty {
  margin-top: 80rpx;
  text-align: center;
  color: $text-secondary;
}
.card {
  margin-top: 16rpx;
  padding: 24rpx;
  background: $bg-card;
  border-radius: $radius;
}
.card-head,
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.row {
  margin-top: 12rpx;
}
.no {
  font-size: 30rpx;
  font-weight: 600;
}
.status,
.label {
  color: $text-secondary;
  font-size: 24rpx;
}
.val {
  font-size: 26rpx;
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
