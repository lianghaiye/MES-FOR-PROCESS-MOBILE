<template>
  <view v-if="order && step && scheme" class="page">
    <view class="card">
      <view class="title-row">
        <text class="title">{{ scheme.name }}</text>
        <StatusTag :text="scheme.hardGate ? '硬门禁' : '只记录'" />
      </view>
      <text class="hint">{{ order.batchNo }} · {{ step.name }} · {{ scheme.assayType }}</text>
    </view>

    <view class="card">
      <text class="section">化验物料</text>
      <view v-if="displayRows.length" class="item-list">
        <view
          v-for="row in displayRows"
          :key="row.itemId"
          class="item-row"
          @tap="toggleItem(row.itemId)"
        >
          <view class="check" :class="{ on: selectedItemIds.includes(row.itemId) }">{{
            selectedItemIds.includes(row.itemId) ? '✓' : ''
          }}</view>
          <text>{{ assayItemLabel(row) }}</text>
        </view>
      </view>
      <text v-else class="hint">请选择化验物料，或点选择更多</text>
      <text class="more-link" @tap="openPicker">选择更多</text>
    </view>

    <view class="card">
      <text class="section">取样位置</text>
      <input
        v-model="sampleLocation"
        class="input"
        placeholder="选填，如净化槽取样口"
      />
    </view>

    <button class="btn primary" :loading="submitting" @tap="startAssay">
      {{ submitting ? '发起中…' : '发起' }}
    </button>

    <view v-if="pickerOpen" class="picker-mask" @tap="pickerOpen = false">
      <view class="picker-panel" @tap.stop>
        <view class="picker-head">
          <text class="picker-title">选择化验物料</text>
          <text class="picker-close" @tap="pickerOpen = false">×</text>
        </view>
        <input
          v-model="pickerKeyword"
          class="search-input"
          placeholder="搜索编码 / 名称"
          confirm-type="search"
        />
        <scroll-view scroll-y class="picker-list">
          <view
            v-for="item in pickerRows"
            :key="item.id"
            class="picker-row"
            :class="{ active: pickerSelectedIds.includes(item.id) }"
            @tap="togglePickerItem(item.id)"
          >
            <view class="check" :class="{ on: pickerSelectedIds.includes(item.id) }">
              <text v-if="pickerSelectedIds.includes(item.id)">✓</text>
            </view>
            <view class="picker-info">
              <text class="picker-name">{{ item.name }}</text>
              <text class="picker-meta">{{ item.code }} · {{ item.spec || '—' }}</text>
            </view>
          </view>
          <view v-if="!pickerRows.length" class="empty">暂无匹配物料</view>
        </scroll-view>
        <view class="picker-foot">
          <text class="picked">已选 {{ pickerSelectedIds.length }} 项</text>
          <button class="confirm" @tap="confirmPicker">确定</button>
        </view>
      </view>
    </view>
  </view>
  <view v-else class="page"><view class="empty">未找到化验方案</view></view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { getOrder, getVisibleOrder, initiateAssay } from '@/store/batchOrderStore'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import { stepAssaySchemes } from '@/utils/qcProcessConfig'
import {
  pendingRecordForScheme,
  latestRecordForScheme,
  latestRecordForSchemeItem,
  isAssayResultPass,
} from '@/utils/batchExecution'
import {
  assayItemCandidatesForStep,
  assayItemLabel,
  resolveAssayCatalogItem,
  searchAssayCatalogItems,
} from '@/utils/processDefaultOutputs'

const orderId = ref('')
const stepNo = ref(1)
const schemeId = ref('')
const order = ref(null)
const user = ref(getUser())
const sampleLocation = ref('')
const submitting = ref(false)
const followUp = ref(false)
const selectedItemIds = ref([])
const pickerOpen = ref(false)
const pickerKeyword = ref('')
const pickerSelectedIds = ref([])

const itemCandidates = computed(() => {
  const rows = assayItemCandidatesForStep(step.value, order.value, scheme.value)
  if (!followUp.value) return rows
  return rows.filter((row) => canFollowUpAssayItem(row.itemId))
})
const extraSelectedRows = computed(() => {
  const known = new Set(itemCandidates.value.map((row) => row.itemId))
  return selectedItemIds.value
    .filter((id) => id && !known.has(id))
    .map((id) => resolveAssayCatalogItem(id) || { itemId: id, itemCode: id, itemName: '' })
})
const displayRows = computed(() => [...itemCandidates.value, ...extraSelectedRows.value])
const pickerRows = computed(() => searchAssayCatalogItems(pickerKeyword.value))

function itemPending(id) {
  return Boolean(pendingRecordForScheme(order.value, stepNo.value, schemeId.value, id)?.taskId)
}

function schemeLaunched() {
  return Boolean(latestRecordForScheme(order.value, stepNo.value, schemeId.value)?.taskId)
}

function canFollowUpAssayItem(id) {
  if (!id) return false
  if (scheme.value?.hardGate && schemeLaunched()) return false
  if (itemPending(id)) return false
  const last = latestRecordForSchemeItem(order.value, stepNo.value, schemeId.value, id)
  if (!last) return true
  if (last.qcStatus === '已终止') return true
  if (last.qcStatus !== '已完成') return false
  return !isAssayResultPass(last.qcResult)
}

function toggleItem(id) {
  const next = selectedItemIds.value.includes(id)
    ? selectedItemIds.value.filter((row) => row !== id)
    : [...selectedItemIds.value, id]
  selectedItemIds.value = next
}

function openPicker() {
  pickerKeyword.value = ''
  pickerSelectedIds.value = [...selectedItemIds.value]
  pickerOpen.value = true
}

