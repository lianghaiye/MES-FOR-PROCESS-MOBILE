/**
 * 与 Web 同一套仓库直扣规则，读取 i_doms_function_params / 仓库 / 工作中心。
 */

const FUNCTION_PARAM_KEY = 'i_doms_function_params'
const WAREHOUSE_KEY = 'i_doms_warehouses'
const WORK_CENTER_KEY = 'i_doms_work_centers'
const LINE_SIDE_CATEGORY = '线边仓'

const FALLBACK_WAREHOUSES = [
  {
    id: 'wh-002',
    name: '库线边仓',
    categoryName: '线边仓',
    workCenter: '机械中心',
    enabled: true,
  },
  {
    id: 'wh-004',
    name: '原料仓',
    categoryName: '线边仓',
    workCenter: '默认工厂',
    enabled: true,
  },
]

const FALLBACK_CENTERS = [
  { id: 'wc-default', name: '默认工厂', code: 'WC-DEFAULT', parentId: 'wc-co' },
  { id: 'wc-acid-1', name: '酸浸一线', code: 'WC-ACID-01', parentId: 'wc-default' },
  { id: 'wc-acid-2', name: '酸浸二线', code: 'WC-ACID-02', parentId: 'wc-default' },
  { id: 'wc-react', name: '反应车间', code: 'WC-REACT', parentId: 'wc-default' },
]

function readStorage(key) {
  try {
    let raw = null
    try {
      raw = uni.getStorageSync(key)
    } catch {
      /* ignore */
    }
    if (!raw && typeof localStorage !== 'undefined') raw = localStorage.getItem(key)
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return null
  }
}

export function isWarehouseDirectDeductEnabled() {
  return Boolean(readStorage(FUNCTION_PARAM_KEY)?.enableWarehouseDirectDeduct)
}

function listWarehouses() {
  const parsed = readStorage(WAREHOUSE_KEY)
  const rows = parsed?.warehouses || parsed
  return Array.isArray(rows) && rows.length ? rows : FALLBACK_WAREHOUSES
}

function listCenters() {
  const parsed = readStorage(WORK_CENTER_KEY)
  const rows = Array.isArray(parsed) ? parsed : parsed?.centers
  return Array.isArray(rows) && rows.length ? rows : FALLBACK_CENTERS
}

function isLineSideWarehouse(warehouse) {
  if (!warehouse || warehouse.enabled === false) return false
  return warehouse.categoryName === LINE_SIDE_CATEGORY || warehouse.categoryId === 'wcat-002'
}

function workCenterBindKeys(workCenterIdOrName) {
  const keys = new Set()
  const raw = String(workCenterIdOrName || '').trim()
  if (!raw) return keys
  keys.add(raw)
  const centers = listCenters()
  let current =
    centers.find((row) => row.id === raw) || centers.find((row) => row.name === raw) || null
  let guard = 0
  while (current && guard < 12) {
    guard += 1
    if (current.id) keys.add(String(current.id))
    if (current.name) keys.add(String(current.name))
    if (current.code) keys.add(String(current.code))
    current = current.parentId ? centers.find((row) => row.id === current.parentId) : null
  }
  return keys
}

function warehouseBoundToWorkCenter(warehouse, workCenterIdOrName) {
  const bound = String(warehouse?.workCenter || '').trim()
  if (!bound) return false
  return workCenterBindKeys(workCenterIdOrName).has(bound)
}

function findWarehouseForLocation(locationId, locationName = '') {
  const id = String(locationId || '').trim()
  const name = String(locationName || '').trim()
  const warehouses = listWarehouses()
  return (
    warehouses.find((row) => id && row.id === id) ||
    warehouses.find((row) => name && row.name === name) ||
    warehouses.find((row) => id && row.name === id) ||
    null
  )
}

export function resolveOrderWorkCenterKey(order) {
  return (
    String(order?.workCenterId || '').trim() ||
    String(order?.workCenter || '').trim() ||
    String(order?.workshop || '').trim()
  )
}

export function listFreshFeedWarehouses(order) {
  const enabled = listWarehouses().filter((row) => row && row.enabled !== false)
  if (isWarehouseDirectDeductEnabled()) return enabled
  const key = resolveOrderWorkCenterKey(order)
  return enabled.filter((row) => isLineSideWarehouse(row) && warehouseBoundToWorkCenter(row, key))
}

export function isFreshFeedLocationAllowed(location, order) {
  if (!location) return false
  if (location.kind === 'tank') return true
  const warehouse = findWarehouseForLocation(location.id, location.name)
  if (isWarehouseDirectDeductEnabled()) {
    if (warehouse) return warehouse.enabled !== false
    return true
  }
  if (warehouse) {
    return (
      isLineSideWarehouse(warehouse) &&
      warehouseBoundToWorkCenter(warehouse, resolveOrderWorkCenterKey(order))
    )
  }
  return true
}

export function isFreshFeedBatchAllowed(batch, locations, order) {
  const location =
    (locations || []).find((row) => row.id === batch?.locationId) || {
      id: batch?.locationId,
      name: batch?.locationName,
      kind: 'silo',
    }
  if (location.kind === 'tank') return true
  return isFreshFeedLocationAllowed(location, order)
}
