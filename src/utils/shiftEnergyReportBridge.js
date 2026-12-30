/**
 * 班组交班：与 PC 同源 key i_doms_shift_energy_reports
 * 按天+班次+工作中心一条。记账与交接确认在同一张单上。
 */

import {
  collectHandoverFacts,
  listHandoverWorkCenters,
  getHandoverWorkCenter,
} from '@/utils/shiftHandoverBridge'
import {
  resolveShiftReportTemplate,
  templateEquipmentRunItems,
  templateHasSection,
} from '@/utils/shiftReportTemplateBridge'
import {
  buildEquipmentRunRows,
  normalizeEquipmentRunRows,
  validateEquipmentRunRows,
} from '@/utils/shiftEquipmentRun'

const STORAGE_KEY = 'i_doms_shift_energy_reports'

export const SHIFT_REPORT_STATUS_LABEL = {
  draft: '草稿',
  pending: '待接班',
  received: '已接班',
  rejected: '已退回',
}

const CENTER_WORKSHOP = {
  'wc-acid-1': 'acid_leach',
  'wc-acid-2': 'acid_leach',
  'wc-mvr': 'evaporation',
}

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

function normalizeRow(row = {}) {
  const workCenterId = row.workCenterId || ''
  const center = workCenterId ? getHandoverWorkCenter(workCenterId) : null
  return {
    ...row,
    workCenterId,
    workCenterName: row.workCenterName || center?.name || '',
    workshop: row.workshop || CENTER_WORKSHOP[workCenterId] || '',
    status: SHIFT_REPORT_STATUS_LABEL[row.status] ? row.status : 'draft',
    conditionNote: row.conditionNote || '',
    alarmNote: row.alarmNote || '',
    permitNote: row.permitNote || '',
    leftovers: Array.isArray(row.leftovers) ? row.leftovers : [],
    equipmentRows: Array.isArray(row.equipmentRows) ? normalizeEquipmentRunRows(row.equipmentRows) : [],
    facts: row.facts && typeof row.facts === 'object' ? row.facts : {},
    rejectReason: row.rejectReason || '',
    outgoingBy: row.outgoingBy || '',
    outgoingAt: row.outgoingAt || '',
    incomingBy: row.incomingBy || '',
    incomingAt: row.incomingAt || '',
  }
}

export function listShiftEnergyReports({ dateFrom, dateTo, workshop, workCenterId, shift, status } = {}) {
  let rows = readList().map(normalizeRow)
  if (dateFrom) rows = rows.filter((row) => row.date >= dateFrom)
  if (dateTo) rows = rows.filter((row) => row.date <= dateTo)
  if (workCenterId) rows = rows.filter((row) => row.workCenterId === workCenterId)
  if (workshop) rows = rows.filter((row) => row.workshop === workshop)
  if (shift) rows = rows.filter((row) => row.shift === shift)
  if (status) rows = rows.filter((row) => row.status === status)
  return rows.sort((a, b) => {
    const d = String(b.date).localeCompare(String(a.date))
    if (d) return d
    if (a.shift !== b.shift) return a.shift === 'day' ? -1 : 1
    return String(a.workshop).localeCompare(String(b.workshop))
  })
}

export function getShiftEnergyReport(id) {
  const row = readList().find((item) => item.id === id)
  return row ? normalizeRow(row) : null
}

