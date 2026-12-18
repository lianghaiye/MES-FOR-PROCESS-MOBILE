<template>
  <view v-if="open" class="mask" @tap="close">
    <view class="sheet" @tap.stop>
      <text class="title">{{ records.length > 1 ? '合并开下游指令' : '生成下游指令' }}</text>
      <text class="line">物料：{{ itemText }}</text>
      <text class="line">笔数：{{ records.length }} · 可开 {{ qtyText }}</text>
      <text class="line">每槽交接 {{ feedPerText }} · 本次 {{ slotsText }}</text>
      <text class="line">子令基准批量 {{ chargeText }} · 开完剩余 {{ remainderText }}</text>
      <text v-if="planMessage" class="hint">{{ planMessage }}</text>
      <text v-for="row in records" :key="row.batchId" class="line">
        {{ row.batchNo || '—' }} · {{ row.qty }} {{ row.unit || '' }}
      </text>

      <template v-if="needDecide">
        <text class="field">最终去向</text>
        <text class="line">下游待投（开下游固定此项；回用/入库/再提请走确认去向）</text>
        <text class="field">最终位置</text>
        <view class="chips">
          <view
            v-for="place in places"
            :key="place.id"
            class="chip"
            :class="{ active: locationId === place.id }"
            @tap="locationId = place.id"
          >
            {{ place.name }}
          </view>
        </view>
        <text class="hint">留位待判开下游时确认为下游待投并选位置；不进回流料池。</text>
      </template>

      <text class="field">下游配方</text>
      <view class="chips">
        <view
          v-for="choice in choices"
          :key="choice.id"
          class="chip"
          :class="{ active: formulaId === choice.id }"
          @tap="formulaId = choice.id"
        >
          {{ choice.label }}
        </view>
      </view>

      <view class="assay-row" @tap="releaseNow = !releaseNow">
        <view class="check" :class="{ on: releaseNow }">{{ releaseNow ? '✓' : '' }}</view>
        <text class="assay-title">生成后立即下发</text>
      </view>

      <view class="actions">
        <button class="btn ghost" @tap="close">取消</button>
        <button class="btn" :disabled="saving || !plan.ok" @tap="confirm">{{ confirmLabel }}</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { listOutputLocations, spawnBranchOrders } from '@/store/batchOrderStore'
import { needsDecideOnSpawn, outputDownstreamRemainQty, planDownstreamCharges } from '@/utils/downstreamSpawn'
import { getUser } from '@/utils/auth'

const props = defineProps({
  open: { type: Boolean, default: false },
  orderId: { type: String, default: '' },
  records: { type: Array, default: () => [] },
  choices: { type: Array, default: () => [] },
})
const emit = defineEmits(['close', 'done'])

const formulaId = ref('')
const releaseNow = ref(false)
const locationId = ref('')
const saving = ref(false)

