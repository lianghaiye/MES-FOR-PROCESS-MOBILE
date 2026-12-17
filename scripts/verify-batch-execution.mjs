import { createBatchDemoSeed } from '../src/mock/batchOrderSeed.js'
import { createBranchOrderFromOutput, createBranchOrderFromOutputs } from '../src/utils/downstreamSpawn.js'
import {
  applyAddUnplannedFeedLine,
  applyCompleteAssay,
  applyCompleteOrder,
  applyConfirmChargeQty,
  applyConfirmStep,
  applyInitiateAssay,
  applyPostFeed,
  applyPostFeedByLocation,
  applyPostOutput,
  applyRemoveUnplannedFeedLine,
  applySaveParams,
  calculatedQty,
  chargeQtyCheck,
  completionErrors,
  feedBlockReason,
  isStepConfirmed,
  listFeedableBatches,
  listFeedSourceLocations,
  planFeedFifoAllocations,
  referenceQty,
  stepConfirmErrors,
} from '../src/utils/batchExecution.js'
import { actionableStepsForUser, orderVisibleToUser } from '../src/utils/batchVisibility.js'
import { chargeSegmentOpen, isRouteEntryStage, routeUpstreamError } from '../src/utils/routeInstruction.js'

const FRESH = { source: 'fresh' }
const RECYCLE = { source: 'recycle' }

const TODAY = '2026-11-18'
let failed = 0

function assert(cond, message) {
  if (!cond) {
    failed += 1
    console.error('FAIL', message)
  }
}

function fresh() {
  return createBatchDemoSeed()
}

const seed = fresh()
const feedable = listFeedableBatches(seed.batches, 'li-conc', TODAY, FRESH).map((row) => row.batchNo)
assert(feedable[0] === 'LC-2602', '近效期合格批次应排在最前')
assert(feedable.includes('LC-2603'), '让步接收可以投料')
assert(!feedable.includes('LC-2604'), '待检不出现')
assert(!feedable.includes('LC-2605'), '不合格不出现')
assert(!feedable.includes('LC-2606'), '过期不出现')
assert(feedBlockReason(seed.batches.find((row) => row.batchNo === 'LC-2604'), 'li-conc', TODAY, FRESH).includes('待检'), '待检原因')
assert(feedBlockReason(seed.batches.find((row) => row.batchNo === 'SA-111'), 'h2so4', TODAY, FRESH).includes('待检'), '未启用效期的待检仍不可投')

const freshAlkali = listFeedableBatches(seed.batches, 'alkali', TODAY, FRESH).map((row) => row.batchNo)
const recycleAlkali = listFeedableBatches(seed.batches, 'alkali', TODAY, RECYCLE).map((row) => row.batchNo)
assert(freshAlkali.includes('ALK-01') && !freshAlkali.includes('ALK-R01'), '线边新料不含待回用')
assert(recycleAlkali.includes('ALK-R01') && recycleAlkali.includes('ALK-R02') && !recycleAlkali.includes('ALK-01'), '回流料只含待回用')
assert(recycleAlkali[0] === 'ALK-R01', '回流料近效优先')
assert(
  feedBlockReason(seed.batches.find((row) => row.batchNo === 'ALK-R01'), 'alkali', TODAY, FRESH).includes('回流'),
  '线边新料不能直接投待回用',
)

const locs = listFeedSourceLocations(seed.batches, seed.locations, 'h2so4', TODAY, FRESH)
assert(locs.some((row) => row.id === 'loc-tank-acid'), '硫酸应有硫酸储罐可扣')
const acidAlloc = planFeedFifoAllocations(seed.batches, 'h2so4', 18, TODAY, {
  locationId: 'loc-tank-acid',
  locationName: '硫酸储罐',
  ...FRESH,
})
assert(acidAlloc.length === 2, '硫酸 18kg 应按近效拆成两批')
assert(acidAlloc[0].batchNo === 'SA-109' && acidAlloc[0].qty === 12, '先扣近效 SA-109 全部 12')
assert(acidAlloc[1].batchNo === 'SA-110' && acidAlloc[1].qty === 6, '再扣 SA-110 补足 6')