export function findShiftEnergyReport(date, shift, workCenterId, workshop) {
  const d = formatDate(date)
  return (
    readList()
      .map(normalizeRow)
      .find((row) => {
        if (row.date !== d || row.shift !== shift) return false
        if (workCenterId) return row.workCenterId === workCenterId
        if (workshop) return row.workshop === workshop
        return false
      }) || null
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

function assertEditable(row) {
  if (!row) throw new Error('记录不存在')
  if (row.status !== 'draft' && row.status !== 'rejected') {
    throw new Error('只有草稿或已退回的班组交班可以修改')
  }
}

function previousShiftSlot(date, shift) {
  if (shift === 'night') return { date, shift: 'day' }
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() - 1)
  return { date: formatDate(d), shift: 'night' }
}

function carryOpenLeftovers(workCenterId, date, shift) {
  const prev = previousShiftSlot(date, shift)
  const prevDoc = findShiftEnergyReport(prev.date, prev.shift, workCenterId)
  if (!prevDoc || prevDoc.status !== 'received') return []
  return (prevDoc.leftovers || [])
    .filter((row) => row.status !== 'closed')
    .map((row) => ({
      id: `lo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      content: row.content,
      owner: row.owner || '',
      dueText: row.dueText || '',
      status: 'open',
      carriedFromId: row.id,
      carriedShifts: (Number(row.carriedShifts) || 0) + 1,
      closedAt: '',
      closedBy: '',
    }))
}

export function buildEmptyShiftReportForm(workCenterId = 'wc-acid-1') {
  const date = todayText()
  const shift = defaultShiftByHour()
  return {
    date,
    shift,
    workCenterId,
    leftovers: templateHasSection(resolveShiftReportTemplate({ workCenterId }), 'leftovers')
      ? carryOpenLeftovers(workCenterId, date, shift)
      : [],
    facts: collectHandoverFacts(date, shift, workCenterId),
    conditionNote: '',
    alarmNote: '',
    permitNote: '',
    equipmentRows: templateHasSection(resolveShiftReportTemplate({ workCenterId }), 'equipment_run')
      ? buildEquipmentRunRows(
          templateEquipmentRunItems(resolveShiftReportTemplate({ workCenterId }), workCenterId),
        )
      : [],
  }
}

export function saveShiftEnergyReport(payload, id, reporterName) {
  if (!payload?.date) throw new Error('请选择日期')
  const date = formatDate(payload.date)
  const shift = payload.shift
  const workCenterId = String(payload.workCenterId || '').trim()
  const center = getHandoverWorkCenter(workCenterId)
  if (!SHIFT_LABEL[shift]) throw new Error('请选择班次')
  if (!center) throw new Error('请选择工作中心')

  const electricityKwh = normalizeNum(payload.electricityKwh)
  const steamTon = normalizeNum(payload.steamTon)
  const downtimeHours = normalizeNum(payload.downtimeHours)
  if (electricityKwh != null && electricityKwh < 0) throw new Error('用电量不能为负')
  if (steamTon != null && steamTon < 0) throw new Error('蒸汽用量不能为负')
  if (downtimeHours != null && downtimeHours < 0) throw new Error('故障停时不能为负')

  const leftovers = (payload.leftovers || [])
    .map((row) => ({
      id: row.id || `lo-${Date.now().toString(36)}`,
      content: String(row.content || '').trim(),
      owner: String(row.owner || '').trim(),
      dueText: String(row.dueText || '').trim(),
      status: row.status === 'closed' ? 'closed' : 'open',
      carriedFromId: row.carriedFromId || '',
      carriedShifts: Number(row.carriedShifts) || 0,
      closedAt: row.closedAt || '',
      closedBy: row.closedBy || '',
    }))
    .filter((row) => row.content)

  const hasEnergy = electricityKwh != null && electricityKwh > 0
  const hasSteam = steamTon != null && steamTon > 0
  const hasDown = downtimeHours != null && downtimeHours > 0
  const hasHandover = Boolean(
    String(payload.conditionNote || '').trim() ||
      String(payload.alarmNote || '').trim() ||
      String(payload.permitNote || '').trim() ||
      leftovers.length ||
      (Array.isArray(payload.equipmentRows) &&
        payload.equipmentRows.some((row) =>
          ['pressPlates', 'unloadPlates', 'feedM3', 'evaporateM3', 'startAt'].some(
            (key) => row[key] !== null && row[key] !== undefined && row[key] !== '',
          ),
        )),
  )
  if (!hasEnergy && !hasSteam && !hasDown && !hasHandover) {
    throw new Error('请至少填写能耗、停时、工况或遗留事项中的一项')
  }

  const draft = {
    date,
    shift,
    workCenterId,
    workCenterName: center.name,
    workshop: payload.workshop || CENTER_WORKSHOP[workCenterId] || '',
    templateId:
      payload.templateId ||
      resolveShiftReportTemplate({
        workshop: payload.workshop || CENTER_WORKSHOP[workCenterId] || '',
        workCenterId,
      })?.id ||
      '',
    electricityKwh: electricityKwh == null ? 0 : roundNumber(electricityKwh, 2),
    steamTon: steamTon == null ? 0 : roundNumber(steamTon, 3),
    downtimeHours: downtimeHours == null ? 0 : roundNumber(downtimeHours, 2),
    downtimeReason: String(payload.downtimeReason || '').trim(),
    remark: String(payload.textValues?.remark ?? payload.remark ?? '').trim(),
    textValues: {
      abnormalities: String(payload.textValues?.abnormalities ?? payload.abnormalities ?? '').trim(),
      remark: String(payload.textValues?.remark ?? payload.remark ?? '').trim(),
    },
    conditionNote: String(payload.conditionNote || '').trim(),
    alarmNote: String(payload.alarmNote || '').trim(),
    permitNote: String(payload.permitNote || '').trim(),
    leftovers,
    equipmentRows: normalizeEquipmentRunRows(
      Array.isArray(payload.equipmentRows)
        ? payload.equipmentRows
        : buildEquipmentRunRows(
            templateEquipmentRunItems(resolveShiftReportTemplate({ workCenterId }), workCenterId),
          ),
    ),
    facts: payload.facts || collectHandoverFacts(date, shift, workCenterId),
    feedRows: Array.isArray(payload.feedRows) ? payload.feedRows : undefined,
    outputRows: Array.isArray(payload.outputRows) ? payload.outputRows : undefined,
    assayRows: Array.isArray(payload.assayRows) ? payload.assayRows : undefined,
  }

  const list = readList()
  const now = nowText()
  const operator = String(reporterName || '班长')

  if (id) {
    const idx = list.findIndex((row) => row.id === id)
    if (idx < 0) throw new Error('记录不存在')
    assertEditable(normalizeRow(list[idx]))
    const conflict = list.find(
      (row) =>
        row.id !== id &&
        row.date === draft.date &&
        row.shift === draft.shift &&
        (row.workCenterId || '') === draft.workCenterId,
    )
    if (conflict) throw new Error('该日该班该工作中心已有填报')
    list[idx] = {
      ...list[idx],
      ...draft,
      feedRows: draft.feedRows || list[idx].feedRows,
      outputRows: draft.outputRows || list[idx].outputRows,
      assayRows: draft.assayRows || list[idx].assayRows,
      status: list[idx].status || 'draft',
      updatedAt: now,
      updatedBy: operator,
    }
    writeList(list)
    return normalizeRow(list[idx])
  }

  const existingIdx = list.findIndex(
    (row) =>
      row.date === draft.date &&
      row.shift === draft.shift &&
      (row.workCenterId || '') === draft.workCenterId,
  )
  if (existingIdx >= 0) {
    assertEditable(normalizeRow(list[existingIdx]))
    list[existingIdx] = {
      ...list[existingIdx],
      ...draft,
      status: list[existingIdx].status || 'draft',
      updatedAt: now,
      updatedBy: operator,
    }
    writeList(list)
    return normalizeRow(list[existingIdx])
  }

  const row = {
    id: newId(),
    ...draft,
    leftovers: Array.isArray(payload.leftovers)
      ? leftovers
      : carryOpenLeftovers(workCenterId, date, shift),
    status: 'draft',
    rejectReason: '',
    outgoingBy: '',
    outgoingAt: '',
    incomingBy: '',
    incomingAt: '',
    reporter: operator,
    createdAt: now,
    updatedAt: now,
    updatedBy: operator,
    source: 'mobile',
  }
  list.unshift(row)
  writeList(list)
  return normalizeRow(row)
}

function mutate(id, fn) {
  const list = readList()
  const idx = list.findIndex((row) => row.id === id)
  if (idx < 0) throw new Error('记录不存在')
  const row = normalizeRow(list[idx])
  fn(row)
  list[idx] = row
  writeList(list)
  return row
}

export function submitShiftEnergyReport(id) {
  return mutate(id, (row) => {
    assertEditable(row)
    const template = resolveShiftReportTemplate(row)
    if (!templateHasSection(template, 'handover_flow')) {
      throw new Error('当前交班模板未开启交班流程')
    }
    const abnormalOn = (template?.sections || []).some(
      (sec) => sec && sec.enabled !== false && sec.type === 'text' && sec.textKey === 'abnormalities',
    )
    if (abnormalOn && !String(row.textValues?.abnormalities ?? row.abnormalities ?? '').trim()) {
      throw new Error('请填写异常情况，无异常填「无」')
    }
    if (templateHasSection(template, 'equipment_run')) {
      const items = templateEquipmentRunItems(template, row.workCenterId)
      if (items.length) validateEquipmentRunRows(buildEquipmentRunRows(items, row.equipmentRows))
    }
    row.facts = collectHandoverFacts(row.date, row.shift, row.workCenterId)
    row.status = 'pending'
    row.rejectReason = ''
    row.outgoingBy = row.reporter || '班长'
    row.outgoingAt = nowText()
    row.updatedAt = row.outgoingAt
    row.updatedBy = row.outgoingBy
  })
}

export function receiveShiftEnergyReport(id) {
  return mutate(id, (row) => {
    if (row.status !== 'pending') throw new Error('只有待接班可以确认接班')
    row.status = 'received'
    row.incomingBy = '现场'
    row.incomingAt = nowText()
    row.updatedAt = row.incomingAt
    row.updatedBy = row.incomingBy
  })
}

export function rejectShiftEnergyReport(id, reason) {
  const text = String(reason || '').trim()
  if (!text) throw new Error('请填写退回原因')
  return mutate(id, (row) => {
    if (row.status !== 'pending') throw new Error('只有待接班可以退回')
    row.status = 'rejected'
    row.rejectReason = text
    row.incomingBy = '现场'
    row.incomingAt = nowText()
    row.updatedAt = row.incomingAt
    row.updatedBy = row.incomingBy
  })
}

export function closeShiftReportLeftover(id, leftoverId) {
  return mutate(id, (row) => {
    if (row.status !== 'received') throw new Error('接班确认后才能关闭遗留事项')
    const item = (row.leftovers || []).find((entry) => entry.id === leftoverId)
    if (!item) throw new Error('遗留事项不存在')
    item.status = 'closed'
    item.closedAt = nowText()
    item.closedBy = '现场'
    row.updatedAt = item.closedAt
    row.updatedBy = item.closedBy
  })
}

export function deleteShiftEnergyReport(id) {
  const row = getShiftEnergyReport(id)
  assertEditable(row)
  writeList(readList().filter((item) => item.id !== id))
}

export { listHandoverWorkCenters, collectHandoverFacts }

export function defaultShiftByHour(hour = new Date().getHours()) {
  return hour >= 8 && hour < 20 ? 'day' : 'night'
}

export { todayText, formatDate }
