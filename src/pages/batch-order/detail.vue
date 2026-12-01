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
    </view>

    <view v-if="order.status === 'pending_release'" class="banner">下发、作废留在 Web。下发后才能在这里执行。</view>
    <view v-if="order.status === 'done'" class="banner banner-ok">本指令已完成。改判和作废留在 Web。</view>
    <view v-if="denied" class="banner">本指令不在您的岗位/工作中心范围内。</view>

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
      </view>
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
import { completeOrder, confirmChargeQty, getOrder, getVisibleOrder } from '@/store/batchOrderStore'
import { ORDER_STATUS_LABEL, completionErrors, gateLabel, isStepConfirmed } from '@/utils/batchExecution'
import { canOperateStep, canSeeAllOrders, orderVisibleToUser, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const order = ref(null)
const denied = ref(false)
const qtyInput = ref('')
const user = ref(getUser())

const statusText = computed(() => ORDER_STATUS_LABEL[order.value?.status] || '')
const qtyText = computed(() => {
  const row = order.value
  if (!row) return '—'
  if (!row.qtyConfirmed || row.qty == null) return '待确认'
  return `${row.qty} ${row.unit}`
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
  denied.value = Boolean(raw && !orderVisibleToUser(raw, user.value))
  order.value = denied.value ? raw : getVisibleOrder(orderId.value, user.value) || raw
})

function stepOperable(step) {
  if (denied.value) return false
  return canOperateStep(step, user.value)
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

.banner-ok {
  background: #f6ffed;
  color: #389e0d;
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
