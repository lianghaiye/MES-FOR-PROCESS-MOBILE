/** 交班设备运行：与 Web 同一套。压滤机记压板/卸板，蒸发器记处理原液、蒸发量、开机时间。 */

export const EQUIPMENT_RUN_KIND = {
  FILTER_PRESS: 'filter_press',
  EVAPORATOR: 'evaporator',
}

export const EQUIPMENT_RUN_METRICS = {
  filter_press: [
    { key: 'pressPlates', label: '压板', unit: '板', numeric: true },
    { key: 'unloadPlates', label: '卸板', unit: '板', numeric: true },
  ],
  evaporator: [
    { key: 'feedM3', label: '处理原液', unit: 'm³', numeric: true },
    { key: 'evaporateM3', label: '蒸发', unit: 'm³', numeric: true },
    { key: 'startAt', label: '开机', unit: '', numeric: false },
  ],
}

export const DEFAULT_FILTER_PRESS_DEVICES = [1, 2, 3, 4, 5, 6, 11, 15].map((no) => ({
  deviceId: `eq-fp-${no}`,
  deviceCode: `EQ-FP-${String(no).padStart(2, '0')}`,
  deviceName: `${no}号压滤机`,
  metricKind: EQUIPMENT_RUN_KIND.FILTER_PRESS,
  workCenterId: 'wc-acid-1',
}))

export const DEFAULT_EVAPORATOR_DEVICES = [
  {
    deviceId: 'eq-mvr-25',
    deviceCode: 'EQ-MVR-25',
    deviceName: '25吨蒸发器',
    metricKind: EQUIPMENT_RUN_KIND.EVAPORATOR,
    workCenterId: 'wc-mvr',
  },
]

export function defaultEquipmentRunItems(workshop) {
  if (workshop === 'acid_leach') return DEFAULT_FILTER_PRESS_DEVICES.map((row) => ({ ...row }))
  if (workshop === 'evaporation') return DEFAULT_EVAPORATOR_DEVICES.map((row) => ({ ...row }))
  return [...DEFAULT_FILTER_PRESS_DEVICES, ...DEFAULT_EVAPORATOR_DEVICES].map((row) => ({ ...row }))
}

export function metricsOfKind(kind) {
  return EQUIPMENT_RUN_METRICS[kind] || EQUIPMENT_RUN_METRICS.filter_press
}

export function emptyEquipmentRunRow(item) {
  const row = {
    deviceId: item.deviceId,
    deviceCode: item.deviceCode || '',
    deviceName: item.deviceName || '',
    metricKind: item.metricKind || EQUIPMENT_RUN_KIND.FILTER_PRESS,
    sourcePostHandoverId: '',
    sourceReporter: '',
  }
  metricsOfKind(row.metricKind).forEach((metric) => {
    row[metric.key] = metric.numeric ? null : ''
  })
  return row
}

export function buildEquipmentRunRows(items = [], existed = []) {
  const prev = new Map((existed || []).map((row) => [row.deviceId, row]))
  return (items || []).map((item) => {
    const hit = prev.get(item.deviceId)
    return hit ? { ...emptyEquipmentRunRow(item), ...hit, deviceName: item.deviceName } : emptyEquipmentRunRow(item)
  })
}

function filled(value, numeric) {
  if (numeric) return value !== null && value !== undefined && value !== ''
  return String(value || '').trim() !== ''
}

export function equipmentRunRowComplete(row) {
  return metricsOfKind(row.metricKind).every((metric) => filled(row[metric.key], metric.numeric))
}

export function normalizeEquipmentRunRows(rows = []) {
  return (rows || []).map((row) => {
    const next = emptyEquipmentRunRow(row)
    metricsOfKind(next.metricKind).forEach((metric) => {
      if (metric.numeric) {
        if (row[metric.key] === null || row[metric.key] === undefined || row[metric.key] === '') {
          next[metric.key] = null
        } else {
          const n = Number(row[metric.key])
          next[metric.key] = Number.isFinite(n) ? n : null
        }
      } else {
        next[metric.key] = String(row[metric.key] || '').trim()
      }
    })
    next.sourcePostHandoverId = row.sourcePostHandoverId || ''
    next.sourceReporter = row.sourceReporter || ''
    return next
  })
}

export function validateEquipmentRunRows(rows = []) {
  if (!rows.length) throw new Error('请配置设备运行的设备')
  const miss = rows.find((row) => !equipmentRunRowComplete(row))
  if (miss) throw new Error(`请填写${miss.deviceName || '设备'}的运行记录，没有则填 0`)
}

export function formatEquipmentRunLine(row) {
  const bits = metricsOfKind(row.metricKind).map((metric) => {
    const val = row[metric.key]
    const text = val === null || val === undefined || val === '' ? '—' : val
    return `${metric.label}${text}${metric.unit || ''}`
  })
  return `${row.deviceName || '设备'} ${bits.join(' ')}`
}

export function mergeEquipmentRunFromPosts(baseRows, postRecords = []) {
  const next = (baseRows || []).map((row) => ({ ...row }))
  const index = new Map(next.map((row, i) => [row.deviceId, i]))
  ;(postRecords || []).forEach((post) => {
    ;(post.equipmentRows || []).forEach((src) => {
      if (!equipmentRunRowComplete(src)) return
      const i = index.get(src.deviceId)
      if (i == null) return
      next[i] = {
        ...next[i],
        ...normalizeEquipmentRunRows([src])[0],
        sourcePostHandoverId: post.id,
        sourceReporter: post.reporter || '',
      }
    })
  })
  return next
}

export function equipmentRowFilled(row) {
  return ['pressPlates', 'unloadPlates', 'feedM3', 'evaporateM3', 'startAt'].some(
    (key) => row[key] !== null && row[key] !== undefined && row[key] !== '',
  )
}
