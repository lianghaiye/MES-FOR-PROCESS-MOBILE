<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <text class="title">第 {{ nextRound }} 轮实绩</text>
      <text class="hint">{{ order.batchNo }} · {{ step.stepNo }}. {{ step.name }}</text>
    </view>

    <view class="card">
      <view v-for="target in step.targets" :key="target.key" class="field">
        <text class="field-label">
          {{ target.name }}（设定 {{ target.setValue }}，{{ target.min }}~{{ target.max }}
          {{ target.unit }}）
        </text>
        <input
          v-model="draft[target.key]"
          class="input"
          type="digit"
          :placeholder="`请输入实测 ${target.unit || ''}`"
        />
      </view>
      <button class="btn" :disabled="saving" @tap="submit">保存本轮</button>
    </view>

    <view v-if="paramRounds.length" class="card">
      <text class="section">已录轮次</text>
      <view v-for="round in paramRounds" :key="round.round" class="round">
        <text class="round-title">第 {{ round.round }} 轮 · {{ round.at || '—' }}</text>
        <text v-for="row in round.rows" :key="row.key" class="hint" :class="{ over: row.over }">
          {{ row.name }} {{ row.value }}{{ row.unit }} {{ row.over ? '超限' : '限内' }}
        </text>
      </view>
    </view>
  </view>
  <view v-else class="page"><view class="empty">未找到步骤</view></view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getOrder, getVisibleOrder, saveParams } from '@/store/batchOrderStore'
import { isStepConfirmed } from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const order = ref(null)
const user = ref(getUser())
const draft = reactive({})
const saving = ref(false)

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)
const paramRows = computed(() =>
  (order.value?.paramActuals || []).filter((row) => row.stepNo === Number(stepNo.value)),
)
const nextRound = computed(() => {
  const max = paramRows.value.reduce((acc, row) => Math.max(acc, Number(row.round) || 0), 0)
  return max + 1
})
const paramRounds = computed(() => {
  const grouped = new Map()
  paramRows.value.forEach((row) => {
    const roundNo = Number(row.round) || 1
    if (!grouped.has(roundNo)) {
      grouped.set(roundNo, { round: roundNo, at: row.at || '', rows: [] })
    }
    grouped.get(roundNo).rows.push(row)
  })
  return [...grouped.values()].sort((a, b) => b.round - a.round)
})

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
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
  const next = visible || getOrder(orderId.value)
  order.value = next ? JSON.parse(JSON.stringify(next)) : null
  ;(step.value?.targets || []).forEach((target) => {
    if (draft[target.key] == null) draft[target.key] = ''
  })
}

function submit() {
  if (saving.value) return
  try {
    const current = getOrder(orderId.value)
    const currentStep = current?.steps?.find((row) => row.stepNo === Number(stepNo.value))
    if (!orderVisibleToUser(current, user.value) || !canOperateStep(currentStep, user.value)) {
      throw new Error('非本岗阶段，不可录入')
    }
    if (isStepConfirmed(current, stepNo.value)) throw new Error('本步已确认')
    saving.value = true
    saveParams(orderId.value, stepNo.value, { ...draft }, user.value?.displayName || '')
    uni.showToast({ title: `第 ${nextRound.value} 轮已保存`, icon: 'success' })
    setTimeout(() => uni.navigateBack(), 350)
  } catch (error) {
    saving.value = false
    uni.showToast({ title: error.message, icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx 24rpx 48rpx;
}

.card {
  background: $bg-card;
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.title,
.section {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
  color: $text-primary;
}

.section {
  margin-bottom: 8rpx;
}

.hint {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: $text-secondary;
}

.hint.over {
  color: #cf1322;
}

.field {
  margin-top: 16rpx;
}

.field:first-child {
  margin-top: 0;
}

.field-label {
  display: block;
  margin-bottom: 8rpx;
  font-size: 26rpx;
  color: $text-primary;
}

.input {
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 28rpx;
  box-sizing: border-box;
}

.btn {
  margin: 24rpx 0 0;
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.btn[disabled] {
  background: #d9d9d9;
  color: #fff;
}

.round {
  margin-top: 16rpx;
}

.round-title {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
