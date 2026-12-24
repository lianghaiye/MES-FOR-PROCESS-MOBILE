<template>
  <view v-if="record" class="inspect-page">
    <view class="card header-card">
      <view class="header-top">
        <text class="qc-no">{{ record.qcNo }}</text>
        <view class="header-tags">
          <text class="biz-tag">{{ record.bizScope }}</text>
          <text v-if="record.hardGate" class="gate-tag hard">硬门禁</text>
          <text v-else-if="record.bizScope === '生产过程检'" class="gate-tag soft">只记录</text>
        </view>
      </view>
      <view v-for="row in headerRows" :key="row.label" class="header-row">
        <text class="header-label">{{ row.label }}</text>
        <text class="header-val">{{ row.value }}</text>
      </view>
    </view>

    <view v-for="(line, index) in formLines" :key="line.id" class="line-card">
      <text class="line-title">明细 {{ index + 1 }} · {{ line.itemName }}</text>
      <view class="item-meta">{{ formatItemMeta(line) }}</view>
      <view class="info-row">
        <text class="info-label">模板</text>
        <text class="info-val">{{ line.templateName || '—' }}</text>
      </view>
      <view v-if="sheetRuleTip(line)" class="rule-tip">{{ sheetRuleTip(line) }}</view>

      <!-- 基本信息：方式 / 数量 / 备注 -->
      <view v-if="headerFields(line).length" class="sheet-section">
        <view class="sheet-title">基本信息</view>
        <view
          v-for="field in headerFields(line)"
          :key="field.code"
          class="field-block"
        >
          <QcFieldInput
            :field="field"
            :model-value="getFieldValue(line, field.code)"
            @update:model-value="(v) => setFieldValue(line, field, v)"
          />
        </view>
      </view>

      <!-- 检验项目 -->
      <view class="sheet-section">
        <view class="sheet-title">检验项目</view>
        <view v-if="!inspectBlocks(line).length" class="section-empty">该模板未配置检验项目</view>
        <template v-for="block in inspectBlocks(line)" :key="block.key">
          <view v-if="block.type === 'simple'" class="inspect-item-card">
            <QcFieldInput
              :field="block.field"
              :model-value="getFieldValue(line, block.field.code)"
              @update:model-value="(v) => setFieldValue(line, block.field, v)"
            />
          </view>
          <view v-else class="composite-card">
            <view class="composite-card-head">
              <view class="composite-card-title-wrap">
                <text class="composite-card-title">{{ block.field.name }}</text>
                <text class="composite-badge">复合</text>
              </view>
              <text v-if="block.field.required !== false" class="composite-req">必填</text>
            </view>
            <view
              v-for="child in block.children"
              :key="child.code"
              class="composite-child"
            >
              <QcFieldInput
                :field="child"
                :model-value="getFieldValue(line, child.code)"
                @update:model-value="(v) => setFieldValue(line, child, v)"
              />
            </view>
          </view>
        </template>
      </view>

      <!-- 整单结论 -->
      <view class="sheet-section sheet-conclusion">
        <view class="sheet-title">整单结论</view>
        <view
          v-for="field in conclusionFields(line)"
          :key="field.code"
          class="field-block"
        >
          <QcFieldInput
            :field="field"
            :model-value="getFieldValue(line, field.code)"
            @update:model-value="(v) => setFieldValue(line, field, v)"
          />
        </view>

        <view v-if="showPlanPicker(line)" class="field-block">
          <text class="field-label"><text class="req">*</text>处理方案</text>
          <text class="hint">出厂化验仍按方案处理，不属于化验模板指标</text>
          <picker
            mode="selector"
            :range="planOpts"
            :value="planPickerIndex(line)"
            @change="onTreatmentPlanChange($event, line)"
          >
            <view class="picker-field">
              <text :class="{ placeholder: !line.treatmentPlan }">
                {{ line.treatmentPlan || '请选择' }}
              </text>
              <text class="picker-arrow">▼</text>
            </view>
          </picker>
        </view>

        <view v-if="showDisposition" class="disp-card">
          <text class="disp-title"><text v-if="needTreatmentForLine(line)" class="req">*</text>数量处置</text>
          <text class="hint">{{ dispositionLabels.treatmentTip }}</text>
          <text v-if="!needTreatmentForLine(line)" class="hint">{{ dispositionLabels.passOptionalTip }}</text>
          <view class="disp-row">
            <text class="disp-label">{{ dispositionLabels.accept }}</text>
            <input
              class="disp-input"
              type="digit"
              :value="dispValue(line, 'acceptInboundQty')"
              @input="onDispInput($event, line, 'accept')"
            />
          </view>
          <view class="disp-row">
            <text class="disp-label">{{ dispositionLabels.concession }}</text>
            <input
              class="disp-input"
              type="digit"
              :value="dispValue(line, 'concessionQty')"
              @input="onDispInput($event, line, 'concession')"
            />
          </view>
          <view v-if="dispositionLabels.mergeRejectBuckets" class="disp-row">
            <text class="disp-label">{{ dispositionLabels.columnReturnExchange }}</text>
            <input
              class="disp-input"
              type="digit"
              :value="rejectQty(line)"
              @input="onDispInput($event, line, 'return')"
            />
          </view>
          <template v-else>
            <view class="disp-row">
              <text class="disp-label">{{ dispositionLabels.secondary }}</text>
              <input
                class="disp-input"
                type="digit"
                :value="dispValue(line, 'returnQty')"
                @input="onDispInput($event, line, 'return')"
              />
            </view>
            <view class="disp-row">
              <text class="disp-label">{{ dispositionLabels.tertiary }}</text>
              <input
                class="disp-input"
                type="digit"
                :value="dispValue(line, 'exchangeQty')"
                @input="onDispInput($event, line, 'exchange')"
              />
            </view>
          </template>
          <text class="hint">{{ capHint(line) }}</text>
        </view>
      </view>
    </view>

    <view class="card">
      <text class="field-label">整单备注</text>
      <textarea v-model="remark" class="textarea" placeholder="请输入备注" />
    </view>

    <view class="submit-bar">
      <view v-if="showAutoInbound" class="inbound-check" @tap="autoCreateInbound = !autoCreateInbound">
        <view class="check" :class="{ on: autoCreateInbound }">
          <text v-if="autoCreateInbound">✓</text>
        </view>
        <view class="inbound-copy">
          <text class="inbound-title">完成后生成入库单</text>
          <text class="hint">按{{ dispositionLabels.accept }} + {{ dispositionLabels.concession }}生成待入库单</text>
        </view>
      </view>
      <button class="btn-primary" :loading="submitting" @tap="handleSubmit">提交化验</button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import {
  getQcById,
  startQcInspection,
  submitQcInspection,
  getTreatmentPlanOptions,
  mapConclusionToResult,
  needTreatment,
} from '@/mock/qcTask'
import { getUser } from '@/utils/auth'
import QcFieldInput from '@/components/QcFieldInput.vue'
import {
  clampDisposition,
  dispositionCap,
  getDispositionFieldLabels,
  isMultiBucketDisposition,
  showsQcQtyDisposition,
  suggestDispositionQty,
} from '@/utils/qcDisposition'
import { createInboundFromQcTask } from '@/utils/inboundBridge'
import { syncOutputAssayToBatch, syncProcessAssayToBatch } from '@/store/batchOrderStore'

