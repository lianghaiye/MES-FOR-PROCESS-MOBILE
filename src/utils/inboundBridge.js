import { generateInboundDocNo, formatDateTime, createInboundTaskId } from '@/utils/productInboundNo'
import { upsertInboundTask } from '@/utils/inboundTaskStore'
import { resolveInboundTypeByProduct } from '@/utils/resolveInboundType'
import { evaluateQcInboundGate, isProductionDispositionScope, resolveInboundableQty } from '@/utils/qcDisposition'
import { attachQcTaskInboundOrder } from '@/utils/qcTaskBridge'
import {
  assignBatchScanDemoBatchNos,
  buildBatchScanInboundDemoOrders,
} from '@/mock/batchScanInboundSeed'
import { resolveLiveSpec } from '@/mock/productMaterialInfo'

export const INBOUND_STORAGE_KEY = 'i_doms_inbound_orders'

function readInboundOrders() {
  try {
    let raw = null
    try {
      raw = uni.getStorageSync(INBOUND_STORAGE_KEY)
    } catch {
      /* ignore */
    }
    if (!raw && typeof localStorage !== 'undefined') raw = localStorage.getItem(INBOUND_STORAGE_KEY)
    if (!raw) return []
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return parsed?.orders || []
  } catch {
    return []
  }
}

function occupiedBatchNos(orders) {
  const nos = []
  orders.forEach((order) => {
    ;(order.lineItems || []).forEach((line) => {
      if (line?.barcodeBatchNo) nos.push(String(line.barcodeBatchNo))
      ;(line?.batchNos || []).forEach((no) => {
        if (no) nos.push(String(no))
      })
    })
  })
  return nos
}

/** 扫码演示入库：缺单则补上，批次号与 Web 已打印标签对齐。 */
function ensureBatchScanInboundDemo(orders) {
  const demoIds = new Set(buildBatchScanInboundDemoOrders().map((row) => row.id))
  const kept = orders.filter((row) => !demoIds.has(row.id))
  const demo = assignBatchScanDemoBatchNos(buildBatchScanInboundDemoOrders(), occupiedBatchNos(kept))
  const next = [...demo, ...kept]
  const before = JSON.stringify(orders)
  const after = JSON.stringify(next)
  if (before !== after) saveInboundOrders(next)
  return next
}

function loadInboundOrders() {
  return ensureBatchScanInboundDemo(readInboundOrders())
}

function saveInboundOrders(orders) {
  const text = JSON.stringify({ orders })
  try {
    uni.setStorageSync(INBOUND_STORAGE_KEY, text)
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(INBOUND_STORAGE_KEY, text)
  } catch {
    /* ignore */
  }
}

