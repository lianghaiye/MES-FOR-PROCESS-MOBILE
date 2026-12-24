import { resolveProcessForStep } from '@/mock/processConfig'
import { PROCESS_ASSAY_ITEMS, PROCESS_MATERIALS } from '@/mock/processMaterialCatalog'
import { getProductMaterialById, loadProductMaterialItems } from '@/mock/productMaterialInfo'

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

export function isFeedCheckAssay(schemeOrType) {
  const raw =
    typeof schemeOrType === 'string'
      ? schemeOrType
      : schemeOrType?.assayType || schemeOrType?.name || ''
  const text = String(raw || '').trim()
  return text === 'feed_check' || text.includes('投料前') || text.includes('投料核对')
}

function snapshotFeedCandidate(itemId, order, hit = {}) {
  return {
    itemId,
    itemCode: hit.itemCode || hit.code || itemId,
    itemName: hit.itemName || hit.name || '',
    unit: hit.unit || order?.unit || '',
  }
}

/** 本步投料物料：计划投料行 + 本步已过账投料 */
export function feedItemCandidatesForStep(order, step) {
  const stepNo = Number(step?.stepNo)
  const seen = new Set()
  const result = []
  const push = (itemId, hit) => {
    const id = String(itemId || '').trim()
    if (!id || seen.has(id)) return
    seen.add(id)
    result.push(snapshotFeedCandidate(id, order, hit))
  }
  const planned = order?.feedLines || order?.theoreticalFeeds || []
  planned.forEach((line) => {
    if (stepNo > 0 && Number(line.stepNo) === stepNo) push(line.itemId, line)
  })
  if (!result.length) {
    planned.forEach((line) => {
      if (!(Number(line.stepNo) > 0)) push(line.itemId, line)
    })
  }
  ;(order?.feeds || []).forEach((feed) => {
    if (stepNo > 0 && Number(feed.stepNo) === stepNo) push(feed.itemId, feed)
  })
  return result
}

export function assayItemCandidatesForStep(step, order, scheme) {
  if (isFeedCheckAssay(scheme)) {
    return feedItemCandidatesForStep(order, step)
  }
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

function catalogHit(row) {
  if (!row) return null
  return {
    itemId: row.id || row.itemId,
    itemCode: row.code || row.id || row.itemId,
    itemName: row.name || '',
    unit: row.unit || '',
  }
}

function findCatalogRow(itemId) {
  const id = String(itemId || '').trim()
  if (!id) return null
  const master = getProductMaterialById(id) || loadProductMaterialItems().find((row) => row.code === id)
  if (master) return master
  return (
    PROCESS_ASSAY_ITEMS.find((row) => row.id === id || row.code === id) ||
    PROCESS_MATERIALS.find((row) => row.id === id || row.code === id) ||
    null
  )
}

export function resolveAssayCatalogItem(itemId) {
  return catalogHit(findCatalogRow(itemId))
}

export function searchAssayCatalogItems(keyword = '') {
  const seen = new Set()
  const rows = []
  const push = (row) => {
    const id = String(row?.id || row?.itemId || '').trim()
    if (!id || seen.has(id)) return
    seen.add(id)
    rows.push({
      id,
      code: row.code || id,
      name: row.name || '',
      spec: row.spec || '',
      itemType: row.itemType || '',
    })
  }
  loadProductMaterialItems().forEach(push)
  PROCESS_ASSAY_ITEMS.forEach(push)
  PROCESS_MATERIALS.forEach(push)
  const kw = String(keyword || '').trim().toLowerCase()
  if (!kw) return rows
  return rows.filter((item) =>
    [item.name, item.code, item.spec].join(' ').toLowerCase().includes(kw),
  )
}
