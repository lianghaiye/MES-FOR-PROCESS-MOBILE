<template>
  <view v-if="meta.orderId" class="route-page">
    <view class="card">
      <view class="card-head">
        <text class="doc-no">{{ meta.orderNo || '—' }}</text>
        <StatusTag :text="meta.orderStatus || '—'" />
      </view>
      <view class="row">
        <text class="label">路线</text>
        <text class="val">{{ meta.routeName || '—' }}</text>
      </view>
      <view class="row">
        <text class="label">计划日期</text>
        <text class="val">{{ meta.planDate || '—' }}</text>
      </view>
      <view class="row">
        <text class="label">执行人</text>
        <text class="val">{{ assignText }}</text>
      </view>
      <view class="row">
        <text class="label">进度</text>
        <text class="val">{{ meta.doneCount || 0 }} / {{ meta.stopCount || stops.length }} 已巡视</text>
      </view>
      <view v-if="meta.remark" class="row">
        <text class="label">备注</text>
        <text class="val">{{ meta.remark }}</text>
      </view>
    </view>

    <view class="card">
      <text class="section-title">站点列表</text>
      <view v-if="!stops.length" class="empty-inline">暂无站点</view>
      <view
        v-for="(stop, idx) in stops"
        :key="stop.id"
        class="stop-item"
        :class="stopClass(stop)"
        @tap="onStopTap(stop)"
      >
        <text class="stop-seq">{{ stop.routeStopSeq || idx + 1 }}</text>
        <view class="stop-main">
          <view class="stop-title-row">
            <text class="stop-name">{{ stop.deviceCode }} {{ stop.deviceName }}</text>
            <text class="mini-tag" :class="stop.requireCheckItems ? 'blue' : ''">
              {{ stop.requireCheckItems ? '填表' : '打卡' }}
            </text>
          </view>
          <view class="stop-meta">
            <text>{{ stop.status || '待执行' }}</text>
            <text v-if="stop.sheetConclusion"> · {{ stop.sheetConclusion }}</text>
          </view>
          <view v-if="stop.executor || stop.executedAt" class="stop-sub">
            {{ stop.executor || '—' }}
            <text v-if="stop.executedAt"> · {{ stop.executedAt }}</text>
          </view>
        </view>
        <text class="stop-arrow">{{ isPending(stop) ? '去执行' : '查看' }} ›</text>
      </view>
    </view>

    <view v-if="showFooterAction" class="footer">
      <button class="btn-primary" type="primary" @tap="goNextPending">{{ footerActionText }}</button>
    </view>
  </view>
  <view v-else class="empty">
    <text>巡检任务不存在或无权查看</text>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { EQ_BIZ_TYPE, listPatrolRouteProgress } from '@/mock/equipmentTask'

const orderId = ref('')
const highlightLineId = ref('')
const meta = ref({})
const stops = ref([])

const assignText = computed(() => {
  const m = meta.value
  if (!m) return '—'
  if (m.assignType === 'group') return m.groupName ? `班组：${m.groupName}` : '班组'
  return m.executor || '—'
})

const showFooterAction = computed(() => !!meta.value.nextPendingId)

const footerActionText = computed(() => {
  const done = Number(meta.value.doneCount) || 0
  if (done <= 0) return '开始巡检'
  return '继续下一站'
})

function isPending(stop) {
  return !stop?.status || stop.status === '待执行'
}

function stopClass(stop) {
  const cls = []
  if (stop.id === highlightLineId.value || stop.isCurrent) cls.push('is-current')
  if (isPending(stop)) cls.push('is-pending')
  else if (stop.status === '异常') cls.push('is-fail')
  else if (stop.status === '待观察') cls.push('is-watch')
  else cls.push('is-done')
  return cls
}

function load() {
  if (!orderId.value) {
    meta.value = {}
    stops.value = []
    return
  }
  const prog = listPatrolRouteProgress(orderId.value, highlightLineId.value || '')
  meta.value = prog
  stops.value = prog.stops || []
  uni.setNavigationBarTitle({
    title: prog.routeName ? `巡检 · ${prog.routeName}` : '巡检路线',
  })
}

