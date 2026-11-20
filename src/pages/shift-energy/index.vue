<template>
  <view class="page">
    <view class="hint">按天、班次、车间登记，不拆到槽次。同一天同一班同一车间再次填报会覆盖。</view>

    <scroll-view scroll-x class="tabs">
      <view class="tab" :class="{ active: shiftFilter === '' }" @tap="shiftFilter = ''">全部班次</view>
      <view
        v-for="item in shiftOptions"
        :key="item.value"
        class="tab"
        :class="{ active: shiftFilter === item.value }"
        @tap="shiftFilter = item.value"
      >
        {{ item.label }}
      </view>
    </scroll-view>

    <scroll-view scroll-x class="tabs">
      <view class="tab" :class="{ active: workshopFilter === '' }" @tap="workshopFilter = ''">全部车间</view>
      <view
        v-for="item in workshopOptions"
        :key="item.value"
        class="tab"
        :class="{ active: workshopFilter === item.value }"
        @tap="workshopFilter = item.value"
      >
        {{ item.label }}
      </view>
    </scroll-view>

    <view v-if="!list.length" class="empty">暂无交班记录</view>

    <view v-for="item in list" :key="item.id" class="card" @tap="goEdit(item)">
      <view class="card-head">
        <text class="no">{{ item.date }} · {{ shiftLabel[item.shift] }}</text>
        <text class="workshop">{{ workshopLabel[item.workshop] }}</text>
      </view>
      <view class="row">
        <text class="label">用电</text>
        <text class="val">{{ num(item.electricityKwh, 2) }} kWh</text>
      </view>
      <view class="row">
        <text class="label">蒸汽</text>
        <text class="val">{{ num(item.steamTon, 3) }} t</text>
      </view>
      <view class="row">
        <text class="label">故障停时</text>
        <text class="val">{{ num(item.downtimeHours, 2) }} h</text>
      </view>
      <view v-if="item.downtimeReason" class="row">
        <text class="label">停时说明</text>
        <text class="val">{{ item.downtimeReason }}</text>
      </view>
      <view class="row">
        <text class="label">填报人</text>
        <text class="val">{{ item.reporter || '—' }}</text>
      </view>
      <view class="card-foot">
        <button class="btn-sm plain" size="mini" @tap.stop="remove(item)">删除</button>
        <button class="btn-sm" size="mini" @tap.stop="goEdit(item)">编辑</button>
      </view>
    </view>

    <view class="footer">
      <button class="btn" @tap="goCreate">交班填报</button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import { isLoggedIn } from '@/utils/auth'
import {
  SHIFT_LABEL,
  SHIFT_OPTIONS,
  WORKSHOP_LABEL,
  WORKSHOP_OPTIONS,
  deleteShiftEnergyReport,
  ensureShiftEnergySeed,
  listShiftEnergyReports,
} from '@/utils/shiftEnergyReportBridge'

const shiftOptions = SHIFT_OPTIONS
const workshopOptions = WORKSHOP_OPTIONS
const shiftLabel = SHIFT_LABEL
const workshopLabel = WORKSHOP_LABEL
const shiftFilter = ref('')
const workshopFilter = ref('')
const rows = ref([])

const list = computed(() =>
  rows.value.filter((row) => {
    if (shiftFilter.value && row.shift !== shiftFilter.value) return false
    if (workshopFilter.value && row.workshop !== workshopFilter.value) return false
    return true
  }),
)

function reload() {
  ensureShiftEnergySeed()
  rows.value = listShiftEnergyReports()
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

function goCreate() {
  uni.navigateTo({ url: '/pages/shift-energy/form' })
}

function goEdit(item) {
  uni.navigateTo({ url: `/pages/shift-energy/form?id=${item.id}` })
}

function remove(item) {
  uni.showModal({
    title: '删除交班记录',
    content: `删除 ${item.date} ${shiftLabel[item.shift]} ${workshopLabel[item.workshop]}？`,
    confirmText: '删除',
    confirmColor: '#ff4d4f',
    success(res) {
      if (!res.confirm) return
      deleteShiftEnergyReport(item.id)
      reload()
      uni.showToast({ title: '已删除', icon: 'success' })
    },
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

.card-head,
.row,
.card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.no {
  font-size: 30rpx;
  font-weight: 600;
}

.workshop {
  color: $primary;
  font-size: 26rpx;
}

.row {
  margin-top: 12rpx;
  font-size: 26rpx;
}

.label {
  color: $text-secondary;
}

.val {
  text-align: right;
}

.card-foot {
  justify-content: flex-end;
  margin-top: 16rpx;
}

.btn-sm,
.btn {
  margin: 0;
  background: $primary;
  color: #fff;
}

.btn-sm {
  margin-left: 12rpx;
}

.plain {
  background: #fff;
  color: $error;
  border: 1rpx solid $error;
}

.footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: $bg-card;
  border-top: 1rpx solid $border;
}

.btn {
  font-size: 30rpx;
}
</style>
