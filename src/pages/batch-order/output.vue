<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <text class="section">申请产出过账</text>
      <text class="hint">{{ order.batchNo }} · {{ step.name }}。过账后生成产出批次，改判留在 Web。</text>
    </view>
    <view v-for="output in step.outputs" :key="output.id" class="card">
      <text class="name">{{ output.itemName }}</text>
      <text class="hint">去向 {{ output.destination }} · 预期 {{ expectedText(output) }}</text>
      <input v-model="qtyMap[output.id]" class="input" type="digit" placeholder="实际产出" />
    </view>
    <button class="btn" @tap="submit">提交过账</button>
  </view>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getOrder, postOutput } from '@/store/batchOrderStore'
import { outputExpectedQty } from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const order = ref(null)
const qtyMap = reactive({})

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  order.value = getOrder(orderId.value)
  ;(step.value?.outputs || []).forEach((output) => {
    if (qtyMap[output.id] == null) {
      const expected = outputExpectedQty(output, order.value)
      qtyMap[output.id] = expected == null ? '' : String(expected)
    }
  })
})

function expectedText(output) {
  const qty = outputExpectedQty(output, order.value)
  if (qty == null) return '待确认数量'
  return `${qty} ${output.unit}`
}

function submit() {
  try {
    const user = getUser()
    if (!orderVisibleToUser(order.value, user) || !canOperateStep(step.value, user)) {
      throw new Error('非本岗阶段，不可产出过账')
    }
    const rows = (step.value?.outputs || []).map((output) => ({
      outputId: output.id,
      qty: qtyMap[output.id],
    }))
    postOutput(orderId.value, stepNo.value, rows, user?.displayName || '')
    uni.showToast({ title: '产出已过账', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 400)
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

.input {
  margin-top: 16rpx;
  height: 72rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.btn {
  background: $primary;
  color: #fff;
  font-size: 28rpx;
}
</style>
