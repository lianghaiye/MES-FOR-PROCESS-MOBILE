<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <text class="title">确认本步 · {{ step.stepNo }}. {{ step.name }}</text>
      <text class="hint">{{ order.batchNo }} · {{ order.productName }}</text>
      <text class="hint">确认后不能再记过程实绩和过程化验。投料和产出在整单完成前仍可继续。</text>
    </view>

    <view v-if="operable && !confirmed" class="card">
      <text class="section">本轮实绩</text>
      <template v-if="step.targets.length">
        <text class="hint">可先记多轮，确认时以最后一轮为准。留空则沿用已有末轮。</text>
        <view v-for="target in step.targets" :key="target.key" class="field">
          <text class="field-label">
            {{ target.name }}（设定 {{ target.setValue }}，{{ target.min }}~{{ target.max }}
            {{ target.unit }}）
          </text>
          <input
            v-model="paramDraft[target.key]"
            class="input"
            type="digit"
            :placeholder="paramPlaceholder(target)"
          />
        </view>
        <button class="btn secondary save-round" @tap="saveRoundOnly">保存本轮</button>
      </template>
      <text v-else class="hint">本步没有过程参数，无需填写本轮实绩。</text>
    </view>

    <view v-if="operable && !confirmed" class="card">
      <text class="section">通用记录</text>
      <text class="hint">操作人默认当前用户，可多选；操作时间默认带出，可改。执行设备在确认时选择，有候选从候选中选，没有候选从在用设备中选。出料量、备注选填。</text>
      <view class="field">
        <text class="field-label">操作人</text>
        <view class="input picker-input" @tap="openOperatorPicker">
          <text :class="{ placeholder: !recordForm.operator }">
            {{ recordForm.operator || '请选择操作人（可多选）' }}
          </text>
          <text class="picker-arrow">选择</text>
        </view>
      </view>
      <view class="field">
        <text class="field-label">操作时间</text>
        <view class="time-row">
          <picker mode="date" :value="recordForm.date" @change="onPickDate">
            <view class="input">{{ recordForm.date || '选择日期' }}</view>
          </picker>
          <picker mode="time" :value="recordForm.time" @change="onPickTime">
            <view class="input">{{ recordForm.time || '选择时间' }}</view>
          </picker>
        </view>
      </view>
      <view class="field">
        <text class="field-label">执行设备</text>
        <picker
          v-if="equipmentOptions.length"
          mode="selector"
          :range="equipmentNames"
          :value="equipmentIndex < 0 ? 0 : equipmentIndex"
          @change="onPickEquipment"
        >
          <view class="input">{{ equipmentLabel }}</view>
        </picker>
        <text v-else class="hint">没有可执行设备</text>
      </view>
      <view class="field">
        <text class="field-label">出料量{{ outputUnitLabel }}（选填）</text>
        <input v-model="recordForm.outputQty" class="input" type="digit" placeholder="本步主流转出量" />
      </view>
      <view class="field">
        <text class="field-label">操作备注（选填）</text>
        <textarea v-model="recordForm.remark" class="textarea" auto-height placeholder="选填" />
      </view>
    </view>

    <view v-if="blockers.length" class="card blockers">
      <text class="section">尚不能确认</text>
      <text v-for="(item, index) in blockers" :key="index" class="blocker">· {{ item }}</text>
      <button class="btn secondary" @tap="goBackExecute">返回继续执行</button>
    </view>

    <template v-else>
      <view class="card">
        <text class="section">确认前核对</text>
        <text class="check">投料：{{ feedSummary }}</text>
        <text class="check">产出：{{ outputSummary }}</text>
        <text class="check">过程参数：{{ paramSummary }}</text>
        <text class="check">过程化验：{{ assaySummary }}</text>
        <text class="check">门禁：{{ gateText }}</text>
      </view>

      <view class="footer">
        <button class="btn secondary" @tap="goBackExecute">返回</button>
        <button class="btn primary" @tap="askConfirm">确认本步</button>
      </view>
    </template>
  </view>
  <view v-else class="page"><view class="empty">未找到步骤</view></view>

  <SelectPersonSheet v-model:open="operatorPickerOpen" :selected="operatorNames" @confirm="onOperatorsPicked" />
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import SelectPersonSheet from '@/components/SelectPersonSheet.vue'
import { confirmStep, getOrder, getVisibleOrder, isBatchStepSequential, saveParams } from '@/store/batchOrderStore'
import { stepEquipmentOptions } from '@/mock/stepEquipment'
import {
  gateLabel,
  getStepQcRecords,
  isAssayResultPass,
  isStepConfirmed,
  outputExpectedQty,
  round3,
  stepConfirmErrors,
} from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import { stepAssaySchemes } from '@/utils/qcProcessConfig'

