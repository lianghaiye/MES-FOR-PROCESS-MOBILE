import { createBatchDemoSeed } from '@/mock/batchOrderSeed'
import { MULTI_ASSAY_DEMO_ORDER_IDS } from '@/mock/multiAssayDemoSeed'
import { LEGACY_ROUTE_DEMO_IDS } from '@/mock/webProductionRouteBatchSeed'
import { fillStepEquipment } from '@/mock/stepEquipment'
import {
  canAutoSpawnBranch,
  canSpawnBranchFromOutput,
  createBranchOrderFromOutputs,
  downstreamFormulaChoices,
  hasDownstreamSpawnConfig,
  outputAssaySpawnBlock,
  spawnBlockedReason,
} from '@/utils/downstreamSpawn'
import { createOutputAssayTask, ensureDemoFinishedOutputQc, getQcById } from '@/utils/qcTaskBridge'
import { isSequentialBatchStepEnabledFromParams } from '@/utils/businessRuleBridge'
import {
  applyAddUnplannedFeedLine,
  applyRemoveUnplannedFeedLine,
  applyCompleteAssay,
  applyCompleteOrder,
  applyConfirmChargeQty,
  applyConfirmStep,
  applyInitiateAssay,
  applyPostFeed,
  applyPostFeedByLocation,
  applyPostLightFeed,
  applyPostLightOutput,
  applyPostOutput,
  applySaveParams,
  batchStatusLabel,
  completionErrors,
  currentStep,
  isStepConfirmed,
  FEED_DEDUCT_MODES,
  FEED_SOURCES,
  feedBlockReason,
  listFeedableBatches,
  listFeedSourceLocations,
  listUnplannedItemOptions,
  normalizeFeedDeductMode,
  normalizeFeedSource,
  hydrateOrderStepQcFromTasks,
  nowStamp,
  planFeedFifoAllocations,
  syncStepQcRecordFromTask,
  todayStamp,
} from '@/utils/batchExecution'
import { filterOutputLocations } from '@/utils/outputDestination'
import { isFreshFeedBatchAllowed } from '@/utils/feedDirectDeduct'
import { ensureStepAssaySchemes } from '@/utils/qcProcessConfig'
import { canSeeAllOrders, filterOrdersForUser, firstOperableOpenStep, orderVisibleToUser } from '@/utils/batchVisibility'
import {
  chargeSegmentOpen,
  isRouteCharge,
  isRouteEntryStage,
  isRouteMain,
  listFormulaCharges,
  listMainCharges,
  tryCompleteRouteMain,
} from '@/utils/routeInstruction'
import { getUser } from '@/utils/auth'

/** v7：回流料同样支持选批 / 库位 FEFO（两者皆可） */
const STORAGE_KEY = 'mes_process_batch_execution_v7'

/** 过账后通知仍留在栈里的执行页 / 详情页重读，避免同引用不刷新 */
export const BATCH_EXECUTION_EVENT = 'mes-batch-execution-changed'

let state = null
let notifying = false

function persist() {
  uni.setStorageSync(STORAGE_KEY, JSON.stringify(state))
  if (notifying) return
  notifying = true
  try {
    uni.$emit(BATCH_EXECUTION_EVENT)
  } catch {
    /* 页面未挂事件时忽略 */
  } finally {
    notifying = false
  }
}

