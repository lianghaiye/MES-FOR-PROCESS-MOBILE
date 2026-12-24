/**
 * 多化验物料演示指令：用来看「一种物料一张检单」的多选发起。
 * - BO20261224001 压滤转序（硬门禁，3 个默认产出）
 * - BO20261224002 酸浸中控（只记录，2 个默认产出）
 * - BO20261224003 配料投料前核对（3 个投料物料）
 */

import { resolveAssaySchemesForStep } from '../utils/qcProcessConfig.js'

function outputItem(itemId, itemCode, itemName, unit = 't') {
  return { itemId, itemCode, itemName, unit }
}

function assayStep({ stepNo, name, positionNames, assaySchemes, defaultOutputs }) {
  const row = {
    stepNo,
    name,
    processName: name,
    releaseMode: 'record',
    positionNames,
    equipmentIds: ['eq-d-2'],
    targets: [],
    outputs: (defaultOutputs || []).map((item, index) => ({
      id: `out-${item.itemId}-${stepNo}`,
      role: index === 0 ? 'main' : 'by',
      itemId: item.itemId,
      itemCode: item.itemCode,
      itemName: item.itemName,
      unit: item.unit || 't',
      baseQty: 10,
      destination: '演示罐',
    })),
    defaultOutputs: defaultOutputs || [],
    defaultOutputItemIds: (defaultOutputs || []).map((item) => item.itemId),
  }
  row.assaySchemes = Array.isArray(assaySchemes)
    ? assaySchemes
    : resolveAssaySchemesForStep(row, null)
  if (row.assaySchemes.some((scheme) => scheme.hardGate)) row.releaseMode = 'hard'
  return row
}

function demoOrder(opts) {
  return {
    sizing: 'full',
    status: 'running',
    qtyConfirmed: true,
    workCenter: '反应车间',
    sourceLabel: '演示 · 多化验物料',
    createdAt: '2026-12-24 09:00',
    unit: 't',
    feeds: [],
    paramActuals: [],
    stepQcMap: {},
    confirmedSteps: [],
    outputsPosted: [],
    ...opts,
  }
}

export const MULTI_ASSAY_DEMO_ORDER_IDS = [
  'bo-assay-multi-press',
  'bo-assay-multi-leach',
  'bo-assay-multi-feed',
]

export function createMultiAssayDemoOrders() {
  const pressOutputs = [
    outputItem('pi-acid-brine', 'ACID-BRINE', '酸浸卤水'),
    outputItem('pi-acid-slag', 'ACID-SLAG', '酸浸渣'),
    outputItem('pi-wash-water', 'WASH-WATER', '洗渣水'),
  ]
  const leachOutputs = [
    outputItem('pi-acid-brine', 'ACID-BRINE', '酸浸卤水'),
    outputItem('pi-acid-slag', 'ACID-SLAG', '酸浸渣'),
  ]

  return [
    demoOrder({
      id: 'bo-assay-multi-press',
      batchNo: 'BO20261224001',
      productName: '酸浸卤水',
      productCode: 'ACID-BRINE',
      itemId: 'pi-acid-brine',
      qty: 80,
      baseBatchQty: 80,
      formulaName: '多物料转序演示',
      steps: [
        assayStep({
          stepNo: 1,
          name: '压滤',
          positionNames: ['储运岗'],
          defaultOutputs: pressOutputs,
        }),
      ],
      feedLines: [],
    }),
    demoOrder({
      id: 'bo-assay-multi-leach',
      batchNo: 'BO20261224002',
      productName: '酸浸卤水',
      productCode: 'ACID-BRINE',
      itemId: 'pi-acid-brine',
      qty: 90,
      baseBatchQty: 90,
      formulaName: '多物料中控演示',
      steps: [
        assayStep({
          stepNo: 1,
          name: '酸浸',
          positionNames: ['反应岗'],
          defaultOutputs: leachOutputs,
        }),
      ],
      feedLines: [],
    }),
    demoOrder({
      id: 'bo-assay-multi-feed',
      batchNo: 'BO20261224003',
      productName: '酸浸浆料',
      productCode: 'ACID-SLURRY',
      itemId: 'pi-acid-slurry',
      qty: 100,
      baseBatchQty: 100,
      formulaName: '多物料投料核对演示',
      steps: [
        assayStep({
          stepNo: 1,
          name: '配料',
          positionNames: ['配料岗'],
          assaySchemes: [
            {
              id: 'pqc-feed-check-demo',
              assayType: 'feed_check',
              gateMode: 'record',
              allowMultiple: true,
            },
          ],
          defaultOutputs: [],
        }),
      ],
      feedLines: [
        {
          id: 'line-assay-ore',
          stepNo: 1,
          itemId: 'li-ore',
          itemCode: 'LI-ORE',
          itemName: '锂矿石',
          unit: 'kg',
          calcMode: 'qty',
          baseQty: 400,
        },
        {
          id: 'line-assay-acid',
          stepNo: 1,
          itemId: 'h2so4',
          itemCode: 'H2SO4',
          itemName: '硫酸',
          unit: 'kg',
          calcMode: 'qty',
          baseQty: 180,
        },
        {
          id: 'line-assay-water',
          stepNo: 1,
          itemId: 'pi-al-high-acid',
          itemCode: 'RC-AL-HIGH-ACID',
          itemName: '高酸水',
          unit: 't',
          calcMode: 'qty',
          baseQty: 12,
        },
      ],
    }),
  ]
}
