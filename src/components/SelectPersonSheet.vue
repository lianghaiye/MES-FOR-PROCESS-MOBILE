<template>
  <view v-if="visible" class="mask" @tap="onCancel">
    <view class="panel" @tap.stop>
      <view class="head">
        <text class="title">选择操作人</text>
        <text class="close" @tap="onCancel">×</text>
      </view>

      <view class="search">
        <input
          v-model="keyword"
          class="input"
          placeholder="姓名 / 工号"
          confirm-type="search"
          @confirm="applySearch"
        />
        <button class="btn-search" @tap="applySearch">搜索</button>
      </view>

      <scroll-view scroll-y class="list">
        <view v-if="!filtered.length" class="empty">没有匹配人员</view>
        <view
          v-for="row in filtered"
          :key="row.id"
          class="row"
          @tap="toggle(row)"
        >
          <view class="check" :class="{ on: selectedIds.includes(row.id) }">
            <text v-if="selectedIds.includes(row.id)" class="mark">✓</text>
          </view>
          <view class="main">
            <text class="name">{{ row.name }}</text>
            <text class="meta">{{ row.employeeNo || '—' }} · {{ row.position || '—' }}</text>
          </view>
        </view>
      </scroll-view>

      <view class="foot">
        <button class="btn ghost" @tap="onCancel">取消</button>
        <button class="btn primary" @tap="onConfirm">确定（{{ selectedRows.length }}）</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { findEmployeesByNames, listEmployees } from '@/mock/employees'

const props = defineProps({
  open: { type: Boolean, default: false },
  /** 已选姓名列表 */
  selected: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:open', 'confirm'])

const visible = computed({
  get: () => props.open,
  set: (val) => emit('update:open', val),
})

const all = listEmployees()
const keyword = ref('')
const appliedKeyword = ref('')
const selectedIds = ref([])
const selectedRows = ref([])

const filtered = computed(() => {
  const kw = appliedKeyword.value
  if (!kw) return all
  return all.filter((row) => {
    const name = String(row.name || '')
    const no = String(row.employeeNo || '')
    return name.includes(kw) || no.includes(kw)
  })
})

function syncFromProps() {
  const rows = findEmployeesByNames(props.selected)
  const known = new Set(rows.map((r) => r.name))
  ;(props.selected || []).forEach((name) => {
    const text = String(name || '').trim()
    if (!text || known.has(text)) return
    rows.push({
      id: `custom-${text}`,
      name: text,
      employeeNo: '',
      position: '',
    })
  })
  selectedRows.value = rows
  selectedIds.value = rows.map((r) => r.id)
  keyword.value = ''
  appliedKeyword.value = ''
}

watch(
  () => props.open,
  (val) => {
    if (val) syncFromProps()
  },
)

function applySearch() {
  appliedKeyword.value = String(keyword.value || '').trim()
}

function toggle(row) {
  const idx = selectedIds.value.indexOf(row.id)
  if (idx >= 0) {
    selectedIds.value = selectedIds.value.filter((id) => id !== row.id)
    selectedRows.value = selectedRows.value.filter((item) => item.id !== row.id)
    return
  }
  selectedIds.value = [...selectedIds.value, row.id]
  selectedRows.value = [...selectedRows.value, row]
}

function onCancel() {
  visible.value = false
}

function onConfirm() {
  emit(
    'confirm',
    selectedRows.value.map((row) => row.name).filter(Boolean),
  )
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
  height: 72rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.btn-search {
  margin: 0;
  width: 140rpx;
  height: 72rpx;
  line-height: 72rpx;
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

.check {
  width: 36rpx;
  height: 36rpx;
  border: 2rpx solid #c9cdd4;
  border-radius: 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 4rpx;
  flex-shrink: 0;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.mark {
  color: #fff;
  font-size: 22rpx;
  line-height: 1;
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
  height: 80rpx;
  line-height: 80rpx;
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
