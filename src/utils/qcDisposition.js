/**
 * 化验数量处置，对齐 Web：来料 / 外协按数量桶拆分。
 * 过程 / 产出化验不展示数量处置。处理方案由数量汇总，不再单选。
 */

export const QC_BIZ_INCOMING = '来料质检'
export const QC_BIZ_OUTSOURCING = '外协回货检'
export const QC_BIZ_PROCESS = '生产过程检'
export const QC_BIZ_FINISHED = '成品检'

export function isProductionDispositionScope(bizScope) {
  return bizScope === QC_BIZ_PROCESS || bizScope === QC_BIZ_FINISHED
}

export function isMultiBucketDisposition(bizScope) {
  return (
    bizScope === QC_BIZ_INCOMING ||
    bizScope === QC_BIZ_OUTSOURCING ||
    isProductionDispositionScope(bizScope)
  )
}

/** 录入/详情展示数量处置。过程/产出化验只看整单结论，数量去向在批令办理。 */
export function showsQcQtyDisposition(bizScope) {
  return bizScope === QC_BIZ_INCOMING || bizScope === QC_BIZ_OUTSOURCING
}

export function getDispositionFieldLabels(bizScope) {
  if (bizScope === QC_BIZ_PROCESS) {
    return {
      accept: '放行数',
      concession: '偏差放行数',
      secondary: '待复检数',
      tertiary: '废弃数',
      tip: '放行数 + 偏差放行数 + 待复检数 + 废弃数 ≤ 排产数量。取样量只记录样品；待复检不放行本步，在原批令补加/重检，不开返工单',
      columnReturnExchange: '待复检/废弃',
      treatmentTip: '按整批数量拆分处置；上限为排产数量；取样量不参与拆分',
      passOptionalTip: '化验结论为放行时可不填，默认整批放行；也可按需拆分',
      qtyCapLabel: '排产',
      mergeRejectBuckets: false,
    }
  }
  if (bizScope === QC_BIZ_FINISHED) {
    return {
      accept: '可入库存数',
      concession: '偏差可入数',
      secondary: '转再提数',
      tertiary: '废弃数',
      tip: '可入库存数 + 偏差可入数 + 转再提数 + 废弃数 ≤ 排产数量。取样量只记录样品；再提走批令/待处置产出，已入库后再加工才叫返工',
      columnReturnExchange: '再提/废弃',
      treatmentTip: '按整批数量拆分处置；上限为排产数量；取样量不参与拆分',
      passOptionalTip: '化验结论为放行时可不填，默认整批可入库存；也可按需拆分',
      qtyCapLabel: '排产',
      mergeRejectBuckets: false,
    }
  }
  if (bizScope === QC_BIZ_OUTSOURCING) {
    return {
      accept: '合格入库',
      concession: '让步入库',
      secondary: '返工',
      tertiary: '报废',
      tip: '合格入库 + 让步入库 + 返工 + 报废 ≤ 收货数量（抽检时按整批收货拆分，非质检数量；料废计入报废）',
      columnReturnExchange: '返工/报废',
      treatmentTip: '按数量拆分处置；上限为收货数量；处理方案由数量自动汇总，无需单选',
      passOptionalTip: '合格可不填，默认全量合格入库；也可按需拆分',
      qtyCapLabel: '收货',
      mergeRejectBuckets: false,
    }
  }
  return {
    accept: '合格入库',
    concession: '让步入库',
    secondary: '退/换货',
    tertiary: '',
    tip: '合格入库 + 让步入库 + 退/换货 ≤ 收货数量（抽检时按整批收货拆分，非质检数量）',
    columnReturnExchange: '退/换货',
    treatmentTip: '按数量拆分处置；上限为收货数量；处理方案由数量自动汇总，无需单选',
    passOptionalTip: '合格可不填，默认全量合格入库；也可按需拆分',
    qtyCapLabel: '收货',
    mergeRejectBuckets: true,
  }
}

export function dispositionCap(line = {}, task = {}) {
  const scope = task.bizScope
  if (isProductionDispositionScope(scope)) {
    const raw =
      line.scheduleQty ??
      task.scheduleQty ??
      line.receiptQty ??
      line.inspectQty ??
      0
    return Number(raw) || 0
  }
  const raw = line.receiptQty ?? line.shipQty ?? line.inspectQty ?? 0
  return Number(raw) || 0
}

function clampQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v) || v < 0) return 0
  return v
}

function fmtQty(n) {
  const t = Math.round(Number(n) * 1e4) / 1e4
  return String(t)
}

export function buildTreatmentPlanSummary(bizScope, line = {}) {
  const labels = getDispositionFieldLabels(bizScope)
  const parts = []
  const a = clampQty(line.acceptInboundQty)
  const c = clampQty(line.concessionQty)
  const r = clampQty(line.returnQty)
  const s = clampQty(line.exchangeQty)
  if (a > 0) parts.push(`合格${fmtQty(a)}`)
  if (c > 0) parts.push(`让步${fmtQty(c)}`)
  if (labels.mergeRejectBuckets) {
    const reject = r + s
    if (reject > 0) parts.push(`退/换货${fmtQty(reject)}`)
  } else {
    if (r > 0) parts.push(`${labels.secondary.replace(/数$/, '')}${fmtQty(r)}`)
    if (s > 0) parts.push(`${String(labels.tertiary || '').replace(/数$/, '')}${fmtQty(s)}`)
  }
  return parts.join('/')
}

export function resolveInboundableQty(line = {}) {
  return clampQty(line.acceptInboundQty) + clampQty(line.concessionQty)
}

export function hasAnyDispositionQty(line = {}) {
  return [line.acceptInboundQty, line.concessionQty, line.returnQty, line.exchangeQty].some(
    (v) => v != null && v !== '' && Number(v) > 0,
  )
}

/** 合格且未填：提交前默认整批合格入库。不合格 / 部分 / 让步不自动填。 */
export function ensurePassDispositionDefault(line, task, { mapped, raw } = {}) {
  if (!line || !showsQcQtyDisposition(task?.bizScope)) return
  const require = needDispositionRequired(raw, mapped)
  if (require) {
    line.treatmentPlan = buildTreatmentPlanSummary(task.bizScope, line)
    return
  }
  if (!hasAnyDispositionQty(line)) {
    const base = dispositionCap(line, task)
    line.acceptInboundQty = base
    line.concessionQty = 0
    line.returnQty = 0
    line.exchangeQty = 0
  }
  line.treatmentPlan = buildTreatmentPlanSummary(task.bizScope, line)
}

export function needDispositionRequired(raw, mapped) {
  const text = String(raw || '').trim()
  if (!text) return false
  if (mapped === '质检不通过' || mapped === '部分通过') return true
  if (text.includes('让步')) return true
  return false
}

/**
 * 改结论时给出默认拆分。部分通过不预填。
 * mapped：质检通过 / 质检不通过 / 部分通过
 */
export function suggestDispositionQty(line, task, { mapped, raw } = {}) {
  if (!line || !showsQcQtyDisposition(task?.bizScope)) return
  const base = dispositionCap(line, task)
  const text = String(raw || '').trim()
  line.acceptInboundQty = 0
  line.concessionQty = 0
  line.returnQty = 0
  line.exchangeQty = 0
  if (text.includes('让步')) line.concessionQty = base
  else if (mapped === '部分通过') {
    /* 由用户拆分 */
  } else if (mapped === '质检通过') line.acceptInboundQty = base
  else if (mapped === '质检不通过') line.returnQty = base
  line.treatmentPlan = buildTreatmentPlanSummary(task.bizScope, line)
}

export function clampDisposition(line, task, which) {
  if (!line) return
  const base = dispositionCap(line, task)
  line.acceptInboundQty = clampQty(line.acceptInboundQty)
  line.concessionQty = clampQty(line.concessionQty)
  line.returnQty = clampQty(line.returnQty)
  line.exchangeQty = clampQty(line.exchangeQty)
  const sum =
    line.acceptInboundQty + line.concessionQty + line.returnQty + line.exchangeQty
  if (sum > base + 1e-9) {
    const current =
      which === 'concession'
        ? line.concessionQty
        : which === 'return'
          ? line.returnQty
          : which === 'exchange'
            ? line.exchangeQty
            : line.acceptInboundQty
    const others = sum - current
    const maxCur = Math.max(0, base - others)
    if (which === 'concession') line.concessionQty = maxCur
    else if (which === 'return') line.returnQty = maxCur
    else if (which === 'exchange') line.exchangeQty = maxCur
    else line.acceptInboundQty = maxCur
  }
  if (getDispositionFieldLabels(task?.bizScope).mergeRejectBuckets && which === 'return') {
    line.exchangeQty = 0
  }
  line.treatmentPlan = buildTreatmentPlanSummary(task?.bizScope, line)
}