const needDecide = computed(() => (props.records || []).some((row) => needsDecideOnSpawn(row)))
const places = computed(() => listOutputLocations('hold_feed'))
const itemText = computed(() => props.records[0]?.itemName || '—')
const qtyText = computed(() => {
  const rows = props.records || []
  const sum = rows.reduce((total, row) => total + outputDownstreamRemainQty(row), 0)
  const unit = rows[0]?.unit || ''
  const text = Math.round(sum * 1000) / 1000
  return `${text} ${unit}`.trim()
})
const selectedChoice = computed(() =>
  (props.choices || []).find((row) => row.id === formulaId.value) || props.choices?.[0] || null,
)
const plan = computed(() => {
  const rows = props.records || []
  const available = rows.reduce((total, row) => total + outputDownstreamRemainQty(row), 0)
  const handoffUnit = rows[0]?.unit || selectedChoice.value?.handoffUnit || ''
  if (!selectedChoice.value) {
    return {
      ok: false,
      message: '请选择下游配方',
      slots: 0,
      base: 0,
      remainder: available,
      unit: handoffUnit,
    }
  }
  const feedPer = Number(selectedChoice.value.feedPerCharge) || 0
  if (!(feedPer > 0)) {
    return {
      ok: false,
      message: '下游配方未配置该交接料的投料行',
      slots: 0,
      base: 0,
      remainder: available,
      unit: handoffUnit,
    }
  }
  return {
    ...planDownstreamCharges(available, feedPer, handoffUnit),
    unit: handoffUnit,
    chargeQty: Number(selectedChoice.value.baseBatchQty) || 0,
    mainUnit: selectedChoice.value.mainUnit || selectedChoice.value.unit || '',
  }
})
const feedPerText = computed(() =>
  plan.value.base > 0 ? `${plan.value.base} ${plan.value.unit || ''}`.trim() : '—',
)
const chargeText = computed(() => {
  const qty = Number(plan.value.chargeQty) || 0
  if (!(qty > 0)) return '—'
  return `${qty} ${plan.value.mainUnit || ''}`.trim()
})
const slotsText = computed(() =>
  plan.value.slots > 0
    ? `${plan.value.slots} 张（每张交接 ${plan.value.base} ${plan.value.unit || ''}）`.trim()
    : '不开',
)
const remainderText = computed(() => `${plan.value.remainder ?? '—'} ${plan.value.unit || ''}`.trim())
const planMessage = computed(() => (plan.value.ok ? '' : plan.value.message || ''))
const confirmLabel = computed(() => {
  const slots = plan.value.slots
  if (!slots) return '不足一槽'
  if (needDecide.value) {
    return releaseNow.value
      ? `确认并下发 ${slots} 张`
      : `确认并生成 ${slots} 张`
  }
  return releaseNow.value ? `生成并下发 ${slots} 张` : `生成 ${slots} 张`
})

watch(
  () => props.open,
  (open) => {
    if (!open) return
    formulaId.value = props.choices[0]?.id || ''
    releaseNow.value = false
    saving.value = false
    const placesNow = listOutputLocations('hold_feed')
    locationId.value = props.records[0]?.locationId || placesNow[0]?.id || ''
  },
)

function close() {
  if (saving.value) return
  emit('close')
}

function confirm() {
  if (!formulaId.value) {
    uni.showToast({ title: '请选择下游配方', icon: 'none' })
    return
  }
  if (needDecide.value && !locationId.value) {
    uni.showToast({ title: '请选择最终位置', icon: 'none' })
    return
  }
  saving.value = true
  try {
    const result = spawnBranchOrders(props.orderId, {
      batchIds: props.records.map((row) => row.batchId),
      formulaId: formulaId.value,
      decideDisposition: needDecide.value ? 'hold_feed' : '',
      decideLocationId: needDecide.value ? locationId.value : '',
      releaseNow: releaseNow.value,
      operator: getUser()?.displayName || '',
    })
    const nos = (result.orders || []).map((row) => row.batchNo).join('、')
    const remain = result.remainder > 0 ? `，剩余 ${result.remainder} ${result.unit || ''}` : ''
    const title = releaseNow.value
      ? `已下发 ${result.slots} 张 ${nos}${remain}`
      : `已生成 ${result.slots} 张 ${nos}${remain}`
    uni.showToast({ title, icon: 'none' })
    emit('done', result)
    emit('close')
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  } finally {
    saving.value = false
  }
}
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 20;
  display: flex;
  align-items: flex-end;
}

.sheet {
  width: 100%;
  max-height: 80vh;
  overflow: auto;
  background: #fff;
  border-radius: 24rpx 24rpx 0 0;
  padding: 28rpx 28rpx 48rpx;
}

.title {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
}

.line,
.hint,
.field {
  display: block;
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.5;
}

.hint {
  color: $text-secondary;
}

.field {
  margin-top: 20rpx;
  font-weight: 600;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 12rpx;
}

.chip {
  padding: 10rpx 20rpx;
  border-radius: 999rpx;
  background: $bg-page;
  font-size: 24rpx;
}

.chip.active {
  background: rgba(48, 112, 104, 0.12);
  color: $primary;
  font-weight: 600;
}

.assay-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 20rpx;
}

.check {
  width: 36rpx;
  height: 36rpx;
  border: 2rpx solid #c9cdd4;
  border-radius: 8rpx;
  text-align: center;
  line-height: 32rpx;
  font-size: 24rpx;
  color: #fff;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.actions {
  display: flex;
  gap: 16rpx;
  margin-top: 28rpx;
}

.btn {
  flex: 1;
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.btn.ghost {
  background: #f2f3f5;
  color: $text-primary;
}
</style>
