/**
 * 工序化验方案：对齐 Web `qcProcessConfig.resolveAssaySchemesForStep`。
 * 小程序演示另带默认检验项，便于现场录入页可用。
 */

export const PROCESS_GATE_RECORD = 'record'
export const PROCESS_GATE_HARD = 'hard'

export const PROCESS_ASSAY_TYPE_OPTIONS = [
  { value: 'feed_check', label: '投料前核对' },
  { value: 'in_process', label: '中控取样' },
  { value: 'release', label: '转序放行' },
]

/** 与 Web 工序主数据 qcConfigs 对齐（按工序名回落） */
export const PROCESS_ASSAY_DEFAULTS_BY_NAME = {
  过滤: [
    { id: 'pqc-filter-monitor', assayType: 'in_process', gateMode: 'record', allowMultiple: true },
    { id: 'pqc-filter-release', assayType: 'release', gateMode: 'hard', allowMultiple: true },
  ],
  压滤: [
    { id: 'pqc-press-release', assayType: 'release', gateMode: 'hard', allowMultiple: true },
  ],
  酸浸: [
    { id: 'pqc-acid-leach', assayType: 'in_process', gateMode: 'record', allowMultiple: true },
  ],
  一次净化: [
    { id: 'pqc-defluor', assayType: 'release', gateMode: 'hard', allowMultiple: true },
  ],
  二次净化: [
    { id: 'pqc-lp-pur2', assayType: 'release', gateMode: 'hard', allowMultiple: true },
  ],
  磷酸锂沉锂: [
    { id: 'pqc-lp-precip', assayType: 'release', gateMode: 'hard', allowMultiple: true },
  ],
  二次酸浸: [
    { id: 'pqc-al-leach2', assayType: 'in_process', gateMode: 'record', allowMultiple: true },
  ],
  一次洗涤: [
    { id: 'pqc-al-wash1', assayType: 'in_process', gateMode: 'record', allowMultiple: true },
  ],
  二次洗涤: [
    { id: 'pqc-al-wash2', assayType: 'release', gateMode: 'hard', allowMultiple: true },
  ],
  中和除铁铝: [
    { id: 'pqc-al-neut', assayType: 'in_process', gateMode: 'record', allowMultiple: true },
  ],
}

export function normalizeProcessGate(value) {
  return value === PROCESS_GATE_HARD ? PROCESS_GATE_HARD : PROCESS_GATE_RECORD
}

export function assayTypeLabel(assayType) {
  const hit = PROCESS_ASSAY_TYPE_OPTIONS.find((item) => item.value === assayType)
  if (hit) return hit.label
  const raw = String(assayType || '').trim()
  if (raw) return raw
  return '中控取样'
}

function resolveAssayTypeKey(partial = {}) {
  const raw = String(partial.assayType || '').trim()
  const allowed = PROCESS_ASSAY_TYPE_OPTIONS.map((item) => item.value)
  if (raw && allowed.includes(raw)) return raw
  if (raw.includes('投料') || raw.includes('核对') || raw === '投料前核对') return 'feed_check'
  if (raw.includes('放行') || raw.includes('转序') || raw === '转序放行') return 'release'
  if (raw.includes('中控') || raw.includes('取样') || raw === '中控取样') return 'in_process'
  const name = String(partial.name || '').trim()
  if (name.includes('投料') || name.includes('核对')) return 'feed_check'
  if (name.includes('放行') || name.includes('转序')) return 'release'
  return 'in_process'
}

function defaultItemsForAssayType(assayTypeKey) {
  if (assayTypeKey === 'release') {
    return [{ code: 'REL', name: '转序指标', unit: '', min: null, max: null }]
  }
  if (assayTypeKey === 'feed_check') {
    return [{ code: 'CHK', name: '核对指标', unit: '', min: null, max: null }]
  }
  return [{ code: 'IPC', name: '过程指标', unit: '', min: null, max: null }]
}

export function createProcessQcConfig(partial = {}) {
  const assayTypeKey = resolveAssayTypeKey(partial)
  const label = assayTypeLabel(assayTypeKey)
  const gateMode = normalizeProcessGate(
    partial.gateMode || (partial.hardGate ? PROCESS_GATE_HARD : PROCESS_GATE_RECORD),
  )
  const items =
    Array.isArray(partial.items) && partial.items.length
      ? partial.items.map((row) => ({ ...row }))
      : defaultItemsForAssayType(assayTypeKey)
  return {
    id: partial.id || `pqc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    enabled: partial.enabled === false ? false : true,
    name: partial.name || label,
    assayType: label,
    bizScope: partial.bizScope || '生产过程检',
    gateMode,
    hardGate: gateMode === PROCESS_GATE_HARD,
    allowMultiple: partial.allowMultiple === false ? false : true,
    remark: partial.remark || '',
    items,
  }
}

export function normalizeProcessQcConfigs(list) {
  if (!Array.isArray(list)) return []
  const seenIds = new Set()
  const result = []
  list.forEach((row) => {
    const item = createProcessQcConfig(row)
    if (!item.enabled) return
    if (seenIds.has(item.id)) {
      item.id = `pqc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    }
    seenIds.add(item.id)
    result.push(item)
  })
  return result
}

/**
 * 步骤已落非空快照用快照；空数组 / 未维护则回落工序默认。
 * （小程序路线种子曾误写 assaySchemes: []，空数组也回落，避免演示缺化验）
 */
export function resolveAssaySchemesForStep(step, process) {
  if (Array.isArray(step?.assaySchemes) && step.assaySchemes.length > 0) {
    return normalizeProcessQcConfigs(step.assaySchemes)
  }
  const fromProcess = process?.qcConfigs
  if (Array.isArray(fromProcess) && fromProcess.length) {
    return normalizeProcessQcConfigs(fromProcess)
  }
  const name = String(step?.processName || step?.name || '').trim()
  return normalizeProcessQcConfigs(PROCESS_ASSAY_DEFAULTS_BY_NAME[name] || [])
}

export function isAssaySchemeHardGate(scheme) {
  if (!scheme) return false
  return normalizeProcessGate(scheme.gateMode) === PROCESS_GATE_HARD || Boolean(scheme.hardGate)
}

/** 步骤当前可用的过程化验方案（含工序名回落） */
export function stepAssaySchemes(step, process = null) {
  return resolveAssaySchemesForStep(step, process)
}

/** 把回落后的方案写回步骤，便于本地缓存与后续查找 */
export function ensureStepAssaySchemes(step, process = null) {
  if (!step) return []
  const schemes = resolveAssaySchemesForStep(step, process)
  if (
    schemes.length &&
    (!Array.isArray(step.assaySchemes) || step.assaySchemes.length === 0)
  ) {
    step.assaySchemes = schemes
    if (!step.processName) step.processName = step.name
    if (schemes.some((row) => row.hardGate) && step.releaseMode !== 'hard') {
      step.releaseMode = 'hard'
    }
  }
  return Array.isArray(step.assaySchemes) ? step.assaySchemes : schemes
}