function togglePickerItem(id) {
  const selected = pickerSelectedIds.value.includes(id)
  if (!selected && followUp.value && !canFollowUpAssayItem(id)) {
    uni.showToast({ title: '已通过或待检中的物料不可再选', icon: 'none' })
    return
  }
  if (!selected && !followUp.value && itemPending(id)) {
    uni.showToast({ title: '该物料已有待检单', icon: 'none' })
    return
  }
  pickerSelectedIds.value = selected
    ? pickerSelectedIds.value.filter((row) => row !== id)
    : [...pickerSelectedIds.value, id]
}

function confirmPicker() {
  selectedItemIds.value = [...pickerSelectedIds.value]
  pickerOpen.value = false
}

const step = computed(
  () => order.value?.steps?.find((row) => Number(row.stepNo) === Number(stepNo.value)) || null,
)
const scheme = computed(
  () => stepAssaySchemes(step.value).find((row) => row.id === schemeId.value) || null,
)
const operable = computed(() =>
  Boolean(
    order.value &&
      step.value &&
      orderVisibleToUser(order.value, user.value) &&
      canOperateStep(step.value, user.value),
  ),
)

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  schemeId.value = query.schemeId || ''
  followUp.value = String(query.followUp || '') === '1'
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  user.value = getUser()
  reload()
})

function reload() {
  const visible = getVisibleOrder(orderId.value, user.value)
  order.value = visible || getOrder(orderId.value)
  if (!order.value || !scheme.value) return

  if (scheme.value.hardGate && schemeLaunched()) {
    uni.showToast({ title: '硬门禁仅可发起一次', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 400)
    return
  }

  const allowed = itemCandidates.value.map((row) => row.itemId)
  selectedItemIds.value = selectedItemIds.value.filter((id) => {
    if (allowed.includes(id)) return true
    if (!resolveAssayCatalogItem(id)) return false
    return followUp.value ? canFollowUpAssayItem(id) : !itemPending(id)
  })
  if (!selectedItemIds.value.length && allowed.length === 1) {
    selectedItemIds.value = [allowed[0]]
  }
}

function startAssay() {
  if (submitting.value) return
  if (!operable.value) {
    uni.showToast({ title: '非本岗阶段，不可发起', icon: 'none' })
    return
  }
  if (scheme.value?.hardGate && schemeLaunched()) {
    uni.showToast({ title: '硬门禁仅可发起一次', icon: 'none' })
    return
  }
  const targets = selectedItemIds.value.filter(Boolean)
  if (!targets.length) {
    uni.showToast({ title: '请选择化验物料', icon: 'none' })
    return
  }
  if (followUp.value && targets.some((id) => !canFollowUpAssayItem(id))) {
    uni.showToast({ title: '已通过或待检中的物料不可再选', icon: 'none' })
    return
  }
  if (!followUp.value && targets.some((id) => itemPending(id))) {
    uni.showToast({ title: '该物料已有待检单', icon: 'none' })
    return
  }
  submitting.value = true
  try {
    let created = 0
    let reused = 0
    let lastNo = ''
    targets.forEach((id) => {
      const result = initiateAssay(
        orderId.value,
        stepNo.value,
        schemeId.value,
        sampleLocation.value,
        getUser()?.displayName || '',
        id,
        true,
      )
      lastNo = result.record?.qcNo || result.task?.qcNo || lastNo
      if (result.reused) reused += 1
      else created += 1
    })
    uni.showToast({
      title: created
        ? created === 1
          ? `已发起 ${lastNo}`
          : `已发起 ${created} 张`
        : reused
          ? '所选物料都已有待检单'
          : '发起失败',
      icon: created ? 'success' : 'none',
      duration: 1800,
    })
    setTimeout(() => uni.navigateBack(), 500)
  } catch (error) {
    submitting.value = false
    uni.showToast({ title: error.message || '发起失败', icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
}

.card {
  background: $bg-card;
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.title,
.section {
  font-size: 32rpx;
  font-weight: 600;
  color: $text-primary;
}

.section {
  display: block;
  margin-bottom: 12rpx;
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.item-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 72rpx;
  padding: 0 16rpx;
  background: #f7f8fa;
  border-radius: 12rpx;
}

.check {
  width: 36rpx;
  height: 36rpx;
  border: 2rpx solid #c9cdd4;
  border-radius: 8rpx;
  text-align: center;
  line-height: 32rpx;
  color: #fff;
  font-size: 24rpx;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.more-link {
  display: block;
  margin-top: 16rpx;
  color: $primary;
  font-size: 26rpx;
}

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
  max-height: 80vh;
  background: #fff;
  border-radius: 24rpx 24rpx 0 0;
  padding: 24rpx;
  box-sizing: border-box;
}

.picker-head,
.picker-foot,
.picker-row {
  display: flex;
  align-items: center;
}

.picker-head,
.picker-foot {
  justify-content: space-between;
}

.picker-title {
  font-size: 32rpx;
  font-weight: 600;
}

.picker-close {
  font-size: 40rpx;
  color: $text-secondary;
}

.search-input {
  margin-top: 16rpx;
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.picker-list {
  margin-top: 16rpx;
  max-height: 52vh;
}

.picker-row {
  gap: 12rpx;
  min-height: 88rpx;
}

.picker-info {
  display: flex;
  flex-direction: column;
}

.picker-name {
  font-size: 28rpx;
}

.picker-meta,
.picked {
  color: $text-secondary;
  font-size: 24rpx;
}

.confirm {
  margin: 0;
  background: $primary;
  color: #fff;
  font-size: 26rpx;
}

.input {
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  box-sizing: border-box;
}

.btn {
  margin-top: 8rpx;
  height: 64rpx;
  line-height: 64rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.btn.primary {
  background: $primary;
  color: #fff;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
