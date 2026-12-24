<template>
  <view v-if="doc" class="page">
    <view class="card">
      <text class="section">{{ doc.docNo }}</text>
      <text class="hint">{{ statusLabel[doc.status] }} · {{ doc.date }} · {{ shiftLabel[doc.shift] }} · {{ doc.workCenterName }}</text>
      <view class="row"><text class="label">交班人</text><text>{{ doc.outgoingBy || '—' }} {{ doc.outgoingAt || '' }}</text></view>
      <view class="row"><text class="label">接班人</text><text>{{ doc.incomingBy || '—' }} {{ doc.incomingAt || '' }}</text></view>
      <view class="row"><text class="label">装置工况</text><text>{{ doc.conditionNote || '—' }}</text></view>
      <view class="row"><text class="label">报警</text><text>{{ doc.alarmNote || '—' }}</text></view>
      <view class="row"><text class="label">作业许可</text><text>{{ doc.permitNote || '—' }}</text></view>
      <view class="row"><text class="label">备注</text><text>{{ doc.remark || '—' }}</text></view>
      <view v-if="doc.rejectReason" class="row"><text class="label">退回原因</text><text>{{ doc.rejectReason }}</text></view>
    </view>

    <view class="card">
      <text class="section">本班状态</text>
      <text class="hint">执行中批次 {{ (doc.facts?.runningOrders || []).length }}</text>
      <view v-for="item in doc.facts?.runningOrders || []" :key="item.id" class="row">
        <text>{{ item.batchNo }}</text>
        <text>{{ item.currentStep }}</text>
      </view>
      <text class="hint">待质检 {{ (doc.facts?.pendingQc || []).length }}，待处置产出 {{ (doc.facts?.pendingOutputs || []).length }}</text>
      <text class="hint">过程参数 {{ (doc.facts?.processParams || []).length }}，罐体液位 {{ (doc.facts?.tankLevels || []).length }}，点检巡检异常 {{ (doc.facts?.checkIssues || []).length }}</text>
      <view v-for="item in doc.facts?.processParams || []" :key="item.key" class="row">
        <text>{{ item.batchNo }} · {{ item.name }}</text>
        <text>{{ item.value ?? '—' }} {{ item.unit || '' }}</text>
      </view>
      <view v-for="item in doc.facts?.tankLevels || []" :key="item.id" class="row">
        <text>{{ item.name }}</text>
        <text>{{ item.level ?? '—' }} / {{ item.capacity ?? '—' }} {{ item.unit || '' }}</text>
      </view>
      <view v-for="item in doc.facts?.checkIssues || []" :key="item.id" class="row">
        <text>{{ item.kind }} {{ item.deviceName }}</text>
        <text>{{ item.conclusion }}</text>
      </view>
      <text class="hint">{{ doc.facts?.reportSummary?.filled ? '已带出班报摘要' : '本班尚未填报班报' }}</text>
    </view>

    <view class="card">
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
    <button v-if="doc.status === 'draft' || doc.status === 'rejected'" class="btn" @tap="submit">交班提交</button>
    <button v-if="doc.status === 'pending'" class="btn" @tap="receive">确认接班</button>
    <button v-if="doc.status === 'pending'" class="btn danger" @tap="reject">退回</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { isLoggedIn } from '@/utils/auth'
import {
  HANDOVER_STATUS_LABEL,
  SHIFT_LABEL,
  closeHandoverLeftover,
  getShiftHandover,
  receiveShiftHandover,
  rejectShiftHandover,
  submitShiftHandover,
} from '@/utils/shiftHandoverBridge'

const statusLabel = HANDOVER_STATUS_LABEL
const shiftLabel = SHIFT_LABEL
const docId = ref('')
const doc = ref(null)

function reload() {
  doc.value = getShiftHandover(docId.value)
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
  uni.navigateTo({ url: `/pages/shift-handover/form?id=${doc.value.id}` })
}

function submit() {
  try {
    submitShiftHandover(doc.value.id)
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
        receiveShiftHandover(doc.value.id)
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
    title: '退回交接班',
    editable: true,
    placeholderText: '请填写退回原因',
    success(res) {
      if (!res.confirm) return
      try {
        rejectShiftHandover(doc.value.id, res.content)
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
    closeHandoverLeftover(doc.value.id, item.id)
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
