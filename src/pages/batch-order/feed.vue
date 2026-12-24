<template>
  <view class="page" :class="{ 'has-footer': showQtyFooter }">
    <view class="card">
      <text class="section">{{ pageTitle }}</text>
      <text v-if="line" class="hint">
        {{ line.itemName }}
        <text v-if="line.unplanned"> · 计划外</text>
        <text v-else> · 参考量 {{ refText }}</text>
      </text>
      <text v-if="preferredBatchText" class="hint">{{ preferredBatchText }}</text>

      <view class="option-row">
        <text class="option-label">投料来源</text>
        <view class="segment">
          <view
            class="segment-item"
            :class="{ active: feedSource === 'fresh' }"
            @tap="setSource('fresh')"
          >
            线边新料
          </view>
          <view
            class="segment-item"
            :class="{ active: feedSource === 'recycle' }"
            @tap="setSource('recycle')"
          >
            回流料
          </view>
          <view
            v-if="order"
            class="segment-item"
            :class="{ active: feedSource === 'hold_feed' }"
            @tap="setSource('hold_feed')"
          >
            上游产出
          </view>
        </view>
      </view>

      <view v-if="showModeSwitch" class="option-row">
        <text class="option-label">扣减方式</text>
        <view class="segment">
          <view
            class="segment-item"
            :class="{ active: deductMode === 'batch_pick' }"
            @tap="setMode('batch_pick')"
          >
            自主选批
          </view>
          <view
            class="segment-item"
            :class="{ active: deductMode === 'location_fifo' }"
            @tap="setMode('location_fifo')"
          >
            近效先出
          </view>
        </view>
      </view>
      <view v-else-if="fifoOnly" class="option-row readonly">
        <text class="option-label">扣减方式</text>
        <text class="option-value">库位近效先出（FEFO）</text>
      </view>
      <view v-else-if="pickOnly" class="option-row readonly">
        <text class="option-label">扣减方式</text>
        <text class="option-value">自主选批</text>
      </view>
    </view>

    <template v-if="isFifo">
      <view class="card">
        <text class="field-label">来源库位 / 储罐</text>
        <view v-if="!locations.length" class="empty">该物料没有可扣库位</view>
        <view
          v-for="loc in locations"
          :key="loc.id"
          class="card loc-card"
          :class="{ active: selectedLocationId === loc.id }"
          @tap="selectedLocationId = loc.id"
        >
          <view class="card-head">
            <text class="no">{{ loc.name }}</text>
            <text class="loc-kind">{{ loc.kind === 'tank' ? '储罐' : '仓库' }}</text>
          </view>
          <text class="hint">可扣 {{ loc.qty }} {{ loc.unit }}</text>
        </view>
      </view>
    </template>

    <template v-else>
      <view class="card">
        <view class="scan-row">
          <input v-model="scanText" class="input" placeholder="输入或扫描批次号" />
          <button class="btn-sm" @tap="scan">扫码</button>
        </view>
        <button class="btn ghost" @tap="matchScan">核对批次</button>
      </view>

      <view v-if="!batches.length" class="empty">{{ emptyBatchText }}</view>

      <view
        v-for="(batch, index) in batches"
        :key="batch.id"
        class="card"
        :class="{ active: selectedId === batch.id }"
        @tap="selectedId = batch.id"
      >
        <view class="card-head">
          <text class="no">{{ batch.itemName || '—' }}</text>
        </view>
        <view class="row"><text class="label">编码</text><text class="val">{{ batchItemCode(batch) }}</text></view>
        <view class="row"><text class="label">批次</text><text class="val">{{ batch.batchNo || '—' }}</text></view>
        <view class="row"><text class="label">库位</text><text class="val">{{ batch.locationName || '—' }}</text></view>
        <view class="row"><text class="label">可用量</text><text class="val">{{ batch.qty }} {{ batch.unit }}</text></view>
        <view class="row">
          <text class="label">含量</text>
          <text class="val">{{ batch.content == null ? '—' : batch.content + '%' }}</text>
        </view>
        <view class="row">
          <text class="label">批次属性</text>
          <text class="val">{{ batchAttrText(batch) }}</text>
        </view>
        <view class="row">
          <text class="label">失效</text>
          <text class="val">{{ batch.expiryControl ? batch.expiryDate : '未启用效期' }}</text>
        </view>
        <text v-if="index === 0 && batch.expiryControl" class="hint">近效期优先</text>
        <text v-if="selectedId === batch.id && calcText" class="hint">指导量 {{ calcText }}</text>
      </view>
    </template>

    <!-- 实加量固定底部，避免批次多时滑到底才填 -->
    <view v-if="showQtyFooter" class="qty-footer">
      <text v-if="footerSelectedHint" class="footer-hint">{{ footerSelectedHint }}</text>
      <view class="qty-row">
        <text class="field-label">实加量</text>
        <input
          v-model="actualQty"
          class="input qty-input"
          type="digit"
          :placeholder="isFifo ? '系统按近效期自动拆批' : '可以和指导量不同'"
        />
        <text class="qty-unit">{{ qtyUnit }}</text>
      </view>
      <view v-if="isFifo && fifoPreviewText" class="preview">
        <text class="preview-title">将按近效先出拆为</text>
        <text class="hint">{{ fifoPreviewText }}</text>
      </view>
      <text v-if="isFifo && fifoPreviewError" class="warn">{{ fifoPreviewError }}</text>
      <button class="btn" @tap="isFifo ? submitFifo() : submitPick()">确认投料</button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { parseBatchQrPayload } from '@/utils/batchQr'
