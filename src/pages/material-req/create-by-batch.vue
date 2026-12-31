<template>
  <view class="create-page">
    <view class="card">
      <text class="hint">已从列表选入批次指令；按计划投料带出物料，数量可改。不指定原料批次，仓库出库时确定实际批次。</text>
      <view class="batch-head">
        <text class="field-label">批次指令（{{ selected.length }}）</text>
        <text class="add-btn" @tap="goReselect">重选</text>
      </view>
      <view v-if="!selected.length" class="empty-inline">请返回选择批次指令</view>
      <view v-for="order in selected" :key="order.id" class="batch-row">
        <view class="batch-main">
          <view class="batch-no-row">
            <text class="batch-no">{{ order.batchNo }}</text>
            <text v-if="appliedBatchNos.has(order.batchNo)" class="applied-tag">已申请领料</text>
          </view>
          <text class="batch-sub">{{ order.productName }} · {{ order.formulaName || '—' }}</text>
          <text class="batch-sub">开工时间 {{ startText(order) }}</text>
        </view>
        <text class="batch-del" @tap="removeBatch(order.id)">移除</text>
      </view>
    </view>

    <view class="card">
      <view class="field-row">
        <text class="field-label">领用车间</text>
        <input v-model="form.workshop" class="field-input" placeholder="请输入车间" />
      </view>
      <ReceivePlaceField
        :kind="form.receivePlaceKind"
        :location-id="form.receiveLocationId"
        @change="onReceivePlace"
      />
      <view class="field-row">
        <text class="field-label">备注</text>
        <input v-model="form.remark" class="field-input" placeholder="选填" />
      </view>
    </view>

    <view class="section-head">
      <text class="section-title">领料明细</text>
      <text class="add-btn" @tap="materialOpen = true">+ 添加物料</text>
    </view>
    <MaterialLineEditor
      v-for="(line, index) in lines"
      :key="line.id"
      :line="line"
      @update:line="updateLine(index, $event)"
      @remove="removeLine(index)"
    />
    <view v-if="!lines.length" class="empty">请选择批次指令，或添加物料</view>

    <view class="footer-bar">
      <view class="summary">
        <text>共 {{ lines.length }} 项</text>
        <text>合计 {{ totalQty }}</text>
      </view>
      <button class="submit-btn" :loading="submitting" @tap="onSubmit">提交领料申请</button>
    </view>

    <MaterialPicker v-if="materialOpen" @select="onPickMaterial" @close="materialOpen = false" />
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import MaterialLineEditor from '@/components/material-req/MaterialLineEditor.vue'
import MaterialPicker from '@/components/material-req/MaterialPicker.vue'
import ReceivePlaceField from '@/components/material-req/ReceivePlaceField.vue'
import { listAllOrders } from '@/store/batchOrderStore'
import { referenceQty } from '@/utils/batchExecution'
import { createManualMaterialLine } from '@/utils/workOrderEbomMaterials'
import { defaultPickWarehouse, enrichLineWithStock } from '@/utils/inventoryStockBridge'
import { applyShipPlace, defaultShipPlace } from '@/utils/shipPlace'
import { listAppliedBatchNos, submitMaterialRequisition } from '@/store/materialRequisitionStore'
import { getUser } from '@/utils/auth'
import { resolveLiveSpec } from '@/mock/productMaterialInfo'

const receiveDefault = defaultShipPlace('tank')

const form = reactive({
  workshop: getUser()?.workCenter || '反应车间',
  receivePlaceKind: receiveDefault?.kind || 'tank',
  receiveLocationId: receiveDefault?.id || '',
  receiveWarehouse: receiveDefault?.name || '',
  remark: '',
})
const selectedIds = ref(new Set())
const manualLines = ref([])
const qtyOverride = ref({})
const removedPlanKeys = ref(new Set())
const materialOpen = ref(false)
const submitting = ref(false)

const openOrders = computed(() =>
  listAllOrders().filter((row) => row.status === 'pending_release' || row.status === 'running'),
)

const selected = computed(() => openOrders.value.filter((row) => selectedIds.value.has(row.id)))

const appliedBatchNos = computed(() => listAppliedBatchNos())

function startText(order) {
  if (order.status === 'pending_release') return '未开工'
  return String(order.createdAt || '').slice(0, 16) || '—'
}

const batchLines = computed(() => buildBatchLines(selected.value))

