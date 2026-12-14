<template>
  <view class="page">
    <view class="toolbar">
      <view class="search-field">
        <text class="search-icon">⌕</text>
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜索批次号 / 产品 / 编码 / 来源"
          confirm-type="search"
        />
      </view>

      <view class="filter-row">
        <view
          class="filter-btn"
          :class="{ open: sheet === 'time', active: datePreset !== 'all' }"
          @tap="toggleSheet('time')"
        >
          <text class="filter-btn-text">{{ timeLabel }}</text>
          <text class="filter-arrow">▾</text>
        </view>
        <view
          class="filter-btn"
          :class="{ open: sheet === 'center', active: Boolean(centerFilter) }"
          @tap="toggleSheet('center')"
        >
          <text class="filter-btn-text">{{ centerLabel }}</text>
          <text class="filter-arrow">▾</text>
        </view>
      </view>
    </view>

    <scroll-view scroll-x class="tabs">
      <view
        v-for="tab in tabs"
        :key="String(tab.value)"
        class="tab"
        :class="{ active: statusFilter === tab.value }"
        @tap="statusFilter = tab.value"
      >
        {{ tab.label }}
        <text class="tab-count">({{ tab.count }})</text>
      </view>
    </scroll-view>

    <view v-if="!list.length" class="empty">暂无本岗可见的批次指令</view>

    <view
      v-for="item in list"
      :key="item.id"
      class="card"
      @tap="onCardTap(item)"
    >
      <view class="card-top">
        <view class="title-row">
          <text class="title">{{ cardTitle(item) }}</text>
          <StatusTag :text="statusText(item.status)" />
        </view>
        <text class="sub">批次指令 {{ item.batchNo }}</text>
        <view v-if="item.status === 'running'" class="facts">
          <text class="fact">{{ placeText(item) }}</text>
          <text class="fact">数量 {{ qtyText(item) }}</text>
          <text v-if="item.formulaName" class="fact">{{ item.formulaName }}</text>
          <text v-if="startedText(item)" class="fact">开工 {{ startedText(item) }}</text>
        </view>
        <text v-else class="meta">{{ cardMeta(item) }}</text>
      </view>

      <view class="divider" />

      <view class="card-process">
        <view class="process-row">
          <view class="step-badge">
            <text class="step-no">{{ displayStepNo(item) }}</text>
          </view>
          <view class="process-copy">
            <view class="process-title-row">
              <text class="process-name">{{ displayStepName(item) }}</text>
              <text class="step-progress">步骤进度 {{ stepProgressText(item) }}</text>
            </view>
            <text v-if="handedOff(item)" class="process-hint wait">{{ handedHint(item) }}</text>
            <text
              v-else-if="prevHint(item).text"
              class="process-hint"
              :class="prevHint(item).kind"
            >
              {{ prevHint(item).text }}
            </text>
          </view>
        </view>
        <text class="process-meta">{{ processMeta(item) }}</text>
      </view>

      <view class="card-foot">
        <button
          v-if="inExecutionQueue(item)"
          class="btn-action"
          size="mini"
          @tap.stop="goExecute(item)"
        >
          去执行
        </button>
        <button
          v-else
          class="btn-action ghost"
          size="mini"
          @tap.stop="goDetail(item)"
        >
          查看详情
        </button>
      </view>
    </view>

    <view v-if="sheet" class="sheet-mask" @tap="closeSheet">
      <view class="sheet-panel" @tap.stop>
        <view
          v-for="opt in sheetOptions"
          :key="opt.value"
          class="sheet-item"
          :class="{ selected: opt.value === sheetSelected }"
          @tap="pickSheet(opt.value)"
        >
          {{ opt.label }}
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { firstOpenStep, isBatchStepSequential, listOrders } from '@/store/batchOrderStore'
import {
  ORDER_STATUS_LABEL,
  currentStep,
  gateLabel,
  isStepConfirmed,
  listCardHint,
  prevStepWeakHint,
  todayStamp,
} from '@/utils/batchExecution'
import { actionableStepsForUser, canOperateStep, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const keyword = ref('')
const statusFilter = ref('running')
const centerFilter = ref('')
const orders = ref([])
const user = ref(getUser())
const dateFrom = ref('')
const dateTo = ref('')
const datePreset = ref('all')
const sheet = ref('')

const timeOptions = [
  { value: 'all', label: '全部时间' },
  { value: 'today', label: '今日' },
  { value: 'yesterday', label: '昨日' },
  { value: '3d', label: '近三天' },
  { value: '7d', label: '近七天' },
  { value: '15d', label: '近十五天' },
]

/** 现场列表不展示待下发：下发留在 Web */
const fieldOrders = computed(() =>
  orders.value.filter((row) => row.status !== 'pending_release'),
)

function inExecutionQueue(row) {
  if (row.status !== 'running') return false
  return (
    actionableStepsForUser(row, user.value, isStepConfirmed, {
      sequential: isBatchStepSequential(),
    }).length > 0
  )
}

function handedOff(row) {
  if (row.status !== 'running' || inExecutionQueue(row)) return false
  return myConfirmedSteps(row).length > 0
}

function myConfirmedSteps(item) {
  return (item.confirmedSteps || []).filter((row) => {
    const step = (item.steps || []).find((candidate) => candidate.stepNo === row.stepNo)
    return step && canOperateStep(step, user.value)
  })
}

const tabs = computed(() => {
  const all = fieldOrders.value
  return [
    { label: '执行中', value: 'running', count: all.filter((row) => inExecutionQueue(row)).length },
    { label: '本岗已确认', value: 'handed', count: all.filter((row) => handedOff(row)).length },
    { label: '完成', value: 'done', count: all.filter((row) => row.status === 'done').length },
    { label: '全部', value: '', count: all.length },
  ]
})

const centerOptions = computed(() => {
  const names = [...new Set(fieldOrders.value.map((row) => row.workCenter).filter(Boolean))]
  return [{ value: '', label: '全部工作中心' }, ...names.map((name) => ({ value: name, label: name }))]
})

const timeLabel = computed(() => {
  const hit = timeOptions.find((row) => row.value === datePreset.value)
  return hit?.value === 'all' ? '时间' : hit?.label || '时间'
})

const centerLabel = computed(() => {
  if (!centerFilter.value) return '工作中心'
  return centerFilter.value
})

const sheetOptions = computed(() => {
  if (sheet.value === 'time') return timeOptions
  if (sheet.value === 'center') return centerOptions.value
  return []
})

const sheetSelected = computed(() => {
  if (sheet.value === 'time') return datePreset.value
  if (sheet.value === 'center') return centerFilter.value
  return ''
})

const list = computed(() => {
  const text = keyword.value.trim()
  const rows = fieldOrders.value.filter((row) => {
    if (statusFilter.value === 'running' && !inExecutionQueue(row)) return false
    if (statusFilter.value === 'handed' && !handedOff(row)) return false
    if (
      statusFilter.value &&
      statusFilter.value !== 'running' &&
      statusFilter.value !== 'handed' &&
      row.status !== statusFilter.value
    ) {
      return false
    }
    if (centerFilter.value && row.workCenter !== centerFilter.value) return false
    if (!matchCreatedAt(row)) return false
    if (!text) return true
    return [row.batchNo, row.productName, row.productCode, row.sourceLabel]
      .join(' ')
      .includes(text)
  })
  return rows
    .slice()
    .sort(
      (a, b) =>
        sortScore(b) - sortScore(a) ||
        String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    )
})

function dayOffset(days) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return todayStamp(d)
}

