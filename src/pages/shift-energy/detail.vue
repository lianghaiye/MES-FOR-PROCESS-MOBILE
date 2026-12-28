<template>
  <view v-if="doc" class="page">
    <view class="card">
      <text class="section">{{ doc.date }} · {{ shiftLabel[doc.shift] }}</text>
      <text class="hint">{{ statusLabel[doc.status] || '草稿' }} · {{ doc.workCenterName || '—' }}</text>
      <view v-if="showEnergy" class="row"><text class="label">用电</text><text>{{ doc.electricityKwh ?? '—' }} kWh</text></view>
      <view v-if="showEnergy" class="row"><text class="label">蒸汽</text><text>{{ doc.steamTon ?? '—' }} t</text></view>
      <view v-if="showEnergy" class="row"><text class="label">故障停时</text><text>{{ doc.downtimeHours ?? '—' }} h</text></view>
      <view v-if="showCondition" class="row"><text class="label">装置工况</text><text>{{ doc.conditionNote || '—' }}</text></view>
      <view v-if="showAlarm" class="row"><text class="label">报警</text><text>{{ doc.alarmNote || '—' }}</text></view>
      <view v-if="showPermit" class="row"><text class="label">作业许可</text><text>{{ doc.permitNote || '—' }}</text></view>
      <view class="row"><text class="label">交班人</text><text>{{ doc.outgoingBy || '—' }} {{ doc.outgoingAt || '' }}</text></view>
      <view class="row"><text class="label">接班人</text><text>{{ doc.incomingBy || '—' }} {{ doc.incomingAt || '' }}</text></view>
      <view v-if="doc.rejectReason" class="row"><text class="label">退回原因</text><text>{{ doc.rejectReason }}</text></view>
    </view>

    <view v-if="showStatus" class="card">
      <text class="section">本班状态</text>
      <text v-if="showFeed || showOutput || showAssay" class="hint">投料 {{ (doc.feedRows || []).length }} 种，产出 {{ (doc.outputRows || []).length }} 种，化验 {{ (doc.assayRows || []).length }} 单</text>
      <text v-if="showRunning || showPendingQc" class="hint">执行中批次 {{ (doc.facts?.runningOrders || []).length }}，待质检 {{ (doc.facts?.pendingQc || []).length }}</text>
      <text v-if="showParams || showTanks || showChecks" class="hint">过程参数 {{ (doc.facts?.processParams || []).length }}，罐体液位 {{ (doc.facts?.tankLevels || []).length }}，点检巡检异常 {{ (doc.facts?.checkIssues || []).length }}</text>
    </view>

    <view v-if="showLeftovers" class="card">
      <text class="section">遗留事项</text>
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
import { resolveShiftReportTemplate, templateHasSection } from '@/utils/shiftReportTemplateBridge'

const statusLabel = SHIFT_REPORT_STATUS_LABEL
const shiftLabel = SHIFT_LABEL
const docId = ref('')
const doc = ref(null)
const currentTemplate = computed(() => (doc.value ? resolveShiftReportTemplate(doc.value) : null))
const showEnergy = computed(() => templateHasSection(currentTemplate.value, 'energy'))
const showFeed = computed(() => templateHasSection(currentTemplate.value, 'feed_summary'))
const showOutput = computed(() => templateHasSection(currentTemplate.value, 'output_summary'))
const showAssay = computed(() => templateHasSection(currentTemplate.value, 'assay_summary'))
const showCondition = computed(() => templateHasSection(currentTemplate.value, 'condition_note'))
const showAlarm = computed(() => templateHasSection(currentTemplate.value, 'alarm_note'))
const showPermit = computed(() => templateHasSection(currentTemplate.value, 'permit_note'))
const showRunning = computed(() => templateHasSection(currentTemplate.value, 'running_orders'))
const showPendingQc = computed(() => templateHasSection(currentTemplate.value, 'pending_qc'))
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
    showParams.value ||
    showTanks.value ||
    showChecks.value,
)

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
