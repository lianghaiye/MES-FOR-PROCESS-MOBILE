<template>
  <view v-if="order && step && scheme" class="page">
    <view class="card">
      <view class="title-row">
        <text class="title">{{ scheme.name }}</text>
        <StatusTag :text="scheme.hardGate ? '硬门禁' : '只记录'" />
      </view>
      <text class="hint">{{ order.batchNo }} · {{ step.name }} · {{ scheme.assayType }}</text>
    </view>

    <view class="card">
      <text class="section">取样位置</text>
      <input
        v-model="sampleLocation"
        class="input"
        placeholder="选填，如净化槽取样口"
      />
    </view>

    <button class="btn primary" :loading="submitting" @tap="startAssay">
      {{ submitting ? '发起中…' : '发起检单' }}
    </button>
  </view>
  <view v-else class="page"><view class="empty">未找到化验方案</view></view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { getOrder, getVisibleOrder, initiateAssay } from '@/store/batchOrderStore'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import { stepAssaySchemes } from '@/utils/qcProcessConfig'
import { pendingRecordForScheme } from '@/utils/batchExecution'

const orderId = ref('')
const stepNo = ref(1)
const schemeId = ref('')
const order = ref(null)
const user = ref(getUser())
const sampleLocation = ref('')
const submitting = ref(false)

const step = computed(
  () => order.value?.steps?.find((row) => Number(row.stepNo) === Number(stepNo.value)) || null,
)
const scheme = computed(
  () => stepAssaySchemes(step.value).find((row) => row.id === schemeId.value) || null,
)
const operable = computed(() =>
  Boolean(
    order.value &&
      step.value &&
      orderVisibleToUser(order.value, user.value) &&
      canOperateStep(step.value, user.value),
  ),
)

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  schemeId.value = query.schemeId || ''
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  user.value = getUser()
  reload()
})

function reload() {
  const visible = getVisibleOrder(orderId.value, user.value)
  order.value = visible || getOrder(orderId.value)
  if (!order.value || !scheme.value) return

  // 待检中不可再发：回执行页查看
  const pending = pendingRecordForScheme(order.value, stepNo.value, schemeId.value)
  if (pending?.taskId) {
    uni.showToast({ title: '已有待检单，请勿重复发起', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 400)
  }
}

function startAssay() {
  if (submitting.value) return
  if (!operable.value) {
    uni.showToast({ title: '非本岗阶段，不可发起', icon: 'none' })
    return
  }
  submitting.value = true
  try {
    const result = initiateAssay(
      orderId.value,
      stepNo.value,
      schemeId.value,
      sampleLocation.value,
      getUser()?.displayName || '',
    )
    const qcNo = result.record?.qcNo || result.task?.qcNo || ''
    uni.showToast({
      title: result.reused ? '已有待检单' : `已发起 ${qcNo}`,
      icon: 'success',
      duration: 1800,
    })
    setTimeout(() => uni.navigateBack(), 500)
  } catch (error) {
    submitting.value = false
    uni.showToast({ title: error.message || '发起失败', icon: 'none' })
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
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.title,
.section {
  font-size: 32rpx;
  font-weight: 600;
  color: $text-primary;
}

.section {
  display: block;
  margin-bottom: 12rpx;
}

.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.input {
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  box-sizing: border-box;
}

.btn {
  margin-top: 8rpx;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.btn.primary {
  background: $primary;
  color: #fff;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