export function resetInboundOrderDemoData() {
  try {
    uni.removeStorageSync(INBOUND_STORAGE_KEY)
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(INBOUND_STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

function createInboundLine(partial = {}) {
  return {
    id: `ib-line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    itemCode: '',
    itemName: '',
    specAttr: '',
    specModel: '',
    material: '',
    drawingNo: '',
    qty: 1,
    weight: null,
    unit: '件',
    unitPrice: null,
    totalPrice: null,
    lineSource: '',
    sourceDocNo: '',
    stockQty: null,
    warehouseStockQty: null,
    barcodeBatchNo: '',
    productionDate: '',
    expiryDate: '',
    lineRemark: '',
    warehouse: '',
    ...partial,
  }
}

function createInboundOrder(partial = {}) {
  const now = formatDateTime()
  const today = now.slice(0, 10)
  return {
    id: '',
    docNo: '',
    inboundType: '成品入库',
    status: '待审批',
    warehouse: undefined,
    warehouseKeeper: '',
    inboundDate: today,
    deliveryDate: '',
    itemType: '产品',
    supplier: undefined,
    sourceOrderNo: '',
    sourceType: '',
    sourceWorkshop: '',
    invoiceNo: '',
    handler: '',
    creator: '',
    createdAt: now,
    confirmer: '',
    confirmedAt: '',
    approver: '',
    approvedAt: '',
    remark: '',
    miniProgramTaskId: '',
    purchaseOrderId: '',
    workOrders: [],
    lineItems: [],
    sourceChannel: 'mini-program',
    ...partial,
  }
}

function snapshotWorkOrders(workOrders = []) {
  return (workOrders || []).map((wo) => ({
    id: wo.id || wo.workOrderId || '',
    code: wo.code || wo.workOrderCode || '',
    productName: wo.productName || wo.name || '',
    productCode: wo.productCode || wo.materialCode || '',
    specModel: resolveLiveSpec(wo) || wo.specModel || wo.spec || '',
    material: wo.material || '',
    drawingNo: wo.drawingNo || '',
    bom: wo.bom || wo.bomLabel || '',
    planQty: wo.planQty ?? wo.scheduleQty ?? 0,
    scheduleQty: wo.scheduleQty ?? wo.planQty ?? 0,
    salesOrderNo: wo.salesOrderNo || '',
  }))
}

function filterWorkOrdersForLines(allWorkOrders, lineItems) {
  const all = snapshotWorkOrders(allWorkOrders)
  if (!all.length) return []
  const ids = new Set()
  const codes = new Set()
  ;(lineItems || []).forEach((line) => {
    ;(line.sourceWorkOrders || []).forEach((s) => {
      if (s.workOrderId) ids.add(String(s.workOrderId))
      if (s.workOrderCode) codes.add(String(s.workOrderCode))
    })
    if (line.sourceDocNo) codes.add(String(line.sourceDocNo))
  })
  if (!ids.size && !codes.size) return all
  const filtered = all.filter(
    (w) => (w.id && ids.has(String(w.id))) || (w.code && codes.has(String(w.code))),
  )
  return filtered.length ? filtered : all
}

/**
 * 将小程序成品/半成品入库写入 WEB 入库单存储
 * 按「入库类型 + 仓库」拆分（一仓一类型一张）
 * @returns {{ ok: boolean, order?: object, orders?: object[], taskId?: string, message?: string }}
 */
export function appendInboundFromMiniProgram(payload) {
  if (!payload.lineItems?.length) {
    return { ok: false, message: '请至少添加一条入库明细' }
  }

  const mappedLines = payload.lineItems.map((line) => {
    const inboundType =
      line.inboundType ||
      resolveInboundTypeByProduct({
        itemCode: line.itemCode,
        itemName: line.itemName,
        materialType: line.materialType,
        warehouse: line.warehouse || payload.warehouse,
      })
    return createInboundLine({
      ...line,
      specModel: resolveLiveSpec(line) || line.specModel || '',
      qty: Number(line.qty) || 0,
      warehouse: String(line.warehouse || payload.warehouse || '').trim(),
      inboundType,
      lineSource: payload.workOrderCode ? '工单入库' : '快速入库',
      sourceDocNo: line.sourceDocNo || payload.workOrderCode || '',
    })
  })

  const invalid = mappedLines.find((line) => !line.warehouse || !line.qty || line.qty <= 0)
  if (invalid) {
    return { ok: false, message: '请完善入库仓库和入库数量' }
  }

  const groups = new Map()
  mappedLines.forEach((line) => {
    const inboundType = line.inboundType || '成品入库'
    const wh = line.warehouse
    const key = `${inboundType}::${wh}`
    if (!groups.has(key)) groups.set(key, { inboundType, warehouse: wh, lines: [] })
    groups.get(key).lines.push(line)
  })

  const orders = loadInboundOrders()
  const created = []
  let index = 0
  const taskId = payload.miniProgramTaskId || createInboundTaskId()
  const remarkBase = payload.remark || '小程序入库'
  const baseId = payload.inboundId || `ib-${Date.now()}`
  const allWorkOrders = payload.workOrders || []

  for (const { inboundType, warehouse, lines: lineItems } of groups.values()) {
    index += 1
    const docNo = generateInboundDocNo(orders.concat(created))
    if (orders.concat(created).some((o) => o.docNo === docNo)) {
      return { ok: false, message: '入库单号已存在' }
    }
    const typeLabel = inboundType === '半成品入库' ? '半成品' : '成品'
    let remark = remarkBase
    if (groups.size > 1) {
      remark = `${remarkBase}（${typeLabel} / 仓库：${warehouse}）`
    } else if (inboundType === '半成品入库' && !String(remarkBase).includes('半成品')) {
      remark = remarkBase.replace(/成品入库/g, '半成品入库')
    }
    const workOrders = filterWorkOrdersForLines(allWorkOrders, lineItems)
    const order = createInboundOrder({
      id: groups.size > 1 ? `${baseId}-${index}` : baseId,
      docNo,
      inboundType,
      status: '待入库',
      warehouse,
      warehouseKeeper: payload.warehouseKeeper || payload.handler || '',
      itemType: inboundType === '半成品入库' ? '物料' : '产品',
      sourceOrderNo: payload.workOrderCode || '',
      sourceType: payload.workOrderCode ? '生产工单' : '成品入库申请',
      sourceWorkshop: payload.workshop || '',
      handler: payload.handler || payload.creator || '',
      creator: payload.creator || payload.handler || '',
      remark,
      miniProgramTaskId: taskId,
      sourceChannel: 'mini-program',
      finishedInboundReqId: payload.finishedInboundReqId || '',
      finishedInboundReqNo: payload.finishedInboundReqNo || '',
      workOrders,
      lineItems,
    })
    created.push(order)
  }

  orders.unshift(...created)
  saveInboundOrders(orders)

  upsertInboundTask({
    id: taskId,
    status: '已提交',
    inboundId: created[0]?.id || '',
    inboundDocNo: created.map((o) => o.docNo).filter(Boolean).join('、'),
    inboundOrderIds: created.map((o) => o.id),
    inboundStatus: created[0]?.status || '待审批',
    inboundTypes: [...new Set(created.map((o) => o.inboundType))],
    workOrderCode: payload.workOrderCode || '',
    productName: payload.productName || created[0]?.lineItems?.[0]?.itemName || '',
    mode: payload.mode || '',
    workshop: payload.workshop || '',
    createdAt: created[0]?.createdAt || formatDateTime(),
  })

  return { ok: true, order: created[0] || null, orders: created, taskId }
}

function inboundTypeOfQc(bizScope) {
  if (bizScope === '成品检') return '成品入库'
  if (bizScope === '生产过程检') return '半成品入库'
  if (bizScope === '外协回货检') return '外协入库'
  return '采购入库'
}

function warehouseOfQcLine(task, line) {
  if (line.receivingWarehouse) return line.receivingWarehouse
  if (task.bizScope === '成品检') return '成品仓'
  if (isProductionDispositionScope(task.bizScope)) return '中转罐'
  return '原料仓'
}

/** 化验完成后按合格 + 让步数量生成待入库单，并回写到化验单 */
export function createInboundFromQcTask(task) {
  const gate = evaluateQcInboundGate(task)
  if (!gate.ok) {
    const skipped = String(task?.inboundOrderNo || '').trim() || task?.qcStatus !== '已完成'
    return { ok: false, skipped: Boolean(skipped) && task?.qcStatus === '已完成', message: gate.message }
  }

  const orders = loadInboundOrders()
  const groups = new Map()
  ;(task.lineItems || []).forEach((line) => {
    const qty = resolveInboundableQty(line)
    if (!(qty > 0)) return
    const warehouse = warehouseOfQcLine(task, line)
    const bucket = groups.get(warehouse) || []
    bucket.push(
      createInboundLine({
        itemCode: line.itemCode || '',
        itemName: line.itemName || line.productName || '',
        specModel: resolveLiveSpec(line) || line.specModel || '',
        unit: line.unit || 'kg',
        qty,
        warehouse,
        lineSource: '化验',
        sourceDocNo: task.qcNo || '',
      }),
    )
    groups.set(warehouse, bucket)
  })
  if (!groups.size) {
    return { ok: false, skipped: false, message: '合格与让步数量均为 0，未生成入库单' }
  }

  const inboundType = inboundTypeOfQc(task.bizScope)
  const created = []
  let index = 0
  for (const [warehouse, lineItems] of groups) {
    index += 1
    const docNo = generateInboundDocNo(orders.concat(created))
    created.push(
      createInboundOrder({
        id: groups.size > 1 ? `ib-qc-${task.id}-${index}` : `ib-qc-${task.id}`,
        docNo,
        inboundType,
        status: '待入库',
        warehouse,
        itemType: inboundType === '成品入库' ? '产品' : '物料',
        sourceOrderNo: task.batchNo || task.sourceDocNo || '',
        sourceType: task.bizScope || '',
        supplier: task.supplier || '',
        handler: task.inspector || '',
        creator: task.inspector || '',
        remark: `化验单 ${task.qcNo || ''} 完成后生成`.trim(),
        qcTaskId: task.id,
        qcNo: task.qcNo || '',
        sourceChannel: 'mini-program',
        lineItems,
      }),
    )
  }
  orders.unshift(...created)
  saveInboundOrders(orders)
  const nos = created.map((order) => order.docNo).filter(Boolean)
  attachQcTaskInboundOrder(task.id, {
    inboundOrderNo: nos.join('、'),
    inboundOrderId: created[0]?.id || '',
  })
  return {
    ok: true,
    skipped: false,
    orders: created,
    order: created[0] || null,
    message: `已生成入库单「${nos.join('、')}」`,
  }
}

export function findInboundLineByBatchNo(batchNo) {
  const no = String(batchNo || '').trim()
  if (!no) return null
  const orders = loadInboundOrders()
  for (const order of orders) {
    const line = (order.lineItems || []).find((row) => {
      if (String(row.barcodeBatchNo || '') === no) return true
      return (row.batchNos || []).some((item) => String(item) === no)
    })
    if (line) return { order, line }
  }
  return null
}

export function getInboundOrderById(id) {
  if (!id) return null
  return loadInboundOrders().find((o) => o.id === id) || null
}

export function getInboundOrderByDocNo(docNo) {
  if (!docNo) return null
  return loadInboundOrders().find((o) => o.docNo === docNo) || null
}