import {
  explainScan,
  FEED_DEDUCT_MODES,
  FEED_SOURCES,
  getFeedDeductMode,
  getOrder,
  listFeedLocations,
  listSelectableBatches,
  postFeed,
  postFeedByLocation,
  previewFeedFifo,
  resolveFeedSourceForItem,
} from '@/store/batchOrderStore'
import { calculatedQty, referenceText } from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import { resolveBatchAssayDisplay } from '@/utils/batchAssayDisplay'
import { findStockBatchByNo } from '@/utils/stocktakeBridge'

const orderId = ref('')
const stepNo = ref(1)
const lineId = ref('')
const order = ref(null)
const batches = ref([])
const locations = ref([])
const selectedId = ref('')
const selectedLocationId = ref('')
const actualQty = ref('')
const scanText = ref('')
const feedSource = ref(FEED_SOURCES.FRESH)
const sourceFromQuery = ref('')
const sourceReady = ref(false)
const deductMode = ref(FEED_DEDUCT_MODES.LOCATION_FIFO)
const paramMode = ref(FEED_DEDUCT_MODES.EITHER)

const line = computed(() => order.value?.feedLines?.find((row) => row.id === lineId.value) || null)
const pageTitle = computed(() => (line.value?.unplanned ? '计划外投料' : '投料'))
/** 实加量单位跟本行物料，不跟指令下达数量单位 */
const qtyUnit = computed(() => {
  if (line.value?.unit) return line.value.unit
  if (selectedBatch.value?.unit) return selectedBatch.value.unit
  const loc = locations.value.find((row) => row.id === selectedLocationId.value)
  if (loc?.unit) return loc.unit
  return ''
})
const refText = computed(() => (line.value && order.value ? referenceText(line.value, order.value) : '—'))
const preferredBatchText = computed(() => {
  const batches = line.value?.preferredBatches || []
  if (batches.length > 1) {
    return `按源批分批投：${batches.map((row) => `${row.batchNo || '—'} ${row.qty || ''}`).join('；')}`
  }
  if (line.value?.preferredBatchNo) return `指定批次 ${line.value.preferredBatchNo}`
  return ''
})
const selectedBatch = computed(() => batches.value.find((row) => row.id === selectedId.value) || null)
const calcText = computed(() => {
  if (!line.value || line.value.unplanned || !order.value || !selectedBatch.value) return ''
  const qty = calculatedQty(line.value, order.value, selectedBatch.value)
  if (qty == null) return line.value.calcMode === 'assay' ? '待取样，只记录步骤可先过账' : '不能计算'
  return `${qty} ${line.value.unit}`
})
const fifoOnly = computed(() => paramMode.value === FEED_DEDUCT_MODES.LOCATION_FIFO)
const pickOnly = computed(() => paramMode.value === FEED_DEDUCT_MODES.BATCH_PICK)
const showModeSwitch = computed(() => paramMode.value === FEED_DEDUCT_MODES.EITHER)
const isFifo = computed(() => deductMode.value === FEED_DEDUCT_MODES.LOCATION_FIFO)
const emptyBatchText = computed(() => {
  if (feedSource.value === FEED_SOURCES.HOLD) {
    return '还没有可投的上游产出。'
  }
  if (feedSource.value === FEED_SOURCES.RECYCLE) return '没有可投的回流批次（待回用）。'
  return '没有可投批次。待检、不合格、过期和回流批次不会出现在这里。'
})
const showQtyFooter = computed(() => {
  if (isFifo.value) return Boolean(locations.value.length)
  return Boolean(batches.value.length)
})
const footerSelectedHint = computed(() => {
  if (isFifo.value) {
    const loc = locations.value.find((row) => row.id === selectedLocationId.value)
    return loc ? `已选库位 ${loc.name}` : '请先选择来源库位'
  }
  const batch = selectedBatch.value
  return batch ? `已选批次 ${batch.batchNo}` : '请先选择批次'
})