/** 已有本地数据时补演示指令和产出去向位置，不覆盖已做过的单 */
function ensureDemoExtras() {
  if (!state) return
  const seed = createBatchDemoSeed()
  let changed = false
  ;['bo-output-ready', 'bo-coproduct-ready', 'bo-light-toll', ...MULTI_ASSAY_DEMO_ORDER_IDS].forEach(
    (id) => {
      if (!state.orders?.length || state.orders.some((row) => row.id === id)) return
      const order = seed.orders.find((row) => row.id === id)
      if (!order) return
      state.orders.unshift(JSON.parse(JSON.stringify(order)))
      changed = true
    },
  )
  // 已落本地的多物料演示单：补齐默认产出 / 投料行，方便直接看多选发起
  MULTI_ASSAY_DEMO_ORDER_IDS.forEach((id) => {
    const existing = (state.orders || []).find((row) => row.id === id)
    const seeded = seed.orders.find((row) => row.id === id)
    if (!existing || !seeded) return
    ;(seeded.steps || []).forEach((seedStep) => {
      const hit = (existing.steps || []).find((row) => Number(row.stepNo) === Number(seedStep.stepNo))
      if (!hit) return
      if (
        (!Array.isArray(hit.defaultOutputs) || !hit.defaultOutputs.length) &&
        Array.isArray(seedStep.defaultOutputs) &&
        seedStep.defaultOutputs.length
      ) {
        hit.defaultOutputs = JSON.parse(JSON.stringify(seedStep.defaultOutputs))
        hit.defaultOutputItemIds = [...(seedStep.defaultOutputItemIds || [])]
        changed = true
      }
      if (
        (!Array.isArray(hit.assaySchemes) || !hit.assaySchemes.length) &&
        Array.isArray(seedStep.assaySchemes) &&
        seedStep.assaySchemes.length
      ) {
        hit.assaySchemes = JSON.parse(JSON.stringify(seedStep.assaySchemes))
        changed = true
      }
    })
    ;(seeded.feedLines || []).forEach((line) => {
      if (!Array.isArray(existing.feedLines)) existing.feedLines = []
      const hit = existing.feedLines.find((row) => row.id === line.id)
      if (!hit) {
        existing.feedLines.push(JSON.parse(JSON.stringify(line)))
        changed = true
        return
      }
      // 演示单高酸水曾写成无库存的 high-acid-water，对不上 Web 物料 pi-al-high-acid
      if (line.itemId && hit.itemId !== line.itemId) {
        hit.itemId = line.itemId
        hit.itemCode = line.itemCode || hit.itemCode
        hit.itemName = line.itemName || hit.itemName
        hit.unit = line.unit || hit.unit
        changed = true
      }
    })
  })
  const light = (state.orders || []).find((row) => row.id === 'bo-light-toll')
  if (light && !['feed', 'output', 'batch'].includes(light.planQtyBasis)) {
    light.planQtyBasis = 'output'
    light.plannedOutputQty = light.qty || 200
    light.plannedFeedQty = null
    light.batchQty = null
    light.qty = light.plannedOutputQty
    changed = true
  }
  // 小程序不二次确认数量：已下发/已完成单应对齐 Web 下发结果
  ;(state.orders || []).forEach((order) => {
    if (!['running', 'completed'].includes(order.status)) return
    if (order.qtyConfirmed && Number(order.qty) > 0) return
    const fallback = Number(order.qty) > 0 ? Number(order.qty) : Number(order.baseBatchQty)
    if (!(fallback > 0)) return
    order.qty = fallback
    order.qtyConfirmed = true
    changed = true
  })
  const chargeDemo = (state.orders || []).find((row) => row.id === 'bo-charge-01')
  if (chargeDemo && (!chargeDemo.qtyConfirmed || !(Number(chargeDemo.qty) > 0))) {
    chargeDemo.qty = 5000
    chargeDemo.qtyConfirmed = true
    changed = true
  }
  // 清掉旧「净化到沉锂」演示，改挂 Web 两条生产路线
  LEGACY_ROUTE_DEMO_IDS.forEach((id) => {
    const index = (state.orders || []).findIndex((row) => row.id === id)
    if (index < 0) return
    state.orders.splice(index, 1)
    changed = true
  })
  ;(state.batches || [])
    .filter((row) => row.id === 'out-demo-route-brine' || row.sourceId === 'bo-route-charge-a')
    .forEach((row) => {
      const index = state.batches.findIndex((item) => item.id === row.id)
      if (index < 0) return
      state.batches.splice(index, 1)
      changed = true
    })
  const routeOrders = (seed.orders || []).filter(
    (row) =>
      row.productionRouteId === 'pr-acid-leach' ||
      row.productionRouteId === 'pr-lithium-precip',
  )
  routeOrders.forEach((order) => {
    const existing = state.orders.find((row) => row.id === order.id)
    if (!existing) {
      state.orders.unshift(JSON.parse(JSON.stringify(order)))
      changed = true
      return
    }
    // 已落本地的路线子令：补齐 MOCK 漏配的计划投料行（不覆盖已有过账）
    const seedLines = order.feedLines || []
    if (seedLines.length) {
      if (!Array.isArray(existing.feedLines)) existing.feedLines = []
      seedLines.forEach((line) => {
        if (existing.feedLines.some((row) => row.id === line.id)) return
        existing.feedLines.push(JSON.parse(JSON.stringify(line)))
        changed = true
      })
    }
    // 补齐缺失工艺阶段，避免执行页 step 找不到整页空白
    const seedSteps = order.steps || []
    if (seedSteps.length) {
      if (!Array.isArray(existing.steps)) existing.steps = []
      seedSteps.forEach((seedStep) => {
        const hit = existing.steps.find((row) => Number(row.stepNo) === Number(seedStep.stepNo))
        if (!hit) {
          existing.steps.push(JSON.parse(JSON.stringify(seedStep)))
          changed = true
          return
        }
        if (!Array.isArray(hit.targets)) {
          hit.targets = Array.isArray(seedStep.targets) ? JSON.parse(JSON.stringify(seedStep.targets)) : []
          changed = true
        }
        if (!Array.isArray(hit.outputs)) {
          hit.outputs = Array.isArray(seedStep.outputs) ? JSON.parse(JSON.stringify(seedStep.outputs)) : []
          changed = true
        }
        // 路线种子曾误写空数组；有方案时补齐，空则仍回落工序默认
        if (
          !Array.isArray(hit.assaySchemes) ||
          (hit.assaySchemes.length === 0 &&
            Array.isArray(seedStep.assaySchemes) &&
            seedStep.assaySchemes.length > 0)
        ) {
          hit.assaySchemes = Array.isArray(seedStep.assaySchemes)
            ? JSON.parse(JSON.stringify(seedStep.assaySchemes))
            : []
          changed = true
        }
        if (!hit.processName && (seedStep.processName || seedStep.name)) {
          hit.processName = seedStep.processName || seedStep.name
          changed = true
        }
        if (!hit.name && seedStep.name) {
          hit.name = seedStep.name
          changed = true
        }
      })
      existing.steps.sort((a, b) => Number(a.stepNo) - Number(b.stepNo))
    }
  })
  ;(seed.batches || [])
    .filter(
      (row) =>
        row.productionRouteId === 'pr-acid-leach' ||
        row.productionRouteId === 'pr-lithium-precip' ||
        // 酸浸辅料演示库存（高酸水/浓硫酸/石灰浆）
        String(row.id || '').startsWith('mb-al-'),
    )
    .forEach((row) => {
      if (state.batches.some((item) => item.id === row.id)) return
      state.batches.push({ ...row })
      changed = true
    })
  const pigment = (seed.batches || []).find((row) => row.id === 'mb-toll-pigment')
  if (pigment && !state.batches.some((row) => row.id === pigment.id)) {
    state.batches.push({ ...pigment })
    changed = true
  }
  if (!Array.isArray(state.locations)) state.locations = []
  ;(seed.locations || []).forEach((loc) => {
    if (!state.locations.some((row) => row.id === loc.id)) {
      state.locations.push({ ...loc })
      changed = true
    }
  })
  const demoOrder = state.orders?.find((row) => row.id === 'bo-output-ready')
  const seedOrder = seed.orders.find((row) => row.id === 'bo-output-ready')
  if (demoOrder && seedOrder) {
    const demoBatch = (seed.batches || []).find((row) => row.id === 'out-demo-fg-bo-output-ready')
    if (demoBatch && !state.batches.some((row) => row.id === demoBatch.id)) {
      state.batches.push({ ...demoBatch })
      changed = true
    }
    const demoPosted = (seedOrder.outputsPosted || []).find((row) => row.batchId === 'out-demo-fg-bo-output-ready')
    if (demoPosted) {
      if (!Array.isArray(demoOrder.outputsPosted)) demoOrder.outputsPosted = []
      if (!demoOrder.outputsPosted.some((row) => row.batchId === demoPosted.batchId)) {
        demoOrder.outputsPosted.push({ ...demoPosted })
        changed = true
      }
    }
    const demoQc = (seedOrder.outputQcRecords || []).find((row) => row.taskId === 'qc-demo-output-fg')
    if (demoQc) {
      if (!Array.isArray(demoOrder.outputQcRecords)) demoOrder.outputQcRecords = []
      if (!demoOrder.outputQcRecords.some((row) => row.taskId === demoQc.taskId)) {
        demoOrder.outputQcRecords.push({ ...demoQc })
        changed = true
      }
    }
  }
  const coproduct = state.orders?.find((row) => row.id === 'bo-coproduct-ready')
  const seedCoproduct = seed.orders.find((row) => row.id === 'bo-coproduct-ready')
  const seedSlag = seedCoproduct?.steps
    ?.find((step) => step.stepNo === 3)
    ?.outputs?.find((row) => row.id === 'out-waste-fslag')
  const liveStep = coproduct?.steps?.find((step) => step.stepNo === 3)
  if (liveStep && seedSlag && !(liveStep.outputs || []).some((row) => row.id === seedSlag.id)) {
    if (!Array.isArray(liveStep.outputs)) liveStep.outputs = []
    liveStep.outputs.push({ ...seedSlag })
    changed = true
  }
  if (coproduct && seedCoproduct) {
    if (!Array.isArray(coproduct.outputsPosted)) coproduct.outputsPosted = []
    ;(seedCoproduct.outputsPosted || []).forEach((row) => {
      if (coproduct.outputsPosted.some((item) => item.batchId === row.batchId)) return
      coproduct.outputsPosted.push({ ...row })
      changed = true
    })
    ;(seed.batches || [])
      .filter((row) => row.sourceId === 'bo-coproduct-ready')
      .forEach((row) => {
        if (state.batches.some((item) => item.id === row.id)) return
        state.batches.push({ ...row })
        changed = true
      })
  }
  if (!state.branchHandleMode) {
    state.branchHandleMode = seed.branchHandleMode || 'both'
    changed = true
  }
  // 补齐过程化验方案（压滤等：Web 有工序化验、种子曾误写空数组）
  ;(state.orders || []).forEach((order) => {
    ;(order.steps || []).forEach((step) => {
      const before = Array.isArray(step.assaySchemes) ? step.assaySchemes.length : -1
      ensureStepAssaySchemes(step)
      const after = Array.isArray(step.assaySchemes) ? step.assaySchemes.length : 0
      if (after !== before && after > 0) changed = true
    })
  })
  if (changed) persist()
  ensureDemoFinishedOutputQc()
}

