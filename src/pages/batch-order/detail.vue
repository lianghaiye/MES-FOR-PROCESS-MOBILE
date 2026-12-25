<template>
  <view v-if="order && isLight" class="page">
    <view class="card">
      <view class="card-head">
        <text class="no">{{ order.batchNo }}</text>
        <StatusTag :text="statusText" />
      </view>
      <view class="row"><text class="label">类型</text><text class="val">{{ lightTypeText }}</text></view>
      <view class="row"><text class="label">产品</text><text class="val">{{ order.productName }}</text></view>
      <view class="row"><text class="label">{{ lightPlanLabel }}</text><text class="val">{{ lightPlanValue }}</text></view>
      <view class="row"><text class="label">工作中心</text><text class="val">{{ order.workCenter || '—' }}</text></view>
      <view v-if="order.lightType === 'toll'" class="row"><text class="label">客户</text><text class="val">{{ order.customerName || '—' }}</text></view>
      <view v-if="order.lightType === 'toll'" class="row"><text class="label">销售订单</text><text class="val">{{ order.salesOrderNo || '—' }}</text></view>
      <view class="row"><text class="label">实投</text><text class="val">{{ lightFeedQty }}</text></view>
      <view class="row"><text class="label">实产</text><text class="val">{{ lightOutputQty }}</text></view>
      <view class="row"><text class="label">备注</text><text class="val">{{ order.remark || '—' }}</text></view>
    </view>
    <view v-if="order.status !== 'running'" class="banner">下发、完成、作废留在 Web。</view>
    <view v-else class="card">
      <text class="section">投料</text>
      <text class="hint">按线下工艺卡生产。这里只记实投。</text>
      <view v-if="order.lightType === 'toll'" class="section-row">
        <text class="link" @tap="lightScope = 'customer'">客供批次</text>
        <text class="link" @tap="lightScope = 'plant'">本厂辅料</text>
      </view>
      <picker :range="lightBatchLabels" @change="onLightBatch">
        <view class="input">{{ lightBatchLabel }}</view>
      </picker>
      <input v-model="lightFeedInput" class="input" type="digit" placeholder="实投量" />
      <button class="btn" @tap="submitLightFeed">投料</button>
      <text class="section">产出</text>
      <picker :range="lightLocationLabels" @change="onLightLocation">
        <view class="input">{{ lightLocationLabel }}</view>
      </picker>
      <input v-model="lightOutputInput" class="input" type="digit" placeholder="实产" />
      <button class="btn" @tap="submitLightOutput">登记产出</button>
    </view>
    <view class="card">
      <text class="section">投料流水</text>
      <text v-if="!lightFeeds.length" class="hint">暂无投料</text>
      <view v-for="row in lightFeeds" :key="row.id" class="feed-item">
        <text class="feed-main">{{ row.itemName }} {{ row.actualQty || row.qty }} {{ row.unit }}</text>
        <text class="hint">{{ row.batchNo }} · {{ row.at }}</text>
      </view>
    </view>
    <view class="card">
      <text class="section">产出</text>
      <text v-if="!lightOutputs.length" class="hint">暂无产出</text>
      <view v-for="row in lightOutputs" :key="row.id || row.batchNo" class="feed-item">
        <text class="feed-main">{{ row.itemName }} {{ row.qty }} {{ row.unit }}</text>
        <text class="hint">{{ row.batchNo }} · {{ row.locationName || '—' }} · 待 Web 入库确认</text>
      </view>
    </view>
  </view>
  <view v-else-if="order" class="page">
    <view class="card">
      <view class="card-head">
        <text class="no">{{ order.batchNo }}</text>
        <StatusTag :text="statusText" />
      </view>
      <view
        v-if="order.routeInstructionId"
        class="main-bar"
        @tap="openDownstream(order.routeInstructionId)"
      >
        <text class="main-bar-label">主令</text>
        <text class="main-bar-no">{{ order.routeBatchNo || '查看主令' }}</text>
        <text v-if="order.formulaName" class="main-bar-meta">{{ order.formulaName }} · 第 {{ order.campaignSeq || 1 }} 槽</text>
        <text class="main-bar-go">查看</text>
      </view>
      <view class="row"><text class="label">产品</text><text class="val">{{ order.productName }}</text></view>
      <view class="row"><text class="label">产品编码</text><text class="val">{{ order.productCode || '—' }}</text></view>
      <view class="row"><text class="label">工作中心</text><text class="val">{{ order.workCenter || '—' }}</text></view>
      <view class="row"><text class="label">数量</text><text class="val">{{ qtyText }}</text></view>
      <view v-if="order.tankName" class="row"><text class="label">反应槽</text><text class="val">{{ order.tankName }}</text></view>
      <view v-if="order.feedPlanText" class="row"><text class="label">投料计划</text><text class="val">{{ order.feedPlanText }}</text></view>
      <view class="row"><text class="label">来源</text><text class="val">{{ order.sourceLabel || '—' }}</text></view>
      <view v-if="order.formulaName" class="row">
        <text class="label">配方</text>
        <text class="val">{{ order.formulaName }} · 第 {{ order.campaignSeq || 1 }} 槽</text>
      </view>
      <view v-if="order.routeInstructionId" class="row">
        <text class="label">所属主令</text>
        <text class="val link" @tap="openDownstream(order.routeInstructionId)">{{ order.routeBatchNo || '查看' }}</text>
      </view>
      <view v-if="order.parentOrderId && !order.routeInstructionId" class="row">
        <text class="label">上游指令</text>
        <text class="val link" @tap="openDownstream(order.parentOrderId)">{{ order.parentBatchNo || '查看' }}</text>
      </view>
    </view>

    <view v-if="isRouteMain" class="card route-card">
      <text class="section">配方</text>
      <scroll-view scroll-x class="formula-tabs" :show-scrollbar="false">
        <view
          v-for="item in routeFormulas"
          :key="item.stageId"
          class="formula-tab"
          :class="{ active: selectedStageId === item.stageId }"
          @tap="pickStage(item.stageId)"
        >
          {{ item.formulaName }}
        </view>
      </scroll-view>

      <view class="section-row charge-head">
        <text class="section">槽次</text>
        <text v-if="canAddCharge" class="section-link" @tap="addCharge">再开一槽</text>
      </view>
      <view
        v-for="item in routeCharges"
        :key="item.id"
        class="charge-card"
        :class="{
          current: selectedChargeId === item.id,
          cancelled: item.status === 'cancelled',
        }"
        @tap="selectedChargeId = item.id"
      >
        <view class="charge-top">
          <text class="charge-no">{{ item.batchNo }}</text>
          <StatusTag :text="chargeState(item)" />
        </view>
        <text class="charge-meta">
          第 {{ item.campaignSeq || 1 }} 槽{{ selectedChargeId === item.id ? ' · 当前' : '' }}
        </text>
      </view>
      <text v-if="!routeCharges.length" class="hint">这一段还没有槽次。</text>
      <text v-if="canAddCharge" class="hint">再开一槽后到 Web 下发。待下发槽次删除后不再显示。</text>

      <button class="btn" @tap="goCharge">去执行</button>
      <view class="btn-row">
        <button class="btn ghost" @tap="goOverview">全路线总览</button>
        <button
          v-if="canFinishMain && order.status === 'running'"
          class="btn ghost"
          @tap="finishMain"
        >
          完成主令
        </button>
      </view>
      <text v-if="order.status === 'done'" class="hint">主令已完成，各槽不能再投料、产出或确认。</text>
      <text v-else-if="!canFinishMain" class="hint">完成主令请由该工作中心负责人或管理员操作。</text>
    </view>

    <view v-if="order.status === 'pending_release'" class="banner">下发、作废留在 Web。下发后才能在这里执行。</view>
    <view v-if="denied" class="banner">本指令不在您的岗位/工作中心范围内。</view>

    <view v-if="!isRouteMain" class="card">
      <text class="section">投入产出</text>
      <view class="row"><text class="label">目标投料</text><text class="val">{{ balance.targetFeed }}</text></view>
      <view class="row"><text class="label">实投</text><text class="val">{{ balance.actualFeed }}</text></view>
      <view class="row"><text class="label">目标产出</text><text class="val">{{ balance.targetOutput }}</text></view>
      <view class="row"><text class="label">实产</text><text class="val">{{ balance.actualOutput }}</text></view>
      <view class="row"><text class="label">产出投入比</text><text class="val">{{ balance.ratio }}</text></view>
      <view class="row"><text class="label">得率差</text><text class="val">{{ balance.yieldGap }}</text></view>
      <text class="hint">产出投入比 = 主产实产 ÷ 同单位实投。得率差 = 主产实产 − 主产目标。没有主产时按本单单位的产出计算。</text>
    </view>

    <view v-if="spawnBranchOrderEnabled && !order.productionRouteId && (spawnedOrders.length || pendingSpawnRows.length)" class="card">
      <view class="section-row">
        <text class="section">下游指令</text>
        <text v-if="pendingSpawnRows.length" class="link" @tap="goSpawnPage">去开下游</text>
      </view>
      <view
        v-for="item in spawnedOrders"
        :key="item.id"
        class="child-card"
        @tap="openDownstream(item.id)"
      >
        <view class="step-head">
          <text class="step-name">{{ item.batchNo }}</text>
          <text class="step-state">{{ item.statusText }}</text>
        </view>
        <text class="hint">{{ item.productName }} · {{ item.qtyText }}</text>
        <text class="hint">{{ item.formulaName }}</text>
        <text class="hint">来自 {{ item.fromText }}</text>
        <text class="link">查看这条指令</text>
      </view>
      <view v-if="selectedSpawnRows.length > 1" class="section-row">
        <text class="hint">已选 {{ selectedSpawnRows.length }} 笔同物料可合批</text>
        <text class="link" @tap="openSpawn(selectedSpawnRows)">合并开下游</text>
      </view>
      <view v-for="row in pendingSpawnRows" :key="row.batchId" class="downstream-row">
        <view class="step-head">
          <text class="step-name">{{ row.itemName }} 可开 {{ row.remainQty }} {{ row.unit || '' }}</text>
          <text v-if="row.canSpawn" class="link" @tap="toggleSpawn(row)">{{ selectedSpawnIds.includes(row.batchId) ? '取消' : '选择' }}</text>
        </view>
        <text class="hint">产出批 {{ row.batchNo || '—' }}{{ row.canSpawn ? '，可开下游' : `，${row.reason}` }}</text>
        <button v-if="row.canSpawn" class="btn" @tap="openSpawn([row])">开下游指令</button>
      </view>
    </view>
    <SpawnDownstreamSheet
      v-if="spawnBranchOrderEnabled"
      :open="spawnOpen"
      :order-id="orderId"
      :records="spawnRecords"
      :choices="spawnChoices"
      @close="spawnOpen = false"
      @done="reload"
    />

    <view v-if="!isRouteMain" class="card">
      <text class="section">步骤</text>
      <view
        v-for="step in order.steps"
        :key="step.stepNo"
        class="step"
        :class="{ locked: !stepOperable(step) }"
        @tap="openStep(step)"
      >
        <view class="step-head">
          <text class="step-name">{{ step.stepNo }}. {{ step.name }}</text>
          <text class="step-state">{{ stepState(step) }}</text>
        </view>
        <text class="step-meta">{{ gateText(step) }} · {{ positionText(step) }}</text>
        <text v-if="!stepOperable(step)" class="step-meta lock-tip">非本岗，仅可查看进度</text>
        <text v-if="stepBlocker(step)" class="step-blocker">{{ stepBlocker(step) }}</text>
      </view>
    </view>

    <view v-if="!isRouteMain" class="card">
      <view class="section-row">
        <text class="section">投料流水</text>
        <text v-if="feedGroups.length" class="section-link" @tap="feedLogCollapsed = !feedLogCollapsed">
          {{ feedLogCollapsed ? '展开 ▾' : '收起 ▴' }}
        </text>
      </view>
      <text v-if="!feedGroups.length" class="hint">暂无投料过账</text>
      <template v-else-if="!feedLogCollapsed">
        <view v-for="group in feedGroups" :key="group.stepNo" class="feed-group">
          <text class="feed-group-title">
            {{ group.stepNo }}. {{ group.stepName }}（{{ group.rows.length }}）
          </text>
          <view v-for="row in group.rows" :key="row.id" class="feed-item">
            <text class="feed-main">
              #{{ row.seq }} {{ row.itemName || '—' }} {{ row.qtyText }}
              <text v-if="row.unplannedLabel"> · {{ row.unplannedLabel }}</text>
            </text>
            <text class="hint">
              {{ row.batchNo }} · {{ row.sourceLabel }} · {{ row.deductLabel }}
              <text v-if="row.locationText !== '—'"> · {{ row.locationText }}</text>
            </text>
            <text class="hint">
              {{ row.at }}
              <text v-if="row.operator"> · {{ row.operator }}</text>
              · 含量 {{ row.contentText }}
            </text>
          </view>
        </view>
      </template>
    </view>

    <view v-if="!isRouteMain && order.status === 'running' && !denied" class="card">
      <text class="section">{{ order.routeInstructionId ? '完成子令' : '完成指令' }}</text>
      <text class="hint">{{ completeHint }}</text>
      <button
        v-if="canFinish"
        class="btn"
        :disabled="completeHint !== '可以完成'"
        @tap="finish"
      >
        {{ order.routeInstructionId ? '完成子令' : '完成指令' }}
      </button>
    </view>
  </view>
  <view v-else class="page"><view class="empty">未找到批次指令</view></view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import SpawnDownstreamSheet from '@/components/SpawnDownstreamSheet.vue'
