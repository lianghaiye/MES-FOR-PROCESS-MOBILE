/** 多配方主令 / 槽次子令。与 Web 路线指令同一套关系，不另开模块。 */

export function isRouteMain(order) {
  return order?.instructionRole === 'route'
}

export function isRouteCharge(order) {
  return order?.instructionRole === 'charge'
}

export function listMainCharges(orders, mainId, { includeCancelled = false } = {}) {
  return (orders || [])
    .filter((row) => {
      if (row.instructionRole !== 'charge') return false
      if (row.routeInstructionId !== mainId) return false
      if (!includeCancelled && row.status === 'cancelled') return false
      return true
    })
    .sort(
      (a, b) =>
        (Number(a.formulaSeq) || 0) - (Number(b.formulaSeq) || 0) ||
        (Number(a.campaignSeq) || 1) - (Number(b.campaignSeq) || 1),
    )
}

/** 每个配方只留一条，供切换。 */
export function listRouteFormulas(orders, mainId) {
  const seen = new Set()
  return listMainCharges(orders, mainId, { includeCancelled: true }).filter((row) => {
    if (!row.stageId || seen.has(row.stageId)) return false
    seen.add(row.stageId)
    return true
  })
}

export function listFormulaCharges(orders, mainId, stageId, { includeCancelled = false } = {}) {
  return listMainCharges(orders, mainId, { includeCancelled }).filter((row) => row.stageId === stageId)
}

export function isRouteEntryStage(orders, main, stageId) {
  const entry = (orders || []).find((row) => row.id === main?.rootChargeId)
  return Boolean(entry && entry.stageId === stageId)
}

function confirmedSet(order) {
  return new Set((order?.confirmedSteps || []).map((row) => Number(row.stepNo ?? row)))
}

function enabledSteps(order) {
  return (order?.steps || []).filter((step) => step.enabledOnOrder !== false)
}

export function chargeStepsConfirmed(order) {
  const steps = enabledSteps(order)
  if (!steps.length) return false
  const confirmed = confirmedSet(order)
  return steps.every((step) => confirmed.has(Number(step.stepNo)))
}

/** 配方进度：该配方下每一槽的工序都已确认，才算完成。 */
export function routeFormulaProgress(orders, mainId) {
  const formulas = listRouteFormulas(orders, mainId)
  const done = formulas.filter((sample) =>
    listFormulaCharges(orders, mainId, sample.stageId).every((row) => chargeStepsConfirmed(row)),
  ).length
  const current = formulas.find(
    (sample) =>
      !listFormulaCharges(orders, mainId, sample.stageId).every((row) => chargeStepsConfirmed(row)),
  )
  return {
    done,
    total: formulas.length,
    currentName: current?.formulaName || formulas[formulas.length - 1]?.formulaName || '',
  }
}

export function aggregateRouteStatus(orders, main) {
  if (!main || main.status === 'done' || main.status === 'cancelled') return main?.status || 'running'
  const charges = listMainCharges(orders, main.id)
  if (!charges.length) return main.status || 'running'
  if (charges.some((row) => row.status === 'running')) return 'running'
  if (charges.every((row) => row.status === 'done')) return 'done'
  if (charges.some((row) => row.status === 'pending_release')) return 'pending_release'
  return charges[0].status
}

/** 时序关闭时子令都可见。时序开启时，上一段未确认的子令不出现。 */
export function chargeSegmentOpen(orders, charge, sequential) {
  if (!isRouteCharge(charge)) return true
  if (!sequential) return true
  return !routeUpstreamError(orders, charge, true)
}

export function routeMainLocked(orders, charge) {
  if (!charge?.routeInstructionId) return false
  const main = (orders || []).find((row) => row.id === charge.routeInstructionId)
  return main?.status === 'done'
}

/** 时序开启时，上一段子令须已完成或工序都已确认，本段才能投料、产出、确认。 */
export function routeUpstreamError(orders, order, sequential) {
  if (!sequential || !order?.productionRouteId || !order.parentOrderId) return ''
  const parent = (orders || []).find((row) => row.id === order.parentOrderId)
  if (!parent || parent.status === 'cancelled' || parent.status === 'done') return ''
  const steps = enabledSteps(parent)
  if (steps.length && steps.every((step) => confirmedSet(parent).has(Number(step.stepNo)))) return ''
  return `请先确认上一段「${parent.formulaName || parent.batchNo}」后再操作本段`
}

/** 各槽工序都已确认，且调用方判定投料产出齐全时，主令自动完成。子令仍须单独完成。 */
export function tryCompleteRouteMain(orders, charge, at, ready) {
  if (!charge?.routeInstructionId) return false
  const main = (orders || []).find((row) => row.id === charge.routeInstructionId)
  if (!main || main.status === 'done' || main.status === 'cancelled') return false
  const charges = listMainCharges(orders, main.id)
  if (!charges.length || !charges.every((row) => chargeStepsConfirmed(row) && ready(row))) return false
  main.status = 'done'
  main.completedAt = at || ''
  main.completedBy = '系统'
  return true
}