function ensureStepEquipment() {
  if (!state) return
  let changed = false
  ;(state.orders || []).forEach((order) => {
    ;(order.steps || []).forEach((step) => {
      if (fillStepEquipment(step)) changed = true
    })
  })
  if (changed) persist()
}

function ensure() {
  if (state) return state
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (parsed?.orders && parsed?.batches) {
        state = parsed
        ensureDemoExtras()
        ensureStepEquipment()
        return state
      }
    }
  } catch {
    state = null
  }
  state = createBatchDemoSeed()
  persist()
  ensureStepEquipment()
  return state
}

function stamp() {
  return nowStamp(new Date())
}

export function resetBatchDemo() {
  state = createBatchDemoSeed()
  persist()
  return state
}

function visibilityOptions() {
  return {
    sequential: Boolean(ensure().sequentialSteps),
    isStepConfirmed,
  }
}

/** 与 Web「批次阶段时序确认」同一开关。关闭时不卡出现，也不卡操作。 */
export function isBatchStepSequential() {
  if (isSequentialBatchStepEnabledFromParams()) return true
  return Boolean(ensure().sequentialSteps)
}

export function listOrders(user = getUser()) {
  const all = ensure().orders
  const sequential = isBatchStepSequential()
  const plain = all.filter((row) => !isRouteCharge(row) && !isRouteMain(row))
  const visible = filterOrdersForUser(plain, user, visibilityOptions())
  const charges = all.filter(isRouteCharge).filter((charge) => {
    if (charge.status === 'cancelled') return false
    if (!chargeSegmentOpen(all, charge, sequential)) return false
    return orderVisibleToUser(charge, user, visibilityOptions())
  })
  return [...charges, ...visible]
}

