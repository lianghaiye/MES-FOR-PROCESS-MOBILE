<template>
  <view v-if="order" class="page">
    <view class="card">
      <text class="no">{{ order.batchNo }}</text>
      <text class="hint">{{ order.productionRouteName || '多配方' }} · {{ order.productName }}</text>
      <text class="hint">只读。投料、产出、确认请回到主令选择槽次。</text>
    </view>
    <view v-for="formula in formulas" :key="formula.stageId" class="card">
      <text class="section">{{ formula.formulaName }}</text>
      <view v-for="charge in chargesOf(formula.stageId)" :key="charge.id" class="charge">
        <view class="head">
          <text class="name">{{ charge.batchNo }}</text>
          <text class="state">第 {{ charge.campaignSeq || 1 }} 槽 · {{ chargeState(charge) }}</text>
        </view>
        <view v-for="step in charge.steps || []" :key="step.stepNo" class="step">
          <text>{{ step.stepNo }}. {{ step.name }}</text>
          <text class="state">{{ stepConfirmed(charge, step) ? '已确认' : '未确认' }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getVisibleOrder, listAllOrders } from '@/store/batchOrderStore'
import { isLoggedIn } from '@/utils/auth'
import { listFormulaCharges, listRouteFormulas } from '@/utils/routeInstruction'

const orderId = ref('')
const order = ref(null)

const formulas = computed(() => (order.value ? listRouteFormulas(listAllOrders(), order.value.id) : []))

onLoad((query) => {
  orderId.value = query.id || ''
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  order.value = getVisibleOrder(orderId.value)
})

function chargesOf(stageId) {
  return listFormulaCharges(listAllOrders(), order.value?.id, stageId)
}

function stepConfirmed(charge, step) {
  return (charge.confirmedSteps || []).some((row) => Number(row.stepNo) === Number(step.stepNo))
}

function chargeState(item) {
  if (item.status === 'done') return '完成'
  const steps = item.steps || []
  if (steps.length && steps.every((step) => stepConfirmed(item, step))) return '已确认'
  return '执行中'
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: 12px;
  background: #f5f6f7;
}
.card {
  margin-bottom: 8px;
  padding: 12px 16px;
  background: #fff;
  border-radius: 8px;
}
.no {
  display: block;
  font-size: 16px;
  font-weight: 600;
  color: #1f2329;
}
.section {
  display: block;
  margin-bottom: 8px;
  font-size: 16px;
  font-weight: 600;
  color: #1f2329;
}
.hint,
.state {
  display: block;
  margin-top: 4px;
  font-size: 13px;
  color: #4e5969;
}
.charge {
  padding-top: 8px;
  border-top: 1px dashed #e8e8e8;
}
.head,
.step {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.name {
  font-size: 14px;
  color: #1f2329;
}
.step {
  margin-top: 4px;
  font-size: 13px;
  color: #4e5969;
}
</style>
