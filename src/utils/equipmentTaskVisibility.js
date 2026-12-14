/**
 * 设备任务「我的」可见性：人员 / 班组 / 设备负责人
 */
import { getUser } from '@/utils/auth'
import {
  getUserWorkerGroupNames,
  resolveWorkerDisplayName,
} from '@/mock/employeeGroups'

const GROUP_STORAGE_KEY = 'i_doms_employee_groups'

function loadAllGroups() {
  try {
    const raw = uni.getStorageSync(GROUP_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed.groups)) return parsed.groups
    }
  } catch {
    /* ignore */
  }
  return []
}

/** 演示：admin 与张三共用可见任务 */
export function resolveExecutorNames(user = getUser()) {
  const displayName = user?.displayName || ''
  const username = user?.username || ''
  if (displayName === '管理员' || username === 'admin') {
    // 覆盖点检(张三)/保养(李四)/维修演示(维修班)
    return ['管理员', 'admin', '张三', '李四', '维修班']
  }
  if (!displayName && !username) return ['张三']
  return [...new Set([displayName, username].filter(Boolean))]
}

export function resolveOperatorName(user = getUser()) {
  return resolveWorkerDisplayName(user) || resolveExecutorNames(user)[0] || '工人'
}

/** 派工对象可能是「张三、李四」多人串，拆开后任一命中即可 */
function splitPeople(value) {
  return String(value || '')
    .split(/[,，、;；/\\|]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function namesHit(names, value) {
  if (!names?.length) return false
  const targets = splitPeople(value)
  if (!targets.length) return false
  return targets.some((t) => names.includes(t))
}

/**
 * 工单头是否对当前人可见
 * @param {object} order 点检/巡检/保养头
 * @param {object} device 可选，设备负责人派工时用
 * @param {string[]} names
 * @param {string[]} myGroupNames
 */
export function isOrderVisibleToUser(order, device, names, myGroupNames) {
  if (!order) return false
  const at = order.assignType || 'person'
  if (at === 'group') {
    const gName = String(order.groupName || '').trim()
    const gId = String(order.groupId || '').trim()
    if (gName && myGroupNames.includes(gName)) return true
    if (gId) {
      const g = loadAllGroups().find((x) => x.id === gId && x.status === '启用')
      if (g?.name && myGroupNames.includes(g.name)) return true
      if (g && (g.workers || []).some((w) => namesHit(names, w.name))) return true
    }
    return false
  }
  if (at === 'deviceOwner') {
    return namesHit(names, device?.responsible)
  }
  return namesHit(names, order.executor) || namesHit(names, order.assigneeName)
}

export function getVisibilityContext(user = getUser()) {
  const names = resolveExecutorNames(user)
  const myGroupNames = getUserWorkerGroupNames(user)
  const operatorName = resolveOperatorName(user)
  return { user, names, myGroupNames, operatorName }
}

/** 维修：handler 命中；或待派工且 handler 空可接单 */
export function isRepairVisibleToUser(repair, names) {
  if (!repair) return false
  const handler = String(repair.handler || '').trim()
  if (handler) return namesHit(names, handler)
  return String(repair.status || '') === '待派工'
}

export function isRepairActionable(repair, names) {
  if (!isRepairVisibleToUser(repair, names)) return false
  const status = String(repair.status || '')
  return status === '待派工' || status === '维修中'
}