export function listAllOrders() {
  return ensure().orders
}

export function getOrder(id) {
  const order = ensure().orders.find((row) => row.id === id) || null
  return order ? hydrateOrderStepQcFromTasks(order) : null
}

/** 详情入口：本岗不可见则返回 null */
export function getVisibleOrder(id, user = getUser()) {
  const order = getOrder(id)
  if (!order) return null
  if (isRouteMain(order)) {
    if (canSeeAllOrders(user)) return order
    const charges = listMainCharges(ensure().orders, order.id)
    return charges.some((row) => orderVisibleToUser(row, user, visibilityOptions())) ? order : null
  }
  return filterOrdersForUser([order], user, visibilityOptions())[0] || null
}

export function firstOpenStep(order, user = getUser()) {
  return firstOperableOpenStep(order, user, isStepConfirmed, visibilityOptions())
}

export function countRunningOrders(user = getUser()) {
  return listOrders(user).filter((row) => row.status === 'running').length
}

/** @param {'fresh'|'recycle'|'hold_feed'} [source] */
export function getFeedDeductMode(source = FEED_SOURCES.FRESH) {
  const data = ensure()
  const normalized = normalizeFeedSource(source)
  if (normalized === FEED_SOURCES.HOLD) return FEED_DEDUCT_MODES.BATCH_PICK
  if (normalized === FEED_SOURCES.RECYCLE) {
    return normalizeFeedDeductMode(data.feedDeductModeRecycle)
  }
  return normalizeFeedDeductMode(data.feedDeductMode)
}

export function listSelectableBatches(itemId, options = {}) {
  const data = ensure()
  return listFeedableBatches(data.batches, itemId, todayStamp(), {
    ...options,
    source: normalizeFeedSource(options.source),
    locations: data.locations || [],
  })
}