const record = ref(null)
const formLines = ref([])
const remark = ref('')
const submitting = ref(false)
const fromBatch = ref(false)
const listBizScope = ref('')

const planOpts = computed(() => getTreatmentPlanOptions(record.value?.bizScope))
const showDisposition = computed(() => showsQcQtyDisposition(record.value?.bizScope))
const showAutoInbound = computed(() => isMultiBucketDisposition(record.value?.bizScope))
const dispositionLabels = computed(() => getDispositionFieldLabels(record.value?.bizScope))
const autoCreateInbound = ref(true)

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
    { label: '客户', value: r.customerName || '—' },
    { label: '销售单号', value: r.salesOrderNo || '—' },
    { label: '出库仓库', value: r.outboundWarehouse || '—' },
  ]
})

function formatItemMeta(line) {
  const parts = [line.itemCode, line.specModel].map((v) => String(v || '').trim())
  const text = parts.filter(Boolean).join(' / ')
  return text || '—'
}

function isEnabledField(f) {
  return f && f.enabled !== false
}

function isHeaderField(f) {
  if (!isEnabledField(f)) return false
  if (f.isPresetInspectMethod || f.code === 'QC_INSPECT_METHOD' || f.name === '质检方式') {
    return true
  }
  if (f.isPresetInspectQty || f.code === 'QC_INSPECT_QTY' || f.name === '质检数量') return true
  if (f.isPresetInspectRemark || f.code === 'QC_INSPECT_REMARK' || f.name === '检验备注') {
    return true
  }
  return false
}

