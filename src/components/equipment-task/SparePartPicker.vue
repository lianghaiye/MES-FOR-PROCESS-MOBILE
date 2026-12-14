<template>
  <view class="picker-mask" @tap="$emit('close')">
    <view class="picker-panel" @tap.stop>
      <view class="picker-head">
        <text class="picker-title">选择备件</text>
        <text class="picker-close" @tap="$emit('close')">×</text>
      </view>
      <input
        v-model="keyword"
        class="search-input"
        placeholder="搜索编码 / 名称 / 规格 / 材质"
        confirm-type="search"
      />
      <scroll-view scroll-y class="picker-list">
        <view
          v-for="item in filtered"
          :key="item.id"
          class="picker-row"
          :class="{ active: selectedIds.has(item.id) }"
          @tap="toggleItem(item)"
        >
          <view class="check" :class="{ on: selectedIds.has(item.id) }">
            <text v-if="selectedIds.has(item.id)" class="check-mark">✓</text>
          </view>
          <view class="picker-info">
            <text class="picker-name">{{ item.name }}</text>
            <text class="picker-meta">
              {{ item.code || '—' }} · {{ item.spec || '—' }} · {{ item.material || '—' }}
            </text>
          </view>
        </view>
        <view v-if="!filtered.length" class="empty">暂无匹配备件</view>
      </scroll-view>
      <view class="picker-foot">
        <text class="picked">已选 {{ selectedItems.length }} 项</text>
        <button class="confirm" :disabled="!selectedItems.length" @tap="confirm">
          确定{{ selectedItems.length ? ` (${selectedItems.length})` : '' }}
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { listEnabledSpareParts } from '@/mock/equipmentTask'

const emit = defineEmits(['select', 'close'])

const keyword = ref('')
const selectedIds = ref(new Set())

const catalog = computed(() => listEnabledSpareParts())

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  const list = catalog.value.filter((item) => {
    if (!kw) return true
    return `${item.code || ''} ${item.name || ''} ${item.spec || ''} ${item.material || ''}`
      .toLowerCase()
      .includes(kw)
  })
  return list.slice(0, 50)
})

const selectedItems = computed(() => catalog.value.filter((item) => selectedIds.value.has(item.id)))

function toggleItem(item) {
  const next = new Set(selectedIds.value)
  if (next.has(item.id)) next.delete(item.id)
  else next.add(item.id)
  selectedIds.value = next
}

function confirm() {
  if (!selectedItems.value.length) return
  emit('select', selectedItems.value)
}
</script>

<style lang="scss" scoped>
$primary: #1677ff;

.picker-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  z-index: 1000;
  display: flex;
  align-items: flex-end;
}

.picker-panel {
  width: 100%;
  height: 75vh;
  background: #fff;
  border-radius: 24rpx 24rpx 0 0;
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.picker-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
  flex-shrink: 0;
}

.picker-title {
  font-size: 32rpx;
  font-weight: 600;
}

.picker-close {
  font-size: 44rpx;
  color: #8c8c8c;
  line-height: 1;
}

.search-input {
  background: #f5f6f8;
  border-radius: 12rpx;
  padding: 18rpx 24rpx;
  font-size: 28rpx;
  margin-bottom: 16rpx;
  flex-shrink: 0;
}

.picker-list {
  flex: 1;
  height: 0;
}

.picker-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 24rpx 0;
  border-bottom: 1rpx solid #f0f0f0;
}

.picker-info {
  flex: 1;
  min-width: 0;
}

.check {
  width: 36rpx;
  height: 36rpx;
  border-radius: 8rpx;
  border: 2rpx solid #c9cdd4;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.check-mark {
  color: #fff;
  font-size: 22rpx;
  line-height: 1;
}

.picker-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
  padding-top: 16rpx;
  flex-shrink: 0;
}

.picked {
  font-size: 26rpx;
  color: #4e5969;
}

.confirm {
  margin: 0;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.confirm[disabled] {
  background: #c9cdd4;
  color: #fff;
}

.picker-name {
  display: block;
  font-size: 28rpx;
  color: #262626;
}

.picker-meta {
  display: block;
  font-size: 24rpx;
  color: #8c8c8c;
  margin-top: 6rpx;
}

.empty {
  text-align: center;
  color: #8c8c8c;
  padding: 40rpx 0;
  font-size: 26rpx;
}
</style>