/**
 * 进投料页前选来源：有上游待投且无线边新料时默认上游产出。
 * 返回 null 表示三类来源都没有可投批。
 */
export function resolveFeedSourceForItem(order, itemId, stepNo) {
  const id = String(itemId || '').trim()
  if (!id) return null
  const routeId = String(order?.productionRouteId || '').trim()
  const fresh = listSelectableBatches(id, { source: FEED_SOURCES.FRESH, order })
  const recycle = listSelectableBatches(id, { source: FEED_SOURCES.RECYCLE, order })
  const hold = listSelectableBatches(id, {
    source: FEED_SOURCES.HOLD,
    productionRouteId: routeId,
    order,
    stepNo,
  })
  if (hold.length && !fresh.length) return FEED_SOURCES.HOLD
  if (fresh.length) return FEED_SOURCES.FRESH
  if (hold.length) return FEED_SOURCES.HOLD
  if (recycle.length) return FEED_SOURCES.RECYCLE
  return null
}

export function listFeedPlaces() {
  return (ensure().locations || []).map((loc) => ({
    id: loc.id,
    name: loc.name,
    kind: loc.kind === 'tank' ? 'tank' : 'warehouse',
  }))
}

/** 产出去向位置。入仓库只出仓，入储罐只出罐；可按 destinationKind 再收窄 */
export function listOutputLocations(disposition, opts = {}) {
  return filterOutputLocations(ensure().locations || [], disposition, opts)
}

/** 本步计划外可选物料（其他步骤配方行 + 库存） */
export function listUnplannedItems(orderId, stepNo, options = {}) {
  const data = ensure()
  const order = data.orders.find((row) => row.id === orderId) || null
  return listUnplannedItemOptions(order, data.batches, stepNo, todayStamp(), {
    source: normalizeFeedSource(options.source),
    locations: data.locations || [],
  })
}

/** 本步挂上计划外投料行，回到执行页再点投料 */
export function addUnplannedFeedLine(input) {
  const result = applyAddUnplannedFeedLine(ensure(), input)
  persist()
  return result
}

export function removeUnplannedFeedLine(input) {
  const order = applyRemoveUnplannedFeedLine(ensure(), input)
  persist()
  return order
}

export function listFeedLocations(itemId, options = {}) {
  const data = ensure()
  return listFeedSourceLocations(data.batches, data.locations || [], itemId, todayStamp(), {
    source: normalizeFeedSource(options.source),
    order: options.order,
  })
}

export function previewFeedFifo(itemId, qty, locationId, options = {}) {
  const data = ensure()
  const loc = (data.locations || []).find((row) => row.id === locationId)
  const order = options.orderId
    ? data.orders.find((row) => row.id === options.orderId) || options.order || null
    : options.order || null
  return planFeedFifoAllocations(data.batches, itemId, qty, todayStamp(), {
    locationId,
    locationName: loc?.name || '',
    source: normalizeFeedSource(options.source),
    order,
    locations: data.locations || [],
  })
}

export function getBatchByNo(batchNo) {
  const no = String(batchNo || '').trim()
  if (!no) return null
  return ensure().batches.find((row) => row.batchNo === no) || null
}

export function explainScan(batchNo, itemId, options = {}) {
  const batch = ensure().batches.find((row) => row.batchNo === batchNo)
  if (!batch) return { ok: false, message: '没有这个批次号' }
  const reason = feedBlockReason(batch, itemId, todayStamp(), {
    source: normalizeFeedSource(options.source),
    productionRouteId: options.productionRouteId,
    order: options.order,
    stepNo: options.stepNo,
  })
  if (reason) return { ok: false, message: `${batch.batchNo}：${reason}`, batch }
  if (
    normalizeFeedSource(options.source) === FEED_SOURCES.FRESH &&
    options.order &&
    !isFreshFeedBatchAllowed(batch, ensure().locations || [], options.order)
  ) {
    return {
      ok: false,
      message: `${batch.batchNo}：未开启仓库直扣时，线边新料只能从本工作中心绑定的线边仓或储罐扣减`,
      batch,
    }
  }
  return { ok: true, batch }
}

export function confirmChargeQty(orderId, qty, operator) {
  const result = applyConfirmChargeQty(ensure(), {
    orderId,
    qty,
    operator,
    at: stamp(),
  })
  persist()
  return result
}

export function saveParams(orderId, stepNo, values, operator) {
  const order = applySaveParams(ensure(), {
    orderId,
    stepNo,
    values,
    operator,
    at: stamp(),
  })
  persist()
  return order
}