const fifoPreview = computed(() => {
  if (!isFifo.value || !selectedLocationId.value || !actualQty.value || !line.value?.itemId) {
    return { rows: [], error: '' }
  }
  try {
    const rows = previewFeedFifo(line.value.itemId, actualQty.value, selectedLocationId.value, {
      source: feedSource.value,
      order: order.value,
    })
    return { rows, error: '' }
  } catch (error) {
    return { rows: [], error: error.message || '无法预览拆批' }
  }
})
const fifoPreviewText = computed(() => {
  if (!fifoPreview.value.rows.length) return ''
  return fifoPreview.value.rows.map((row) => `${row.batchNo} ${row.qty}`).join(' + ')
})
const fifoPreviewError = computed(() => fifoPreview.value.error)

function batchItemCode(batch) {
  const stock = batch?.batchNo ? findStockBatchByNo(batch.batchNo) : null
  const code = String(
    batch?.itemCode || stock?.itemCode || line.value?.itemCode || batch?.itemId || '',
  ).trim()
  return code || '—'
}

function batchAttrText(batch) {
  const assay = resolveBatchAssayDisplay(batch?.batchNo)
  if (assay.qcAttrText) return assay.qcAttrText
  const attrs = Array.isArray(batch?.qcAttrs) ? batch.qcAttrs : []
  if (!attrs.length) return '—'
  return attrs
    .map((row) => {
      const name = row.name || row.code
      const unit = String(row.unit || '').trim()
      return unit ? `${name} ${row.value} ${unit}` : `${name} ${row.value}`
    })
    .join(' · ')
}

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  lineId.value = query.lineId || ''
  sourceFromQuery.value = String(query.source || '').trim()
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  reload()
})

function applyDeductModeForSource() {
  paramMode.value = getFeedDeductMode(feedSource.value)
  if (fifoOnly.value) deductMode.value = FEED_DEDUCT_MODES.LOCATION_FIFO
  else if (pickOnly.value) deductMode.value = FEED_DEDUCT_MODES.BATCH_PICK
  else deductMode.value = FEED_DEDUCT_MODES.LOCATION_FIFO
}

function reloadCandidates() {
  const itemId = line.value?.itemId
  if (!itemId) {
    batches.value = []
    locations.value = []
    selectedId.value = ''
    selectedLocationId.value = ''
    return
  }
  batches.value = listSelectableBatches(itemId, {
    source: feedSource.value,
    productionRouteId: order.value?.productionRouteId,
    order: order.value,
    stepNo: stepNo.value,
  })
  locations.value = listFeedLocations(itemId, { source: feedSource.value, order: order.value })
  const preferred = line.value?.preferredBatchId
  selectedId.value =
    (preferred && batches.value.some((row) => row.id === preferred) && preferred) ||
    batches.value[0]?.id ||
    ''
  selectedLocationId.value = locations.value[0]?.id || ''
}

function pickInitialSource() {
  const q = sourceFromQuery.value
  if (q === FEED_SOURCES.HOLD) return FEED_SOURCES.HOLD
  if (q === FEED_SOURCES.RECYCLE || q === FEED_SOURCES.FRESH) return q
  if (!line.value?.itemId) return FEED_SOURCES.FRESH
  return resolveFeedSourceForItem(order.value, line.value.itemId, stepNo.value) || FEED_SOURCES.FRESH
}

function reload() {
  order.value = getOrder(orderId.value)
  if (!sourceReady.value) {
    feedSource.value = pickInitialSource()
    sourceFromQuery.value = ''
    sourceReady.value = true
  }
  applyDeductModeForSource()
  reloadCandidates()
}

function setSource(source) {
  feedSource.value = source
  applyDeductModeForSource()
  reloadCandidates()
}

function setMode(mode) {
  deductMode.value = mode
}

function scan() {
  uni.scanCode({
    success(res) {
      scanText.value = res.result || ''
      matchScan()
    },
    fail() {
      uni.showToast({ title: '当前环境请手输批次号', icon: 'none' })
    },
  })
}

function matchScan() {
  const parsed = parseBatchQrPayload(scanText.value)
  const code = parsed.batchNo
  if (!code) return
  const result = explainScan(code, line.value?.itemId, {
    source: feedSource.value,
    productionRouteId: order.value?.productionRouteId,
    order: order.value,
    stepNo: stepNo.value,
  })
  if (!result.ok) {
    uni.showToast({ title: result.message, icon: 'none' })
    return
  }
  selectedId.value = result.batch.id
  uni.showToast({ title: '已选中 ' + result.batch.batchNo, icon: 'none' })
}

function assertCanFeed() {
  const user = getUser()
  const step = order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value))
  if (!orderVisibleToUser(order.value, user) || !canOperateStep(step, user)) {
    throw new Error('非本岗阶段，不可投料')
  }
  if (!line.value) throw new Error('投料行不存在')
}

