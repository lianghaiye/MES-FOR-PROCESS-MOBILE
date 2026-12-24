/**
 * 交接班：与 PC 同源 key i_doms_shift_handovers
 * 规则与 Web 同一套：交班提交、接班确认、退回、遗留滚动。
 */

import { getUser } from '@/utils/auth'
import { listAllOrders } from '@/store/batchOrderStore'
import { currentStep } from '@/utils/batchExecution'
import { getQcList } from '@/utils/qcTaskBridge'
import { SHIFT_LABEL } from '@/utils/shiftEnergyReportBridge'
import { loadEquipmentState } from '@/utils/equipmentTaskBridge'

const STORAGE_KEY = 'i_doms_shift_handovers'
const REPORT_KEY = 'i_doms_shift_energy_reports'
const WEB_ORDER_KEY = 'i-doms-batch-instruction-v1'
const WORK_CENTER_KEY = 'i_doms_work_centers'

export const HANDOVER_STATUS_LABEL = {
  draft: '草稿',
  pending: '待接班',
  received: '已接班',
  rejected: '已退回',
}

const FALLBACK_CENTERS = [
  { id: 'wc-acid-1', code: 'WC-ACID-01', name: '酸浸一线', status: '启用' },
  { id: 'wc-acid-2', code: 'WC-ACID-02', name: '酸浸二线', status: '启用' },
  { id: 'wc-mvr', code: 'WC-MVR-01', name: '蒸发浓缩', status: '启用' },
]

