<template>
  <view class="detail-page">
    <view v-if="record" class="card">
      <view class="head-row">
        <text class="req-no">{{ record.reqNo }}</text>
        <text class="status-tag">{{ record.outboundStatus }}</text>
      </view>
      <view class="info-row">
        <text class="label">领料方式</text>
        <text class="val">{{ modeLabel(record.mode) }}</text>
      </view>
      <view v-if="record.auditStatus" class="info-row">
        <text class="label">审核状态</text>
        <text class="val">{{ record.auditStatus }}</text>
      </view>
      <view v-if="record.rejectReason" class="info-row">
        <text class="label">驳回原因</text>
        <text class="val">{{ record.rejectReason }}</text>
      </view>
      <view class="info-row">
        <text class="label">领用车间</text>
        <text class="val">{{ record.workshop }}</text>
      </view>
      <view v-if="record.receiveWarehouse" class="info-row">
        <text class="label">领入位置</text>
        <text class="val">{{ receiveText(record) }}</text>
      </view>
      <view class="info-row">
        <text class="label">申请人</text>
        <text class="val">{{ record.applicant }}</text>
      </view>
      <view class="info-row">
        <text class="label">申请时间</text>
        <text class="val">{{ record.createdAt }}</text>
      </view>
      <view v-if="record.remark" class="info-row">
        <text class="label">备注</text>
        <text class="val">{{ record.remark }}</text>
      </view>
    </view>

    <view v-if="record" class="card">
      <text class="section-title">出库信息（{{ outboundOrders.length }}）</text>
      <view v-if="!outboundOrders.length" class="empty-hint">暂无出库单（审核通过后按仓库生成）</view>
      <view v-for="order in outboundOrders" :key="order.id || order.docNo" class="doc-row">
        <view class="doc-main">
          <text class="doc-no">{{ order.docNo || '—' }}</text>
          <text v-if="order.warehouse" class="doc-wh">{{ order.warehouse }}</text>
        </view>
        <text class="doc-status">{{ order.status || '—' }}</text>
      </view>
    </view>

    <view v-if="batchNos.length" class="card">
      <text class="section-title">批次指令</text>
      <view v-for="no in batchNos" :key="no" class="wo-row">
        <text class="wo-title">{{ record.productName || '—' }}</text>
        <text class="wo-code">{{ no }}</text>
      </view>
    </view>

    <view v-if="record" class="card">
      <text class="section-title">领料明细（{{ record.lineCount }} 项 / 合计 {{ record.totalQty }}）</text>
      <view v-for="line in record.lines" :key="line.id" class="line-row">
        <view class="line-main">
          <text class="line-name">{{ line.itemName }}</text>
          <text class="line-code">{{ line.itemCode }}</text>
        </view>
        <view class="line-sub line-meta">
          <text>规格：{{ displayLineSpec(line) }}</text>
        </view>
        <view class="line-sub">
          <text>{{ placeText(line) }}</text>
          <text>库存：{{ line.warehouseStockQty ?? '—' }}</text>
        </view>
        <view class="line-sub">
          <text class="line-qty">{{ line.shipQty }} {{ line.unit || 'kg' }}</text>
        </view>
        <view v-if="line.sourceBatchNos?.length" class="source-list">
          <text v-for="no in line.sourceBatchNos" :key="no" class="source-tag">{{ no }}</text>
        </view>
      </view>
    </view>

    <view v-if="record" class="tip-card">
      <text>按出库位置拆出库单。仓库和储罐都可以作为领料来源。</text>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getMaterialRequisitionById } from '@/store/materialRequisitionStore'
import { resolveLiveSpec } from '@/mock/productMaterialInfo'

const record = ref(null)

const outboundOrders = computed(() => {
  const list = record.value?.outboundOrders
  if (Array.isArray(list) && list.length) return list.filter((o) => o.docNo || o.id)
  if (record.value?.outboundDocNo) {
    return [
      {
        id: record.value.outboundId || '',
        docNo: record.value.outboundDocNo,
        warehouse: '',
        status: record.value.outboundStatus || '',
      },
    ]
  }
  return []
})

