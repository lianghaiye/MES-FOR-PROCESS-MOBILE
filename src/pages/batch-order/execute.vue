<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <view class="card-head">
        <text class="title">{{ step.stepNo }}. {{ step.name }}</text>
        <StatusTag :text="gateText" />
      </view>
      <text class="hint">{{ order.batchNo }} · {{ order.productName }} · {{ order.workCenter || '—' }}</text>
      <text class="hint">执行岗位：{{ positionText }}</text>
      <text v-if="!operable" class="warn">非本岗阶段，仅可查看</text>
      <text v-else-if="confirmed" class="hint">已由 {{ confirmInfo.operator || '—' }} 于 {{ confirmInfo.at }} 确认</text>
      <text v-else class="hint">{{ gateTip }}</text>
    </view>

    <view v-if="step.targets.length" class="card">
      <text class="section">过程参数</text>
      <view v-for="target in step.targets" :key="target.key" class="field">
        <text class="field-label">{{ target.name }}（{{ target.min }}~{{ target.max }} {{ target.unit }}）</text>
        <input
          v-model="paramDraft[target.key]"
          class="input"
          type="digit"
          :disabled="confirmed || !operable"
          :placeholder="`设定 ${target.setValue}`"
        />
        <text v-if="latestParam(target)?.over" class="warn">最近一轮超限</text>
      </view>
      <button v-if="!confirmed && operable" class="btn ghost" @tap="saveParamRound">保存本轮参数</button>
      <view v-for="row in paramHistory" :key="row.round + row.key" class="record">
        第 {{ row.round }} 轮 {{ row.name }} {{ row.value }}{{ row.unit }} {{ row.over ? '超限' : '限内' }}
      </view>
    </view>

    <view v-if="feedLines.length" class="card">
      <text class="section">本步投料</text>
      <view v-for="line in feedLines" :key="line.id" class="line">
        <view class="step-head">
          <text>{{ line.itemName }}</text>
          <text class="meta">{{ modeText(line) }}</text>
        </view>
        <text class="hint">参考量 {{ refText(line) }}</text>
        <text v-if="postedText(line)" class="hint">{{ postedText(line) }}</text>
        <view v-if="!confirmed && operable" class="actions">
          <button class="btn-sm" size="mini" @tap="goFeed(line, false)">{{ linePosted(line) ? '再投' : '投料' }}</button>
          <button v-if="linePosted(line)" class="btn-sm plain" size="mini" @tap="goFeed(line, true)">补加</button>
        </view>
      </view>
      <button v-if="!confirmed && operable" class="btn ghost" @tap="goUnplanned">计划外投料</button>
    </view>

    <view v-if="step.samplePoints.length" class="card">
      <text class="section">取样</text>
      <view v-for="point in step.samplePoints" :key="point.code" class="field">
        <text class="field-label">{{ point.name }}（{{ point.min }}~{{ point.max }}{{ point.unit }}）</text>
        <input
          v-if="!confirmed && operable"
          v-model="sampleDraft[point.code]"
          class="input"
          type="digit"
          placeholder="实测值"
        />
        <button v-if="!confirmed && operable" class="btn ghost" @tap="savePoint(point)">记录本轮</button>
        <view v-for="row in samplesOf(point)" :key="row.round" class="record">
          第 {{ row.round }} 轮 {{ row.value }}{{ row.unit }} · {{ row.result }}
        </view>
      </view>
    </view>

    <view v-if="step.outputs.length" class="card">
      <text class="section">本步产出</text>
      <view v-for="output in step.outputs" :key="output.id" class="hint">
        {{ output.itemName }} → {{ output.destination }}
        {{ postedOutput(output) ? `已过账 ${postedOutput(output).qty} ${output.unit}` : '未过账' }}
      </view>
      <button v-if="confirmed && operable && hasUnpostedOutput" class="btn" @tap="goOutput">申请产出过账</button>
      <text v-else-if="!confirmed" class="hint">本步确认后才能申请产出过账</text>
    </view>

    <view v-if="!confirmed && operable" class="card">
      <text v-if="confirmHint" class="warn">{{ confirmHint }}</text>
      <button class="btn" @tap="doConfirm">确认本步</button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { confirmStep, getOrder, getVisibleOrder, listSelectableBatches, saveParams, saveSample } from '@/store/batchOrderStore'