function goExecute(lineId) {
  if (!lineId) return
  uni.navigateTo({
    url: `/pages/equipment-task/execute?id=${lineId}&bizType=${encodeURIComponent(
      EQ_BIZ_TYPE.PATROL,
    )}&from=route&orderId=${orderId.value}`,
  })
}

function onStopTap(stop) {
  if (!stop?.id) return
  if (isPending(stop)) {
    goExecute(stop.id)
    return
  }
  // 已执行：进详情看该站
  uni.navigateTo({
    url: `/pages/equipment-task/detail?id=${stop.id}&bizType=${encodeURIComponent(
      EQ_BIZ_TYPE.PATROL,
    )}`,
  })
}

function goNextPending() {
  const next = meta.value.nextPendingId
  if (next) goExecute(next)
}

onLoad((query) => {
  orderId.value = query.orderId || query.id || ''
  highlightLineId.value = query.lineId || ''
})

onShow(() => load())
</script>

<style lang="scss" scoped>
.route-page {
  padding: 20rpx 24rpx 160rpx;
}

.card {
  background: $bg-card;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12rpx;
}

.doc-no {
  font-size: 32rpx;
  font-weight: 600;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 24rpx;
  margin-bottom: 10rpx;
  font-size: 26rpx;
}

.label {
  color: rgba(0, 0, 0, 0.45);
  flex-shrink: 0;
}

.val {
  color: rgba(0, 0, 0, 0.88);
  text-align: right;
  flex: 1;
}

.section-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 16rpx;
}

.stop-item {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 20rpx;
  margin-bottom: 12rpx;
  border-radius: 12rpx;
  background: #f7f8fa;
  border: 1rpx solid #e5e6eb;
}

.stop-item.is-current {
  border-color: #91caff;
  background: #e6f4ff;
}

.stop-item.is-pending {
  background: #fff;
}

.stop-item.is-done {
  opacity: 0.92;
}

.stop-item.is-fail {
  border-color: #ffa39e;
  background: #fff1f0;
}

.stop-item.is-watch {
  border-color: #ffe58f;
  background: #fffbe6;
}

.stop-seq {
  width: 48rpx;
  height: 48rpx;
  line-height: 48rpx;
  text-align: center;
  border-radius: 50%;
  background: #1677ff;
  color: #fff;
  font-size: 24rpx;
  font-weight: 600;
  flex-shrink: 0;
}

.stop-item.is-pending .stop-seq {
  background: #1677ff;
}

.stop-item.is-done .stop-seq {
  background: #52c41a;
}

.stop-item.is-fail .stop-seq {
  background: #ff4d4f;
}

.stop-main {
  flex: 1;
  min-width: 0;
}

.stop-title-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-bottom: 6rpx;
}

.stop-name {
  font-size: 28rpx;
  font-weight: 600;
  flex: 1;
  min-width: 0;
}

.mini-tag {
  flex-shrink: 0;
  font-size: 20rpx;
  padding: 2rpx 10rpx;
  border-radius: 6rpx;
  background: #f0f0f0;
  color: rgba(0, 0, 0, 0.55);
}

.mini-tag.blue {
  background: #e6f4ff;
  color: #1677ff;
}

.stop-meta {
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.55);
}

.stop-sub {
  margin-top: 4rpx;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.4);
}

.stop-arrow {
  flex-shrink: 0;
  font-size: 24rpx;
  color: #1677ff;
  padding-top: 8rpx;
}

.footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.06);
}

.btn-primary {
  background: #1677ff;
  color: #fff;
  border-radius: 12rpx;
  font-size: 30rpx;
}

.empty,
.empty-inline {
  padding: 80rpx 24rpx;
  text-align: center;
  color: rgba(0, 0, 0, 0.45);
  font-size: 28rpx;
}

.empty-inline {
  padding: 24rpx 0;
}
</style>