function isConclusionField(f) {
  if (!isEnabledField(f)) return false
  return Boolean(f.isConclusion || f.code === 'QC_CONCLUSION' || f.name === '质检结果')
}

function isCompositeField(f) {
  return f?.type === 'composite' || (Array.isArray(f?.children) && f.children.length > 0)
}

function headerFields(line) {
  return (line.templateFields || []).filter(isHeaderField)
}

function conclusionFields(line) {
  return (line.templateFields || []).filter(isConclusionField)
}

function isTreatmentPlanField(f) {
  const code = String(f?.code || '')
    .trim()
    .toUpperCase()
  if (code === 'QC_TREATMENT_PLAN' || code === 'TREATMENT_PLAN') return true
  return String(f?.name || '').trim() === '处理方案'
}

function inspectBlocks(line) {
  const blocks = []
  for (const f of line.templateFields || []) {
    if (!isEnabledField(f)) continue
    if (f.type === 'matrix' || f.type === 'group') continue
    if (isHeaderField(f) || isConclusionField(f) || isTreatmentPlanField(f)) continue
    if (isCompositeField(f)) {
      blocks.push({
        type: 'composite',
        key: f.code,
        field: f,
        children: (f.children || []).map((child) => ({
          ...child,
          required: f.required !== false ? child.required !== false : false,
        })),
      })
      continue
    }
    blocks.push({ type: 'simple', key: f.code, field: f })
  }
  return blocks
}

function sheetRuleTip(line) {
  const rule = String(line.sheetPassRule || '').trim()
  if (rule === 'allPass') {
    return '整单规则「全部达标才通过」：请完整填写检验项后再选结论'
  }
  if (rule === 'keyFields') {
    return '整单规则「关键项达标」：标记为关键的检验项须达标'
  }
  if (rule === 'manual') {
    return '整单规则「人工判定」：可按实际情况选择结论（含特采等）'
  }
  return ''
}

function getFieldValue(line, code) {
  const hit = (line.fieldValues || []).find((v) => v.fieldCode === code)
  return hit?.value ?? ''
}

function ensureFieldValues(line) {
  if (!Array.isArray(line.fieldValues)) line.fieldValues = []
}

function setFieldValue(line, field, value) {
  ensureFieldValues(line)
  const next = [...line.fieldValues]
  const idx = next.findIndex((v) => v.fieldCode === field.code)
  const row = { fieldCode: field.code, fieldName: field.name, value }
  if (idx >= 0) next[idx] = row
  else next.push(row)
  line.fieldValues = next

  if (field.code === 'QC_INSPECT_QTY') {
    line.inspectQty = Number(value) || 0
  }
  if (field.code === 'QC_INSPECT_METHOD') {
    line.inspectMethod = value
  }
  if (field.isConclusion || field.code === 'QC_CONCLUSION') {
    onConclusionChange(line, value)
  }
}

function conclusionField(line) {
  return (line.templateFields || []).find(
    (f) => f.isConclusion || f.code === 'QC_CONCLUSION' || f.name === '质检结果',
  )
}

function getConclusionLabel(line) {
  const f = conclusionField(line)
  return f ? String(getFieldValue(line, f.code) || '').trim() : ''
}

function mappedConclusion(line) {
  const f = conclusionField(line)
  return mapConclusionToResult(getConclusionLabel(line), f)
}

function needTreatmentForLine(line) {
  return needTreatment(getConclusionLabel(line), mappedConclusion(line))
}

function showPlanPicker(line) {
  return record.value?.bizScope === '出厂质检' && needTreatmentForLine(line)
}

function capHint(line) {
  const labels = dispositionLabels.value
  const unit = line.unit ? ` ${line.unit}` : ''
  return `${labels.tip}（${labels.qtyCapLabel} ${dispositionCap(line, record.value)}${unit}）`
}

function dispValue(line, key) {
  const value = line[key]
  return value == null || value === '' ? '' : String(value)
}

function rejectQty(line) {
  const sum = (Number(line.returnQty) || 0) + (Number(line.exchangeQty) || 0)
  return sum ? String(sum) : line.returnQty == null && line.exchangeQty == null ? '' : '0'
}

