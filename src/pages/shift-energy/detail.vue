<template>
  <view v-if="doc" class="page">
    <view class="card">
      <text class="section">{{ doc.date }} · {{ shiftLabel[doc.shift] }}</text>
      <text class="hint">{{ statusLabel[doc.status] || '草稿' }} · {{ doc.workCenterName || '—' }}</text>
      <view class="row"><text class="label">交班人</text><text>{{ doc.outgoingBy || '—' }} {{ doc.outgoingAt || '' }}</text></view>
      <view class="row"><text class="label">接班人</text><text>{{ doc.incomingBy || '—' }} {{ doc.incomingAt || '' }}</text></view>
      <view v-if="doc.rejectReason" class="row"><text class="label">退回原因</text><text>{{ doc.rejectReason }}</text></view>
    </view>

    <view class="card">
      <text class="section">岗位交班</text>
      <text v-if="!postRows.length" class="hint">本班还没有已提交的岗位交班</text>
      <view v-for="item in postRows" :key="item.id" class="leftover">
        <text>{{ item.position }} · {{ item.reporter }} · {{ item.incomingBy || '未指定接班人' }}</text>
        <text class="hint">异常 {{ item.textValues?.abnormalities || item.abnormalities || '—' }}</text>
        <text v-if="(item.equipmentRows || []).length" class="hint">{{ (item.equipmentRows || []).map((row) => formatEquipmentRunLine(row)).join('；') }}</text>
      </view>
    </view>

    <view v-for="sec in fillSections" :key="sec.id || sec.type + (sec.textKey || '')">
      <view v-if="sec.type === 'feed_summary'" class="card">
        <text class="section">{{ sec.title || '投料汇总' }}</text>
        <text class="hint">投料 {{ (doc.feedRows || []).length }} 种</text>
      </view>
      <view v-else-if="sec.type === 'output_summary'" class="card">
        <text class="section">{{ sec.title || '产出汇总' }}</text>
        <text class="hint">产出 {{ (doc.outputRows || []).length }} 种</text>
      </view>
      <view v-else-if="sec.type === 'assay_summary'" class="card">
        <text class="section">{{ sec.title || '化验' }}</text>
        <text class="hint">本班化验 {{ (doc.assayRows || []).length }} 单</text>
        <text class="hint">待质检 {{ (doc.facts?.pendingQc || []).length }} 单</text>
      </view>
      <view v-else-if="sec.type === 'energy'" class="card">
        <text class="section">{{ sec.title || '能耗与停时' }}</text>
        <view class="row"><text class="label">用电</text><text>{{ doc.electricityKwh ?? '—' }} kWh</text></view>
        <view class="row"><text class="label">蒸汽</text><text>{{ doc.steamTon ?? '—' }} t</text></view>
        <view class="row"><text class="label">故障停时</text><text>{{ doc.downtimeHours ?? '—' }} h</text></view>
        <view class="row"><text class="label">停时说明</text><text>{{ doc.downtimeReason || '—' }}</text></view>
      </view>
      <view v-else-if="sec.type === 'equipment_run'" class="card">
        <text class="section">{{ sec.title || '设备运行' }}</text>
        <view v-if="!(doc.equipmentRows || []).length" class="hint">没有设备运行记录</view>
        <view v-for="row in doc.equipmentRows || []" :key="row.deviceId" class="leftover">
          <text>{{ formatEquipmentRunLine(row) }}</text>
          <text v-if="row.sourceReporter" class="hint">来源 {{ row.sourceReporter }}</text>
        </view>
      </view>
      <view v-else-if="sec.type === 'text'" class="card">
        <text class="section">{{ sec.title || '说明' }}</text>
        <text>{{ doc.textValues?.[sec.textKey] || doc[sec.textKey] || '—' }}</text>
      </view>
      <view v-else-if="isFactSection(sec.type)" class="card">
        <text class="section">{{ sec.title || factSectionLabel(sec.type) }}</text>
        <text class="hint">{{ factSectionCount(sec.type) }}</text>
      </view>
      <view v-else-if="sec.type === 'leftovers'" class="card">
        <text class="section">{{ sec.title || '遗留事项' }}</text>
        <view v-if="!(doc.leftovers || []).length" class="hint">没有遗留事项</view>
        <view v-for="item in doc.leftovers || []" :key="item.id" class="leftover">
          <text>{{ item.content }}</text>
          <text class="hint">{{ item.owner || '—' }} · {{ item.dueText || '—' }} · {{ item.status === 'closed' ? '已关闭' : '未关闭' }}</text>
          <text
            v-if="doc.status === 'received' && item.status !== 'closed'"
            class="link"
            @tap="closeItem(item)"
          >
            关闭
          </text>
        </view>
      </view>
    </view>

    <button v-if="doc.status === 'draft' || doc.status === 'rejected'" class="btn" @tap="goEdit">编辑</button>
    <button v-if="showFlow && (doc.status === 'draft' || doc.status === 'rejected')" class="btn" @tap="submit">交班提交</button>
    <button v-if="doc.status === 'pending'" class="btn" @tap="receive">确认接班</button>
    <button v-if="doc.status === 'pending'" class="btn danger" @tap="reject">退回</button>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { isLoggedIn } from '@/utils/auth'
