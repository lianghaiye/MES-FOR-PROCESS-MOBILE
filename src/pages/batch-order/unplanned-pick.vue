<template>
  <view class="page">
    <view class="tabs">
      <view
        class="tab"
        :class="{ active: tab === 'other_step' }"
        @tap="switchTab('other_step')"
      >
        其他阶段物料
      </view>
      <view
        class="tab"
        :class="{ active: tab === 'stock' }"
        @tap="switchTab('stock')"
      >
        库存物料
      </view>
    </view>

    <view v-if="tab === 'stock'" class="card filters">
      <text class="filter-label">位置</text>
      <view class="chips">
        <view
          v-for="opt in placeKinds"
          :key="opt.value"
          class="chip"
          :class="{ active: placeKind === opt.value }"
          @tap="setPlaceKind(opt.value)"
        >
          {{ opt.label }}
        </view>
      </view>

      <text class="filter-label">仓库</text>
      <view class="chips">
        <view
          class="chip"
          :class="{ active: !placeId }"
          @tap="placeId = ''"
        >
          全部
        </view>
        <view
          v-for="place in placeOptions"
          :key="place.id"
          class="chip"
          :class="{ active: placeId === place.id }"
          @tap="placeId = place.id"
        >
          {{ place.name }}
        </view>
      </view>

      <text class="filter-label">产品</text>
      <view class="search-row">
        <input
          v-model="keyword"
          class="input"
          confirm-type="search"
          placeholder="搜索产品名称 / 编码"
        />
        <button class="btn-sm" size="mini" @tap="keyword = ''">清空</button>
      </view>
    </view>

    <view v-if="!visibleItems.length" class="empty">
      {{ emptyText }}
    </view>

    <view
      v-for="item in visibleItems"
      :key="item.rowKey"
      class="card item"
      :class="{ active: selectedKey === item.rowKey }"
      @tap="selectedKey = item.rowKey"
    >
      <view class="card-head">
        <text class="name">{{ item.itemName }}</text>
        <text class="tag" :class="tab">{{ tab === 'other_step' ? '其他阶段' : '库存物料' }}</text>
      </view>
      <text class="meta">{{ item.meta }}</text>
      <text class="meta">编码 {{ item.itemId }}</text>
    </view>

    <view class="footer">
      <button class="btn" :disabled="!selectedItem" @tap="confirmItem">确认</button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import {
  addUnplannedFeedLine,
  getOrder,
  listFeedPlaces,
  listUnplannedItems,
} from '@/store/batchOrderStore'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const tab = ref('other_step')
const keyword = ref('')
const placeKind = ref('')
const placeId = ref('')
const items = ref([])
const places = ref([])
const selectedKey = ref('')

const placeKinds = [
  { value: '', label: '全部' },
  { value: 'warehouse', label: '仓库' },
  { value: 'tank', label: '储罐' },
]

const placeOptions = computed(() =>
  places.value.filter((place) => !placeKind.value || place.kind === placeKind.value),
)

const visibleItems = computed(() => {
  if (tab.value === 'other_step') {
    return items.value
      .filter((item) => item.group === 'other_step')
      .map((item) => ({
        ...item,
        rowKey: item.itemId,
        meta: `${item.fromStepLabel} · 可扣 ${item.availableQty} ${item.unit}`,
      }))
  }
  const q = keyword.value.trim().toLowerCase()
  const kindById = new Map(places.value.map((place) => [place.id, place.kind]))
  return items.value
    .filter((item) => item.group === 'stock')
    .filter((item) => {
      const kind = kindById.get(item.locationId) || ''
      if (placeKind.value && kind !== placeKind.value) return false
      if (placeId.value && item.locationId !== placeId.value) return false
      if (!q) return true
      return `${item.itemName || ''} ${item.itemId || ''}`.toLowerCase().includes(q)
    })
    .map((item) => ({
      ...item,
      rowKey: item.rowKey || `${item.itemId}@@${item.locationId || ''}`,
      meta: `${item.locationName || '未指定库位'} · 可扣 ${item.availableQty} ${item.unit}`,
    }))
})

