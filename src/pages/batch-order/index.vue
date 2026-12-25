<template>
  <view class="page">
    <view class="toolbar">
      <view class="search-field">
        <text class="search-icon">⌕</text>
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜索批次号 / 产品 / 编码 / 来源 / 工序"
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
        <view
          class="filter-btn"
          :class="{ open: sheet === 'position', active: Boolean(positionFilter) }"
          @tap="toggleSheet('position')"
        >
          <text class="filter-btn-text">{{ positionLabel }}</text>
          <text class="filter-arrow">▾</text>
        </view>
      </view>
      <view class="reach-row" @tap="toggleOnlyReached">
        <text class="reach-label">仅看到达本阶段</text>
        <view class="reach-switch" :class="{ on: onlyReached }">
          <view class="reach-knob" />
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

    <template v-for="(item, index) in list" :key="item.cardKey || item.id">
      <view
        v-if="mainGroupHead(item, index)"
        class="group-head"
        @tap.stop="goMainDetail(item)"
      >
        <text class="group-head-label">主令</text>
        <text class="group-head-text">{{ mainGroupHead(item, index) }}</text>
        <text v-if="mainReleaseTime(item)" class="group-head-time">{{ mainReleaseTime(item) }}</text>
        <text class="group-head-go">查看</text>
      </view>
      <view v-if="orderGroupHead(item, index)" class="group-sub">
        <text class="group-sub-label">{{ orderGroupLabel(item) }}</text>
        <text class="group-sub-text">{{ orderGroupHead(item, index) }}</text>
        <text v-if="releaseTimeText(item)" class="group-sub-time">{{ releaseTimeText(item) }}</text>
      </view>
      <view class="card" @tap="onCardTap(item)">
      <view class="card-top">
        <view class="title-row">
          <text class="title">{{ cardTitle(item) }}</text>
          <view class="title-side">
            <StatusTag :text="statusText(item)" />
            <text
              v-if="(item.status === 'done' || item.cardMode === 'order') && item.instructionMode !== 'light'"
              class="step-progress done-progress"
            >
              步骤进度 {{ stepProgressText(item) }}
            </text>
          </view>
        </view>
        <text v-if="productLine(item)" class="sub">{{ productLine(item) }}</text>
        <view v-if="item.status === 'running'" class="facts">
          <text class="fact">{{ placeText(item) }}</text>
          <text class="fact">{{ item.instructionMode === 'light' ? lightPlanText(item) : `数量 ${qtyText(item)}` }}</text>
          <text v-if="startedText(item)" class="fact">开工 {{ startedText(item) }}</text>
        </view>
        <view v-else-if="item.status === 'done'" class="facts">
          <text class="fact">{{ item.workCenter || '未指定工作中心' }}</text>
          <text class="fact">下达数量 {{ doneQtyText(item) }}</text>
          <text class="fact">{{ doneTimeText(item) }}</text>
          <text class="fact">实投 {{ doneFeedText(item) }}</text>
          <text class="fact">产出 {{ doneOutputText(item) }}</text>
        </view>
        <text v-else class="meta">{{ cardMeta(item) }}</text>
      </view>

      <view v-if="showProcessBlock(item)" class="divider" />

      <view v-if="showProcessBlock(item)" class="card-process">
        <view class="process-title-row">
          <text class="process-name">{{ displayStepName(item) }}</text>
          <text class="step-progress">步骤进度 {{ stepProgressText(item) }}</text>
        </view>
        <text v-if="stepStateText(item)" class="process-state">{{ stepStateText(item) }}</text>
        <text v-if="handedOff(item)" class="process-hint wait">{{ handedHint(item) }}</text>
        <text
          v-else-if="prevHint(item).text"
          class="process-hint"
          :class="prevHint(item).kind"
        >
          {{ prevHint(item).text }}
        </text>
        <text class="process-meta">{{ processMeta(item) }}</text>
      </view>

      <view class="card-foot">
        <button
          v-if="canGoExecute(item)"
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
    </template>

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
import { isBatchStepSequential, listAllOrders, listOrders } from '@/store/batchOrderStore'
import { chargeSegmentOpen, routeMainLocked } from '@/utils/routeInstruction'
import {
  ORDER_STATUS_LABEL,
  currentStep,
  gateLabel,
  isStepConfirmed,
  isStepSequenceOpen,
  prevStepWeakHint,
  round3,
  todayStamp,
} from '@/utils/batchExecution'
import { canOperateStep, canSeeAllOrders, isWorkCenterManager, orderHasOperableStep, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const keyword = ref('')
const statusFilter = ref('running')
const centerFilter = ref('')
const positionFilter = ref('')
const orders = ref([])
const user = ref(getUser())
const dateFrom = ref('')
const dateTo = ref('')
const datePreset = ref('all')
const sheet = ref('')
const onlyReached = ref(false)

function toggleOnlyReached() {
  onlyReached.value = !onlyReached.value
}

const timeOptions = [
  { value: 'all', label: '全部时间' },
  { value: 'today', label: '今日' },
  { value: 'yesterday', label: '昨日' },
  { value: '3d', label: '近三天' },
  { value: '7d', label: '近七天' },
  { value: '15d', label: '近十五天' },
]

/**
 * 现场列表：执行中、已确认仍按工序出卡。
 * 时序关：本岗各道都出卡；时序开：只出已轮到的工序。
 * 全部：未完成和已完成都合在一起，整单一张卡。
 */
const fieldOrders = computed(() => {
  const sequential = isBatchStepSequential()
  const seeAll = canSeeAllOrders(user.value)
  const cards = []
  orders.value
    .filter((row) => row.status !== 'pending_release' && row.instructionRole !== 'route')
    .forEach((order) => {
      if (order.instructionMode === 'light') {
        cards.push({ ...order, cardKey: order.id, listStep: null })
        return
      }
      if (order.status === 'done') {
        if (!seeAll && !orderHasOperableStep(order, user.value)) return
        cards.push({ ...order, cardKey: order.id, listStep: null })
        return
      }
      const steps = (order.steps || []).filter((step) => step.enabledOnOrder !== false)
      if (!steps.length) {
        cards.push({ ...order, cardKey: order.id, listStep: null })
        return
      }
      steps.forEach((step) => {
        if (!seeAll && !canOperateStep(step, user.value)) return
        if (
          order.status === 'running' &&
          sequential &&
          !isStepSequenceOpen(order, step, true)
        ) {
          return
        }
        cards.push({
          ...order,
          cardKey: `${order.id}#${step.stepNo}`,
          listStep: step,
        })
      })
    })
  return cards
})

/** 全部：一单一卡，不按工序拆。负责人看所辖工作中心的指令。 */
const orderCards = computed(() => {
  const seeAll = canSeeAllOrders(user.value)
  return orders.value
    .filter((row) => row.status !== 'pending_release' && row.instructionRole !== 'route')
    .filter((order) => {
      if (seeAll || isWorkCenterManager(user.value, order.workCenter)) return true
      if (order.instructionMode === 'light') return true
      return orderHasOperableStep(order, user.value)
    })
    .map((order) => ({ ...order, cardKey: order.id, listStep: null, cardMode: 'order' }))
})

function inExecutionQueue(row) {
  if (row.status !== 'running') return false
  if (routeMainLocked(listAllOrders(), row)) return false
  if (row.instructionMode === 'light') return row.cardMode !== 'order'
  const step = row.listStep
  if (!step) return false
  if (isStepConfirmed(row, step.stepNo)) return false
  if (!canOperateStep(step, user.value) && !canSeeAllOrders(user.value)) return false
  return isStepSequenceOpen(row, step, isBatchStepSequential())
}

function handedOff(row) {
  if (row.status !== 'running') return false
  if (routeMainLocked(listAllOrders(), row)) return false
  const step = row.listStep
  if (!step) return false
  if (!isStepConfirmed(row, step.stepNo)) return false
  return canOperateStep(step, user.value) || canSeeAllOrders(user.value)
}

/** 未确认的执行卡，以及已确认但仍可继续投料、产出、化验的卡。 */
function canGoExecute(row) {
  return inExecutionQueue(row) || handedOff(row)
}

/** 前序阶段已确认，料已到这张卡对应的工序。时序关闭时未到达的卡仍会出，只是排在后面。 */
function stageReached(row) {
  if (row.status !== 'running') return true
  if (row.instructionMode === 'light') return true
  if (row.instructionRole === 'charge' && !chargeSegmentOpen(listAllOrders(), row, true)) return false
  const step = row.listStep
  if (!step) return true
  return isStepSequenceOpen(row, step, true)
}

function orderReached(order) {
  if (order.status !== 'running') return true
  if (order.instructionMode === 'light') return true
  const steps = (order.steps || []).filter((step) => step.enabledOnOrder !== false)
  return steps.some((step) => stageReached({ ...order, listStep: step }))
}

const tabs = computed(() => {
  const steps = fieldOrders.value.filter((row) => !onlyReached.value || stageReached(row))
  const ordersInAll = orderCards.value.filter((row) => !onlyReached.value || orderReached(row))
  return [
    { label: '执行中', value: 'running', count: steps.filter((row) => inExecutionQueue(row)).length },
    { label: '已确认', value: 'handed', count: steps.filter((row) => handedOff(row)).length },
    { label: '全部', value: '', count: ordersInAll.length },
  ]
})

const centerOptions = computed(() => {
  const names = [...new Set(fieldOrders.value.map((row) => row.workCenter).filter(Boolean))]
  return [{ value: '', label: '全部工作中心' }, ...names.map((name) => ({ value: name, label: name }))]
})

const positionOptions = computed(() => {
  const names = []
  orders.value.forEach((order) => {
    ;(order.steps || []).forEach((step) => {
      stepPositionNames(step).forEach((name) => {
        if (!names.includes(name)) names.push(name)
      })
    })
  })
  return [{ value: '', label: '全部岗位' }, ...names.map((name) => ({ value: name, label: name }))]
})

const timeLabel = computed(() => {
  const hit = timeOptions.find((row) => row.value === datePreset.value)
  return hit?.value === 'all' ? '时间' : hit?.label || '时间'
})

const centerLabel = computed(() => {
  if (!centerFilter.value) return '工作中心'
  return centerFilter.value
})

const positionLabel = computed(() => {
  if (!positionFilter.value) return '岗位'
  return positionFilter.value
})

const sheetOptions = computed(() => {
  if (sheet.value === 'time') return timeOptions
  if (sheet.value === 'center') return centerOptions.value
  if (sheet.value === 'position') return positionOptions.value
  return []
})

const sheetSelected = computed(() => {
  if (sheet.value === 'time') return datePreset.value
  if (sheet.value === 'center') return centerFilter.value
  if (sheet.value === 'position') return positionFilter.value
  return ''
})

const list = computed(() => {
  const text = keyword.value.trim()
  const source = statusFilter.value ? fieldOrders.value : orderCards.value
  const rows = source.filter((row) => {
    if (statusFilter.value === 'running' && !inExecutionQueue(row)) return false
    if (statusFilter.value === 'handed' && !handedOff(row)) return false
    if (centerFilter.value && row.workCenter !== centerFilter.value) return false
    if (!matchPosition(row)) return false
    if (!matchCreatedAt(row)) return false
    if (onlyReached.value && !(statusFilter.value ? stageReached(row) : orderReached(row))) return false
    if (!text) return true
    const step = row.listStep
    const stepNames = (row.steps || []).map((item) => item.name || '').join(' ')
    return [
      row.batchNo,
      row.routeBatchNo,
      row.productName,
      row.productCode,
      row.sourceLabel,
      row.formulaName,
      step?.name,
      step ? `${step.stepNo}.${step.name || ''}` : '',
      row.status === 'done' ? stepNames : '',
      mainBatchNo(row),
    ]
      .join(' ')
      .includes(text)
  })
  return rows
    .slice()
    .sort((a, b) => {
      if (!statusFilter.value) {
        return (
          Number(a.status === 'done') - Number(b.status === 'done') ||
          releaseTimeOf(a).localeCompare(releaseTimeOf(b)) ||
          String(a.batchNo || '').localeCompare(String(b.batchNo || ''))
        )
      }
      return (
        Number(stageReached(b)) - Number(stageReached(a)) ||
        releaseTimeOf(a).localeCompare(releaseTimeOf(b)) ||
        String(a.batchNo || '').localeCompare(String(b.batchNo || '')) ||
        (Number(a.listStep?.stepNo) || 0) - (Number(b.listStep?.stepNo) || 0)
      )
    })
})

function dayOffset(days) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return todayStamp(d)
}

