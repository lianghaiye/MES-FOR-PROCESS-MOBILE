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
    </view>

    <view class="card">
      <text class="section">岗位交班</text>
      <text v-if="!postRows.length" class="hint">本班还没有已提交的岗位交班</text>
      <view v-for="item in postRows" :key="item.id" class="leftover">
        <text>{{ item.position }} · {{ item.reporter }}</text>
        <text class="hint">异常 {{ item.textValues?.abnormalities || item.abnormalities || '—' }}</text>
        <text v-if="(item.equipmentRows || []).length" class="hint">{{ equipmentSummary(item) }}</text>
      </view>
      <button class="btn-plain" size="mini" @tap="applyPost">带入汇总</button>
    </view>

    <view v-for="sec in fillSections" :key="sec.id || sec.type + (sec.textKey || '')">
      <view v-if="sec.type === 'feed_summary'" class="card">
        <text class="section">{{ sec.title || '投料汇总' }}</text>
        <text class="hint">投料 {{ (form.feedRows || []).length }} 种</text>
        <button class="btn-plain" size="mini" @tap="reloadFacts">刷新本班状态</button>
      </view>
      <view v-else-if="sec.type === 'output_summary'" class="card">
        <text class="section">{{ sec.title || '产出汇总' }}</text>
        <text class="hint">产出 {{ (form.outputRows || []).length }} 种</text>
        <button class="btn-plain" size="mini" @tap="reloadFacts">刷新本班状态</button>
      </view>
      <view v-else-if="sec.type === 'assay_summary'" class="card">
        <text class="section">{{ sec.title || '化验' }}</text>
        <text class="hint">本班化验 {{ (form.assayRows || []).length }} 单</text>
        <text class="hint">待质检 {{ (form.facts?.pendingQc || []).length }} 单</text>
        <button class="btn-plain" size="mini" @tap="reloadFacts">刷新本班状态</button>
      </view>
      <view v-else-if="sec.type === 'energy'" class="card">
        <text class="section">{{ sec.title || '能耗与停时' }}</text>
        <view class="field">
          <text class="label">用电量 (kWh)</text>
          <input v-model="form.electricityKwh" class="input" type="digit" placeholder="本班表计，选填" />
        </view>
        <view class="field">
          <text class="label">蒸汽 (t)</text>
          <input v-model="form.steamTon" class="input" type="digit" placeholder="选填" />
        </view>
        <view class="field">
          <text class="label">故障停时 (h)</text>
          <input v-model="form.downtimeHours" class="input" type="digit" placeholder="无故障可空" />
        </view>
        <view class="field">
          <text class="label">停时说明</text>
          <input v-model="form.downtimeReason" class="input" placeholder="设备或原因，选填" />
        </view>
      </view>
      <view v-else-if="sec.type === 'equipment_run'" class="card">
        <text class="section">{{ sec.title || '设备运行' }}</text>
        <text class="hint">工人填完后可带入汇总，班长可改。没有作业填 0。</text>
        <view v-for="row in form.equipmentRows" :key="row.deviceId" class="device">
          <text class="device-name">{{ row.deviceName }}{{ row.sourceReporter ? ` · ${row.sourceReporter}` : '' }}</text>
          <view v-for="metric in metricsOfKind(row.metricKind)" :key="metric.key" class="field">
            <text class="label">{{ metric.label }}{{ metric.unit ? ` (${metric.unit})` : '' }}</text>
            <input
              v-model="row[metric.key]"
              class="input"
              :type="metric.numeric ? 'digit' : 'text'"
              :placeholder="metric.numeric ? '没有填 0' : '如 00:00'"
            />
          </view>
        </view>
      </view>
      <view v-else-if="sec.type === 'text'" class="card">
        <text class="section">{{ sec.title || '说明' }}</text>
        <textarea
          v-model="form.textValues[sec.textKey]"
          class="textarea"
          :placeholder="sec.textKey === 'abnormalities' ? '本班异常写在这里，没有填「无」' : '选填'"
        />
      </view>
      <view v-else-if="isFactSection(sec.type)" class="card">
        <text class="section">{{ sec.title || factSectionLabel(sec.type) }}</text>
        <text class="hint">{{ factSectionCount(sec.type) }}</text>
        <button class="btn-plain" size="mini" @tap="reloadFacts">刷新本班状态</button>
      </view>
      <view v-else-if="sec.type === 'leftovers'" class="card">
        <text class="section">{{ sec.title || '遗留事项' }}</text>
        <view v-for="(item, index) in form.leftovers" :key="item.id" class="leftover">
          <input v-model="item.content" class="input" placeholder="事项，必填" />
          <input v-model="item.owner" class="input" placeholder="责任人" />
          <input v-model="item.dueText" class="input" placeholder="期限" />
          <text class="remove" @tap="form.leftovers.splice(index, 1)">移除</text>
        </view>
        <button class="btn-plain" size="mini" @tap="addLeftover">添加事项</button>
      </view>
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
  enabledSections,
  resolveShiftReportTemplate,
  templateEquipmentRunItems,
  templateHasSection,
} from '@/utils/shiftReportTemplateBridge'
import {
  buildEquipmentRunRows,
  equipmentRowFilled,
  formatEquipmentRunLine,
  mergeEquipmentRunFromPosts,
  metricsOfKind,
} from '@/utils/shiftEquipmentRun'
import {
  buildPostHandoverPrefill,
  listSubmittedPostHandovers,
} from '@/utils/shiftPostHandoverBridge'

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
  equipmentRows: empty.equipmentRows || [],
})

