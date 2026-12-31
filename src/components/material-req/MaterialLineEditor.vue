<template>
  <view class="line-card">
    <view class="line-head">
      <view class="line-info">
        <text class="line-name">{{ line.itemName }}</text>
        <text class="line-code">{{ line.itemCode }}</text>
      </view>
      <text v-if="removable" class="line-del" @tap="$emit('remove')">删除</text>
    </view>
    <view class="line-meta">
      <text>规格：{{ displaySpec }}</text>
    </view>

    <view v-if="showWarehouse" class="warehouse-row">
      <text class="warehouse-label">位置类型</text>
      <view class="kind-chips">
        <view
          class="kind-chip"
          :class="{ active: currentKind === 'warehouse' }"
          @tap="onKindChange('warehouse')"
        >
          仓库
        </view>
        <view
          class="kind-chip"
          :class="{ active: currentKind === 'tank' }"
          @tap="onKindChange('tank')"
        >
          储罐
        </view>
      </view>
    </view>

    <view v-if="showWarehouse" class="warehouse-row">
      <view class="warehouse-left">
        <text class="warehouse-label">出库位置</text>
        <text class="warehouse-hint">{{ currentKind === 'tank' ? '从储罐领出' : '从仓库领出' }}</text>
      </view>
      <WarehouseSelectField
        :model-value="line.shipLocationId"
        :options="locationOptions"
        :title="currentKind === 'tank' ? '选择储罐' : '选择仓库'"
        :placeholder="currentKind === 'tank' ? '请选择储罐' : '请选择仓库'"
        @update:model-value="onLocationChange"
      />
    </view>

    <view v-if="showWarehouse && line.shipWarehouse" class="stock-row">
      <text class="stock-label">当前库存</text>
      <text class="stock-val" :class="{ low: Number(line.warehouseStockQty) < Number(line.shipQty) }">
        {{ formatStock(line.warehouseStockQty) }} {{ line.unit || 'kg' }}
      </text>
    </view>

    <view class="line-qty-row">
      <view class="qty-left">
        <text class="qty-label">领料数量</text>
        <text v-if="line.suggestedQty > 0" class="qty-suggest">建议 {{ line.suggestedQty }}</text>
      </view>
      <view class="stepper">
        <view class="step-btn" @tap="changeQty(-1)">−</view>
        <input
          class="step-val"
          type="digit"
          :value="String(line.shipQty)"
          @input="onQtyInput"
          @blur="normalizeQty"
        />
        <view class="step-btn primary" @tap="changeQty(1)">+</view>
        <text class="unit">{{ line.unit || 'kg' }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import WarehouseSelectField from '@/components/common/WarehouseSelectField.vue'
import { enrichLineWithStock } from '@/utils/inventoryStockBridge'
import { shipPlaces } from '@/utils/shipPlace'
import { resolveLiveSpec } from '@/mock/productMaterialInfo'

const props = defineProps({
  line: { type: Object, required: true },
  removable: { type: Boolean, default: true },
  showWarehouse: { type: Boolean, default: true },
})

const emit = defineEmits(['update:line', 'remove'])

const displaySpec = computed(() => resolveLiveSpec(props.line) || props.line.specModel || '—')

const currentKind = computed(() => {
  if (props.line.placeKind === 'tank' || props.line.placeKind === 'warehouse') return props.line.placeKind
  const hit = shipPlaces().find(
    (place) => place.id === props.line.shipLocationId || place.name === props.line.shipWarehouse,
  )
  return hit?.kind || 'warehouse'
})

const locationOptions = computed(() =>
  shipPlaces(currentKind.value).map((place) => ({ label: place.name, value: place.id })),
)

function formatStock(val) {
  if (val == null || val === '') return '—'
  return Number(val).toLocaleString()
}

function patchLine(partial) {
  const next = { ...props.line, ...partial }
  if (props.showWarehouse && next.shipWarehouse) {
    return enrichLineWithStock(next, next.shipWarehouse)
  }
  return { ...next, warehouseStockQty: null }
}

function onKindChange(kind) {
  if (kind === currentKind.value) return
  emit(
    'update:line',
    patchLine({
      placeKind: kind,
      shipLocationId: '',
      shipWarehouse: '',
    }),
  )
}

function onLocationChange(locationId) {
  const place = shipPlaces(currentKind.value).find((row) => row.id === locationId)
  if (!place) return
  emit(
    'update:line',
    patchLine({
      placeKind: place.kind,
      shipLocationId: place.id,
      shipWarehouse: place.name,
    }),
  )
}

function changeQty(delta) {
  const next = Math.max(0, Number(props.line.shipQty || 0) + delta)
  emit('update:line', patchLine({ shipQty: next }))
}

function onQtyInput(e) {
  const val = Number(e.detail.value)
  emit('update:line', patchLine({ shipQty: Number.isFinite(val) ? val : 0 }))
}

function normalizeQty() {
  const qty = Math.max(0, Number(props.line.shipQty) || 0)
  emit('update:line', patchLine({ shipQty: qty }))
}
</script>

<style lang="scss" scoped>
$primary: #1677ff;

.line-card {
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.line-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.line-name {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #262626;
}

.line-code {
  display: block;
  font-size: 24rpx;
  color: #8c8c8c;
  margin-top: 4rpx;
}

.line-del {
  color: #ff4d4f;
  font-size: 26rpx;
}

.line-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx 24rpx;
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #595959;
}

.warehouse-row,
.stock-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 16rpx;
  font-size: 26rpx;
  gap: 16rpx;
}

.warehouse-label,
.stock-label {
  color: #595959;
}

.kind-chips {
  display: flex;
  gap: 12rpx;
}

.kind-chip {
  min-width: 96rpx;
  padding: 8rpx 20rpx;
  border-radius: 999rpx;
  background: #f2f3f5;
  color: #4e5969;
  font-size: 24rpx;
  text-align: center;
}

.kind-chip.active {
  background: #307068;
  color: #fff;
}

.warehouse-left {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  flex-shrink: 0;
}

.warehouse-hint {
  font-size: 22rpx;
  color: #bfbfbf;
}

.stock-val {
  color: #262626;
  font-weight: 600;
}

.stock-val.low {
  color: #fa8c16;
}

.line-qty-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 20rpx;
}

.qty-left {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.qty-label {
  font-size: 26rpx;
  color: #262626;
}

.qty-suggest {
  font-size: 22rpx;
  color: #8c8c8c;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.step-btn {
  width: 56rpx;
  height: 56rpx;
  border-radius: 8rpx;
  background: #f5f6f8;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32rpx;
  color: #595959;
}

.step-btn.primary {
  background: $primary;
  color: #fff;
}

.step-val {
  width: 88rpx;
  text-align: center;
  font-size: 30rpx;
  font-weight: 600;
}

.unit {
  font-size: 24rpx;
  color: #8c8c8c;
  margin-left: 4rpx;
}
</style>
