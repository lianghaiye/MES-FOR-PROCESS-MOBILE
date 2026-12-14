<template>
  <view class="place-fields">
    <view class="field-row">
      <text class="field-label">领入类型</text>
      <view class="kind-chips">
        <view
          class="kind-chip"
          :class="{ active: kind === 'warehouse' }"
          @tap="changeKind('warehouse')"
        >
          仓库
        </view>
        <view
          class="kind-chip"
          :class="{ active: kind === 'tank' }"
          @tap="changeKind('tank')"
        >
          储罐
        </view>
      </view>
    </view>
    <view class="field-row">
      <text class="field-label">领入位置</text>
      <WarehouseSelectField
        :model-value="locationId"
        :options="locationOptions"
        :title="kind === 'tank' ? '选择储罐' : '选择仓库'"
        :placeholder="kind === 'tank' ? '请选择储罐' : '请选择仓库'"
        @update:model-value="changeLocation"
      />
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import WarehouseSelectField from '@/components/common/WarehouseSelectField.vue'
import { shipPlaces } from '@/utils/shipPlace'

const props = defineProps({
  kind: { type: String, default: 'tank' },
  locationId: { type: String, default: '' },
})

const emit = defineEmits(['change'])

const locationOptions = computed(() =>
  shipPlaces(props.kind).map((place) => ({ label: place.name, value: place.id })),
)

function changeKind(kind) {
  if (kind === props.kind) return
  emit('change', { placeKind: kind, locationId: '', name: '' })
}

function changeLocation(locationId) {
  const place = shipPlaces(props.kind).find((row) => row.id === locationId)
  if (!place) return
  emit('change', { placeKind: place.kind, locationId: place.id, name: place.name })
}
</script>

<style lang="scss" scoped>
.field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 24rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.field-label {
  flex-shrink: 0;
  font-size: 28rpx;
  color: #1f2329;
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
</style>
