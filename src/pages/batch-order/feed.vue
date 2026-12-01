<template>
  <view class="page">
    <view class="card">
      <text class="section">{{ pageTitle }}</text>
      <text v-if="line" class="hint">{{ line.itemName }} · 参考量 {{ refText }}</text>
      <text v-else class="hint">计划外投料计入实际消耗，不回写配方。</text>
      <view class="scan-row">
        <input v-model="scanText" class="input" placeholder="输入或扫描批次号" />
        <button class="btn-sm" size="mini" @tap="scan">扫码</button>
      </view>
      <button class="btn ghost" @tap="matchScan">核对批次</button>
    </view>

    <view v-if="!batches.length" class="empty">没有可投批次。待检、不合格和过期批次不会出现在这里。</view>

    <view
      v-for="(batch, index) in batches"
      :key="batch.id"
      class="card"
      :class="{ active: selectedId === batch.id }"
      @tap="selectedId = batch.id"
    >
      <view class="card-head">
        <text class="no">{{ batch.batchNo }}</text>
        <StatusTag :text="batchStatusLabel(batch.status)" />
      </view>
      <view class="row"><text class="label">物料</text><text class="val">{{ batch.itemName }}</text></view>
      <view class="row"><text class="label">可用量</text><text class="val">{{ batch.qty }} {{ batch.unit }}</text></view>
      <view class="row">
        <text class="label">含量</text>
        <text class="val">{{ batch.content == null ? '—' : batch.content + '%' }}</text>
      </view>
      <view class="row">
        <text class="label">失效</text>
        <text class="val">{{ batch.expiryControl ? batch.expiryDate : '未启用效期' }}</text>
      </view>
      <text v-if="index === 0 && batch.expiryControl" class="hint">近效期优先</text>
      <text v-if="selectedId === batch.id && calcText" class="hint">计算量 {{ calcText }}</text>
    </view>

    <view class="card">
      <text class="field-label">实加量</text>
      <input v-model="actualQty" class="input" type="digit" placeholder="可以和计算量不同" />
      <button class="btn" @tap="submit">过账</button>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { explainScan, getOrder, listSelectableBatches, postFeed } from '@/store/batchOrderStore'
import { batchStatusLabel, calculatedQty, referenceText } from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const lineId = ref('')
const supplement = ref(false)
const unplanned = ref(false)
const order = ref(null)
const batches = ref([])
const selectedId = ref('')
const actualQty = ref('')
const scanText = ref('')

const line = computed(() => order.value?.feedLines?.find((row) => row.id === lineId.value) || null)
const pageTitle = computed(() => {
  if (unplanned.value) return '计划外投料'
  return supplement.value ? '补加' : '投料'
})
const refText = computed(() => (line.value && order.value ? referenceText(line.value, order.value) : '—'))
const selectedBatch = computed(() => batches.value.find((row) => row.id === selectedId.value) || null)
const calcText = computed(() => {
  if (!line.value || !order.value || !selectedBatch.value) return ''
  const qty = calculatedQty(line.value, order.value, selectedBatch.value)
  if (qty == null) return line.value.calcMode === 'assay' ? '待取样，只记录步骤可先过账' : '不能计算'
  return `${qty} ${line.value.unit}`
})

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  lineId.value = query.lineId || ''
  supplement.value = query.supplement === '1'
  unplanned.value = query.unplanned === '1'
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  order.value = getOrder(orderId.value)
  const itemId = unplanned.value ? '' : line.value?.itemId
  batches.value = listSelectableBatches(itemId)
  if (!selectedId.value && batches.value[0]) selectedId.value = batches.value[0].id
})

function scan() {
  uni.scanCode({
    success(res) {
      scanText.value = res.result || ''
      matchScan()
    },
    fail() {
      uni.showToast({ title: '当前环境请手输批次号', icon: 'none' })
    },
  })
}

function matchScan() {
  const code = scanText.value.trim()
  if (!code) return
  const result = explainScan(code, unplanned.value ? '' : line.value?.itemId)
  if (!result.ok) {
    uni.showToast({ title: result.message, icon: 'none' })
    return
  }
  selectedId.value = result.batch.id
  uni.showToast({ title: '已选中 ' + result.batch.batchNo, icon: 'none' })
}

function assertCanFeed() {
  const user = getUser()
  const step = order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value))
  if (!orderVisibleToUser(order.value, user) || !canOperateStep(step, user)) {
    throw new Error('非本岗阶段，不可投料')
  }
}

function submit() {
  try {
    assertCanFeed()
    postFeed({
      orderId: orderId.value,
      stepNo: stepNo.value,
      lineId: line.value?.id,
      batchId: selectedId.value,
      actualQty: actualQty.value,
      supplement: supplement.value,
      unplanned: unplanned.value,
      operator: getUser()?.displayName || '',
    })
    uni.showToast({ title: '已过账', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 400)
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx 24rpx 48rpx;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
  border: 2rpx solid transparent;
}

.card.active {
  border-color: $primary;
}

.card-head,
.row,
.scan-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.section,
.no {
  font-size: 32rpx;
  font-weight: 600;
}

.section {
  display: block;
  margin-bottom: 8rpx;
}

.hint,
.label {
  color: $text-secondary;
  font-size: 24rpx;
}

.hint {
  display: block;
  margin-top: 8rpx;
  line-height: 1.5;
}

.row {
  margin-top: 10rpx;
  font-size: 26rpx;
}

.input {
  flex: 1;
  height: 72rpx;
  margin: 16rpx 16rpx 16rpx 0;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.field-label {
  font-size: 26rpx;
}

.btn,
.btn-sm {
  background: $primary;
  color: #fff;
}

.btn {
  margin-top: 16rpx;
  font-size: 28rpx;
}

.ghost {
  background: $primary-light;
  color: $primary;
}

.empty {
  padding: 40rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