import { gateLabel, isStepConfirmed, referenceText, stepConfirmErrors } from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const order = ref(null)
const user = ref(getUser())
const paramDraft = reactive({})
const sampleDraft = reactive({})

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)
const operable = computed(() =>
  Boolean(
    order.value &&
      step.value &&
      orderVisibleToUser(order.value, user.value) &&
      canOperateStep(step.value, user.value),
  ),
)
const positionText = computed(() => {
  const names = stepPositionNames(step.value)
  return names.length ? names.join('、') : '未指定岗位'
})
const confirmed = computed(() => (order.value && step.value ? isStepConfirmed(order.value, step.value.stepNo) : false))
const confirmInfo = computed(
  () => order.value?.confirmedSteps?.find((row) => row.stepNo === Number(stepNo.value)) || {},
)
const gateText = computed(() => (step.value ? gateLabel(step.value.releaseMode) : ''))
const gateTip = computed(() =>
  step.value?.releaseMode === 'hard'
    ? '硬放行：超限或取样待补加时不能确认，也不能产出。'
    : '只记录：超限留下本轮后仍可确认。',
)
const feedLines = computed(() =>
  (order.value?.feedLines || []).filter((line) => line.stepNo === Number(stepNo.value)),
)
const paramHistory = computed(() =>
  (order.value?.paramActuals || []).filter((row) => row.stepNo === Number(stepNo.value)),
)
const confirmHint = computed(() => {
  if (!order.value || !step.value || confirmed.value) return ''
  return stepConfirmErrors(order.value, step.value)[0] || ''
})
const hasUnpostedOutput = computed(() =>
  (step.value?.outputs || []).some(
    (output) => !(order.value?.outputsPosted || []).some((row) => row.outputId === output.id),
  ),
)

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
  order.value = visible || getOrder(orderId.value)
  if (!step.value) return
  step.value.targets.forEach((target) => {
    const last = latestParam(target)
    if (paramDraft[target.key] == null || paramDraft[target.key] === '') {
      paramDraft[target.key] = last ? String(last.value) : ''
    }
  })
}

function assertOperable() {
  if (!operable.value) throw new Error('非本岗阶段，不可操作')
}

function latestParam(target) {
  const rows = paramHistory.value.filter((row) => row.key === target.key)
  return rows.length ? rows[rows.length - 1] : null
}

function samplesOf(point) {
  return (order.value?.samples || []).filter(
    (row) => row.stepNo === Number(stepNo.value) && row.pointCode === point.code,
  )
}

function linePosted(line) {
  return (order.value?.feeds || []).some((feed) => feed.lineId === line.id && feed.stepNo === line.stepNo)
}

function refText(line) {
  return referenceText(line, order.value)
}

function postedText(line) {
  const rows = (order.value?.feeds || []).filter((feed) => feed.lineId === line.id)
  if (!rows.length) return ''
  const last = rows[rows.length - 1]
  const calc = last.calculatedQty == null ? '待计算' : last.calculatedQty
  return `最近实加 ${last.actualQty} ${line.unit}，计算量 ${calc}`
}

function modeText(line) {
  return { qty: '固定量', ratio: '配比', content: '按含量', assay: '化验公式' }[line.calcMode] || ''
}

function postedOutput(output) {
  return (order.value?.outputsPosted || []).find((row) => row.outputId === output.id) || null
}

function operator() {
  return getUser()?.displayName || ''
}

function saveParamRound() {
  try {
    assertOperable()
    saveParams(orderId.value, stepNo.value, { ...paramDraft }, operator())
    reload()
    const last = paramHistory.value[paramHistory.value.length - 1]
    uni.showToast({ title: last?.over ? '已记录，本轮超限' : '参数已记录', icon: 'none' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function savePoint(point) {
  try {
    assertOperable()
    saveSample(orderId.value, stepNo.value, point.code, sampleDraft[point.code], operator())
    reload()
    const last = samplesOf(point).at(-1)
    uni.showToast({ title: last?.result || '已记录', icon: 'none' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function goFeed(line, supplement) {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  const batches = listSelectableBatches(line.itemId)
  if (!batches.length) {
    uni.showToast({ title: '没有可投的合格或让步接收批次', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/batch-order/feed?id=${orderId.value}&stepNo=${stepNo.value}&lineId=${line.id}&supplement=${supplement ? 1 : 0}`,
  })
}

function goUnplanned() {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/batch-order/feed?id=${orderId.value}&stepNo=${stepNo.value}&unplanned=1`,
  })
}

function goOutput() {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  uni.navigateTo({ url: `/pages/batch-order/output?id=${orderId.value}&stepNo=${stepNo.value}` })
}

function doConfirm() {
  try {
    assertOperable()
    confirmStep(orderId.value, stepNo.value, operator())
    reload()
    uni.showToast({ title: '本步已确认', icon: 'success' })
  } catch (error) {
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
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card-head,
.step-head,
.actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.title,
.section {
  font-size: 32rpx;
  font-weight: 600;
}

.section {
  display: block;
  margin-bottom: 12rpx;
}

.hint,
.meta,
.record {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.field {
  margin-bottom: 16rpx;
}

.field-label {
  display: block;
  margin-bottom: 8rpx;
  font-size: 26rpx;
}

.input {
  height: 72rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.line {
  padding: 12rpx 0;
  border-top: 1rpx solid $border;
}

.btn,
.btn-sm {
  margin-top: 16rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
}

.btn-sm {
  margin-top: 12rpx;
  margin-right: 12rpx;
}

.plain {
  background: #fff;
  color: $primary;
  border: 1rpx solid $primary;
}

.ghost {
  background: $primary-light;
  color: $primary;
}

.warn {
  display: block;
  margin-top: 8rpx;
  color: $warning;
  font-size: 24rpx;
}
</style>
