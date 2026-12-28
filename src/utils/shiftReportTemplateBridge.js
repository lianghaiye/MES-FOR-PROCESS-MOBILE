/**
 * 交班模板：与 PC 同源 key i_doms_shift_report_templates
 * 填报页只显示模板已开启的区块。
 */

const STORAGE_KEY = 'i_doms_shift_report_templates'

const CENTER_WORKSHOP = {
  'wc-acid-1': 'acid_leach',
  'wc-acid-2': 'acid_leach',
  'wc-mvr': 'evaporation',
}

const HANDOVER_SECTION_TYPES = [
  'running_orders',
  'pending_qc',
  'pending_outputs',
  'process_params',
  'tank_levels',
  'check_issues',
  'condition_note',
  'alarm_note',
  'permit_note',
  'leftovers',
  'handover_flow',
]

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
    { type: 'text', textKey: 'remark', title: '备注', enabled: true },
    ...HANDOVER_SECTION_TYPES.map((type) => ({ type, enabled: true })),
  ]
}

function migrate(list) {
  return (list || []).map((tpl) => {
    const sections = Array.isArray(tpl.sections) ? [...tpl.sections] : []
    const types = new Set(sections.map((sec) => sec?.type).filter(Boolean))
    HANDOVER_SECTION_TYPES.forEach((type) => {
      if (!types.has(type)) sections.push({ type, enabled: true })
    })
    return { ...tpl, sections }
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

export function templateHasSection(template, type) {
  if (!template) return true
  return (template.sections || []).some((sec) => sec && sec.type === type && sec.enabled !== false)
}

export function enabledTextSections(template) {
  return (template?.sections || []).filter(
    (sec) => sec && sec.type === 'text' && sec.enabled !== false && sec.textKey,
  )
}