function matchPosition(row) {
  const wanted = positionFilter.value
  if (!wanted) return true
  if (row.instructionMode === 'light') return false
  const step = row.listStep
  if (step) return stepPositionNames(step).includes(wanted)
  return (row.steps || []).some((item) => item.enabledOnOrder !== false && stepPositionNames(item).includes(wanted))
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
  if (sheet.value === 'position') positionFilter.value = value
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

function statusText(item) {
  if (item.status === 'done') return '已完成'
  return ORDER_STATUS_LABEL[item.status] || item.status
}

function showProcessBlock(item) {
  if (item.cardMode === 'order') return false
  return !(item.status === 'done' && !item.listStep)
}

function routeGroupKey(item) {
  if (item.routeInstructionId) return `route:${item.routeInstructionId}`
  if (item.instructionRole === 'charge') return `charge:${item.id}`
  return `order:${item.id}`
}

function chargeGroupKey(item) {
  return `${routeGroupKey(item)}|${item.id}`
}

function mainBatchNo(item) {
  if (item.routeBatchNo) return item.routeBatchNo
  if (item.routeInstructionId) {
    const main = listAllOrders().find((row) => row.id === item.routeInstructionId)
    return main?.batchNo || item.routeInstructionId
  }
  return ''
}

function formatReleaseTime(raw) {
  const text = String(raw || '').trim()
  if (!text) return ''
  return text.slice(0, 16)
}

/** 下发时间：优先 releasedAt，否则用创建时间 */
function releaseTimeOf(order) {
  if (!order) return ''
  return formatReleaseTime(order.releasedAt || order.createdAt)
}

function releaseTimeText(item) {
  return releaseTimeOf(item)
}

function mainReleaseTime(item) {
  if (!item.routeInstructionId) return ''
  const main = listAllOrders().find((row) => row.id === item.routeInstructionId)
  return releaseTimeOf(main || item)
}

/** 卡片外：主令号（仅多配方） */
function mainGroupHead(item, index) {
  const mainNo = mainBatchNo(item)
  if (!mainNo || item.instructionRole !== 'charge') return ''
  if (index > 0 && routeGroupKey(list.value[index - 1]) === routeGroupKey(item)) return ''
  return mainNo
}

function orderGroupLabel(item) {
  if (item.instructionRole === 'charge') return '子指令'
  if (item.instructionMode === 'light') return '轻量指令'
  return '指令'
}

/** 卡片外：子指令号 / 单配方指令号（分组标题保留） */
function orderGroupHead(item, index) {
  if (index > 0 && chargeGroupKey(list.value[index - 1]) === chargeGroupKey(item)) return ''
  if (item.instructionRole === 'charge') {
    const parts = [item.batchNo]
    if (item.formulaName) parts.push(`${item.formulaName} · 第 ${item.campaignSeq || 1} 槽`)
    return parts.join(' · ')
  }
  return item.batchNo || item.id || ''
}

/** 卡片内指令号：有主令时只展示子指令号 */
function cardInstructionNo(item) {
  return item.batchNo || item.id || '—'
}

function productLine(item) {
  if (!item.productName) return ''
  if (item.productCode) return `${item.productName} · ${item.productCode}`
  return item.productName
}

function cardTitle(item) {
  return cardInstructionNo(item)
}

function qtyText(item) {
  if (!item.qtyConfirmed || item.qty == null) return '缺下达数量'
  return `${item.qty} ${item.unit}`
}

function doneQtyText(item) {
  if (item.instructionMode === 'light') return lightPlanText(item)
  return qtyText(item)
}

function clockText(raw) {
  const text = String(raw || '').trim()
  return text ? text.slice(0, 16) : '—'
}

function doneTimeText(item) {
  const start = clockText(item.releasedAt || item.createdAt)
  const end = clockText(item.completedAt)
  return `开工 ${start} · 完工 ${end}`
}

function sumQtyByUnit(rows, qtyKey, fallbackUnit) {
  const map = new Map()
  ;(rows || []).forEach((row) => {
    const qty = Number(row?.[qtyKey])
    if (!Number.isFinite(qty)) return
    const unit = row.unit || fallbackUnit || ''
    map.set(unit, round3((map.get(unit) || 0) + qty))
  })
  const parts = [...map.entries()].map(([unit, qty]) => `${qty}${unit ? ` ${unit}` : ''}`)
  return parts.length ? parts.join(' + ') : '—'
}

function doneFeedText(item) {
  return sumQtyByUnit(item.feeds, 'actualQty', item.unit)
}

function doneOutputText(item) {
  return sumQtyByUnit(item.outputsPosted, 'qty', item.unit)
}

function lightPlanText(item) {
  const name = { feed: '投料', output: '产出', batch: '批次' }[item.planQtyBasis]
  if (!name) return '—'
  const raw =
    item.planQtyBasis === 'feed'
      ? item.plannedFeedQty
      : item.planQtyBasis === 'output'
        ? item.plannedOutputQty
        : item.batchQty ?? item.qty
  const n = Number(raw)
  if (!(n > 0)) return '—'
  return `${name} ${n}${item.unit ? ` ${item.unit}` : ''}`
}

function placeText(item) {
  return item.tankName || item.workCenter || '未指定位置'
}

function startedText(item) {
  return String(item.createdAt || '').slice(5, 16)
}

function handedHint(item) {
  const step = resolveStep(item)
  const current = currentStep(item)
  const mine = step?.name ? `已确认「${step.name}」` : '已确认'
  return current ? `${mine} · 当前在「${current.name}」` : mine
}
function cardMeta(item) {
  const created = String(item.createdAt || '').slice(0, 16) || '—'
  const parts = [
    `创建: ${created}`,
    item.instructionMode === 'light' ? lightPlanText(item) : `数量: ${qtyText(item)}`,
    item.workCenter ? `工作中心: ${item.workCenter}` : '',
    item.tankName ? `反应槽: ${item.tankName}` : '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function resolveStep(item) {
  if (item.listStep) return item.listStep
  if (item.status === 'done') {
    const steps = item.steps || []
    return steps[steps.length - 1] || null
  }
  if (item.status === 'pending_release') return item.steps?.[0] || null
  return currentStep(item)
}

function displayStepName(item) {
  if (item.instructionMode === 'light') return '投料 / 产出'
  if (item.status === 'pending_release') return '待 Web 下发'
  if (item.status === 'done' && !item.listStep) return '已完成'
  const step = resolveStep(item)
  if (!step) return item.status === 'done' ? '已完成' : '—'
  const name = step.name || '—'
  return step.stepNo != null ? `${step.stepNo}. ${name}` : name
}

function stepStateText(item) {
  if (item.instructionMode === 'light') return ''
  if (item.status === 'pending_release') return '待 Web 下发'
  const step = resolveStep(item)
  if (item.status === 'done' && !item.listStep) return ''
  if (!step) return item.status === 'done' ? '已完成' : ''
  if (item.status === 'done' || (item.listStep && isStepConfirmed(item, item.listStep.stepNo))) {
    return '已确认'
  }
  return ''
}

function stepProgressText(item) {
  const steps = (item.steps || []).filter((step) => step.enabledOnOrder !== false)
  if (!steps.length) return '—'
  const confirmed = new Set((item.confirmedSteps || []).map((row) => Number(row.stepNo)))
  const done = steps.filter((step) => confirmed.has(Number(step.stepNo))).length
  return `${done}/${steps.length}`
}

function prevHint(item) {
  return prevStepWeakHint(item, resolveStep(item)) || { text: '', kind: '' }
}

function cardSourceLabel(item) {
  const source = String(item.sourceLabel || '').trim()
  if (!source || item.status !== 'done') return source
  if (/^销售订单(\s|$)/.test(source)) return ''
  const so = String(item.salesOrderNo || '').trim()
  if (!so || !source.includes(so)) return source
  return source
    .replace(new RegExp(`销售订单\\s*${so.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), '')
    .replace(/^[·\s]+|[·\s]+$/g, '')
    .trim()
}

function processMeta(item) {
  const source = cardSourceLabel(item)
  if (item.status === 'done' && !item.listStep) return source || '—'
  const step = resolveStep(item)
  if (!step) return source || '—'
  const positions = stepPositionNames(step)
  const parts = [
    positions.length ? `岗位: ${positions.join('、')}` : '',
    gateLabel(step.releaseMode),
    source,
  ].filter(Boolean)
  return parts.join(' · ')
}

function onCardTap(item) {
  if (item.instructionMode === 'light') {
    goDetail(item)
    return
  }
  if (canGoExecute(item)) {
    goExecute(item)
    return
  }
  goDetail(item)
}

function goDetail(item) {
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${item.id}` })
}

function goMainDetail(item) {
  const id = item?.routeInstructionId
  if (!id) return
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${id}` })
}

/** 直接进这张卡对应的工序 */
function goExecute(item) {
  const step = item.listStep || resolveStep(item)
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
  padding: 16rpx;
  background: $bg-card;
  border-radius: 20rpx;
  box-shadow: 0 4rpx 16rpx rgba(31, 35, 41, 0.04);
}

.search-field {
  display: flex;
  align-items: center;
  gap: 10rpx;
  height: 68rpx;
  padding: 0 20rpx;
  background: #f5f6f8;
  border-radius: 12rpx;
  box-sizing: border-box;
}

.search-icon {
  font-size: 28rpx;
  color: #86909c;
  line-height: 1;
}

.search-input {
  flex: 1;
  height: 68rpx;
  font-size: 26rpx;
  color: $text-primary;
  background: transparent;
}

.search-input :deep(.uni-input-placeholder),
.search-input :deep(.input-placeholder) {
  color: #86909c;
}

.filter-row {
  display: flex;
  gap: 12rpx;
  margin-top: 12rpx;
}

.reach-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 4rpx;
  height: 64rpx;
  padding: 0 8rpx 0 4rpx;
}

.reach-label {
  font-size: 26rpx;
  color: $text-secondary;
}

.reach-switch {
  position: relative;
  width: 76rpx;
  height: 44rpx;
  border-radius: 999rpx;
  background: #d9dce1;
  transition: background 0.18s ease;
}

.reach-switch.on {
  background: $primary;
}

.reach-knob {
  position: absolute;
  top: 4rpx;
  left: 4rpx;
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2rpx 6rpx rgba(31, 35, 41, 0.16);
  transition: transform 0.18s ease;
}

.reach-switch.on .reach-knob {
  transform: translateX(32rpx);
}

.tabs {
  white-space: nowrap;
  margin: 0 0 16rpx;
}

.tab {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  margin-right: 16rpx;
  height: 64rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  background: $bg-card;
  color: $text-secondary;
  font-size: 26rpx;
  line-height: 64rpx;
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
  padding: 0 20rpx;
  background: #f5f6f8;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8rpx;
}

.filter-btn.open,
.filter-btn.active {
  background: $primary-light;
}

.filter-btn-text {
  flex: 1;
  min-width: 0;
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

.group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12rpx;
  margin: 16rpx 0 8rpx;
  padding: 12rpx 16rpx;
  background: $primary-light;
  border-radius: 12rpx;
}

.group-head-go {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 24rpx;
  font-weight: 600;
  color: $primary;
  line-height: 1.4;
}

.group-head-label {
  flex-shrink: 0;
  font-size: 22rpx;
  font-weight: 600;
  color: $primary;
  line-height: 1.4;
}

.group-head-text {
  font-size: 28rpx;
  font-weight: 700;
  color: $primary;
  line-height: 1.4;
  word-break: break-all;
}

.group-head-time,
.group-sub-time {
  flex-shrink: 0;
  font-size: 22rpx;
  font-weight: 500;
  color: $primary;
  opacity: 0.85;
  line-height: 1.4;
}

.group-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 12rpx;
  margin: 0 0 12rpx;
  padding: 8rpx 16rpx 4rpx;
}

.group-sub-label {
  flex-shrink: 0;
  font-size: 22rpx;
  font-weight: 600;
  color: $primary;
  line-height: 1.4;
}

.group-sub-text {
  font-size: 26rpx;
  font-weight: 600;
  color: $primary;
  line-height: 1.4;
  word-break: break-all;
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

.title-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8rpx;
  flex-shrink: 0;
}

.done-progress {
  margin-left: 0;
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

.process-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.process-name {
  flex: 1;
  min-width: 0;
  font-size: 30rpx;
  font-weight: 700;
  color: $text-primary;
  line-height: 1.3;
}

.process-state {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: #389e0d;
  line-height: 1.3;
}

.step-progress {
  flex-shrink: 0;
  margin-left: auto;
  font-size: 22rpx;
  line-height: 1.3;
  color: $primary;
  font-weight: 600;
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
  height: 64rpx;
  line-height: 64rpx;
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