const CENTER_WORKSHOP = {
  'wc-acid-1': 'acid_leach',
  'wc-acid-2': 'acid_leach',
  'wc-mvr': 'evaporation',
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

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function todayText() {
  return nowText().slice(0, 10)
}

function operatorName() {
  const user = getUser()
  return String(user?.displayName || user?.name || user?.username || '现场')
}

function newId(prefix = 'sho') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function listHandoverWorkCenters() {
  const parsed = readJson(WORK_CENTER_KEY)
  const rows = Array.isArray(parsed) ? parsed : FALLBACK_CENTERS
  return rows.filter((row) => row.status !== '停用' && row.orgType !== 'company' && row.orgType !== 'factory')
}

export function getHandoverWorkCenter(id) {
  return listHandoverWorkCenters().find((row) => row.id === id) || FALLBACK_CENTERS.find((row) => row.id === id) || null
}

function readDocs() {
  const parsed = readJson(STORAGE_KEY)
  return Array.isArray(parsed) ? parsed : []
}

function webOrders() {
  const parsed = readJson(WEB_ORDER_KEY)
  return Array.isArray(parsed) ? parsed : []
}

function currentStepName(order) {
  if (Array.isArray(order.routeSnapshot) && order.routeSnapshot.length) {
    const confirmed = new Set(
      (order.confirmedSteps || []).map((step) => Number(typeof step === 'object' ? step.stepNo : step)),
    )
    const step = [...order.routeSnapshot]
      .filter((row) => row && row.enabledOnOrder !== false)
      .sort((a, b) => Number(a.stepNo) - Number(b.stepNo))
      .find((row) => !confirmed.has(Number(row.stepNo)))
    return step?.name || '—'
  }
  return currentStep(order)?.name || '—'
}

function matchCenter(rowCenterId, workCenterId) {
  if (!workCenterId) return true
  if (!rowCenterId) return true
  return String(rowCenterId) === String(workCenterId)
}

function shiftRange(date, shift) {
  if (shift === 'night') {
    const start = new Date(`${date}T20:00:00`)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    end.setHours(8, 0, 0, 0)
    return { start, end }
  }
  return { start: new Date(`${date}T08:00:00`), end: new Date(`${date}T20:00:00`) }
}

function inShiftRange(at, start, end) {
  const t = new Date(String(at || '').replace(' ', 'T'))
  if (Number.isNaN(t.getTime())) return false
  return t >= start && t < end
}

function collectProcessParams(orders, workCenterId, date, shift) {
  const { start, end } = shiftRange(date, shift)
  const rows = []
  orders
    .filter((order) => matchCenter(order.workCenterId, workCenterId))
    .forEach((order) => {
      const actuals = order.paramActuals || []
      const maxRound = new Map()
      actuals.forEach((row) => {
        const stepNo = Number(row.stepNo)
        const round = Number(row.round) > 0 ? Number(row.round) : 1
        maxRound.set(stepNo, Math.max(maxRound.get(stepNo) || 0, round))
      })
      actuals.forEach((row) => {
        const stepNo = Number(row.stepNo)
        const round = Number(row.round) > 0 ? Number(row.round) : 1
        const latest = round === (maxRound.get(stepNo) || 1)
        const inShift = inShiftRange(row.at, start, end)
        if (!latest && !inShift) return
        if (order.status !== 'running' && !inShift) return
        const step = (order.routeSnapshot || []).find((item) => Number(item.stepNo) === stepNo)
        rows.push({
          key: `${order.id}-${stepNo}-${row.paramKey || row.key || row.name}-${round}`,
          batchNo: order.batchNo || '—',
          stepName: step?.name || `步骤${stepNo}`,
          name: row.name || row.key || '—',
          value: row.value,
          unit: row.unit || '',
          over: Boolean(row.over),
          round,
          at: row.at || '',
        })
      })
    })
  return rows.sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

function collectTankLevels() {
  const state = readJson('i-doms-material-batch-v1') || {}
  const tanks = Array.isArray(state.tanks) ? state.tanks : []
  const batches = Array.isArray(state.batches) ? state.batches : []
  return tanks.map((tank) => {
    const capUnit = tank.capacityUnit || 'L'
    let level = 0
    let missingDensity = false
    batches
      .filter((batch) => batch.locationId === tank.id && Number(batch.qty) > 0)
      .forEach((batch) => {
        const unit = batch.unit || 'kg'
        if (unit === capUnit) level += Number(batch.qty) || 0
        else missingDensity = true
      })
    return {
      id: tank.id,
      name: tank.name || tank.code || '—',
      kind: tank.kind === 'tank' ? '储罐' : '料仓',
      level: Math.round(level * 1000) / 1000,
      capacity: Number(tank.capacity) || 0,
      unit: capUnit,
      missingDensity,
    }
  })
}

function collectCheckIssues() {
  const state = loadEquipmentState()
  const devices = new Map((state.devices || []).map((row) => [row.id, row]))
  const rows = []
  ;(state.inspectionTasks || []).forEach((order) => {
    const kind = order.bizScope === '巡检' || order.bizScope === 'patrol' ? '巡检' : '点检'
    ;(order.lines || []).forEach((line) => {
      if (line.status === '作废' || order.status === '已作废') return
      const conclusion = String(line.sheetConclusion || '')
      const open =
        conclusion === '异常' ||
        conclusion === '待观察' ||
        conclusion.startsWith('维修') ||
        Boolean(line.affectProduction || line.severeAbnormal || line.markAsWatch) ||
        line.status === '异常' ||
        line.status === '待观察'
      if (!open || conclusion === '正常') return
      const device = devices.get(line.deviceId)
      rows.push({
        id: line.id,
        kind,
        orderNo: order.orderNo || order.taskNo || '—',
        deviceName: line.deviceName || device?.name || line.deviceCode || '—',
        conclusion: conclusion || (line.markAsWatch || line.status === '待观察' ? '待观察' : '异常'),
        planDate: order.planDate || '',
      })
    })
  })
  return rows
}

function findReport(date, shift, workCenterId) {
  const rows = readJson(REPORT_KEY)
  const list = Array.isArray(rows) ? rows : []
  const byCenter = list.find(
    (row) => row.date === date && row.shift === shift && row.workCenterId === workCenterId,
  )
  if (byCenter) return byCenter
  const workshop = CENTER_WORKSHOP[workCenterId]
  if (!workshop) return null
  return list.find((row) => row.date === date && row.shift === shift && row.workshop === workshop) || null
}

export function collectHandoverFacts(date, shift, workCenterId) {
  const web = webOrders()
  const orders = web.length ? web : listAllOrders()
  const runningOrders = orders
    .filter((order) => order.status === 'running' && matchCenter(order.workCenterId, workCenterId))
    .map((order) => ({
      id: order.id,
      batchNo: order.batchNo || '—',
      productName: order.productName || order.formulaName || order.itemName || '—',
      currentStep: currentStepName(order),
    }))

  const runningBatchNos = new Set(runningOrders.map((row) => row.batchNo).filter(Boolean))
  const pendingQc = getQcList({ qcStatus: '待质检' })
    .filter((task) => {
      const scope = String(task.bizScope || '')
      if (scope && scope !== '生产过程检' && scope !== '成品检') return false
      const taskCenter = String(task.workCenterId || task.workCenter || '').trim()
      if (taskCenter) return matchCenter(taskCenter, workCenterId)
      const batchNo = String(task.batchNo || task.workOrderNo || '').trim()
      return Boolean(batchNo && runningBatchNos.has(batchNo))
    })
    .map((task) => ({
      id: task.id,
      qcNo: task.qcNo || '—',
      itemName: task.itemName || '—',
      assayType: task.assayType || task.bizScope || '—',
      qcStatus: task.qcStatus || '待质检',
    }))

  const pendingOutputs = []
  orders.forEach((order) => {
    if (!matchCenter(order.workCenterId, workCenterId)) return
    ;(order.outputs || []).forEach((output) => {
      const status = output.status || output.disposition
      if (!['await_decide', 'await_staging', 'await_hold_feed', 'await_reuse', 'await_reextract'].includes(status)) {
        return
      }
      pendingOutputs.push({
        key: `${order.id}-${output.id || output.batchId}`,
        batchNo: output.batchNo || order.batchNo || '—',
        itemName: output.itemName || '—',
        status,
        statusLabel: status,
        qty: output.qty,
        unit: output.unit || '',
      })
    })
  })

  const report = findReport(date, shift, workCenterId)
  return {
    collectedAt: nowText(),
    runningOrders,
    pendingQc,
    pendingOutputs,
    processParams: collectProcessParams(orders, workCenterId, date, shift),
    tankLevels: collectTankLevels(),
    checkIssues: collectCheckIssues(),
    reportSummary: report
      ? {
          filled: true,
          feedTotalTon: report.feedTotalTon,
          outputTotalTon: report.outputTotalTon,
          electricityKwh: report.electricityKwh,
          steamTon: report.steamTon,
          downtimeHours: report.downtimeHours,
          downtimeReason: report.downtimeReason || '',
          reporter: report.reporter || '',
        }
      : { filled: false },
  }
}

function previousShiftSlot(date, shift) {
  if (shift === 'night') return { date, shift: 'day' }
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() - 1)
  const p = (n) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, shift: 'night' }
}

