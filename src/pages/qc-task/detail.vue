<template>
  <view v-if="record" class="detail-page">
    <view class="card">
      <view class="head">
        <text class="title">{{ record.qcNo || record.id }}</text>
        <view class="head-tags">
          <StatusTag v-if="record.hardGate" text="硬门禁" />
          <StatusTag :text="record.qcStatus" />
        </view>
      </view>
      <view class="row"><text class="l">业务类型</text><text class="v">{{ scopeTitle }}</text></view>
      <view class="row">
        <text class="l">质检结果</text>
        <StatusTag v-if="record.qcResult" :text="record.qcResult" />
        <text v-else class="v">—</text>
      </view>
      <view v-for="row in headerRows" :key="row.label" class="row">
        <text class="l">{{ row.label }}</text>
        <text class="v">{{ row.value }}</text>
      </view>
      <view class="row"><text class="l">创建人</text><text class="v">{{ record.creator || '—' }}</text></view>
      <view class="row"><text class="l">创建时间</text><text class="v">{{ record.createdAt || '—' }}</text></view>
      <view class="row"><text class="l">化验模板</text><text class="v">{{ record.templateName || '—' }}</text></view>
      <view class="row"><text class="l">化验方式</text><text class="v">{{ record.inspectMethod || '—' }}</text></view>
      <view v-if="record.inspector" class="row">
        <text class="l">化验人</text><text class="v">{{ record.inspector }}</text>
      </view>
      <view v-if="record.inspectedAt" class="row">
        <text class="l">化验时间</text><text class="v">{{ record.inspectedAt }}</text>
      </view>
      <view v-if="record.entryChannel" class="row">
        <text class="l">录入端</text><text class="v">{{ channelLabel }}</text>
      </view>
      <view v-if="record.inboundOrderNo" class="row">
        <text class="l">入库单</text><text class="v">{{ record.inboundOrderNo }}</text>
      </view>
    </view>

    <view class="section-title">化验明细</view>
    <view v-for="(line, i) in record.lineItems" :key="line.id" class="line-group">
    <view class="line-card">
      <text class="line-title">{{ i + 1 }}. {{ line.itemName || line.productName }}</text>
      <view class="row"><text class="l">物料编码</text><text class="v">{{ line.itemCode || '—' }}</text></view>
      <view v-if="line.specModel" class="row">
        <text class="l">规格型号</text><text class="v">{{ line.specModel }}</text>
      </view>
      <view v-if="line.receiptQty != null" class="row">
        <text class="l">收货数量</text>
        <text class="v">{{ line.receiptQty }} {{ line.unit || '' }}</text>
      </view>
      <view v-if="line.shipQty != null" class="row">
        <text class="l">发货数量</text>
        <text class="v">{{ line.shipQty }} {{ line.unit || '' }}</text>
      </view>
      <view class="row">
        <text class="l">检验数量</text>
        <text class="v">{{ line.inspectQty ?? '—' }} {{ line.unit || '' }}</text>
      </view>
      <view class="row"><text class="l">模板</text><text class="v">{{ line.templateName || '—' }}</text></view>
      <view v-if="measureFields(line).length" class="field-block">
        <text class="field-title">检验项</text>
        <view v-for="fv in measureFields(line)" :key="fv.fieldCode" class="row">
          <text class="l">{{ fieldName(line, fv.fieldCode) }}</text>
          <text class="v">{{ fieldValueText(line, fv) }}</text>
        </view>
      </view>
    </view>
    <view class="card">
      <text class="field-title">质检结果<text v-if="record.lineItems.length > 1"> · {{ line.itemName || line.productName }}</text></text>
      <view class="row">
        <text class="l">结论</text>
        <text class="v">{{ conclusionText(line) }}</text>
      </view>
      <view class="row">
        <text class="l">判定</text>
        <StatusTag v-if="line.lineQcResult" :text="line.lineQcResult" />
        <text v-else class="v">—</text>
      </view>
    </view>
    <view v-if="showDispositionBlock" class="card">
      <text class="field-title">数量处置<text v-if="record.lineItems.length > 1"> · {{ line.itemName || line.productName }}</text></text>
        <view class="row">
          <text class="l wide">{{ dispositionLabels.accept }}</text>
          <text class="v">{{ qtyText(line, line.acceptInboundQty) }}</text>
        </view>
        <view class="row">
          <text class="l wide">{{ dispositionLabels.concession }}</text>
          <text class="v">{{ qtyText(line, line.concessionQty) }}</text>
        </view>
        <view v-if="dispositionLabels.mergeRejectBuckets" class="row">
          <text class="l wide">{{ dispositionLabels.columnReturnExchange }}</text>
          <text class="v">{{ qtyText(line, (Number(line.returnQty) || 0) + (Number(line.exchangeQty) || 0)) }}</text>
        </view>
        <template v-else>
          <view class="row">
            <text class="l wide">{{ dispositionLabels.secondary }}</text>
            <text class="v">{{ qtyText(line, line.returnQty) }}</text>
          </view>
          <view v-if="dispositionLabels.tertiary" class="row">
            <text class="l wide">{{ dispositionLabels.tertiary }}</text>
            <text class="v">{{ qtyText(line, line.exchangeQty) }}</text>
          </view>
        </template>
        <view class="row">
          <text class="l wide">处理方案</text>
          <text class="v">{{ line.treatmentPlan || '—' }}</text>
        </view>
    </view>
    <view v-else-if="line.treatmentPlan && record.bizScope !== '生产过程检' && record.bizScope !== '成品检'" class="card">
      <text class="field-title">处理方案</text>
      <text class="remark-text">{{ line.treatmentPlan }}</text>
    </view>
    </view>

    <view class="card">
      <text class="field-title">整单备注</text>
      <text class="remark-text">{{ record.remark || '—' }}</text>
    </view>

    <button v-if="fromBatch" class="btn-primary" @tap="goBack">返回</button>
    <button v-else-if="record.qcStatus === '待质检'" class="btn-primary" @tap="goInspect">录入化验</button>
    <button v-else-if="canGenerateInbound" class="btn-primary" @tap="onGenerateInbound">生成入库单</button>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { getQcById, getQcBizScopeMeta } from '@/mock/qcTask'
