/**
 * 交班模板：与 PC 同源 key i_doms_shift_report_templates
 * 填报页只显示模板已开启的区块。
 */

import { defaultEquipmentRunItems } from '@/utils/shiftEquipmentRun'

const STORAGE_KEY = 'i_doms_shift_report_templates'

const CENTER_WORKSHOP = {
  'wc-acid-1': 'acid_leach',
  'wc-acid-2': 'acid_leach',
  'wc-mvr': 'evaporation',
}

const RETIRED_SECTION_TYPES = [
  'running_orders',
  'tank_levels',
  'condition_note',
  'alarm_note',
  'permit_note',
]

const HANDOVER_SECTION_TYPES = [
  'pending_outputs',
  'process_params',
  'check_issues',
  'leftovers',
  'equipment_run',
  'handover_flow',
]

function isRetiredSection(sec) {
  if (RETIRED_SECTION_TYPES.includes(sec?.type)) return true
  if (sec?.type === 'pending_qc') return true
  return sec?.type === 'text' && sec?.textKey === 'remark'
}

function mergeAssaySections(sections = []) {
  const list = (Array.isArray(sections) ? sections : []).map((sec) => ({ ...sec }))
  const assayIdx = list.findIndex((sec) => sec?.type === 'assay_summary')
  const pendingIdx = list.findIndex((sec) => sec?.type === 'pending_qc')
  if (pendingIdx < 0) return list.filter((sec) => sec?.type !== 'pending_qc')
  const pending = list[pendingIdx]
  if (assayIdx < 0) {
    list[pendingIdx] = {
      ...pending,
      type: 'assay_summary',
      title: !pending.title || pending.title === '待质检' ? '化验' : pending.title,
    }
    return list.filter((sec) => sec?.type !== 'pending_qc')
  }
  const assay = list[assayIdx]
  const merged = {
    ...assay,
    enabled: assay.enabled !== false || pending.enabled !== false,
    workerEnabled: assay.workerEnabled === true || pending.workerEnabled === true,
  }
  if (pendingIdx < assayIdx) {
    list[pendingIdx] = merged
    list.splice(assayIdx, 1)
  } else {
    list[assayIdx] = merged
    list.splice(pendingIdx, 1)
  }
  return list.filter((sec) => sec?.type !== 'pending_qc')
}

function readRaw() {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw) return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    /* ignore */
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }
  return null
}

function defaultSections() {
  return [
    { type: 'attendance', enabled: true },
    { type: 'feed_summary', enabled: true },
    { type: 'output_summary', enabled: true },
    { type: 'assay_summary', enabled: true },
    { type: 'energy', enabled: true },
    { type: 'text', textKey: 'abnormalities', title: '异常情况', enabled: true },
    ...HANDOVER_SECTION_TYPES.map((type) => ({ type, enabled: true })),
  ]
}

function defaultWorkerEnabled(type, textKey) {
  if (['leftovers', 'equipment_run'].includes(type)) return true
  if (type === 'text' && textKey === 'abnormalities') return true
  return false
}

function migrate(list) {
  return (list || []).map((tpl) => {
    const sections = mergeAssaySections(
      (Array.isArray(tpl.sections) ? [...tpl.sections] : []).filter(
        (sec) =>
          !RETIRED_SECTION_TYPES.includes(sec?.type) &&
          !(sec?.type === 'text' && sec?.textKey === 'remark'),
      ),
    )
    const types = new Set(sections.map((sec) => sec?.type).filter(Boolean))
    HANDOVER_SECTION_TYPES.forEach((type) => {
      if (!types.has(type)) sections.push({ type, enabled: true })
    })
    const items = Array.isArray(tpl.equipmentRunItems) ? tpl.equipmentRunItems : []
    return {
      ...tpl,
      equipmentRunItems: items.length ? items : defaultEquipmentRunItems(tpl.workshop),
      sections: sections.map((sec) => ({
        ...sec,
        workerEnabled:
          sec.workerEnabled == null ? defaultWorkerEnabled(sec.type, sec.textKey) : sec.workerEnabled,
      })),
    }
  })
}

export function listShiftReportTemplates() {
  const list = readRaw()
  if (Array.isArray(list) && list.length) return migrate(list)
  return [{ id: 'tpl-generic', workshop: '', sections: defaultSections() }]
}

export function resolveShiftReportTemplate({ templateId, workshop, workCenterId } = {}) {
  const list = listShiftReportTemplates()
  if (templateId) {
    const hit = list.find((row) => row.id === templateId)
    if (hit) return hit
  }
  const shop = workshop || CENTER_WORKSHOP[workCenterId] || ''
  if (shop) {
    const hit = list.find((row) => row.workshop === shop)
    if (hit) return hit
  }
  return list.find((row) => !row.workshop) || list[0] || null
}

export function enabledSections(template) {
  return (template?.sections || []).filter(
    (sec) => sec && sec.enabled !== false && !isRetiredSection(sec),
  )
}

export function templateHasSection(template, type) {
  if (!template) return true
  return enabledSections(template).some((sec) => sec.type === type)
}

export function enabledTextSections(template) {
  return (template?.sections || []).filter(
    (sec) => sec && sec.type === 'text' && sec.enabled !== false && sec.textKey,
  )
}

export function workerEnabledSections(template) {
  return (template?.sections || []).filter(
    (sec) => sec && sec.workerEnabled === true && !isRetiredSection(sec),
  )
}

export function templateHasWorkerSection(template, type) {
  if (!template) return defaultWorkerEnabled(type)
  return workerEnabledSections(template).some((sec) => sec.type === type)
}

export function workerTextSections(template) {
  return workerEnabledSections(template).filter((sec) => sec.type === 'text' && sec.textKey)
}

export function templateEquipmentRunItems(template, workCenterId) {
  const items =
    Array.isArray(template?.equipmentRunItems) && template.equipmentRunItems.length
      ? template.equipmentRunItems
      : defaultEquipmentRunItems(template?.workshop)
  if (!workCenterId) return items
  return items.filter((item) => !item.workCenterId || item.workCenterId === workCenterId)
}
