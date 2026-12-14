<template>
  <view class="create-page">
    <view class="card">
      <view class="field-row">
        <text class="field-label">领用车间</text>
        <input
          v-model="form.workshop"
          class="field-input"
          placeholder="请输入领用部门/车间"
        />
      </view>
      <view class="field-row">
        <text class="field-label">位置类型</text>
        <view class="kind-chips">
          <view
            class="kind-chip"
            :class="{ active: form.receivePlaceKind === 'warehouse' }"
            @tap="setReceiveKind('warehouse')"
          >
            仓库
          </view>
          <view
            class="kind-chip"
            :class="{ active: form.receivePlaceKind === 'tank' }"
            @tap="setReceiveKind('tank')"
          >
            储罐
          </view>
        </view>
      </view>
      <view class="field-row">
        <text class="field-label">领入位置</text>
        <WarehouseSelectField
          :model-value="form.receiveLocationId"
          :options="receiveLocationOptions"
          :title="form.receivePlaceKind === 'tank' ? '选择储罐' : '选择仓库'"
          :placeholder="form.receivePlaceKind === 'tank' ? '请选择储罐' : '请选择仓库'"
          @update:model-value="setReceiveLocation"
        />
      </view>
      <text class="field-hint">先选位置类型，再选领入的仓库或储罐。不指定原料批次，出库时再确定。</text>
      <view class="field-row">
        <text class="field-label">备注</text>
        <input v-model="form.remark" class="field-input" placeholder="选填" />
      </view>
    </view>

    <view class="section-head">
      <text class="section-title">领料明细</text>
      <text class="add-btn" @tap="pickerOpen = true">+ 添加物料</text>
    </view>

    <MaterialLineEditor
      v-for="(line, index) in lines"
      :key="line.id"
      :line="line"
      :show-warehouse="true"
      @update:line="updateLine(index, $event)"
      @remove="removeLine(index)"
    />
    <view v-if="!lines.length" class="empty">请添加要领用的物料</view>

    <view class="footer-bar">
      <view class="summary">
        <text>共 {{ lines.length }} 项</text>
        <text>合计 {{ totalQty }}</text>
      </view>
      <button class="submit-btn" :loading="submitting" @tap="onSubmit">提交领料申请</button>
    </view>

    <MaterialPicker v-if="pickerOpen" @select="onPickMaterial" @close="pickerOpen = false" />
  </view>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import MaterialLineEditor from '@/components/material-req/MaterialLineEditor.vue'
import MaterialPicker from '@/components/material-req/MaterialPicker.vue'
import WarehouseSelectField from '@/components/common/WarehouseSelectField.vue'
import { createManualMaterialLine } from '@/utils/workOrderEbomMaterials'
import { submitMaterialRequisition } from '@/store/materialRequisitionStore'
import { getUser } from '@/utils/auth'
import { applyShipPlace, defaultShipPlace, shipPlaces } from '@/utils/shipPlace'

const receiveDefault = defaultShipPlace('tank')

const form = reactive({
  workshop: getUser()?.factory || '反应车间',
  receivePlaceKind: receiveDefault?.kind || 'tank',
  receiveLocationId: receiveDefault?.id || '',
  receiveWarehouse: receiveDefault?.name || '',
  remark: '',
})

const lines = ref([])
const pickerOpen = ref(false)
const submitting = ref(false)

const receiveLocationOptions = computed(() =>
  shipPlaces(form.receivePlaceKind).map((place) => ({ label: place.name, value: place.id })),
)

function setReceiveKind(kind) {
  if (kind === form.receivePlaceKind) return
  const place = defaultShipPlace(kind)
  form.receivePlaceKind = kind
  form.receiveLocationId = place?.id || ''
  form.receiveWarehouse = place?.name || ''
}

function setReceiveLocation(locationId) {
  const place = shipPlaces(form.receivePlaceKind).find((row) => row.id === locationId)
  form.receiveLocationId = place?.id || ''
  form.receiveWarehouse = place?.name || ''
}

const totalQty = computed(() =>
  lines.value.reduce((sum, line) => sum + (Number(line.shipQty) || 0), 0),
)

function updateLine(index, next) {
  lines.value[index] = next
}

function removeLine(index) {
  lines.value.splice(index, 1)
}

function onPickMaterial(items) {
  const list = Array.isArray(items) ? items : [items]
  let added = 0
  list.forEach((item) => {
    const code = item.code || item.itemCode
    if (lines.value.some((line) => line.itemCode === code)) return
    lines.value.push(applyShipPlace(createManualMaterialLine(item, 1), defaultShipPlace('warehouse')))
    added += 1
  })
  pickerOpen.value = false
  if (!added) {
    uni.showToast({ title: '所选物料已在明细中', icon: 'none' })
  }
}

function onSubmit() {
  if (submitting.value) return
  if (!form.receiveWarehouse) {
    uni.showToast({ title: '请选择领入位置', icon: 'none' })
    return
  }
  submitting.value = true
  const result = submitMaterialRequisition({
    mode: 'quick',
    workshop: form.workshop,
    receivePlaceKind: form.receivePlaceKind,
    receiveLocationId: form.receiveLocationId,
    receiveWarehouse: form.receiveWarehouse,
    remark: form.remark,
    lines: lines.value,
  })
  submitting.value = false
  if (!result.ok) {
    uni.showToast({ title: result.message || '提交失败', icon: 'none' })
    return
  }
  uni.showToast({ title: '提交成功', icon: 'success' })
  setTimeout(() => {
    uni.redirectTo({ url: '/pages/material-req/index' })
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

.card {
  background: #fff;
  border-radius: 16rpx;
  padding: 8rpx 24rpx;
  margin-bottom: 20rpx;
}

.field-row {
  display: flex;
  align-items: center;
  padding: 24rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.field-block {
  padding: 24rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.field-block .field-row {
  padding: 0;
  border-bottom: none;
}

.field-hint {
  display: block;
  margin-top: 12rpx;
  font-size: 22rpx;
  color: #8c8c8c;
  line-height: 1.5;
}

.field-warning {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #fa8c16;
  line-height: 1.5;
}

.field-row:last-child {
  border-bottom: none;
}

.field-label {
  width: 160rpx;
  font-size: 28rpx;
  color: #595959;
}

.kind-chips {
  display: flex;
  gap: 12rpx;
  margin-left: auto;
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
  background: $primary;
  color: #fff;
}

.field-input {
  flex: 1;
  font-size: 28rpx;
}

.field-row.wh-row {
  align-items: flex-start;
}

.field-row.wh-row .field-label {
  padding-top: 4rpx;
}

.field-empty {
  flex: 1;
  font-size: 28rpx;
  color: #fa8c16;
}

.field-row.wh-row :deep(.wh-field) {
  flex: 1;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 8rpx 0 16rpx;
}

.section-title {
  font-size: 30rpx;
  font-weight: 600;
}

.add-btn {
  color: $primary;
  font-size: 28rpx;
}

.empty {
  text-align: center;
  color: #8c8c8c;
  padding: 60rpx 0;
  font-size: 26rpx;
}

.footer-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  background: #fff;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  box-shadow: 0 -4rpx 20rpx rgba(0, 0, 0, 0.06);
}

.summary {
  display: flex;
  justify-content: space-between;
  font-size: 24rpx;
  color: #8c8c8c;
  margin-bottom: 16rpx;
}

.submit-btn {
  background: $primary;
  color: #fff;
  border-radius: 12rpx;
  font-size: 30rpx;
}
</style>
