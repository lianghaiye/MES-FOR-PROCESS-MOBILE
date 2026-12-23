/**
 * 设备任务 Storage 桥：与 WEB 同源 i_doms_equipment_v1
 */
import { getUser } from '@/utils/auth'
import {
  getVisibilityContext,
  isOrderVisibleToUser,
  isRepairVisibleToUser,
  isRepairActionable,
  resolveOperatorName,
} from '@/utils/equipmentTaskVisibility'
import {
  MOBILE_EQUIPMENT_SEED_KEY,
  MOBILE_EQUIPMENT_SEED_VERSION,
  createMobileEquipmentDemoState,
} from '@/mock/equipmentTaskSeed'

export const EQUIPMENT_STORAGE_KEY = 'i_doms_equipment_v1'

function repairOrDeviceCodeMatch(row, deviceCode) {
  const code = String(deviceCode || '')
    .trim()
    .toLowerCase()
  if (!code) return true
  const lines = Array.isArray(row?.lines) ? row.lines : []
  if (lines.some((line) => String(line?.deviceCode || '').trim().toLowerCase() === code)) return true
  return String(row?.deviceCode || '')
    .trim()
    .toLowerCase() === code
}

export function repairDeviceText(row = {}) {
  const lines = Array.isArray(row.lines) && row.lines.length ? row.lines : [row]
  const text = lines
    .map((line) => `${line.deviceCode || ''} ${line.deviceName || ''}`.trim())
    .filter(Boolean)
    .join('、')
  return text || '—'
}

export const EQ_BIZ_TYPE = {
  INSPECTION: 'inspection',
  PATROL: 'patrol',
  MAINTAIN: 'maintain',
  REPAIR: 'repair',
}

export const EQ_BIZ_TYPE_META = [
  {
    type: EQ_BIZ_TYPE.INSPECTION,
    title: '点检任务',
    desc: '按方案逐项确认设备状态',
    icon: '🔍',
    tone: 'blue',
    pendingLabel: '待执行',
  },
  {
    type: EQ_BIZ_TYPE.PATROL,
    title: '巡检任务',
    desc: '巡线路由设备检查',
    icon: '🚶',
    tone: 'cyan',
    pendingLabel: '待执行',
  },
  {
    type: EQ_BIZ_TYPE.MAINTAIN,
    title: '保养工单',
    desc: '日常/定保项目执行',
    icon: '🛠',
    tone: 'orange',
    pendingLabel: '待执行',
  },
  {
    type: EQ_BIZ_TYPE.REPAIR,
    title: '维修工单',
    desc: '接单处理与完工提交',
    icon: '🔧',
    tone: 'purple',
    pendingLabel: '待处理',
  },
]

export function getEqBizTypeMeta(type) {
  return EQ_BIZ_TYPE_META.find((m) => m.type === type) || null
}

const LINE_PENDING = '待执行'
const LINE_DONE = '已完成'
const LINE_ABNORMAL = '异常'
const LINE_WATCH = '待观察'
const LINE_VOIDED = '作废'

const REPAIR_PENDING = '待派工'
const REPAIR_DOING = '维修中'
const REPAIR_ACCEPT = '待验收'
const REPAIR_CLOSED = '已完成'

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function emptyState() {
  return {
    categories: [],
    devices: [],
    inspectionItems: [],
    standards: [],
    inspectionTasks: [],
    maintainItems: [],
    maintainPlans: [],
    maintainOrders: [],
    repairOrders: [],
    schedules: [],
    scheduleLogs: [],
    calendarDays: {},
    calendarPolicy: null,
  }
}

function readRawStorage(key) {
  try {
    const fromUni = uni.getStorageSync(key)
    if (fromUni) return fromUni
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(key)
    }
  } catch {
    /* ignore */
  }
  return null
}

function writeRawStorage(key, text) {
  try {
    uni.setStorageSync(key, text)
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, text)
    }
  } catch {
    /* ignore */
  }
}

export function loadEquipmentState() {
  try {
    const raw = readRawStorage(EQUIPMENT_STORAGE_KEY)
    if (!raw) return emptyState()
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return { ...emptyState(), ...parsed }
  } catch {
    return emptyState()
  }
}

export function saveEquipmentState(state) {
  writeRawStorage(EQUIPMENT_STORAGE_KEY, JSON.stringify(state))
}

/**
 * 确保小程序有演示设备任务数据（覆盖各状态；版本变化时重种）
 * @param {{ force?: boolean }} opts
 */