export function initiateAssay(orderId, stepNo, schemeId, sampleLocation, operator, itemId, sameLaunch = false) {
  const result = applyInitiateAssay(ensure(), {
    orderId,
    stepNo,
    schemeId,
    sampleLocation,
    operator,
    itemId,
    sameLaunch,
    at: stamp(),
  })
  persist()
  return result
}

export function completeAssay(orderId, stepNo, recordId, values, sampleLocation, operator) {
  const result = applyCompleteAssay(ensure(), {
    orderId,
    stepNo,
    recordId,
    values,
    sampleLocation,
    operator,
    at: stamp(),
  })
  persist()
  return result
}

export function postLightFeed(input) {
  const order = applyPostLightFeed(
    ensure(),
    { ...input, at: stamp() },
    todayStamp(),
  )
  persist()
  return order
}

export function postLightOutput(input) {
  const order = applyPostLightOutput(ensure(), { ...input, at: stamp() })
  persist()
  return order
}

/** 轻量指令可选的原料批次和入库料仓。 */
export function lightExecutionChoices(orderId, scope = 'customer') {
  const state = ensure()
  const order = (state.orders || []).find((row) => row.id === orderId)
  const locations = (state.locations || []).filter((row) => row.kind !== 'tank')
  const batches = (state.batches || []).filter((batch) => {
    if (feedBlockReason(batch, '', todayStamp())) return false
    const customer = Boolean(batch.customerSupply) || batch.supplyForm === '客供'
    if (order?.lightType === 'self') return !customer
    if (scope === 'plant') return !customer
    if (!customer) return false
    const batchCustomer = String(batch.customerName || '').trim()
    const orderCustomer = String(order?.customerName || '').trim()
    if (batchCustomer && orderCustomer && batchCustomer !== orderCustomer) return false
    return true
  })
  return { batches, locations }
}

export function postFeed(input) {
  const order = applyPostFeed(
    ensure(),
    { ...input, at: stamp(), deductMode: FEED_DEDUCT_MODES.BATCH_PICK },
    todayStamp(),
  )
  persist()
  return order
}

/** 按所选库位/储罐近效先出（FEFO）拆批过账 */
export function postFeedByLocation(input) {
  const order = applyPostFeedByLocation(
    ensure(),
    { ...input, at: stamp() },
    todayStamp(),
  )
  persist()
  return order
}

export function confirmStep(orderId, stepNo, payload) {
  const input = typeof payload === 'string' ? { operator: payload } : payload || {}
  const state = ensure()
  const order = applyConfirmStep(state, {
    orderId,
    stepNo,
    operator: input.operator || '',
    at: input.at || stamp(),
    equipmentId: input.equipmentId || '',
    outputQty: input.outputQty,
    remark: input.remark || '',
  })
  tryCompleteRouteMain(state.orders, order, stamp(), (row) => !completionErrors(row).length)
  persist()
  return order
}

export function postOutput(orderId, stepNo, rows, operator) {
  const order = applyPostOutput(ensure(), {
    orderId,
    stepNo,
    rows,
    operator,
    at: stamp(),
  })
  const qcNotes = []
  const step = order.steps?.find((row) => row.stepNo === Number(stepNo))
  ;(rows || []).forEach((row) => {
    const posted = [...(order.outputsPosted || [])].reverse().find((item) => item.outputId === row.outputId)
    if (!posted?.startAssay) return
    const output = (step?.outputs || []).find((item) => item.id === row.outputId)
    const result = createOutputAssayTask({
      orderId: order.id,
      batchNo: order.batchNo,
      stepNo,
      stepName: step?.name || '',
      itemId: output?.itemId || '',
      itemCode: output?.itemCode || order.productCode || '',
      itemName: posted.itemName,
      unit: posted.unit || order.unit,
      qty: posted.qty,
      role: posted.role,
      operator,
      forceNew: Boolean(row.forceNew),
      existingTaskId: row.forceNew ? '' : existingOutputAssayId(order, posted),
    })
    if (!result.ok) {
      qcNotes.push(result.message || '产出化验未生成')
      return
    }
    posted.assayReused = result.created === false
    if (!Array.isArray(order.outputQcRecords)) order.outputQcRecords = []
    const reused = order.outputQcRecords.some((item) => item.taskId === result.task.id)
    if (!reused) {
      order.outputQcRecords.push({
        itemId: output?.itemId || posted.itemId || '',
        role: posted.role,
        stepNo: Number(stepNo),
        bizScope: '成品检',
        taskId: result.task.id,
        qcNo: result.task.qcNo,
        qcStatus: result.task.qcStatus || '待质检',
        hardGate: posted.assayHardGate === true,
      })
    }
    posted.qcTaskId = result.task.id
    posted.qcNo = result.task.qcNo
  })
  persist()
  const linked = (rows || [])
    .filter((row) => row.startAssay)
    .map((row) => {
      const posted = [...(order.outputsPosted || [])].reverse().find((item) => item.outputId === row.outputId)
      if (!posted?.qcNo) return ''
      return posted.assayReused ? `已关联既有化验单 ${posted.qcNo}` : `已生成化验单 ${posted.qcNo}`
    })
    .filter(Boolean)
  return { order, qcNotes, linked }
}

