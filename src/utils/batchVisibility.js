/** 按登录人岗位 + 工作中心过滤批次指令与可操作工艺阶段 */
import { WORK_CENTER_MANAGERS } from '../mock/mobileUsers.js'
import { isStepSequenceOpen } from './batchExecution.js'

function cleanList(list) {
  if (!Array.isArray(list)) return []
  return [...new Set(list.map((item) => String(item || '').trim()).filter(Boolean))]
}

export function userPositions(user) {
  return cleanList(user?.positions)
}

export function userWorkCenters(user) {
  return cleanList(user?.workCenters)
}

export function stepPositionNames(step) {
  return cleanList(step?.positionNames)
}

export function canSeeAllOrders(user) {
  return Boolean(user?.seeAll)
}

/** 登录人是否为该工作中心负责人。管理员视为可管全部中心。 */
export function isWorkCenterManager(user, workCenter) {
  if (canSeeAllOrders(user)) return true
  const name = String(user?.displayName || '').trim()
  const center = String(workCenter || '').trim()
  if (!name || !center) return false
  return (WORK_CENTER_MANAGERS[center] || []).includes(name)
}

/** 工作中心负责人可以完成该中心的指令。 */
export function canCompleteBatchOrder(user, order) {
  if (!order || order.status !== 'running') return false
  if (canSeeAllOrders(user)) return true
  return isWorkCenterManager(user, order.workCenter)
}

/** 指令工作中心是否落在登录人所属工作中心内 */
export function orderWorkCenterMatched(order, user) {
  if (canSeeAllOrders(user)) return true
  const centers = userWorkCenters(user)
  if (!centers.length) return false
  const center = String(order?.workCenter || '').trim()
  if (!center) return false
  return centers.includes(center)
}

/**
 * 阶段是否本岗可操作。
 * 未挂岗位时：同工作中心即可操作（兼容未下发岗位的演示数据）。
 */
export function canOperateStep(step, user) {
  if (canSeeAllOrders(user)) return true
  const positions = userPositions(user)
  if (!positions.length) return false
  const stepPositions = stepPositionNames(step)
  if (!stepPositions.length) return true
  return stepPositions.some((name) => positions.includes(name))
}

/** 指令是否有至少一个本岗可操作阶段 */
export function orderHasOperableStep(order, user) {
  if (canSeeAllOrders(user)) return true
  const steps = order?.steps || []
  if (!steps.length) return false
  return steps.some((step) => canOperateStep(step, user))
}

/**
 * 本岗尚未确认、且已轮到的阶段。用于找下一道待确认工序。
 * 时序开启时，前面阶段没确认完的不出现。
 */
export function actionableStepsForUser(order, user, isStepConfirmed, { sequential = false } = {}) {
  const steps = order?.steps || []
  return steps.filter((step) => {
    if (typeof isStepConfirmed === 'function' && isStepConfirmed(order, step.stepNo)) return false
    if (!canOperateStep(step, user)) return false
    return isStepSequenceOpen(order, step, sequential)
  })
}

/**
 * 列表可见。
 * 时序开启且本岗阶段还没轮到：整单不出现。
 * 本岗阶段都已确认：执行中不再排队，全部里仍可查看。
 * 已完成：工作中心和岗位匹配过的指令可在全部里查看。负责人可看所辖工作中心的指令。
 */
export function orderVisibleToUser(order, user, options = {}) {
  if (!order) return false
  if (order.instructionMode === 'light') {
    if (order.status === 'pending_release') return canSeeAllOrders(user)
    if (canSeeAllOrders(user) || isWorkCenterManager(user, order.workCenter)) {
      return orderWorkCenterMatched(order, user)
    }
    return orderWorkCenterMatched(order, user)
  }
  const sequential = Boolean(options.sequential)
  const isStepConfirmed = options.isStepConfirmed
  if (isWorkCenterManager(user, order.workCenter) && orderWorkCenterMatched(order, user)) return true
  if (order.status === 'running') {
    if (!canSeeAllOrders(user) && !orderWorkCenterMatched(order, user)) return false
    const openMine = actionableStepsForUser(order, user, isStepConfirmed, { sequential })
    if (openMine.length) return true
    const pendingMine = (order.steps || []).some((step) => {
      if (typeof isStepConfirmed === 'function' && isStepConfirmed(order, step.stepNo)) return false
      return canOperateStep(step, user)
    })
    if (sequential && pendingMine) return false
    if (canSeeAllOrders(user)) return true
    return orderHasOperableStep(order, user)
  }
  if (canSeeAllOrders(user)) return true
  return orderWorkCenterMatched(order, user) && orderHasOperableStep(order, user)
}

export function filterOrdersForUser(orders, user, options = {}) {
  return (orders || []).filter((order) => orderVisibleToUser(order, user, options))
}

/** 第一个未确认、已轮到、且本岗可操作的阶段；没有则 null */
export function firstOperableOpenStep(order, user, isStepConfirmed, options = {}) {
  return actionableStepsForUser(order, user, isStepConfirmed, options)[0] || null
}
