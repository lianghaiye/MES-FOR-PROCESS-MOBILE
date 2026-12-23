/**
 * 扫批次码：含量与批次属性只取该批次已关联且已完成的化验单。
 * 未关联、未完成、或完成后仍无数据时为空。
 */
import { ensureSharedQcDemoSeed, getQcList } from '@/utils/qcTaskBridge'
import { findInboundLineByBatchNo } from '@/utils/inboundBridge'
import { findStockBatchByNo } from '@/utils/stocktakeBridge'
import { getBatchByNo } from '@/store/batchOrderStore'

const RULE_KEY = 'i_doms_business_rules'
const SYSTEM_CODES = new Set([
  'QC_INSPECT_METHOD',
  'QC_ASSAY_METHOD',
  'QC_INSPECT_QTY',
  'QC_SAMPLE_QTY',
  'QC_INSPECT_REMARK',
  'QC_CONCLUSION',
])

function text(value) {
  return String(value || '').trim()
}

function readRules() {
  try {
    let raw = null
    try {
      raw = uni.getStorageSync(RULE_KEY)
    } catch {
      /* ignore */
    }
    if (!raw && typeof localStorage !== 'undefined') raw = localStorage.getItem(RULE_KEY)
    if (!raw) return {}
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return {}
  }
}

