/**
 * 扫批次码演示入库：批次号与 Web 流程入库演示单对齐。
 * 当天流程库存批先占用 B-YYMMDD-001 起的号，入库预占从其后继续。
 */

const TODAY_PROCESS_LOT_COUNT = 7

function pad(n) {
  return String(n).padStart(2, '0')
}

function todayParts(base = new Date()) {
  const yy = String(base.getFullYear()).slice(-2)
  const mm = pad(base.getMonth() + 1)
  const dd = pad(base.getDate())
  return {
    date: `${base.getFullYear()}-${mm}-${dd}`,
    prefix: `B-${yy}${mm}${dd}-`,
  }
}

function shiftDate(daysAgo, time) {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return { date, at: time ? `${date} ${time}` : date }
}

function line(partial) {
  return {
    specModel: '',
    unit: 'kg',
    warehouse: '',
    lineStatus: '',
    content: null,
    expiryDate: '',
    barcodeBatchNo: '',
    ...partial,
  }
}

/** 与 Web 当前入库单列表顺序一致，预占号才能对上已打印标签。 */
export function buildBatchScanInboundDemoOrders() {
  const t0 = shiftDate(0, '08:20:00')
  const t1 = shiftDate(1, '10:15:00')
  const t2 = shiftDate(2, '14:40:00')
  const t3 = shiftDate(3, '11:05:00')
  return [
    {
      id: 'ib-demo-rejected',
      docNo: 'IB-DEMO-REJECT-001',
      inboundType: '采购入库',
      status: '已拒绝',
      supplier: '流程原料供应商',
      sourceWorkshop: '',
      warehouse: '原料仓',
      inboundDate: t3.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'RM-DRIER',
          itemName: '催干剂',
          qty: 10,
          stockQty: 10,
          content: 0.06,
          warehouse: '助剂架',
          lineStatus: '已拒绝',
        }),
      ],
    },
    {
      id: 'ib-demo-other-manual',
      docNo: 'IB-DEMO-OTHER-001',
      inboundType: '其他入库',
      status: '待入库',
      supplier: '',
      sourceWorkshop: '',
      warehouse: '颜料仓',
      inboundDate: t1.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'RM-TIO2',
          itemName: '钛白粉',
          qty: 50,
          stockQty: 50,
          content: 1,
          warehouse: '颜料仓',
          lineStatus: '待入库',
        }),
      ],
    },
    {
      id: 'ib-demo-prod-done',
      docNo: 'IB-DEMO-PROD-DONE',
      inboundType: '生产入库',
      sourceType: '批次指令',
      status: '已入库',
      supplier: '',
      sourceWorkshop: '酸浸一线',
      sourceOrderNo: 'BO-LICARBON-001',
      warehouse: '工碳库',
      inboundDate: t3.date,
      confirmedAt: t3.at,
      lineItems: [
        line({
          itemCode: 'FG-LIC-IND',
          itemName: '工业级碳酸锂',
          qty: 640,
          stockQty: 640,
          content: 0.985,
          warehouse: '工碳库',
          lineStatus: '已入库',
        }),
      ],
    },
    {
      id: 'ib-demo-po-partial',
      docNo: 'IB-DEMO-PO-002',
      inboundType: '采购入库',
      status: '部分入库',
      supplier: '流程原料供应商',
      sourceWorkshop: '',
      warehouse: '原料仓',
      inboundDate: t2.date,
      confirmedAt: t2.at,
      lineItems: [
        line({
          itemCode: 'RM-RESIN',
          itemName: '醇酸树脂',
          qty: 200,
          stockQty: 200,
          content: 1,
          warehouse: '树脂罐',
          lineStatus: '已入库',
        }),
        line({
          itemCode: 'RM-SOLVENT',
          itemName: '溶剂',
          qty: 150,
          stockQty: 150,
          content: 0.8,
          warehouse: '溶剂罐',
          lineStatus: '待入库',
        }),
      ],
    },
    {
      id: 'ib-demo-po-pending',
      docNo: 'IB-DEMO-PO-001',
      inboundType: '采购入库',
      status: '待入库',
      supplier: '流程原料供应商',
      sourceWorkshop: '',
      warehouse: '硫酸罐',
      inboundDate: t1.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'RM-H2SO4',
          itemName: '硫酸',
          specModel: '工业硫酸',
          qty: 1000,
          stockQty: 1000,
          content: 0.98,
          warehouse: '硫酸罐',
          expiryDate: '',
          lineStatus: '待入库',
        }),
      ],
    },
    {
      id: 'ib-demo-merge-pending',
      docNo: 'IB-DEMO-MERGE-001',
      inboundType: '生产入库',
      sourceType: '合并入库',
      status: '待入库',
      supplier: '',
      sourceWorkshop: '配漆车间',
      warehouse: '成品漆罐',
      inboundDate: t0.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'FG-PAINT',
          itemName: '醇酸面漆',
          qty: 60,
          stockQty: 60,
          content: 0.55,
          warehouse: '成品漆罐',
          barcodeBatchNo: 'BO-DISPOSE-STG-A',
          lineStatus: '待入库',
        }),
        line({
          itemCode: 'FG-PAINT',
          itemName: '醇酸面漆',
          qty: 40,
          stockQty: 40,
          content: 0.55,
          warehouse: '成品漆罐',
          barcodeBatchNo: 'BO-DISPOSE-STG-B',
          lineStatus: '待入库',
        }),
      ],
    },
    {
      id: 'ib-demo-prod-alkyd',
      docNo: 'IB-DEMO-PROD-002',
      inboundType: '生产入库',
      sourceType: '批次指令',
      status: '待入库',
      supplier: '',
      sourceWorkshop: '配漆车间',
      warehouse: '树脂液罐',
      inboundDate: t0.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'SF-ALKYD',
          itemName: '醇酸树脂液',
          qty: 80,
          stockQty: 80,
          content: 0.5,
          warehouse: '树脂液罐',
          lineStatus: '待入库',
        }),
      ],
    },
    {
      id: 'ib-demo-prod-pending',
      docNo: 'IB-DEMO-PROD-001',
      inboundType: '生产入库',
      sourceType: '批次指令',
      status: '待入库',
      supplier: '',
      sourceWorkshop: '配漆车间',
      warehouse: '成品漆罐',
      inboundDate: t0.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'FG-PAINT',
          itemName: '醇酸面漆',
          specModel: '流程演示',
          qty: 120,
          stockQty: 120,
          content: 0.55,
          warehouse: '成品漆罐',
          barcodeBatchNo: 'BO-DISPOSE-DECIDE-1',
          lineStatus: '待入库',
        }),
      ],
    },
    {
      id: 'ib-demo-triple-pending',
      docNo: 'IB-DEMO-TRIPLE-001',
      inboundType: '采购入库',
      status: '待入库',
      supplier: '采购供应商B',
      sourceWorkshop: '',
      warehouse: '原料仓',
      inboundDate: t0.date,
      confirmedAt: '',
      lineItems: [
        line({
          itemCode: 'RM-SOLVENT-TRIPLE',
          itemName: '二甲苯（三单位）',
          specModel: '含量 80% · 升/kg/吨',
          qty: 430,
          stockQty: 430,
          content: 0.8,
          warehouse: '原料仓',
          lineStatus: '待入库',
        }),
      ],
    },
  ]
}

function nextBatchNo(prefix, occupied) {
  let seq = 1
  let no = `${prefix}${String(seq).padStart(3, '0')}`
  while (occupied.has(no)) {
    seq += 1
    no = `${prefix}${String(seq).padStart(3, '0')}`
  }
  occupied.add(no)
  return no
}

export function assignBatchScanDemoBatchNos(orders, occupiedNos = []) {
  const { prefix } = todayParts()
  const occupied = new Set(
    [...occupiedNos, ...Array.from({ length: TODAY_PROCESS_LOT_COUNT }, (_, i) => `${prefix}${String(i + 1).padStart(3, '0')}`)]
      .map((no) => String(no || '').trim())
      .filter(Boolean),
  )
  orders.forEach((order) => {
    ;(order.lineItems || []).forEach((row) => {
      const preset = String(row.barcodeBatchNo || '').trim()
      if (preset) {
        occupied.add(preset)
        return
      }
      row.barcodeBatchNo = nextBatchNo(prefix, occupied)
    })
  })
  return orders
}
