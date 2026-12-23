/**
 * 设备任务数据层：转发 WEB 同源 bridge
 */
export {
  EQUIPMENT_STORAGE_KEY,
  EQ_BIZ_TYPE,
  EQ_BIZ_TYPE_META,
  getEqBizTypeMeta,
  loadEquipmentState,
  saveEquipmentState,
  ensureEquipmentDemoSeed,
  getEquipmentTaskList,
  getEquipmentTaskTabCounts,
  getEquipmentPendingCounts,
  getEquipmentTaskById,
  listPatrolRouteProgress,
  submitCheckTask,
  submitMaintainTask,
  claimRepairOrder,
  finishRepairOrderMobile,
  listEnabledSpareParts,
  formatSpareUsageLine,
  isLinePending,
  repairDeviceText,
} from '@/utils/equipmentTaskBridge'

export {
  resolveExecutorNames,
  resolveOperatorName,
  getVisibilityContext,
} from '@/utils/equipmentTaskVisibility'
