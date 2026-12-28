<template>
  <view class="page">
    <view class="card">
      <text class="section">基本信息</text>
      <view class="field">
        <text class="label">日期</text>
        <picker mode="date" :value="form.date" @change="onDate">
          <view class="picker">{{ form.date || '请选择' }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">班次</text>
        <picker :range="shiftLabels" :value="shiftIndex" @change="onShift">
          <view class="picker">{{ shiftLabels[shiftIndex] }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">工作中心</text>
        <picker :range="centerLabels" :value="centerIndex" @change="onCenter">
          <view class="picker">{{ centerLabels[centerIndex] || '请选择' }}</view>
        </picker>
      </view>
      <view v-if="showEnergy" class="field">
        <text class="label">用电量 (kWh)</text>
        <input v-model="form.electricityKwh" class="input" type="digit" placeholder="本班表计，选填" />
      </view>
      <view v-if="showEnergy" class="field">
        <text class="label">蒸汽 (t)</text>
        <input v-model="form.steamTon" class="input" type="digit" placeholder="选填" />
      </view>
      <view v-if="showEnergy" class="field">
        <text class="label">故障停时 (h)</text>
        <input v-model="form.downtimeHours" class="input" type="digit" placeholder="无故障可空" />
      </view>
      <view v-if="showEnergy" class="field">
        <text class="label">停时说明</text>
        <input v-model="form.downtimeReason" class="input" placeholder="设备或原因，选填" />
      </view>
      <view v-if="showCondition" class="field">
        <text class="label">装置工况</text>
        <textarea v-model="form.conditionNote" class="textarea" placeholder="无异常填「无」" />
      </view>
      <view v-if="showAlarm" class="field">
        <text class="label">报警</text>
        <textarea v-model="form.alarmNote" class="textarea" placeholder="无报警填「无」" />
      </view>
      <view v-if="showPermit" class="field">
        <text class="label">作业许可</text>
        <textarea v-model="form.permitNote" class="textarea" placeholder="无许可填「无」" />
      </view>
      <view v-for="sec in textSections" :key="sec.textKey" class="field">
        <text class="label">{{ sec.title || '说明' }}</text>
        <textarea v-model="form.textValues[sec.textKey]" class="textarea" placeholder="选填" />
      </view>
    </view>

    <view v-if="showStatus" class="card">
      <text class="section">本班状态</text>
      <text v-if="showFeed || showOutput || showAssay" class="hint">投料 {{ (form.feedRows || []).length }} 种，产出 {{ (form.outputRows || []).length }} 种，化验 {{ (form.assayRows || []).length }} 单</text>
      <text v-if="showRunning || showPendingQc || showPendingOutputs" class="hint">执行中批次 {{ (form.facts.runningOrders || []).length }}，待质检 {{ (form.facts.pendingQc || []).length }}，待处置产出 {{ (form.facts.pendingOutputs || []).length }}</text>
      <text v-if="showParams || showTanks || showChecks" class="hint">过程参数 {{ (form.facts.processParams || []).length }}，罐体液位 {{ (form.facts.tankLevels || []).length }}，点检巡检异常 {{ (form.facts.checkIssues || []).length }}</text>
      <button class="btn-plain" size="mini" @tap="reloadFacts">刷新本班状态</button>
    </view>

    <view v-if="showLeftovers" class="card">
      <text class="section">遗留事项</text>
      <view v-for="(item, index) in form.leftovers" :key="item.id" class="leftover">
        <input v-model="item.content" class="input" placeholder="事项，必填" />
        <input v-model="item.owner" class="input" placeholder="责任人" />
        <input v-model="item.dueText" class="input" placeholder="期限" />
        <text class="remove" @tap="form.leftovers.splice(index, 1)">移除</text>
      </view>
      <button class="btn-plain" size="mini" @tap="addLeftover">添加事项</button>
    </view>

    <button class="btn" @tap="save(false)">{{ showFlow ? '暂存' : '保存' }}</button>
    <button v-if="showFlow" class="btn submit" @tap="save(true)">交班提交</button>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getUser, isLoggedIn } from '@/utils/auth'
import {
  SHIFT_OPTIONS,
  buildEmptyShiftReportForm,
  collectHandoverFacts,
  getShiftEnergyReport,
  listHandoverWorkCenters,
  saveShiftEnergyReport,
  submitShiftEnergyReport,
} from '@/utils/shiftEnergyReportBridge'
import {
  enabledTextSections,
  resolveShiftReportTemplate,
  templateHasSection,
} from '@/utils/shiftReportTemplateBridge'

const editingId = ref('')
const centers = listHandoverWorkCenters()
const empty = buildEmptyShiftReportForm()
const form = reactive({
  date: empty.date,
  shift: empty.shift,
  workCenterId: empty.workCenterId,
  electricityKwh: '',
  steamTon: '',
  downtimeHours: '',
  downtimeReason: '',
  remark: '',
  conditionNote: '',
  alarmNote: '',
  permitNote: '',
  leftovers: empty.leftovers,
  facts: empty.facts,
  feedRows: [],
  outputRows: [],
  assayRows: [],
  templateId: '',
  textValues: { abnormalities: '', remark: '' },
})

const currentTemplate = computed(() =>
  resolveShiftReportTemplate({
    templateId: form.templateId,
    workCenterId: form.workCenterId,
  }),
)
const showEnergy = computed(() => templateHasSection(currentTemplate.value, 'energy'))
const showFeed = computed(() => templateHasSection(currentTemplate.value, 'feed_summary'))
const showOutput = computed(() => templateHasSection(currentTemplate.value, 'output_summary'))
const showAssay = computed(() => templateHasSection(currentTemplate.value, 'assay_summary'))
const showCondition = computed(() => templateHasSection(currentTemplate.value, 'condition_note'))
const showAlarm = computed(() => templateHasSection(currentTemplate.value, 'alarm_note'))
const showPermit = computed(() => templateHasSection(currentTemplate.value, 'permit_note'))
const showRunning = computed(() => templateHasSection(currentTemplate.value, 'running_orders'))
const showPendingQc = computed(() => templateHasSection(currentTemplate.value, 'pending_qc'))
const showPendingOutputs = computed(() => templateHasSection(currentTemplate.value, 'pending_outputs'))
const showParams = computed(() => templateHasSection(currentTemplate.value, 'process_params'))
const showTanks = computed(() => templateHasSection(currentTemplate.value, 'tank_levels'))
const showChecks = computed(() => templateHasSection(currentTemplate.value, 'check_issues'))
const showLeftovers = computed(() => templateHasSection(currentTemplate.value, 'leftovers'))
const showFlow = computed(() => templateHasSection(currentTemplate.value, 'handover_flow'))
const showStatus = computed(
  () =>
    showFeed.value ||
    showOutput.value ||
    showAssay.value ||
    showRunning.value ||
    showPendingQc.value ||
    showPendingOutputs.value ||
    showParams.value ||
    showTanks.value ||
    showChecks.value,
)
const textSections = computed(() => enabledTextSections(currentTemplate.value))

const shiftLabels = SHIFT_OPTIONS.map((row) => row.label)
const centerLabels = centers.map((row) => row.name)
const shiftIndex = computed(() => Math.max(0, SHIFT_OPTIONS.findIndex((row) => row.value === form.shift)))
const centerIndex = computed(() => Math.max(0, centers.findIndex((row) => row.id === form.workCenterId)))

onLoad((query) => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (!query.id) return
  const row = getShiftEnergyReport(query.id)
  if (!row) {
    uni.showToast({ title: '记录不存在', icon: 'none' })
    return
  }
  if (row.status !== 'draft' && row.status !== 'rejected') {
    uni.redirectTo({ url: `/pages/shift-energy/detail?id=${row.id}` })
    return
  }
  editingId.value = row.id
  form.date = row.date
  form.shift = row.shift
  form.workCenterId = row.workCenterId || form.workCenterId
  form.electricityKwh = row.electricityKwh ? String(row.electricityKwh) : ''
  form.steamTon = row.steamTon ? String(row.steamTon) : ''
  form.downtimeHours = row.downtimeHours ? String(row.downtimeHours) : ''
  form.downtimeReason = row.downtimeReason || ''
  form.remark = row.remark || ''
  form.templateId = row.templateId || ''
  form.textValues = {
    abnormalities: row.textValues?.abnormalities ?? row.abnormalities ?? '',
    remark: row.textValues?.remark ?? row.remark ?? '',
  }
  form.conditionNote = row.conditionNote || ''
  form.alarmNote = row.alarmNote || ''
  form.permitNote = row.permitNote || ''
  form.leftovers = (row.leftovers || []).map((item) => ({ ...item }))
  form.facts = row.facts || collectHandoverFacts(row.date, row.shift, form.workCenterId)
  form.feedRows = row.feedRows || []
  form.outputRows = row.outputRows || []
  form.assayRows = row.assayRows || []
  uni.setNavigationBarTitle({ title: '编辑班组交班' })
})

