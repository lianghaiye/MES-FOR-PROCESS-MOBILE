/**
 * 交班能耗/停时填报：与 PC 同源 key i_doms_shift_energy_reports
 * 按天+班次+车间一条，覆盖更新；不挂槽次。
 */

const STORAGE_KEY = 'i_doms_shift_energy_reports'

export const SHIFT_OPTIONS = [
  { value: 'day', label: '白班' },
  { value: 'night', label: '夜班' },
]

export const SHIFT_LABEL = Object.fromEntries(SHIFT_OPTIONS.map((row) => [row.value, row.label]))

export const WORKSHOP_OPTIONS = [
  { value: 'acid_leach', label: '酸浸车间' },
  { value: 'water_leach', label: '水浸车间' },
  { value: 'evaporation', label: '蒸发浓缩' },
  { value: 'precip', label: '除杂沉锂' },
  { value: 'packaging', label: '成品包装' },
]

export const WORKSHOP_LABEL = Object.fromEntries(
  WORKSHOP_OPTIONS.map((row) => [row.value, row.label]),
)

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function todayText() {
  return nowText().slice(0, 10)
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function formatDate(d) {
  if (!d) return todayText()
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return todayText()
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function roundNumber(val, digits) {
  const n = Number(val)
  if (!Number.isFinite(n)) return 0
  const f = 10 ** digits
  return Math.round(n * f) / f
}

function readList() {
  try {
    let raw = null
    try {
      raw = uni.getStorageSync(STORAGE_KEY)
    } catch {
      /* ignore */
    }
    if (!raw && typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(STORAGE_KEY)
    }
    if (!raw) return []
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeList(list) {
  const text = JSON.stringify(list)
  try {
    uni.setStorageSync(STORAGE_KEY, text)
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, text)
    }
  } catch {
    /* ignore */
  }
}

function newId() {
  return `ser-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
}

function normalizeNum(val) {
  if (val === '' || val == null) return null
  const n = Number(val)
  return Number.isFinite(n) ? n : null
}

export function listShiftEnergyReports({ dateFrom, dateTo, workshop, shift } = {}) {
  let rows = readList()
  if (dateFrom) rows = rows.filter((row) => row.date >= dateFrom)
  if (dateTo) rows = rows.filter((row) => row.date <= dateTo)
  if (workshop) rows = rows.filter((row) => row.workshop === workshop)
  if (shift) rows = rows.filter((row) => row.shift === shift)
  return rows.sort((a, b) => {
    const d = String(b.date).localeCompare(String(a.date))
    if (d) return d
    if (a.shift !== b.shift) return a.shift === 'day' ? -1 : 1
    return String(a.workshop).localeCompare(String(b.workshop))
  })
}

export function getShiftEnergyReport(id) {
  return readList().find((row) => row.id === id) || null
}

export function findShiftEnergyReport(date, shift, workshop) {
  const d = formatDate(date)
  return (
    readList().find((row) => row.date === d && row.shift === shift && row.workshop === workshop) ||
    null
  )
}

export function buildShiftEnergySeed(today = todayText()) {
  const day = new Date(`${today}T00:00:00`)
  day.setDate(day.getDate() - 1)
  const yesterday = formatDate(day)
  return [
    {
      id: 'ser-seed-today-day-acid',
      date: today,
      shift: 'day',
      workshop: 'acid_leach',
      electricityKwh: 1860.5,
      steamTon: 12.4,
      downtimeHours: 0.5,
      downtimeReason: '酸浸泵短停',
      remark: '',
      reporter: '班长',
      createdAt: `${today} 08:10`,
      updatedAt: `${today} 19:40`,
      updatedBy: '班长',
      source: 'mobile',
    },
    {
      id: 'ser-seed-today-night-water',
      date: today,
      shift: 'night',
      workshop: 'water_leach',
      electricityKwh: 920,
      steamTon: 0,
      downtimeHours: 0,
      downtimeReason: '',
      remark: '本班无蒸汽',
      reporter: '班长',
      createdAt: `${today} 20:05`,
      updatedAt: `${today} 20:05`,
      updatedBy: '班长',
      source: 'mobile',
    },
    {
      id: 'ser-seed-yesterday-evap',
      date: yesterday,
      shift: 'day',
      workshop: 'evaporation',
      electricityKwh: 640,
      steamTon: 8.2,
      downtimeHours: 0,
      downtimeReason: '',
      remark: '',
      reporter: '班长',
      createdAt: `${yesterday} 19:20`,
      updatedAt: `${yesterday} 19:20`,
      updatedBy: '班长',
      source: 'mobile',
    },
  ]
}

export function ensureShiftEnergySeed() {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw) return readList()
  } catch {
    /* 首次写入演示数据 */
  }
  if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY)) return readList()
  const seed = buildShiftEnergySeed()
  writeList(seed)
  return seed
}

export function resetShiftEnergyDemo() {
  const seed = buildShiftEnergySeed()
  writeList(seed)
  return seed
}

export function saveShiftEnergyReport(payload, id, reporterName) {
  if (!payload?.date) throw new Error('请选择日期')
  const date = formatDate(payload.date)
  const shift = payload.shift
  const workshop = payload.workshop
  if (!SHIFT_LABEL[shift]) throw new Error('请选择班次')
  if (!WORKSHOP_LABEL[workshop]) throw new Error('请选择车间')

  const electricityKwh = normalizeNum(payload.electricityKwh)
  const steamTon = normalizeNum(payload.steamTon)
  const downtimeHours = normalizeNum(payload.downtimeHours)
  if (electricityKwh != null && electricityKwh < 0) throw new Error('用电量不能为负')
  if (steamTon != null && steamTon < 0) throw new Error('蒸汽用量不能为负')
  if (downtimeHours != null && downtimeHours < 0) throw new Error('故障停时不能为负')

  const hasEnergy = electricityKwh != null && electricityKwh > 0
  const hasSteam = steamTon != null && steamTon > 0
  const hasDown = downtimeHours != null && downtimeHours > 0
  if (!hasEnergy && !hasSteam && !hasDown) {
    throw new Error('请至少填写用电、蒸汽或故障停时中的一项')
  }

  const draft = {
    date,
    shift,
    workshop,
    electricityKwh: electricityKwh == null ? 0 : roundNumber(electricityKwh, 2),
    steamTon: steamTon == null ? 0 : roundNumber(steamTon, 3),
    downtimeHours: downtimeHours == null ? 0 : roundNumber(downtimeHours, 2),
    downtimeReason: String(payload.downtimeReason || '').trim(),
    remark: String(payload.remark || '').trim(),
  }

  const list = readList()
  const now = nowText()
  const operator = String(reporterName || '班长')

  if (id) {
    const idx = list.findIndex((row) => row.id === id)
    if (idx < 0) throw new Error('记录不存在')
    const conflict = list.find(
      (row) =>
        row.id !== id &&
        row.date === draft.date &&
        row.shift === draft.shift &&
        row.workshop === draft.workshop,
    )
    if (conflict) throw new Error('该日该班该车间已有填报')
    list[idx] = {
      ...list[idx],
      ...draft,
      updatedAt: now,
      updatedBy: operator,
    }
    writeList(list)
    return list[idx]
  }

  const existingIdx = list.findIndex(
    (row) => row.date === draft.date && row.shift === draft.shift && row.workshop === draft.workshop,
  )
  if (existingIdx >= 0) {
    list[existingIdx] = {
      ...list[existingIdx],
      ...draft,
      updatedAt: now,
      updatedBy: operator,
    }
    writeList(list)
    return list[existingIdx]
  }

  const row = {
    id: newId(),
    ...draft,
    reporter: operator,
    createdAt: now,
    updatedAt: now,
    updatedBy: operator,
    source: 'mobile',
  }
  list.unshift(row)
  writeList(list)
  return row
}

export function deleteShiftEnergyReport(id) {
  const list = readList()
  const next = list.filter((row) => row.id !== id)
  if (next.length === list.length) throw new Error('记录不存在')
  writeList(next)
}

export function defaultShiftByHour(hour = new Date().getHours()) {
  return hour >= 8 && hour < 20 ? 'day' : 'night'
}

export { todayText, formatDate }
