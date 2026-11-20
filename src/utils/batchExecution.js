/** 流程型批次指令执行规则。纯函数，供页面与校验脚本共用。 */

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

export function feedBlockReason(batch, itemId, today) {
  if (!batch) return '原料批次不存在'
  if (itemId && batch.itemId !== itemId) return '不是本步物料'
  if (batch.status === 'pending') return '待检批次不能投料'
  if (batch.status === 'rejected') return '不合格批次不能投料'
  if (batch.status === 'expired' || isExpired(batch, today)) return '过期批次不能投料'
  if (batch.status !== 'released' && batch.status !== 'concession') return '只能投合格或让步接收批次'
  if (!(Number(batch.qty) > 0)) return '批次库存不足'
  return ''
}

export function listFeedableBatches(batches, itemId, today) {
  return (batches || [])
    .filter((batch) => !feedBlockReason(batch, itemId, today))
    .sort((a, b) => {
      const ae = a.expiryControl && a.expiryDate ? a.expiryDate : '9999-99-99'
      const be = b.expiryControl && b.expiryDate ? b.expiryDate : '9999-99-99'
      if (ae !== be) return ae < be ? -1 : 1
      return String(a.inboundAt || '').localeCompare(String(b.inboundAt || ''))
    })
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

export function latestSample(order, stepNo, pointCode) {
  const rows = (order.samples || []).filter(
    (row) => row.stepNo === Number(stepNo) && row.pointCode === pointCode,
  )
  return rows.length ? rows[rows.length - 1] : null
}

export function calculatedQty(line, order, batch, step) {
  if (!line) return null
  if (line.calcMode === 'qty' || line.calcMode === 'ratio') return referenceQty(line, order)
  if (line.calcMode === 'content') {
    const ref = referenceQty(line, order)
    const fraction = contentFraction(batch?.content)
    if (ref == null || fraction == null) return null
    return round3(ref / fraction)
  }
  if (line.calcMode === 'assay') {
    const sample = latestSample(order, line.stepNo, line.assayPointCode)
    if (!sample || !(Number(sample.value) > 0)) return null
    return round3(Number(line.assayCoefficient) * Number(sample.value))
  }
  return null
}

export function sampleConclusion(point, raw) {
  const value = Number(raw)
  if (!Number.isFinite(value)) return { ok: false, message: '请填写实测值' }
  const tooLow = point.min != null && point.min !== '' && value < Number(point.min)
  const tooHigh = point.max != null && point.max !== '' && value > Number(point.max)
  if (tooLow || tooHigh) return { ok: true, value, result: '待补加', over: true }
  return { ok: true, value, result: '放行', over: false }
}

function assertRunning(order) {
  if (order.status === 'pending_release') throw new Error('请先在 Web 下发后再执行')
  if (order.status === 'done') throw new Error('已完成的指令不能再执行')
  if (order.status !== 'running') throw new Error('只有执行中的指令可以操作')
}

function assertStepOpen(order, step) {
  if (isStepConfirmed(order, step.stepNo)) throw new Error('本步已确认')
  const previous = (order.steps || []).filter((row) => row.stepNo < step.stepNo)
  const blocked = previous.find((row) => !isStepConfirmed(order, row.stepNo))
  if (blocked) throw new Error(`请先确认「${blocked.name}」`)
}

export function chargeQtyCheck(order, rawQty) {
  const qty = round3(rawQty)
  if (!(qty > 0)) return { ok: false, message: '下达数量必须大于 0' }
  if (order.sizing !== 'charge') return { ok: false, message: '整批指令的数量在下发时已确定' }
  if (order.tankCapacity != null && qty > Number(order.tankCapacity)) {
    return { ok: false, message: `不能超过罐容 ${order.tankCapacity} ${order.tankUnit || order.unit}` }
  }
  const operating = Number(order.tankOperating)
  const warning =
    order.tankOperating != null && order.tankOperating !== '' && qty > operating
      ? `超过运行上限 ${order.tankOperating} ${order.tankUnit || order.unit}，仍允许确认`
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
  const step = findStep(order, stepNo)
  assertStepOpen(order, step)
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

export function applySaveSample(state, { orderId, stepNo, pointCode, value, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  assertStepOpen(order, step)
  const point = (step.samplePoints || []).find((row) => row.code === pointCode)
  if (!point) throw new Error('取样点不存在')
  const judged = sampleConclusion(point, value)
  if (!judged.ok) throw new Error(judged.message)
  const prev = latestSample(order, step.stepNo, point.code)
  if (step.releaseMode === 'hard' && prev?.result === '待补加') {
    const supplemented = (order.feeds || []).some(
      (feed) => feed.stepNo === step.stepNo && feed.supplement && String(feed.at) >= String(prev.at),
    )
    if (!supplemented) throw new Error('硬放行待补加后，请先过账补加再取样')
  }
  const round =
    (order.samples || []).filter((row) => row.stepNo === step.stepNo && row.pointCode === point.code)
      .length + 1
  order.samples.push({
    stepNo: step.stepNo,
    pointCode: point.code,
    pointName: point.name,
    purpose: point.purpose,
    value: judged.value,
    unit: point.unit || '',
    result: judged.result,
    over: judged.over,
    round,
    operator: operator || '',
    at,
  })
  return order
}

export function applyPostFeed(state, input, today) {
  const order = findOrder(state, input.orderId)
  assertRunning(order)
  const step = findStep(order, input.stepNo)
  assertStepOpen(order, step)
  const take = round3(input.actualQty)
  if (!(take > 0)) throw new Error('实加量须大于 0')
  const batch = (state.batches || []).find((row) => row.id === input.batchId)
  const line = input.unplanned
    ? null
    : (order.feedLines || []).find((row) => row.id === input.lineId)
  if (!input.unplanned && !line) throw new Error('该物料不在本步投料行')
  if (line && line.stepNo !== step.stepNo) throw new Error('该投料行不属于本步')
  const itemId = line ? line.itemId : batch?.itemId
  const reason = feedBlockReason(batch, itemId, today)
  if (reason) throw new Error(reason)
  if (take > Number(batch.qty) + 1e-9) throw new Error('超过批次可用量')

  let reference = null
  let calculated = null
  if (line) {
    reference = referenceQty(line, order)
    calculated = calculatedQty(line, order, batch, step)
    if (line.calcMode !== 'assay' && reference == null) throw new Error('请先确认下达数量')
    if (line.calcMode === 'content' && calculated == null) {
      throw new Error(`${batch.itemName || '该原料'}没有实测含量，不能过账`)
    }
    if (line.calcMode === 'assay' && step.releaseMode === 'hard' && calculated == null) {
      throw new Error('硬放行步骤需先有取样实测值，才能过账化验公式投料')
    }
  }

  batch.qty = round3(Number(batch.qty) - take)
  const round =
    (order.feeds || [])
      .filter((feed) => feed.stepNo === step.stepNo && (line ? feed.lineId === line.id : feed.unplanned))
      .reduce((max, feed) => Math.max(max, Number(feed.round) || 0), 0) + 1
  order.feeds.push({
    id: `feed-${order.id}-${step.stepNo}-${Date.now()}-${round}`,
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
    unplanned: Boolean(input.unplanned),
    supplement: Boolean(input.supplement),
    round,
    operator: input.operator || '',
    at: input.at,
  })
  return order
}

export function stepConfirmErrors(order, step) {
  const errors = []
  if (order.status !== 'running') errors.push('请先在 Web 下发后再执行')
  if (isStepConfirmed(order, step.stepNo)) errors.push('本步已确认')
  const previous = (order.steps || []).filter((row) => row.stepNo < step.stepNo)
  previous.forEach((row) => {
    if (!isStepConfirmed(order, row.stepNo)) errors.push(`请先确认「${row.name}」`)
  })

  ;(step.targets || []).forEach((target) => {
    const rounds = (order.paramActuals || []).filter(
      (row) => row.stepNo === step.stepNo && row.key === target.key,
    )
    if (!rounds.length) {
      errors.push(`请记录${target.name}`)
      return
    }
    const last = rounds[rounds.length - 1]
    if (step.releaseMode === 'hard' && last.over) errors.push(`${target.name}超限，本步不能确认`)
  })

  ;(order.feedLines || [])
    .filter((line) => line.stepNo === step.stepNo)
    .forEach((line) => {
      const posted = (order.feeds || []).some((feed) => feed.stepNo === step.stepNo && feed.lineId === line.id)
      if (!posted) errors.push(`请先过账${line.itemName}`)
    })

  ;(step.samplePoints || [])
    .filter((point) => point.required)
    .forEach((point) => {
      const last = latestSample(order, step.stepNo, point.code)
      if (!last) {
        errors.push(`请填写取样「${point.name}」`)
        return
      }
      const needRelease =
        step.releaseMode === 'hard' && (point.purpose === 'release' || point.purpose === 'both')
      if (needRelease && last.result !== '放行') errors.push(`取样「${point.name}」未放行，本步不能确认`)
    })

  return errors
}

export function applyConfirmStep(state, { orderId, stepNo, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  const errors = stepConfirmErrors(order, step)
  if (errors.length) throw new Error(errors[0])
  order.confirmedSteps.push({
    stepNo: step.stepNo,
    name: step.name,
    operator: operator || '',
    at,
  })
  return order
}

export function outputExpectedQty(row, order) {
  if (row.calcMode === 'fixed') return round3(row.baseQty)
  const scale = scaleOf(order)
  if (scale == null) return null
  return round3(Number(row.baseQty) * scale)
}

export function applyPostOutput(state, { orderId, stepNo, rows, operator, at }) {
  const order = findOrder(state, orderId)
  assertRunning(order)
  const step = findStep(order, stepNo)
  if (!isStepConfirmed(order, step.stepNo)) throw new Error('本步确认后才能申请产出过账')
  const outputs = step.outputs || []
  if (!outputs.length) throw new Error('本步没有产出')
  outputs.forEach((output) => {
    if ((order.outputsPosted || []).some((row) => row.outputId === output.id)) {
      throw new Error(`${output.itemName}已过账`)
    }
    const incoming = (rows || []).find((row) => row.outputId === output.id)
    const qty = round3(incoming?.qty)
    if (!(qty > 0)) throw new Error(`请填写${output.itemName}实际产出`)
    const expected = outputExpectedQty(output, order)
    const sample = (step.samplePoints || []).find((point) => point.required && point.purpose !== 'dose')
    const lastSample = sample ? latestSample(order, step.stepNo, sample.code) : null
    const batchNo = `${order.batchNo}-${output.role === 'main' ? 'FG' : 'BY'}`
    const materialBatch = {
      id: `out-${output.id}-${order.id}`,
      batchNo,
      itemId: output.itemId,
      itemName: output.itemName,
      unit: output.unit,
      status: 'released',
      qty,
      expiryControl: false,
      expiryDate: '',
      content: lastSample ? lastSample.value : null,
      inboundAt: at,
      sourceType: 'output',
      sourceId: order.id,
    }
    state.batches.push(materialBatch)
    order.outputsPosted.push({
      outputId: output.id,
      stepNo: step.stepNo,
      role: output.role,
      itemName: output.itemName,
      unit: output.unit,
      qty,
      expectedQty: expected,
      destination: output.destination,
      batchNo,
      operator: operator || '',
      at,
    })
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
  const errors = completionErrors(order)
  if (errors.length) throw new Error(errors[0])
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
    }[status] || status
  )
}
