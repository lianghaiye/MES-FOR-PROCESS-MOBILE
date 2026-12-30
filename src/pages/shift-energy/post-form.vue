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
      <view class="field">
        <text class="label">岗位</text>
        <picker :range="positionLabels" :value="positionIndex" @change="onPosition">
          <view class="picker">{{ form.position || '请选择' }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">接班人</text>
        <picker :range="incomingLabels" :value="incomingIndex" @change="onIncoming">
          <view class="picker">{{ form.incomingBy || '选填，不指定则同岗位可见' }}</view>
        </picker>
      </view>
    </view>

    <view v-for="sec in workerFillSections" :key="sec.id || sec.type + (sec.textKey || '')">
      <view v-if="sec.type === 'text'" class="card">
        <text class="section">{{ sec.title || '说明' }}</text>
        <textarea
          v-model="form.textValues[sec.textKey]"
          class="textarea"
          :placeholder="sec.textKey === 'abnormalities' ? '本班异常写在这里，没有填「无」' : '选填'"
        />
      </view>
      <view v-else-if="sec.type === 'equipment_run'" class="card">
        <text class="section">{{ sec.title || '设备运行' }}</text>
        <text class="hint">没有作业填 0。压滤机记压板、卸板；蒸发器记处理原液、蒸发量、开机时间。</text>
        <view v-for="row in form.equipmentRows" :key="row.deviceId" class="device">
          <text class="device-name">{{ row.deviceName }}</text>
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

    <button class="btn" @tap="save(false)">暂存</button>
    <button class="btn submit" @tap="save(true)">提交</button>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getUser, isLoggedIn } from '@/utils/auth'
import { SHIFT_OPTIONS, defaultShiftByHour, listHandoverWorkCenters } from '@/utils/shiftEnergyReportBridge'
import {
  resolveShiftReportTemplate,
  templateEquipmentRunItems,
  templateHasWorkerSection,
  workerEnabledSections,
} from '@/utils/shiftReportTemplateBridge'
import { buildEquipmentRunRows, metricsOfKind } from '@/utils/shiftEquipmentRun'
import {
  findOwnPostHandover,
  getShiftPostHandover,
  listIncomingCandidates,
  saveShiftPostHandover,
  submitShiftPostHandover,
} from '@/utils/shiftPostHandoverBridge'

const editingId = ref('')
const centers = listHandoverWorkCenters()
const user = getUser() || {}
const loginPositions = (user.positions || []).filter((name) => name && name !== '班长' && name !== '班组长')
const positionLabels = loginPositions.length ? loginPositions : ['反应岗', '配料岗', '分离岗', '灌装岗', '储运岗', '质检岗']
const incomingNames = ['不指定', ...listIncomingCandidates()]
const today = new Date()
const pad = (n) => String(n).padStart(2, '0')

const form = reactive({
  date: `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`,
  shift: defaultShiftByHour(),
  workCenterId: centers[0]?.id || 'wc-acid-1',
  position: positionLabels[0] || '',
  incomingBy: '',
  conditionNote: '',
  alarmNote: '',
  permitNote: '',
  textValues: { abnormalities: '' },
  leftovers: [],
  equipmentRows: [],
})

const currentTemplate = computed(() =>
  resolveShiftReportTemplate({ workCenterId: form.workCenterId }),
)
const showEquipmentRun = computed(() => templateHasWorkerSection(currentTemplate.value, 'equipment_run'))
const workerFillSections = computed(() =>
  workerEnabledSections(currentTemplate.value).filter(
    (sec) => !['attendance', 'handover_flow'].includes(sec.type),
  ),
)

function syncEquipmentRows() {
  if (!showEquipmentRun.value) {
    form.equipmentRows = []
    return
  }
  form.equipmentRows = buildEquipmentRunRows(
    templateEquipmentRunItems(currentTemplate.value, form.workCenterId),
    form.equipmentRows,
  )
}

const shiftLabels = SHIFT_OPTIONS.map((row) => row.label)
const centerLabels = centers.map((row) => row.name)
const incomingLabels = incomingNames
const shiftIndex = computed(() => Math.max(0, SHIFT_OPTIONS.findIndex((row) => row.value === form.shift)))
const centerIndex = computed(() => Math.max(0, centers.findIndex((row) => row.id === form.workCenterId)))
const positionIndex = computed(() => Math.max(0, positionLabels.findIndex((name) => name === form.position)))
const incomingIndex = computed(() => Math.max(0, incomingNames.findIndex((name) => name === (form.incomingBy || '不指定'))))

function fill(row) {
  editingId.value = row.id
  form.date = row.date
  form.shift = row.shift
  form.workCenterId = row.workCenterId
  form.position = row.position
  form.incomingBy = row.incomingBy || ''
  form.conditionNote = row.conditionNote || ''
  form.alarmNote = row.alarmNote || ''
  form.permitNote = row.permitNote || ''
  form.textValues = { abnormalities: '', ...(row.textValues || {}) }
  form.leftovers = (row.leftovers || []).map((item) => ({ ...item }))
  form.equipmentRows = (row.equipmentRows || []).map((item) => ({ ...item }))
  syncEquipmentRows()
}

onLoad((query) => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (query.id) {
    const row = getShiftPostHandover(query.id)
    if (!row) {
      uni.showToast({ title: '记录不存在', icon: 'none' })
      return
    }
    if (row.status !== 'draft' && row.status !== 'rejected') {
      uni.redirectTo({ url: `/pages/shift-energy/post-detail?id=${row.id}` })
      return
    }
    fill(row)
    return
  }
  const existed = findOwnPostHandover({
    date: form.date,
    shift: form.shift,
    workCenterId: form.workCenterId,
    position: form.position,
    reporter: user.displayName,
  })
  if (existed && (existed.status === 'draft' || existed.status === 'rejected')) fill(existed)
  else syncEquipmentRows()
})

function onDate(event) {
  form.date = event.detail.value
}
function onShift(event) {
  form.shift = SHIFT_OPTIONS[Number(event.detail.value)].value
}
function onCenter(event) {
  form.workCenterId = centers[Number(event.detail.value)]?.id || form.workCenterId
  syncEquipmentRows()
}
function onPosition(event) {
  form.position = positionLabels[Number(event.detail.value)] || form.position
}
function onIncoming(event) {
  const name = incomingNames[Number(event.detail.value)]
  form.incomingBy = name === '不指定' ? '' : name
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
    const row = saveShiftPostHandover(
      {
        ...form,
        reporter: user.displayName,
      },
      editingId.value,
    )
    if (submit) submitShiftPostHandover(row.id)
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
.leftover,
.device {
  margin-top: 16rpx;
}
.device-name {
  display: block;
  font-weight: 600;
}
.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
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
