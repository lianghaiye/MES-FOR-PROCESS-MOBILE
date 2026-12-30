/**
 * 岗位交班：与 PC 同源 key i_doms_shift_post_handovers
 */

import { getUser } from '@/utils/auth'
import { listEmployees } from '@/mock/employees'
import {
  resolveShiftReportTemplate,
  templateEquipmentRunItems,
  templateHasWorkerSection,
  workerEnabledSections,
} from '@/utils/shiftReportTemplateBridge'
import {
  buildEquipmentRunRows,
  normalizeEquipmentRunRows,
  validateEquipmentRunRows,
} from '@/utils/shiftEquipmentRun'
import { getHandoverWorkCenter } from '@/utils/shiftHandoverBridge'

const STORAGE_KEY = 'i_doms_shift_post_handovers'
const FUNCTION_PARAM_KEY = 'i_doms_function_params'
const CENTER_WORKSHOP = {
  'wc-acid-1': 'acid_leach',
  'wc-acid-2': 'acid_leach',
  'wc-mvr': 'evaporation',
}

export const POST_HANDOVER_STATUS_LABEL = {
  draft: '草稿',
  submitted: '已提交',
  pending: '待接班',
  received: '已接班',
  rejected: '已退回',
}

function readJson(key) {
  try {
    let raw = null
    try {
      raw = uni.getStorageSync(key)
    } catch {
      /* ignore */
    }
    if (!raw && typeof localStorage !== 'undefined') raw = localStorage.getItem(key)
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return null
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
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, text)
  } catch {
    /* ignore */
  }
}

function readList() {
  const parsed = readJson(STORAGE_KEY)
  return Array.isArray(parsed) ? parsed : []
}

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function isPostHandoverReceiveEnabled() {
  return readJson(FUNCTION_PARAM_KEY)?.enablePostHandoverReceive === true
}

export function listIncomingCandidates() {
  return listEmployees().map((row) => row.name)
}

export function listShiftPostHandovers(filters = {}) {
  return readList()
    .filter((row) => {
      if (filters.date && row.date !== filters.date) return false
      if (filters.shift && row.shift !== filters.shift) return false
      if (filters.workCenterId && row.workCenterId !== filters.workCenterId) return false
      if (filters.position && row.position !== filters.position) return false
      if (filters.reporter && row.reporter !== filters.reporter) return false
      if (filters.status && row.status !== filters.status) return false
      return true
    })
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
}

export function getShiftPostHandover(id) {
  return readList().find((row) => row.id === id) || null
}

export function findOwnPostHandover({ date, shift, workCenterId, position, reporter }) {
  return (
    readList().find(
      (row) =>
        row.date === date &&
        row.shift === shift &&
        row.workCenterId === workCenterId &&
        row.position === position &&
        row.reporter === reporter,
    ) || null
  )
}

export function listSubmittedPostHandovers({ date, shift, workCenterId } = {}) {
  return listShiftPostHandovers({ date, shift, workCenterId }).filter(
    (row) => row.status && row.status !== 'draft' && row.status !== 'rejected',
  )
}

function lineOf(row, text) {
  const value = String(text || '').trim()
  if (!value) return ''
  return `【${row.position || '岗位'}】${row.reporter || '—'}：${value}`
}

export function buildPostHandoverPrefill(records = []) {
  const rows = records || []
  return {
    abnormalities: rows
      .map((row) => lineOf(row, row.textValues?.abnormalities || row.abnormalities))
      .filter(Boolean)
      .join('\n'),
    leftovers: rows.flatMap((row) =>
      (row.leftovers || [])
        .filter((item) => String(item.content || '').trim())
        .map((item) => ({
          id: `lo-post-${row.id}-${item.id || item.content}`,
          content: `【${row.position || '岗位'}】${item.content}`,
          owner: item.owner || row.reporter || '',
          dueText: item.dueText || '',
          status: 'open',
          carriedShifts: 0,
          sourcePostHandoverId: row.id,
        })),
    ),
  }
}

function resolveTemplate(row) {
  return resolveShiftReportTemplate({
    workshop: row.workshop || CENTER_WORKSHOP[row.workCenterId] || '',
    workCenterId: row.workCenterId,
  })
}

function validateSubmit(row, template) {
  const abnormalOn = workerEnabledSections(template).some(
    (sec) => sec.type === 'text' && sec.textKey === 'abnormalities',
  )
  if (abnormalOn && !String(row.textValues?.abnormalities || row.abnormalities || '').trim()) {
    throw new Error('请填写异常情况，无异常填「无」')
  }
  if (templateHasWorkerSection(template, 'equipment_run')) {
    const items = templateEquipmentRunItems(template, row.workCenterId)
    if (items.length) validateEquipmentRunRows(buildEquipmentRunRows(items, row.equipmentRows))
  }
}