import { BATCH_EXECUTION_EVENT, addRouteCharge, completeOrder, completeRouteMain, firstOpenStep, getOrder, getVisibleOrder, lightExecutionChoices, listAllOrders, outputSpawnView, postLightFeed, postLightOutput, postedSpawnState } from '@/store/batchOrderStore'
import { canMergeSpawnOutputs, intersectDownstreamFormulaIds, outputDownstreamRemainQty } from '@/utils/downstreamSpawn'
import {
  ORDER_STATUS_LABEL,
  gateLabel,
  isStepConfirmed,
  listFeedPostings,
  outputExpectedQty,
  referenceQty,
  round3,
  stepWorkBlockers,
} from '@/utils/batchExecution'
import { isBatchStepSequential } from '@/store/batchOrderStore'
import { isSpawnBranchOrderEnabled } from '@/config/featureFlags'

const spawnBranchOrderEnabled = isSpawnBranchOrderEnabled()
import { canCompleteBatchOrder, canOperateStep, canSeeAllOrders, isWorkCenterManager, orderVisibleToUser, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import {
  isRouteEntryStage,
  isRouteMain as orderIsRouteMain,
  listFormulaCharges,
  listRouteFormulas,
} from '@/utils/routeInstruction'

const orderId = ref('')
const order = ref(null)
const denied = ref(false)
const user = ref(getUser())
const feedLogCollapsed = ref(false)
const selectedSpawnIds = ref([])
const spawnOpen = ref(false)
const spawnRecords = ref([])
const selectedStageId = ref('')
const selectedChargeId = ref('')

const statusText = computed(() => ORDER_STATUS_LABEL[order.value?.status] || '')
const isRouteMain = computed(() => orderIsRouteMain(order.value))
const routeFormulas = computed(() =>
  isRouteMain.value ? listRouteFormulas(listAllOrders(), order.value.id) : [],
)
const routeCharges = computed(() =>
  isRouteMain.value
    ? listFormulaCharges(listAllOrders(), order.value.id, selectedStageId.value, {
        includeCancelled: true,
      })
    : [],
)
const canAddCharge = computed(
  () =>
    isRouteMain.value &&
    order.value?.status === 'running' &&
    selectedStageId.value &&
    !isRouteEntryStage(listAllOrders(), order.value, selectedStageId.value),
)
const isLight = computed(() => order.value?.instructionMode === 'light')
const lightTypeText = computed(() => (order.value?.lightType === 'self' ? '自制' : '代工'))
function planText(value) {
  const n = Number(value)
  if (!(n > 0)) return '—'
  return `${n} ${order.value?.unit || ''}`.trim()
}
const lightPlanLabel = computed(() => {
  if (order.value?.planQtyBasis === 'feed') return '计划投料量'
  if (order.value?.planQtyBasis === 'output') return '计划产出量'
  if (order.value?.planQtyBasis === 'batch') return '批次数量'
  return '计划数量'
})
const lightPlanValue = computed(() => {
  const row = order.value
  if (!row?.planQtyBasis) return '—'
  const raw =
    row.planQtyBasis === 'feed'
      ? row.plannedFeedQty
      : row.planQtyBasis === 'output'
        ? row.plannedOutputQty
        : row.batchQty ?? row.qty
  return planText(raw)
})
const lightScope = ref('customer')
const lightBatchIndex = ref(0)
const lightLocationIndex = ref(0)
const lightFeedInput = ref('')
const lightOutputInput = ref('')
const lightChoices = computed(() => lightExecutionChoices(orderId.value, lightScope.value))
const lightBatchLabels = computed(() =>
  lightChoices.value.batches.map((row) => `${row.batchNo} ${row.itemName} 可扣${row.qty}${row.unit || ''}`),
)
const lightLocationLabels = computed(() => lightChoices.value.locations.map((row) => row.name))
const lightBatchLabel = computed(() => lightBatchLabels.value[lightBatchIndex.value] || '请选择原料批次')
const lightLocationLabel = computed(() => lightLocationLabels.value[lightLocationIndex.value] || '请选择仓库或料仓')
const lightFeeds = computed(() => order.value?.feeds || [])
const lightOutputs = computed(() => order.value?.outputsPosted || [])
const lightFeedQty = computed(() => {
  const rows = lightFeeds.value
  if (!rows.length) return '—'
  const qty = rows.reduce((sum, row) => sum + Number(row.actualQty || row.qty || 0), 0)
  return `${qty} ${order.value?.unit || ''}`
})
const lightOutputQty = computed(() => {
  const rows = lightOutputs.value
  if (!rows.length) return '—'
  const qty = rows.reduce((sum, row) => sum + Number(row.qty || 0), 0)
  return `${qty} ${order.value?.unit || ''}`
})
function onLightBatch(event) {
  lightBatchIndex.value = Number(event.detail.value) || 0
}
function onLightLocation(event) {
  lightLocationIndex.value = Number(event.detail.value) || 0
}
function submitLightFeed() {
  const batch = lightChoices.value.batches[lightBatchIndex.value]
  if (!batch) {
    uni.showToast({ title: '请选择原料批次', icon: 'none' })
    return
  }
  try {
    postLightFeed({
      orderId: orderId.value,
      batchId: batch.id,
      actualQty: lightFeedInput.value,
      allowPlantAux: lightScope.value === 'plant',
      operator: user.value?.name || '',
    })
    lightFeedInput.value = ''
    uni.showToast({ title: '已投料', icon: 'none' })
    reload()
  } catch (error) {
    uni.showToast({ title: error?.message || '投料失败', icon: 'none' })
  }
}
function submitLightOutput() {
  const location = lightChoices.value.locations[lightLocationIndex.value]
  if (!location) {
    uni.showToast({ title: '请选择仓库或料仓', icon: 'none' })
    return
  }
  try {
    postLightOutput({
      orderId: orderId.value,
      qty: lightOutputInput.value,
      locationId: location.id,
      operator: user.value?.name || '',
    })
    lightOutputInput.value = ''
    uni.showToast({ title: '已登记产出', icon: 'none' })
    reload()
  } catch (error) {
    uni.showToast({ title: error?.message || '登记失败', icon: 'none' })
  }
}
const qtyText = computed(() => {
  const row = order.value
  if (!row) return '—'
  if (!row.qtyConfirmed || row.qty == null) return '缺下达数量'
  return `${row.qty} ${row.unit}`
})
function addQty(map, qty, unit) {
  const n = Number(qty)
  if (!Number.isFinite(n)) return
  const key = unit || ''
  map.set(key, round3((map.get(key) || 0) + n))
}

function formatQtyMap(map) {
  const rows = [...map.entries()].filter(([, qty]) => qty != null)
  if (!rows.length) return '—'
  return rows.map(([unit, qty]) => `${qty}${unit ? ` ${unit}` : ''}`).join(' + ')
}

function formatGap(map) {
  const rows = [...map.entries()]
  if (!rows.length) return '—'
  return rows
    .map(([unit, qty]) => {
      const text = qty > 0 ? `+${qty}` : String(qty)
      return `${text}${unit ? ` ${unit}` : ''}`
    })
    .join(' + ')
}

const balance = computed(() => {
  const row = order.value
  const empty = {
    targetFeed: '—',
    actualFeed: '—',
    targetOutput: '—',
    actualOutput: '—',
    ratio: '—',
    yieldGap: '—',
  }
  if (!row) return empty
  const targetFeed = new Map()
  let feedPending = false
  ;(row.feedLines || []).forEach((line) => {
    if (line.unplanned || line.calcMode === 'assay') return
    const qty = referenceQty(line, row)
    if (qty == null) {
      feedPending = true
      return
    }
    addQty(targetFeed, qty, line.unit || row.unit || '')
  })
  const actualFeed = new Map()
  ;(row.feeds || []).forEach((feed) => addQty(actualFeed, feed.actualQty, feed.unit || row.unit || ''))

  const outputs = (row.steps || []).flatMap((step) => step.outputs || [])
  const mains = outputs.filter((output) => output.role === 'main')
  const yieldOutputs = mains.length
    ? mains
    : outputs.filter((output) => (output.unit || row.unit || '') === (row.unit || ''))
  const yieldIds = new Set((yieldOutputs.length ? yieldOutputs : outputs).map((output) => output.id))
  const targetOutput = new Map()
  let outputPending = false
  outputs.forEach((output) => {
    const qty = outputExpectedQty(output, row)
    if (qty == null) {
      outputPending = true
      return
    }
    addQty(targetOutput, qty, output.unit || row.unit || '')
  })
  const actualOutput = new Map()
  ;(row.outputsPosted || []).forEach((posted) => addQty(actualOutput, posted.qty, posted.unit || row.unit || ''))

  const yieldTarget = new Map()
  const yieldActual = new Map()
  ;(yieldOutputs.length ? yieldOutputs : outputs).forEach((output) => {
    const qty = outputExpectedQty(output, row)
    if (qty == null) return
    addQty(yieldTarget, qty, output.unit || row.unit || '')
  })
  ;(row.outputsPosted || []).forEach((posted) => {
    if (!yieldIds.has(posted.outputId)) return
    addQty(yieldActual, posted.qty, posted.unit || row.unit || '')
  })
  const gap = new Map()
  const units = new Set([...yieldTarget.keys(), ...yieldActual.keys()])
  units.forEach((unit) => {
    if (!yieldTarget.has(unit)) return
    gap.set(unit, round3((yieldActual.get(unit) || 0) - yieldTarget.get(unit)))
  })

  let ratio = '—'
  if (gap.size === 1) {
    const [unit] = gap.keys()
    const produced = yieldActual.get(unit) || 0
    const fed = actualFeed.get(unit) || 0
    if (produced > 0 && fed > 0) ratio = String(round3(produced / fed))
  }

  return {
    targetFeed: targetFeed.size ? formatQtyMap(targetFeed) : feedPending ? '待确认' : '—',
    actualFeed: formatQtyMap(actualFeed),
    targetOutput: targetOutput.size ? formatQtyMap(targetOutput) : outputPending ? '待确认' : '—',
    actualOutput: formatQtyMap(actualOutput),
    ratio,
    yieldGap: formatGap(gap),
  }
})

const feedGroups = computed(() => {
  const rows = listFeedPostings(order.value)
  if (!rows.length) return []
  const stepName = (stepNo) =>
    order.value?.steps?.find((step) => step.stepNo === Number(stepNo))?.name || `步骤${stepNo}`
  const map = new Map()
  rows.forEach((row) => {
    const key = Number(row.stepNo) || 0
    if (!map.has(key)) {
      map.set(key, { stepNo: key, stepName: stepName(key), rows: [] })
    }
    map.get(key).rows.push(row)
  })
  return [...map.values()]
    .sort((a, b) => a.stepNo - b.stepNo)
    .map((group) => ({
      ...group,
      rows: group.rows.map((row, index) => ({ ...row, seq: index + 1 })),
    }))
})
const canSeeAll = computed(() => canSeeAllOrders(user.value))
const canFinish = computed(() => canCompleteBatchOrder(user.value, order.value))
const canFinishMain = computed(() => isWorkCenterManager(user.value, order.value?.workCenter))
const downstreamRows = computed(() =>
  (order.value?.outputsPosted || [])
    .filter((row) => row.downstreamSpawnEnabled || row.branchOrderId)
    .map((row) => ({
      ...row,
      canSpawn: postedSpawnState(order.value, row).canSpawn,
      reason: postedSpawnState(order.value, row).reason,
      choices: outputSpawnView(row).choices,
    })),
)
const spawnedOrders = computed(() => {
  const map = new Map()
  downstreamRows.value.forEach((row) => {
    const allocations = Array.isArray(row.downstreamAllocations) && row.downstreamAllocations.length
      ? row.downstreamAllocations
      : row.branchOrderId
        ? [{ orderId: row.branchOrderId, batchNo: row.branchBatchNo, qty: row.qty }]
        : []
    allocations.forEach((item) => {
      const from = `${row.itemName || '产出'} · ${row.batchNo || '—'}`
      const prev = map.get(item.orderId)
      if (prev) {
        prev.fromText = `${prev.fromText}；${from}`
        return
      }
      const child = getOrder(item.orderId)
      map.set(item.orderId, {
        id: item.orderId,
        batchNo: child?.batchNo || item.batchNo || '—',
        statusText: ORDER_STATUS_LABEL[child?.status] || '待下发',
        productName: child?.productName || '—',
        qtyText: child?.qty != null ? `${child.qty} ${child.unit || ''}`.trim() : `${item.qty || row.qty} ${row.unit || ''}`.trim(),
        formulaName: child?.formulaName || row.branchFormulaName || '—',
        fromText: from,
      })
    })
  })
  return [...map.values()]
})
const pendingSpawnRows = computed(() =>
  downstreamRows.value
    .filter((row) => row.canSpawn)
    .map((row) => ({ ...row, remainQty: outputDownstreamRemainQty(row) })),
)
const selectedSpawnRows = computed(() =>
  pendingSpawnRows.value.filter((row) => selectedSpawnIds.value.includes(row.batchId) && row.canSpawn),
)
const spawnChoices = computed(() => {
  const ids = intersectDownstreamFormulaIds(spawnRecords.value)
  return ids
    .map((id) => outputSpawnView({ downstreamSpawnEnabled: true, downstreamFormulaIds: [id] }).choices[0])
    .filter(Boolean)
})
const completeHint = computed(() => {
  if (!order.value) return ''
  if (!canFinish.value) return '完成指令请由该工作中心负责人或管理员操作'
  return '可以完成'
})

function snapshotOrder(raw) {
  // 过账是原地改同一份指令。不拷贝时返回详情仍显示投料前的流水。
  return raw ? JSON.parse(JSON.stringify(raw)) : null
}

function onStoreChanged() {
  if (!orderId.value) return
  reload()
}

onLoad((query) => {
  orderId.value = query.id || ''
  uni.$on(BATCH_EXECUTION_EVENT, onStoreChanged)
})

onUnload(() => {
  uni.$off(BATCH_EXECUTION_EVENT, onStoreChanged)
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  user.value = getUser()
  const raw = getOrder(orderId.value)
  if (raw && orderIsRouteMain(raw)) {
    const visible = getVisibleOrder(orderId.value, user.value)
    denied.value = !visible
    order.value = snapshotOrder(visible || raw)
  } else {
    denied.value = Boolean(
      raw &&
        !orderVisibleToUser(raw, user.value, {
          sequential: isBatchStepSequential(),
          isStepConfirmed,
        }),
    )
    order.value = snapshotOrder(denied.value ? raw : getVisibleOrder(orderId.value, user.value) || raw)
  }
  syncRouteSelection()
})

function stepOperable(step) {
  if (denied.value) return false
  return canOperateStep(step, user.value)
}

function stepBlocker(step) {
  if (!order.value || denied.value) return ''
  if (order.value.status !== 'running') return ''
  if (isStepConfirmed(order.value, step.stepNo)) return ''
  if (!stepOperable(step)) return ''
  const current = (order.value.steps || []).find((row) => !isStepConfirmed(order.value, row.stepNo))
  if (current?.stepNo !== step.stepNo) return ''
  const blockers = stepWorkBlockers(order.value, step)
  return blockers[0] || ''
}

function stepState(step) {
  if (isStepConfirmed(order.value, step.stepNo)) return '已确认'
  const current = (order.value.steps || []).find((row) => !isStepConfirmed(order.value, row.stepNo))
  return current?.stepNo === step.stepNo ? '当前' : '未开始'
}

function gateText(step) {
  return gateLabel(step.releaseMode)
}

function positionText(step) {
  const names = stepPositionNames(step)
  return names.length ? names.join('、') : '未指定岗位'
}

function openStep(step) {
  if (denied.value) {
    uni.showToast({ title: '不在本岗/工作中心范围内', icon: 'none' })
    return
  }
  if (order.value.status !== 'running') {
    uni.showToast({ title: '请先在 Web 下发后再执行', icon: 'none' })
    return
  }
  if (!stepOperable(step)) {
    uni.showToast({ title: '该阶段非本岗负责', icon: 'none' })
    return
  }
  uni.navigateTo({ url: `/pages/batch-order/execute?id=${order.value.id}&stepNo=${step.stepNo}` })
}

function openDownstream(id) {
  if (!id) return
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${id}` })
}

function goSpawnPage() {
  uni.navigateTo({ url: `/pages/batch-order/spawn?id=${orderId.value}` })
}

function reload() {
  selectedSpawnIds.value = []
  order.value = snapshotOrder(getOrder(orderId.value))
  syncRouteSelection()
}

function syncRouteSelection() {
  if (!orderIsRouteMain(order.value)) return
  const formulas = listRouteFormulas(listAllOrders(), order.value.id)
  if (!formulas.some((row) => row.stageId === selectedStageId.value)) {
    selectedStageId.value = formulas[0]?.stageId || ''
  }
  const charges = listFormulaCharges(listAllOrders(), order.value.id, selectedStageId.value)
  if (!charges.some((row) => row.id === selectedChargeId.value)) {
    selectedChargeId.value = charges[0]?.id || ''
  }
}

function pickStage(stageId) {
  selectedStageId.value = stageId
  const first = listFormulaCharges(listAllOrders(), order.value?.id, stageId)[0]
  selectedChargeId.value = first?.id || ''
}

function chargeState(item) {
  if (item.status === 'cancelled') return '已作废'
  if (item.status === 'pending_release') return '待下发'
  if (item.status === 'done') return '已完成'
  if (item.status === 'running') return '执行中'
  const steps = (item.steps || []).filter((step) => step.enabledOnOrder !== false)
  const confirmed = new Set((item.confirmedSteps || []).map((row) => Number(row.stepNo)))
  if (steps.length && steps.every((step) => confirmed.has(Number(step.stepNo)))) return '已确认'
  return '执行中'
}

function goCharge() {
  const charge = routeCharges.value.find((row) => row.id === selectedChargeId.value) || routeCharges.value[0]
  if (!charge) return
  if (charge.status === 'cancelled') {
    uni.showToast({ title: '该槽已作废', icon: 'none' })
    return
  }
  if (charge.status === 'pending_release') {
    uni.showToast({ title: '请先在 Web 下发后再执行', icon: 'none' })
    return
  }
  const step = firstOpenStep(charge, user.value)
  if (!step) {
    uni.navigateTo({ url: `/pages/batch-order/detail?id=${charge.id}` })
    return
  }
  uni.navigateTo({ url: `/pages/batch-order/execute?id=${charge.id}&stepNo=${step.stepNo}` })
}

function addCharge() {
  try {
    const created = addRouteCharge(orderId.value, selectedStageId.value)
    selectedChargeId.value = created.id
    uni.showToast({ title: '已再开一槽，请到 Web 下发', icon: 'none' })
    reload()
    selectedChargeId.value = created.id
  } catch (error) {
    uni.showToast({ title: error.message || '不能开槽', icon: 'none' })
  }
}

function goOverview() {
  uni.navigateTo({ url: `/pages/batch-order/overview?id=${orderId.value}` })
}

function finishMain() {
  uni.showModal({
    title: '完成主令',
    content: '完成后各槽都不能再投料、产出或确认。',
    success(res) {
      if (!res.confirm) return
      try {
        if (!isWorkCenterManager(user.value, order.value?.workCenter)) {
          throw new Error('只有该工作中心负责人可以完成主令')
        }
        completeRouteMain(orderId.value, getUser()?.displayName || '')
        uni.showToast({ title: '主令已完成', icon: 'none' })
        reload()
      } catch (error) {
        uni.showToast({ title: error.message || '不能完成', icon: 'none' })
      }
    },
  })
}

function toggleSpawn(row) {
  if (!row?.canSpawn) return
  if (selectedSpawnIds.value.includes(row.batchId)) {
    selectedSpawnIds.value = selectedSpawnIds.value.filter((id) => id !== row.batchId)
    return
  }
  selectedSpawnIds.value = [...selectedSpawnIds.value, row.batchId]
}

function openSpawn(rows) {
  const list = (rows || []).filter((row) => row.canSpawn)
  if (!list.length) return
  if (!canMergeSpawnOutputs(list)) {
    uni.showToast({ title: '只能合并同一物料且下游配方有交集的产出', icon: 'none' })
    return
  }
  spawnRecords.value = list
  spawnOpen.value = true
}

function finish() {
  try {
    if (!canCompleteBatchOrder(user.value, order.value)) throw new Error('只有该工作中心负责人可以完成指令')
    completeOrder(orderId.value, getUser()?.displayName || '')
    order.value = snapshotOrder(getOrder(orderId.value))
    uni.showToast({ title: getOrder(orderId.value)?.routeInstructionId ? '子令已完成' : '指令已完成', icon: 'success' })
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

.section-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}

.section-row .section {
  margin-bottom: 0;
}

.section-link {
  font-size: 24rpx;
  color: $primary;
}

.feed-group {
  margin-top: 12rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid #f0f0f0;
}

.feed-group:first-of-type {
  border-top: none;
  padding-top: 0;
}

.feed-group-title {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
  margin-bottom: 8rpx;
}

.feed-item {
  padding: 10rpx 0;
}

.feed-main {
  display: block;
  font-size: 26rpx;
  color: $text-primary;
  font-weight: 500;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}

.main-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8rpx 12rpx;
  margin: 8rpx 0 4rpx;
  padding: 12rpx 16rpx;
  background: $primary-light;
  border-radius: 12rpx;
}

.main-bar-label {
  flex-shrink: 0;
  font-size: 22rpx;
  font-weight: 600;
  color: $primary;
}

.main-bar-no {
  font-size: 26rpx;
  font-weight: 700;
  color: $primary;
}

.main-bar-meta {
  flex: 1;
  min-width: 0;
  font-size: 22rpx;
  color: $primary;
  opacity: 0.85;
}

.main-bar-go {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 24rpx;
  font-weight: 600;
  color: $primary;
}

.route-card .section {
  margin-bottom: 16rpx;
}

.formula-tabs {
  white-space: nowrap;
  margin: 0 -8rpx 8rpx;
  padding: 0 8rpx 8rpx;
}

.formula-tab {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  margin-right: 12rpx;
  height: 60rpx;
  padding: 0 22rpx;
  border-radius: 999rpx;
  border: 1rpx solid #e5e6eb;
  background: #fff;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 58rpx;
}

.formula-tab.active {
  color: $primary;
  background: $primary-light;
  border-color: #b7d4cf;
  font-weight: 600;
}

.charge-head {
  margin-top: 20rpx;
  margin-bottom: 12rpx;
}

.charge-card {
  margin-bottom: 12rpx;
  padding: 20rpx;
  border: 1rpx solid #e5e6eb;
  border-radius: 16rpx;
  background: #fafbfb;
}

.charge-card.current {
  border-color: #b7d4cf;
  background: $primary-light;
}

.charge-card.cancelled {
  opacity: 0.62;
}

.charge-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.charge-no {
  flex: 1;
  min-width: 0;
  font-size: 28rpx;
  font-weight: 600;
  color: $text-primary;
}

.charge-meta {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: $text-secondary;
}

.btn-row {
  display: flex;
  gap: 12rpx;
  margin-top: 12rpx;
}

.btn-row .btn {
  flex: 1;
  margin-top: 0;
}

.no,
.section {
  font-size: 32rpx;
  font-weight: 600;
}

.section {
  display: block;
  margin-bottom: 12rpx;
}

.row,
.step-head {
  display: flex;
  justify-content: space-between;
  margin-top: 12rpx;
  font-size: 26rpx;
}

.label,
.step-meta,
.hint {
  color: $text-secondary;
}

.hint {
  display: block;
  font-size: 24rpx;
  line-height: 1.5;
}

.route-card .hint {
  margin-top: 8rpx;
}

.downstream-row,
.child-card {
  margin-top: 16rpx;
}

.child-card {
  padding: 16rpx;
  border: 1rpx solid #e5e6eb;
  border-radius: 12rpx;
}

.link {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  color: $primary;
}

.step {
  padding: 16rpx 0;
  border-top: 1rpx solid $border;
}

.step.locked {
  opacity: 0.72;
}

.step-cancelled {
  opacity: 0.55;
}

.step-cancelled .step-name,
.step-cancelled .step-state,
.step-cancelled .step-meta {
  color: #86909c;
}

.lock-tip {
  color: $warning !important;
}

.step-blocker {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #ad6800;
  line-height: 1.4;
}

.step-name {
  font-size: 28rpx;
}

.step-state {
  color: $primary;
}

.banner {
  margin-bottom: 20rpx;
  padding: 20rpx 24rpx;
  border-radius: $radius;
  background: #fff7e6;
  color: #ad6800;
  font-size: 26rpx;
}

.input {
  margin: 16rpx 0;
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  box-sizing: border-box;
}

.btn {
  margin-top: 12rpx;
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.route-card .btn {
  height: 72rpx;
  line-height: 72rpx;
}

.btn::after {
  border: none;
}

.btn.ghost {
  background: #fff;
  color: $primary;
  border: 1rpx solid #b7d4cf;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
