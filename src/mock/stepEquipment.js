/**
 * 本步候选设备：与 Web 同源 i_doms_equipment_v1，按实时状态校验（维修中/报废不可选）。
 */
import {
  ensureEquipmentDemoSeed,
  loadEquipmentState,
} from '@/utils/equipmentTaskBridge'

export const EQUIPMENT_UNUSABLE = new Set(['维修中', '报废'])

/** 无 Storage 时的流程演示兜底（与 Web 设备种子 id 对齐） */
const FALLBACK_DEVICES = [
  { id: 'eq-d-1', code: 'EQ-R-101', name: '配料罐 R-101', status: '在用' },
  { id: 'eq-d-2', code: 'EQ-R-201', name: '反应釜 R-201', status: '在用' },
  { id: 'eq-d-3', code: 'EQ-F-301', name: '板框过滤机 F-301', status: '在用' },
  { id: 'eq-d-6', code: 'EQ-T-601', name: '成品罐 T-601', status: '在用' },
]

const IDS_BY_STEP_NAME = {
  配料: ['eq-d-1'],
  投料: ['eq-d-1'],
  净化: ['eq-d-2', 'eq-d-1'],
  浸出: ['eq-d-2'],
  压滤产出: ['eq-d-3'],
  成品入库: ['eq-d-6'],
}

function listStoredDevices() {
  try {
    ensureEquipmentDemoSeed()
  } catch {
    /* ignore */
  }
  try {
    const state = loadEquipmentState()
    if (Array.isArray(state.devices) && state.devices.length) {
      return state.devices.map((d) => ({
        id: d.id,
        code: d.code || '',
        name: d.name || d.code || d.id,
        status: d.status || '在用',
      }))
    }
  } catch {
    /* ignore */
  }
  return FALLBACK_DEVICES.map((row) => ({ ...row }))
}

export function defaultEquipmentIds(stepName) {
  const ids = IDS_BY_STEP_NAME[stepName]
  return ids ? [...ids] : ['eq-d-2']
}

/** 旧缓存里的步骤没有候选设备时补上，已有的不覆盖。 */
export function fillStepEquipment(step) {
  if (!step) return false
  if (Array.isArray(step.equipmentIds) && step.equipmentIds.length) return false
  step.equipmentIds = defaultEquipmentIds(step.name)
  return true
}

export function getEquipment(id) {
  if (!id) return null
  return listStoredDevices().find((row) => row.id === id) || null
}

function configuredEquipmentIds(step) {
  if (Array.isArray(step?.equipmentIds) && step.equipmentIds.length) return step.equipmentIds
  const single = String(step?.equipmentId || '').trim()
  return single ? [single] : []
}

function usableDevices() {
  return listStoredDevices().filter((row) => row?.id && !EQUIPMENT_UNUSABLE.has(row.status))
}

/** 全部可用设备（产出去向「其他设备」等） */
export function listUsableDevices() {
  return usableDevices().map((row) => ({
    id: row.id,
    code: row.code || '',
    name: row.name || row.code || row.id,
    status: row.status || '在用',
  }))
}

export function deviceLabelById(id) {
  const device = getEquipment(id)
  if (!device) return String(id || '').trim()
  return device.code ? `${device.code} ${device.name}` : device.name || device.id
}

export function stepEquipmentOptions(step) {
  const ids = configuredEquipmentIds(step)
  if (ids.length) return ids.map((id) => getEquipment(id)).filter(Boolean)
  return usableDevices()
}

export function assertExecutionEquipment(step, equipmentId) {
  const configured = configuredEquipmentIds(step)
  const options = stepEquipmentOptions(step)
  const stepLabel = step?.name || '本步'
  const selectedId = String(equipmentId || '').trim()
  if (!selectedId) throw new Error(`请选择「${stepLabel}」的执行设备`)
  if (configured.length && !options.some((row) => row.id === selectedId)) {
    throw new Error('执行设备须在本步候选设备内')
  }
  const device = options.find((row) => row.id === selectedId) || getEquipment(selectedId)
  if (!device) throw new Error('所选设备不存在')
  if (EQUIPMENT_UNUSABLE.has(device.status)) {
    throw new Error(`${device.name} 当前${device.status}，不能作为执行设备`)
  }
  return device
}