export function saveShiftPostHandover(payload, id) {
  const user = getUser()
  const date = String(payload.date || '').trim()
  const shift = payload.shift === 'day' ? 'day' : 'night'
  const workCenterId = String(payload.workCenterId || '').trim()
  const position = String(payload.position || '').trim()
  const reporter = String(payload.reporter || user?.displayName || '').trim()
  if (!date) throw new Error('请选择日期')
  if (!workCenterId) throw new Error('请选择工作中心')
  if (!position) throw new Error('请选择岗位')
  if (!reporter) throw new Error('缺少填报人')

  const list = readList()
  const existed = id
    ? list.find((row) => row.id === id)
    : findOwnPostHandover({ date, shift, workCenterId, position, reporter })
  if (existed && existed.status !== 'draft' && existed.status !== 'rejected') {
    throw new Error('该岗位交班已提交，不能再改')
  }

  const center = getHandoverWorkCenter(workCenterId)
  const stamp = nowText()
  const draft = {
    date,
    shift,
    workCenterId,
    workCenterName: center?.name || payload.workCenterName || '',
    workshop: CENTER_WORKSHOP[workCenterId] || '',
    position,
    reporter,
    incomingBy: String(payload.incomingBy || '').trim(),
    conditionNote: String(payload.conditionNote || '').trim(),
    alarmNote: String(payload.alarmNote || '').trim(),
    permitNote: String(payload.permitNote || '').trim(),
    textValues: { ...(payload.textValues || {}) },
    leftovers: Array.isArray(payload.leftovers) ? payload.leftovers : [],
    equipmentRows: normalizeEquipmentRunRows(payload.equipmentRows),
    status: existed?.status === 'rejected' ? 'rejected' : 'draft',
    rejectReason: existed?.rejectReason || '',
    outgoingBy: existed?.outgoingBy || '',
    outgoingAt: existed?.outgoingAt || '',
    incomingAt: existed?.incomingAt || '',
    updatedAt: stamp,
    createdAt: existed?.createdAt || stamp,
  }

  if (existed) {
    Object.assign(existed, draft)
    writeList(list)
    return existed
  }
  const row = { id: `ph-${Date.now().toString(36)}`, ...draft }
  list.unshift(row)
  writeList(list)
  return row
}

export function submitShiftPostHandover(id) {
  const list = readList()
  const row = list.find((item) => item.id === id)
  if (!row) throw new Error('岗位交班不存在')
  if (row.status !== 'draft' && row.status !== 'rejected') throw new Error('当前状态不能提交')
  validateSubmit(row, resolveTemplate(row))
  const stamp = nowText()
  row.status = isPostHandoverReceiveEnabled() ? 'pending' : 'submitted'
  row.outgoingBy = row.reporter
  row.outgoingAt = stamp
  row.rejectReason = ''
  row.incomingAt = ''
  row.updatedAt = stamp
  writeList(list)
  return row
}

export function receiveShiftPostHandover(id, actorName) {
  if (!isPostHandoverReceiveEnabled()) throw new Error('当前未开启岗位交班接班确认')
  const list = readList()
  const row = list.find((item) => item.id === id)
  if (!row) throw new Error('岗位交班不存在')
  if (row.status !== 'pending') throw new Error('只有待接班的岗位交班可以确认')
  const actor = String(actorName || getUser()?.displayName || '').trim()
  if (row.incomingBy && actor && row.incomingBy !== actor) {
    throw new Error('只有指定接班人可以确认')
  }
  const stamp = nowText()
  row.status = 'received'
  row.incomingBy = row.incomingBy || actor
  row.incomingAt = stamp
  row.updatedAt = stamp
  writeList(list)
  return row
}

export function rejectShiftPostHandover(id, reason, actorName) {
  if (!isPostHandoverReceiveEnabled()) throw new Error('当前未开启岗位交班接班确认')
  const list = readList()
  const row = list.find((item) => item.id === id)
  if (!row) throw new Error('岗位交班不存在')
  if (row.status !== 'pending') throw new Error('只有待接班的岗位交班可以退回')
  const text = String(reason || '').trim()
  if (!text) throw new Error('请填写退回原因')
  const actor = String(actorName || getUser()?.displayName || '').trim()
  if (row.incomingBy && actor && row.incomingBy !== actor) {
    throw new Error('只有指定接班人可以退回')
  }
  row.status = 'rejected'
  row.rejectReason = text
  row.updatedAt = nowText()
  writeList(list)
  return row
}

export function canViewPostHandover(row, viewer = getUser() || {}) {
  if (!row) return false
  const name = String(viewer.displayName || viewer.name || '').trim()
  const positions = viewer.positions || []
  if (viewer.seeAll) return true
  if (name && (row.reporter === name || row.incomingBy === name)) return true
  if (!row.incomingBy && positions.includes(row.position) && row.status !== 'draft') return true
  if ((viewer.positions || []).includes('班长') || (viewer.positions || []).includes('班组长')) {
    return row.status !== 'draft'
  }
  return false
}

export function workerTextSections(template) {
  return workerEnabledSections(template).filter((sec) => sec.type === 'text' && sec.textKey)
}