const full = seed.orders.find((row) => row.id === 'bo-full-01')
const oreLine = full.feedLines.find((row) => row.id === 'line-ore')
const oreBatch = seed.batches.find((row) => row.batchNo === 'LC-2601')
assert(referenceQty(oreLine, full) === 1.56, '整批参考量按基准批量')
assert(calculatedQty(oreLine, full, oreBatch) === 30, '按含量折算 1.56 / 5.2% = 30')
assert(calculatedQty(oreLine, full, { content: null }) == null, '没有含量不能算出计算量')

const charge = seed.orders.find((row) => row.id === 'bo-charge-01')
const rock = charge.feedLines.find((row) => row.id === 'line-ore-rock')
assert(referenceQty(rock, charge) == null, '槽次未确认数量时参考量为空')
assert(!chargeQtyCheck(charge, 9000).ok, '超过罐容拒绝')
const overOperating = chargeQtyCheck(charge, 6000)
assert(overOperating.ok && overOperating.warning, '超过运行上限允许并提示')
applyConfirmChargeQty(seed, { orderId: 'bo-charge-01', qty: 6000, operator: '班长', at: '2026-11-18 10:00' })
assert(referenceQty(rock, charge) === 2400, '确认 6000L 后矿石参考量按比例放大')

const blocked = fresh()
try {
  applyPostFeed(
    blocked,
    {
      orderId: 'bo-charge-01',
      stepNo: 1,
      lineId: 'line-ore-rock',
      batchId: 'mb-ore-01',
      actualQty: 10,
      at: '2026-11-18 10:00',
    },
    TODAY,
  )
  assert(false, '未确认数量不能过账固定量')
} catch (error) {
  assert(error.message.includes('确认下达数量'), error.message)
}

const hard = fresh().orders.find((row) => row.id === 'bo-full-02')
const step2 = hard.steps.find((row) => row.stepNo === 2)
const hardErrors = stepConfirmErrors(hard, step2)
assert(hardErrors.some((row) => row.includes('未合格')), '硬门禁不合格不能确认')

const reassayState = fresh()
const initiated = applyInitiateAssay(reassayState, {
  orderId: 'bo-full-02',
  stepNo: 2,
  schemeId: 'sch-purify-ph',
  sampleLocation: '净化槽取样口',
  operator: '班长',
  at: '2026-11-18 10:25',
})
assert(initiated.record?.id, '硬门禁不合格后可直接再发起化验')
applyCompleteAssay(reassayState, {
  orderId: 'bo-full-02',
  stepNo: 2,
  recordId: initiated.record.id,
  values: { PH: 7.2 },
  sampleLocation: '净化槽取样口',
  operator: '班长',
  at: '2026-11-18 10:30',
})
applyConfirmStep(reassayState, {
  orderId: 'bo-full-02',
  stepNo: 2,
  operator: '班长',
  at: '2026-11-18 10:40',
  equipmentId: 'eq-d-2',
})
assert(
  reassayState.orders.find((row) => row.id === 'bo-full-02').confirmedSteps.some((row) => row.stepNo === 2),
  '重开化验合格后可以确认',
)

const recordState = fresh()
applySaveParams(recordState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  values: { temp: 70 },
  operator: '班长',
  at: '2026-11-18 11:00',
})
const over = recordState.orders.find((row) => row.id === 'bo-full-01').paramActuals[0]
assert(over.over && over.round === 1, '超限要留下本轮')
try {
  applyConfirmStep(recordState, {
    orderId: 'bo-full-01',
    stepNo: 1,
    operator: '班长',
    at: '2026-11-18 11:02',
    equipmentId: 'eq-d-1',
  })
  assert(false, '末轮超限不能确认')
} catch (error) {
  assert(error.message.includes('高于上限'), error.message)
}
applySaveParams(recordState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  values: { temp: 55 },
  operator: '班长',
  at: '2026-11-18 11:03',
})
const tempRows = recordState.orders
  .find((row) => row.id === 'bo-full-01')
  .paramActuals.filter((row) => row.key === 'temp')
assert(tempRows.length === 2 && tempRows[1].round === 2 && !tempRows[1].over, '过程参数可再录一轮，上一轮保留')
applyPostFeedByLocation(
  recordState,
  {
    orderId: 'bo-full-01',
    stepNo: 1,
    lineId: 'line-acid',
    locationId: 'loc-tank-acid',
    actualQty: 18,
    at: '2026-11-18 11:01',
  },
  TODAY,
)
const acidFeeds = recordState.orders
  .find((row) => row.id === 'bo-full-01')
  .feeds.filter((feed) => feed.lineId === 'line-acid')