const selectedItem = computed(
  () => visibleItems.value.find((item) => item.rowKey === selectedKey.value) || null,
)

const emptyText = computed(() => {
  if (tab.value === 'other_step') return '没有其他阶段物料'
  if (keyword.value.trim() || placeId.value || placeKind.value) return '没有匹配的库存物料'
  return '没有可另选的库存物料'
})

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  reload()
})

function reload() {
  places.value = listFeedPlaces()
  items.value = listUnplannedItems(orderId.value, stepNo.value, { source: 'fresh' })
  if (selectedKey.value && !visibleItems.value.some((item) => item.rowKey === selectedKey.value)) {
    selectedKey.value = ''
  }
}

function switchTab(next) {
  if (tab.value === next) return
  tab.value = next
  selectedKey.value = ''
}

function setPlaceKind(value) {
  placeKind.value = value
  if (placeId.value && !placeOptions.value.some((place) => place.id === placeId.value)) {
    placeId.value = ''
  }
  selectedKey.value = ''
}

function confirmItem() {
  const item = selectedItem.value
  if (!item) {
    uni.showToast({ title: '请先选择物料', icon: 'none' })
    return
  }
  try {
    const user = getUser()
    const order = getOrder(orderId.value)
    const step = order?.steps?.find((row) => row.stepNo === Number(stepNo.value))
    if (!orderVisibleToUser(order, user) || !canOperateStep(step, user)) {
      throw new Error('非本岗阶段，不可添加')
    }
    addUnplannedFeedLine({
      orderId: orderId.value,
      stepNo: stepNo.value,
      itemId: item.itemId,
      itemName: item.itemName,
      unit: item.unit,
      extraKind: tab.value === 'other_step' ? 'other_step' : 'master',
    })
    uni.showToast({ title: '已加入本步', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 350)
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 20rpx 24rpx 140rpx;
}

.tabs {
  display: flex;
  gap: 8rpx;
  margin-bottom: 20rpx;
  padding: 8rpx;
  background: $primary-light;
  border: 1rpx solid #b7d8d3;
  border-radius: 16rpx;
}

.tab {
  flex: 1;
  box-sizing: border-box;
  height: 64rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 8rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
  color: $primary;
  line-height: 64rpx;
}

.tab.active {
  color: #fff;
  background: $primary;
  font-weight: 600;
  box-shadow: 0 2rpx 8rpx rgba(48, 112, 104, 0.35);
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.filters {
  padding-bottom: 8rpx;
}

.filter-label {
  display: block;
  margin-top: 8rpx;
  margin-bottom: 12rpx;
  font-size: 24rpx;
  color: $text-secondary;
}

.filter-label:first-child {
  margin-top: 0;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-bottom: 16rpx;
}

.chip {
  padding: 10rpx 20rpx;
  border-radius: 999rpx;
  font-size: 24rpx;
  color: $text-secondary;
  background: $bg-page;
}

.chip.active {
  color: $primary;
  background: $primary-light;
  font-weight: 600;
}

.search-row {
  display: flex;
  align-items: center;
  margin-bottom: 8rpx;
}

.input {
  flex: 1;
  height: 64rpx;
  margin-right: 16rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.btn-sm {
  margin: 0;
  height: 64rpx;
  line-height: 64rpx;
  padding: 0 24rpx;
  background: $primary-light;
  color: $primary;
  border-radius: 12rpx;
}

.item {
  border: 2rpx solid transparent;
}

.item.active {
  border-color: $primary;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}

.name {
  font-size: 30rpx;
  font-weight: 600;
  color: $text-primary;
}

.tag {
  font-size: 22rpx;
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  flex-shrink: 0;
}

.tag.other_step {
  color: #ad6800;
  background: #fff7e6;
}

.tag.stock {
  color: $primary;
  background: $primary-light;
}

.meta {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.45;
}

.footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #fff;
  border-top: 1rpx solid #f0f0f0;
}

.btn {
  margin: 0;
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.btn[disabled] {
  background: #d9d9d9;
  color: #fff;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
  font-size: 26rpx;
}
</style>
