<template>
  <view v-if="doc" class="page">
    <view class="card">
      <text class="section">{{ doc.date }} · {{ shiftLabel[doc.shift] }}</text>
      <text class="hint">{{ statusLabel[doc.status] || '草稿' }} · {{ doc.workCenterName || '—' }}</text>
      <view class="row"><text class="label">岗位</text><text>{{ doc.position || '—' }}</text></view>
      <view class="row"><text class="label">填报人</text><text>{{ doc.reporter || '—' }}</text></view>
      <view class="row"><text class="label">接班人</text><text>{{ doc.incomingBy || '未指定' }} {{ doc.incomingAt || '' }}</text></view>
      <view v-if="doc.rejectReason" class="row"><text class="label">退回原因</text><text>{{ doc.rejectReason }}</text></view>
    </view>

    <view v-for="sec in workerFillSections" :key="sec.id || sec.type + (sec.textKey || '')">
      <view v-if="sec.type === 'text'" class="card">
        <text class="section">{{ sec.title || '说明' }}</text>
        <text>{{ doc.textValues?.[sec.textKey] || '—' }}</text>
      </view>
      <view v-else-if="sec.type === 'equipment_run'" class="card">
        <text class="section">{{ sec.title || '设备运行' }}</text>
        <view v-if="!(doc.equipmentRows || []).length" class="hint">没有设备运行记录</view>
        <view v-for="row in doc.equipmentRows || []" :key="row.deviceId" class="leftover">
          <text>{{ formatEquipmentRunLine(row) }}</text>
        </view>
      </view>
      <view v-else-if="sec.type === 'leftovers'" class="card">
        <text class="section">{{ sec.title || '遗留事项' }}</text>
        <view v-if="!(doc.leftovers || []).length" class="hint">没有遗留事项</view>
        <view v-for="item in doc.leftovers || []" :key="item.id" class="leftover">
          <text>{{ item.content }}</text>
          <text class="hint">{{ item.owner || '—' }} · {{ item.dueText || '—' }}</text>
        </view>
      </view>
    </view>

    <button v-if="canEdit" class="btn" @tap="goEdit">编辑</button>
    <button v-if="canEdit" class="btn" @tap="submit">提交</button>
    <button v-if="canReceive" class="btn" @tap="receive">确认接班</button>
    <button v-if="canReceive" class="btn danger" @tap="reject">退回</button>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { getUser, isLoggedIn } from '@/utils/auth'
import { SHIFT_LABEL } from '@/utils/shiftEnergyReportBridge'
import { resolveShiftReportTemplate, workerEnabledSections } from '@/utils/shiftReportTemplateBridge'
import { formatEquipmentRunLine } from '@/utils/shiftEquipmentRun'
import {
  POST_HANDOVER_STATUS_LABEL,
  getShiftPostHandover,
  isPostHandoverReceiveEnabled,
  receiveShiftPostHandover,
  rejectShiftPostHandover,
  submitShiftPostHandover,
} from '@/utils/shiftPostHandoverBridge'

const statusLabel = POST_HANDOVER_STATUS_LABEL
const shiftLabel = SHIFT_LABEL
const docId = ref('')
const doc = ref(null)
const user = computed(() => getUser() || {})
const currentTemplate = computed(() =>
  doc.value ? resolveShiftReportTemplate({ workCenterId: doc.value.workCenterId }) : null,
)
const workerFillSections = computed(() =>
  workerEnabledSections(currentTemplate.value).filter(
    (sec) => !['attendance', 'handover_flow'].includes(sec.type),
  ),
)
const canEdit = computed(
  () =>
    doc.value &&
    (doc.value.status === 'draft' || doc.value.status === 'rejected') &&
    doc.value.reporter === user.value.displayName,
)
const canReceive = computed(() => {
  if (!doc.value || doc.value.status !== 'pending' || !isPostHandoverReceiveEnabled()) return false
  if (doc.value.incomingBy) return doc.value.incomingBy === user.value.displayName
  return (user.value.positions || []).includes(doc.value.position) || user.value.seeAll
})

function reload() {
  doc.value = getShiftPostHandover(docId.value)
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
  uni.navigateTo({ url: `/pages/shift-energy/post-form?id=${doc.value.id}` })
}

function submit() {
  try {
    submitShiftPostHandover(doc.value.id)
    uni.showToast({ title: '已提交', icon: 'success' })
    reload()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function receive() {
  try {
    receiveShiftPostHandover(doc.value.id, user.value.displayName)
    uni.showToast({ title: '已接班', icon: 'success' })
    reload()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function reject() {
  uni.showModal({
    title: '退回岗位交班',
    editable: true,
    placeholderText: '请填写退回原因',
    success(res) {
      if (!res.confirm) return
      try {
        rejectShiftPostHandover(doc.value.id, res.content, user.value.displayName)
        uni.showToast({ title: '已退回', icon: 'success' })
        reload()
      } catch (error) {
        uni.showToast({ title: error.message, icon: 'none' })
      }
    },
  })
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
.hint,
.label {
  color: $text-secondary;
  font-size: 24rpx;
}
.row {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  margin-top: 16rpx;
}
.leftover {
  margin-top: 12rpx;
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