function onConclusionChange(line, raw) {
  const mapped = mapConclusionToResult(raw, conclusionField(line))
  if (showDisposition.value) {
    suggestDispositionQty(line, record.value, { mapped, raw })
    return
  }
  if (!needTreatment(raw, mapped)) {
    line.treatmentPlan = ''
    return
  }
  if (!line.treatmentPlan) {
    line.treatmentPlan = raw.includes('让步') ? '让步接收' : planOpts.value[0] || '返工'
  }
}

function planPickerIndex(line) {
  const i = planOpts.value.indexOf(line.treatmentPlan)
  return i >= 0 ? i : 0
}

function onTreatmentPlanChange(e, line) {
  line.treatmentPlan = planOpts.value[Number(e.detail.value)]
}

function onDispInput(e, line, which) {
  const raw = e.detail.value
  const n = raw === '' ? undefined : Number(raw)
  const value = Number.isFinite(n) ? n : undefined
  if (which === 'accept') line.acceptInboundQty = value
  else if (which === 'concession') line.concessionQty = value
  else if (which === 'return') {
    line.returnQty = value
    if (dispositionLabels.value.mergeRejectBuckets) line.exchangeQty = 0
  } else line.exchangeQty = value
  clampDisposition(line, record.value, which)
}

function pushInitValue(fieldValues, existing, field, fallback) {
  let value = existing.find((v) => v.fieldCode === field.code)?.value
  if (value == null || value === '') {
    if (fallback != null && fallback !== '') value = fallback
    else if (field.defaultValue != null) value = field.defaultValue
    else value = ''
  }
  if (value !== '' && value != null) {
    fieldValues.push({ fieldCode: field.code, fieldName: field.name, value })
  }
}

function initLineForm(line) {
  const existing = line.fieldValues || []
  const fieldValues = []
  for (const field of line.templateFields || []) {
    if (isCompositeField(field)) {
      for (const child of field.children || []) {
        pushInitValue(fieldValues, existing, child)
      }
      continue
    }
    let fallback
    if (field.code === 'QC_INSPECT_QTY') fallback = line.inspectQty
    else if (field.code === 'QC_INSPECT_METHOD') {
      fallback = line.inspectMethod || field.defaultValue || '抽检'
    }
    pushInitValue(fieldValues, existing, field, fallback)
  }
  return {
    ...line,
    fieldValues,
    treatmentPlan: line.treatmentPlan || '',
    acceptInboundQty: line.acceptInboundQty,
    concessionQty: line.concessionQty,
    returnQty: line.returnQty,
    exchangeQty: line.exchangeQty,
  }
}

function backToQcTaskList() {
  const pages = getCurrentPages()
  if (fromBatch.value || record.value?.sourceType === 'batch_instruction') {
    for (let i = pages.length - 2; i >= 0; i--) {
      if (pages[i].route?.includes('batch-order/')) {
        uni.navigateBack({ delta: pages.length - 1 - i })
        return
      }
    }
    uni.navigateBack({ fail: () => uni.redirectTo({ url: '/pages/batch-order/index' }) })
    return
  }
  const scope = listBizScope.value || record.value?.bizScope || ''
  const listUrl = scope
    ? `/pages/qc-task/list?bizScope=${encodeURIComponent(scope)}`
    : '/pages/qc-task/list'
  for (let i = pages.length - 2; i >= 0; i--) {
    if (pages[i].route?.includes('qc-task/list')) {
      uni.navigateBack({ delta: pages.length - 1 - i })
      return
    }
  }
  uni.redirectTo({ url: listUrl })
}