/** 登记页 / 详情用：这条计划产出能不能开下游，以及可选配方。 */
export function outputSpawnView(output, disposition) {
  const state = ensure()
  const choices = downstreamFormulaChoices(output)
  const enabled = hasDownstreamSpawnConfig(output, state)
  let preview = '未配置下游'
  if (enabled && disposition === 'scrap') preview = '废弃不可开'
  else if (enabled) preview = '可开下游'
  return {
    enabled,
    auto: canAutoSpawnBranch(),
    choices,
    preview,
  }
}

export function postedSpawnState(order, posted) {
  const state = ensure()
  if (order?.productionRouteId) return { canSpawn: false, reason: '多配方已按路线生成子令，不再另开下游' }
  if (order?.status !== 'running') return { canSpawn: false, reason: '执行中的指令才能开下游' }
  const blocked = spawnBlockedReason(posted, state)
  if (blocked) return { canSpawn: false, reason: blocked }
  const assay = outputAssaySpawnBlock(order, posted, getQcById)
  if (assay) return { canSpawn: false, reason: assay }
  return { canSpawn: true, reason: '' }
}

export function postedCanSpawn(order, posted) {
  return postedSpawnState(order, posted).canSpawn
}

/**
 * 已登记产出开下游。可多笔同物料合批。
 * releaseNow 为生成后立即下发；留位待判须带最终去向和位置。
 */
export function spawnBranchOrders(orderId, payload = {}) {
  const batchIds = payload.batchIds?.length ? payload.batchIds : payload.batchId ? [payload.batchId] : []
  const child = createBranchOrderFromOutputs(ensure(), {
    parentOrderId: orderId,
    batchIds,
    formulaId: payload.formulaId,
    decideDisposition: payload.decideDisposition,
    decideLocationId: payload.decideLocationId,
    releaseNow: Boolean(payload.releaseNow),
    operator: payload.operator || '',
    at: stamp(),
    getTask: getQcById,
  })
  persist()
  return child
}

/** 单笔开下游。 */
export function spawnBranchOrder(orderId, batchId, formulaId, operator, extra = {}) {
  return spawnBranchOrders(orderId, {
    batchId,
    formulaId,
    operator,
    ...extra,
  })
}

/** 产出过账后补有效含量，写回登记记录和库存批次 */
export function patchOutputContent(orderId, { batchId, content } = {}) {
  const state = ensure()
  const order = state.orders.find((row) => row.id === orderId)
  if (!order) throw new Error('指令不存在')
  if (order.status !== 'running') throw new Error('执行中的指令才能补含量')
  const posted = (order.outputsPosted || []).find((row) => row.batchId === batchId)
  if (!posted) throw new Error('登记记录不存在')
  const filled = posted.contentUsed != null && posted.contentUsed !== '' && Number(posted.contentUsed) > 0
  if (!posted.contentPending && filled) throw new Error('这条记录已有含量')
  const value = Number(content)
  if (!(value > 0)) throw new Error('请填写有效含量')
  posted.contentUsed = value
  posted.contentPending = false
  const batch = (state.batches || []).find((row) => row.id === batchId)
  if (batch) batch.content = value
  persist()
  return order
}

/** 投料过账后补有效含量，只写回这一笔投料 */
export function patchFeedContent(orderId, { feedId, content } = {}) {
  const state = ensure()
  const order = state.orders.find((row) => row.id === orderId)
  if (!order) throw new Error('指令不存在')
  if (order.status !== 'running') throw new Error('执行中的指令才能补含量')
  const feed = (order.feeds || []).find((row) => row.id === feedId)
  if (!feed) throw new Error('投料记录不存在')
  const filled = feed.contentUsed != null && feed.contentUsed !== '' && Number(feed.contentUsed) > 0
  if (!feed.contentPending && filled) throw new Error('这条记录已有含量')
  const value = Number(content)
  if (!(value > 0)) throw new Error('请填写有效含量')
  feed.contentUsed = value
  feed.contentPending = false
  persist()
  return order
}

