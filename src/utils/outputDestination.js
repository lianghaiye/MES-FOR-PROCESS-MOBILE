/**
 * 产出登记去向类型 / 明细。对齐 Web src/utils/outputDestination.js。
 * 界面选 destinationKind，持久化仍写 equipmentId / locationId / holdStepNo。
 */
import { deviceLabelById, getEquipment, listUsableDevices } from '@/mock/stepEquipment'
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
  [OUTPUT_DESTINATION_KIND.ORDER_STEP]: '本单阶段',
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

export function listOutputHoldStepOptions(order) {
  return (order?.steps || []).map((row) => ({
    value: Number(row.stepNo),
    label: `${row.stepNo} ${row.name || ''}`.trim(),
  }))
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
  } else if (kind === OUTPUT_DESTINATION_KIND.OTHER_EQUIP) {
    record.locationId = ''
    record.holdStepNo = null
    if (!record.destinationEquipTouched) record.equipmentId = ''
  } else if (kind === OUTPUT_DESTINATION_KIND.ORDER_STEP) {
    record.locationId = ''
    if (record.holdStepNo != null && record.holdStepNo !== '') {
      const step = (order?.steps || []).find(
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
  order,
}) {
  const parts = []
  if (locationId || locationName) {
    parts.push(locationName || locationId)
  }
  if (equipmentId) {
    parts.push(`设备 ${deviceLabelById(equipmentId) || equipmentId}`)
  }
  if (holdStepNo != null && holdStepNo !== '' && Number(holdStepNo) > 0) {
    const step = (order?.steps || []).find((row) => Number(row.stepNo) === Number(holdStepNo))
    const label = step ? `${holdStepNo} ${step.name || ''}`.trim() : String(holdStepNo)
    parts.push(`回填 ${label}`)
  }
  return parts.length ? parts.join(' · ') : ''
}

export {
  createsOutputBatchDisposition,
  isStockOutputDisposition,
  outputDestinationRequiresLocation,
  getEquipment,
}
