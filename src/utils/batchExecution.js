/** 流程型批次指令执行规则。纯函数，供页面与校验脚本共用。 */

import { assertExecutionEquipment } from '../mock/stepEquipment.js'
import {
  batchStepConfirmRequiresFeed,
  batchStepConfirmRequiresOutput,
} from './businessRuleBridge.js'
import { hasDownstreamSpawnConfig, normalizeDownstreamSpawn, outputAssaySpawnBlock } from './downstreamSpawn.js'
import { qtyInUnit } from './productionUnit.js'
import { routeUpstreamError } from './routeInstruction.js'
import { ensureStepAssaySchemes, stepAssaySchemes } from './qcProcessConfig.js'
import { createProcessAssayTask, getQcById } from './qcTaskBridge.js'
import {
  assayItemCandidatesForStep,
  recordAssayItemKey,
  resolveAssayCatalogItem,
} from './processDefaultOutputs.js'
import {
  isFreshFeedBatchAllowed,
  isFreshFeedLocationAllowed,
  listFreshFeedWarehouses,
} from './feedDirectDeduct.js'

export const ORDER_STATUS_LABEL = {
  pending_release: '待下发',
  running: '执行中',
  done: '完成',
}

export function round3(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 1000) / 1000
}

export function todayStamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

export function nowStamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${todayStamp(date)} ${p(date.getHours())}:${p(date.getMinutes())}`
}

export function findOrder(state, orderId) {
  const order = (state.orders || []).find((row) => row.id === orderId)
  if (!order) throw new Error('批次指令不存在')
  return order
}

export function findStep(order, stepNo) {
  const step = (order.steps || []).find((row) => row.stepNo === Number(stepNo))
  if (!step) throw new Error('步骤不存在')
  return step
}

export function isStepConfirmed(order, stepNo) {
  return (order.confirmedSteps || []).some((row) => row.stepNo === Number(stepNo))
}

export function contentFraction(content) {
  const n = Number(content)
  if (!(n > 0)) return null
  return n > 1 ? n / 100 : n
}

export function isExpired(batch, today) {
  if (!batch?.expiryControl) return false
  if (!batch.expiryDate) return false
  return batch.expiryDate <= today
}

/** 投料来源：线边新料 / 回流料 / 上游产出（下游待投产出批） */
export const FEED_SOURCES = {
  FRESH: 'fresh',
  RECYCLE: 'recycle',
  HOLD: 'hold_feed',
}

export function normalizeFeedSource(value) {
  const text = String(value || '').trim()
  if (text === FEED_SOURCES.RECYCLE) return FEED_SOURCES.RECYCLE
  if (text === FEED_SOURCES.HOLD) return FEED_SOURCES.HOLD
  return FEED_SOURCES.FRESH
}

const SIDE_STATUSES = new Set([
  'await_reuse',
  'await_reextract',
  'await_decide',
  'await_staging',
  'await_inbound',
])

export function feedBlockReason(batch, itemId, today, options = {}) {
  if (!batch) return '原料批次不存在'
  if (itemId && batch.itemId !== itemId) return '不是本步物料'
  if (!(Number(batch.qty) > 0)) return '批次库存不足'
  if (batch.status === 'expired' || isExpired(batch, today)) return '过期批次不能投料'
  if (batch.status === 'rejected') return '不合格批次不能投料'

  const source = normalizeFeedSource(options.source)
  if (source === FEED_SOURCES.HOLD) {
    if (batch.status !== 'await_hold_feed') return '上游产出只能选待投的上游批次'
    return ''
  }
  if (source === FEED_SOURCES.RECYCLE) {
    if (batch.status === 'await_reuse' || batch.status === 'await_staging') return ''
    return '回流料只能投待回用批次'
  }

  if (SIDE_STATUSES.has(batch.status)) return '线边新料不能投回流/待处理批次'
  if (batch.status === 'pending') return '待检批次不能投料'
  if (batch.status !== 'released' && batch.status !== 'concession') {
    return '只能投合格或让步接收批次'
  }
  return ''
}

/** 投料扣减：自主选批 / 库位近效先出 FEFO / 两者皆可（对齐 Web） */
export const FEED_DEDUCT_MODES = {
  BATCH_PICK: 'batch_pick',
  LOCATION_FIFO: 'location_fifo',
  EITHER: 'either',
}

export function normalizeFeedDeductMode(value) {
  const text = String(value || '').trim()
  if (text === FEED_DEDUCT_MODES.LOCATION_FIFO) return FEED_DEDUCT_MODES.LOCATION_FIFO
  if (text === FEED_DEDUCT_MODES.EITHER || text === 'both') return FEED_DEDUCT_MODES.EITHER
  return FEED_DEDUCT_MODES.BATCH_PICK
}

function batchMatchesFeedLocation(batch, locationId, locations) {
  const want = String(locationId || '').trim()
  if (!want) return true
  const got = String(batch?.locationId || '').trim()
  if (got === want) return true
  const wantLoc = (locations || []).find((row) => row.id === want)
  const gotLoc = (locations || []).find((row) => row.id === got)
  const wantName = String(wantLoc?.name || '').trim()
  const gotName = String(gotLoc?.name || batch?.locationName || batch?.warehouse || '').trim()
  return Boolean(wantName && gotName && wantName === gotName)
}

export function listFeedableBatches(batches, itemId, today, options = {}) {
  const locationId = String(options.locationId || '').trim()
  const source = normalizeFeedSource(options.source)
  const productionRouteId = String(options.productionRouteId || '').trim()
  return (batches || [])
    .filter((batch) => {
      if (
        feedBlockReason(batch, itemId, today, {
          source,
          productionRouteId,
          order: options.order,
          stepNo: options.stepNo,
        })
      )
        return false
      if (locationId && !batchMatchesFeedLocation(batch, locationId, options.locations)) return false
      if (source === FEED_SOURCES.FRESH && options.order) {
        if (!isFreshFeedBatchAllowed(batch, options.locations, options.order)) return false
      }
      return true
    })
    .sort((a, b) => {
      const ae = a.expiryControl && a.expiryDate ? a.expiryDate : '9999-99-99'
      const be = b.expiryControl && b.expiryDate ? b.expiryDate : '9999-99-99'
      if (ae !== be) return ae < be ? -1 : 1
      return String(a.inboundAt || '').localeCompare(String(b.inboundAt || ''))
    })
}

/** 某物料可走库位 FEFO 的来源仓/罐（带可扣量） */
export function listFeedSourceLocations(batches, locations, itemId, today, options = {}) {
  const source = normalizeFeedSource(options.source)
  const feedable = listFeedableBatches(batches, itemId, today, {
    source,
    order: options.order,
    locations,
  })
  const qtyByLoc = new Map()
  const qtyByName = new Map()
  feedable.forEach((batch) => {
    const id = String(batch.locationId || '').trim()
    const name = String(batch.locationName || batch.warehouse || '').trim()
    const qty = Number(batch.qty || 0)
    if (id) qtyByLoc.set(id, round3((qtyByLoc.get(id) || 0) + qty))
    if (name) qtyByName.set(name, round3((qtyByName.get(name) || 0) + qty))
  })
  const locQty = (loc) =>
    qtyByLoc.get(loc.id) || qtyByName.get(String(loc.name || '').trim()) || 0
  const unit = feedable[0]?.unit || ''
  const merged = [...(locations || [])]
  if (source === FEED_SOURCES.FRESH && options.order) {
    const seen = new Set(merged.map((row) => row.id))
    const seenNames = new Set(merged.map((row) => row.name))
    listFreshFeedWarehouses(options.order).forEach((wh) => {
      if (seen.has(wh.id) || seenNames.has(wh.name)) return
      merged.push({ id: wh.id, name: wh.name, kind: 'silo' })
    })
  }
  return merged
    .filter((loc) => {
      if (!(locQty(loc) > 0)) return false
      if (source === FEED_SOURCES.FRESH && options.order) {
        return isFreshFeedLocationAllowed(loc, options.order)
      }
      return true
    })
    .map((loc) => {
      const qty = locQty(loc)
      const kindLabel = loc.kind === 'tank' ? '储罐' : '仓库'
      const unitText = unit ? ` ${unit}` : ''
      return {
        id: loc.id,
        name: loc.name,
        kind: loc.kind === 'tank' ? 'tank' : 'silo',
        qty,
        unit,
        label: `${loc.name}（${kindLabel} · 可扣 ${qty}${unitText}）`,
      }
    })
}

/**
 * 按库位近效先出拆分投料量；过期批不参与。
 * options.locationId 必填时仅在该库位/罐内扣。
 */
export function planFeedFifoAllocations(batches, itemId, qty, today, options = {}) {
  const need = round3(qty)
  if (!(need > 0)) return []
  const locationId = String(options.locationId || '').trim()
  if (!locationId) throw new Error('请选择来源库位（储罐/仓库）')
  const source = normalizeFeedSource(options.source)
  if (source === FEED_SOURCES.FRESH && options.order) {
    const loc =
      (options.locations || []).find((row) => row.id === locationId) || {
        id: locationId,
        name: options.locationName || '',
        kind: 'silo',
      }
    if (!isFreshFeedLocationAllowed(loc, options.order)) {
      throw new Error('未开启仓库直扣时，线边新料只能从本工作中心绑定的线边仓或储罐扣减')
    }
  }
  const candidates = listFeedableBatches(batches, itemId, today, {
    locationId,
    source,
    order: options.order,
    locations: options.locations,
  })
  const sample = candidates[0] || (batches || []).find((row) => row.itemId === itemId)
  const name = sample?.itemName || itemId || '物料'
  const locName =
    options.locationName ||
    sample?.locationName ||
    locationId
  let left = need
  const rows = []
  for (const batch of candidates) {
    if (left <= 1e-9) break
    const available = round3(Number(batch.qty) || 0)
    if (!(available > 0)) continue
    const take = round3(Math.min(available, left))
    rows.push({
      batchId: batch.id,
      batchNo: batch.batchNo,
      qty: take,
      content: batch.content,
      locationId: batch.locationId,
      locationName: batch.locationName || locName,
    })
    left = round3(left - take)
  }
  if (left > 1e-9) {
    const have = round3(need - left)
    throw new Error(`${name} 在「${locName}」可扣量不足（可扣 ${have}，本次 ${need}，还差 ${left}）`)
  }
  return rows
}

export function scaleOf(order) {
  if (!order?.qtyConfirmed || !(Number(order.qty) > 0) || !(Number(order.baseBatchQty) > 0)) return null
  return Number(order.qty) / Number(order.baseBatchQty)
}

/** 固定量、配比、按含量的参考量。未确认槽次数量时为空。化验公式不按批量缩放。 */
export function referenceQty(line, order) {
  if (!line || line.calcMode === 'assay') return null
  const scale = scaleOf(order)
  if (scale == null) return null
  return round3(Number(line.baseQty) * scale)
}

export function referenceText(line, order) {
  if (line.calcMode === 'assay') return '不按批量缩放'
  const qty = referenceQty(line, order)
  if (qty == null) return '待确认'
  return `${qty} ${line.unit || order.unit || ''}`
}

export function getStepQcRecords(order, stepNo) {
  const bucket = order?.stepQcMap?.[String(stepNo)] || order?.stepQcMap?.[stepNo]
  return Array.isArray(bucket?.records) ? bucket.records : []
}

export function ensureStepQcBucket(order, stepNo) {
  if (!order.stepQcMap || typeof order.stepQcMap !== 'object') order.stepQcMap = {}
  const key = String(stepNo)
  if (!order.stepQcMap[key] || typeof order.stepQcMap[key] !== 'object') {
    order.stepQcMap[key] = { records: [] }
  }
  if (!Array.isArray(order.stepQcMap[key].records)) order.stepQcMap[key].records = []
  return order.stepQcMap[key]
}

export function latestRecordForScheme(order, stepNo, schemeId) {
  const list = getStepQcRecords(order, stepNo).filter(
    (row) => String(row.schemeId || '') === String(schemeId || ''),
  )
  return list.length ? list[list.length - 1] : null
}

export function pendingRecordForScheme(order, stepNo, schemeId, itemId = '') {
  const want = String(itemId || '').trim()
  const list = getStepQcRecords(order, stepNo).filter((row) => {
    if (String(row.schemeId || '') !== String(schemeId || '')) return false
    if (row.qcStatus !== '待质检') return false
    if (!want) return true
    const task = row.taskId ? getQcById(row.taskId) : null
    const key = recordAssayItemKey(row, task)
    return !key || key === want
  })
  return list.length ? list[list.length - 1] : null
}

export function latestRecordForSchemeItem(order, stepNo, schemeId, itemId = '') {
  const want = String(itemId || '').trim()
  const list = getStepQcRecords(order, stepNo).filter((row) => {
    if (String(row.schemeId || '') !== String(schemeId || '')) return false
    if (!want) return true
    const task = row.taskId ? getQcById(row.taskId) : null
    const key = recordAssayItemKey(row, task)
    return !key || key === want
  })
  return list.length ? list[list.length - 1] : null
}

export function isAssayResultPass(result) {
  const value = String(result || '').trim()
  if (!value) return false
  if (value === '质检通过' || value === '合格' || value === '让步' || value === '让步合格' || value === '让步接收') {
    return true
  }
  if (value.includes('不通过') || value.includes('不合格')) return false
  return value.includes('通过') || value.includes('合格')
}

/** 用正式检单状态回写步骤关联记录（对齐 Web syncBatchStepQcFromTask） */
export function syncStepQcRecordFromTask(order, task) {
  if (!order || !task || task.sourceType !== 'batch_instruction') return false
  const stepNo = Number(task.processIndex)
  if (!(stepNo > 0)) return false
  const bucket = ensureStepQcBucket(order, stepNo)
  const idx = bucket.records.findIndex((row) => String(row.taskId || '') === String(task.id || ''))
  const patch = {
    taskId: task.id,
    qcNo: task.qcNo || '',
    qcStatus: task.qcStatus || '',
    qcResult: task.qcResult || '',
    inspector: task.inspector || '',
    inspectedAt: task.inspectedAt || '',
    sampleLocation: task.sampleLocation || '',
    schemeId: task.assaySchemeId || (idx >= 0 ? bucket.records[idx].schemeId : ''),
    schemeName: task.assaySchemeName || (idx >= 0 ? bucket.records[idx].schemeName : ''),
    assayType: task.assayType || (idx >= 0 ? bucket.records[idx].assayType : ''),
    hardGate:
      idx >= 0
        ? Boolean(bucket.records[idx].hardGate)
        : Boolean(task.hardGate),
    updatedAt: task.updatedAt || task.inspectedAt || '',
  }
  if (idx >= 0) bucket.records[idx] = { ...bucket.records[idx], ...patch }
  else bucket.records.push({ id: `link-${task.id}`, ...patch })
  return true
}

/** 展示/校验前，把步骤上挂的检单状态从质检任务拉齐 */
export function hydrateOrderStepQcFromTasks(order) {
  if (!order) return order
  Object.keys(order.stepQcMap || {}).forEach((key) => {
    const records = order.stepQcMap[key]?.records
    if (!Array.isArray(records)) return
    records.forEach((row) => {
      if (!row.taskId) return
      const task = getQcById(row.taskId)
      if (!task) return
      row.qcNo = task.qcNo || row.qcNo
      row.qcStatus = task.qcStatus || row.qcStatus
      row.qcResult = task.qcResult || row.qcResult || ''
      row.inspector = task.inspector || row.inspector || ''
      row.inspectedAt = task.inspectedAt || row.inspectedAt || ''
      row.sampleLocation = task.sampleLocation || row.sampleLocation || ''
    })
  })
  return order
}

/** 化验公式投料：取该检验项在本步最近一张已完成检单上的实测值 */
export function latestSample(order, stepNo, pointCode) {
  const records = getStepQcRecords(order, stepNo).filter((row) => row.qcStatus === '已完成')
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const item = (records[i].itemValues || []).find((row) => row.code === pointCode)
    if (item && item.value != null && item.value !== '') {
      return {
        value: item.value,
        result: isAssayResultPass(records[i].qcResult) ? '放行' : '不合格',
        over: Boolean(item.over),
        at: records[i].inspectedAt || records[i].createdAt || '',
      }
    }
  }
  const legacy = (order.samples || []).filter(
    (row) => row.stepNo === Number(stepNo) && row.pointCode === pointCode,
  )
  return legacy.length ? legacy[legacy.length - 1] : null
}

export function calculatedQty(line, order, batch, step) {
  if (!line) return null
  if (line.calcMode === 'qty' || line.calcMode === 'ratio') {
    const ref = referenceQty(line, order)
    if (ref == null) return null
    const fraction = contentFraction(batch?.content)
    if (fraction == null || !(fraction < 1)) return ref
    return round3(ref / fraction)
  }
  if (line.calcMode === 'content') {
    const ref = referenceQty(line, order)
    const fraction = contentFraction(batch?.content)
    if (ref == null || fraction == null) return null
    const assumed = contentFraction(line.assumedContent)
    return round3((ref * (assumed == null ? 1 : assumed)) / fraction)
  }
  if (line.calcMode === 'assay') {
    const sample = latestSample(order, line.stepNo, line.assayPointCode)
    if (!sample || !(Number(sample.value) > 0)) return null
    return round3(Number(line.assayCoefficient) * Number(sample.value))
  }
  return null
}

export function judgeAssayItem(item, raw) {
  const value = Number(raw)
  if (!Number.isFinite(value)) return { ok: false, message: `请填写${item.name}` }
  const tooLow = item.min != null && item.min !== '' && value < Number(item.min)
  const tooHigh = item.max != null && item.max !== '' && value > Number(item.max)
  return {
    ok: true,
    value,
    over: Boolean(tooLow || tooHigh),
    code: item.code,
    name: item.name,
    unit: item.unit || '',
    min: item.min ?? null,
    max: item.max ?? null,
  }
}

export function schemeStatusText(order, stepNo, scheme) {
  const pending = pendingRecordForScheme(order, stepNo, scheme.id)
  // 生产侧视角：待检表示等化验员在质检任务录入，不是本岗去录
  if (pending) return pending.qcStatus || '待质检'
  const last = latestRecordForScheme(order, stepNo, scheme.id)
  if (!last) return '未发起'
  if (last.qcStatus !== '已完成') return last.qcStatus || '进行中'
  return last.qcResult || '已完成'
}

function assertRunning(order) {
  if (order.status === 'pending_release') throw new Error('请先在 Web 下发后再执行')
  if (order.status === 'done') throw new Error('已完成的指令不能再执行')
  if (order.status !== 'running') throw new Error('只有执行中的指令可以操作')
}

/** 主令完成后锁定各槽；时序开启时上一段未确认则拦住本段。 */
function assertRouteWritable(state, order) {
  if (!order?.routeInstructionId || !state) return
  const main = (state.orders || []).find((row) => row.id === order.routeInstructionId)
  if (main?.status === 'done') throw new Error('主令已完成，不能再操作')
  const message = routeUpstreamError(state.orders, order, sequenceEnabled(state))
  if (message) throw new Error(message)
}

function sequenceEnabled(state) {
  return Boolean(state?.sequentialSteps)
}

/** 开启批次阶段时序时，前面阶段都确认过，本步才出现、才能做。 */
export function isStepSequenceOpen(order, step, sequential) {
  if (!sequential || !order || !step) return true
  const previous = (order.steps || []).filter((row) => Number(row.stepNo) < Number(step.stepNo))
  return previous.every((row) => isStepConfirmed(order, row.stepNo))
}

function assertStepSequence(state, order, step) {
  if (!sequenceEnabled(state)) return
  const previous = (order.steps || []).filter((row) => row.stepNo < step.stepNo)
  const blocked = previous.find((row) => !isStepConfirmed(order, row.stepNo))
  if (blocked) throw new Error(`请先确认「${blocked.name}」`)
}

function assertStepOpen(state, order, step) {
  if (isStepConfirmed(order, step.stepNo)) throw new Error('本步已确认')
  assertStepSequence(state, order, step)
}

export function chargeQtyCheck(order, rawQty) {
  const qty = round3(rawQty)
  if (!(qty > 0)) return { ok: false, message: '下达数量必须大于 0' }
  if (order.sizing !== 'charge') return { ok: false, message: '整批指令的数量在下发时已确定' }
  const tankUnit = order.tankUnit || ''
  const orderUnit = order.unit || ''
  const capUnit = tankUnit || orderUnit
  let compareQty = qty
  if (order.tankCapacity != null || (order.tankOperating != null && order.tankOperating !== '')) {
    if (tankUnit && orderUnit && tankUnit !== orderUnit) {
      const converted = qtyInUnit(qty, orderUnit, tankUnit)
      if (!converted.ok) {
        return {
          ok: true,
          qty,
          warning: `下达 ${qty} ${orderUnit} 与罐容单位「${tankUnit}」无法换算，不按数量拦截`,
        }
      }
      compareQty = converted.qty
    }
  }
  if (order.tankCapacity != null && compareQty > Number(order.tankCapacity)) {
    return {
      ok: false,
      message: `不能超过罐容 ${order.tankCapacity} ${capUnit}`,
    }
  }
  const operating = Number(order.tankOperating)
  const warning =
    order.tankOperating != null && order.tankOperating !== '' && compareQty > operating
      ? `超过运行上限 ${order.tankOperating} ${capUnit}，仍允许确认`
      : ''
  return { ok: true, qty, warning }
}

export function applyConfirmChargeQty(state, { orderId, qty, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  if (order.sizing !== 'charge') throw new Error('整批指令的数量在下发时已确定')
  if (order.qtyConfirmed) throw new Error('下达数量已确认')
  const checked = chargeQtyCheck(order, qty)
  if (!checked.ok) throw new Error(checked.message)
  order.qty = checked.qty
  order.qtyConfirmed = true
  order.qtyConfirmedBy = operator || ''
  order.qtyConfirmedAt = at
  return { order, warning: checked.warning }
}

export function applySaveParams(state, { orderId, stepNo, values, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  assertRouteWritable(state, order)
  const step = findStep(order, stepNo)
  assertStepOpen(state, order, step)
  const targets = step.targets || []
  if (!targets.length) return order
  const round =
    (order.paramActuals || []).filter((row) => row.stepNo === step.stepNo).reduce((max, row) => {
      return Math.max(max, Number(row.round) || 0)
    }, 0) + 1
  targets.forEach((target) => {
    const raw = values?.[target.key]
    if (raw === '' || raw == null) throw new Error(`请填写${target.name}`)
    const value = Number(raw)
    if (!Number.isFinite(value)) throw new Error(`${target.name}须为数字`)
    const over =
      (target.min != null && target.min !== '' && value < Number(target.min)) ||
      (target.max != null && target.max !== '' && value > Number(target.max))
    order.paramActuals.push({
      stepNo: step.stepNo,
      key: target.key,
      name: target.name,
      unit: target.unit || '',
      value,
      min: target.min ?? null,
      max: target.max ?? null,
      over,
      round,
      operator: operator || '',
      at,
    })
  })
  return order
}

/** 按方案发起过程化验：匹配模板建正式检单，再挂到步骤（对齐 Web） */
export function applyInitiateAssay(state, { orderId, stepNo, schemeId, sampleLocation, operator, at, itemId, sameLaunch = false }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  // 确认本步后、指令完成前仍可发起化验，与 Web 一致。
  assertStepSequence(state, order, step)
  const schemes = ensureStepAssaySchemes(step)
  const scheme = schemes.find((row) => row.id === schemeId)
  if (!scheme) throw new Error('化验方案不存在')

  const candidates = assayItemCandidatesForStep(step, order, scheme)
  let selectedItemId = String(itemId || '').trim()
  if (!selectedItemId && candidates.length === 1) selectedItemId = candidates[0].itemId
  if (!selectedItemId) {
    throw new Error('请选择化验物料')
  }
  const selected =
    candidates.find((row) => row.itemId === selectedItemId) || resolveAssayCatalogItem(selectedItemId)
  if (!selected) {
    throw new Error('化验物料不存在')
  }

  const pending = pendingRecordForScheme(order, step.stepNo, scheme.id, selectedItemId)
  if (pending?.taskId) {
    const task = getQcById(pending.taskId)
    if (task && task.qcStatus !== '已完成' && task.qcStatus !== '已终止') {
      syncStepQcRecordFromTask(order, task)
      return { order, record: pending, task, reused: true }
    }
  }

  if (scheme.hardGate && !sameLaunch) {
    const launched = getStepQcRecords(order, step.stepNo).some(
      (row) => String(row.schemeId || '') === String(scheme.id || '') && row.taskId,
    )
    if (launched) throw new Error('硬门禁仅可发起一次')
  }

  const created = createProcessAssayTask({
    orderId: order.id,
    batchNo: order.batchNo,
    stepNo: step.stepNo,
    stepName: step.name,
    processCode: step.processCode || '',
    itemId: selectedItemId,
    itemCode: selected?.itemCode || order.productCode || selectedItemId,
    itemName: selected?.itemName || order.productName || '',
    unit: selected?.unit || order.unit || '',
    qty: order.qty,
    scheme,
    sampleLocation,
    operator,
  })
  if (!created.ok) throw new Error(created.message || '发起化验失败')

  const task = created.task
  const bucket = ensureStepQcBucket(order, step.stepNo)
  let record = bucket.records.find((row) => String(row.taskId || '') === String(task.id || ''))
  if (!record) {
    record = {
      id: `link-${task.id}`,
      schemeId: scheme.id,
      schemeName: scheme.name,
      assayType: scheme.assayType || task.assayType || '',
      hardGate: Boolean(scheme.hardGate),
      taskId: task.id,
      qcNo: task.qcNo || '',
      qcStatus: task.qcStatus || '待质检',
      qcResult: task.qcResult || '',
      sampleLocation: task.sampleLocation || String(sampleLocation || '').trim(),
      itemId: task.itemId || selectedItemId,
      itemCode: task.itemCode || selected?.itemCode || '',
      itemName: task.itemName || selected?.itemName || '',
      operator: operator || '',
      createdAt: task.createdAt || at,
      inspectedAt: '',
    }
    bucket.records.push(record)
  } else {
    syncStepQcRecordFromTask(order, task)
  }
  return { order, record, task, reused: !created.created }
}

/** 录入过程化验检单实测并出结论 */
export function applyCompleteAssay(
  state,
  { orderId, stepNo, recordId, values, sampleLocation, operator, at },
) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  assertStepSequence(state, order, step)
  const bucket = ensureStepQcBucket(order, step.stepNo)
  const record = bucket.records.find((row) => row.id === recordId)
  if (!record) throw new Error('化验单不存在')
  if (record.qcStatus === '已完成') throw new Error('该化验单已完成')
  const scheme = ensureStepAssaySchemes(step).find((row) => row.id === record.schemeId)
  if (!scheme) throw new Error('化验方案不存在')

  const itemValues = []
  let anyOver = false
  ;(scheme.items || []).forEach((item) => {
    const judged = judgeAssayItem(item, values?.[item.code])
    if (!judged.ok) throw new Error(judged.message)
    if (judged.over) anyOver = true
    itemValues.push(judged)
  })

  record.itemValues = itemValues
  record.sampleLocation = String(sampleLocation ?? record.sampleLocation ?? '').trim()
  record.qcStatus = '已完成'
  record.qcResult = anyOver ? '不合格' : '合格'
  record.operator = operator || record.operator || ''
  record.inspectedAt = at
  return { order, record }
}

function nextFeedRound(order, stepNo, line, unplanned) {
  return (
    (order.feeds || [])
      .filter((feed) => feed.stepNo === stepNo && (line ? feed.lineId === line.id : feed.unplanned))
      .reduce((max, feed) => Math.max(max, Number(feed.round) || 0), 0) + 1
  )
}

function resolveFeedLine(order, step, input, batch) {
  const line = input.lineId
    ? (order.feedLines || []).find((row) => row.id === input.lineId) || null
    : null
  if (!line && !input.unplanned) throw new Error('该物料不在本步投料行')
  if (line && line.stepNo !== step.stepNo) throw new Error('该投料行不属于本步')
  const itemId = line ? line.itemId : batch?.itemId
  return { line, itemId }
}

function assertLineCalculable(line, order, batch, step, { allowEmptyContent = false } = {}) {
  let reference = null
  let calculated = null
  if (!line || line.unplanned) return { reference, calculated }
  reference = referenceQty(line, order)
  calculated = calculatedQty(line, order, batch, step)
  if (line.calcMode !== 'assay' && reference == null) {
    throw new Error('指令缺少下达数量，请在 Web 指定下发时填写')
  }
  if (line.calcMode === 'content' && calculated == null && !allowEmptyContent) {
    throw new Error(`${batch.itemName || '该原料'}没有实测含量，不能过账`)
  }
  if (line.calcMode === 'assay' && calculated == null) {
    const hardScheme = stepAssaySchemes(step).some((row) => row.hardGate)
    if (hardScheme || step.releaseMode === 'hard') {
      throw new Error('请先完成相关过程化验并录入实测，才能过账化验公式投料')
    }
  }
  return { reference, calculated }
}

/** 本步追加计划外投料行（只挂料，不过账） */
export function applyAddUnplannedFeedLine(state, { orderId, stepNo, itemId, itemName, unit, extraKind }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  const id = String(itemId || '').trim()
  if (!id) throw new Error('请选择物料')
  const exists = (order.feedLines || []).some(
    (line) => Number(line.stepNo) === Number(step.stepNo) && line.itemId === id,
  )
  if (exists) throw new Error('本步已有该物料，请直接投料')
  const name =
    itemName ||
    (state.batches || []).find((batch) => batch.itemId === id)?.itemName ||
    id
  const lineUnit =
    unit || (state.batches || []).find((batch) => batch.itemId === id)?.unit || order.unit || ''
  if (!Array.isArray(order.feedLines)) order.feedLines = []
  const line = {
    id: `line-extra-${order.id}-${step.stepNo}-${id}-${Date.now()}`,
    stepNo: step.stepNo,
    itemId: id,
    itemName: name,
    unit: lineUnit,
    calcMode: 'qty',
    baseQty: null,
    unplanned: true,
    extraKind: extraKind === 'other_step' ? 'other_step' : 'master',
  }
  order.feedLines.push(line)
  return { order, line }
}

/** 删除本步计划外投料行。已过账的数量退回原批次。 */
export function applyRemoveUnplannedFeedLine(state, { orderId, stepNo, lineId }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  const line = (order.feedLines || []).find((row) => row.id === lineId) || null
  if (!line || Number(line.stepNo) !== Number(step.stepNo)) throw new Error('投料行不存在')
  if (!line.unplanned) throw new Error('配方投料行不能删除')
  const posted = (order.feeds || []).filter(
    (feed) => feed.lineId === line.id && Number(feed.stepNo) === Number(step.stepNo),
  )
  posted.forEach((feed) => {
    const batch = (state.batches || []).find((row) => row.id === feed.materialBatchId)
    if (!batch) throw new Error(`${feed.batchNo || '原批次'}已不在库存，不能退回`)
    batch.qty = round3(Number(batch.qty) + Number(feed.actualQty || 0))
  })
  if (posted.length) {
    const postedIds = new Set(posted.map((feed) => feed.id))
    order.feeds = (order.feeds || []).filter((feed) => !postedIds.has(feed.id))
  }
  order.feedLines = (order.feedLines || []).filter((row) => row.id !== line.id)
  return order
}

function assertLightRunning(order) {
  if (order?.instructionMode !== 'light') throw new Error('不是轻量指令')
  if (order.status !== 'running') throw new Error('执行中的指令才能操作')
}

function isCustomerSupplyBatch(batch) {
  return Boolean(batch?.customerSupply) || batch?.supplyForm === '客供'
}

/** 轻量指令投料：不看配方行、不看工艺阶段。 */
export function applyPostLightFeed(state, input, today) {
  const order = findOrder(state, input.orderId)
  assertLightRunning(order)
  const take = round3(input.actualQty)
  if (!(take > 0)) throw new Error('实投量须大于 0')
  const batch = (state.batches || []).find((row) => row.id === input.batchId)
  const reason = feedBlockReason(batch, '', today)
  if (reason) throw new Error(reason)
  const customerSupply = isCustomerSupplyBatch(batch)
  if (order.lightType === 'self' && customerSupply) throw new Error('自制指令不能投客供批次')
  if (order.lightType !== 'self' && !customerSupply && !input.allowPlantAux) {
    throw new Error('代工请选择客供批次；本厂辅料需单独选择')
  }
  if (order.lightType !== 'self' && customerSupply) {
    const batchCustomer = String(batch.customerName || '').trim()
    const orderCustomer = String(order.customerName || '').trim()
    if (batchCustomer && orderCustomer && batchCustomer !== orderCustomer) {
      throw new Error('该客供批次不属于本单客户')
    }
  }
  if (take > Number(batch.qty) + 1e-9) throw new Error('超过批次可用量')
  batch.qty = round3(Number(batch.qty) - take)
  if (!Array.isArray(order.feeds)) order.feeds = []
  order.feeds.push({
    id: `feed-light-${Date.now()}`,
    stepNo: 0,
    itemId: batch.itemId,
    itemName: batch.itemName,
    unit: batch.unit || order.unit,
    materialBatchId: batch.id,
    batchNo: batch.batchNo,
    actualQty: take,
    qty: take,
    contentUsed: batch.content ?? null,
    locationId: batch.locationId || '',
    locationName: batch.locationName || '',
    operator: input.operator || '',
    at: input.at,
  })
  return order
}

/** 轻量指令只登记表头成品，不生成化验，不计算得率。 */
export function applyPostLightOutput(state, input) {
  const order = findOrder(state, input.orderId)
  assertLightRunning(order)
  const take = round3(input.qty)
  if (!(take > 0)) throw new Error('实产须大于 0')
  const locationId = String(input.locationId || '').trim()
  const location = (state.locations || []).find((row) => row.id === locationId)
  if (!location || location.kind === 'tank') throw new Error('请选择仓库或料仓')
  const seq = (order.outputsPosted || []).length + 1
  const batchNo = `${order.batchNo}-FG${seq > 1 ? `-${seq}` : ''}`
  const batch = {
    id: `mb-light-${Date.now()}`,
    batchNo,
    itemId: order.itemId || '',
    itemName: order.productName,
    unit: order.unit,
    status: 'await_inbound',
    qty: take,
    locationId,
    locationName: location.name,
    salesOrderId: order.salesOrderId || '',
    salesOrderNo: order.salesOrderNo || '',
    customerName: order.customerName || '',
    sourceType: 'output',
    sourceId: order.id,
  }
  state.batches.push(batch)
  if (!Array.isArray(order.outputsPosted)) order.outputsPosted = []
  order.outputsPosted.push({
    id: `out-light-${Date.now()}`,
    role: 'main',
    itemName: order.productName,
    unit: order.unit,
    qty: take,
    batchNo,
    batchId: batch.id,
    locationId,
    locationName: location.name,
    disposition: 'warehouse',
    salesOrderNo: order.salesOrderNo || '',
    operator: input.operator || '',
    at: input.at,
  })
  return order
}

export function applyPostFeed(state, input, today) {
  const order = findOrder(state, input.orderId)
  assertRunning(order)
  assertRouteWritable(state, order)
  const step = findStep(order, input.stepNo)
  const take = round3(input.actualQty)
  if (!(take > 0)) throw new Error('实加量须大于 0')
  const batch = (state.batches || []).find((row) => row.id === input.batchId)
  const { line, itemId } = resolveFeedLine(order, step, input, batch)
  const feedSource = normalizeFeedSource(
    input.feedSource ||
      (batch?.status === 'await_reuse'
        ? FEED_SOURCES.RECYCLE
        : batch?.status === 'await_hold_feed'
          ? FEED_SOURCES.HOLD
          : FEED_SOURCES.FRESH),
  )
  const reason = feedBlockReason(batch, itemId, today, {
    source: feedSource,
    productionRouteId: order.productionRouteId,
    order,
    stepNo: step.stepNo,
  })
  if (reason) throw new Error(reason)
  if (feedSource === FEED_SOURCES.FRESH && !isFreshFeedBatchAllowed(batch, state.locations, order)) {
    throw new Error('未开启仓库直扣时，线边新料只能从本工作中心绑定的线边仓或储罐扣减')
  }
  if (feedSource === FEED_SOURCES.HOLD || batch?.status === 'await_hold_feed') {
    const donor = findOrder(state, batch.sourceId) || order
    const posted = (donor.outputsPosted || []).find((row) => row.batchId === batch.id)
    if (posted) {
      const block = outputAssaySpawnBlock(donor, posted, getQcById)
      if (block) throw new Error(block.replace('开下游', '投料'))
    }
  }
  if (take > Number(batch.qty) + 1e-9) throw new Error('超过批次可用量')

  const allowEmptyContent = Boolean(input.allowEmptyContent)
  const { reference, calculated } = assertLineCalculable(line, order, batch, step, {
    allowEmptyContent,
  })

  batch.qty = round3(Number(batch.qty) - take)
  const round =
    input.round != null ? Number(input.round) : nextFeedRound(order, step.stepNo, line, input.unplanned)
  const deductMode =
    input.deductMode === FEED_DEDUCT_MODES.LOCATION_FIFO
      ? FEED_DEDUCT_MODES.LOCATION_FIFO
      : FEED_DEDUCT_MODES.BATCH_PICK
  const locationId = String(input.locationId || batch.locationId || '').trim()
  const contentPending = allowEmptyContent && !(Number(batch.content) > 0)
  const isRecycle = feedSource === FEED_SOURCES.RECYCLE || batch.status === 'await_reuse'
  order.feeds.push({
    id: `feed-${order.id}-${step.stepNo}-${Date.now()}-${round}-${batch.id}`,
    stepNo: step.stepNo,
    lineId: line?.id || '',
    itemId: batch.itemId,
    itemName: batch.itemName,
    unit: line?.unit || batch.unit,
    materialBatchId: batch.id,
    batchNo: batch.batchNo,
    referenceQty: reference,
    calculatedQty: calculated,
    actualQty: take,
    contentUsed: batch.content ?? null,
    contentPending,
    locationId,
    locationName: batch.locationName || input.locationName || '',
    deductMode,
    feedSource,
    isRecycle,
    unplanned: Boolean(input.unplanned || line?.unplanned),
    round,
    operator: input.operator || '',
    at: input.at,
  })
  return order
}

/** 按库位 FEFO 拆批过账：一次实加量可拆多批，同轮次记一笔投料动作 */
export function applyPostFeedByLocation(state, input, today) {
  const order = findOrder(state, input.orderId)
  assertRunning(order)
  assertRouteWritable(state, order)
  if (normalizeFeedSource(input.feedSource) === FEED_SOURCES.HOLD) {
    throw new Error('上游产出请选批次，不能按库位扣减')
  }
  const step = findStep(order, input.stepNo)
  const take = round3(input.actualQty)
  if (!(take > 0)) throw new Error('实加量须大于 0')
  const locationId = String(input.locationId || '').trim()
  if (!locationId) throw new Error('请选择来源库位（储罐/仓库）')

  const draftLine = input.lineId
    ? (order.feedLines || []).find((row) => row.id === input.lineId) || null
    : null
  if (!draftLine && !input.unplanned) throw new Error('该物料不在本步投料行')
  if (draftLine && draftLine.stepNo !== step.stepNo) throw new Error('该投料行不属于本步')

  const itemId = draftLine
    ? draftLine.itemId
    : String(input.itemId || '').trim()
  if (!itemId) throw new Error('请指定投料物料')
  input = { ...input, unplanned: Boolean(input.unplanned || draftLine?.unplanned) }

  const feedSource = normalizeFeedSource(input.feedSource)
  const locMeta = (state.locations || []).find((row) => row.id === locationId)
  const allocs = planFeedFifoAllocations(state.batches, itemId, take, today, {
    locationId,
    locationName: locMeta?.name || '',
    source: feedSource,
    order,
    locations: state.locations || [],
  })
  const round = nextFeedRound(order, step.stepNo, draftLine, input.unplanned)
  // FEFO 盲投：允许含量后补，不因批次缺含量卡住
  const allowEmptyContent = true
  allocs.forEach((alloc) => {
    applyPostFeed(
      state,
      {
        ...input,
        batchId: alloc.batchId,
        actualQty: alloc.qty,
        deductMode: FEED_DEDUCT_MODES.LOCATION_FIFO,
        feedSource,
        locationId,
        locationName: alloc.locationName || locMeta?.name || '',
        allowEmptyContent,
        round,
      },
      today,
    )
  })
  return order
}

export function stepConfirmErrors(order, step, options = {}) {
  const errors = []
  if (order.status !== 'running') errors.push('请先在 Web 下发后再执行')
  if (isStepConfirmed(order, step.stepNo)) errors.push('本步已确认')
  if (options.sequential && !isStepSequenceOpen(order, step, true)) {
    const previous = (order.steps || []).filter((row) => Number(row.stepNo) < Number(step.stepNo))
    previous.forEach((row) => {
      if (!isStepConfirmed(order, row.stepNo)) errors.push(`请先确认「${row.name}」`)
    })
  }

  ;(step.targets || []).forEach((target) => {
    const rounds = (order.paramActuals || []).filter(
      (row) => row.stepNo === step.stepNo && row.key === target.key,
    )
    if (!rounds.length) {
      errors.push(`请记录${target.name}`)
      return
    }
    const last = rounds[rounds.length - 1]
    if (last.over) {
      if (last.min != null && last.min !== '' && Number(last.value) < Number(last.min)) {
        errors.push(`${target.name}低于下限 ${last.min}`)
      } else if (last.max != null && last.max !== '' && Number(last.value) > Number(last.max)) {
        errors.push(`${target.name}高于上限 ${last.max}`)
      } else {
        errors.push(`${target.name}超限，本步不能确认`)
      }
    }
  })

  stepAssaySchemes(step)
    .filter((scheme) => scheme.hardGate)
    .forEach((scheme) => {
      const launched = getStepQcRecords(order, step.stepNo).filter(
        (row) => String(row.schemeId || '') === String(scheme.id || ''),
      )
      if (!launched.length) {
        errors.push(`请先完成过程化验「${scheme.name}」`)
        return
      }
      const latestByItem = new Map()
      launched.forEach((row) => {
        const task = row.taskId ? getQcById(row.taskId) : null
        const key = recordAssayItemKey(row, task) || '_'
        latestByItem.set(key, { row, task })
      })
      latestByItem.forEach(({ row, task }, key) => {
        const status = task?.qcStatus || row.qcStatus
        const result = task?.qcResult || row.qcResult
        const itemText = row.itemName || task?.itemName || (key !== '_' ? key : '')
        if (status !== '已完成') {
          errors.push(`请先完成过程化验「${scheme.name}」${itemText ? `（${itemText}）` : ''}`)
          return
        }
        if (!isAssayResultPass(result)) {
          errors.push(
            `过程化验「${scheme.name}」${itemText ? `（${itemText}）` : ''}未合格，不能确认本步`,
          )
        }
      })
    })

  if (batchStepConfirmRequiresFeed()) {
    ;(order.feedLines || [])
      .filter((line) => Number(line.stepNo) === Number(step.stepNo) && !line.unplanned)
      .forEach((line) => {
        const posted = (order.feeds || []).some((feed) => {
          const sameLine = feed.lineId ? feed.lineId === line.id : feed.itemId === line.itemId
          const qty = Number(feed.actualQty ?? feed.qty)
          return sameLine && Number(feed.stepNo) === Number(step.stepNo) && qty > 0
        })
        if (!posted) {
          errors.push(`${line.itemName || '原料'}尚未投料，请先投料再确认`)
        }
      })
  }

  if (batchStepConfirmRequiresOutput()) {
    ;(step.outputs || []).forEach((output) => {
      const expected = outputExpectedQty(output, order)
      if (!(expected > 0)) return
      const posted = (order.outputsPosted || []).some(
        (row) =>
          row.outputId === output.id &&
          Number(row.stepNo) === Number(step.stepNo) &&
          Number(row.qty) > 0,
      )
      if (!posted) {
        errors.push(`${output.itemName || '产出'}尚未过账，请先产出再确认`)
      }
    })
  }

  return errors
}

/** 列表/执行用：不含「确认页才录的过程参数」 */
export function stepWorkBlockers(order, step) {
  return stepConfirmErrors(order, step).filter((msg) => !String(msg).startsWith('请记录'))
}

/**
 * 列表弱提示：只读上一阶段是否已确认（不展示本步卡点）。
 */
/**
 * 列表弱提示。首道无上一阶段时返回空（不展示）。
 * @returns {{ text: string, kind: 'ok'|'wait'|'' }}
 */
export function prevStepWeakHint(order, step) {
  if (!order || !step) return { text: '', kind: '' }
  if (order.status === 'pending_release') return { text: '', kind: '' }
  if (order.status === 'done') return { text: '', kind: '' }
  const prev = (order.steps || []).find((row) => row.stepNo === Number(step.stepNo) - 1)
  if (!prev) return { text: '', kind: '' }
  if (isStepConfirmed(order, prev.stepNo)) {
    const conf = (order.confirmedSteps || []).find((row) => row.stepNo === prev.stepNo)
    const text = conf?.at
      ? `上一阶段「${prev.name}」已确认 · ${String(conf.at).slice(0, 16)}`
      : `上一阶段「${prev.name}」已确认`
    return { text, kind: 'ok' }
  }
  return { text: `上一阶段「${prev.name}」未确认`, kind: 'wait' }
}

/** @deprecated 列表改用 prevStepWeakHint；保留供详情卡点排序兼容 */
export function listCardHint(order, step, { canOperate = true } = {}) {
  if (!order) return { kind: 'idle', text: '—' }
  if (order.status === 'pending_release') return { kind: 'pending', text: '待 Web 下发' }
  if (order.status === 'done') return { kind: 'done', text: '已完成' }
  if (!step) return { kind: 'idle', text: '—' }
  if (!canOperate) return { kind: 'wait', text: '非本岗阶段，等待对应岗位' }
  const blockers = stepWorkBlockers(order, step)
  if (blockers.length) return { kind: 'blocked', text: blockers[0] }
  if ((step.targets || []).length) return { kind: 'ready', text: '本岗可执行 · 可去确认本步' }
  return { kind: 'ready', text: '本岗可执行' }
}

export function applyConfirmStep(state, { orderId, stepNo, operator, at, equipmentId, outputQty, remark }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  assertRouteWritable(state, order)
  const step = findStep(order, stepNo)
  const errors = stepConfirmErrors(order, step, { sequential: sequenceEnabled(state) })
  if (errors.length) throw new Error(errors[0])
  const operatorName = String(operator || '').trim()
  const operatedAt = String(at || '').trim()
  if (!operatorName) throw new Error('请填写操作人')
  if (!operatedAt) throw new Error('请填写操作时间')
  const device = assertExecutionEquipment(step, equipmentId)
  let postedOutput = null
  if (outputQty !== '' && outputQty != null) {
    const qty = Number(outputQty)
    if (!Number.isFinite(qty) || qty < 0) throw new Error('出料量须为不小于 0 的数字')
    postedOutput = round3(qty)
  }
  step.equipmentId = device.id
  step.equipmentName = device.name
  if (!Array.isArray(step.equipmentIds) || !step.equipmentIds.length) {
    step.equipmentIds = [device.id]
  }
  order.confirmedSteps.push({
    stepNo: step.stepNo,
    name: step.name,
    operator: operatorName,
    at: operatedAt,
    equipmentId: device.id,
    equipmentName: device.name,
    outputQty: postedOutput,
    outputUnit: order.unit || '',
    remark: String(remark || '').trim(),
  })
  return order
}

export function outputExpectedQty(row, order) {
  if (row.calcMode === 'fixed') return round3(row.baseQty)
  const scale = scaleOf(order)
  if (scale == null) return null
  return round3(Number(row.baseQty) * scale)
}

/** 与 Web 产出登记去向一致（硬门禁卡使用不卡登记选型） */
export const OUTPUT_DISPOSITION_OPTIONS = [
  { value: 'reuse', label: '回用' },
  { value: 'hold_feed', label: '下游待投' },
  { value: 'hold_decide', label: '留位待判' },
  { value: 'staging', label: '待合并入库' },
  { value: 'warehouse', label: '入库--仓库' },
  { value: 'tank', label: '入库--储罐' },
  { value: 'reextract', label: '再提' },
  { value: 'scrap', label: '废弃' },
]

const OUTPUT_DISPOSITION_LEGACY_LABEL = {
  pending_decide: '留位待判',
}

export const OUTPUT_DISPOSITION_LABEL = {
  ...OUTPUT_DISPOSITION_LEGACY_LABEL,
  ...Object.fromEntries(OUTPUT_DISPOSITION_OPTIONS.map((item) => [item.value, item.label])),
}

export function isStockOutputDisposition(value) {
  const text = String(value || '').trim()
  return text === 'warehouse' || text === 'tank' || text === 'inbound'
}

/** 登记产出时：仅入库类（仓库/储罐）必须库位；下游待投等可选。对齐 Web outputDestinationRequiresLocation */
export function outputDestinationRequiresLocation(disposition) {
  return isStockOutputDisposition(String(disposition || '').trim())
}

export function isPendingDecideDisposition(value) {
  const text = normalizeOutputDisposition(value)
  return text === 'hold_decide' || text === 'pending_decide'
}

export function createsOutputBatchDisposition(value) {
  const text = String(value || '').trim()
  return (
    isStockOutputDisposition(text) ||
    text === 'staging' ||
    text === 'hold_feed' ||
    text === 'hold_decide' ||
    text === 'reuse' ||
    text === 'reextract' ||
    text === 'pending_decide' ||
    text === 'scrap'
  )
}

/** warehouse → silo，tank → tank；其余去向不限仓/罐 */
export function locationKindForDisposition(value) {
  const text = String(value || '').trim()
  if (text === 'tank') return 'tank'
  if (text === 'warehouse' || text === 'inbound') return 'silo'
  return ''
}

export function batchStatusForDisposition(value) {
  const text = String(value || '').trim()
  if (text === 'hold_feed') return 'await_hold_feed'
  if (text === 'reuse') return 'await_reuse'
  if (text === 'reextract') return 'await_reextract'
  if (text === 'hold_decide' || text === 'pending_decide') return 'await_decide'
  if (text === 'staging') return 'await_staging'
  if (text === 'scrap') return 'rejected'
  if (text === 'warehouse' || text === 'tank' || text === 'inbound') return 'await_inbound'
  return 'pending'
}

export function normalizeOutputDisposition(value) {
  const text = String(value || '').trim()
  if (text === 'inbound') return 'warehouse'
  if (OUTPUT_DISPOSITION_LABEL[text]) return text
  return ''
}

export function dispositionRequiresOutputAssayPass(value) {
  const text = normalizeOutputDisposition(value)
  if (!text || text === 'scrap' || isPendingDecideDisposition(text)) return false
  return (
    text === 'hold_feed' ||
    text === 'reuse' ||
    text === 'reextract' ||
    text === 'staging' ||
    isStockOutputDisposition(text)
  )
}

/**
 * 产出处理方式选项：各角色（含主产品）开放全集，含回用/再提/待合并入库。
 * 对齐 Web：不再按角色或物料开关收窄「能否选」；差异只在默认值。
 */
export function outputDispositionOptions() {
  return OUTPUT_DISPOSITION_OPTIONS.slice()
}

/**
 * 草稿默认处理方式（单配方口径）。
 * 多配方另见 resolveOutputDispositionDefault（有后段等料时默认下游待投）。
 */
export function defaultOutputDisposition(role, itemName, output) {
  if (role === 'recycle') return 'reuse'
  if (role === 'waste') return 'scrap'
  // 单配方：产出行配置了开下游 → 默认下游待投（功能关闭时不走这条）
  if (hasDownstreamSpawnConfig(output)) {
    return 'hold_feed'
  }
  if (role === 'co' || role === 'by') return 'reuse'
  const name = String(itemName || '')
  if (role === 'main') {
    if (name.includes('卤') || name.includes('液') || name.includes('水') || name.includes('漆')) {
      return 'tank'
    }
    return 'warehouse'
  }
  return 'reuse'
}

/**
 * 登记草稿默认处理方式（对齐 Web）。
 * 多配方：本主令后段已有等该物料的子令 → 默认下游待投；否则同单配方默认。
 */
export function resolveOutputDispositionDefault({ role, itemName, output, order, orders }) {
  let disposition = defaultOutputDisposition(role, itemName, output)
  if (order?.productionRouteId) {
    const children = listRouteHoldChildren({ orders: orders || [] }, order, output?.itemId)
    if (children.length) disposition = 'hold_feed'
  }
  return disposition
}

export function defaultOutputLocation(places, { disposition, role, itemName } = {}) {
  const tanks = places || []
  const name = String(itemName || '')
  const byName = (keyword) => tanks.find((tank) => String(tank.name || '').includes(keyword))?.id || ''
  // 非入库类位置选填：不预填，避免误写成必选
  if (!outputDestinationRequiresLocation(disposition)) return ''
  if (disposition === 'tank') {
    if (name.includes('卤')) return byName('卤')
    if (name.includes('液') || name.includes('水')) return byName('中转') || tanks[0]?.id || ''
    return tanks[0]?.id || ''
  }
  if (disposition === 'warehouse' || disposition === 'inbound') {
    if (role === 'main') return byName('成品') || tanks[0]?.id || ''
    return tanks[0]?.id || ''
  }
  return tanks[0]?.id || ''
}

export function outputLocationFieldLabel() {
  return '位置'
}

/** 多配方：本令产出物料的后段交接子令（对齐 Web listRouteHoldChildren） */
export function listRouteHoldChildren(state, order, itemId) {
  if (!order?.id || !order.productionRouteId || !itemId) return []
  return (state.orders || [])
    .filter((row) => {
      if (row.parentOrderId !== order.id) return false
      if (row.status === 'cancelled') return false
      if (row.instructionRole === 'route' || row.instructionRole === 'formula') return false
      if (String(row.holdItemId || '') === String(itemId)) return true
      // 小程序种子未必带 holdItemId：后段投料行含该物料也算交接子令
      return (row.feedLines || []).some((line) => line.itemId === itemId)
    })
    .sort((a, b) => (Number(a.campaignSeq) || 0) - (Number(b.campaignSeq) || 0))
}

function listRouteHoldConsumers(state, order, itemId) {
  const children = listRouteHoldChildren(state, order, itemId)
  const stageIds = new Set(children.map((row) => row.stageId).filter(Boolean))
  const rows = (state.orders || []).filter((row) => {
    if (row.status === 'cancelled') return false
    if (row.instructionRole === 'route' || row.instructionRole === 'formula') return false
    if (row.productionRouteId !== order.productionRouteId) return false
    if (String(row.holdItemId || '') === String(itemId)) return true
    if (stageIds.has(row.stageId)) return true
    return false
  })
  return rows.sort((a, b) => {
    const aSamePlan = a.feedPlanId && a.feedPlanId === order.feedPlanId ? 0 : 1
    const bSamePlan = b.feedPlanId && b.feedPlanId === order.feedPlanId ? 0 : 1
    if (aSamePlan !== bSamePlan) return aSamePlan - bSamePlan
    const aDirect = a.parentOrderId === order.id ? 0 : 1
    const bDirect = b.parentOrderId === order.id ? 0 : 1
    if (aDirect !== bDirect) return aDirect - bDirect
    return (Number(a.campaignSeq) || 0) - (Number(b.campaignSeq) || 0)
  })
}

/** 把上游 hold_feed 源批记到后段投料行 preferredBatches（对齐 Web rememberPreferredBatch） */
function rememberPreferredBatch(child, { batchId, batchNo, itemId, qty }) {
  if (!child || !batchId || !itemId) return
  if (!Array.isArray(child.branchSourceBatchIds)) child.branchSourceBatchIds = []
  if (!child.branchSourceBatchIds.includes(batchId)) child.branchSourceBatchIds.push(batchId)
  if (!child.branchSourceBatchId) child.branchSourceBatchId = batchId
  if (!Array.isArray(child.feedLines)) child.feedLines = []
  const line = child.feedLines.find((row) => row.itemId === itemId)
  if (!line) return
  if (!Array.isArray(line.preferredBatches)) line.preferredBatches = []
  const prev = line.preferredBatches.find((row) => row.batchId === batchId)
  if (prev) prev.qty = round3(Number(prev.qty) + Number(qty))
  else line.preferredBatches.push({ batchId, batchNo: batchNo || '', qty: round3(qty) })
  const first = line.preferredBatches[0] || {}
  line.preferredBatchId = first.batchId || ''
  line.preferredBatchNo = first.batchNo || ''
}

/** 多配方下游待投：不新开指令，源批交给后段可扣 */
function attachRouteHoldFeed(state, order, output) {
  if (!order?.productionRouteId) return null
  if (normalizeOutputDisposition(output?.disposition) !== 'hold_feed') return null
  const consumers = listRouteHoldConsumers(state, order, output.itemId)
  if (!consumers.length) return null
  if (!Array.isArray(output.downstreamAllocations)) output.downstreamAllocations = []
  consumers.forEach((child) => {
    if (output.downstreamAllocations.some((row) => row.orderId === child.id)) return
    rememberPreferredBatch(child, {
      batchId: output.batchId,
      batchNo: output.batchNo,
      itemId: output.itemId,
      qty: output.qty,
    })
    if (!output.downstreamAllocations.some((row) => row.orderId === child.id)) {
      output.downstreamAllocations.push({
        orderId: child.id,
        batchNo: child.batchNo,
        qty: 0,
      })
    }
  })
  const first = consumers[0]
  output.branchOrderId = first.id
  output.branchBatchNo = first.batchNo
  return consumers
}

export function applyPostOutput(state, { orderId, stepNo, rows, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  assertRouteWritable(state, order)
  const step = findStep(order, stepNo)
  const outputs = step.outputs || []
  if (!outputs.length) throw new Error('本步没有产出')
  const incomingRows = (rows || []).filter((row) => row?.outputId)
  if (!incomingRows.length) throw new Error('请选择要登记的产出')
  const targets = outputs.filter((output) => incomingRows.some((row) => row.outputId === output.id))
  if (!targets.length) throw new Error('请选择要登记的产出')
  targets.forEach((output) => {
    const incoming = (rows || []).find((row) => row.outputId === output.id)
    const qty = round3(incoming?.qty)
    if (!(qty > 0)) throw new Error(`请填写${output.itemName}实际产出`)
    const disposition =
      normalizeOutputDisposition(incoming?.disposition) ||
      defaultOutputDisposition(output.role, output.itemName)
    if (!disposition) throw new Error(`${output.itemName}请选择处理方式`)
    const startAssay =
      Boolean(incoming?.startAssay) ||
      Boolean(output.assayLocked) ||
      (Array.isArray(output.assayScopes) && output.assayScopes.includes('成品检'))
    const assayHardGate = startAssay
      ? incoming?.assayHardGate !== false && output.assayHardGate !== false
      : false
    const allowed = outputDispositionOptions(output).some((item) => item.value === disposition)
    if (!allowed) throw new Error(`${output.itemName}不能选择该处理方式`)
    // 硬门禁不挡登记选型；回流投/下游投等使用时再卡
    // 去向：equipmentId / locationId / holdStepNo；库位仅入库类必填（对齐 Web）
    const locationId = String(incoming?.locationId || '').trim()
    const equipmentId = String(incoming?.equipmentId || '').trim()
    const holdStepRaw = incoming?.holdStepNo
    const holdStepNo =
      disposition === 'reuse' && holdStepRaw != null && holdStepRaw !== '' && Number(holdStepRaw) > 0
        ? Number(holdStepRaw)
        : null
    const holdOrderId = holdStepNo
      ? String(incoming?.holdOrderId || order.id || '').trim()
      : ''
    const loc = locationId
      ? (state.locations || []).find((row) => row.id === locationId) || null
      : null
    if (createsOutputBatchDisposition(disposition) && outputDestinationRequiresLocation(disposition)) {
      if (!locationId || !loc) {
        throw new Error(
          disposition === 'tank'
            ? `${output.itemName}入库--储罐请选择储罐`
            : `${output.itemName}入库--仓库请选择仓库或料仓`,
        )
      }
      const needKind = locationKindForDisposition(disposition)
      const actualKind = loc.kind === 'tank' ? 'tank' : 'silo'
      if (needKind && actualKind !== needKind) {
        throw new Error(
          disposition === 'tank'
            ? `${output.itemName}入储罐请选择储罐`
            : `${output.itemName}入仓库请选择仓库`,
        )
      }
    } else if (locationId && !loc) {
      throw new Error(`${output.itemName}去向库位不存在`)
    }
    const expected = outputExpectedQty(output, order)
    const contentRaw = incoming?.content
    const hasContent =
      contentRaw != null &&
      contentRaw !== '' &&
      Number.isFinite(Number(contentRaw)) &&
      Number(contentRaw) > 0
    const contentUsed = hasContent ? Number(contentRaw) : null
    const roleCode = { main: 'FG', co: 'CO', by: 'BY', recycle: 'RC', waste: 'WS' }[output.role] || 'BY'
    const seq = (order.outputsPosted || []).filter((row) => row.outputId === output.id).length + 1
    const batchNo = seq > 1 ? `${order.batchNo}-${roleCode}-${seq}` : `${order.batchNo}-${roleCode}`
    const materialBatch = {
      id: `out-${output.id}-${order.id}-${seq}`,
      batchNo,
      itemId: output.itemId,
      itemName: output.itemName,
      unit: output.unit,
      status: batchStatusForDisposition(disposition),
      qty,
      expiryControl: false,
      expiryDate: '',
      content: contentUsed,
      locationId: loc?.id || '',
      locationName: loc?.name || '',
      equipmentId: equipmentId || '',
      holdStepNo,
      holdOrderId,
      disposition,
      productionRouteId: order.productionRouteId && disposition === 'hold_feed' ? order.productionRouteId : '',
      inboundAt: at,
      sourceType: 'output',
      sourceId: order.id,
    }
    state.batches.push(materialBatch)
    const posted = {
      outputId: output.id,
      stepNo: step.stepNo,
      role: output.role,
      itemId: output.itemId,
      itemName: output.itemName,
      unit: output.unit,
      qty,
      expectedQty: expected,
      destination: output.destination,
      disposition,
      locationId: loc?.id || '',
      locationName: loc?.name || '',
      equipmentId: equipmentId || '',
      holdStepNo,
      holdOrderId,
      batchId: materialBatch.id,
      contentUsed,
      contentPending: !hasContent,
      startAssay,
      assayHardGate,
      batchNo,
      operator: operator || '',
      at,
      ...normalizeDownstreamSpawn(output),
      branchOrderId: '',
      branchBatchNo: '',
      downstreamAllocations: [],
    }
    order.outputsPosted.push(posted)
    if (order.productionRouteId && disposition === 'hold_feed') {
      attachRouteHoldFeed(state, order, posted)
    }
  })
  return order
}

export function completionErrors(order) {
  const errors = []
  if (!order) return ['指令不存在']
  if (order.sizing === 'charge' && (!order.qtyConfirmed || !(Number(order.qty) > 0))) {
    errors.push('槽次完结前数量必须大于 0')
  }
  ;(order.steps || []).forEach((step) => {
    if (!isStepConfirmed(order, step.stepNo)) errors.push(`「${step.name}」未确认`)
    ;(step.outputs || []).forEach((output) => {
      if (!(order.outputsPosted || []).some((row) => row.outputId === output.id)) {
        errors.push(`${output.itemName}尚未过账`)
      }
    })
  })
  if (!(order.feeds || []).length) errors.push('实际投料尚未记账')
  return errors
}

export function applyCompleteOrder(state, { orderId, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  // 与 Web 一致：手动完成不校验工序、投料、产出。轻量指令仍按原完成条件。
  if (order.instructionMode === 'light') {
    const errors = completionErrors(order)
    if (errors.length) throw new Error(errors[0])
  }
  order.status = 'done'
  order.completedBy = operator || ''
  order.completedAt = at
  return order
}

export function currentStep(order) {
  return (order.steps || []).find((step) => !isStepConfirmed(order, step.stepNo)) || null
}

export function gateLabel(mode) {
  return mode === 'hard' ? '硬放行' : '只记录'
}

export function batchStatusLabel(status) {
  return (
    {
      pending: '待检',
      released: '合格',
      concession: '让步接收',
      rejected: '不合格',
      expired: '过期',
      await_reuse: '待回用',
      await_staging: '待合并入库',
      await_reextract: '待再提',
      await_decide: '留位待判',
      await_hold_feed: '下游待投',
      await_inbound: '待入库',
    }[status] || status
  )
}

export function feedSourceLabel(source) {
  const value = normalizeFeedSource(source)
  if (value === FEED_SOURCES.RECYCLE) return '回流料'
  if (value === FEED_SOURCES.HOLD) return '上游产出'
  return '线边新料'
}

/**
 * 本步计划外可选物料：
 * 1) 本指令其他步骤的配方投料行
 * 2) 库存可投、且不在本步计划内的物料
 */
export function listUnplannedItemOptions(order, batches, stepNo, today, options = {}) {
  const source = normalizeFeedSource(options.source)
  /** 本步已挂行（计划内 + 已加计划外）不再出现 */
  const plannedIds = new Set(
    (order?.feedLines || [])
      .filter((line) => Number(line.stepNo) === Number(stepNo))
      .map((line) => line.itemId),
  )
  const stepNameOf = (no) =>
    order?.steps?.find((step) => Number(step.stepNo) === Number(no))?.name || `步骤${no}`

  const otherStep = []
  const seen = new Set()
  ;(order?.feedLines || []).forEach((line) => {
    if (plannedIds.has(line.itemId) || seen.has(line.itemId)) return
    seen.add(line.itemId)
    const available = listFeedableBatches(batches, line.itemId, today, {
      source,
      order,
      locations: options.locations,
    }).reduce(
      (sum, batch) => sum + Number(batch.qty || 0),
      0,
    )
    otherStep.push({
      itemId: line.itemId,
      itemName: line.itemName,
      unit: line.unit || '',
      fromStepNo: line.stepNo,
      fromStepLabel: `${line.stepNo}. ${stepNameOf(line.stepNo)}`,
      availableQty: round3(available),
      group: 'other_step',
      groupLabel: '其他阶段物料',
    })
  })

  const stock = []
  const qtyByLoc = new Map()
  listFeedableBatches(batches, '', today, {
    source,
    order,
    locations: options.locations,
  }).forEach((batch) => {
    if (plannedIds.has(batch.itemId) || seen.has(batch.itemId)) return
    const locationId = String(batch.locationId || '').trim()
    const key = `${batch.itemId}@@${locationId}`
    const prev = qtyByLoc.get(key) || {
      rowKey: key,
      itemId: batch.itemId,
      itemName: batch.itemName,
      unit: batch.unit || '',
      locationId,
      locationName: batch.locationName || '',
      availableQty: 0,
    }
    prev.availableQty = round3(prev.availableQty + Number(batch.qty || 0))
    qtyByLoc.set(key, prev)
  })
  qtyByLoc.forEach((row) => {
    stock.push({
      ...row,
      fromStepNo: null,
      group: 'stock',
      groupLabel: '库存物料',
    })
  })

  return [...otherStep, ...stock]
}

export function feedDeductModeLabel(mode) {
  return mode === FEED_DEDUCT_MODES.LOCATION_FIFO ? '库位近效先出' : '自主选批'
}

/** 过账是否属于该投料行：优先 lineId，旧数据没有行号时按同一步物料归集 */
export function feedMatchesLine(feed, line) {
  if (!feed || !line) return false
  if (Number(feed.stepNo) !== Number(line.stepNo)) return false
  if (feed.lineId) return feed.lineId === line.id
  return Boolean(line.itemId) && feed.itemId === line.itemId
}

/** 投料过账流水（整单或按步/行过滤），按时间升序 */
export function listFeedPostings(order, { stepNo, lineId, unplannedOnly } = {}) {
  const line =
    lineId != null && lineId !== ''
      ? (order?.feedLines || []).find((row) => row.id === lineId) || { id: lineId, stepNo, itemId: '' }
      : null
  const rows = (order?.feeds || []).filter((feed) => {
    if (stepNo != null && Number(feed.stepNo) !== Number(stepNo)) return false
    if (line && !feedMatchesLine(feed, { ...line, stepNo: line.stepNo ?? stepNo })) return false
    if (unplannedOnly && !feed.unplanned) return false
    return true
  })
  return rows
    .slice()
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
    .map((feed, index) => {
      const isRecycle = feed.isRecycle || feed.feedSource === 'recycle'
      const source = feedSourceLabel(isRecycle ? FEED_SOURCES.RECYCLE : feed.feedSource)
      const deduct = feedDeductModeLabel(feed.deductMode)
      const qty = `${feed.actualQty ?? '—'} ${feed.unit || ''}`.trim()
      const content =
        feed.contentUsed == null || feed.contentUsed === ''
          ? feed.contentPending
            ? '待补'
            : '—'
          : `${feed.contentUsed}%`
      return {
        ...feed,
        seq: index + 1,
        sourceLabel: source,
        deductLabel: deduct,
        qtyText: qty,
        contentText: content,
        locationText: feed.locationName || feed.locationId || '—',
        unplannedLabel: feed.unplanned ? '计划外' : '',
        summary: [
          feed.at || '—',
          feed.batchNo || '—',
          qty,
          source,
          deduct,
          feed.locationName ? feed.locationName : '',
          feed.operator || '',
        ]
          .filter(Boolean)
          .join(' · '),
      }
    })
}