onLoad((query) => {
  listBizScope.value = decodeURIComponent(query.bizScope || '')
  fromBatch.value = query.from === 'batch'
  const started = startQcInspection(query.id, { entryChannel: 'miniprogram' })
  const r = started.ok ? started.task : getQcById(query.id)
  if (!r || r.qcStatus !== '待质检') {
    uni.showToast({ title: started.message || '任务不可化验', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 1500)
    return
  }
  record.value = r
  remark.value = r.remark || ''
  autoCreateInbound.value = r.bizScope !== '生产过程检'
  formLines.value = (r.lineItems || []).map(initLineForm)
})

function handleSubmit() {
  if (submitting.value) return
  submitting.value = true
  const user = getUser()
  const result = submitQcInspection(record.value.id, {
    lineItems: formLines.value,
    remark: remark.value,
    inspector: user?.displayName || user?.username || '当前用户',
    entryChannel: 'miniprogram',
  })
  submitting.value = false
  if (!result.ok) {
    uni.showToast({ title: result.message, icon: 'none', duration: 2500 })
    return
  }
  if (result.task?.sourceType === 'batch_output') {
    syncOutputAssayToBatch(result.task)
  }
  if (result.task?.sourceType === 'batch_instruction') {
    syncProcessAssayToBatch(result.task)
  }
  if (showAutoInbound.value && autoCreateInbound.value) {
    const inbound = createInboundFromQcTask(result.task)
    if (inbound.ok) {
      uni.showToast({ title: `${result.message}，${inbound.message}`, icon: 'none', duration: 2500 })
    } else if (!inbound.skipped) {
      uni.showToast({
        title: `${result.message}，未生成入库单：${inbound.message}`,
        icon: 'none',
        duration: 2800,
      })
    } else {
      uni.showToast({ title: result.message, icon: 'success' })
    }
  } else {
    uni.showToast({ title: result.message, icon: 'success' })
  }
  setTimeout(backToQcTaskList, 1200)
}
</script>

<style lang="scss" scoped>
.inspect-page {
  padding: 24rpx;
  padding-bottom: 280rpx;
}

.card,
.line-card {
  background: $bg-card;
  border-radius: $radius;
  padding: 28rpx;
  margin-bottom: 20rpx;
}

.qc-no {
  flex: 1;
  min-width: 0;
  font-size: 32rpx;
  font-weight: 600;
  color: $primary;
  margin-right: 16rpx;
}

.header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.header-tags {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8rpx;
  flex-shrink: 0;
}

.biz-tag {
  flex-shrink: 0;
  max-width: 220rpx;
  padding: 6rpx 14rpx;
  font-size: 22rpx;
  line-height: 1.3;
  color: $primary;
  background: $primary-light;
  border-radius: 8rpx;
  text-align: center;
}

.gate-tag {
  padding: 6rpx 14rpx;
  font-size: 22rpx;
  line-height: 1.3;
  border-radius: 8rpx;
  border: 1rpx solid;
}

.gate-tag.hard {
  color: #cf1322;
  background: rgba(207, 19, 34, 0.1);
  border-color: rgba(207, 19, 34, 0.35);
}

.gate-tag.soft {
  color: #307068;
  background: rgba(48, 112, 104, 0.1);
  border-color: rgba(48, 112, 104, 0.35);
}

.item-meta {
  margin-top: 8rpx;
  margin-bottom: 4rpx;
  font-size: 24rpx;
  line-height: 1.45;
  color: $text-secondary;
  word-break: break-all;
}

.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid $border;
}

.header-label {
  font-size: 26rpx;
  color: $text-secondary;
  flex-shrink: 0;
  margin-right: 16rpx;
}

.header-val {
  flex: 1;
  text-align: right;
  font-size: 28rpx;
  color: $text-primary;
}

.line-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 12rpx;
  color: $primary;
}

.info-row {
  display: flex;
  margin-top: 8rpx;
  font-size: 26rpx;
}

.info-label {
  width: 160rpx;
  color: $text-secondary;
  flex-shrink: 0;
}

.info-val {
  flex: 1;
  color: $text-primary;
}

.sheet-section {
  margin-top: 24rpx;
  padding: 20rpx 20rpx 8rpx;
  background: #fafbfc;
  border: 1rpx solid #e8e8e8;
  border-radius: 12rpx;
}

.sheet-title {
  margin-bottom: 8rpx;
  padding-left: 12rpx;
  border-left: 6rpx solid $primary;
  font-size: 28rpx;
  font-weight: 600;
  color: $text-primary;
  line-height: 1.3;
}

.sheet-conclusion {
  background: #fff;
  border-color: #d6e4ff;
}

.section-empty {
  padding: 12rpx 0 20rpx;
  font-size: 24rpx;
  color: $text-secondary;
}

.field-block {
  margin-top: 16rpx;
  margin-bottom: 12rpx;
}

.inspect-item-card {
  margin-top: 16rpx;
  margin-bottom: 12rpx;
  padding: 20rpx;
  background: #fff;
  border: 1rpx solid #f0f0f0;
  border-radius: 10rpx;
}

