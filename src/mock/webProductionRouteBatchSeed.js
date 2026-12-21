/**
 * 对齐 Web 生产路线演示：
 * - SCLX-AL 酸浸到精卤水（pr-acid-leach）
 * - SCLX-LP 沉锂到母液（pr-lithium-precip）
 * 工序名与 Web 配方阶段一致；字段按小程序执行模型裁剪。
 */

import { resolveAssaySchemesForStep } from '../utils/qcProcessConfig.js'

function step(stepNo, name, positionNames, extra = {}) {
  const row = {
    stepNo,
    name,
    processName: name,
    releaseMode: extra.releaseMode || 'record',
    positionNames,
    equipmentIds: extra.equipmentIds || ['eq-d-2'],
    targets: extra.targets || [],
    outputs: extra.outputs || [],
    defaultOutputItemIds: extra.defaultOutputItemIds || [],
    defaultOutputs: extra.defaultOutputs || [],
  }
  // 与 Web snapshotSteps 一致：配方未显式维护时回落工序默认化验
  if (Array.isArray(extra.assaySchemes)) {
    row.assaySchemes = extra.assaySchemes
  } else {
    row.assaySchemes = resolveAssaySchemesForStep(row, null)
  }
  if (row.assaySchemes.some((scheme) => scheme.hardGate) && !extra.releaseMode) {
    row.releaseMode = 'hard'
  }
  return row
}

function feedLine(id, stepNo, itemId, itemName, baseQty, unit = 't') {
  return { id, stepNo, itemId, itemName, unit, calcMode: 'qty', baseQty }
}

function chargeBase(opts) {
  return {
    sizing: 'full',
    instructionRole: 'charge',
    status: 'running',
    campaignSeq: 1,
    qtyConfirmed: true,
    workCenter: opts.workCenter || '反应车间',
    sourceLabel: opts.sourceLabel || '演示 · 生产路线',
    createdAt: opts.createdAt || '2026-12-17 08:00',
    unit: opts.unit || 't',
    feeds: opts.feeds || [],
    paramActuals: [],
    stepQcMap: {},
    confirmedSteps: opts.confirmedSteps || [],
    outputsPosted: opts.outputsPosted || [],
    ...opts,
  }
}

function mainShell(opts) {
  return {
    instructionRole: 'route',
    status: 'running',
    qtyConfirmed: true,
    steps: [],
    feedLines: [],
    feeds: [],
    confirmedSteps: [],
    outputsPosted: [],
    workCenter: opts.workCenter || '反应车间',
    sourceLabel: opts.sourceLabel || '演示 · 生产路线',
    createdAt: opts.createdAt || '2026-12-17 08:00',
    ...opts,
  }
}

function holdBatch(opts) {
  return {
    expiryControl: false,
    expiryDate: '',
    disposition: 'hold_feed',
    status: 'await_hold_feed',
    unit: 't',
    sourceType: 'output',
    ...opts,
  }
}

/** 线边合格库存，供配方辅料投料演示 */
function stockBatch(opts) {
  return {
    expiryControl: false,
    expiryDate: '',
    status: 'released',
    unit: 't',
    sourceType: 'receipt',
    locationId: 'loc-tank-brine',
    locationName: '卤水罐',
    ...opts,
  }
}