function matchCreatedAt(row) {
  const day = String(row.createdAt || '').slice(0, 10)
  if (!dateFrom.value && !dateTo.value) return true
  if (!day) return false
  if (dateFrom.value && day < dateFrom.value) return false
  if (dateTo.value && day > dateTo.value) return false
  return true
}

function applyDatePreset(key) {
  datePreset.value = key
  const today = todayStamp()
  if (key === 'all') {
    dateFrom.value = ''
    dateTo.value = ''
    return
  }
  if (key === 'today') {
    dateFrom.value = today
    dateTo.value = today
    return
  }
  if (key === 'yesterday') {
    const y = dayOffset(-1)
    dateFrom.value = y
    dateTo.value = y
    return
  }
  if (key === '3d') {
    dateFrom.value = dayOffset(-2)
    dateTo.value = today
    return
  }
  if (key === '7d') {
    dateFrom.value = dayOffset(-6)
    dateTo.value = today
    return
  }
  if (key === '15d') {
    dateFrom.value = dayOffset(-14)
    dateTo.value = today
  }
}

function toggleSheet(name) {
  sheet.value = sheet.value === name ? '' : name
}

function closeSheet() {
  sheet.value = ''
}

function pickSheet(value) {
  if (sheet.value === 'time') applyDatePreset(value)
  if (sheet.value === 'center') centerFilter.value = value
  closeSheet()
}

