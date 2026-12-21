<template>
  <view v-if="order && step && scheme" class="page">
    <view class="card">
      <view class="title-row">
        <text class="title">{{ scheme.name }}</text>
        <StatusTag :text="scheme.hardGate ? '硬门禁' : '只记录'" />
      </view>
      <text class="hint">{{ order.batchNo }} · {{ step.name }} · {{ scheme.assayType }}</text>
    </view>

    <view v-if="!itemCandidates.length" class="card">
      <text class="section">化验物料</text>
      <text class="hint">{{
        isFeedCheckAssay(scheme) ? '本步没有投料物料，不能发起投料前核对' : '缺少化验物料'
      }}</text>
    </view>
    <view v-if="itemCandidates.length" class="card">
      <text class="section">化验物料</text>
      <view v-if="itemCandidates.length > 1 && !lockedItemId" class="item-list">
        <view
          v-for="row in itemCandidates"
          :key="row.itemId"
          class="item-row"
          :class="{ disabled: itemPending(row.itemId) }"
          @tap="toggleItem(row.itemId)"
        >
          <view class="check" :class="{ on: selectedItemIds.includes(row.itemId) }">{{
            selectedItemIds.includes(row.itemId) ? '✓' : ''
          }}</view>
          <text>{{ assayItemLabel(row) }}</text>
          <text v-if="itemPending(row.itemId)" class="pending">待检中</text>
        </view>
      </view>
      <text v-else class="hint">{{ selectedItemLabel }}</text>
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
import { pendingRecordForScheme, latestRecordForScheme } from '@/utils/batchExecution'
import { assayItemCandidatesForStep, assayItemLabel, isFeedCheckAssay } from '@/utils/processDefaultOutputs'

const orderId = ref('')
const stepNo = ref(1)
const schemeId = ref('')
const order = ref(null)
const user = ref(getUser())
const sampleLocation = ref('')
const submitting = ref(false)
const itemId = ref('')
const lockedItemId = ref('')
const selectedItemIds = ref([])

const itemCandidates = computed(() => {
  const rows = assayItemCandidatesForStep(step.value, order.value, scheme.value)
  if (!lockedItemId.value) return rows
  return rows.filter((row) => row.itemId === lockedItemId.value)
})
const selectedItemLabel = computed(() => {
  const hit = itemCandidates.value.find((row) => row.itemId === itemId.value) || itemCandidates.value[0]
  return assayItemLabel(hit)
})

function itemPending(id) {
  return Boolean(pendingRecordForScheme(order.value, stepNo.value, schemeId.value, id)?.taskId)
}

function schemeLaunched() {
  return Boolean(latestRecordForScheme(order.value, stepNo.value, schemeId.value)?.taskId)
}

function toggleItem(id) {
  if (itemPending(id)) return
  const next = selectedItemIds.value.includes(id)
    ? selectedItemIds.value.filter((row) => row !== id)
    : [...selectedItemIds.value, id]
  selectedItemIds.value = next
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
  lockedItemId.value = decodeURIComponent(query.itemId || '')
  itemId.value = lockedItemId.value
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

  // 待检中不可再发：回执行页查看
  if (!itemId.value && itemCandidates.value.length === 1) {
    itemId.value = itemCandidates.value[0].itemId
  }
  if (itemCandidates.value.length > 1 && !lockedItemId.value) {
    selectedItemIds.value = selectedItemIds.value.filter((id) => !itemPending(id))
    if (itemCandidates.value.every((row) => itemPending(row.itemId))) {
      uni.showToast({ title: '已有待检单，请勿重复发起', icon: 'none' })
      setTimeout(() => uni.navigateBack(), 400)
    }
    return
  }
  const pending = pendingRecordForScheme(
    order.value,
    stepNo.value,
    schemeId.value,
    itemId.value,
  )
  if (pending?.taskId) {
    uni.showToast({ title: '已有待检单，请勿重复发起', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 400)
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
  const targets =
    itemCandidates.value.length > 1 && !lockedItemId.value
      ? selectedItemIds.value
      : [itemId.value || lockedItemId.value || itemCandidates.value[0]?.itemId].filter(Boolean)
  if (!itemCandidates.value.length) {
    uni.showToast({
      title: isFeedCheckAssay(scheme.value)
        ? '本步没有投料物料，不能发起投料前核对'
        : '缺少化验物料',
      icon: 'none',
    })
    return
  }
  if (!targets.length) {
    uni.showToast({ title: '请选择化验物料', icon: 'none' })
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

.item-row.disabled {
  opacity: 0.55;
}

.pending {
  margin-left: auto;
  color: #86909c;
  font-size: 24rpx;
}

.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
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