import {
  SHIFT_LABEL,
  SHIFT_REPORT_STATUS_LABEL,
  closeShiftReportLeftover,
  getShiftEnergyReport,
  receiveShiftEnergyReport,
  rejectShiftEnergyReport,
  submitShiftEnergyReport,
} from '@/utils/shiftEnergyReportBridge'
import { enabledSections, resolveShiftReportTemplate, templateHasSection } from '@/utils/shiftReportTemplateBridge'
import { listSubmittedPostHandovers } from '@/utils/shiftPostHandoverBridge'
import { formatEquipmentRunLine } from '@/utils/shiftEquipmentRun'

const statusLabel = SHIFT_REPORT_STATUS_LABEL
const shiftLabel = SHIFT_LABEL
const docId = ref('')
const doc = ref(null)
const currentTemplate = computed(() => (doc.value ? resolveShiftReportTemplate(doc.value) : null))
const showFlow = computed(() => templateHasSection(currentTemplate.value, 'handover_flow'))
const postRows = computed(() =>
  doc.value
    ? listSubmittedPostHandovers({
        date: doc.value.date,
        shift: doc.value.shift,
        workCenterId: doc.value.workCenterId,
      })
    : [],
)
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
  const facts = doc.value?.facts || {}
  const map = {
    pending_qc: (facts.pendingQc || []).length,
    pending_outputs: (facts.pendingOutputs || []).length,
    process_params: (facts.processParams || []).length,
    check_issues: (facts.checkIssues || []).length,
  }
  return `${map[type] || 0} 条`
}

function reload() {
  doc.value = getShiftEnergyReport(docId.value)
}

onLoad((query) => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  docId.value = query.id || ''
  reload()
})

onShow(() => {
  if (docId.value) reload()
})

function goEdit() {
  uni.navigateTo({ url: `/pages/shift-energy/form?id=${doc.value.id}` })
}

function submit() {
  try {
    submitShiftEnergyReport(doc.value.id)
    uni.showToast({ title: '已提交', icon: 'success' })
    reload()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function receive() {
  uni.showModal({
    title: '确认接班',
    content: '确认后本班责任交给接班班。记录不清请退回。',
    success(res) {
      if (!res.confirm) return
      try {
        receiveShiftEnergyReport(doc.value.id)
        uni.showToast({ title: '已接班', icon: 'success' })
        reload()
      } catch (error) {
        uni.showToast({ title: error.message, icon: 'none' })
      }
    },
  })
}

function reject() {
  uni.showModal({
    title: '退回班组交班',
    editable: true,
    placeholderText: '请填写退回原因',
    success(res) {
      if (!res.confirm) return
      try {
        rejectShiftEnergyReport(doc.value.id, res.content)
        uni.showToast({ title: '已退回', icon: 'success' })
        reload()
      } catch (error) {
        uni.showToast({ title: error.message, icon: 'none' })
      }
    },
  })
}

function closeItem(item) {
  try {
    closeShiftReportLeftover(doc.value.id, item.id)
    uni.showToast({ title: '已关闭', icon: 'success' })
    reload()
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
  margin-bottom: 20rpx;
  padding: 24rpx;
  background: $bg-card;
  border-radius: $radius;
}
.section {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
}
.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
}
.row {
  display: flex;
  justify-content: space-between;
  margin-top: 12rpx;
  font-size: 26rpx;
}
.label {
  color: $text-secondary;
}
.leftover {
  margin-top: 16rpx;
}
.link {
  color: $primary;
  font-size: 24rpx;
}
.btn {
  margin-top: 16rpx;
  background: $primary;
  color: #fff;
}
.danger {
  background: #ff4d4f;
}
</style>