/** 酸浸到精卤水：浆化 → 一浸 →（二浸→一洗→二洗）∥（中和→黄渣） */
function acidLeachRoutePack() {
  const routeId = 'pr-acid-leach'
  const routeName = '酸浸到精卤水'
  const mainId = 'bo-route-al-main'
  const routeBatchNo = 'BO20261217001'
  const createdAt = '2026-12-17 08:00'
  const workCenter = '酸浸一线'

  const slurryId = 'bo-route-al-slurry'
  const leach1Id = 'bo-route-al-leach1'
  const leach2Id = 'bo-route-al-leach2'
  const wash1Id = 'bo-route-al-wash1'
  const wash2Id = 'bo-route-al-wash2'
  const neutId = 'bo-route-al-neut'
  const yellowId = 'bo-route-al-yellow'

  const slurryOutId = 'out-al-slurry-1'
  const crudeOutId = 'out-al-crude-1'
  const slag1OutId = 'out-al-slag1-1'

  const slurry = chargeBase({
    id: slurryId,
    batchNo: `${routeBatchNo}-A`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-slurry',
    formulaSeq: 0,
    formulaName: '酸浸投料浆化',
    parentOrderId: '',
    productName: '含锂浆料',
    productCode: 'AL-SLURRY',
    qty: 450,
    baseBatchQty: 450,
    workCenter,
    createdAt,
    steps: [
      step(1, '投料浆化', ['配料岗'], {
        equipmentIds: ['eq-d-1'],
        outputs: [
          {
            id: 'out-al-slurry',
            role: 'main',
            itemId: 'pi-al-slurry',
            itemName: '含锂浆料',
            unit: 't',
            baseQty: 441,
            destination: '浆料罐',
          },
        ],
      }),
    ],
    feedLines: [
      feedLine('line-al-black', 1, 'pi-black-powder', '含锂黑粉', 150),
      feedLine('line-al-low-acid', 1, 'pi-al-low-acid', '低酸水', 300),
    ],
    feeds: [
      {
        id: 'feed-al-black',
        stepNo: 1,
        lineId: 'line-al-black',
        itemId: 'pi-black-powder',
        itemName: '含锂黑粉',
        unit: 't',
        materialBatchId: 'mb-sa-110',
        batchNo: 'SA-110',
        referenceQty: 150,
        calculatedQty: 150,
        actualQty: 150,
        contentUsed: null,
        unplanned: false,
        supplement: false,
        round: 1,
        operator: '配料岗',
        at: '2026-12-17 09:00',
      },
    ],
    confirmedSteps: [{ stepNo: 1, name: '投料浆化', operator: '配料岗', at: '2026-12-17 09:40' }],
    outputsPosted: [
      {
        outputId: 'out-al-slurry',
        stepNo: 1,
        role: 'main',
        itemId: 'pi-al-slurry',
        itemName: '含锂浆料',
        unit: 't',
        qty: 441,
        expectedQty: 441,
        destination: '浆料罐',
        disposition: 'hold_feed',
        locationId: 'loc-tank-brine',
        locationName: '卤水罐',
        batchId: slurryOutId,
        batchNo: `${routeBatchNo}-A-FG`,
        operator: '配料岗',
        at: '2026-12-17 09:50',
      },
    ],
  })

  const leach1 = chargeBase({
    id: leach1Id,
    batchNo: `${routeBatchNo}-B`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-leach1',
    formulaSeq: 1,
    formulaName: '一次酸浸',
    parentOrderId: slurryId,
    parentBatchNo: slurry.batchNo,
    productName: '粗卤水',
    productCode: 'AL-CRUDE',
    qty: 180,
    baseBatchQty: 180,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料', ['配料岗'], { equipmentIds: ['eq-d-1'] }),
      step(2, '补高酸', ['反应岗']),
      step(3, '加浓硫酸', ['反应岗']),
      step(4, '石灰回调', ['反应岗']),
      step(5, '压滤', ['储运岗'], {
        equipmentIds: ['eq-d-6'],
        outputs: [
          {
            id: 'out-al-crude',
            role: 'main',
            itemId: 'pi-al-crude-brine',
            itemName: '粗卤水',
            unit: 't',
            baseQty: 172.8,
            destination: '粗卤水罐',
          },
          {
            id: 'out-al-slag1',
            role: 'by',
            itemId: 'pi-al-leach1-slag',
            itemName: '一次酸浸渣',
            unit: 't',
            baseQty: 90,
            destination: '渣场',
          },
        ],
      }),
    ],
    // 对齐 Web formula-al-leach1：进料浆料 / 补高酸 / 加浓硫酸 / 石灰回调
    feedLines: [
      feedLine('line-al-slurry', 1, 'pi-al-slurry', '含锂浆料', 420),
      feedLine('line-al-high-acid', 2, 'pi-al-high-acid', '高酸水', 90),
      feedLine('line-al-sulfuric1', 3, 'pi-sulfuric', '浓硫酸', 30),
      feedLine('line-al-lime', 4, 'pi-al-lime', '石灰浆', 6),
    ],
  })

  const leach2 = chargeBase({
    id: leach2Id,
    batchNo: `${routeBatchNo}-C`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-leach2',
    formulaSeq: 2,
    formulaName: '二次酸浸',
    parentOrderId: leach1Id,
    parentBatchNo: leach1.batchNo,
    productName: '二次酸浸渣',
    productCode: 'AL-LEACH2-SLAG',
    qty: 90,
    baseBatchQty: 90,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料', ['配料岗']),
      step(2, '加硫酸', ['反应岗']),
      step(3, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-al-slag2',
            role: 'main',
            itemId: 'pi-al-leach2-slag',
            itemName: '二次酸浸渣',
            unit: 't',
            baseQty: 90,
            destination: '渣场',
          },
        ],
      }),
    ],
    // 对齐 Web：进料一次酸浸渣 + 加硫酸
    feedLines: [
      feedLine('line-al-slag1', 1, 'pi-al-leach1-slag', '一次酸浸渣', 90),
      feedLine('line-al-sulfuric2', 2, 'pi-sulfuric', '浓硫酸', 18),
    ],
  })

  const wash1 = chargeBase({
    id: wash1Id,
    batchNo: `${routeBatchNo}-D`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-wash1',
    formulaSeq: 3,
    formulaName: '一次洗涤',
    parentOrderId: leach2Id,
    parentBatchNo: leach2.batchNo,
    productName: '一次洗涤渣',
    productCode: 'AL-WASH1-SLAG',
    qty: 81,
    baseBatchQty: 81,
    workCenter,
    createdAt,
    steps: [
      step(1, '加底水卸渣', ['配料岗']),
      step(2, '加酸反应', ['反应岗']),
      step(3, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-al-wash1',
            role: 'main',
            itemId: 'pi-al-wash1-slag',
            itemName: '一次洗涤渣',
            unit: 't',
            baseQty: 81,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-al-slag2', 1, 'pi-al-leach2-slag', '二次酸浸渣', 90)],
  })

  const wash2 = chargeBase({
    id: wash2Id,
    batchNo: `${routeBatchNo}-E`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-wash2',
    formulaSeq: 4,
    formulaName: '二次洗涤',
    parentOrderId: wash1Id,
    parentBatchNo: wash1.batchNo,
    productName: '黑渣',
    productCode: 'AL-BLACK-SLAG',
    qty: 72.9,
    baseBatchQty: 72.9,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料洗涤', ['配料岗']),
      step(2, '压榨卸渣', ['储运岗'], {
        outputs: [
          {
            id: 'out-al-black',
            role: 'main',
            itemId: 'pi-al-black-slag',
            itemName: '黑渣',
            unit: 't',
            baseQty: 72.9,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-al-wash1', 1, 'pi-al-wash1-slag', '一次洗涤渣', 81)],
  })

  const neut = chargeBase({
    id: neutId,
    batchNo: `${routeBatchNo}-F`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-neut',
    formulaSeq: 5,
    formulaName: '中和除杂',
    parentOrderId: leach1Id,
    parentBatchNo: leach1.batchNo,
    productName: '精卤水',
    productCode: 'AL-REFINED',
    qty: 150,
    baseBatchQty: 150,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料通风', ['配料岗']),
      step(2, '氧化调碱', ['反应岗']),
      step(3, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-al-refined',
            role: 'main',
            itemId: 'pi-al-refined-brine',
            itemName: '精卤水',
            unit: 't',
            baseQty: 150,
            destination: '精卤水罐',
          },
          {
            id: 'out-al-yellow-slag',
            role: 'by',
            itemId: 'pi-al-yellow-slag',
            itemName: '黄渣',
            unit: 't',
            baseQty: 12,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-al-crude', 1, 'pi-al-crude-brine', '粗卤水', 180)],
  })

  const yellow = chargeBase({
    id: yellowId,
    batchNo: `${routeBatchNo}-G`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'al-yellow',
    formulaSeq: 6,
    formulaName: '黄渣洗涤',
    parentOrderId: neutId,
    parentBatchNo: neut.batchNo,
    productName: '黄渣',
    productCode: 'AL-YELLOW',
    qty: 12,
    baseBatchQty: 12,
    workCenter,
    createdAt,
    steps: [
      step(1, '浆化调酸', ['反应岗']),
      step(2, '压滤洗涤', ['储运岗'], {
        outputs: [
          {
            id: 'out-al-yellow',
            role: 'main',
            itemId: 'pi-al-yellow-slag',
            itemName: '黄渣',
            unit: 't',
            baseQty: 12,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-al-yellow', 1, 'pi-al-yellow-slag', '黄渣', 12)],
  })

  return {
    orders: [
      mainShell({
        id: mainId,
        batchNo: routeBatchNo,
        productionRouteId: routeId,
        productionRouteName: routeName,
        rootChargeId: slurryId,
        productName: '精卤水',
        productCode: 'AL-REFINED',
        unit: 't',
        qty: 150,
        workCenter,
        createdAt,
      }),
      slurry,
      leach1,
      leach2,
      wash1,
      wash2,
      neut,
      yellow,
    ],
    batches: [
      holdBatch({
        id: slurryOutId,
        batchNo: `${routeBatchNo}-A-FG`,
        itemId: 'pi-al-slurry',
        itemName: '含锂浆料',
        qty: 441,
        productionRouteId: routeId,
        locationId: 'loc-tank-brine',
        locationName: '卤水罐',
        sourceId: slurryId,
      }),
      stockBatch({
        id: 'mb-al-high-acid-01',
        batchNo: 'HA-DEMO-01',
        itemId: 'pi-al-high-acid',
        itemName: '高酸水',
        qty: 200,
        content: 0.08,
        productionRouteId: routeId,
      }),
      stockBatch({
        id: 'mb-al-sulfuric-01',
        batchNo: 'H2SO4-DEMO-01',
        itemId: 'pi-sulfuric',
        itemName: '浓硫酸',
        qty: 80,
        content: 0.98,
        productionRouteId: routeId,
      }),
      stockBatch({
        id: 'mb-al-lime-01',
        batchNo: 'LIME-DEMO-01',
        itemId: 'pi-al-lime',
        itemName: '石灰浆',
        qty: 40,
        content: 0.2,
        productionRouteId: routeId,
      }),
    ],
  }
}

/** 沉锂到母液：一净 →（二净→沉锂）∥ 氟渣洗；二净旁路钙镁渣洗；洗液/尾水汇脱碳 → 除磷 → MVR */
function lithiumPrecipRoutePack() {
  const routeId = 'pr-lithium-precip'
  const routeName = '沉锂到母液'
  const mainId = 'bo-route-lp-main'
  const routeBatchNo = 'BO20261217002'
  const createdAt = '2026-12-17 10:00'
  const workCenter = '反应车间'

  const pur1Id = 'bo-route-lp-pur1'
  const fwashId = 'bo-route-lp-fwash'
  const pur2Id = 'bo-route-lp-pur2'
  const camgId = 'bo-route-lp-camg'
  const precipId = 'bo-route-lp-precip'
  const decarbId = 'bo-route-lp-decarb'
  const dephosId = 'bo-route-lp-dephos'
  const mvrId = 'bo-route-lp-mvr'

  const pur1OutId = 'out-lp-pur1-1'
  const fslagOutId = 'out-lp-fslag-1'

  const pur1 = chargeBase({
    id: pur1Id,
    batchNo: `${routeBatchNo}-A`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-pur1',
    formulaSeq: 0,
    formulaName: '一次净化',
    parentOrderId: '',
    productName: '一次净化液',
    productCode: 'LP-PUR1',
    qty: 60,
    baseBatchQty: 60,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料', ['配料岗']),
      step(2, '除氟调碱', ['反应岗']),
      step(3, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-lp-pur1',
            role: 'main',
            itemId: 'pi-lp-pur1',
            itemName: '一次净化液',
            unit: 't',
            baseQty: 57.6,
            destination: '净化罐',
          },
          {
            id: 'out-lp-fslag',
            role: 'by',
            itemId: 'pi-lp-f-slag',
            itemName: '氟渣',
            unit: 't',
            baseQty: 1.5,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-refined', 1, 'pi-al-refined-brine', '精卤水', 60)],
    feeds: [
      {
        id: 'feed-lp-refined',
        stepNo: 1,
        lineId: 'line-lp-refined',
        itemId: 'pi-al-refined-brine',
        itemName: '精卤水',
        unit: 't',
        materialBatchId: 'mb-sa-110',
        batchNo: 'SA-110',
        referenceQty: 60,
        calculatedQty: 60,
        actualQty: 60,
        contentUsed: null,
        unplanned: false,
        supplement: false,
        round: 1,
        operator: '配料岗',
        at: '2026-12-17 10:20',
      },
    ],
    confirmedSteps: [
      { stepNo: 1, name: '进料', operator: '配料岗', at: '2026-12-17 10:30' },
      { stepNo: 2, name: '除氟调碱', operator: '反应岗', at: '2026-12-17 11:00' },
      { stepNo: 3, name: '压滤', operator: '储运岗', at: '2026-12-17 11:40' },
    ],
    outputsPosted: [
      {
        outputId: 'out-lp-pur1',
        stepNo: 3,
        role: 'main',
        itemId: 'pi-lp-pur1',
        itemName: '一次净化液',
        unit: 't',
        qty: 57.6,
        expectedQty: 57.6,
        destination: '净化罐',
        disposition: 'hold_feed',
        locationId: 'loc-tank-brine',
        locationName: '卤水罐',
        batchId: pur1OutId,
        batchNo: `${routeBatchNo}-A-FG`,
        operator: '储运岗',
        at: '2026-12-17 11:45',
      },
      {
        outputId: 'out-lp-fslag',
        stepNo: 3,
        role: 'by',
        itemId: 'pi-lp-f-slag',
        itemName: '氟渣',
        unit: 't',
        qty: 1.5,
        expectedQty: 1.5,
        destination: '渣场',
        disposition: 'hold_feed',
        locationId: 'loc-tank-brine',
        locationName: '卤水罐',
        batchId: fslagOutId,
        batchNo: `${routeBatchNo}-A-BY`,
        operator: '储运岗',
        at: '2026-12-17 11:45',
      },
    ],
  })

  const fwash = chargeBase({
    id: fwashId,
    batchNo: `${routeBatchNo}-B`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-fwash',
    formulaSeq: 1,
    formulaName: '氟渣洗涤',
    parentOrderId: pur1Id,
    parentBatchNo: pur1.batchNo,
    productName: '氟渣',
    productCode: 'LP-F-SLAG',
    qty: 1.5,
    baseBatchQty: 1.5,
    workCenter,
    createdAt,
    steps: [
      step(1, '加底水搅洗', ['反应岗']),
      step(2, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-lp-fwash',
            role: 'main',
            itemId: 'pi-lp-f-slag',
            itemName: '氟渣',
            unit: 't',
            baseQty: 1.5,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-fslag', 1, 'pi-lp-f-slag', '氟渣', 1.5)],
  })

  const pur2 = chargeBase({
    id: pur2Id,
    batchNo: `${routeBatchNo}-C`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-pur2',
    formulaSeq: 2,
    formulaName: '二次净化',
    parentOrderId: pur1Id,
    parentBatchNo: pur1.batchNo,
    productName: '二次净化液',
    productCode: 'LP-PUR2',
    qty: 60,
    baseBatchQty: 60,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料升温', ['配料岗']),
      step(2, '加纯碱', ['反应岗']),
      step(3, '加片碱', ['反应岗']),
      step(4, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-lp-pur2',
            role: 'main',
            itemId: 'pi-lp-pur2',
            itemName: '二次净化液',
            unit: 't',
            baseQty: 57.6,
            destination: '净化罐',
          },
          {
            id: 'out-lp-camg',
            role: 'by',
            itemId: 'pi-lp-camg-slag',
            itemName: '钙镁渣',
            unit: 't',
            baseQty: 4,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-pur1', 1, 'pi-lp-pur1', '一次净化液', 57.6)],
  })

  const camg = chargeBase({
    id: camgId,
    batchNo: `${routeBatchNo}-D`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-camg',
    formulaSeq: 3,
    formulaName: '钙镁渣洗涤',
    parentOrderId: pur2Id,
    parentBatchNo: `${routeBatchNo}-C`,
    productName: '钙镁渣',
    productCode: 'LP-CAMG',
    qty: 4,
    baseBatchQty: 4,
    workCenter,
    createdAt,
    steps: [
      step(1, '加底水搅洗', ['反应岗']),
      step(2, '压滤', ['储运岗'], {
        outputs: [
          {
            id: 'out-lp-camg-wash',
            role: 'main',
            itemId: 'pi-lp-camg-slag',
            itemName: '钙镁渣',
            unit: 't',
            baseQty: 4,
            destination: '渣场',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-camg', 1, 'pi-lp-camg-slag', '钙镁渣', 4)],
  })

  const precip = chargeBase({
    id: precipId,
    batchNo: `${routeBatchNo}-E`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-precip',
    formulaSeq: 4,
    formulaName: '磷酸锂沉锂',
    parentOrderId: pur2Id,
    parentBatchNo: `${routeBatchNo}-C`,
    productName: '磷酸锂',
    productCode: 'LP-LI3PO4',
    qty: 48,
    baseBatchQty: 48,
    workCenter,
    createdAt,
    steps: [
      step(1, '配底水与药剂', ['配料岗']),
      step(2, '进料升温反应', ['反应岗']),
      step(3, '压滤', ['储运岗']),
      step(4, '浆洗', ['反应岗']),
      step(5, '离心', ['储运岗']),
      step(6, '打包入库', ['储运岗'], {
        outputs: [
          {
            id: 'out-lp-li3po4',
            role: 'main',
            itemId: 'pi-lp-li3po4',
            itemName: '磷酸锂',
            unit: 't',
            baseQty: 48,
            destination: '成品仓',
          },
          {
            id: 'out-lp-tail',
            role: 'by',
            itemId: 'pi-lp-tail',
            itemName: '沉锂尾水',
            unit: 't',
            baseQty: 50,
            destination: '脱碳罐',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-pur2', 1, 'pi-lp-pur2', '二次净化液', 57.6)],
  })

  const decarb = chargeBase({
    id: decarbId,
    batchNo: `${routeBatchNo}-F`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-decarb',
    formulaSeq: 5,
    formulaName: '脱碳',
    parentOrderId: precipId,
    parentBatchNo: `${routeBatchNo}-E`,
    productName: '脱碳液',
    productCode: 'LP-DECARB',
    qty: 50,
    baseBatchQty: 50,
    workCenter,
    createdAt,
    steps: [
      step(1, '进料加酸', ['配料岗']),
      step(2, '反应转料', ['反应岗'], {
        outputs: [
          {
            id: 'out-lp-decarb',
            role: 'main',
            itemId: 'pi-lp-decarb',
            itemName: '脱碳液',
            unit: 't',
            baseQty: 50,
            destination: '脱碳罐',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-tail', 1, 'pi-lp-tail', '沉锂尾水', 50)],
  })

  const dephos = chargeBase({
    id: dephosId,
    batchNo: `${routeBatchNo}-G`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-dephos',
    formulaSeq: 6,
    formulaName: '除磷',
    parentOrderId: decarbId,
    parentBatchNo: `${routeBatchNo}-F`,
    productName: '除磷液',
    productCode: 'LP-DEPHOS',
    qty: 49,
    baseBatchQty: 49,
    workCenter,
    createdAt,
    steps: [
      step(1, '加铁调酸', ['反应岗']),
      step(2, '回调中性', ['反应岗']),
      step(3, '压滤卸渣', ['储运岗'], {
        outputs: [
          {
            id: 'out-lp-dephos',
            role: 'main',
            itemId: 'pi-lp-dephos',
            itemName: '除磷液',
            unit: 't',
            baseQty: 49,
            destination: '中间罐',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-decarb', 1, 'pi-lp-decarb', '脱碳液', 50)],
  })

  const mvr = chargeBase({
    id: mvrId,
    batchNo: `${routeBatchNo}-H`,
    productionRouteId: routeId,
    productionRouteName: routeName,
    routeInstructionId: mainId,
    routeBatchNo,
    stageId: 'lp-mvr',
    formulaSeq: 7,
    formulaName: 'MVR浓缩',
    parentOrderId: dephosId,
    parentBatchNo: `${routeBatchNo}-G`,
    productName: '母液',
    productCode: 'LP-MOTHER',
    qty: 47.04,
    baseBatchQty: 47.04,
    workCenter,
    createdAt,
    steps: [
      step(1, '浓缩', ['反应岗'], {
        outputs: [
          {
            id: 'out-lp-mother',
            role: 'main',
            itemId: 'pi-mother-liquor',
            itemName: '母液',
            unit: 't',
            baseQty: 47.04,
            destination: '母液罐',
          },
        ],
      }),
    ],
    feedLines: [feedLine('line-lp-dephos', 1, 'pi-lp-dephos', '除磷液', 49)],
  })

  return {
    orders: [
      mainShell({
        id: mainId,
        batchNo: routeBatchNo,
        productionRouteId: routeId,
        productionRouteName: routeName,
        rootChargeId: pur1Id,
        productName: '母液',
        productCode: 'LP-MOTHER',
        unit: 't',
        qty: 47.04,
        workCenter,
        createdAt,
      }),
      pur1,
      fwash,
      pur2,
      camg,
      precip,
      decarb,
      dephos,
      mvr,
    ],
    batches: [
      holdBatch({
        id: pur1OutId,
        batchNo: `${routeBatchNo}-A-FG`,
        itemId: 'pi-lp-pur1',
        itemName: '一次净化液',
        qty: 57.6,
        productionRouteId: routeId,
        locationId: 'loc-tank-brine',
        locationName: '卤水罐',
        sourceId: pur1Id,
      }),
      holdBatch({
        id: fslagOutId,
        batchNo: `${routeBatchNo}-A-BY`,
        itemId: 'pi-lp-f-slag',
        itemName: '氟渣',
        qty: 1.5,
        productionRouteId: routeId,
        locationId: 'loc-tank-brine',
        locationName: '卤水罐',
        sourceId: pur1Id,
      }),
    ],
  }
}

/** 旧演示「净化到沉锂」订单 id，ensure 时清掉以免和 Web 路线混在一起 */
export const LEGACY_ROUTE_DEMO_IDS = ['bo-route-demo', 'bo-route-charge-a', 'bo-route-charge-b']

export function createWebProductionRouteBatchSeed() {
  const al = acidLeachRoutePack()
  const lp = lithiumPrecipRoutePack()
  return {
    orders: [...al.orders, ...lp.orders],
    batches: [...al.batches, ...lp.batches],
  }
}