export function validateDispositionQty(line, task, { mapped, raw } = {}) {
  if (!showsQcQtyDisposition(task?.bizScope)) return { ok: true }
  const labels = getDispositionFieldLabels(task.bizScope)
  const base = dispositionCap(line, task)
  const parseOne = (value, label) => {
    if (value == null || value === '') return { ok: true, n: 0 }
    const n = Number(value)
    if (!Number.isFinite(n) || n < 0) return { ok: false, message: `${label}须为不小于 0 的数字` }
    return { ok: true, n }
  }
  const aRes = parseOne(line.acceptInboundQty, `${labels.accept}数量`)
  if (!aRes.ok) return aRes
  const cRes = parseOne(line.concessionQty, `${labels.concession}数量`)
  if (!cRes.ok) return cRes
  const rejectLabel = labels.mergeRejectBuckets
    ? labels.columnReturnExchange
    : labels.secondary
  const rRes = parseOne(
    labels.mergeRejectBuckets ? clampQty(line.returnQty) + clampQty(line.exchangeQty) : line.returnQty,
    `${rejectLabel}数量`,
  )
  if (!rRes.ok) return rRes
  const eRes = labels.mergeRejectBuckets
    ? { ok: true, n: 0 }
    : parseOne(line.exchangeQty, `${labels.tertiary}数量`)
  if (!eRes.ok) return eRes
  const sum = aRes.n + cRes.n + rRes.n + eRes.n
  const rejectPart = labels.mergeRejectBuckets ? rejectLabel : `${labels.secondary}+${labels.tertiary}`
  if (sum > base + 1e-9) {
    return {
      ok: false,
      message: `${labels.accept}+${labels.concession}+${rejectPart}（${fmtQty(sum)}）不可超过${labels.qtyCapLabel}数量（${fmtQty(base)}）`,
    }
  }
  if (needDispositionRequired(raw, mapped) && sum <= 0) {
    return {
      ok: false,
      message: `请至少填写一项处置数量（${labels.accept}/${labels.concession}/${rejectPart}）`,
    }
  }
  if (needDispositionRequired(raw, mapped) && !buildTreatmentPlanSummary(task.bizScope, line)) {
    return { ok: false, message: '请填写数量处置' }
  }
  return { ok: true }
}

export function buildQcAcceptInboundQtyHints(task) {
  const hints = {}
  ;(task?.lineItems || []).forEach((line) => {
    const code = String(line.itemCode || line.productCode || '').trim()
    if (!code) return
    const q = resolveInboundableQty(line)
    if (!(q > 0)) return
    hints[code] = (hints[code] || 0) + q
  })
  return Object.keys(hints).length ? hints : null
}

export function evaluateQcInboundGate(task) {
  if (!task || !isMultiBucketDisposition(task.bizScope)) {
    return { ok: false, message: '当前化验类型不生成入库单' }
  }
  if (task.qcStatus !== '已完成') {
    return { ok: false, message: '化验未完成，不可生成入库单' }
  }
  if (String(task.inboundOrderNo || '').trim()) {
    return { ok: false, message: `已关联入库单「${task.inboundOrderNo}」` }
  }
  const qtyHints = buildQcAcceptInboundQtyHints(task)
  const hasQty = qtyHints && Object.values(qtyHints).some((q) => Number(q) > 0)
  if (task.qcResult === '质检不通过' && !hasQty) {
    return { ok: false, message: '质检不通过且无可入库数量（合格/让步），不可生成入库单' }
  }
  if (task.qcResult === '部分通过' && !hasQty) {
    return { ok: false, message: '部分通过需填写合格或让步数量后才能生成入库单' }
  }
  if (!hasQty) {
    return { ok: false, message: '合格与让步数量均为 0，未生成入库单' }
  }
  return { ok: true, qtyHints }
}