assert(acidFeeds.length === 2, 'FEFO 硫酸应记两笔拆批')
assert(acidFeeds.every((feed) => feed.deductMode === 'location_fifo'), '拆批均标记库位近效先出')
assert(acidFeeds.every((feed) => feed.round === 1), '同一次过账同轮次')
assert(
  recordState.batches.find((row) => row.batchNo === 'SA-109').qty === 0,
  '近效 SA-109 应扣完',
)
assert(
  recordState.batches.find((row) => row.batchNo === 'SA-110').qty === 464,
  'SA-110 再扣 6',
)

applyPostFeed(
  recordState,
  {
    orderId: 'bo-full-01',
    stepNo: 1,
    lineId: 'line-ore',
    batchId: 'mb-lc-2601',
    actualQty: 29,
    at: '2026-11-18 11:02',
  },
  TODAY,
)
applyConfirmStep(recordState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  operator: '班长',
  at: '2026-11-18 11:05',
  equipmentId: 'eq-d-1',
  outputQty: 12,
  remark: '补录',
})
const confirmedStep = recordState.orders
  .find((row) => row.id === 'bo-full-01')
  .confirmedSteps.find((row) => row.stepNo === 1)
assert(confirmedStep?.equipmentName === '配料罐 R-101', '确认应记下执行设备')
assert(confirmedStep?.outputQty === 12 && confirmedStep?.remark === '补录', '确认应记下出料量和备注')
applyPostFeed(
  recordState,
  {
    orderId: 'bo-full-01',
    stepNo: 1,
    lineId: 'line-acid',
    batchId: 'mb-sa-110',
    actualQty: 1,
    at: '2026-11-18 11:06',
  },
  TODAY,
)
assert(
  recordState.orders.find((row) => row.id === 'bo-full-01').feeds.some((row) => row.at === '2026-11-18 11:06'),
  '确认后仍可投料',
)
try {
  applySaveParams(recordState, {
    orderId: 'bo-full-01',
    stepNo: 1,
    values: { temp: 56 },
    operator: '班长',
    at: '2026-11-18 11:07',
  })
  assert(false, '确认后不能再记过程实绩')
} catch (error) {
  assert(error.message.includes('本步已确认'), error.message)
}

try {
  applyPostFeed(
    fresh(),
    {
      orderId: 'bo-full-01',
      stepNo: 1,
      lineId: 'line-ore',
      batchId: 'mb-lc-2604',
      actualQty: 10,
      at: '2026-11-18 11:00',
    },
    TODAY,
  )
  assert(false, '待检不能过账')
} catch (error) {
  assert(error.message.includes('待检'), error.message)
}

try {
  planFeedFifoAllocations(fresh().batches, 'h2so4', 18, TODAY, { locationId: '' })
  assert(false, '未选库位不能 FEFO')
} catch (error) {
  assert(error.message.includes('库位'), error.message)
}

const recycleState = fresh()
applyPostFeed(
  recycleState,
  {
    orderId: 'bo-full-02',
    stepNo: 2,
    lineId: 'line-alkali',
    batchId: 'mb-alk-r01',
    actualQty: 1.2,
    feedSource: 'recycle',
    operator: '班长',
    at: '2026-11-18 10:15',
  },
  TODAY,
)
const recycleFeed = recycleState.orders.find((row) => row.id === 'bo-full-02').feeds.at(-1)
assert(recycleFeed.feedSource === 'recycle' && recycleFeed.isRecycle, '回流投料应标记来源')
assert(recycleState.batches.find((row) => row.batchNo === 'ALK-R01').qty === 5.3, '回流批应扣库存')

