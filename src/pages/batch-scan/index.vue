<template>
  <view class="page">
    <view class="card">
      <text class="hint">扫描批次标签，二维码含批次号与批次数量。剩余数量是该批次现在还剩的数量，不是这个物料的库存合计。含量与批次属性取当前已完成的关联化验；没有化验或尚未完成时为空。</text>
      <view class="scan-row">
        <input v-model="scanText" class="input" placeholder="输入或扫描批次号" />
        <button class="btn-sm" @tap="scan">扫码</button>
      </view>
      <button class="btn" @tap="resolve">查询批次</button>
    </view>

    <view v-if="result" class="card">
      <view class="row"><text class="l">批次号</text><text class="v">{{ result.batchNo || '—' }}</text></view>
      <view class="row"><text class="l">批次数量</text><text class="v">{{ qtyText(result.qrQty, result.unit) }}</text></view>
      <view class="row"><text class="l">剩余数量</text><text class="v">{{ qtyText(result.stockQty, result.unit) }}</text></view>
      <view class="row"><text class="l">物料</text><text class="v">{{ result.itemName || '—' }}</text></view>
      <view class="row"><text class="l">编码</text><text class="v">{{ result.itemCode || '—' }}</text></view>
      <view class="row"><text class="l">规格</text><text class="v">{{ result.specModel || '—' }}</text></view>
      <view class="row"><text class="l">含量</text><text class="v">{{ result.contentText || '—' }}</text></view>
      <view class="row"><text class="l">批次属性</text><text class="v">{{ result.qcAttrText || '—' }}</text></view>
      <view class="row"><text class="l">状态</text><text class="v">{{ result.status || '—' }}</text></view>
      <view class="row"><text class="l">位置</text><text class="v">{{ result.locationName || '—' }}</text></view>
      <view class="row"><text class="l">入库时间</text><text class="v">{{ result.inboundTime || '—' }}</text></view>
      <view class="row"><text class="l">效期</text><text class="v">{{ result.expiryDate || '—' }}</text></view>
      <view class="row"><text class="l">入库单</text><text class="v">{{ result.inboundDocNo || '—' }}</text></view>
      <view class="row"><text class="l">来源</text><text class="v">{{ result.sourceName || '—' }}</text></view>
      <text v-if="result.qtyMismatch" class="warn">批次数量与剩余数量不一致，可能已投料或出库，请以剩余数量为准并补打标签。</text>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { parseBatchQrPayload } from '@/utils/batchQr'
import { getBatchByNo } from '@/store/batchOrderStore'
import { findInboundLineByBatchNo } from '@/utils/inboundBridge'
import { findStockBatchByNo } from '@/utils/stocktakeBridge'
import { resolveBatchAssayDisplay } from '@/utils/batchAssayDisplay'
import { resolveBatchScanSource } from '@/utils/batchScanSource'
import { resolveLiveSpec } from '@/mock/productMaterialInfo'

const scanText = ref('')
const result = ref(null)

function qtyText(qty, unit) {
  if (qty == null || qty === '') return '—'
  return unit ? `${qty} ${unit}` : String(qty)
}

function scan() {
  uni.scanCode({
    success(res) {
      scanText.value = res.result || ''
      resolve()
    },
    fail() {
      uni.showToast({ title: '当前环境请手输批次号', icon: 'none' })
    },
  })
}

function resolve() {
  const parsed = parseBatchQrPayload(scanText.value)
  if (!parsed.batchNo) {
    uni.showToast({ title: '请扫描或输入批次号', icon: 'none' })
    return
  }
  const processBatch = getBatchByNo(parsed.batchNo)
  const stockBatch = findStockBatchByNo(parsed.batchNo)
  const inbound = findInboundLineByBatchNo(parsed.batchNo)
  const stockQty = stockBatch
    ? Number(stockBatch.currentLength ?? stockBatch.qty ?? stockBatch.remainingQty)
    : processBatch
      ? Number(processBatch.qty)
      : inbound
        ? Number(inbound.line.stockQty || inbound.line.qty)
        : null
  const unit = stockBatch?.unit || processBatch?.unit || inbound?.line?.unit || ''
  const assay = resolveBatchAssayDisplay(parsed.batchNo)
  result.value = {
    batchNo: parsed.batchNo,
    qrQty: parsed.qty,
    stockQty: Number.isFinite(stockQty) ? stockQty : null,
    unit,
    itemName: stockBatch?.itemName || processBatch?.itemName || inbound?.line?.itemName || '',
    itemCode: stockBatch?.itemCode || processBatch?.itemCode || inbound?.line?.itemCode || '',
    specModel:
      resolveLiveSpec({
        itemCode: stockBatch?.itemCode || processBatch?.itemCode || inbound?.line?.itemCode || '',
        itemId: inbound?.line?.itemId || processBatch?.itemId || '',
        specModel:
          stockBatch?.attrs?.specModel || inbound?.line?.specModel || inbound?.line?.specAttr || '',
        spec: stockBatch?.attrs?.spec || '',
        model: stockBatch?.attrs?.model || '',
      }) ||
      stockBatch?.attrs?.specModel ||
      inbound?.line?.specModel ||
      inbound?.line?.specAttr ||
      '',
    status:
      stockBatch?.status ||
      processBatch?.status ||
      inbound?.line?.lineStatus ||
      inbound?.order?.status ||
      '',
    locationName:
      stockBatch?.warehouse ||
      processBatch?.locationName ||
      inbound?.line?.warehouse ||
      inbound?.order?.warehouse ||
      '',
    expiryDate:
      stockBatch?.attrs?.expiryDate || processBatch?.expiryDate || inbound?.line?.expiryDate || '',
    inboundTime: inbound?.order?.confirmedAt || inbound?.order?.inboundDate || '',
    inboundDocNo: inbound?.order?.docNo || stockBatch?.sourceDocNo || '',
    sourceName: resolveBatchScanSource({ inbound, processBatch, stockBatch }),
    contentText: assay.contentText,
    qcAttrText: assay.qcAttrText,
    qtyMismatch:
      parsed.qty != null &&
      Number.isFinite(stockQty) &&
      Math.abs(Number(parsed.qty) - Number(stockQty)) > 1e-6,
  }
  if (!stockBatch && !processBatch && !inbound) {
    uni.showToast({ title: '未找到该批次，已显示码内信息', icon: 'none' })
  }
}
</script>

<style scoped>
.page {
  padding: 24rpx;
  background: #f5f6f8;
  min-height: 100vh;
}
.card {
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}
.hint {
  display: block;
  color: #8c8c8c;
  font-size: 24rpx;
  margin-bottom: 16rpx;
}
.scan-row {
  display: flex;
  gap: 12rpx;
  margin-bottom: 16rpx;
}
.input {
  flex: 1;
  height: 72rpx;
  padding: 0 16rpx;
  background: #f5f6f8;
  border-radius: 8rpx;
}
.btn,
.btn-sm {
  background: #307068;
  color: #fff;
  border: none;
}
.btn-sm {
  height: 72rpx;
  line-height: 72rpx;
  padding: 0 24rpx;
  font-size: 26rpx;
}
.row {
  display: flex;
  justify-content: space-between;
  padding: 10rpx 0;
  font-size: 28rpx;
}
.l {
  color: #8c8c8c;
}
.v {
  color: #1f2329;
  max-width: 60%;
  text-align: right;
}
.warn {
  display: block;
  margin-top: 12rpx;
  color: #d48806;
  font-size: 24rpx;
}
</style>