const currentTemplate = computed(() =>
  resolveShiftReportTemplate({
    templateId: form.templateId,
    workCenterId: form.workCenterId,
  }),
)
const showEquipmentRun = computed(() => templateHasSection(currentTemplate.value, 'equipment_run'))
const showFlow = computed(() => templateHasSection(currentTemplate.value, 'handover_flow'))
const fillSections = computed(() =>
  enabledSections(currentTemplate.value).filter(
    (sec) => sec.type !== 'attendance' && sec.type !== 'handover_flow',
  ),
)

function isFactSection(type) {
  return ['pending_outputs', 'process_params', 'check_issues'].includes(type)
}

function factSectionLabel(type) {
  return {
    pending_qc: '待质检',
    pending_outputs: '待处置产出',
    process_params: '过程参数',
    check_issues: '点检巡检异常',
  }[type] || '本班状态'
}

function factSectionCount(type) {
  const facts = form.facts || {}
  const map = {
    pending_qc: (facts.pendingQc || []).length,
    pending_outputs: (facts.pendingOutputs || []).length,
    process_params: (facts.processParams || []).length,
    check_issues: (facts.checkIssues || []).length,
  }
  return `${map[type] || 0} 条`
}
const postRows = computed(() =>
  listSubmittedPostHandovers({
    date: form.date,
    shift: form.shift,
    workCenterId: form.workCenterId,
  }),
)

const shiftLabels = SHIFT_OPTIONS.map((row) => row.label)
const centerLabels = centers.map((row) => row.name)
const shiftIndex = computed(() => Math.max(0, SHIFT_OPTIONS.findIndex((row) => row.value === form.shift)))
const centerIndex = computed(() => Math.max(0, centers.findIndex((row) => row.id === form.workCenterId)))

onLoad((query) => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (!query.id) {
    syncEquipmentRows(false)
    return
  }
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
  form.equipmentRows = buildEquipmentRunRows(
    templateEquipmentRunItems(currentTemplate.value, form.workCenterId),
    row.equipmentRows,
  )
  uni.setNavigationBarTitle({ title: '编辑班组交班' })
})

function equipmentSummary(item) {
  return (item.equipmentRows || []).map((row) => formatEquipmentRunLine(row)).join('；')
}

function syncEquipmentRows(overwrite = false) {
  if (!showEquipmentRun.value) {
    form.equipmentRows = []
    return
  }
  const base = buildEquipmentRunRows(
    templateEquipmentRunItems(currentTemplate.value, form.workCenterId),
    form.equipmentRows,
  )
  const merged = mergeEquipmentRunFromPosts(base, postRows.value)
  form.equipmentRows = overwrite ? merged : base.map((row, i) => (equipmentRowFilled(row) ? row : merged[i]))
}

function applyPost() {
  const prefill = buildPostHandoverPrefill(postRows.value)
  if (prefill.abnormalities) form.textValues.abnormalities = prefill.abnormalities
  const existed = new Set((form.leftovers || []).map((item) => item.sourcePostHandoverId).filter(Boolean))
  prefill.leftovers.forEach((item) => {
    if (!existed.has(item.sourcePostHandoverId)) form.leftovers.push(item)
  })
  syncEquipmentRows(true)
  uni.showToast({
    title: postRows.value.length ? `已带入 ${postRows.value.length} 条` : '暂无岗位交班',
    icon: 'none',
  })
}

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
    form.equipmentRows = next.equipmentRows || []
  }
  reloadFacts()
  syncEquipmentRows(false)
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
      const abnormalOn = fillSections.value.some(
        (sec) => sec.type === 'text' && sec.textKey === 'abnormalities',
      )
      if (abnormalOn && !String(form.textValues.abnormalities || '').trim()) {
        throw new Error('请填写异常情况，无异常填「无」')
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
.leftover,
.device {
  margin-top: 16rpx;
}
.device-name {
  display: block;
  font-weight: 600;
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