const assayState = fresh()
applyConfirmChargeQty(assayState, { orderId: 'bo-charge-01', qty: 1000, operator: '班长', at: '2026-11-18 08:00' })
applyPostFeed(
  assayState,
  {
    orderId: 'bo-charge-01',
    stepNo: 1,
    lineId: 'line-ore-rock',
    batchId: 'mb-ore-01',
    actualQty: 400,
    at: '2026-11-18 08:10',
  },
  TODAY,
)
applyConfirmStep(assayState, {
  orderId: 'bo-charge-01',
  stepNo: 1,
  operator: '班长',
  at: '2026-11-18 08:20',
  equipmentId: 'eq-d-1',
})
applyPostFeed(
  assayState,
  {
    orderId: 'bo-charge-01',
    stepNo: 2,
    lineId: 'line-leach-acid',
    batchId: 'mb-acid-01',
    actualQty: 12,
    at: '2026-11-18 08:30',
  },
  TODAY,
)
const assayFeed = assayState.orders.find((row) => row.id === 'bo-charge-01').feeds.at(-1)
assert(assayFeed.calculatedQty == null, '只记录步骤可以在没有计算量时过账实加')

const done = fresh().orders.find((row) => row.id === 'bo-full-done')
assert(completionErrors(done).length === 0, `已完成样例不应缺项：${completionErrors(done).join('；')}`)

const earlyOutput = fresh()
applyPostOutput(earlyOutput, {
  orderId: 'bo-full-02',
  stepNo: 3,
  rows: [{ outputId: 'out-li2co3', qty: 27, disposition: 'warehouse', locationId: 'loc-wh-fg' }],
  at: '2026-11-18 12:00',
})
assert(
  earlyOutput.orders.find((row) => row.id === 'bo-full-02').outputsPosted.some((row) => row.qty === 27),
  '本步未确认仍可登记产出',
)

const outputState = fresh()
const doneOrder = outputState.orders.find((row) => row.id === 'bo-full-done')
doneOrder.status = 'running'
doneOrder.outputsPosted = []
applyPostOutput(outputState, {
  orderId: 'bo-full-done',
  stepNo: 3,
  rows: [{ outputId: 'out-li2co3', qty: 27.4, disposition: 'warehouse', locationId: 'loc-wh-fg' }],
  operator: '班长',
  at: '2026-11-18 18:00',
})
applyCompleteOrder(outputState, { orderId: 'bo-full-done', operator: '班长', at: '2026-11-18 18:10' })
assert(outputState.orders.find((row) => row.id === 'bo-full-done').status === 'done', '步骤、投料、产出齐了才能完成')

const skipState = fresh()
applySaveParams(skipState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  values: { temp: 55 },
  operator: '班长',
  at: '2026-11-18 11:00',
})
applyPostFeed(
  skipState,
  {
    orderId: 'bo-full-01',
    stepNo: 1,
    lineId: 'line-acid',
    batchId: 'mb-sa-109',
    actualQty: 1,
    at: '2026-11-18 11:01',
  },
  TODAY,
)
const skipOrder = skipState.orders.find((row) => row.id === 'bo-full-01')
const skipErrors = stepConfirmErrors(skipOrder, skipOrder.steps.find((row) => row.stepNo === 1))
assert(!skipErrors.some((row) => row.includes('过账')), '本步未投的计划物料不拦截确认')
applyConfirmStep(skipState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  operator: '班长',
  at: '2026-11-18 11:05',
  equipmentId: 'eq-d-1',
})
assert(skipOrder.confirmedSteps.some((row) => row.stepNo === 1), '只投部分计划物料仍可确认本步')

const dropState = fresh()
const added = applyAddUnplannedFeedLine(dropState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  itemId: 'li-ore',
  itemName: '锂矿石',
  unit: 'kg',
  extraKind: 'master',
})
applyPostFeed(
  dropState,
  {
    orderId: 'bo-full-01',
    stepNo: 1,
    lineId: added.line.id,
    batchId: 'mb-ore-01',
    actualQty: 10,
    unplanned: true,
    at: '2026-11-18 11:02',
  },
  TODAY,
)
assert(dropState.batches.find((row) => row.id === 'mb-ore-01').qty === 4990, '计划外过账应扣库存')
applyRemoveUnplannedFeedLine(dropState, {
  orderId: 'bo-full-01',
  stepNo: 1,
  lineId: added.line.id,
})
const dropped = dropState.orders.find((row) => row.id === 'bo-full-01')
assert(!dropped.feedLines.some((row) => row.id === added.line.id), '计划外投料行可删除')
assert(!dropped.feeds.some((row) => row.lineId === added.line.id), '删除后过账记录一并去掉')
assert(dropState.batches.find((row) => row.id === 'mb-ore-01').qty === 5000, '删除已过账计划外投料应退回批次')

