/**
 * 产出登记去向类型 / 明细。对齐 Web src/utils/outputDestination.js。
 * 界面选 destinationKind，持久化仍写 equipmentId / locationId / holdStepNo。
 */
import { deviceLabelById, getEquipment, listUsableDevices } from '@/mock/stepEquipment'
import { getProcessById } from '@/mock/processConfig'
import {
  createsOutputBatchDisposition,
  isStockOutputDisposition,
  locationKindForDisposition,
  outputDestinationRequiresLocation,
} from '@/utils/batchExecution'

export const OUTPUT_DESTINATION_KIND = {
  STEP_WIP: 'step_wip',
  OTHER_EQUIP: 'other_equip',
  ORDER_STEP: 'order_step',
  STOCK: 'stock',
  STOCK_WAREHOUSE: 'stock_warehouse',
  STOCK_TANK: 'stock_tank',
}

export const OUTPUT_DESTINATION_KIND_LABEL = {
  [OUTPUT_DESTINATION_KIND.STEP_WIP]: '本步设备在制',
  [OUTPUT_DESTINATION_KIND.OTHER_EQUIP]: '其他设备',
  [OUTPUT_DESTINATION_KIND.ORDER_STEP]: '回填工序',
  [OUTPUT_DESTINATION_KIND.STOCK]: '仓库/储罐',
  [OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE]: '仓库',
  [OUTPUT_DESTINATION_KIND.STOCK_TANK]: '储罐',
}

export function isStockDestinationKind(kind) {
  const value = String(kind || '').trim()
  return (
    value === OUTPUT_DESTINATION_KIND.STOCK ||
    value === OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE ||
    value === OUTPUT_DESTINATION_KIND.STOCK_TANK
  )
}

function stockKindFilterFromDestinationKind(kind) {
  if (kind === OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE) return 'silo'
  if (kind === OUTPUT_DESTINATION_KIND.STOCK_TANK) return 'tank'
  return ''
}

export function resolveStepExecutionEquipmentId(order, stepNo) {
  const step = (order?.steps || []).find((row) => Number(row.stepNo) === Number(stepNo))
  const single = String(step?.equipmentId || '').trim()
  if (single) return single
  const ids = Array.isArray(step?.equipmentIds) ? step.equipmentIds : []
  return String(ids[0] || '').trim()
}

export function stepEquipmentOption(order, stepNo) {
  const id = resolveStepExecutionEquipmentId(order, stepNo)
  if (!id) return null
  return {
    value: id,
    label: deviceLabelById(id) || id,
  }
}

export function listOutputEquipmentOptions() {
  return listUsableDevices().map((row) => ({
    value: row.id,
    label: row.code ? `${row.code} ${row.name}` : row.name || row.id,
  }))
}

export function encodeHoldStepOptionValue(orderId, stepNo) {
  const oid = String(orderId || '').trim()
  const step = Number(stepNo)
  if (!oid || !(step > 0)) return ''
  return `${oid}::${step}`
}

export function parseHoldStepOptionValue(value) {
  const text = String(value ?? '').trim()
  if (!text) return { orderId: '', stepNo: null }
  const sep = text.lastIndexOf('::')
  if (sep <= 0) {
    const step = Number(text)
    return { orderId: '', stepNo: step > 0 ? step : null }
  }
  return {
    orderId: text.slice(0, sep).trim(),
    stepNo: Number(text.slice(sep + 2)) > 0 ? Number(text.slice(sep + 2)) : null,
  }
}

function stepsOfOrder(order) {
  if (Array.isArray(order?.routeSnapshot) && order.routeSnapshot.length) return order.routeSnapshot
  if (Array.isArray(order?.steps) && order.steps.length) return order.steps
  return []
}

function holdProcessLabelOfStep(step) {
  const pid = String(step?.processId || '').trim()
  if (pid) {
    const proc = getProcessById(pid)
    if (proc?.name) return String(proc.name).trim()
  }
  const processName = String(step?.processName || '').trim()
  if (processName) return processName
  return String(step?.name || `步骤${step?.stepNo || ''}`).trim()
}

/**
 * 回填工序选项：按工序去重（同一工序多阶段只出一条）。
 * @param {object} order
 * @param {object[]} [siblingOrders] 主令下各配方代表子令
 */