onLoad((query) => {
  const raw = String(query?.ids || query?.id || '').trim()
  const ids = raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
  if (ids.length) {
    selectedIds.value = new Set(ids)
    return
  }
  // 未带指令时回到选择页（对齐离散：先选再领）
  uni.redirectTo({ url: '/pages/material-req/batch-order-select' })
})

function goReselect() {
  uni.redirectTo({ url: '/pages/material-req/batch-order-select' })
}

const lines = computed(() => {
  const fromBatch = batchLines.value
  const used = new Set(fromBatch.map((line) => line.itemId || line.itemCode))
  const extra = manualLines.value.filter((line) => !used.has(line.itemId || line.itemCode))
  return [...fromBatch, ...extra]
})

const totalQty = computed(() =>
  lines.value.reduce((sum, line) => sum + (Number(line.shipQty) || 0), 0),
)

function onReceivePlace(place) {
  form.receivePlaceKind = place.placeKind
  form.receiveLocationId = place.locationId
  form.receiveWarehouse = place.name
}

function planQty(order, line) {
  const scaled = referenceQty(line, order)
  if (scaled != null) return scaled
  const base = Number(line.baseQty)
  return base > 0 ? base : 0
}

function buildBatchLines(orders) {
  const merged = new Map()
  orders.forEach((order) => {
    ;(order.feedLines || []).forEach((feed) => {
      if (!feed?.itemId && !feed?.itemName) return
      const key = feed.itemId || feed.itemName
      if (removedPlanKeys.value.has(key)) return
      const qty = planQty(order, feed)
      const patch = qtyOverride.value[key] || {}
      const prev = merged.get(key)
      if (prev) {
        const nextQty = Number((prev.suggestedQty + qty).toFixed(3))
        prev.suggestedQty = nextQty
        prev.shipQty = patch.shipQty != null ? patch.shipQty : nextQty
        if (patch.placeKind && !patch.shipLocationId) {
          prev.placeKind = patch.placeKind
          prev.shipLocationId = ''
          prev.shipWarehouse = ''
        } else {
          if (patch.shipWarehouse) prev.shipWarehouse = patch.shipWarehouse
          if (patch.placeKind) prev.placeKind = patch.placeKind
          if (patch.shipLocationId) prev.shipLocationId = patch.shipLocationId
        }
        if (order.batchNo && !prev.sourceBatchNos.includes(order.batchNo)) {
          prev.sourceBatchNos.push(order.batchNo)
        }
        return
      }
      const suggested = Number(qty.toFixed(3))
      const place = defaultShipPlace('warehouse')
      const picking = Boolean(patch.placeKind) && !patch.shipLocationId
      const draft = {
        id: `mr-line-${key}`,
        itemId: feed.itemId || '',
        itemCode: feed.itemCode || feed.itemId || '',
        itemName: feed.itemName || '',
        specModel: resolveLiveSpec(feed) || feed.specModel || '',
        unit: feed.unit || order.unit || 'kg',
        suggestedQty: suggested,
        shipQty: patch.shipQty != null ? patch.shipQty : suggested,
        lineSource: '批次指令',
        sourceBatchNos: order.batchNo ? [order.batchNo] : [],
        placeKind: patch.placeKind || place?.kind || 'warehouse',
        shipLocationId: picking ? '' : patch.shipLocationId || place?.id || '',
        shipWarehouse: picking ? '' : patch.shipWarehouse || place?.name || defaultPickWarehouse,
      }
      merged.set(
        key,
        draft.shipWarehouse ? enrichLineWithStock(draft, draft.shipWarehouse) : draft,
      )
    })
  })
  return [...merged.values()].filter((line) => Number(line.shipQty) > 0)
}

function removeBatch(id) {
  const next = new Set(selectedIds.value)
  next.delete(id)
  selectedIds.value = next
  if (!next.size) {
    uni.showToast({ title: '请重新选择批次指令', icon: 'none' })
    setTimeout(() => goReselect(), 300)
  }
}

function updateLine(index, next) {
  const current = lines.value[index]
  if (!current) return
  if (current.lineSource === '批次指令') {
    const key = current.itemId || current.itemName
    qtyOverride.value = {
      ...qtyOverride.value,
      [key]: {
        shipQty: Number(next.shipQty) || 0,
        shipWarehouse: next.shipWarehouse,
        placeKind: next.placeKind,
        shipLocationId: next.shipLocationId,
      },
    }
    return
  }
  const manualIndex = manualLines.value.findIndex((line) => line.id === current.id)
  if (manualIndex >= 0) manualLines.value[manualIndex] = next
}

