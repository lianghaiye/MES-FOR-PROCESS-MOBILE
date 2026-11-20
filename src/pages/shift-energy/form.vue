<template>
  <view class="page">
    <view class="card">
      <text class="section">基本信息</text>
      <view class="field">
        <text class="label">日期</text>
        <picker mode="date" :value="form.date" @change="form.date = $event.detail.value">
          <view class="picker">{{ form.date || '请选择' }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">班次</text>
        <picker :range="shiftLabels" :value="shiftIndex" @change="onShift">
          <view class="picker">{{ shiftLabels[shiftIndex] }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">车间</text>
        <picker :range="workshopLabels" :value="workshopIndex" @change="onWorkshop">
          <view class="picker">{{ workshopLabels[workshopIndex] }}</view>
        </picker>
      </view>
      <view class="field">
        <text class="label">用电量 (kWh)</text>
        <input v-model="form.electricityKwh" class="input" type="digit" placeholder="本班表计，选填" />
      </view>
      <view class="field">
        <text class="label">蒸汽 (t)</text>
        <input v-model="form.steamTon" class="input" type="digit" placeholder="选填" />
      </view>
      <view class="field">
        <text class="label">故障停时 (h)</text>
        <input v-model="form.downtimeHours" class="input" type="digit" placeholder="无故障可空" />
      </view>
      <view class="field">
        <text class="label">停时说明</text>
        <input v-model="form.downtimeReason" class="input" placeholder="设备或原因，选填" />
      </view>
      <view class="field">
        <text class="label">备注</text>
        <textarea v-model="form.remark" class="textarea" placeholder="选填" />
      </view>
    </view>
    <view class="hint">同一天、同一班次、同一车间只保留一条。能耗不按槽次拆分。</view>
    <button class="btn" @tap="submit">保存</button>
  </view>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getUser, isLoggedIn } from '@/utils/auth'
import {
  SHIFT_OPTIONS,
  WORKSHOP_OPTIONS,
  defaultShiftByHour,
  findShiftEnergyReport,
  getShiftEnergyReport,
  saveShiftEnergyReport,
  todayText,
} from '@/utils/shiftEnergyReportBridge'

const editingId = ref('')
const form = reactive({
  date: todayText(),
  shift: defaultShiftByHour(),
  workshop: 'acid_leach',
  electricityKwh: '',
  steamTon: '',
  downtimeHours: '',
  downtimeReason: '',
  remark: '',
})

const shiftLabels = SHIFT_OPTIONS.map((row) => row.label)
const workshopLabels = WORKSHOP_OPTIONS.map((row) => row.label)
const shiftIndex = computed(() => Math.max(0, SHIFT_OPTIONS.findIndex((row) => row.value === form.shift)))
const workshopIndex = computed(() =>
  Math.max(0, WORKSHOP_OPTIONS.findIndex((row) => row.value === form.workshop)),
)

onLoad((query) => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  if (!query.id) return
  const row = getShiftEnergyReport(query.id)
  if (!row) {
    uni.showToast({ title: '记录不存在', icon: 'none' })
    return
  }
  editingId.value = row.id
  form.date = row.date
  form.shift = row.shift
  form.workshop = row.workshop
  form.electricityKwh = row.electricityKwh ? String(row.electricityKwh) : ''
  form.steamTon = row.steamTon ? String(row.steamTon) : ''
  form.downtimeHours = row.downtimeHours ? String(row.downtimeHours) : ''
  form.downtimeReason = row.downtimeReason || ''
  form.remark = row.remark || ''
  uni.setNavigationBarTitle({ title: '编辑交班填报' })
})

function onShift(event) {
  form.shift = SHIFT_OPTIONS[Number(event.detail.value)].value
}

function onWorkshop(event) {
  form.workshop = WORKSHOP_OPTIONS[Number(event.detail.value)].value
}

function persist() {
  const existing = findShiftEnergyReport(form.date, form.shift, form.workshop)
  const covered = Boolean(existing && existing.id !== editingId.value)
  saveShiftEnergyReport(form, editingId.value, getUser()?.displayName || '')
  uni.showToast({ title: covered ? '已覆盖原记录' : '保存成功', icon: 'success' })
  setTimeout(() => uni.navigateBack(), 400)
}

function submit() {
  const existing = findShiftEnergyReport(form.date, form.shift, form.workshop)
  if (existing && existing.id !== editingId.value) {
    if (editingId.value) {
      uni.showToast({ title: '该日该班该车间已有填报，请直接编辑原记录', icon: 'none' })
      return
    }
    uni.showModal({
      title: '覆盖原记录',
      content: '该日该班该车间已有填报，保存后会覆盖。',
      confirmText: '覆盖',
      success(res) {
        if (!res.confirm) return
        try {
          persist()
        } catch (error) {
          uni.showToast({ title: error.message, icon: 'none' })
        }
      },
    })
    return
  }
  try {
    persist()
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
  padding: 24rpx;
  background: $bg-card;
  border-radius: $radius;
}

.section {
  display: block;
  margin-bottom: 8rpx;
  font-size: 32rpx;
  font-weight: 600;
}

.field {
  margin-top: 20rpx;
}

.label {
  display: block;
  margin-bottom: 8rpx;
  color: $text-secondary;
  font-size: 26rpx;
}

.picker,
.input,
.textarea {
  width: 100%;
  box-sizing: border-box;
  background: $bg-page;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.picker,
.input {
  height: 72rpx;
  line-height: 72rpx;
  padding: 0 20rpx;
}

.textarea {
  min-height: 140rpx;
  padding: 16rpx 20rpx;
}

.hint {
  display: block;
  margin: 20rpx 0;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.btn {
  background: $primary;
  color: #fff;
  font-size: 30rpx;
}
</style>
