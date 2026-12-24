/**
 * 扫批次码的来源：采购入库显示供应商，生产入库显示工作中心。
 */
import { getOrder, listAllOrders } from '@/store/batchOrderStore'

const PRODUCTION_INBOUND_TYPES = new Set(['生产入库', '成品入库', '半成品入库'])

function text(value) {
  return String(value || '').trim()
}

function isProductionInbound(order) {
  const type = text(order?.inboundType)
  const sourceType = text(order?.sourceType)
  return PRODUCTION_INBOUND_TYPES.has(type) || sourceType === '批次指令' || sourceType === '合并入库'
}

function workCenterFromBatchOrder(order) {
  if (!order) return ''
  const direct = text(order.workCenter)
  if (direct) return direct
  const names = []
  const seen = new Set()
  const push = (name) => {
    const value = text(name)
    if (!value || seen.has(value)) return
    seen.add(value)
    names.push(value)
  }
  ;(order.workOrders || []).forEach((row) => {
    push(row.workCenter)
    const hit =
      listAllOrders().find((item) => item.id === row.workOrderId || item.id === row.id) ||
      listAllOrders().find((item) => item.batchNo === row.workOrderNo || item.batchNo === row.code)
    push(hit?.workCenter)
  })
  text(order.sourceOrderNo)
    .split('、')
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((no) => {
      const hit = listAllOrders().find((item) => item.batchNo === no || item.id === no)
      push(hit?.workCenter)
    })
  return names.join('、')
}

function workCenterFromProcessBatch(processBatch) {
  const orderId = text(processBatch?.orderId || processBatch?.sourceId)
  if (!orderId) return ''
  return text(getOrder(orderId)?.workCenter)
}

/** 采购看来源供应商，生产看来源工作中心。找不到时返回空串。 */
export function resolveBatchScanSource({ inbound, processBatch, stockBatch } = {}) {
  const order = inbound?.order
  if (order) {
    const type = text(order.inboundType)
    if (type === '采购入库') return text(order.supplier)
    if (type === '客供料入库') return text(order.customerName || order.customer || order.supplier)
    if (isProductionInbound(order)) {
      return (
        text(order.sourceWorkshop) ||
        workCenterFromBatchOrder(order) ||
        workCenterFromProcessBatch(processBatch)
      )
    }
    return (
      text(order.supplier) ||
      text(order.sourceWorkshop) ||
      workCenterFromBatchOrder(order) ||
      workCenterFromProcessBatch(processBatch)
    )
  }
  return (
    workCenterFromProcessBatch(processBatch) ||
    text(stockBatch?.supplier) ||
    text(stockBatch?.attrs?.supplier)
  )
}
