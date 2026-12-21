<template>
  <view v-if="visible" class="mask" @tap="onCancel">
    <view class="panel" @tap.stop>
      <view class="head">
        <text class="title">{{ title }}</text>
        <text class="close" @tap="onCancel">×</text>
      </view>

      <view class="search">
        <input
          v-model="keyword"
          class="input"
          placeholder="编码 / 名称"
          confirm-type="search"
          @confirm="applySearch"
        />
        <button class="btn-search" @tap="applySearch">搜索</button>
      </view>

      <scroll-view scroll-y class="list">
        <view v-if="!filtered.length" class="empty">没有匹配设备</view>
        <view
          v-for="row in filtered"
          :key="row.value"
          class="row"
          :class="{ active: selectedId === row.value }"
          @tap="select(row)"
        >
          <view class="radio" :class="{ on: selectedId === row.value }">
            <view v-if="selectedId === row.value" class="dot" />
          </view>
          <view class="main">
            <text class="name">{{ row.name }}</text>
            <text class="meta">{{ row.code || '—' }}{{ row.status ? ` · ${row.status}` : '' }}</text>
          </view>
        </view>
      </scroll-view>

      <view class="foot">
        <button class="btn ghost" @tap="onClear">清除</button>
        <button class="btn primary" @tap="onConfirm">确定</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { listOutputEquipmentOptions } from '@/utils/outputDestination'
import { getEquipment } from '@/mock/stepEquipment'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '选择设备' },
  /** 当前已选设备 id */
  modelValue: { type: String, default: '' },
})

const emit = defineEmits(['update:open', 'update:modelValue', 'confirm'])

const visible = computed({
  get: () => props.open,
  set: (val) => emit('update:open', val),
})

const keyword = ref('')
const appliedKeyword = ref('')
const selectedId = ref('')

const catalog = computed(() =>
  listOutputEquipmentOptions().map((row) => {
    const device = getEquipment(row.value)
    return {
      value: row.value,
      label: row.label,
      name: device?.name || row.label,
      code: device?.code || '',
      status: device?.status || '',
    }
  }),
)

const filtered = computed(() => {
  const kw = String(keyword.value || appliedKeyword.value || '')
    .trim()
    .toLowerCase()
  if (!kw) return catalog.value
  return catalog.value.filter((row) => {
    const hay = `${row.code || ''} ${row.name || ''} ${row.label || ''}`.toLowerCase()
    return hay.includes(kw)
  })
})

watch(
  () => props.open,
  (val) => {
    if (!val) return
    selectedId.value = String(props.modelValue || '').trim()
    keyword.value = ''
    appliedKeyword.value = ''
  },
)

function applySearch() {
  appliedKeyword.value = String(keyword.value || '').trim()
}

function select(row) {
  selectedId.value = row.value
}

function onCancel() {
  visible.value = false
}

function onClear() {
  selectedId.value = ''
  emit('update:modelValue', '')
  emit('confirm', '')
  visible.value = false
}

function onConfirm() {
  const id = String(selectedId.value || '').trim()
  emit('update:modelValue', id)
  emit('confirm', id)
  visible.value = false
}
</script>

<style lang="scss" scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: flex-end;
}

.panel {
  width: 100%;
  max-height: 86vh;
  background: #fff;
  border-radius: 24rpx 24rpx 0 0;
  padding: 24rpx 24rpx calc(24rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 16rpx;
  border-bottom: 1rpx solid #e5e6eb;
}

.title {
  font-size: 32rpx;
  font-weight: 600;
  color: $text-primary;
}

.close {
  font-size: 40rpx;
  color: $text-secondary;
  padding: 0 8rpx;
}

.search {
  display: flex;
  gap: 12rpx;
  align-items: stretch;
  margin-top: 16rpx;
}

.input {
  flex: 1;
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.btn-search {
  margin: 0;
  width: 140rpx;
  height: 64rpx;
  line-height: 64rpx;
  padding: 0;
  background: $primary;
  color: #fff;
  border-radius: 12rpx;
  font-size: 26rpx;
  flex-shrink: 0;
}

.list {
  margin-top: 16rpx;
  height: 52vh;
  background: $bg-page;
  border-radius: 12rpx;
  padding: 8rpx;
  box-sizing: border-box;
}

.row {
  display: flex;
  gap: 12rpx;
  align-items: flex-start;
  padding: 16rpx 12rpx;
  border-bottom: 1rpx solid #eceff2;
}

.row.active {
  background: rgba(48, 112, 104, 0.06);
  border-radius: 8rpx;
}

.radio {
  width: 36rpx;
  height: 36rpx;
  border: 2rpx solid #c9cdd4;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 4rpx;
  flex-shrink: 0;
  box-sizing: border-box;
}

.radio.on {
  border-color: $primary;
}

.dot {
  width: 18rpx;
  height: 18rpx;
  border-radius: 50%;
  background: $primary;
}

.main {
  flex: 1;
  min-width: 0;
}

.name {
  display: block;
  font-size: 28rpx;
  color: $text-primary;
}

.meta {
  display: block;
  margin-top: 4rpx;
  font-size: 22rpx;
  color: $text-secondary;
}

.empty {
  padding: 48rpx 12rpx;
  text-align: center;
  color: $text-secondary;
  font-size: 24rpx;
}

.foot {
  display: flex;
  gap: 16rpx;
  margin-top: 20rpx;
}

.btn {
  flex: 1;
  margin: 0;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.btn.ghost {
  background: #f2f3f5;
  color: $text-primary;
}

.btn.primary {
  background: $primary;
  color: #fff;
}
</style>
