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
        <text class="label">装置工况</text>
        <textarea v-model="form.conditionNote" class="textarea" placeholder="无异常填「无」" />
      </view>
      <view class="field">
        <text class="label">报警</text>
        <textarea v-model="form.alarmNote" class="textarea" placeholder="无报警填「无」" />
      </view>
      <view class="field">
        <text class="label">作业许可</text>
        <textarea v-model="form.permitNote" class="textarea" placeholder="无许可填「无」" />
      </view>
      <view class="field">
        <text class="label">备注</text>
        <textarea v-model="form.remark" class="textarea" placeholder="选填" />
      </view>
    </view>

    <view class="card">
      <text class="section">本班状态</text>
      <text class="hint">执行中批次 {{ (form.facts.runningOrders || []).length }}，待质检 {{ (form.facts.pendingQc || []).length }}，待处置产出 {{ (form.facts.pendingOutputs || []).length }}</text>
      <text class="hint">过程参数 {{ (form.facts.processParams || []).length }}，罐体液位 {{ (form.facts.tankLevels || []).length }}，点检巡检异常 {{ (form.facts.checkIssues || []).length }}</text>
      <text class="hint">{{ form.facts.reportSummary?.filled ? '已带出本班班报摘要' : '本班尚未填报班报，仍可提交' }}</text>
      <view v-for="item in form.facts.processParams || []" :key="item.key" class="fact-row">
        <text>{{ item.batchNo }} · {{ item.name }}</text>
        <text>{{ item.value ?? '—' }} {{ item.unit || '' }} {{ item.over ? '超限' : '' }}</text>
      </view>
      <view v-for="item in form.facts.tankLevels || []" :key="item.id" class="fact-row">
        <text>{{ item.name }}</text>
        <text>{{ item.level ?? '—' }} / {{ item.capacity ?? '—' }} {{ item.unit || '' }}</text>
      </view>
      <view v-for="item in form.facts.checkIssues || []" :key="item.id" class="fact-row">
        <text>{{ item.kind }} {{ item.deviceName }}</text>
        <text>{{ item.conclusion }}</text>
      </view>
      <button class="btn-plain" size="mini" @tap="reloadFacts">刷新本班状态</button>
    </view>

    <view class="card">
      <text class="section">遗留事项</text>
      <view v-for="(item, index) in form.leftovers" :key="item.id" class="leftover">
        <input v-model="item.content" class="input" placeholder="事项，必填" />
        <input v-model="item.owner" class="input" placeholder="责任人" />
        <input v-model="item.dueText" class="input" placeholder="期限" />
        <text class="remove" @tap="form.leftovers.splice(index, 1)">移除</text>
      </view>
      <button class="btn-plain" size="mini" @tap="addLeftover">添加事项</button>
    </view>

    <button class="btn" @tap="save(false)">保存草稿</button>
    <button class="btn submit" @tap="save(true)">交班提交</button>
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { isLoggedIn } from '@/utils/auth'
import { SHIFT_OPTIONS } from '@/utils/shiftEnergyReportBridge'
import {
  buildEmptyHandoverForm,
  collectHandoverFacts,
  getShiftHandover,
  listHandoverWorkCenters,
  saveShiftHandover,
  submitShiftHandover,
} from '@/utils/shiftHandoverBridge'

const editingId = ref('')
const centers = listHandoverWorkCenters()
const empty = buildEmptyHandoverForm()
const form = reactive({
  date: empty.date,
  shift: empty.shift,
  workCenterId: empty.workCenterId,
  leftovers: empty.leftovers,
  remark: '',
  conditionNote: '',
  alarmNote: '',
  permitNote: '',
  facts: empty.facts,
})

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
  const row = getShiftHandover(query.id)
  if (!row) {
    uni.showToast({ title: '记录不存在', icon: 'none' })
    return
  }
  if (row.status !== 'draft' && row.status !== 'rejected') {
    uni.redirectTo({ url: `/pages/shift-handover/detail?id=${row.id}` })
    return
  }
  editingId.value = row.id
  form.date = row.date
  form.shift = row.shift
  form.workCenterId = row.workCenterId
  form.leftovers = (row.leftovers || []).map((item) => ({ ...item }))
  form.remark = row.remark || ''
  form.conditionNote = row.conditionNote || ''
  form.alarmNote = row.alarmNote || ''
  form.permitNote = row.permitNote || ''
  form.facts = row.facts || collectHandoverFacts(row.date, row.shift, row.workCenterId)
  uni.setNavigationBarTitle({ title: '编辑交接班' })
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
    const next = buildEmptyHandoverForm(form.workCenterId)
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
      if (!String(form.conditionNote || '').trim()) throw new Error('请填写装置工况，无异常填「无」')
      if (!String(form.alarmNote || '').trim()) throw new Error('请填写报警，无报警填「无」')
      if (!String(form.permitNote || '').trim()) throw new Error('请填写作业许可，无许可填「无」')
    }
    const row = saveShiftHandover(form, editingId.value)
    if (submit) submitShiftHandover(row.id)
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
.fact-row {
  display: flex;
  justify-content: space-between;
  margin-top: 12rpx;
  font-size: 26rpx;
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