export function ensureEquipmentDemoSeed({ force = false } = {}) {
  let flag = ''
  try {
    flag = String(uni.getStorageSync(MOBILE_EQUIPMENT_SEED_KEY) || '')
  } catch {
    /* ignore */
  }
  if (!flag) {
    try {
      if (typeof localStorage !== 'undefined') {
        flag = localStorage.getItem(MOBILE_EQUIPMENT_SEED_KEY) || ''
      }
    } catch {
      /* ignore */
    }
  }
  if (!force && flag === MOBILE_EQUIPMENT_SEED_VERSION) {
    const cur = loadEquipmentState()
    if ((cur.inspectionTasks || []).length || (cur.maintainOrders || []).length) {
      return false
    }
  }
  const existing = loadEquipmentState()
  const seed = createMobileEquipmentDemoState()
  // 若 Web 已写入流程台账设备，保留设备主数据，只补任务演示
  if (!force && Array.isArray(existing.devices) && existing.devices.length) {
    seed.devices = existing.devices
    if (Array.isArray(existing.categories) && existing.categories.length) {
      seed.categories = existing.categories
    }
  }
  saveEquipmentState(seed)
  writeRawStorage(MOBILE_EQUIPMENT_SEED_KEY, MOBILE_EQUIPMENT_SEED_VERSION)
  return true
}

function isCheckLineExecuted(status) {
  return (
    status === LINE_DONE ||
    status === LINE_ABNORMAL ||
    status === LINE_WATCH ||
    status === LINE_VOIDED
  )
}

function rollupOrderStatusFromLines(lines = []) {
  const list = Array.isArray(lines) ? lines : []
  if (!list.length) return LINE_PENDING
  const pending = list.filter((l) => l.status === LINE_PENDING || !l.status).length
  const voided = list.filter((l) => String(l.status || '') === LINE_VOIDED).length
  if (voided === list.length) return '已作废'
  if (pending === list.length) return LINE_PENDING
  if (pending > 0) return '部分完成'
  return LINE_DONE
}

function syncCheckOrderHeader(order) {
  if (!order) return
  const lines = order.lines || []
  order.lineCount = lines.length
  order.doneCount = lines.filter((l) => isCheckLineExecuted(l.status)).length
  order.status = rollupOrderStatusFromLines(lines)
  order.taskNo = order.orderNo || order.taskNo
}

function syncMaintainOrderHeader(order) {
  if (!order) return
  const lines = order.lines || []
  order.lineCount = lines.length
  order.doneCount = lines.filter(
    (l) =>
      l.status === LINE_DONE ||
      l.status === LINE_ABNORMAL ||
      l.status === LINE_VOIDED,
  ).length
  order.status = rollupOrderStatusFromLines(lines)
}

function deviceMap(state) {
  return new Map((state.devices || []).map((d) => [d.id, d]))
}

function resolveCheckSheetConclusion({
  hasAbnormal = false,
  hasWatch = false,
  markAsWatch = false,
  createRepair = false,
  affectProduction = false,
  severeAbnormal = false,
} = {}) {
  if (createRepair) {
    if (affectProduction) return '维修（影响生产）'
    if (severeAbnormal) return '维修（严重故障）'
    return '维修'
  }
  if (markAsWatch) return '待观察'
  if (hasAbnormal) return '异常'
  if (hasWatch) return '待观察'
  return '正常'
}

function nextRepairNo(state) {
  const n = (state.repairOrders || []).length + 1
  const d = new Date()
  const p = (x) => String(x).padStart(2, '0')
  return `WX${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${String(n).padStart(3, '0')}`
}

function mapCheckItem(it, i = 0) {
  return {
    ...it,
    id: it.id || `item-${i + 1}`,
    name: it.name || `项目${i + 1}`,
    checkType: it.checkType || (it.type === 'number' ? '数值' : '勾选'),
    standard: it.standard || it.standardText || '',
    required: it.required !== false,
  }
}

function resolveStandardItems(state, standardId, line) {
  if (Array.isArray(line?.items) && line.items.length) {
    return line.items.map(mapCheckItem)
  }
  const std = (state.standards || []).find((s) => s.id === standardId)
  if (std?.items?.length) {
    return std.items.map(mapCheckItem)
  }
  if (std?.itemIds?.length) {
    const fromLegacy = std.itemIds
      .map((id) => (state.inspectionItems || []).find((i) => i.id === id))
      .filter(Boolean)
      .map(mapCheckItem)
    if (fromLegacy.length) return fromLegacy
  }
  return [
    {
      id: 'default-1',
      name: '常规检查',
      checkType: '勾选',
      judgeRule: 'manual',
      standard: '目视合格',
      required: true,
      manualOptionItems: [
        { value: '正常', result: 'pass' },
        { value: '异常', result: 'fail' },
        { value: '待观察', result: 'partial' },
      ],
    },
  ]
}