const queueOrder = JSON.parse(JSON.stringify(fresh().orders.find((row) => row.id === 'bo-full-01')))
const chuyun = { seeAll: false, positions: ['储运岗'], workCenters: ['反应车间'] }
const peiliao = { seeAll: false, positions: ['配料岗'], workCenters: ['反应车间'] }
const purify = queueOrder.steps.find((row) => row.stepNo === 2)
assert(
  stepConfirmErrors(queueOrder, purify, { sequential: true }).some((row) => row.includes('请先确认')),
  '时序开启时未轮到不能确认',
)
assert(
  !stepConfirmErrors(queueOrder, purify, { sequential: false }).some((row) => row.includes('请先确认')),
  '时序关闭时前面阶段不拦截操作',
)
assert(
  !orderVisibleToUser(queueOrder, chuyun, { sequential: true, isStepConfirmed }),
  '时序开启时未轮到的岗位列表不出现',
)
assert(
  orderVisibleToUser(queueOrder, chuyun, { sequential: false, isStepConfirmed }),
  '时序关闭时本岗阶段直接出现',
)
assert(
  orderVisibleToUser(queueOrder, peiliao, { sequential: true, isStepConfirmed }),
  '时序开启时当前阶段岗位看得到',
)
queueOrder.confirmedSteps = [{ stepNo: 1, name: '配料' }]
assert(
  actionableStepsForUser(queueOrder, peiliao, isStepConfirmed, { sequential: false }).length === 0,
  '本岗阶段确认后不再留在执行中',
)
assert(
  orderVisibleToUser(queueOrder, peiliao, { sequential: false, isStepConfirmed }),
  '本岗已确认的指令仍可在全部里查看',
)
assert(
  !orderVisibleToUser(queueOrder, chuyun, { sequential: true, isStepConfirmed }),
  '只确认配料时储运仍不出现',
)
queueOrder.confirmedSteps.push({ stepNo: 2, name: '净化' })
assert(
  orderVisibleToUser(queueOrder, chuyun, { sequential: true, isStepConfirmed }),
  '前面阶段确认后才出现给下一岗位',
)

const spawnState = fresh()
const slagLoc = spawnState.locations.find((row) => row.id === 'loc-yard-slag') || spawnState.locations[0]
applyPostOutput(spawnState, {
  orderId: 'bo-coproduct-ready',
  stepNo: 3,
  rows: [
    {
      outputId: 'out-waste-fslag',
      qty: 100,
      disposition: 'scrap',
      locationId: slagLoc.id,
      spawnDownstream: true,
    },
  ],
  at: '2026-12-08 12:00',
})
assert(
  !spawnState.orders.some((row) => row.parentOrderId === 'bo-coproduct-ready'),
  '登记产出不再当场开下游',
)
const scrapRow = spawnState.orders
  .find((row) => row.id === 'bo-coproduct-ready')
  .outputsPosted.find((row) => row.disposition === 'scrap')
try {
  createBranchOrderFromOutput(spawnState, {
    parentOrderId: 'bo-coproduct-ready',
    batchId: scrapRow.batchId,
    formulaId: 'formula-f-slag-wash',
  })
  assert(false, '废弃不能开下游')
} catch (error) {
  assert(error.message.includes('废弃'), error.message)
}
;[80, 20].forEach((qty, index) => {
  applyPostOutput(spawnState, {
    orderId: 'bo-coproduct-ready',
    stepNo: 3,
    rows: [
      {
        outputId: 'out-waste-fslag',
        qty,
        disposition: 'hold_feed',
        locationId: slagLoc.id,
      },
    ],
    at: `2026-12-08 12:0${index + 5}`,
  })
})
const holdRows = spawnState.orders
  .find((row) => row.id === 'bo-coproduct-ready')
  .outputsPosted.filter((row) => row.qty === 80 || row.qty === 20)
