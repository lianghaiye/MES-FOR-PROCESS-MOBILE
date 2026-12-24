/**
 * 产出开下游指令。与 Web 一致：
 * 登记只过账，不在确认时开下游。auto 配置保留但不再按笔自动开。
 * 已登记明细可单笔或同物料软合批开；仅下游待投 / 留位待判可开；
 * 留位待判开时强制确认为下游待投；回用/入库/再提走确认去向。
 */

import { getDownstreamFormula } from '../mock/downstreamFormulas.js'
import { isSpawnBranchOrderEnabled as readSpawnBranchOrderFlag } from '../config/featureFlags.js'
import { resolveAssaySchemesForStep } from './qcProcessConfig.js'

function round3(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 1000) / 1000
}

export const DOWNSTREAM_SPAWN_MODE = {
  MANUAL: 'manual',
  AUTO: 'auto',
}

export function isSpawnBranchOrderEnabled() {
  return readSpawnBranchOrderFlag()
}

export function listDownstreamFormulaIds(source = {}) {
  if (Array.isArray(source.downstreamFormulaIds)) {
    return [
      ...new Set(source.downstreamFormulaIds.map((id) => String(id || '').trim()).filter(Boolean)),
    ]
  }
  const one = String(source.downstreamFormulaId || '').trim()
  return one ? [one] : []
}

export function normalizeDownstreamSpawn(source = {}) {
  const enabled = Boolean(source.downstreamSpawnEnabled)
  const ids = listDownstreamFormulaIds(source)
  let mode =
    source.downstreamSpawnMode === DOWNSTREAM_SPAWN_MODE.AUTO
      ? DOWNSTREAM_SPAWN_MODE.AUTO
      : DOWNSTREAM_SPAWN_MODE.MANUAL
  if (ids.length !== 1) mode = DOWNSTREAM_SPAWN_MODE.MANUAL
  if (!enabled) {
    return {
      downstreamSpawnEnabled: false,
      downstreamFormulaIds: [],
      downstreamFormulaId: '',
      downstreamSpawnMode: DOWNSTREAM_SPAWN_MODE.MANUAL,
    }
  }
  return {
    downstreamSpawnEnabled: true,
    downstreamFormulaIds: ids,
    downstreamFormulaId: ids[0] || '',
    downstreamSpawnMode: mode,
  }
}

export function hasDownstreamSpawnConfig(row = {}) {
  if (!isSpawnBranchOrderEnabled()) return false
  const cfg = normalizeDownstreamSpawn(row)
  return cfg.downstreamSpawnEnabled && cfg.downstreamFormulaIds.length > 0
}

/** 软合批后按笔自动开会打散合批，故始终关闭。 */
export function canAutoSpawnBranch() {
  return false
}

function isScrapDisposition(value) {
  return String(value || '').trim() === 'scrap'
}

function isPendingDecideDisposition(value) {
  const text = String(value || '').trim()
  return text === 'hold_decide' || text === 'pending_decide'
}

/** 开下游仅：下游待投，或留位待判（开时强制确认为下游待投） */
export function isDownstreamSpawnDisposition(disposition) {
  const next = String(disposition || '').trim()
  return next === 'hold_feed' || isPendingDecideDisposition(next)
}

/** 已开下游占用的数量。旧数据只挂 branchOrderId 时视为整笔已占用。 */
export function outputDownstreamAllocatedQty(outputRow = {}) {
  const rows = Array.isArray(outputRow.downstreamAllocations) ? outputRow.downstreamAllocations : null
  if (rows) return round3(rows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0))
  if (outputRow.branchOrderId || outputRow.branchBatchNo) return round3(outputRow.qty)
  return 0
}

export function outputDownstreamRemainQty(outputRow = {}) {
  return round3(Math.max(0, (Number(outputRow.qty) || 0) - outputDownstreamAllocatedQty(outputRow)))
}