function splitBatchNos(value) {
  return text(value)
    .split(/[、,，;；\s]+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function lineBatchNos(line) {
  const nos = [
    line?.batchNo,
    line?.stockBatchNo,
    line?.supplierBatchNo,
    line?.lotNo,
    line?.outputBatchNo,
    line?.barcodeBatchNo,
    line?.issuedBatchNo,
    line?.pickedBatchNo,
  ]
  ;(line?.batchNos || []).forEach((no) => nos.push(no))
  ;(line?.batchAllocations || []).forEach((row) => nos.push(row?.batchNo))
  return [...new Set(nos.flatMap((no) => splitBatchNos(no)))]
}

function fieldCode(field) {
  return text(field?.code || field?.fieldCode).toUpperCase()
}

function readRawValue(task, code) {
  const target = text(code).toUpperCase()
  for (const line of task?.lineItems || []) {
    const hit = (line.fieldValues || []).find((row) => fieldCode(row) === target)
    if (hit && hit.value != null && hit.value !== '') return hit.value
    if (line.fieldMap) {
      const key = Object.keys(line.fieldMap).find((item) => text(item).toUpperCase() === target)
      if (key && line.fieldMap[key] != null && line.fieldMap[key] !== '') return line.fieldMap[key]
    }
  }
  return null
}

function toNumber(raw) {
  if (raw == null || raw === '' || typeof raw === 'object') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

function isConcentration() {
  return readRules().basisCalcMode === 'concentration'
}

function toContentFraction(raw) {
  const n = toNumber(raw)
  if (n == null || !(n > 0)) return null
  if (isConcentration()) return n
  return Math.abs(n) <= 1 ? n : n / 100
}

export function formatAssayContent(value) {
  if (value == null || value === '') return ''
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  const rules = readRules()
  if (rules.basisCalcMode === 'concentration') {
    const unit = text(rules.basisConcentrationUnit) || 'g/L'
    return `${Number(n.toFixed(4))}${unit}`
  }
  const pct = Math.abs(n) <= 1 ? n * 100 : n
  return `${Number(pct.toFixed(4))}%`
}

function formatAttrs(attrs) {
  const list = Array.isArray(attrs) ? attrs : []
  if (!list.length) return ''
  return list
    .map((row) => {
      const name = row.name || row.code
      const unit = text(row.unit)
      return unit ? `${name} ${row.value} ${unit}` : `${name} ${row.value}`
    })
    .join(' · ')
}

function collectFields(task) {
  const fields = []
  ;(task?.templateFields || []).forEach((field) => field && fields.push(field))
  ;(task?.lineItems || []).forEach((line) => {
    ;(line.templateFields || []).forEach((field) => field && fields.push(field))
  })
  return fields
}

function assayFromTask(task) {
  const source = text(readRules().basisSourceFieldCode).toUpperCase()
  let contentFraction = null
  const attrs = []
  const seen = new Set()
  collectFields(task).forEach((field) => {
    const code = fieldCode(field)
    if (!code || seen.has(code) || SYSTEM_CODES.has(code)) return
    seen.add(code)
    if (source && code === source) {
      const frac = toContentFraction(readRawValue(task, code))
      if (frac != null) contentFraction = frac
      return
    }
    if (!field.writeBackToBatch && !field.asContentBasis) return
    const raw = readRawValue(task, code)
    const n = toNumber(raw)
    const value = n != null ? String(n) : raw == null ? '' : text(raw)
    if (!value) return
    attrs.push({
      code,
      name: field.name || code,
      value,
      unit: text(field.unit),
    })
  })
  if (contentFraction == null && source) {
    const frac = toContentFraction(readRawValue(task, source))
    if (frac != null) contentFraction = frac
  }
  return {
    contentText: formatAssayContent(contentFraction),
    qcAttrText: formatAttrs(attrs),
  }
}

function taskTime(task) {
  return text(task?.inspectedAt) || text(task?.updatedAt) || text(task?.createdAt)
}

function taskLinksBatch(task, batchNo, ctx) {
  if (!task || text(task.qcStatus) === '已终止') return false
  if (ctx.qcNos.has(text(task.qcNo))) return true
  if (text(task.outputBatchNo) === batchNo) return true
  if (text(task.bizScope) !== '生产过程检' && text(task.batchNo) === batchNo) return true
  if ((task.lineItems || []).some((line) => lineBatchNos(line).includes(batchNo))) return true
  const inboundNos = splitBatchNos(task.inboundOrderNo)
  if (inboundNos.some((no) => ctx.inboundDocNos.has(no))) return true
  const inboundIds = [task.inboundOrderId, ...(task.inboundOrderIds || [])].map(text).filter(Boolean)
  return inboundIds.some((id) => ctx.inboundIds.has(id))
}

function storedAssay(batchNo) {
  const processBatch = getBatchByNo(batchNo)
  const stockBatch = findStockBatchByNo(batchNo)
  const inbound = findInboundLineByBatchNo(batchNo)
  const content =
    processBatch?.content ?? stockBatch?.attrs?.content ?? stockBatch?.content ?? inbound?.line?.content
  const qcAttrs =
    (Array.isArray(processBatch?.qcAttrs) && processBatch.qcAttrs.length && processBatch.qcAttrs) ||
    (Array.isArray(stockBatch?.qcAttrs) && stockBatch.qcAttrs.length && stockBatch.qcAttrs) ||
    (Array.isArray(stockBatch?.attrs?.qcAttrs) &&
      stockBatch.attrs.qcAttrs.length &&
      stockBatch.attrs.qcAttrs) ||
    (Array.isArray(inbound?.line?.qcAttrs) && inbound.line.qcAttrs.length && inbound.line.qcAttrs) ||
    []
  return {
    contentText: formatAssayContent(content),
    qcAttrText: formatAttrs(qcAttrs),
  }
}

export function resolveBatchAssayDisplay(batchNo) {
  const no = text(batchNo)
  const empty = { contentText: '', qcAttrText: '' }
  if (!no) return empty
  ensureSharedQcDemoSeed()
  const processBatch = getBatchByNo(no)
  const stockBatch = findStockBatchByNo(no)
  const inbound = findInboundLineByBatchNo(no)
  const ctx = {
    qcNos: new Set(
      [processBatch?.qcNo, stockBatch?.qcNo, stockBatch?.attrs?.qcNo, inbound?.order?.qcNo]
        .map(text)
        .filter(Boolean),
    ),
    inboundDocNos: new Set([text(inbound?.order?.docNo)].filter(Boolean)),
    inboundIds: new Set([text(inbound?.order?.id)].filter(Boolean)),
  }
  const tasks = getQcList().filter((task) => taskLinksBatch(task, no, ctx))
  if (!tasks.length) return empty
  const completed = tasks
    .filter((task) => text(task.qcStatus) === '已完成')
    .sort((a, b) => taskTime(b).localeCompare(taskTime(a)))
  if (!completed.length) return empty
  const latest = assayFromTask(completed[0])
  if (latest.contentText || latest.qcAttrText) return latest
  return storedAssay(no)
}