.composite-card {
  margin-top: 16rpx;
  margin-bottom: 12rpx;
  padding: 0;
  background: #f0f7ff;
  border: 1rpx solid #91caff;
  border-left: 8rpx solid #307068;
  border-radius: 12rpx;
  overflow: hidden;
}

.composite-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 16rpx 20rpx;
  background: #e6f4ff;
  border-bottom: 1rpx solid #bae0ff;
}

.composite-card-title-wrap {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.composite-card-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #307068;
}

.composite-badge {
  flex-shrink: 0;
  padding: 2rpx 12rpx;
  font-size: 20rpx;
  color: #307068;
  background: #fff;
  border: 1rpx solid #91caff;
  border-radius: 6rpx;
}

.composite-req {
  flex-shrink: 0;
  font-size: 22rpx;
  color: #ff4d4f;
}

.composite-child {
  margin: 0;
  padding: 20rpx;
  background: #fff;
  border-top: 1rpx solid #eef2f7;
}

.composite-card-head + .composite-child {
  border-top: none;
}

.rule-tip {
  margin-top: 14rpx;
  padding: 12rpx 16rpx;
  font-size: 22rpx;
  line-height: 1.45;
  color: #307068;
  background: #e6f4ff;
  border-radius: 8rpx;
}

.field-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.field-label {
  display: block;
  font-size: 26rpx;
  color: $text-secondary;
  margin-bottom: 8rpx;
}

.unit-tag {
  margin-left: 8rpx;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.35);
}

.standard-hint {
  display: block;
  margin: -2rpx 0 10rpx;
  font-size: 22rpx;
  color: #d48806;
}

.req {
  color: #ff4d4f;
  margin-right: 4rpx;
}

.hint {
  display: block;
  font-size: 22rpx;
  color: $text-secondary;
  margin: -4rpx 0 10rpx;
}

.num-wrap {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.num-input,
.picker-field {
  flex: 1;
  height: 72rpx;
  padding: 0 20rpx;
  background: #f5f5f5;
  border-radius: 8rpx;
  font-size: 28rpx;
}

.num-unit {
  flex-shrink: 0;
  font-size: 24rpx;
  color: $text-secondary;
}

.picker-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.picker-field .placeholder {
  color: #999;
}

.picker-arrow {
  font-size: 22rpx;
  color: $text-secondary;
}

.textarea {
  width: 100%;
  min-height: 120rpx;
  padding: 16rpx;
  background: #f5f5f5;
  border-radius: 8rpx;
  font-size: 28rpx;
  box-sizing: border-box;
}

.result-btns {
  display: flex;
  gap: 12rpx;
}

.result-btns.wrap {
  flex-wrap: wrap;
}

.opt {
  min-width: 140rpx;
  text-align: center;
  padding: 14rpx 20rpx;
  font-size: 26rpx;
  background: #f5f5f5;
  border-radius: 8rpx;
  border: 2rpx solid transparent;
}

.opt.active {
  color: $primary;
  background: $primary-light;
  border-color: $primary;
}

.disp-card {
  margin-top: 20rpx;
  padding: 20rpx;
  background: #fafafa;
  border-radius: 8rpx;
  border: 1rpx solid $border;
}

.disp-title {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  margin-bottom: 12rpx;
}

.disp-row {
  display: flex;
  align-items: center;
  margin-bottom: 12rpx;
}

.disp-label {
  width: 168rpx;
  font-size: 26rpx;
  color: $text-secondary;
}

.disp-input {
  flex: 1;
  height: 64rpx;
  padding: 0 16rpx;
  background: #fff;
  border-radius: 8rpx;
  border: 1rpx solid $border;
  font-size: 28rpx;
}

.submit-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #fff;
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.04);
}

.inbound-check {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  margin-bottom: 16rpx;
}

.check {
  width: 36rpx;
  height: 36rpx;
  margin-top: 4rpx;
  border: 2rpx solid #d9d9d9;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 22rpx;
  flex-shrink: 0;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.inbound-copy {
  flex: 1;
  min-width: 0;
}

.inbound-title {
  display: block;
  font-size: 28rpx;
  color: $text-primary;
}

.btn-primary {
  height: 88rpx;
  line-height: 88rpx;
  background: $primary;
  color: #fff;
  border-radius: 12rpx;
  border: none;
}
</style>