function reloadFacts() {
  form.facts = collectHandoverFacts(form.date, form.shift, form.workCenterId)
}

function onDate(event) {
  form.date = event.detail.value
  reloadFacts()
}

function onShift(event) {
  form.shift = SHIFT_OPTIONS[Number(event.detail.value)].value
  reloadFacts()
}

function onCenter(event) {
  form.workCenterId = centers[Number(event.detail.value)]?.id || form.workCenterId
  if (!editingId.value) {
    const next = buildEmptyShiftReportForm(form.workCenterId)
    form.leftovers = next.leftovers
  }
  reloadFacts()
}

function addLeftover() {
  form.leftovers.push({
    id: `lo-${Date.now().toString(36)}`,
    content: '',
    owner: '',
    dueText: '',
    status: 'open',
    carriedShifts: 0,
  })
}

function save(submit) {
  try {
    if (submit) {
      if (showCondition.value && !String(form.conditionNote || '').trim()) {
        throw new Error('请填写装置工况，无异常填「无」')
      }
      if (showAlarm.value && !String(form.alarmNote || '').trim()) {
        throw new Error('请填写报警，无报警填「无」')
      }
      if (showPermit.value && !String(form.permitNote || '').trim()) {
        throw new Error('请填写作业许可，无许可填「无」')
      }
    }
    const row = saveShiftEnergyReport(
      {
        ...form,
        remark: form.textValues.remark || form.remark,
        templateId: currentTemplate.value?.id || form.templateId,
      },
      editingId.value,
      getUser()?.displayName || '',
    )
    if (submit) submitShiftEnergyReport(row.id)
    uni.showToast({ title: submit ? '已提交' : '保存成功', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 400)
  } catch (error) {
    uni.showToast({ title: error.message || '保存失败', icon: 'none' })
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
  margin-bottom: 20rpx;
  padding: 24rpx;
  background: $bg-card;
  border-radius: $radius;
}
.section {
  display: block;
  margin-bottom: 8rpx;
  font-size: 32rpx;
  font-weight: 600;
}
.field {
  margin-top: 20rpx;
}
.label {
  display: block;
  margin-bottom: 8rpx;
  color: $text-secondary;
  font-size: 26rpx;
}
.picker,
.input,
.textarea {
  width: 100%;
  box-sizing: border-box;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 28rpx;
}
.picker,
.input {
  height: 72rpx;
  line-height: 72rpx;
  padding: 0 20rpx;
  margin-top: 8rpx;
}
.textarea {
  min-height: 140rpx;
  padding: 16rpx 20rpx;
}
.hint {
  display: block;
  margin: 8rpx 0;
  color: $text-secondary;
  font-size: 24rpx;
}
.leftover {
  margin-top: 16rpx;
}
.remove {
  color: #ff4d4f;
  font-size: 24rpx;
}
.btn,
.btn-plain {
  margin-top: 16rpx;
}
.btn {
  background: $primary;
  color: #fff;
}
.submit {
  margin-top: 12rpx;
}
</style>
