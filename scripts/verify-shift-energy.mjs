import {
  deleteShiftEnergyReport,
  listShiftEnergyReports,
  resetShiftEnergyDemo,
  saveShiftEnergyReport,
} from '../src/utils/shiftEnergyReportBridge.js'

const memory = {}
globalThis.uni = {
  getStorageSync(key) {
    return memory[key] || ''
  },
  setStorageSync(key, value) {
    memory[key] = value
  },
}

let failed = 0
function assert(cond, message) {
  if (!cond) {
    failed += 1
    console.error('FAIL', message)
  }
}

resetShiftEnergyDemo()
assert(listShiftEnergyReports().length === 3, '演示数据应有 3 条')

try {
  saveShiftEnergyReport({ date: '2026-11-18', shift: 'day', workshop: 'acid_leach', electricityKwh: 0 }, '', '管理员')
  assert(false, '全空不能保存')
} catch (error) {
  assert(error.message.includes('至少填写'), error.message)
}

try {
  saveShiftEnergyReport(
    { date: '2026-11-18', shift: 'day', workshop: 'packaging', electricityKwh: -1 },
    '',
    '管理员',
  )
  assert(false, '用电不能为负')
} catch (error) {
  assert(error.message.includes('不能为负'), error.message)
}

const created = saveShiftEnergyReport(
  {
    date: '2026-11-18',
    shift: 'night',
    workshop: 'precip',
    electricityKwh: '100.126',
    steamTon: '',
    downtimeHours: '1.2',
    downtimeReason: '压滤机',
  },
  '',
  '管理员',
)
assert(created.electricityKwh === 100.13, '用电保留两位')
assert(created.downtimeHours === 1.2, '停时保留')
assert(created.source === 'mobile', '来源是小程序')

const covered = saveShiftEnergyReport(
  {
    date: '2026-11-18',
    shift: 'night',
    workshop: 'precip',
    steamTon: 1.5,
  },
  '',
  '管理员',
)
assert(covered.id === created.id, '同一天同一班同一车间覆盖原记录')
assert(covered.steamTon === 1.5, '覆盖后蒸汽更新')
assert(listShiftEnergyReports({ workshop: 'precip' }).length === 1, '覆盖后仍只有一条')

deleteShiftEnergyReport(created.id)
assert(listShiftEnergyReports({ workshop: 'precip' }).length === 0, '删除后不再出现')

if (failed) {
  console.error(`${failed} failed`)
  process.exit(1)
}
console.log('shift energy rules ok')