function splitOperators(value) {
  return String(value || '')
    .split(/[、,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function joinOperators(names) {
  return [...new Set((names || []).map((item) => String(item || '').trim()).filter(Boolean))].join('、')
}

const orderId = ref('')
const stepNo = ref(1)
const order = ref(null)
const user = ref(getUser())
const paramDraft = reactive({})
const recordForm = reactive({
  operator: '',
  date: '',
  time: '',
  equipmentId: '',
  outputQty: '',
  remark: '',
})
const operatorPickerOpen = ref(false)
const operatorNames = computed(() => splitOperators(recordForm.operator))

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)
/** 出料量跟本指令主产品主单位 */
const outputUnitLabel = computed(() => {
  const unit = String(order.value?.unit || '').trim()
  return unit ? `（${unit}）` : ''
})
const operable = computed(() =>
  Boolean(
    order.value &&
      step.value &&
      orderVisibleToUser(order.value, user.value) &&
      canOperateStep(step.value, user.value),
  ),
)
const confirmed = computed(() =>
  Boolean(order.value && step.value && isStepConfirmed(order.value, step.value.stepNo)),
)
const gateText = computed(() => (step.value ? gateLabel(step.value.releaseMode) : ''))
const blockers = computed(() => {
  if (!order.value || !step.value) return ['步骤不存在']
  if (!operable.value) return ['非本岗阶段，不可确认']
  if (isStepConfirmed(order.value, step.value.stepNo)) return ['本步已确认']
  return stepConfirmErrors(order.value, step.value, { sequential: isBatchStepSequential() }).filter(
    (msg) => !String(msg).startsWith('请记录'),
  )
})
const equipmentOptions = computed(() => stepEquipmentOptions(step.value))
const equipmentNames = computed(() => equipmentOptions.value.map((row) => row.name))
const equipmentIndex = computed(() =>
  equipmentOptions.value.findIndex((row) => row.id === recordForm.equipmentId),
)
const equipmentLabel = computed(() => {
  const found = equipmentOptions.value.find((row) => row.id === recordForm.equipmentId)
  return found ? found.name : '请选择执行设备'
})
const feedSummary = computed(() => {
  const lines = (order.value?.feedLines || []).filter((line) => line.stepNo === Number(stepNo.value))
  if (!lines.length) return '本步无计划投料'
  const posted = lines.filter((line) =>
    (order.value?.feeds || []).some((feed) => feed.lineId === line.id && feed.stepNo === line.stepNo),
  ).length
  const pending = lines.length - posted
  if (!pending) return `${posted}/${lines.length} 行已过账`
  return `${posted}/${lines.length} 行已过账，${pending} 行本步未投`
})
const paramSummary = computed(() => {
  const targets = step.value?.targets || []
  if (!targets.length) return '本步无过程参数'
  const rows = (order.value?.paramActuals || []).filter((row) => row.stepNo === Number(stepNo.value))
  if (!rows.length) return '尚未录入'
  const roundNo = rows.reduce((max, row) => Math.max(max, Number(row.round) || 0), 0)
  const last = rows.filter((row) => Number(row.round) === roundNo)
  const text = last.map((row) => `${row.name} ${row.value}${row.unit || ''} ${row.over ? '超限' : '限内'}`).join('，')
  return `第 ${roundNo} 轮 ${text}`
})
const outputSummary = computed(() => {
  const outputs = step.value?.outputs || []
  if (!outputs.length) return '本步无计划产出'
  const posted = order.value?.outputsPosted || []
  const assays = order.value?.outputQcRecords || []
  return outputs
    .map((output) => {
      const rows = posted.filter(
        (row) => row.outputId === output.id && Number(row.stepNo) === Number(stepNo.value),
      )
      const role = { main: '主产品', co: '联产品', by: '副产品', recycle: '回收料', waste: '废弃物' }[output.role] || '产出'
      const expected = outputExpectedQty(output, order.value)
      const total = round3(rows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0))
      const unit = output.unit || ''
      const state = rows.length
        ? `已产 ${total}${expected == null ? '' : `/${expected}`} ${unit}（${rows.length} 次）`
        : '未登记'
      const sheet = assays.filter(
        (row) =>
          Number(row.stepNo) === Number(stepNo.value) &&
          row.itemId === output.itemId &&
          (!row.role || row.role === output.role),
      )
      const assayText = sheet.length
        ? `，化验 ${sheet.map((row) => row.qcResult || row.qcStatus || '待质检').join('/')}`
        : ''
      return `${role} ${output.itemName} ${state}${assayText}`
    })
    .join('；')
})
const assaySummary = computed(() => {
  const schemes = stepAssaySchemes(step.value)
  if (!schemes.length) return '本步无过程化验方案'
  const parts = schemes.map((scheme) => {
    const launched = getStepQcRecords(order.value, step.value.stepNo).filter(
      (row) => String(row.schemeId || '') === String(scheme.id || ''),
    )
    if (!launched.length) return `${scheme.name}未完成`
    const latestByItem = new Map()
    launched.forEach((row) => {
      latestByItem.set(String(row.itemId || row.itemCode || '_'), row)
    })
    const parts = [...latestByItem.values()].map((row) => {
      const name = row.itemName || scheme.name
      if (row.qcStatus !== '已完成') return `${name}未完成`
      if (scheme.hardGate && !isAssayResultPass(row.qcResult)) return `${name}${row.qcResult}`
      return `${name}${row.qcResult || '已完成'}`
    })
    return parts.join('、')
  })
  const total = getStepQcRecords(order.value, step.value.stepNo).length
  return `${parts.join('；')}（检单 ${total}）`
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
    if (paramDraft[target.key] == null) paramDraft[target.key] = ''
  })
  if (!recordForm.operator) recordForm.operator = user.value?.displayName || ''
  if (!recordForm.date || !recordForm.time) {
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    if (!recordForm.date) recordForm.date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    if (!recordForm.time) recordForm.time = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  }
  if (!recordForm.equipmentId && equipmentOptions.value.length === 1) {
    recordForm.equipmentId = equipmentOptions.value[0].id
  }
}

