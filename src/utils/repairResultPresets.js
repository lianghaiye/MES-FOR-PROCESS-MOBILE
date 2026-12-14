/** 与 Web src/mock/repairResultPresets.js 保持同一组文案。 */
export const REPAIR_RESULT_PRESETS = [
  '更换易损件/备件',
  '紧固松动部位',
  '清洁除尘',
  '润滑加油',
  '调整参数/限位',
  '更换密封件',
  '线路检修/重新接线',
  '更换传感器',
  '急停/联锁复位',
  '校准对零',
  '清理堵塞',
  '更换滤芯/滤网',
  '软件/PLC 复位重启',
  '复位后试机正常',
  '已排除误报，设备正常',
  '其他',
]

function splitResult(text) {
  return String(text || '')
    .split(/[;；]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function detectRepairResultPresets(text) {
  const parts = new Set(splitResult(text))
  return REPAIR_RESULT_PRESETS.filter((label) => parts.has(label))
}

export function toggleRepairResultPreset(text, label, selected) {
  const set = new Set(selected || [])
  let parts = splitResult(text)
  if (set.has(label)) {
    set.delete(label)
    parts = parts.filter((part) => part !== label)
  } else {
    set.add(label)
    if (!parts.includes(label)) parts.push(label)
  }
  return { text: parts.join('；'), selected: REPAIR_RESULT_PRESETS.filter((item) => set.has(item)) }
}