export function listOutputHoldStepOptions(order, siblingOrders = []) {
  const siblings = Array.isArray(siblingOrders) ? siblingOrders.filter(Boolean) : []
  let sources = []
  if (siblings.length) {
    const seen = new Set()
    siblings.forEach((row) => {
      const key = String(row.stageId || row.formulaId || row.id || '')
      if (!key || seen.has(key)) return
      seen.add(key)
      sources.push(row)
    })
  } else if (order) {
    sources = [order]
  }
  const multi = sources.length > 1
  return sources.flatMap((src) => {
    const formulaName = String(src.formulaName || '').trim() || '配方'
    const seenProcess = new Set()
    const opts = []
    stepsOfOrder(src).forEach((step) => {
      const stepNo = Number(step.stepNo)
      if (!(stepNo > 0)) return
      const processId = String(step.processId || '').trim()
      const dedupeKey = processId || `step:${stepNo}`
      if (seenProcess.has(dedupeKey)) return
      seenProcess.add(dedupeKey)
      const processLabel = holdProcessLabelOfStep(step)
      opts.push({
        value: encodeHoldStepOptionValue(src.id, stepNo),
        label: multi ? `${formulaName} · ${processLabel}` : processLabel,
        orderId: src.id,
        stepNo,
        processId,
        formulaName,
        equipmentId: String(step.equipmentId || step.equipmentIds?.[0] || '').trim(),
      })
    })
    return opts
  })
}

/** 已存 holdStepNo 映射到按工序汇总后的选项 value */
export function resolveHoldStepSelectValue({ options, orderId, holdStepNo, holdOrder }) {
  const oid = String(orderId || '').trim()
  const stepNo = Number(holdStepNo)
  if (!oid || !(stepNo > 0)) return undefined
  const list = Array.isArray(options) ? options : []
  const step = stepsOfOrder(holdOrder).find((row) => Number(row.stepNo) === stepNo)
  const processId = String(step?.processId || '').trim()
  if (processId) {
    const byProcess = list.find(
      (opt) => String(opt.orderId) === oid && String(opt.processId || '') === processId,
    )
    if (byProcess) return byProcess.value
  }
  const exact = list.find((opt) => String(opt.orderId) === oid && Number(opt.stepNo) === stepNo)
  if (exact) return exact.value
  return encodeHoldStepOptionValue(oid, stepNo) || undefined
}

/**
 * @param {Array} locations ensure().locations
 * @param {string} disposition
 * @param {{ destinationKind?: string }} [opts]
 */
export function filterOutputLocations(locations, disposition, opts = {}) {
  const byDisp = locationKindForDisposition(disposition)
  const byKind = stockKindFilterFromDestinationKind(opts.destinationKind)
  const kind = byKind || byDisp
  return (locations || [])
    .filter((row) => {
      if (!kind) return true
      const rowKind = row.kind === 'tank' ? 'tank' : 'silo'
      return rowKind === kind
    })
    .map((row) => {
      const rowKind = row.kind === 'tank' ? 'tank' : 'silo'
      return {
        id: row.id,
        name: row.name,
        kind: rowKind,
        label: row.name || row.id,
      }
    })
}

export function listOutputDestinationKindOptions(disposition) {
  const disp = String(disposition || '').trim()
  if (disp === 'warehouse') {
    return [
      {
        value: OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE,
        label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE],
      },
    ]
  }
  if (disp === 'tank') {
    return [
      {
        value: OUTPUT_DESTINATION_KIND.STOCK_TANK,
        label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STOCK_TANK],
      },
    ]
  }
  if (outputDestinationRequiresLocation(disp)) {
    return [
      {
        value: OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE,
        label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE],
      },
      {
        value: OUTPUT_DESTINATION_KIND.STOCK_TANK,
        label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STOCK_TANK],
      },
    ]
  }
  const options = [
    {
      value: OUTPUT_DESTINATION_KIND.STEP_WIP,
      label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STEP_WIP],
    },
    {
      value: OUTPUT_DESTINATION_KIND.OTHER_EQUIP,
      label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.OTHER_EQUIP],
    },
    {
      value: OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE,
      label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE],
    },
    {
      value: OUTPUT_DESTINATION_KIND.STOCK_TANK,
      label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.STOCK_TANK],
    },
  ]
  if (disp === 'reuse') {
    options.splice(2, 0, {
      value: OUTPUT_DESTINATION_KIND.ORDER_STEP,
      label: OUTPUT_DESTINATION_KIND_LABEL[OUTPUT_DESTINATION_KIND.ORDER_STEP],
    })
  }
  return options
}