function submitPick() {
  try {
    assertCanFeed()
    postFeed({
      orderId: orderId.value,
      stepNo: stepNo.value,
      lineId: line.value.id,
      batchId: selectedId.value,
      actualQty: actualQty.value,
      feedSource: feedSource.value,
      unplanned: Boolean(line.value.unplanned),
      operator: getUser()?.displayName || '',
    })
    uni.showToast({ title: '投料成功', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 400)
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function submitFifo() {
  try {
    assertCanFeed()
    if (!selectedLocationId.value) throw new Error('请选择来源库位（储罐/仓库）')
    postFeedByLocation({
      orderId: orderId.value,
      stepNo: stepNo.value,
      lineId: line.value.id,
      itemId: line.value.itemId,
      locationId: selectedLocationId.value,
      actualQty: actualQty.value,
      feedSource: feedSource.value,
      unplanned: Boolean(line.value.unplanned),
      operator: getUser()?.displayName || '',
    })
    uni.showToast({ title: '投料成功', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 400)
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx 24rpx 48rpx;
  box-sizing: border-box;
}

.page.has-footer {
  padding-bottom: calc(360rpx + env(safe-area-inset-bottom));
}

.qty-footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  background: #fff;
  border-top: 1rpx solid #e5e6eb;
  box-shadow: 0 -8rpx 24rpx rgba(31, 35, 41, 0.06);
}

.footer-hint {
  display: block;
  margin-bottom: 8rpx;
  font-size: 22rpx;
  color: $text-secondary;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
  border: 2rpx solid transparent;
}

.card.active {
  border-color: $primary;
}

.loc-card {
  margin: 16rpx 0 0;
  padding: 20rpx;
}

.card-head,
.row,
.scan-row {
  display: flex;
  justify-content: space-between;
  align-items: stretch;
}

.scan-row {
  gap: 12rpx;
}

.scan-row .input {
  margin: 0;
}

.scan-row .btn-sm {
  margin: 0;
  padding: 0 24rpx;
  flex-shrink: 0;
}

.section,
.no {
  font-size: 32rpx;
  font-weight: 600;
}

.section {
  display: block;
  margin-bottom: 8rpx;
}

.hint,
.label {
  color: $text-secondary;
  font-size: 24rpx;
}

.hint {
  display: block;
  margin-top: 8rpx;
  line-height: 1.5;
}

.row {
  margin-top: 10rpx;
  font-size: 26rpx;
}

.val {
  color: $text-primary;
  text-align: right;
  max-width: 70%;
}

/* 本页控件统一 32px = 64rpx */
.input {
  flex: 1;
  height: 64rpx;
  margin: 16rpx 16rpx 16rpx 0;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.qty-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.qty-input {
  margin: 0;
  flex: 1;
}

.qty-unit {
  flex-shrink: 0;
  min-width: 48rpx;
  font-size: 26rpx;
  color: $text-secondary;
  line-height: 64rpx;
}

.field-label {
  flex-shrink: 0;
  font-size: 26rpx;
  color: $text-primary;
  line-height: 64rpx;
}

.option-row {
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid #f0f0f0;
}

.option-row.readonly {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.option-label {
  display: block;
  margin-bottom: 10rpx;
  font-size: 24rpx;
  color: $text-secondary;
}

.option-row.readonly .option-label {
  margin-bottom: 0;
}

.option-value {
  font-size: 26rpx;
  color: $text-primary;
  font-weight: 500;
}

.segment {
  display: flex;
  align-items: stretch;
  height: 64rpx;
  padding: 4rpx;
  background: #f2f3f5;
  border-radius: 12rpx;
  box-sizing: border-box;
}

.segment-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 8rpx;
  border-radius: 10rpx;
  font-size: 24rpx;
  color: #86909c;
  line-height: 1.2;
  box-sizing: border-box;
}

.segment-item.active {
  color: $text-primary;
  background: #fff;
  font-weight: 600;
  box-shadow: 0 1rpx 4rpx rgba(0, 0, 0, 0.06);
}

.loc-kind {
  font-size: 22rpx;
  color: #86909c;
  background: #f2f3f5;
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
}

.preview {
  margin-top: 12rpx;
  padding: 12rpx 16rpx;
  background: #f7f8fa;
  border-radius: 12rpx;
}

.preview-title {
  display: block;
  font-size: 24rpx;
  color: $text-primary;
  font-weight: 600;
}

.warn {
  display: block;
  margin-top: 8rpx;
  color: #d48806;
  font-size: 24rpx;
}

.btn,
.btn-sm {
  height: 64rpx;
  line-height: 64rpx;
  padding: 0 24rpx;
  background: $primary;
  color: #fff;
  border-radius: 12rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.btn {
  margin-top: 16rpx;
  width: 100%;
}

.ghost {
  background: $primary-light;
  color: $primary;
}

.empty {
  padding: 40rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