const batchNos = computed(() => {
  const row = record.value
  if (!row || row.mode !== 'batch-order') return []
  const fromLines = (row.lines || []).flatMap((line) => line.sourceBatchNos || [])
  const fromCode = String(row.workOrderCode || '')
    .split('、')
    .map((part) => part.trim())
    .filter(Boolean)
  return [...new Set([...fromLines, ...fromCode])]
})

function displayLineSpec(line) {
  return resolveLiveSpec(line) || line?.specModel || '—'
}

function modeLabel(mode) {
  if (mode === 'quick') return '快速领料'
  if (mode === 'batch-order') return '批次领料'
  return '领料'
}

function receiveText(record) {
  const kind = record.receivePlaceKind === 'warehouse' ? '仓库' : record.receivePlaceKind === 'tank' ? '储罐' : ''
  const name = record.receiveWarehouse || '—'
  return kind ? `${kind} · ${name}` : name
}

function placeText(line) {
  const kind = line.placeKind === 'tank' ? '储罐' : '仓库'
  return `${kind}：${line.shipWarehouse || '—'}`
}

onLoad((query) => {
  record.value = getMaterialRequisitionById(query.id)
  if (!record.value) {
    uni.showToast({ title: '申请单不存在', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 1500)
  }
})
</script>

<style lang="scss" scoped>
$primary: #307068;

.detail-page {
  min-height: 100vh;
  background: #f5f6f8;
  padding: 24rpx;
}

.card {
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.head-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
}

.req-no {
  font-size: 32rpx;
  font-weight: 600;
}

.status-tag {
  font-size: 24rpx;
  color: #fa8c16;
  background: #fff7e6;
  padding: 6rpx 16rpx;
  border-radius: 8rpx;
}

.info-row {
  display: flex;
  justify-content: space-between;
  padding: 14rpx 0;
  font-size: 28rpx;
  border-bottom: 1rpx solid #f5f5f5;
}

.info-row:last-child {
  border-bottom: none;
}

.label {
  color: #8c8c8c;
  flex-shrink: 0;
}

.val.primary {
  color: $primary;
  font-weight: 600;
}

.section-title {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  margin-bottom: 16rpx;
}

.empty-hint {
  font-size: 26rpx;
  color: #8c8c8c;
  padding: 8rpx 0;
}

.doc-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.doc-row:last-child {
  border-bottom: none;
}

.doc-main {
  min-width: 0;
  flex: 1;
}

.doc-no {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: $primary;
}

.doc-wh {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #8c8c8c;
}

.doc-status {
  flex-shrink: 0;
  font-size: 24rpx;
  color: #fa8c16;
  background: #fff7e6;
  padding: 6rpx 14rpx;
  border-radius: 8rpx;
}

.line-row {
  padding: 20rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.line-row:last-child {
  border-bottom: none;
}

.line-name {
  display: block;
  font-size: 28rpx;
  color: #262626;
}

.line-code {
  display: block;
  font-size: 24rpx;
  color: #8c8c8c;
  margin-top: 4rpx;
}

.line-sub {
  display: flex;
  justify-content: space-between;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #595959;
}

.line-sub.line-meta {
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 12rpx 24rpx;
}

.line-qty {
  color: $primary;
  font-weight: 600;
}

.wo-row {
  padding: 16rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.wo-row:last-child {
  border-bottom: none;
}

.wo-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: #262626;
}

.wo-attrs {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #8c8c8c;
}

.wo-code {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #595959;
}

.source-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 10rpx;
}

.source-tag {
  font-size: 22rpx;
  color: #595959;
  background: #f5f6f8;
  padding: 4rpx 10rpx;
  border-radius: 6rpx;
}

.tip-card {
  background: #e6f4ff;
  border-radius: 12rpx;
  padding: 20rpx 24rpx;
  font-size: 24rpx;
  color: #0958d9;
  line-height: 1.6;
}
</style>