function flattenCheckLines(state, bizScope) {
  const devices = deviceMap(state)
  const out = []
  for (const order of state.inspectionTasks || []) {
    const scope = order.bizScope === '巡检' ? '巡检' : '点检'
    if (bizScope && scope !== bizScope) continue
    const deviceForOwner = null
    for (const line of order.lines || []) {
      const device = devices.get(line.deviceId) || devices.get(order.deviceId)
      out.push({
        ...line,
        bizType: scope === '巡检' ? EQ_BIZ_TYPE.PATROL : EQ_BIZ_TYPE.INSPECTION,
        bizScope: scope,
        orderId: order.id,
        orderNo: order.orderNo || order.taskNo || '',
        planDate: order.planDate || '',
        orderStatus: order.status || '',
        assignType: order.assignType,
        executor: order.executor,
        assigneeName: order.assigneeName,
        groupId: order.groupId,
        groupName: order.groupName,
        routeId: line.routeId || order.routeId || '',
        routeName: line.routeName || order.routeName || '',
        routeStopSeq: Number(line.routeStopSeq) || 0,
        routeStopCount: Number(line.routeStopCount) || 0,
        requireCheckItems: line.requireCheckItems === true,
        requireScan: line.requireScan !== false,
        taskSource: order.taskSource || '',
        creator: order.creator || '',
        createdAt: order.createdAt || '',
        _order: order,
        _device: device || deviceForOwner,
      })
    }
  }
  return out
}

function flattenMaintainLines(state) {
  const devices = deviceMap(state)
  const out = []
  for (const order of state.maintainOrders || []) {
    for (const line of order.lines || []) {
      const device = devices.get(line.deviceId)
      out.push({
        ...line,
        bizType: EQ_BIZ_TYPE.MAINTAIN,
        bizScope: '保养',
        orderId: order.id,
        orderNo: order.orderNo || '',
        planDate: order.planDate || '',
        orderStatus: order.status || '',
        maintainType: order.maintainType || line.maintainType || '',
        planName: line.planName || order.planName || '',
        assignType: order.assignType,
        executor: order.executor,
        assigneeName: order.assigneeName,
        groupId: order.groupId,
        groupName: order.groupName,
        creator: order.creator || '',
        createdAt: order.createdAt || '',
        _order: order,
        _device: device,
      })
    }
  }
  return out
}

function listBucketStatus(row, bizType) {
  if (bizType === EQ_BIZ_TYPE.REPAIR) {
    const s = row.status
    if (s === REPAIR_CLOSED || s === '已关闭') return 'done'
    if (s === REPAIR_ACCEPT) return 'done'
    if (s === REPAIR_PENDING || s === REPAIR_DOING) return 'pending'
    return 'other'
  }
  if (row.isPatrolOrder) {
    if (row.orderStatus === '已作废' || row.status === '已作废') return 'other'
    return row.hasPending ? 'pending' : 'done'
  }
  const s = row.status
  if (s === LINE_PENDING || !s) return 'pending'
  if (s === LINE_VOIDED) return 'other'
  return 'done'
}

/** 挂路线的巡检：列表按工单聚合（一台任务多站），不按站点拆多条 */
function collapsePatrolOrderRows(lineRows) {
  const byOrder = new Map()
  const singles = []
  for (const r of lineRows) {
    const oid = r.orderId || r._order?.id
    const routeId = r.routeId || r._order?.routeId
    if (!oid || !routeId) {
      singles.push(r)
      continue
    }
    if (!byOrder.has(oid)) byOrder.set(oid, [])
    byOrder.get(oid).push(r)
  }
  const collapsed = []
  for (const [, lines] of byOrder) {
    const sample = lines[0]
    const order = sample._order || {}
    const allLines = Array.isArray(order.lines) && order.lines.length ? order.lines : lines
    const pendingLines = allLines.filter((l) => !l.status || l.status === LINE_PENDING)
    const doneLines = allLines.filter((l) => l.status && l.status !== LINE_PENDING)
    const next = pendingLines
      .slice()
      .sort((a, b) => (Number(a.routeStopSeq) || 0) - (Number(b.routeStopSeq) || 0))[0]
    collapsed.push({
      id: order.id || sample.orderId,
      orderId: order.id || sample.orderId,
      orderNo: order.orderNo || order.taskNo || sample.orderNo || '',
      bizType: EQ_BIZ_TYPE.PATROL,
      bizScope: '巡检',
      isPatrolOrder: true,
      hasPending: pendingLines.length > 0,
      status: order.status || (pendingLines.length ? '待执行' : '已完成'),
      orderStatus: order.status || '',
      planDate: order.planDate || sample.planDate || '',
      assignType: order.assignType || sample.assignType,
      executor: order.executor || sample.executor || '',
      groupName: order.groupName || sample.groupName || '',
      routeId: order.routeId || sample.routeId || '',
      routeName: order.routeName || sample.routeName || '',
      doneCount: doneLines.length,
      stopCount: allLines.length,
      nextPendingId: next?.id || '',
      deviceCode: '',
      deviceName: `${allLines.length} 台设备`,
      standardName: sample.standardName || '',
      creator: order.creator || '',
      createdAt: order.createdAt || '',
      remark: order.remark || '',
      _order: order,
      _device: sample._device,
    })
  }
  return [...collapsed, ...singles]
}

