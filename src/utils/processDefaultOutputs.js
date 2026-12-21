import { resolveProcessForStep } from '@/mock/processConfig'

function normalizeIds(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const result = []
  list.forEach((raw) => {
    const id = String(raw || '').trim()
    if (!id || seen.has(id)) return
    seen.add(id)
    result.push(id)
  })
  return result
}

export function resolveDefaultOutputItemIds(step, process) {
  const fromStep = normalizeIds(step?.defaultOutputItemIds)
  if (fromStep.length) return fromStep
  if (Array.isArray(step?.defaultOutputs) && step.defaultOutputs.length) {
    return normalizeIds(step.defaultOutputs.map((row) => row.itemId || row.id))
  }
  const proc = process || resolveProcessForStep(step)
  return normalizeIds(proc?.defaultOutputItemIds)
}

export function assayItemCandidatesForStep(step, order) {
  const frozen = Array.isArray(step?.defaultOutputs) ? step.defaultOutputs : []
  const proc = resolveProcessForStep(step)
  const ids = resolveDefaultOutputItemIds(step, proc)
  if (ids.length) {
    return ids.map((itemId) => {
      const hit = frozen.find((row) => String(row.itemId || row.id || '') === itemId) || {}
      return {
        itemId,
        itemCode: hit.itemCode || hit.code || itemId,
        itemName: hit.itemName || hit.name || '',
        unit: hit.unit || order?.unit || '',
      }
    })
  }
  const fallbackId = String(order?.itemId || order?.productCode || '').trim()
  if (!fallbackId) return []
  return [
    {
      itemId: fallbackId,
      itemCode: order?.productCode || fallbackId,
      itemName: order?.productName || '',
      unit: order?.unit || '',
    },
  ]
}

export function recordAssayItemKey(record, task) {
  return String(record?.itemId || task?.itemId || record?.itemCode || task?.itemCode || '').trim()
}

export function assayItemLabel(candidate) {
  if (!candidate) return '—'
  const text = `${candidate.itemCode || ''} ${candidate.itemName || ''}`.trim()
  return text || candidate.itemId || '—'
}
