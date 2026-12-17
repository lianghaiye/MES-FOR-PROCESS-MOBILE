/** 流程领料可选物料，与批次指令计划投料同一套主数据 */

export const PROCESS_MATERIALS = [
  {
    id: 'h2so4',
    itemType: '物料',
    code: 'RM-H2SO4',
    name: '硫酸',
    spec: 'H2SO4 98%',
    unit: 'kg',
    warehouse: '原材料仓',
  },
  {
    id: 'li-conc',
    itemType: '物料',
    code: 'RM-LI-CONC',
    name: '碳酸锂精矿',
    spec: 'Li2O 5.5%',
    unit: 'kg',
    warehouse: '原材料仓',
  },
  {
    id: 'alkali',
    itemType: '物料',
    code: 'RM-NAOH',
    name: '液碱',
    spec: 'NaOH 32%',
    unit: 'kg',
    warehouse: '原材料仓',
  },
  {
    id: 'soda',
    itemType: '物料',
    code: 'RM-NA2CO3',
    name: '纯碱',
    spec: '工业级',
    unit: 'kg',
    warehouse: '原材料仓',
  },
  {
    id: 'drier',
    itemType: '物料',
    code: 'RM-DRIER',
    name: '催干剂',
    spec: '钴锰复合',
    unit: 'g',
    warehouse: '原材料仓',
  },
  {
    id: 'li2co3',
    itemType: '产品',
    code: 'LI2CO3-BAT',
    name: '电池级碳酸锂',
    spec: '主含量 ≥99.5%',
    unit: 'kg',
    warehouse: '成品仓',
  },
]

/** 物料主单位（与 Web itemUnit 同口径，缺省不写死 kg） */
export function itemUnit(itemId) {
  const row = PROCESS_MATERIALS.find((item) => item.id === itemId)
  return row?.unit || ''
}

export function searchProcessMaterials(keyword = '') {
  const kw = String(keyword || '').trim().toLowerCase()
  if (!kw) return PROCESS_MATERIALS
  return PROCESS_MATERIALS.filter((item) =>
    [item.name, item.code, item.spec].join(' ').toLowerCase().includes(kw),
  )
}