function existingOutputAssayId(order, posted) {
  const hit = [...(order.outputQcRecords || [])].reverse().find((row) => {
    if (posted.itemId && row.itemId && row.itemId !== posted.itemId) return false
    if (posted.role && row.role && row.role !== posted.role) return false
    if (Number(row.stepNo) !== Number(posted.stepNo)) return false
    const task = row.taskId ? getQcById(row.taskId) : null
    if (task?.qcStatus === '已终止') return false
    return Boolean(row.taskId)
  })
  return hit?.taskId || ''
}

/** 过程检完成后回写步骤检单状态（对齐 Web syncBatchStepQcFromTask） */
export function syncProcessAssayToBatch(task) {
  if (!task || task.sourceType !== 'batch_instruction') return null
  const state = ensure()
  const order = (state.orders || []).find((row) => row.id === task.sourceDocId) || null
  if (!order) return null
  if (!syncStepQcRecordFromTask(order, task)) return null
  persist()
  return order
}

/** 成品检完成后，把实测含量回填到仍待补的产出批次 */
export function syncOutputAssayToBatch(task) {
  if (!task || task.sourceType !== 'batch_output' || task.qcStatus !== '已完成') return null
  const state = ensure()
  const order = (state.orders || []).find((row) => row.id === task.sourceDocId) || null
  if (!order) return null
  const values = task.lineItems?.[0]?.fieldValues || []
  const hit = values.find((row) => {
    const code = String(row.fieldCode || '')
    if (!code || code.startsWith('QC_')) return false
    const n = Number(row.value)
    return Number.isFinite(n) && n > 0
  })
  if (!hit) return null
  const content = Number(hit.value)
  let changed = false
  ;(order.outputsPosted || []).forEach((row) => {
    if (row.qcTaskId !== task.id || !row.contentPending) return
    row.contentUsed = content
    row.contentPending = false
    const batch = (state.batches || []).find((item) => item.id === row.batchId)
    if (batch) batch.content = content
    changed = true
  })
  const record = (order.outputQcRecords || []).find((row) => row.taskId === task.id)
  if (record) {
    record.qcStatus = '已完成'
    record.qcResult = task.qcResult || ''
    changed = true
  }
  if (changed) persist()
  return order
}

export function completeOrder(orderId, operator) {
  const state = ensure()
  const order = applyCompleteOrder(state, {
    orderId,
    operator,
    at: stamp(),
  })
  tryCompleteRouteMain(state.orders, order, stamp(), (row) => !completionErrors(row).length)
  persist()
  return order
}

export function completeRouteMain(mainId, operator) {
  const state = ensure()
  const main = (state.orders || []).find((row) => row.id === mainId)
  if (!isRouteMain(main)) throw new Error('不是多配方主令')
  if (main.status === 'done') throw new Error('主令已完成')
  if (main.status !== 'running') throw new Error('只有执行中的主令可以完成')
  main.status = 'done'
  main.completedAt = stamp()
  main.completedBy = operator || ''
  persist()
  return main
}

export function addRouteCharge(mainId, stageId) {
  const state = ensure()
  const main = (state.orders || []).find((row) => row.id === mainId)
  if (!isRouteMain(main)) throw new Error('不是多配方主令')
  if (main.status === 'done') throw new Error('主令已完成，不能再开槽')
  const siblings = listFormulaCharges(state.orders, mainId, stageId, { includeCancelled: true })
  const sample = siblings.find((row) => row.status !== 'cancelled') || siblings[0]
  if (!sample) throw new Error('找不到该配方')
  if (isRouteEntryStage(state.orders, main, stageId)) throw new Error('入口段不能再开一槽')
  const seq = Math.max(0, ...siblings.map((row) => Number(row.campaignSeq) || 1)) + 1
  const copy = JSON.parse(JSON.stringify(sample))
  const id = `bo-route-${Date.now()}`
  Object.assign(copy, {
    id,
    batchNo: `${main.batchNo}-S${seq}`,
    campaignSeq: seq,
    status: 'pending_release',
    extraCharge: true,
    feeds: [],
    outputsPosted: [],
    confirmedSteps: [],
    paramActuals: [],
    stepQcMap: {},
    outputQcRecords: [],
    completedAt: '',
    completedBy: '',
    createdAt: stamp(),
    remark: '生产中多开的一槽',
  })
  state.orders.unshift(copy)
  persist()
  return copy
}

export function orderCompletionErrors(orderId) {
  return completionErrors(getOrder(orderId))
}

export { batchStatusLabel, currentStep, FEED_DEDUCT_MODES, FEED_SOURCES }