export function defaultOutputDestinationKind(disposition) {
  const disp = String(disposition || '').trim()
  if (disp === 'warehouse') return OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE
  if (disp === 'tank') return OUTPUT_DESTINATION_KIND.STOCK_TANK
  if (outputDestinationRequiresLocation(disp)) return OUTPUT_DESTINATION_KIND.STOCK_WAREHOUSE
  return OUTPUT_DESTINATION_KIND.STEP_WIP
}

/** 切换去向类型时同步 equipmentId / locationId / holdStepNo（互斥） */
export function applyOutputDestinationKind(record, order, locations = []) {
  if (!record) return
  const kind = record.destinationKind
  const stepNo = record.stepNo
  const stepEquip = resolveStepExecutionEquipmentId(order, stepNo)
  if (kind === OUTPUT_DESTINATION_KIND.STEP_WIP) {
    record.equipmentId = stepEquip
    record.locationId = ''
    record.holdStepNo = null
    record.holdOrderId = ''
  } else if (kind === OUTPUT_DESTINATION_KIND.OTHER_EQUIP) {
    record.locationId = ''
    record.holdStepNo = null
    record.holdOrderId = ''
    if (!record.destinationEquipTouched) record.equipmentId = ''
  } else if (kind === OUTPUT_DESTINATION_KIND.ORDER_STEP) {
    record.locationId = ''
    if (record.holdStepNo != null && record.holdStepNo !== '') {
      const target = record.holdOrder || order
      const step = (target?.steps || target?.routeSnapshot || []).find(
        (row) => Number(row.stepNo) === Number(record.holdStepNo),
      )
      const eq = String(step?.equipmentId || step?.equipmentIds?.[0] || '').trim()
      if (eq && !record.destinationEquipTouched) record.equipmentId = eq
    } else if (!record.destinationEquipTouched) {
      record.equipmentId = ''
    }
  } else if (isStockDestinationKind(kind)) {
    record.equipmentId = ''
    record.holdStepNo = null
    record.holdOrderId = ''
    const loc = String(record.locationId || '').trim()
    if (loc) {
      const allowed = new Set(
        filterOutputLocations(locations, record.disposition, { destinationKind: kind }).map(
          (opt) => opt.id,
        ),
      )
      if (!allowed.has(loc)) record.locationId = ''
    }
  }
}

export function initOutputDestinationDraft({
  order,
  stepNo,
  disposition,
  locations = [],
  preferLocationId = '',
}) {
  const destinationKind = defaultOutputDestinationKind(disposition)
  const draft = {
    destinationKind,
    equipmentId: '',
    locationId: '',
    holdStepNo: null,
    destinationEquipTouched: false,
  }
  const row = { ...draft, stepNo, disposition }
  if (isStockDestinationKind(destinationKind)) {
    const places = filterOutputLocations(locations, disposition, { destinationKind })
    const prefer = String(preferLocationId || '').trim()
    draft.locationId =
      (prefer && places.some((p) => p.id === prefer) ? prefer : '') || places[0]?.id || ''
  } else {
    applyOutputDestinationKind(row, order, locations)
    draft.equipmentId = row.equipmentId || ''
    draft.locationId = row.locationId || ''
    draft.holdStepNo = row.holdStepNo
  }
  return draft
}

export function formatOutputDestinationText({
  locationId,
  locationName,
  equipmentId,
  holdStepNo,
  holdOrderId,
  order,
  holdOrder,
}) {
  const parts = []
  if (locationId || locationName) {
    parts.push(locationName || locationId)
  }
  if (equipmentId) {
    parts.push(`设备 ${deviceLabelById(equipmentId) || equipmentId}`)
  }
  if (holdStepNo != null && holdStepNo !== '' && Number(holdStepNo) > 0) {
    const target = holdOrder || order
    const step = stepsOfOrder(target).find((row) => Number(row.stepNo) === Number(holdStepNo))
    const processText = step ? holdProcessLabelOfStep(step) : String(holdStepNo)
    const formulaName = String(target?.formulaName || '').trim()
    const cross =
      holdOrderId && order?.id && String(holdOrderId) !== String(order.id) && formulaName
    parts.push(cross ? `回填 ${formulaName} · ${processText}` : `回填 ${processText}`)
  }
  return parts.length ? parts.join(' · ') : ''
}

export {
  createsOutputBatchDisposition,
  isStockOutputDisposition,
  outputDestinationRequiresLocation,
  getEquipment,
}