import { evaluateQcInboundGate, getDispositionFieldLabels, showsQcQtyDisposition } from '@/utils/qcDisposition'
import { createInboundFromQcTask } from '@/utils/inboundBridge'

const record = ref(null)
const listBizScope = ref('')
const fromBatch = ref(false)

const scopeTitle = computed(() => getQcBizScopeMeta(record.value?.bizScope)?.title || record.value?.bizScope || '—')

const channelLabel = computed(() => {
  const c = record.value?.entryChannel
  if (c === 'miniprogram') return '小程序'
  if (c === 'web') return 'WEB'
  return c || '—'
})

const headerRows = computed(() => {
  const r = record.value
  if (!r) return []
  if (r.bizScope === '来料质检' || r.bizScope === '外协回货检') {
    return [
      { label: '来源单号', value: r.sourceDocNo || '—' },
      { label: '供应商', value: r.supplier || '—' },
    ]
  }
  if (r.bizScope === '生产过程检' || r.bizScope === '成品检') {
    return [
      { label: '批次指令', value: r.batchNo || '—' },
      { label: '工序', value: r.processName || '—' },
      ...(r.assaySchemeName ? [{ label: '化验方案', value: r.assaySchemeName }] : []),
      { label: '取样位置', value: r.sampleLocation || '—' },
    ]
  }
  return [
    { label: '销售单号', value: r.salesOrderNo || '—' },
    { label: '客户', value: r.customerName || '—' },
    { label: '出库单号', value: r.outboundDocNo || '—' },
    { label: '出库仓库', value: r.outboundWarehouse || '—' },
  ]
})

const dispositionLabels = computed(() => getDispositionFieldLabels(record.value?.bizScope))
const showDispositionBlock = computed(() => showsQcQtyDisposition(record.value?.bizScope))

