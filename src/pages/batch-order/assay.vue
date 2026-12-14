<template>
  <view v-if="order && step && scheme && record" class="page">
    <view class="card">
      <text class="title">{{ scheme.name }}</text>
      <text class="hint">{{ order.batchNo }} · {{ step.name }} · {{ scheme.assayType }}</text>
      <text class="hint">检单 {{ record.qcNo }} · {{ record.hardGate ? '硬门禁' : '只记录' }}</text>
      <text v-if="record.qcStatus === '已完成'" class="hint">
        结论：<text :class="resultTone(record.qcResult)">{{ record.qcResult }}</text>
        （{{ record.inspectedAt || '—' }}）
      </text>
    </view>

    <view v-if="readonly" class="card">
      <text class="section">取样位置</text>
      <text class="hint">{{ record.sampleLocation || '—' }}</text>
    </view>

    <view v-if="readonly" class="card">
      <text class="section">检验项</text>
      <view v-for="item in detailItems" :key="item.code" class="detail-row">
        <view class="detail-head">
          <text class="field-label">{{ item.name }}</text>
          <text :class="item.over ? 'tone-fail' : 'tone-pass'">{{ item.over ? '超限' : '限内' }}</text>
        </view>
        <text class="hint">
          实测 {{ item.value }}{{ item.unit }}
          <text v-if="item.min != null || item.max != null">（{{ item.min }}~{{ item.max }}{{ item.unit }}）</text>
        </text>
      </view>
    </view>

    <template v-else>
      <view class="card">
        <text class="section">取样位置</text>
        <input
          v-model="sampleLocation"
          class="input"
          placeholder="选填，如净化槽取样口"
        />
      </view>

      <view class="card">
        <text class="section">检验项实测</text>
        <view v-for="item in scheme.items" :key="item.code" class="field">
          <text class="field-label">
            {{ item.name }}
            <text v-if="item.min != null || item.max != null" class="range">
              （{{ item.min }}~{{ item.max }}{{ item.unit || '' }}）
            </text>
          </text>
          <input
            v-model="valueDraft[item.code]"
            class="input"
            type="digit"
            placeholder="实测值"
          />
        </view>
      </view>
    </template>

    <button v-if="!readonly" class="btn primary" @tap="submit">提交化验结果</button>
    <button v-else class="btn secondary" @tap="goBack">返回</button>
  </view>
  <view v-else class="page"><view class="empty">未找到化验单</view></view>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { completeAssay, getOrder, getVisibleOrder, initiateAssay } from '@/store/batchOrderStore'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'

const orderId = ref('')
const stepNo = ref(1)
const schemeId = ref('')
const recordId = ref('')
const viewOnly = ref(false)
const order = ref(null)
const user = ref(getUser())
const sampleLocation = ref('')
const valueDraft = reactive({})

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)
const scheme = computed(() => (step.value?.assaySchemes || []).find((row) => row.id === schemeId.value) || null)
const record = computed(() => {
  const bucket = order.value?.stepQcMap?.[String(stepNo.value)]
  const list = bucket?.records || []
  return list.find((row) => row.id === recordId.value) || null
})
const operable = computed(() =>
  Boolean(
    order.value &&
      step.value &&
      orderVisibleToUser(order.value, user.value) &&
      canOperateStep(step.value, user.value),
  ),
)
const readonly = computed(() => viewOnly.value || !operable.value || record.value?.qcStatus === '已完成')
const detailItems = computed(() => record.value?.itemValues || [])

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  schemeId.value = query.schemeId || ''
  recordId.value = query.recordId || ''
  viewOnly.value = query.view === '1'
})

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  user.value = getUser()
  if (viewOnly.value) {
    uni.setNavigationBarTitle({ title: '化验单' })
  }
  reload()
})

function reload() {
  const visible = getVisibleOrder(orderId.value, user.value)
  order.value = visible || getOrder(orderId.value)
  if (!viewOnly.value && !recordId.value && schemeId.value && operable.value) {
    try {
      const result = initiateAssay(
        orderId.value,
        stepNo.value,
        schemeId.value,
        sampleLocation.value,
        getUser()?.displayName || '',
      )
      recordId.value = result.record.id
      order.value = getOrder(orderId.value)
    } catch (error) {
      uni.showToast({ title: error.message, icon: 'none' })
    }
  }
  if (record.value?.sampleLocation) sampleLocation.value = record.value.sampleLocation
  ;(scheme.value?.items || []).forEach((item) => {
    const saved = (record.value?.itemValues || []).find((row) => row.code === item.code)
    if (valueDraft[item.code] == null) {
      valueDraft[item.code] = saved?.value != null ? String(saved.value) : ''
    }
  })
}

function goBack() {
  uni.navigateBack()
}

function resultTone(text) {
  const value = String(text || '')
  if (value.includes('不合格')) return 'tone-fail'
  if (value.includes('让步')) return 'tone-warn'
  if (value.includes('合格')) return 'tone-pass'
  return ''
}

function submit() {
  try {
    if (!operable.value) throw new Error('非本岗阶段，不可录入')
    const result = completeAssay(
      orderId.value,
      stepNo.value,
      recordId.value,
      { ...valueDraft },
      sampleLocation.value,
      getUser()?.displayName || '',
    )
    uni.showToast({
      title: result.record.qcResult === '合格' ? '化验合格' : `化验${result.record.qcResult}`,
      icon: 'none',
    })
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
  padding: 24rpx;
}

.card {
  background: $bg-card;
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.title,
.section {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
  color: $text-primary;
}

.section {
  margin-bottom: 12rpx;
}

.hint {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.detail-row {
  padding: 16rpx 0;
  border-top: 1rpx solid #f0f0f0;
}

.detail-row:first-of-type {
  border-top: none;
  padding-top: 0;
}

.detail-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16rpx;
}

.detail-head .field-label {
  margin-bottom: 0;
}

.tone-pass {
  color: #389e0d;
  font-weight: 600;
}

.tone-fail {
  color: #cf1322;
  font-weight: 600;
}

.tone-warn {
  color: #d48806;
  font-weight: 600;
}

.field {
  margin-top: 16rpx;
}

.field-label {
  display: block;
  margin-bottom: 8rpx;
  font-size: 26rpx;
  color: $text-primary;
}

.range {
  color: $text-secondary;
  font-size: 24rpx;
}

.input {
  height: 72rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
}

.btn {
  margin-top: 8rpx;
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.btn.primary {
  background: $primary;
  color: #fff;
}

.btn.secondary {
  background: #f2f3f5;
  color: $text-primary;
}

.empty {
  padding: 80rpx 0;
  text-align: center;
  color: $text-secondary;
}
</style>