/** 按「可交接量 ÷ 每槽交接投料」开槽。base 是交接料每槽用量，不是下游主产品基准批量。 */
export function planDownstreamCharges(availableQty, feedPerCharge, unit = '') {
  const available = round3(availableQty)
  const base = round3(feedPerCharge)
  const unitText = unit || ''
  if (!(base > 0)) {
    return {
      ok: false,
      message: '下游配方未配置该交接料的每槽投料量，不能开下游',
      slots: 0,
      base,
      available,
      take: 0,
      remainder: available,
    }
  }
  const slots = Math.floor((available + 1e-9) / base)
  if (slots < 1) {
    return {
      ok: false,
      message: `可开 ${available} ${unitText}，不足下游一槽投料 ${base} ${unitText}，先留在储罐`,
      slots: 0,
      base,
      available,
      take: 0,
      remainder: available,
    }
  }
  const take = round3(slots * base)
  return {
    ok: true,
    message: '',
    slots,
    base,
    available,
    take,
    remainder: round3(available - take),
  }
}

/** 下游配方中某一物料的每槽投料量（交接开槽用）。 */
export function feedPerChargeOf(formula, itemId) {
  const line = (formula?.feedLines || []).find((row) => String(row.itemId) === String(itemId))
  const qty = Number(line?.baseQty)
  return qty > 0 ? qty : 0
}

export function allocateDownstreamCharges(outputs, base, slots) {
  const charges = Array.from({ length: slots }, () => [])
  let chargeIndex = 0
  let filled = 0
  ;(outputs || []).forEach((output) => {
    let left = outputDownstreamRemainQty(output)
    while (left > 1e-9 && chargeIndex < slots) {
      const room = round3(base - filled)
      const part = round3(Math.min(left, room))
      if (!(part > 0)) break
      charges[chargeIndex].push({
        outputId: output.outputId || output.id,
        batchId: output.batchId,
        batchNo: output.batchNo || '',
        qty: part,
      })
      left = round3(left - part)
      filled = round3(filled + part)
      if (filled + 1e-9 >= base) {
        chargeIndex += 1
        filled = 0
      }
    }
  })
  return charges
}

export function canSpawnBranchFromOutput(outputRow = {}, state) {
  if (!hasDownstreamSpawnConfig(outputRow, state)) return false
  if (!outputRow.batchId) return false
  if (!(outputDownstreamRemainQty(outputRow) > 0)) return false
  if (isScrapDisposition(outputRow.disposition)) return false
  if (!isDownstreamSpawnDisposition(outputRow.disposition)) return false
  return true
}

export function needsDecideOnSpawn(outputRow = {}) {
  return isPendingDecideDisposition(outputRow.disposition)
}

export function spawnBlockedReason(outputRow = {}, state) {
  if (!hasDownstreamSpawnConfig(outputRow, state)) return '未配置下游配方'
  if (!outputRow.batchId) return '产出尚未生成批次'
  if (!(outputDownstreamRemainQty(outputRow) > 0)) {
    if (
      outputRow.branchOrderId ||
      outputRow.branchBatchNo ||
      (outputRow.downstreamAllocations || []).length
    ) {
      return '已全部开成下游指令'
    }
    return '可开数量为 0'
  }
  if (isScrapDisposition(outputRow.disposition)) return '废弃产出不能开下游'
  if (!isDownstreamSpawnDisposition(outputRow.disposition)) {
    return '回用/入库/再提请走「确认去向」；开下游仅支持「下游待投」或「留位待判」'
  }
  return ''
}

export function intersectDownstreamFormulaIds(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean)
  if (!list.length) return []
  let intersection = listDownstreamFormulaIds(list[0])
  for (let i = 1; i < list.length; i += 1) {
    const ids = new Set(listDownstreamFormulaIds(list[i]))
    intersection = intersection.filter((id) => ids.has(id))
  }
  return intersection
}