function reload() {
  orders.value = listOrders()
}

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  user.value = getUser()
  if (user.value && !user.value.seeAll && !(user.value.positions || []).length) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  reload()
})

onPullDownRefresh(() => {
  reload()
  uni.stopPullDownRefresh()
})

function statusText(status) {
  return ORDER_STATUS_LABEL[status] || status
}

function cardTitle(item) {
  if (item.productCode) return `${item.productName} · ${item.productCode}`
  return item.productName || item.batchNo
}

function qtyText(item) {
  if (!item.qtyConfirmed || item.qty == null) return '待确认'
  return `${item.qty} ${item.unit}`
}

function placeText(item) {
  return item.tankName || item.workCenter || '未指定位置'
}

function startedText(item) {
  return String(item.createdAt || '').slice(5, 16)
}

function handedHint(item) {
  const names = myConfirmedSteps(item)
    .map((row) => row.name)
    .filter(Boolean)
  const current = currentStep(item)
  const mine = names.length ? `本岗已确认 ${names.join('、')}` : '本岗已确认'
  return current ? `${mine} · 当前在「${current.name}」` : mine
}
function cardMeta(item) {
  const created = String(item.createdAt || '').slice(0, 16) || '—'
  const parts = [
    `创建: ${created}`,
    `数量: ${qtyText(item)}`,
    item.workCenter ? `工作中心: ${item.workCenter}` : '',
    item.tankName ? `反应槽: ${item.tankName}` : '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function resolveStep(item) {
  if (item.status === 'done') {
    const steps = item.steps || []
    return steps[steps.length - 1] || null
  }
  if (item.status === 'pending_release') return item.steps?.[0] || null
  return firstOpenStep(item, user.value) || currentStep(item)
}

function displayStepNo(item) {
  const step = resolveStep(item)
  return step?.stepNo != null ? String(step.stepNo) : '—'
}

function displayStepName(item) {
  if (item.status === 'done') return '已完成'
  if (item.status === 'pending_release') return '待 Web 下发'
  const step = resolveStep(item)
  if (!step) return '—'
  return step.name || '—'
}

function stepProgressText(item) {
  const steps = (item.steps || []).filter((step) => step.enabledOnOrder !== false)
  if (!steps.length) return '—'
  const confirmed = new Set((item.confirmedSteps || []).map((row) => Number(row.stepNo)))
  const done = steps.filter((step) => confirmed.has(Number(step.stepNo))).length
  return `${done}/${steps.length}`
}

function cardHint(item) {
  const step = resolveStep(item)
  return listCardHint(item, step, {
    canOperate: step ? canOperateStep(step, user.value) : false,
  })
}

function prevHint(item) {
  return prevStepWeakHint(item, resolveStep(item)) || { text: '', kind: '' }
}

function sortScore(item) {
  const kind = cardHint(item).kind
  if (kind === 'blocked') return 40
  if (kind === 'ready') return 30
  if (item.status === 'running') return 20
  if (item.status === 'pending_release') return 10
  return 0
}

function processMeta(item) {
  const step = resolveStep(item)
  if (!step) return item.sourceLabel || '—'
  const positions = stepPositionNames(step)
  const parts = [
    positions.length ? `岗位: ${positions.join('、')}` : '',
    gateLabel(step.releaseMode),
    item.sourceLabel || '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function onCardTap(item) {
  if (inExecutionQueue(item)) {
    goExecute(item)
    return
  }
  goDetail(item)
}

function goDetail(item) {
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${item.id}` })
}

/** 进本岗可执行工序本体（投料 / 化验 / 确认），不是整单详情 */
function goExecute(item) {
  const step = firstOpenStep(item, user.value) || currentStep(item)
  if (!step) {
    goDetail(item)
    return
  }
  uni.navigateTo({
    url: `/pages/batch-order/execute?id=${item.id}&stepNo=${step.stepNo}`,
  })
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
  padding-bottom: 48rpx;
}

.toolbar {
  margin-bottom: 16rpx;
}

.search-field {
  display: flex;
  align-items: center;
  gap: 12rpx;
  height: 72rpx;
  padding: 0 24rpx;
  background: $bg-card;
  border-radius: 36rpx;
}

.search-icon {
  font-size: 28rpx;
  color: #86909c;
  line-height: 1;
}

.search-input {
  flex: 1;
  height: 72rpx;
  font-size: 28rpx;
  color: $text-primary;
}

.filter-row {
  display: flex;
  gap: 16rpx;
  margin-top: 16rpx;
}

.tabs {
  white-space: nowrap;
  margin: 0 0 16rpx;
}

.tab {
  display: inline-block;
  margin-right: 16rpx;
  padding: 10rpx 24rpx;
  border-radius: 999rpx;
  background: $bg-card;
  color: $text-secondary;
  font-size: 26rpx;
}

.tab.active {
  color: $primary;
  background: $primary-light;
  font-weight: 600;
}

.tab-count {
  margin-left: 4rpx;
}

.filter-btn {
  flex: 1;
  min-width: 0;
  height: 64rpx;
  padding: 0 16rpx;
  background: $bg-card;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
}

.filter-btn.open,
.filter-btn.active {
  background: $primary-light;
}

.filter-btn-text {
  max-width: 140rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 26rpx;
  color: $text-primary;
}

.filter-btn.open .filter-btn-text,
.filter-btn.active .filter-btn-text {
  color: $primary;
  font-weight: 600;
}

.filter-arrow {
  font-size: 20rpx;
  color: #86909c;
  line-height: 1;
}

.filter-btn.open .filter-arrow,
.filter-btn.active .filter-arrow {
  color: $primary;
}

.sheet-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(0, 0, 0, 0.35);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 200rpx 48rpx 48rpx;
}

.sheet-panel {
  width: 100%;
  max-width: 560rpx;
  background: #fff;
  border-radius: 16rpx;
  overflow: hidden;
  box-shadow: 0 12rpx 40rpx rgba(0, 0, 0, 0.12);
}

.sheet-item {
  padding: 28rpx 32rpx;
  text-align: center;
  font-size: 28rpx;
  color: $text-primary;
  border-bottom: 1rpx solid #f0f0f0;
}

.sheet-item:last-child {
  border-bottom: none;
}

.sheet-item.selected {
  color: $primary;
  font-weight: 600;
  background: #f7fbfa;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}

.card {
  background: $bg-card;
  border-radius: 28rpx;
  padding: 28rpx 28rpx 24rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 4rpx 20rpx rgba(31, 35, 41, 0.04);
}

.card-top {
  padding-bottom: 4rpx;
}

.title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.title {
  flex: 1;
  font-size: 32rpx;
  font-weight: 700;
  color: $text-primary;
  line-height: 1.4;
}

.sub {
  display: block;
  margin-top: 10rpx;
  font-size: 26rpx;
  color: $text-secondary;
  line-height: 1.4;
}

.meta {
  display: block;
  margin-top: 10rpx;
  font-size: 24rpx;
  color: #86909c;
  line-height: 1.5;
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 12rpx;
}

.fact {
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
  background: #f2f3f5;
  font-size: 22rpx;
  color: $text-primary;
  line-height: 1.4;
}

.divider {
  height: 1rpx;
  margin: 22rpx 0 20rpx;
  background: #f0f0f0;
}

.process-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
}

.process-copy {
  flex: 1;
  min-width: 0;
}

.process-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12rpx;
}

.step-progress {
  flex-shrink: 0;
  margin-top: 4rpx;
  font-size: 22rpx;
  line-height: 1.3;
  color: $primary;
  font-weight: 600;
}

.step-badge {
  width: 40rpx;
  height: 40rpx;
  border-radius: 50%;
  background: #f2f3f5;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 4rpx;
}

.step-no {
  font-size: 22rpx;
  color: $text-secondary;
  font-weight: 600;
  line-height: 1;
}

.process-name {
  flex: 1;
  min-width: 0;
  font-size: 30rpx;
  font-weight: 700;
  color: $text-primary;
  line-height: 1.3;
}

.process-hint {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.4;
}

.process-hint.ok {
  color: #389e0d;
}

.process-hint.wait {
  color: #d48806;
}

.process-meta {
  display: block;
  margin-top: 10rpx;
  margin-left: 54rpx;
  font-size: 24rpx;
  color: #86909c;
  line-height: 1.5;
}

.card-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 16rpx;
}

.btn-action {
  margin: 0;
  padding: 0 28rpx;
  height: 56rpx;
  line-height: 56rpx;
  background: $primary;
  color: #fff;
  font-size: 26rpx;
  border-radius: 10rpx;
}

.btn-action.ghost {
  background: #fff;
  color: $primary;
  border: 1rpx solid $primary;
}

.btn-action::after {
  border: none;
}
</style>
