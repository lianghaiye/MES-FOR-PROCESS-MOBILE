const STORAGE_KEY = 'i_doms_business_rules'
const FUNCTION_PARAM_KEY = 'i_doms_function_params'

function readStorage(key) {
  try {
    let raw = null
    try {
      raw = uni.getStorageSync(key)
    } catch {
      /* ignore */
    }
    if (!raw && typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(key)
    }
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return null
  }
}

function loadRules() {
  return readStorage(STORAGE_KEY)
}

export function getProductionMode() {
  return loadRules()?.productionMode || 'standard'
}

export function isMinimalReportMode() {
  return getProductionMode() === 'minimal'
}

/** 与 WEB 功能参数「工序任务时序下发」共用 */
function isSequentialProcessTaskEnabled() {
  return readStorage(FUNCTION_PARAM_KEY)?.enableSequentialProcessTask === true
}

/**
 * 工序任务是否并行下发
 * - 极简报工：始终并行
 * - 其他：功能参数关闭时序=并行，开启时序=串行锁定
 */
export function isParallelTaskDispatch() {
  if (isMinimalReportMode()) return true
  return !isSequentialProcessTaskEnabled()
}

/** 与 Web「确认本步投料产出门禁」共用 i_doms_function_params */
const BATCH_STEP_CONFIRM_POST_GATE = {
  FEED: 'feed',
  OUTPUT: 'output',
  UNLIMITED: 'unlimited',
  BOTH: 'both',
}

export function getBatchStepConfirmPostGate() {
  const value = readStorage(FUNCTION_PARAM_KEY)?.batchStepConfirmPostGate
  if (value === BATCH_STEP_CONFIRM_POST_GATE.OUTPUT) return value
  if (value === BATCH_STEP_CONFIRM_POST_GATE.UNLIMITED) return value
  if (value === BATCH_STEP_CONFIRM_POST_GATE.BOTH) return value
  return BATCH_STEP_CONFIRM_POST_GATE.FEED
}

export function batchStepConfirmRequiresFeed() {
  const mode = getBatchStepConfirmPostGate()
  return (
    mode === BATCH_STEP_CONFIRM_POST_GATE.FEED || mode === BATCH_STEP_CONFIRM_POST_GATE.BOTH
  )
}

export function batchStepConfirmRequiresOutput() {
  const mode = getBatchStepConfirmPostGate()
  return (
    mode === BATCH_STEP_CONFIRM_POST_GATE.OUTPUT || mode === BATCH_STEP_CONFIRM_POST_GATE.BOTH
  )
}

/** 与 Web「批次阶段时序确认」同一开关 */
export function isSequentialBatchStepEnabledFromParams() {
  return readStorage(FUNCTION_PARAM_KEY)?.enableSequentialBatchStep === true
}