export function canMergeSpawnOutputs(rows = [], state) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean)
  if (!list.length) return false
  if (!list.every((row) => canSpawnBranchFromOutput(row, state))) return false
  const itemId = String(list[0].itemId || '')
  if (!itemId || list.some((row) => String(row.itemId || '') !== itemId)) return false
  return intersectDownstreamFormulaIds(list).length > 0
}

/** 硬门禁未完成或不合格时不能开下游。记录门禁不拦。 */
export function outputAssaySpawnBlock(order, output, getTask) {
  if (!output) return ''
  const hard = output.assayHardGate === true || (output.assayHardGate !== false && output.startAssay)
  if (!hard) return ''
  const name = output.itemName || '该产出'
  const records = (order?.outputQcRecords || []).filter(
    (row) =>
      String(row.itemId || '') === String(output.itemId || '') &&
      (!output.role || !row.role || row.role === output.role) &&
      (!output.stepNo || !row.stepNo || Number(row.stepNo) === Number(output.stepNo)),
  )
  if (!records.length) return `${name}已挂产出化验硬门禁，请先完成化验再开下游`
  for (const row of records) {
    const task = typeof getTask === 'function' ? getTask(row.taskId) : null
    const status = task?.qcStatus || row.qcStatus || ''
    const result = String(task?.qcResult || row.qcResult || '')
    if (status !== '已完成') return `${name}产出化验未完成，不能开下游`
    if (/不合格|不通过/.test(result)) return `${name}产出化验不合格，不能开下游`
    if (result && !/通过|合格|让步/.test(result)) return `${name}产出化验未通过，不能开下游`
  }
  return ''
}

export function downstreamFormulaChoices(row = {}) {
  const handoffItemId = String(row?.itemId || '').trim()
  return listDownstreamFormulaIds(row)
    .map((id) => getDownstreamFormula(id))
    .filter(Boolean)
    .map((formula) => {
      const feedPer = handoffItemId ? feedPerChargeOf(formula, handoffItemId) : 0
      const handoffLine = (formula.feedLines || []).find(
        (line) => String(line.itemId) === handoffItemId,
      )
      return {
        id: formula.id,
        label: `${formula.formulaNo || ''} ${formula.name || ''}`.trim(),
        baseBatchQty: formula.baseBatchQty,
        unit: formula.unit || '',
        mainUnit: formula.unit || '',
        feedPerCharge: feedPer,
        handoffUnit: handoffLine?.unit || row?.unit || '',
        itemId: formula.itemId || '',
      }
    })
}

function nextBatchNo(state) {
  const stamp = Date.now().toString().slice(-8)
  let batchNo = `BO${stamp}`
  const used = new Set((state.orders || []).map((row) => row.batchNo))
  let n = 0
  while (used.has(batchNo)) {
    n += 1
    batchNo = `BO${stamp}${n}`
  }
  return batchNo
}

function cloneSteps(formula, childId) {
  return (formula.steps || []).map((step) => {
    const row = {
      ...step,
      processName: step.processName || step.name,
      positionNames: [...(step.positionNames || [])],
      equipmentIds: [...(step.equipmentIds || [])],
      targets: [...(step.targets || [])],
      outputs: (step.outputs || []).map((output) => ({
        ...output,
        id: `${output.id}-${childId}`,
      })),
    }
    row.assaySchemes = resolveAssaySchemesForStep(
      Array.isArray(step.assaySchemes) && step.assaySchemes.length
        ? step
        : { ...step, assaySchemes: undefined },
      null,
    )
    return row
  })
}

