import { createBatchDemoSeed } from '@/mock/batchOrderSeed'
import {
  applyCompleteOrder,
  applyConfirmChargeQty,
  applyConfirmStep,
  applyPostFeed,
  applyPostOutput,
  applySaveParams,
  applySaveSample,
  batchStatusLabel,
  completionErrors,
  currentStep,
  feedBlockReason,
  listFeedableBatches,
  nowStamp,
  todayStamp,
} from '@/utils/batchExecution'
import { filterOrdersForUser } from '@/utils/batchVisibility'
import { getUser } from '@/utils/auth'

/** v3：列表展示产品编码；不再把「整批/槽次」当对外字段 */
const STORAGE_KEY = 'mes_process_batch_execution_v3'

let state = null

function clone(data) {
  return JSON.parse(JSON.stringify(data))
}

function persist() {
  uni.setStorageSync(STORAGE_KEY, JSON.stringify(state))
}

function ensure() {
  if (state) return state
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw) {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (parsed?.orders && parsed?.batches) {
        state = parsed
        return state
      }
    }
  } catch {
    state = null
  }
  state = createBatchDemoSeed()
  persist()
  return state
}

function stamp() {
  return nowStamp(new Date())
}

export function resetBatchDemo() {
  state = createBatchDemoSeed()
  persist()
  return state
}

export function listOrders(user = getUser()) {
  return filterOrdersForUser(ensure().orders, user)
}

export function listAllOrders() {
  return ensure().orders
}

export function getOrder(id) {
  return ensure().orders.find((row) => row.id === id) || null
}

/** 详情入口：本岗不可见则返回 null */
export function getVisibleOrder(id, user = getUser()) {
  const order = getOrder(id)
  if (!order) return null
  return filterOrdersForUser([order], user)[0] || null
}

export function countRunningOrders(user = getUser()) {
  return listOrders(user).filter((row) => row.status === 'running').length
}

export function listSelectableBatches(itemId) {
  return listFeedableBatches(ensure().batches, itemId, todayStamp())
}

export function explainScan(batchNo, itemId) {
  const batch = ensure().batches.find((row) => row.batchNo === batchNo)
  if (!batch) return { ok: false, message: '没有这个批次号' }
  const reason = feedBlockReason(batch, itemId, todayStamp())
  if (reason) return { ok: false, message: `${batch.batchNo}：${reason}`, batch }
  return { ok: true, batch }
}

export function confirmChargeQty(orderId, qty, operator) {
  const result = applyConfirmChargeQty(ensure(), {
    orderId,
    qty,
    operator,
    at: stamp(),
  })
  persist()
  return result
}

export function saveParams(orderId, stepNo, values, operator) {
  const order = applySaveParams(ensure(), {
    orderId,
    stepNo,
    values,
    operator,
    at: stamp(),
  })
  persist()
  return order
}

export function saveSample(orderId, stepNo, pointCode, value, operator) {
  const order = applySaveSample(ensure(), {
    orderId,
    stepNo,
    pointCode,
    value,
    operator,
    at: stamp(),
  })
  persist()
  return order
}

export function postFeed(input) {
  const order = applyPostFeed(
    ensure(),
    { ...input, at: stamp() },
    todayStamp(),
  )
  persist()
  return order
}

export function confirmStep(orderId, stepNo, operator) {
  const order = applyConfirmStep(ensure(), {
    orderId,
    stepNo,
    operator,
    at: stamp(),
  })
  persist()
  return order
}

export function postOutput(orderId, stepNo, rows, operator) {
  const order = applyPostOutput(ensure(), {
    orderId,
    stepNo,
    rows,
    operator,
    at: stamp(),
  })
  persist()
  return order
}

export function completeOrder(orderId, operator) {
  const order = applyCompleteOrder(ensure(), {
    orderId,
    operator,
    at: stamp(),
  })
  persist()
  return order
}

export function orderCompletionErrors(orderId) {
  return completionErrors(getOrder(orderId))
}

export { batchStatusLabel, currentStep }