function removeLine(index) {
  const current = lines.value[index]
  if (!current) return
  if (current.lineSource === '批次指令') {
    const key = current.itemId || current.itemName
    removedPlanKeys.value = new Set([...removedPlanKeys.value, key])
    return
  }
  manualLines.value = manualLines.value.filter((line) => line.id !== current.id)
}

function onPickMaterial(items) {
  const list = Array.isArray(items) ? items : [items]
  let added = 0
  list.forEach((item) => {
    const code = item.code || item.itemCode
    if (lines.value.some((line) => line.itemCode === code)) return
    manualLines.value.push(applyShipPlace(createManualMaterialLine(item, 1), defaultShipPlace('warehouse')))
    added += 1
  })
  materialOpen.value = false
  if (!added) {
    uni.showToast({ title: '所选物料已在明细中', icon: 'none' })
  }
}

function onSubmit() {
  if (submitting.value) return
  if (!selected.value.length) {
    uni.showToast({ title: '请选择批次指令', icon: 'none' })
    return
  }
  if (!lines.value.length) {
    uni.showToast({ title: '请至少添加一条物料', icon: 'none' })
    return
  }
  const first = selected.value[0]
  submitting.value = true
  const result = submitMaterialRequisition({
    mode: 'batch-order',
    workshop: form.workshop,
    receivePlaceKind: form.receivePlaceKind,
    receiveLocationId: form.receiveLocationId,
    receiveWarehouse: form.receiveWarehouse,
    remark: form.remark,
    lines: lines.value,
    workOrderId: first.id,
    workOrderCode: selected.value.map((row) => row.batchNo).join('、'),
    workOrderName: first.formulaName || '',
    productName: first.productName || '',
    productCode: first.productCode || '',
  })
  submitting.value = false
  if (!result.ok) {
    uni.showToast({ title: result.message || '提交失败', icon: 'none' })
    return
  }
  uni.showToast({ title: '提交成功', icon: 'success' })
  setTimeout(() => {
    uni.redirectTo({ url: `/pages/material-req/detail?id=${result.record.id}` })
  }, 500)
}
</script>

<style lang="scss" scoped>
$primary: #307068;

.create-page {
  min-height: 100vh;
  background: #f5f6f8;
  padding: 24rpx 24rpx 180rpx;
}

.card,
.sheet {
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.hint {
  display: block;
  margin-bottom: 16rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: #86909c;
}

.batch-head,
.section-head,
.field-row,
.batch-row,
.pick-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.field-row,
.batch-row,
.pick-row {
  padding: 16rpx 0;
  border-top: 1rpx solid #f2f3f5;
}

.field-label,
.section-title {
  font-size: 28rpx;
  font-weight: 600;
  color: #1f2329;
}

.add-btn,
.batch-del,
.pick-mark {
  color: $primary;
  font-size: 26rpx;
}

.batch-main {
  min-width: 0;
  flex: 1;
}

.batch-no-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
}

.batch-no {
  font-size: 28rpx;
  color: #1f2329;
}

.applied-tag {
  padding: 0 10rpx;
  border-radius: 6rpx;
  background: #fff7e8;
  color: #d46b08;
  font-size: 20rpx;
  line-height: 32rpx;
}

.batch-sub,
.field-empty,
.empty,
.empty-inline {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #86909c;
}

.field-input {
  flex: 1;
  text-align: right;
  font-size: 28rpx;
}

.section-head {
  margin: 8rpx 0 16rpx;
}

.footer-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #fff;
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.04);
}

.summary {
  display: flex;
  flex-direction: column;
  font-size: 24rpx;
  color: #4e5969;
}

.submit-btn {
  margin: 0;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: flex-end;
  z-index: 20;
}

.sheet {
  width: 100%;
  max-height: 70vh;
  overflow: auto;
  border-radius: 24rpx 24rpx 0 0;
  margin: 0;
}

.sheet-title {
  display: block;
  margin-bottom: 16rpx;
  font-size: 32rpx;
  font-weight: 600;
}

.search-input {
  background: #f5f6f8;
  border-radius: 12rpx;
  padding: 18rpx 24rpx;
  font-size: 28rpx;
  margin-bottom: 8rpx;
}

.sheet-btn {
  margin-top: 16rpx;
}
</style>
