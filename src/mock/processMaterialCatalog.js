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

/** 化验「选择更多」可选的流程物料，覆盖 Web 产品/物料主数据里的中间体与副产 */
export const PROCESS_ASSAY_ITEMS = [
  { id: 'pi-resin', itemType: '物料', code: 'RM-RESIN', name: '醇酸树脂', unit: 'kg' },
  { id: 'pi-solvent', itemType: '物料', code: 'RM-SOLVENT', name: '溶剂', unit: 'kg' },
  { id: 'pi-alkyd-base', itemType: '产品', code: 'SF-ALKYD', name: '醇酸树脂液', unit: 'kg' },
  { id: 'pi-pigment', itemType: '物料', code: 'RM-TIO2', name: '钛白粉', unit: 'kg' },
  { id: 'pi-drier', itemType: '物料', code: 'RM-DRIER', name: '催干剂', unit: 'g' },
  { id: 'pi-paint', itemType: '产品', code: 'FG-PAINT', name: '醇酸面漆', unit: 'kg' },
  { id: 'pi-custom-paint', itemType: '产品', code: 'FG-PAINT-CUS', name: '客户指定色漆', unit: 'kg' },
  { id: 'pi-residue', itemType: '产品', code: 'WS-RESIDUE', name: '蒸馏残渣', unit: 'kg' },
  { id: 'pi-thinner', itemType: '产品', code: 'BP-THINNER', name: '回收稀料', unit: 'kg' },
  { id: 'pi-black-powder', itemType: '物料', code: 'RM-LI-BLACK', name: '含锂黑粉', unit: 't' },
  { id: 'pi-sulfuric', itemType: '物料', code: 'RM-H2SO4', name: '硫酸', unit: 't' },
  { id: 'pi-defluor', itemType: '物料', code: 'RM-DEFLUOR', name: '除氟剂', unit: 't' },
  { id: 'pi-soda', itemType: '物料', code: 'RM-SODA', name: '纯碱', unit: 't' },
  { id: 'pi-caustic', itemType: '物料', code: 'RM-NAOH', name: '片碱', unit: 't' },
  { id: 'pi-pfs', itemType: '物料', code: 'RM-PFS', name: '聚合硫酸铁', unit: 't' },
  { id: 'pi-licarbon', itemType: '产品', code: 'FG-LIC-IND', name: '工业级碳酸锂', unit: 't' },
  { id: 'pi-acid-brine', itemType: '产品', code: 'IM-BRINE-ACID', name: '酸浸卤水', unit: 't' },
  { id: 'pi-acid-slag', itemType: '产品', code: 'BP-ACID-SLAG', name: '酸浸渣', unit: 't' },
  { id: 'pi-f-slag', itemType: '产品', code: 'WS-F-SLAG', name: '氟钙镁渣', unit: 't' },
  { id: 'pi-wash-water', itemType: '产品', code: 'RC-WASH-WATER', name: '洗渣水', unit: 't' },
  { id: 'pi-mother-liquor', itemType: '产品', code: 'RC-MOTHER-LIQ', name: '沉锂母液', unit: 't' },
  { id: 'pi-acid-slurry', itemType: '产品', code: 'ACID-SLURRY', name: '酸浸浆料', unit: 't' },
  { id: 'li-ore', itemType: '物料', code: 'LI-ORE', name: '锂矿石', unit: 'kg' },
  { id: 'pi-f-slag-wash', itemType: '产品', code: 'F-SLAG-WASH', name: '洗涤氟渣', unit: 't' },
  { id: 'pi-al-slurry', itemType: '产品', code: 'IM-AL-SLURRY', name: '含锂浆料', unit: 't' },
  { id: 'pi-al-crude-brine', itemType: '产品', code: 'IM-AL-CRUDE', name: '粗卤水', unit: 't' },
  { id: 'pi-al-leach1-slag', itemType: '产品', code: 'BP-AL-LEACH1', name: '一次酸浸渣', unit: 't' },
  { id: 'pi-al-leach2-slag', itemType: '产品', code: 'BP-AL-LEACH2', name: '二次酸浸渣', unit: 't' },
  { id: 'pi-al-wash1-slag', itemType: '产品', code: 'IM-AL-WASH1', name: '一次洗渣', unit: 't' },
  { id: 'pi-al-black-slag', itemType: '产品', code: 'WS-AL-BLACK', name: '黑渣', unit: 't' },
  { id: 'pi-al-refined-brine', itemType: '产品', code: 'IM-AL-REFINED', name: '精卤水', unit: 't' },
  { id: 'pi-al-yellow-slag', itemType: '产品', code: 'WS-AL-YELLOW', name: '黄渣', unit: 't' },
  { id: 'pi-al-high-acid', itemType: '产品', code: 'RC-AL-HIGH-ACID', name: '高酸水', unit: 't' },
  { id: 'pi-al-low-acid', itemType: '产品', code: 'RC-AL-LOW-ACID', name: '低酸水', unit: 't' },
  { id: 'pi-al-lime', itemType: '物料', code: 'RM-AL-LIME', name: '石灰浆', unit: 't' },
  { id: 'pi-lp-pur1', itemType: '产品', code: 'IM-LP-PUR1', name: '一次净化液', unit: 't' },
  { id: 'pi-lp-pur2', itemType: '产品', code: 'IM-LP-PUR2', name: '二次净化液', unit: 't' },
  { id: 'pi-lp-f-slag', itemType: '产品', code: 'WS-LP-F', name: '氟渣', unit: 't' },
  { id: 'pi-lp-camg-slag', itemType: '产品', code: 'WS-LP-CAMG', name: '钙镁渣', unit: 't' },
  { id: 'pi-lp-li3po4', itemType: '产品', code: 'FG-LP-LI3PO4', name: '磷酸锂', unit: 't' },
  { id: 'pi-lp-tail', itemType: '产品', code: 'IM-LP-TAIL', name: '沉锂尾水', unit: 't' },
  { id: 'pi-lp-decarb', itemType: '产品', code: 'IM-LP-DECARB', name: '脱碳液', unit: 't' },
  { id: 'pi-lp-dephos', itemType: '产品', code: 'IM-LP-DEPHOS', name: '除磷液', unit: 't' },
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