function applySpawnDisposition(state, output, decideDisposition, decideLocationId) {
  if (!needsDecideOnSpawn(output)) return
  const next = String(decideDisposition || '').trim()
  // 开下游口径：最终去向只能下游待投
  if (next !== 'hold_feed') {
    throw new Error('开下游时最终去向只能为「下游待投」；回用/入库/再提请走确认去向')
  }
  const locId = String(decideLocationId || output.locationId || '').trim()
  if (!locId) throw new Error('留位待判开下游请选择最终位置')
  const loc = (state.locations || []).find((row) => row.id === locId) || null
  if (!loc) throw new Error('最终位置不存在')
  output.disposition = 'hold_feed'
  output.locationId = loc.id
  output.locationName = loc.name || ''
  const batch = (state.batches || []).find((row) => row.id === output.batchId)
  if (batch) {
    batch.disposition = 'hold_feed'
    batch.locationId = loc.id
    batch.locationName = loc.name || ''
    batch.status = 'await_hold_feed'
  }
}

/**
 * 多笔同物料产出开下游：按交接料每槽投料开槽；子令数量用下游主产品基准批量。
 */
export function createBranchOrderFromOutputs(
  state,
  {
    parentOrderId,
    batchIds,
    formulaId,
    decideDisposition,
    decideLocationId,
    releaseNow = false,
    operator,
    at,
    getTask,
  } = {},
) {
  if (!isSpawnBranchOrderEnabled()) throw new Error('当前未开启下游指令')
  const parent = (state.orders || []).find((row) => row.id === parentOrderId)
  if (!parent) throw new Error('主线批次指令不存在')
  const ids = [...new Set((Array.isArray(batchIds) ? batchIds : []).map((id) => String(id || '').trim()).filter(Boolean))]
  if (!ids.length) throw new Error('请选择至少一笔产出')
  const outputs = ids.map((batchId) => {
    const output = (parent.outputsPosted || []).find((row) => row.batchId === batchId)
    if (!output) throw new Error('产出行不存在')
    applySpawnDisposition(state, output, decideDisposition, decideLocationId)
    const assayBlock = outputAssaySpawnBlock(parent, output, getTask)
    if (assayBlock) throw new Error(assayBlock)
    if (!canSpawnBranchFromOutput(output, state)) {
      throw new Error(spawnBlockedReason(output, state) || '当前产出不能开下游指令')
    }
    return output
  })
  const itemId = String(outputs[0].itemId || '')
  if (!itemId || outputs.some((row) => String(row.itemId || '') !== itemId)) {
    throw new Error('只能合并同一物料的产出开下游')
  }
  let formulaIds = listDownstreamFormulaIds(outputs[0])
  for (let i = 1; i < outputs.length; i += 1) {
    const set = new Set(listDownstreamFormulaIds(outputs[i]))
    formulaIds = formulaIds.filter((id) => set.has(id))
  }
  if (!formulaIds.length) throw new Error('所选产出没有共同的下游配方')
  const pickId = String(formulaId || '').trim() || (formulaIds.length === 1 ? formulaIds[0] : '')
  if (!pickId) throw new Error('配置了多个下游配方，请选择要用哪一张')
  if (!formulaIds.includes(pickId)) throw new Error('所选配方不在产出的下游配置交集中')
  const formula = getDownstreamFormula(pickId)
  if (!formula || formula.status !== 'active') throw new Error('下游配方不存在或未生效')
  const handoffUnit = outputs[0].unit || ''
  const feedPerCharge = feedPerChargeOf(formula, itemId)
  if (!(feedPerCharge > 0)) {
    throw new Error(
      `下游配方未配置物料「${outputs[0].itemName || itemId}」的投料行，无法按交接量开槽`,
    )
  }
  const available = round3(outputs.reduce((sum, row) => sum + outputDownstreamRemainQty(row), 0))
  const plan = planDownstreamCharges(available, feedPerCharge, handoffUnit)
  if (!plan.ok) throw new Error(plan.message)
  const chargeQty = Number(formula.baseBatchQty) || 0
  if (!(chargeQty > 0)) throw new Error('下游配方未设置基准批量，不能开下游')
  const mainUnit = formula.unit || ''
  const charges = allocateDownstreamCharges(outputs, plan.base, plan.slots)
  const created = charges.map((slices, index) => {
    const preferredBatches = []
    slices.forEach((slice) => {
      const prev = preferredBatches.find((row) => row.batchId === slice.batchId)
      if (prev) prev.qty = round3(prev.qty + slice.qty)
      else preferredBatches.push({ batchId: slice.batchId, batchNo: slice.batchNo || '', qty: slice.qty })
    })
    const firstBatch = preferredBatches[0] || {}
    const childId = `bo-br-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`
    const attachPreferred = (line, lineIndex) => {
      const matched = line.itemId === itemId
      return {
        id: line.id || `line-${childId}-${lineIndex}`,
        stepNo: line.stepNo,
        itemId: line.itemId,
        itemName: line.itemName,
        unit: line.unit,
        calcMode: line.calcMode || 'qty',
        baseQty: line.baseQty,
        preferredBatchId: matched ? firstBatch.batchId || '' : '',
        preferredBatchNo: matched ? firstBatch.batchNo || '' : '',
        preferredBatches: matched ? preferredBatches.map((batch) => ({ ...batch })) : [],
      }
    }
    const feedLines = (formula.feedLines || []).map(attachPreferred)
    if (!feedLines.some((line) => line.itemId === itemId)) {
      feedLines.unshift({
        id: `line-${childId}-src`,
        stepNo: 1,
        itemId,
        itemName: outputs[0].itemName,
        unit: handoffUnit,
        calcMode: 'qty',
        baseQty: plan.base,
        preferredBatchId: firstBatch.batchId || '',
        preferredBatchNo: firstBatch.batchNo || '',
        preferredBatches: preferredBatches.map((batch) => ({ ...batch })),
      })
    }
    const child = {
      id: childId,
      batchNo: nextBatchNo(state),
      status: releaseNow ? 'running' : 'pending_release',
      sizing: 'full',
      productName: formula.productName,
      productCode: formula.productCode,
      itemId: formula.itemId || '',
      unit: mainUnit,
      qty: chargeQty,
      qtyConfirmed: true,
      baseBatchQty: formula.baseBatchQty,
      workCenter: parent.workCenter || formula.workCenter || '',
      tankName: '',
      tankCapacity: null,
      tankOperating: null,
      tankUnit: '',
      feedPlanText: parent.feedPlanText || '',
      feedPlanId: parent.feedPlanId || '',
      sourceLabel: `下游 ← ${parent.batchNo}`,
      formulaId: formula.id,
      formulaName: formula.name,
      formulaVersion: formula.version,
      createdAt: at || '',
      createdBy: operator || '',
      parentOrderId: parent.id,
      parentBatchNo: parent.batchNo,
      parentOutputBatchId: firstBatch.batchId || '',
      parentOutputBatchIds: preferredBatches.map((batch) => batch.batchId),
      steps: cloneSteps(formula, childId),
      feedLines,
      feeds: [],
      paramActuals: [],
      stepQcMap: {},
      confirmedSteps: [],
      outputsPosted: [],
    }
    state.orders.unshift(child)
    slices.forEach((slice) => {
      const output = outputs.find(
        (row) => (row.outputId || row.id) === slice.outputId || row.batchId === slice.batchId,
      )
      if (!output) return
      if (!Array.isArray(output.downstreamAllocations)) output.downstreamAllocations = []
      output.downstreamAllocations.push({
        orderId: child.id,
        batchNo: child.batchNo,
        qty: slice.qty,
      })
      output.branchOrderId = child.id
      output.branchBatchNo = child.batchNo
      output.branchFormulaName = formula.name
    })
    return child
  })
  return {
    orders: created,
    slots: plan.slots,
    base: plan.base,
    available,
    remainder: plan.remainder,
    unit: handoffUnit,
    chargeQty,
    mainUnit,
  }
}

/** 单笔开下游。 */
export function createBranchOrderFromOutput(state, payload = {}) {
  const batchId = payload.batchId || (payload.batchIds || [])[0]
  return createBranchOrderFromOutputs(state, {
    ...payload,
    batchIds: batchId ? [batchId] : [],
  })
}