function carryOpenLeftovers(workCenterId, date, shift) {
  const prev = previousShiftSlot(date, shift)
  const prevDoc = findShiftHandover(prev.date, prev.shift, workCenterId)
  if (!prevDoc || prevDoc.status !== 'received') return []
  return (prevDoc.leftovers || [])
    .filter((row) => row.status !== 'closed')
    .map((row) => ({
      id: newId('lo'),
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

function buildDocNo(date, shift, workCenterId) {
  const center = getHandoverWorkCenter(workCenterId)
  const code = String(center?.code || workCenterId || 'WC')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(-6)
  return `JJB${String(date).replace(/-/g, '')}${shift === 'night' ? 'N' : 'D'}${code}`
}

function ensureSeed() {
  const list = readDocs()
  if (list.length) return list
  const yesterdayDate = new Date()
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const p = (n) => String(n).padStart(2, '0')
  const yesterday = `${yesterdayDate.getFullYear()}-${p(yesterdayDate.getMonth() + 1)}-${p(yesterdayDate.getDate())}`
  const seed = [
    {
      id: 'sho-seed-prev-night',
      docNo: buildDocNo(yesterday, 'night', 'wc-acid-1'),
      date: yesterday,
      shift: 'night',
      workCenterId: 'wc-acid-1',
      workCenterName: '酸浸一线',
      status: 'received',
      facts: collectHandoverFacts(yesterday, 'night', 'wc-acid-1'),
      leftovers: [
        {
          id: 'lo-seed-1',
          content: '酸浸一线 2 号槽出口含量待复检，下一班先核对本班化验结果',
          owner: '班组长',
          dueText: '接班后 2 小时内',
          status: 'open',
          carriedFromId: '',
          carriedShifts: 0,
          closedAt: '',
          closedBy: '',
        },
      ],
      remark: '夜班已交，白班接班后跟进复检',
      conditionNote: '夜班工况平稳',
      alarmNote: '无',
      permitNote: '无',
      rejectReason: '',
      outgoingBy: '夜班班长',
      outgoingAt: `${yesterday} 20:05`,
      incomingBy: '白班班长',
      incomingAt: `${todayText()} 08:10`,
      createdAt: `${yesterday} 19:40`,
      createdBy: '夜班班长',
      updatedAt: `${todayText()} 08:10`,
      updatedBy: '白班班长',
    },
  ]
  writeList(seed)
  return seed
}

export function listShiftHandovers({ workCenterId, shift, status } = {}) {
  let rows = ensureSeed()
  if (workCenterId) rows = rows.filter((row) => row.workCenterId === workCenterId)
  if (shift) rows = rows.filter((row) => row.shift === shift)
  if (status) rows = rows.filter((row) => row.status === status)
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)))
}

export function getShiftHandover(id) {
  return ensureSeed().find((row) => row.id === id) || null
}

export function findShiftHandover(date, shift, workCenterId) {
  return (
    ensureSeed().find(
      (row) => row.date === date && row.shift === shift && row.workCenterId === workCenterId,
    ) || null
  )
}

export function buildEmptyHandoverForm(workCenterId = 'wc-acid-1') {
  const date = todayText()
  const hour = new Date().getHours()
  const shift = hour >= 8 && hour < 20 ? 'day' : 'night'
  return {
    date,
    shift,
    workCenterId,
    leftovers: carryOpenLeftovers(workCenterId, date, shift),
    remark: '',
    conditionNote: '',
    alarmNote: '',
    permitNote: '',
    facts: collectHandoverFacts(date, shift, workCenterId),
  }
}

export function saveShiftHandover(payload, id) {
  const date = String(payload.date || '').slice(0, 10)
  if (!date) throw new Error('请选择日期')
  if (!SHIFT_LABEL[payload.shift]) throw new Error('请选择班次')
  const center = getHandoverWorkCenter(payload.workCenterId)
  if (!center) throw new Error('请选择工作中心')
  const leftovers = (payload.leftovers || [])
    .map((row) => ({
      id: row.id || newId('lo'),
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
  const list = ensureSeed()
  const now = nowText()
  const operator = operatorName()

  if (id) {
    const row = list.find((item) => item.id === id)
    if (!row) throw new Error('交接班单不存在')
    if (row.status !== 'draft' && row.status !== 'rejected') throw new Error('只有草稿或已退回可以修改')
    const conflict = list.find(
      (item) =>
        item.id !== id &&
        item.date === date &&
        item.shift === payload.shift &&
        item.workCenterId === payload.workCenterId,
    )
    if (conflict) throw new Error('该日该班该工作中心已有交接班单')
    Object.assign(row, {
      date,
      shift: payload.shift,
      workCenterId: payload.workCenterId,
      workCenterName: center.name,
      leftovers,
      facts: payload.facts || collectHandoverFacts(date, payload.shift, payload.workCenterId),
      remark: String(payload.remark || '').trim(),
      conditionNote: String(payload.conditionNote || '').trim(),
      alarmNote: String(payload.alarmNote || '').trim(),
      permitNote: String(payload.permitNote || '').trim(),
      updatedAt: now,
      updatedBy: operator,
    })
    writeList(list)
    return row
  }

  if (findShiftHandover(date, payload.shift, payload.workCenterId)) {
    throw new Error('该日该班该工作中心已有交接班单，请打开原单')
  }
  const row = {
    id: newId(),
    docNo: buildDocNo(date, payload.shift, payload.workCenterId),
    date,
    shift: payload.shift,
    workCenterId: payload.workCenterId,
    workCenterName: center.name,
    status: 'draft',
    leftovers: Array.isArray(payload.leftovers)
      ? leftovers
      : carryOpenLeftovers(payload.workCenterId, date, payload.shift),
    facts: payload.facts || collectHandoverFacts(date, payload.shift, payload.workCenterId),
    remark: String(payload.remark || '').trim(),
    conditionNote: String(payload.conditionNote || '').trim(),
    alarmNote: String(payload.alarmNote || '').trim(),
    permitNote: String(payload.permitNote || '').trim(),
    rejectReason: '',
    outgoingBy: '',
    outgoingAt: '',
    incomingBy: '',
    incomingAt: '',
    createdAt: now,
    createdBy: operator,
    updatedAt: now,
    updatedBy: operator,
  }
  list.unshift(row)
  writeList(list)
  return row
}

function mutate(id, fn) {
  const list = ensureSeed()
  const row = list.find((item) => item.id === id)
  if (!row) throw new Error('交接班单不存在')
  fn(row)
  writeList(list)
  return row
}

export function submitShiftHandover(id) {
  return mutate(id, (row) => {
    if (row.status !== 'draft' && row.status !== 'rejected') throw new Error('只有草稿或已退回可以提交')
    if (!String(row.conditionNote || '').trim()) throw new Error('请填写装置工况，无异常填「无」')
    if (!String(row.alarmNote || '').trim()) throw new Error('请填写报警，无报警填「无」')
    if (!String(row.permitNote || '').trim()) throw new Error('请填写作业许可，无许可填「无」')
    row.facts = collectHandoverFacts(row.date, row.shift, row.workCenterId)
    row.status = 'pending'
    row.rejectReason = ''
    row.outgoingBy = operatorName()
    row.outgoingAt = nowText()
    row.updatedAt = row.outgoingAt
    row.updatedBy = row.outgoingBy
  })
}

export function receiveShiftHandover(id) {
  return mutate(id, (row) => {
    if (row.status !== 'pending') throw new Error('只有待接班可以确认接班')
    row.status = 'received'
    row.incomingBy = operatorName()
    row.incomingAt = nowText()
    row.updatedAt = row.incomingAt
    row.updatedBy = row.incomingBy
  })
}

export function rejectShiftHandover(id, reason) {
  const text = String(reason || '').trim()
  if (!text) throw new Error('请填写退回原因')
  return mutate(id, (row) => {
    if (row.status !== 'pending') throw new Error('只有待接班可以退回')
    row.status = 'rejected'
    row.rejectReason = text
    row.incomingBy = operatorName()
    row.incomingAt = nowText()
    row.updatedAt = row.incomingAt
    row.updatedBy = row.incomingBy
  })
}

export function closeHandoverLeftover(id, leftoverId) {
  return mutate(id, (row) => {
    if (row.status !== 'received') throw new Error('接班确认后才能关闭遗留事项')
    const item = (row.leftovers || []).find((entry) => entry.id === leftoverId)
    if (!item) throw new Error('遗留事项不存在')
    item.status = 'closed'
    item.closedAt = nowText()
    item.closedBy = operatorName()
    row.updatedAt = item.closedAt
    row.updatedBy = item.closedBy
  })
}

export function deleteShiftHandover(id) {
  const list = ensureSeed()
  const row = list.find((item) => item.id === id)
  if (!row) throw new Error('交接班单不存在')
  if (row.status !== 'draft' && row.status !== 'rejected') throw new Error('只有草稿或已退回可以删除')
  writeList(list.filter((item) => item.id !== id))
}

export { SHIFT_LABEL, todayText }