/**
 * @param {{ bizType: string, statusTab?: ''|'pending'|'done', keyword?: string, deviceCode?: string }} filters
 */
export function getEquipmentTaskList(filters = {}) {
  const { names, myGroupNames } = getVisibilityContext()
  const state = loadEquipmentState()
  const bizType = filters.bizType || EQ_BIZ_TYPE.INSPECTION
  const keyword = String(filters.keyword || '')
    .trim()
    .toLowerCase()
  const deviceCode = String(filters.deviceCode || '')
    .trim()
    .toLowerCase()
  const statusTab = filters.statusTab // '' | pending | done

  let rows = []
  if (bizType === EQ_BIZ_TYPE.INSPECTION) {
    rows = flattenCheckLines(state, '点检').filter((r) =>
      isOrderVisibleToUser(r._order, r._device, names, myGroupNames),
    )
  } else if (bizType === EQ_BIZ_TYPE.PATROL) {
    rows = flattenCheckLines(state, '巡检').filter((r) =>
      isOrderVisibleToUser(r._order, r._device, names, myGroupNames),
    )
    // 扫码设备：先按站点筛，再聚合成工单（含该设备的任务）
    if (deviceCode) {
      const hitOrderIds = new Set(
        rows
          .filter((r) => String(r.deviceCode || '').trim().toLowerCase() === deviceCode)
          .map((r) => r.orderId)
          .filter(Boolean),
      )
      rows = rows.filter(
        (r) =>
          hitOrderIds.has(r.orderId) ||
          String(r.deviceCode || '').trim().toLowerCase() === deviceCode,
      )
    }
    rows = collapsePatrolOrderRows(rows)
  } else if (bizType === EQ_BIZ_TYPE.MAINTAIN) {
    rows = flattenMaintainLines(state).filter((r) =>
      isOrderVisibleToUser(r._order, r._device, names, myGroupNames),
    )
  } else if (bizType === EQ_BIZ_TYPE.REPAIR) {
    rows = (state.repairOrders || [])
      .filter((r) => isRepairVisibleToUser(r, names))
      .map((r) => ({
        ...r,
        bizType: EQ_BIZ_TYPE.REPAIR,
        bizScope: '维修',
        actionable: isRepairActionable(r, names),
      }))
  }

  // 扫码设备：精确匹配编码（巡检已在上方按工单处理）
  if (deviceCode && bizType !== EQ_BIZ_TYPE.PATROL) {
    rows = rows.filter((r) => repairOrDeviceCodeMatch(r, deviceCode))
  }

  if (statusTab === 'pending') {
    rows = rows.filter((r) => listBucketStatus(r, bizType) === 'pending')
  } else if (statusTab === 'done') {
    rows = rows.filter((r) => listBucketStatus(r, bizType) === 'done')
  }

  if (keyword) {
    rows = rows.filter((r) => {
      const lineText = (Array.isArray(r.lines) ? r.lines : [])
        .map((line) => `${line.deviceCode || ''} ${line.deviceName || ''}`)
        .join(' ')
      const hay = [
        r.orderNo,
        r.deviceCode,
        r.deviceName,
        lineText,
        r.faultDesc,
        r.planName,
        r.standardName,
        r.handler,
        r.routeName,
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(keyword)
    })
  }

  // 待执行优先，再按计划日/报修日倒序
  rows.sort((a, b) => {
    const pa = listBucketStatus(a, bizType) === 'pending' ? 0 : 1
    const pb = listBucketStatus(b, bizType) === 'pending' ? 0 : 1
    if (pa !== pb) return pa - pb
    const da = String(a.planDate || a.reportedAt || a.createdAt || '')
    const db = String(b.planDate || b.reportedAt || b.createdAt || '')
    return db.localeCompare(da)
  })

  return rows.map(({ _order, _device, ...rest }) => rest)
}

export function getEquipmentTaskTabCounts(bizType, extra = {}) {
  const all = getEquipmentTaskList({ bizType, statusTab: '', ...extra })
  return {
    all: all.length,
    pending: all.filter((r) => listBucketStatus(r, bizType) === 'pending').length,
    done: all.filter((r) => listBucketStatus(r, bizType) === 'done').length,
  }
}

export function getEquipmentPendingCounts() {
  const map = {}
  let total = 0
  for (const m of EQ_BIZ_TYPE_META) {
    const n = getEquipmentTaskList({ bizType: m.type, statusTab: 'pending' }).length
    map[m.type] = n
    total += n
  }
  return { map, total }
}

export function getEquipmentTaskById(bizType, id) {
  const state = loadEquipmentState()
  const { names, myGroupNames } = getVisibilityContext()

  if (bizType === EQ_BIZ_TYPE.REPAIR) {
    const row = (state.repairOrders || []).find((r) => r.id === id)
    if (!row || !isRepairVisibleToUser(row, names)) return null
    return {
      ...row,
      bizType,
      bizScope: '维修',
      actionable: isRepairActionable(row, names),
      items: [],
    }
  }

  if (bizType === EQ_BIZ_TYPE.MAINTAIN) {
    for (const order of state.maintainOrders || []) {
      const line = (order.lines || []).find((l) => l.id === id)
      if (!line) continue
      const device = deviceMap(state).get(line.deviceId)
      if (!isOrderVisibleToUser(order, device, names, myGroupNames)) return null
      const items = (line.items || []).map((it, i) => ({
        id: it.id || `mi-${i + 1}`,
        name: it.name || `保养项${i + 1}`,
        done: !!it.done,
        standard: it.standard || '',
      }))
      return {
        ...line,
        bizType,
        bizScope: '保养',
        orderId: order.id,
        orderNo: order.orderNo || '',
        planDate: order.planDate || '',
        orderStatus: order.status || '',
        maintainType: order.maintainType || line.maintainType || '',
        planName: line.planName || order.planName || '',
        assignType: order.assignType,
        groupName: order.groupName,
        orderExecutor: order.executor,
        items: items.length
          ? items
          : [{ id: 'default-1', name: '保养作业', done: false, standard: '' }],
      }
    }
    return null
  }

  const scope = bizType === EQ_BIZ_TYPE.PATROL ? '巡检' : '点检'
  for (const order of state.inspectionTasks || []) {
    const orderScope = order.bizScope === '巡检' ? '巡检' : '点检'
    if (orderScope !== scope) continue
    const line = (order.lines || []).find((l) => l.id === id)
    if (!line) continue
    const device = deviceMap(state).get(line.deviceId)
    if (!isOrderVisibleToUser(order, device, names, myGroupNames)) return null
    const items = resolveStandardItems(state, line.standardId, line)
    return {
      ...line,
      bizType,
      bizScope: scope,
      orderId: order.id,
      orderNo: order.orderNo || order.taskNo || '',
      planDate: order.planDate || '',
      orderStatus: order.status || '',
      assignType: order.assignType,
      groupName: order.groupName,
      orderExecutor: order.executor,
      routeId: line.routeId || order.routeId || '',
      routeName: line.routeName || order.routeName || '',
      routeStopSeq: Number(line.routeStopSeq) || 0,
      routeStopCount: Number(line.routeStopCount) || 0,
      requireCheckItems: line.requireCheckItems === true,
      requireScan: line.requireScan !== false && !!(line.routeId || order.routeId),
      items,
      results: line.results || [],
    }
  }
  return null
}

/**
 * 同一巡检工单下的路线站点进度（按 routeStopSeq）
 * @returns {{ orderId: string, routeName: string, stops: object[], nextPendingId?: string }}
 */
export function listPatrolRouteProgress(orderId, currentLineId = '') {
  const state = loadEquipmentState()
  const order = (state.inspectionTasks || []).find((o) => o.id === orderId)
  if (!order || order.bizScope !== '巡检') {
    return { orderId: '', routeName: '', stops: [], nextPendingId: '' }
  }
  const stops = (order.lines || [])
    .slice()
    .sort((a, b) => (Number(a.routeStopSeq) || 0) - (Number(b.routeStopSeq) || 0))
    .map((l) => ({
      id: l.id,
      deviceCode: l.deviceCode || '',
      deviceName: l.deviceName || '',
      status: l.status || '待执行',
      routeStopSeq: Number(l.routeStopSeq) || 0,
      requireCheckItems: l.requireCheckItems === true,
      requireScan: l.requireScan !== false,
      sheetConclusion: l.sheetConclusion || '',
      disposition: l.disposition || '',
      markAsWatch: !!l.markAsWatch,
      affectProduction: !!l.affectProduction,
      severeAbnormal: !!l.severeAbnormal,
      repairOrderId: l.repairOrderId || '',
      repairOrderNo: l.repairOrderNo || '',
      executor: l.executor || '',
      executedAt: l.executedAt || '',
      standardName: l.standardName || '',
      results: Array.isArray(l.results) ? l.results : [],
      isCurrent: l.id === currentLineId,
    }))
  const next = stops.find(
    (s) => s.id !== currentLineId && (s.status === '待执行' || !s.status),
  )
  const done = stops.filter((s) => s.status && s.status !== '待执行').length
  return {
    orderId: order.id,
    orderNo: order.orderNo || order.taskNo || '',
    planDate: order.planDate || '',
    orderStatus: order.status || '',
    routeId: order.routeId || '',
    routeName: order.routeName || stops[0]?.routeName || '',
    remark: order.remark || '',
    creator: order.creator || '',
    createdAt: order.createdAt || '',
    assignType: order.assignType,
    executor: order.executor || '',
    groupName: order.groupName || '',
    doneCount: done,
    stopCount: stops.length,
    stops,
    nextPendingId: next?.id || '',
  }
}

function normalizeItemConclusion(raw) {
  if (raw === '异常' || raw === false || raw === 'fail') return '异常'
  if (raw === '待观察' || raw === 'watch') return '待观察'
  return '正常'
}

/** 执行点检/巡检 */
export function submitCheckTask(lineId, payload = {}) {
  const state = loadEquipmentState()
  const operator = resolveOperatorName(getUser())
  let order = null
  let line = null
  for (const o of state.inspectionTasks || []) {
    const found = (o.lines || []).find((l) => l.id === lineId)
    if (found) {
      order = o
      line = found
      break
    }
  }
  if (!line || !order) return { ok: false, message: '明细不存在' }
  if (line.status !== LINE_PENDING) return { ok: false, message: '明细已执行，不可重复提交' }

  const isPatrol = order.bizScope === '巡检'
  const items = resolveStandardItems(state, line.standardId, line)
  const quickMode =
    !!payload.quickMode || (isPatrol && line.requireCheckItems === false && !!line.routeId)
  let results = []
  if (quickMode) {
    const conclusion = normalizeItemConclusion(payload.quickConclusion || '正常')
    const note = String(payload.quickNote || payload.remark || '').trim()
    if ((conclusion === '异常' || conclusion === '待观察') && !note) {
      return { ok: false, message: '请填写异常说明' }
    }
    results = [
      {
        itemId: 'route-checkin',
        name: '到站确认',
        checkType: '勾选',
        standard: '目视正常即可通过',
        conclusion,
        optionValue: conclusion,
        ok: conclusion === '正常',
        value: '',
        note,
      },
    ]
  } else {
    const resultMap = payload.results || {}
    results = items.map((item) => {
      const r = resultMap[item.id] || {}
      const conclusion = normalizeItemConclusion(r.conclusion != null ? r.conclusion : r)
      return {
        itemId: item.id,
        name: item.name,
        checkType: item.checkType,
        standard: item.standard,
        conclusion,
        optionValue: r.optionValue || '',
        ok: conclusion === '正常',
        value: r.value ?? '',
        note: String(r.note || '').trim(),
      }
    })
    const missingNote = results.find(
      (r) => (r.conclusion === '异常' || r.conclusion === '待观察') && !r.note,
    )
    if (missingNote) {
      return { ok: false, message: `「${missingNote.name}」为${missingNote.conclusion}，请填写现象说明` }
    }
  }
  const hasAbnormal = results.some((r) => r.conclusion === '异常')
  const hasWatch = results.some((r) => r.conclusion === '待观察')

  const markAsWatch = hasAbnormal && !!payload.markAsWatch
  const createRepair = hasAbnormal && !markAsWatch && payload.createRepair !== false
  const affectProduction = createRepair && !!payload.affectProduction
  const severeAbnormal = createRepair && !!payload.severeAbnormal

  line.results = results
  line.executor = payload.executor || operator
  line.executedAt = nowText()
  line.remark = payload.remark || ''
  line.affectProduction = affectProduction
  line.severeAbnormal = severeAbnormal
  line.markAsWatch = markAsWatch
  line.sheetConclusion = resolveCheckSheetConclusion({
    hasAbnormal,
    hasWatch,
    markAsWatch,
    createRepair,
    affectProduction,
    severeAbnormal,
  })
  line.disposition = markAsWatch ? 'watch' : createRepair ? 'repair' : hasAbnormal ? 'none' : ''

  if (hasAbnormal && markAsWatch) line.status = LINE_WATCH
  else if (hasAbnormal) line.status = LINE_ABNORMAL
  else if (hasWatch) line.status = LINE_WATCH
  else line.status = LINE_DONE

  syncCheckOrderHeader(order)

  let repair = null
  if (createRepair) {
    const abnormalNames = results
      .filter((r) => r.conclusion === '异常')
      .map((r) => r.name)
      .join('、')
    const device = (state.devices || []).find((d) => d.id === line.deviceId)
    const row = {
      id: `eq-ro-${Date.now()}`,
      orderNo: nextRepairNo(state),
      deviceId: line.deviceId,
      deviceCode: line.deviceCode || device?.code || '',
      deviceName: line.deviceName || device?.name || '',
      source: isPatrol ? '巡检异常' : '点检异常',
      sourceOrderNo: order.orderNo || order.taskNo || '',
      faultDesc: `${isPatrol ? '巡检' : '点检'} ${order.orderNo || order.taskNo} / ${line.deviceCode} 异常项：${abnormalNames}${affectProduction ? '（影响生产）' : ''}`,
      status: REPAIR_PENDING,
      reporter: line.executor,
      handler: '',
      result: '',
      sparePartIds: [],
      spareUsages: [],
      sparePartsExtra: '',
      spareParts: '',
      reportedAt: nowText(),
      finishedAt: '',
      closedAt: '',
      remark: severeAbnormal ? '严重异常' : '',
      checkLineId: line.id,
      checkOrderId: order.id,
      createdAt: nowText(),
      updatedAt: nowText(),
    }
    state.repairOrders = state.repairOrders || []
    state.repairOrders.unshift(row)
    line.repairOrderId = row.id
    line.repairOrderNo = row.orderNo
    repair = row
    if (
      device &&
      (device.status === '在用' || device.status === '闲置' || device.status === '故障')
    ) {
      device.status = '维修中'
      device.updatedAt = nowText()
    }
  }

  saveEquipmentState(state)
  return { ok: true, repair, line }
}

/** 执行保养 */
export function submitMaintainTask(lineId, payload = {}) {
  const state = loadEquipmentState()
  const operator = resolveOperatorName(getUser())
  let order = null
  let line = null
  for (const o of state.maintainOrders || []) {
    const found = (o.lines || []).find((l) => l.id === lineId)
    if (found) {
      order = o
      line = found
      break
    }
  }
  if (!line || !order) return { ok: false, message: '保养明细不存在' }
  if (line.status === LINE_DONE || line.status === LINE_ABNORMAL) {
    return { ok: false, message: '明细已执行' }
  }

  const doneMap = payload.doneMap || {}
  line.items = (line.items || []).map((it) => ({
    ...it,
    done: doneMap[it.id] != null ? Boolean(doneMap[it.id]) : true,
  }))
  if (!line.items.length) {
    line.items = [{ id: 'default-1', name: '保养作业', done: true }]
  }
  line.executor = payload.executor || operator
  line.executedAt = nowText()
  line.remark = payload.remark || line.remark || ''

  const sheetConclusion =
    payload.sheetConclusion || (payload.createRepair ? '异常-转维修' : '保养完成')
  const createRepair = sheetConclusion === '异常-转维修'
  const faultDesc = String(payload.faultDesc || '').trim()
  if (createRepair && !faultDesc) return { ok: false, message: '异常-转维修时请填写异常现状' }
  let repair = null
  if (createRepair) {
    const device = (state.devices || []).find((d) => d.id === line.deviceId)
    const row = {
      id: `eq-ro-${Date.now()}`,
      orderNo: nextRepairNo(state),
      deviceId: line.deviceId,
      deviceCode: line.deviceCode || device?.code || '',
      deviceName: line.deviceName || device?.name || '',
      source: '保养异常',
      sourceOrderNo: order.orderNo || '',
      faultDesc: `保养 ${order.orderNo || ''} / ${line.deviceCode || ''}：${faultDesc}`,
      status: REPAIR_PENDING,
      reporter: line.executor,
      handler: '',
      result: '',
      sparePartIds: [],
      spareUsages: [],
      sparePartsExtra: '',
      spareParts: '',
      reportedAt: nowText(),
      finishedAt: '',
      closedAt: '',
      remark: '',
      checkLineId: line.id,
      checkOrderId: order.id,
      createdAt: nowText(),
      updatedAt: nowText(),
    }
    state.repairOrders = state.repairOrders || []
    state.repairOrders.unshift(row)
    repair = row
    line.disposition = 'repair'
    line.repairOrderId = row.id
    line.repairOrderNo = row.orderNo
    line.status = LINE_DONE
    line.sheetConclusion = sheetConclusion
    line.abnormalDesc = faultDesc
    if (
      device &&
      (device.status === '在用' || device.status === '闲置' || device.status === '故障')
    ) {
      device.status = '维修中'
      device.updatedAt = nowText()
    }
  } else {
    line.status = LINE_DONE
    line.sheetConclusion = sheetConclusion
    line.abnormalDesc = faultDesc
    line.disposition =
      sheetConclusion === '异常-观察跟进'
        ? 'watch'
        : sheetConclusion === '异常-已现场处理'
          ? 'handled'
          : ''
    line.repairOrderId = ''
    line.repairOrderNo = ''
  }
  syncMaintainOrderHeader(order)
  saveEquipmentState(state)
  return { ok: true, repair, line }
}

/** 维修接单 */
export function claimRepairOrder(id) {
  const state = loadEquipmentState()
  const operator = resolveOperatorName(getUser())
  const { names } = getVisibilityContext()
  const order = (state.repairOrders || []).find((r) => r.id === id)
  if (!order) return { ok: false, message: '维修工单不存在' }
  if (!isRepairVisibleToUser(order, names)) return { ok: false, message: '无权操作该工单' }
  if (order.status !== REPAIR_PENDING) return { ok: false, message: '当前状态不可接单' }
  order.handler = operator
  order.status = REPAIR_DOING
  order.updatedAt = nowText()
  order.updater = operator
  const deviceIds = new Set()
  ;(Array.isArray(order.lines) ? order.lines : []).forEach((line) => {
    const id = String(line?.deviceId || '').trim()
    if (id) deviceIds.add(id)
  })
  if (order.deviceId) deviceIds.add(String(order.deviceId).trim())
  deviceIds.forEach((id) => {
    const device = (state.devices || []).find((d) => d.id === id)
    if (device && (device.status === '在用' || device.status === '闲置' || device.status === '故障')) {
      device.status = '维修中'
      device.updatedAt = nowText()
    }
  })
  saveEquipmentState(state)
  return { ok: true, order }
}

const SPARE_PART_DATA_KEY = 'i_doms_equipment_spare_parts_data_v1'

const SPARE_PART_SEED = [
  { id: 'eq-sp-1', code: 'BJ001', name: '切削液', spec: '水溶性', material: '水基', unit: 'L', status: '启用' },
  { id: 'eq-sp-2', code: 'BJ002', name: '导电嘴', spec: '1.0mm', material: '紫铜', unit: '个', status: '启用' },
  { id: 'eq-sp-3', code: 'BJ003', name: '锂基脂 EP2', spec: 'EP2', material: '锂基', unit: 'kg', status: '启用' },
  { id: 'eq-sp-4', code: 'BJ004', name: '轴承', spec: '6205-2RS', material: '轴承钢', unit: '套', status: '启用' },
  { id: 'eq-sp-5', code: 'BJ005', name: '液压油', spec: '46#', material: '矿物油', unit: 'L', status: '启用' },
  { id: 'eq-sp-6', code: 'BJ006', name: '密封圈', spec: '通用', material: '丁腈橡胶', unit: '个', status: '启用' },
]

/** 启用且未归档的备件。H5 若与 Web 同域，优先读备件台账。 */
export function listEnabledSpareParts() {
  let parts = []
  try {
    const raw = readRawStorage(SPARE_PART_DATA_KEY)
    if (raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (Array.isArray(parsed)) parts = parsed
    }
  } catch {
    parts = []
  }
  if (!parts.length) parts = SPARE_PART_SEED
  return parts.filter((p) => p && !p.archived && p.status !== '停用')
}

export function formatSpareUsageLine(usage = {}) {
  const name = String(usage.name || '').trim() || '备件'
  const unit = String(usage.unit || '').trim()
  const head = usage.qty != null && usage.qty !== '' ? `${name}×${usage.qty}${unit}` : name
  const extra = []
  const spec = String(usage.spec || '').trim()
  const material = String(usage.material || '').trim()
  if (spec) extra.push(`规格型号 ${spec}`)
  if (material) extra.push(`材质 ${material}`)
  return extra.length ? `${head}（${extra.join('，')}）` : head
}

/** 维修完工 → 待验收 */
export function finishRepairOrderMobile(id, payload = {}) {
  const state = loadEquipmentState()
  const operator = resolveOperatorName(getUser())
  const { names } = getVisibilityContext()
  const order = (state.repairOrders || []).find((r) => r.id === id)
  if (!order) return { ok: false, message: '维修工单不存在' }
  if (!isRepairVisibleToUser(order, names)) return { ok: false, message: '无权操作该工单' }
  if (order.status !== REPAIR_DOING && order.status !== REPAIR_PENDING) {
    return { ok: false, message: '当前状态不可完工' }
  }
  const result = String(payload.result || '').trim()
  if (!result) return { ok: false, message: '请填写处理结果' }
  const spareUsages = Array.isArray(payload.spareUsages)
    ? payload.spareUsages
        .map((u) => ({
          sparePartId: u.sparePartId || '',
          name: u.name || '',
          qty: u.qty != null && u.qty !== '' ? Number(u.qty) : null,
          unit: u.unit || '',
          spec: u.spec || '',
          material: u.material || '',
        }))
        .filter((u) => u.sparePartId)
    : []
  const badQty = spareUsages.find((u) => u.qty == null || Number.isNaN(u.qty) || u.qty < 0)
  if (badQty) return { ok: false, message: '已选备件请填写用量' }
  if (order.status === REPAIR_PENDING) {
    order.handler = operator
  }
  order.result = result
  order.remark = payload.remark != null ? String(payload.remark) : order.remark
  order.spareUsages = spareUsages
  order.sparePartIds = spareUsages.map((u) => u.sparePartId)
  order.spareParts = spareUsages.length
    ? spareUsages.map((u) => formatSpareUsageLine(u)).join('；')
    : String(payload.spareParts || '').trim()
  order.sparePartsExtra = String(payload.sparePartsExtra || order.sparePartsExtra || '').trim()
  order.finishedAt = nowText()
  order.status = REPAIR_ACCEPT
  order.updatedAt = nowText()
  order.updater = operator
  saveEquipmentState(state)
  return { ok: true, order }
}

export function isLinePending(row, bizType) {
  return listBucketStatus(row, bizType) === 'pending'
}