const child = createBranchOrderFromOutputs(spawnState, {
  parentOrderId: 'bo-coproduct-ready',
  batchIds: holdRows.map((row) => row.batchId),
  formulaId: 'formula-f-slag-wash',
})
assert(child?.status === 'pending_release', '下游指令为待下发')
assert(child.qty === 100, '合批批量等于所选产出合计')
assert(
  child.feedLines.some((line) => line.itemId === 'pi-f-slag' && line.preferredBatches?.length === 2),
  '下游投料应预填多笔源批',
)
assert(
  holdRows.every((row) => row.branchOrderId === child.id),
  '合批后多笔产出回写同一子令',
)
try {
  createBranchOrderFromOutput(spawnState, {
    parentOrderId: 'bo-coproduct-ready',
    batchId: holdRows[0].batchId,
    formulaId: 'formula-f-slag-wash',
  })
  assert(false, '同一产出不能重复开下游')
} catch (error) {
  assert(error.message.includes('已开过'), error.message)
}
const autoState = fresh()
const autoStep = autoState.orders
  .find((row) => row.id === 'bo-coproduct-ready')
  .steps.find((step) => step.stepNo === 3)
autoStep.outputs.find((row) => row.id === 'out-waste-fslag').downstreamSpawnMode = 'auto'
applyPostOutput(autoState, {
  orderId: 'bo-coproduct-ready',
  stepNo: 3,
  rows: [
    {
      outputId: 'out-waste-fslag',
      qty: 50,
      disposition: 'hold_feed',
      locationId: slagLoc.id,
    },
  ],
  at: '2026-12-08 12:10',
})
assert(
  !autoState.orders.some((row) => row.parentOrderId === 'bo-coproduct-ready'),
  '自动开已停用，过账不再开下游',
)
const autoPosted = autoState.orders
  .find((row) => row.id === 'bo-coproduct-ready')
  .outputsPosted.find((row) => row.outputId === 'out-waste-fslag')
autoPosted.assayHardGate = true
autoPosted.startAssay = true
try {
  createBranchOrderFromOutput(autoState, {
    parentOrderId: 'bo-coproduct-ready',
    batchId: autoPosted.batchId,
    formulaId: 'formula-f-slag-wash',
  })
  assert(false, '硬门禁未完成不能开下游')
} catch (error) {
  assert(error.message.includes('化验'), error.message)
}

const routeParent = {
  id: 'p',
  formulaName: '净化',
  status: 'running',
  steps: [{ stepNo: 1, enabledOnOrder: true }],
  confirmedSteps: [],
}
const routeChild = { productionRouteId: 'r', parentOrderId: 'p' }
assert(routeUpstreamError([routeParent, routeChild], routeChild, true).includes('净化'), '上游未确认应拦住')
assert(routeUpstreamError([routeParent, routeChild], routeChild, false) === '', '时序关闭不拦')
assert(!chargeSegmentOpen([routeParent, routeChild], { ...routeChild, instructionRole: 'charge' }, true), '时序未放开的子令不展示')
assert(chargeSegmentOpen([routeParent, routeChild], { ...routeChild, instructionRole: 'charge' }, false), '时序关闭时子令展示')
const routeMain = { id: 'm', rootChargeId: 'p' }
const routeOrders = [
  routeMain,
  { id: 'p', stageId: 'entry' },
  { id: 'c', stageId: 'later' },
]
assert(isRouteEntryStage(routeOrders, routeMain, 'entry'), '入口段不能当再开一槽')
assert(!isRouteEntryStage(routeOrders, routeMain, 'later'), '后续段可以再开一槽')
const holdBatch = {
  id: 'b1',
  itemId: 'x',
  qty: 10,
  status: 'await_hold_feed',
  productionRouteId: 'r1',
  expiryControl: false,
}
assert(
  feedBlockReason(holdBatch, 'x', TODAY, { source: 'hold_feed', productionRouteId: 'r1' }) === '',
  '本路线上游产出可投',
)
assert(
  feedBlockReason(holdBatch, 'x', TODAY, { source: 'hold_feed', productionRouteId: 'r2' }).includes('不是本路线'),
  '别的路线不能投',
)
assert(
  feedBlockReason(holdBatch, 'x', TODAY, { source: 'fresh' }).includes('合格'),
  '线边新料不收上游产出',
)

if (failed) {
  console.error(`${failed} failed`)
  process.exit(1)
}
console.log('batch execution rules ok')
