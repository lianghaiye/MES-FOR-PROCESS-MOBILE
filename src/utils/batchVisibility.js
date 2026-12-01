/** 按登录人岗位 + 工作中心过滤批次指令与可操作工艺阶段 */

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

/** 列表可见：工作中心匹配，且有本岗阶段 */
export function orderVisibleToUser(order, user) {
  if (!order) return false
  if (canSeeAllOrders(user)) return true
  return orderWorkCenterMatched(order, user) && orderHasOperableStep(order, user)
}

export function filterOrdersForUser(orders, user) {
  return (orders || []).filter((order) => orderVisibleToUser(order, user))
}

/** 第一个未确认且本岗可操作的阶段；没有则 null */
export function firstOperableOpenStep(order, user, isStepConfirmed) {
  const steps = order?.steps || []
  for (const step of steps) {
    if (typeof isStepConfirmed === 'function' && isStepConfirmed(order, step.stepNo)) continue
    if (canOperateStep(step, user)) return step
  }
  return null
}
