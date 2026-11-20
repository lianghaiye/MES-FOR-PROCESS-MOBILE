import { createBatchDemoSeed } from '../src/mock/batchOrderSeed.js'
import {
  applyCompleteOrder,
  applyConfirmChargeQty,
  applyConfirmStep,
  applyPostFeed,
  applyPostOutput,
  applySaveParams,
  applySaveSample,
  calculatedQty,
  chargeQtyCheck,
  completionErrors,
  feedBlockReason,
  listFeedableBatches,
  referenceQty,
  stepConfirmErrors,
} from '../src/utils/batchExecution.js'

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
const feedable = listFeedableBatches(seed.batches, 'li-conc', TODAY).map((row) => row.batchNo)
assert(feedable[0] === 'LC-2602', '近效期合格批次应排在最前')
assert(feedable.includes('LC-2603'), '让步接收可以投料')
assert(!feedable.includes('LC-2604'), '待检不出现')
assert(!feedable.includes('LC-2605'), '不合格不出现')
assert(!feedable.includes('LC-2606'), '过期不出现')
assert(feedBlockReason(seed.batches.find((row) => row.batchNo === 'LC-2604'), 'li-conc', TODAY).includes('待检'), '待检原因')
assert(feedBlockReason(seed.batches.find((row) => row.batchNo === 'SA-111'), 'h2so4', TODAY).includes('待检'), '未启用效期的待检仍不可投')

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
assert(hardErrors.some((row) => row.includes('未放行')), '硬放行待补加不能确认')

const supplementState = fresh()
try {
  applySaveSample(supplementState, {
    orderId: 'bo-full-02',
    stepNo: 2,
    pointCode: 'PH',
    value: 7,
    operator: '班长',
    at: '2026-11-18 10:30',
  })
  assert(false, '未补加不能开下一轮')
} catch (error) {
  assert(error.message.includes('补加'), error.message)
}

applyPostFeed(
  supplementState,
  {
    orderId: 'bo-full-02',
    stepNo: 2,
    lineId: 'line-alkali',
    batchId: 'mb-alk-01',
    actualQty: 0.4,
    supplement: true,
    operator: '班长',
    at: '2026-11-18 10:20',
  },
  TODAY,
)
applySaveSample(supplementState, {
  orderId: 'bo-full-02',
  stepNo: 2,
  pointCode: 'PH',
  value: 7.2,
  operator: '班长',
  at: '2026-11-18 10:30',
})
applyConfirmStep(supplementState, {
  orderId: 'bo-full-02',
  stepNo: 2,
  operator: '班长',
  at: '2026-11-18 10:40',
})
assert(
  supplementState.orders.find((row) => row.id === 'bo-full-02').confirmedSteps.some((row) => row.stepNo === 2),
  '补加并放行后可以确认',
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
assert(over.over, '超限要留下本轮')
applyPostFeed(
  recordState,
  {
    orderId: 'bo-full-01',
    stepNo: 1,
    lineId: 'line-acid',
    batchId: 'mb-sa-110',
    actualQty: 18,
    at: '2026-11-18 11:01',
  },
  TODAY,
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
})
assert(
  recordState.orders.find((row) => row.id === 'bo-full-01').confirmedSteps.some((row) => row.stepNo === 1),
  '只记录步骤超限后仍可确认',
)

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
applyConfirmStep(assayState, { orderId: 'bo-charge-01', stepNo: 1, operator: '班长', at: '2026-11-18 08:20' })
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

try {
  applyPostOutput(fresh(), {
    orderId: 'bo-full-02',
    stepNo: 3,
    rows: [{ outputId: 'out-li2co3', qty: 27 }],
    at: '2026-11-18 12:00',
  })
  assert(false, '未确认不能产出')
} catch (error) {
  assert(error.message.includes('确认'), error.message)
}

const outputState = fresh()
const doneOrder = outputState.orders.find((row) => row.id === 'bo-full-done')
doneOrder.status = 'running'
doneOrder.outputsPosted = []
applyPostOutput(outputState, {
  orderId: 'bo-full-done',
  stepNo: 3,
  rows: [{ outputId: 'out-li2co3', qty: 27.4 }],
  operator: '班长',
  at: '2026-11-18 18:00',
})
applyCompleteOrder(outputState, { orderId: 'bo-full-done', operator: '班长', at: '2026-11-18 18:10' })
assert(outputState.orders.find((row) => row.id === 'bo-full-done').status === 'done', '步骤、投料、产出齐了才能完成')

if (failed) {
  console.error(`${failed} failed`)
  process.exit(1)
}
console.log('batch execution rules ok')