const canGenerateInbound = computed(() => evaluateQcInboundGate(record.value).ok)

const HIDDEN_MEASURE_CODES = new Set([
  'QC_CONCLUSION',
  'QC_INSPECT_REMARK',
  'QC_INSPECT_METHOD',
  'QC_INSPECT_QTY',
])

function measureFields(line) {
  return (line.fieldValues || []).filter((fv) => {
    const code = fv.fieldCode || fv.code || ''
    if (HIDDEN_MEASURE_CODES.has(code)) return false
    const field = (line.templateFields || []).find((item) => item.code === code)
    if (field?.isConclusion || field?.isPresetInspectMethod || field?.isPresetInspectQty) return false
    return true
  })
}

function conclusionText(line) {
  const hit = (line.fieldValues || []).find(
    (fv) => (fv.fieldCode || fv.code) === 'QC_CONCLUSION',
  )
  const value = hit?.value
  if (value != null && String(value).trim() !== '') return String(value)
  return '—'
}

function fieldValueText(line, fv) {
  const code = fv.fieldCode || fv.code
  const raw = fv.value
  if (raw == null || raw === '') return '—'
  const field = (line.templateFields || []).find((item) => item.code === code)
  const unit = field?.unit ? ` ${field.unit}` : ''
  return `${raw}${unit}`
}

function qtyText(line, value) {
  if (value == null || value === '') return '—'
  const unit = line.unit ? ` ${line.unit}` : ''
  return `${value}${unit}`
}

function onGenerateInbound() {
  const result = createInboundFromQcTask(record.value)
  if (!result.ok) {
    uni.showToast({ title: result.message || '未生成入库单', icon: 'none' })
    return
  }
  record.value = getQcById(record.value.id)
  uni.showToast({ title: result.message, icon: 'none' })
}

function fieldName(line, code) {
  const f = (line.templateFields || []).find((x) => x.code === code)
  return f?.name || code
}

onLoad((query) => {
  listBizScope.value = decodeURIComponent(query.bizScope || '')
  fromBatch.value = query.from === 'batch'
  record.value = getQcById(query.id)
  if (!record.value) {
    uni.showToast({ title: '任务不存在', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 1500)
  }
})

function goBack() {
  uni.navigateBack()
}

function goInspect() {
  const scope = listBizScope.value || record.value?.bizScope || ''
  const qs = scope ? `&bizScope=${encodeURIComponent(scope)}` : ''
  uni.navigateTo({ url: `/pages/qc-task/inspect?id=${record.value.id}${qs}` })
}
</script>

<style lang="scss" scoped>
.detail-page {
  padding: 24rpx;
  padding-bottom: 140rpx;
}

.card,
.line-card {
  background: $bg-card;
  border-radius: $radius;
  padding: 28rpx;
  margin-bottom: 20rpx;
}

.line-group {
  margin-bottom: 8rpx;
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 16rpx;
}

.head-tags {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.title {
  font-size: 32rpx;
  font-weight: 600;
}

.row {
  display: flex;
  margin-top: 12rpx;
  font-size: 26rpx;
}

.l {
  width: 160rpx;
  color: $text-secondary;
  flex-shrink: 0;
}

.v {
  flex: 1;
  color: $text-primary;
}

.section-title {
  font-size: 30rpx;
  font-weight: 600;
  margin: 8rpx 0 16rpx;
}

.line-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 8rpx;
}

.disp-block,
.field-block {
  margin-top: 12rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid $border;
}

.field-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: $text-primary;
  margin-bottom: 8rpx;
}

.l.wide {
  width: 200rpx;
}

.remark-text {
  display: block;
  font-size: 26rpx;
  line-height: 1.6;
  color: $text-primary;
}

.btn-primary {
  position: fixed;
  left: 24rpx;
  right: 24rpx;
  bottom: 48rpx;
  height: 88rpx;
  line-height: 88rpx;
  background: $primary;
  color: #fff;
  border-radius: 12rpx;
  border: none;
}
</style>