function onPickDate(event) {
  recordForm.date = event.detail.value
}

function onPickTime(event) {
  recordForm.time = event.detail.value
}

function onPickEquipment(event) {
  const index = Number(event.detail.value)
  recordForm.equipmentId = equipmentOptions.value[index]?.id || ''
}

function openOperatorPicker() {
  operatorPickerOpen.value = true
}

function onOperatorsPicked(names) {
  recordForm.operator = joinOperators(names)
}

function operatedAtText() {
  if (!recordForm.date || !recordForm.time) return ''
  const time = recordForm.time.length === 5 ? `${recordForm.time}:00` : recordForm.time
  return `${recordForm.date} ${time}`
}

function latestParam(target) {
  const rows = (order.value?.paramActuals || []).filter(
    (row) => row.stepNo === Number(stepNo.value) && row.key === target.key,
  )
  if (!rows.length) return null
  return rows.reduce((latest, row) => ((Number(row.round) || 0) >= (Number(latest.round) || 0) ? row : latest))
}

function paramPlaceholder(target) {
  const last = latestParam(target)
  if (!last) return `请输入实测 ${target.unit || ''}`
  return `留空沿用 ${last.value}${target.unit || ''}`
}

function draftedParamValues() {
  const targets = step.value?.targets || []
  const values = {}
  let filled = 0
  targets.forEach((target) => {
    const raw = String(paramDraft[target.key] ?? '').trim()
    values[target.key] = raw
    if (raw) filled += 1
  })
  return { values, filled, total: targets.length }
}

function goBackExecute() {
  uni.navigateBack({
    fail() {
      uni.redirectTo({
        url: `/pages/batch-order/execute?id=${orderId.value}&stepNo=${stepNo.value}`,
      })
    },
  })
}

function saveRoundOnly() {
  try {
    if (!operable.value) throw new Error('非本岗阶段，不可录入')
    if (confirmed.value) throw new Error('本步已确认')
    const drafted = draftedParamValues()
    if (!drafted.filled) throw new Error('请填写过程实绩')
    if (drafted.filled < drafted.total) throw new Error('过程实绩请填写完整')
    saveParams(orderId.value, stepNo.value, drafted.values, getUser()?.displayName || '')
    ;(step.value?.targets || []).forEach((target) => {
      paramDraft[target.key] = ''
    })
    reload()
    uni.showToast({ title: '已记为本轮', icon: 'success' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function askConfirm() {
  if (blockers.value.length) {
    uni.showToast({ title: blockers.value[0], icon: 'none' })
    return
  }
  uni.showModal({
    title: '确认本步？',
    content: `「${step.value?.name || '本步'}」确认后不能再记过程实绩和过程化验。投料和产出在整单完成前仍可继续。`,
    confirmText: '确认',
    confirmColor: '#307068',
    success(res) {
      if (!res.confirm) return
      submit()
    },
  })
}

function submit() {
  try {
    if (!operable.value) throw new Error('非本岗阶段，不可确认')
    if (blockers.value.length) throw new Error(blockers.value[0])
    const drafted = draftedParamValues()
    if (drafted.filled && drafted.filled < drafted.total) {
      throw new Error('过程实绩请填写完整，或全部留空')
    }
    if (drafted.filled) {
      const overTarget = (step.value?.targets || []).find((target) => {
        const value = Number(drafted.values[target.key])
        return (
          (target.min != null && target.min !== '' && value < Number(target.min)) ||
          (target.max != null && target.max !== '' && value > Number(target.max))
        )
      })
      if (overTarget) {
        const value = Number(drafted.values[overTarget.key])
        if (overTarget.min != null && overTarget.min !== '' && value < Number(overTarget.min)) {
          throw new Error(`${overTarget.name}低于下限 ${overTarget.min}`)
        }
        throw new Error(`${overTarget.name}高于上限 ${overTarget.max}`)
      }
      saveParams(orderId.value, stepNo.value, drafted.values, getUser()?.displayName || '')
    }
    if (!String(recordForm.operator || '').trim()) throw new Error('请选择操作人')
    if (!operatedAtText()) throw new Error('请填写操作时间')
    if (!recordForm.equipmentId) throw new Error('请选择执行设备')
    confirmStep(orderId.value, stepNo.value, {
      operator: recordForm.operator.trim(),
      at: operatedAtText(),
      equipmentId: recordForm.equipmentId,
      outputQty: recordForm.outputQty,
      remark: recordForm.remark,
    })
    uni.showToast({ title: '本步已确认', icon: 'success' })
    setTimeout(() => {
      uni.redirectTo({
        url: `/pages/batch-order/execute?id=${orderId.value}&stepNo=${stepNo.value}`,
      })
    }, 400)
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
  margin-bottom: 12rpx;
}

.hint,
.check,
.blocker {
  display: block;
  margin-top: 10rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: $text-secondary;
}

.blockers {
  border: 1rpx solid #ffd591;
  background: #fff7e6;
}

.blocker {
  color: #ad6800;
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

.picker-input {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
}

.picker-input .placeholder {
  color: #86909c;
}

.picker-arrow {
  flex-shrink: 0;
  color: $primary;
  font-size: 26rpx;
}

.footer {
  display: flex;
  gap: 16rpx;
  margin-top: 12rpx;
}

.btn {
  flex: 1;
  margin: 0;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.btn.secondary {
  background: #f2f3f5;
  color: $text-primary;
}

.save-round {
  width: 100%;
  margin-top: 20rpx;
  flex: none;
}

.btn.primary {
  background: #307068;
  color: #fff;
}

.time-row {
  display: flex;
  gap: 16rpx;
}

.time-row picker {
  flex: 1;
}

.textarea {
  width: 100%;
  min-height: 120rpx;
  padding: 16rpx 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 28rpx;
  box-sizing: border-box;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
