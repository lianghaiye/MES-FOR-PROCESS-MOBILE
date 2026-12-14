<template>
  <view class="eq-list-page">
    <view class="search-bar">
      <input
        v-model="keyword"
        class="search-input"
        :placeholder="searchPlaceholder"
        confirm-type="search"
      />
      <view class="scan-btn" hover-class="scan-btn--active" @tap="onScan">
        <text class="scan-icon">📷</text>
        <text class="scan-label">扫一扫</text>
      </view>
    </view>

    <view v-if="deviceCodeFilter" class="device-filter-chip">
      <text class="chip-text">设备 {{ deviceCodeFilter }}</text>
      <text class="chip-clear" @tap="clearDeviceFilter">清除</text>
    </view>

    <scroll-view scroll-x class="tabs">
      <view
        v-for="tab in statusTabs"
        :key="String(tab.value)"
        class="tab"
        :class="{ active: statusFilter === tab.value }"
        @tap="statusFilter = tab.value"
      >
        {{ tab.label }}
        <text v-if="tab.count > 0" class="tab-count">({{ tab.count }})</text>
      </view>
    </scroll-view>

    <view v-if="!list.length" class="empty">
      <text class="empty-title">
        {{
          deviceCodeFilter
            ? `设备 ${deviceCodeFilter} 暂无您的${currentMeta?.title || '设备'}任务`
            : `暂无${currentMeta?.title || '设备'}任务`
        }}
      </text>
      <text class="empty-tip">
        {{
          deviceCodeFilter
            ? '可清除设备筛选，或确认该设备已派工给当前执行人'
            : '可扫设备二维码快速筛选；演示数据进「设备任务」首页自动加载'
        }}
      </text>
    </view>

    <view v-for="item in list" :key="item.id" class="card" @tap="goDetail(item)">
      <view class="card-head">
        <text class="doc-no">{{ primaryNo(item) }}</text>
        <StatusTag :text="displayStatus(item)" />
      </view>
      <view v-for="row in summaryRows(item)" :key="row.label" class="row">
        <text class="label">{{ row.label }}</text>
        <text class="val">{{ row.value }}</text>
      </view>
      <view v-if="canExecute(item)" class="card-foot">
        <button class="btn-sm" size="mini" @tap.stop="goExecute(item)">
          {{ executeBtnText }}
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { onLoad, onShow, onPullDownRefresh } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import {
  EQ_BIZ_TYPE,
  ensureEquipmentDemoSeed,
  getEqBizTypeMeta,
  getEquipmentTaskList,
  getEquipmentTaskTabCounts,
  isLinePending,
  listPatrolRouteProgress,
} from '@/mock/equipmentTask'
import { parseDeviceQrPayload } from '@/utils/equipmentDeviceQr'

const keyword = ref('')
const deviceCodeFilter = ref('')
const bizType = ref(EQ_BIZ_TYPE.INSPECTION)
const statusFilter = ref('pending')
const tick = ref(0)

const currentMeta = computed(() => getEqBizTypeMeta(bizType.value))

const listFilters = computed(() => ({
  deviceCode: deviceCodeFilter.value.trim(),
}))

const counts = computed(() => {
  void tick.value
  void keyword.value
  void deviceCodeFilter.value
  return getEquipmentTaskTabCounts(bizType.value, listFilters.value)
})

const statusTabs = computed(() => [
  { label: '全部', value: '', count: counts.value.all },
  {
    label: bizType.value === EQ_BIZ_TYPE.REPAIR ? '待处理' : '待执行',
    value: 'pending',
    count: counts.value.pending,
  },
  { label: '已完成', value: 'done', count: counts.value.done },
])

const list = computed(() => {
  void tick.value
  return getEquipmentTaskList({
    bizType: bizType.value,
    statusTab: statusFilter.value,
    keyword: keyword.value.trim(),
    ...listFilters.value,
  })
})

const searchPlaceholder = computed(() => {
  if (bizType.value === EQ_BIZ_TYPE.REPAIR) return '搜索单号 / 设备 / 故障'
  return '搜索工单号 / 设备编码 / 名称'
})

const executeBtnText = computed(() => {
  if (bizType.value === EQ_BIZ_TYPE.REPAIR) return '去处理'
  if (bizType.value === EQ_BIZ_TYPE.MAINTAIN) return '去保养'
  if (bizType.value === EQ_BIZ_TYPE.PATROL) return '去巡检'
  return '去点检'
})

function primaryNo(item) {
  if (bizType.value === EQ_BIZ_TYPE.REPAIR) return item.orderNo || '—'
  return item.orderNo || '—'
}

function displayStatus(item) {
  return item.status || '—'
}

function assignDisplay(item) {
  const at = item.assignType || 'person'
  if (at === 'group') {
    return item.groupName ? `班组：${item.groupName}` : '班组'
  }
  if (at === 'device_owner' || at === 'deviceOwner') {
    return item.executor ? `设备负责人：${item.executor}` : '设备负责人'
  }
  return item.executor || item.assigneeName || '—'
}

function summaryRows(item) {
  if (bizType.value === EQ_BIZ_TYPE.REPAIR) {
    return [
      { label: '设备', value: `${item.deviceCode || ''} ${item.deviceName || ''}`.trim() || '—' },
      { label: '来源', value: item.source || '—' },
      { label: '故障', value: item.faultDesc || '—' },
      { label: '维修人', value: item.handler || '待接单' },
    ]
  }
  // 巡检工单（多站聚合）
  if (bizType.value === EQ_BIZ_TYPE.PATROL && item.isPatrolOrder) {
    const rows = [
      { label: '路线', value: item.routeName || '—' },
      { label: '计划日期', value: item.planDate || '—' },
      { label: '执行人', value: assignDisplay(item) },
      {
        label: '进度',
        value: `${item.doneCount || 0}/${item.stopCount || 0} · ${item.deviceName || ''}`,
      },
    ]
    return rows
  }
  const rows = [
    { label: '设备', value: `${item.deviceCode || ''} ${item.deviceName || ''}`.trim() || '—' },
    { label: '计划日期', value: item.planDate || '—' },
    { label: '执行人', value: assignDisplay(item) },
  ]
  if (bizType.value === EQ_BIZ_TYPE.MAINTAIN) {
    rows.push({ label: '保养类型', value: item.maintainType || '—' })
    rows.push({ label: '方案', value: item.planName || '—' })
  } else {
    rows.push({ label: '方案', value: item.standardName || item.planName || '—' })
  }
  if (bizType.value === EQ_BIZ_TYPE.PATROL && item.routeName) {
    rows.push({ label: '路线', value: item.routeName })
  }
  if (bizType.value === EQ_BIZ_TYPE.PATROL && item.routeStopSeq) {
    rows.push({
      label: '站点',
      value: `${item.routeStopSeq}/${item.routeStopCount || '—'}`,
    })
    rows.push({
      label: '方式',
      value: item.requireCheckItems ? '填表' : '打卡',
    })
  }
  if (item.sheetConclusion) {
    rows.push({ label: '结论', value: item.sheetConclusion })
  }
  return rows
}

function canExecute(item) {
  return isLinePending(item, bizType.value)
}

function syncNavTitle() {
  uni.setNavigationBarTitle({ title: currentMeta.value?.title || '设备任务' })
}

function loadList() {
  ensureEquipmentDemoSeed()
  tick.value += 1
}

function applyDeviceFilter(code) {
  const c = String(code || '').trim()
  if (!c) return
  deviceCodeFilter.value = c
  keyword.value = ''
  statusFilter.value = 'pending'
  tick.value += 1
  const pending = getEquipmentTaskList({
    bizType: bizType.value,
    statusTab: 'pending',
    deviceCode: c,
  })
  if (!pending.length) {
    uni.showToast({
      title: `未找到设备 ${c} 的待办任务`,
      icon: 'none',
      duration: 2200,
    })
    return
  }
  if (pending.length === 1) {
    uni.showToast({ title: `已定位 1 条待办`, icon: 'none' })
    setTimeout(() => goExecute(pending[0]), 350)
    return
  }
  uni.showToast({ title: `找到 ${pending.length} 条待办`, icon: 'none' })
}

function clearDeviceFilter() {
  deviceCodeFilter.value = ''
  tick.value += 1
}

function onScan() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['qrCode', 'barCode'],
    success: (res) => {
      const parsed = parseDeviceQrPayload(res?.result)
      if (!parsed.ok) {
        uni.showToast({ title: parsed.message || '无法识别设备码', icon: 'none' })
        return
      }
      applyDeviceFilter(parsed.code)
    },
    fail: (err) => {
      const msg = err?.errMsg || ''
      if (/cancel/i.test(msg)) return
      // H5 / 无摄像头：手输设备编码兜底
      uni.showModal({
        title: '扫码不可用，请输入设备编码',
        editable: true,
        placeholderText: '如 EQ-CNC-001',
        success: (r) => {
          if (!r.confirm) return
          const parsed = parseDeviceQrPayload(r.content || '')
          if (!parsed.ok) {
            uni.showToast({ title: parsed.message || '编码无效', icon: 'none' })
            return
          }
          applyDeviceFilter(parsed.code)
        },
      })
    },
  })
}

function goPatrolRoute(item, lineId = '') {
  const orderId = item.orderId || item.id
  const q = lineId ? `&lineId=${lineId}` : ''
  uni.navigateTo({
    url: `/pages/equipment-task/patrol-route?orderId=${orderId}${q}`,
  })
}

function goDetail(item) {
  if (bizType.value === EQ_BIZ_TYPE.PATROL && (item.isPatrolOrder || item.routeId)) {
    goPatrolRoute(item)
    return
  }
  uni.navigateTo({
    url: `/pages/equipment-task/detail?id=${item.id}&bizType=${encodeURIComponent(bizType.value)}`,
  })
}

function goExecute(item) {
  // 挂路线巡检：先进总览，再点站点执行
  if (bizType.value === EQ_BIZ_TYPE.PATROL && item.isPatrolOrder) {
    const code = String(deviceCodeFilter.value || '')
      .trim()
      .toLowerCase()
    if (code && item.orderId) {
      const prog = listPatrolRouteProgress(item.orderId)
      const match = (prog.stops || []).find(
        (s) =>
          String(s.deviceCode || '')
            .trim()
            .toLowerCase() === code &&
          (!s.status || s.status === '待执行'),
      )
      if (match?.id) {
        // 扫到该设备：直达本站执行；提交后 redirect 回路线总览
        uni.navigateTo({
          url: `/pages/equipment-task/execute?id=${match.id}&bizType=${encodeURIComponent(
            EQ_BIZ_TYPE.PATROL,
          )}&orderId=${item.orderId}`,
        })
        return
      }
    }
    goPatrolRoute(item)
    return
  }
  if (bizType.value === EQ_BIZ_TYPE.PATROL && item.routeId && item.orderId) {
    goPatrolRoute(item, item.id)
    return
  }
  uni.navigateTo({
    url: `/pages/equipment-task/execute?id=${item.id}&bizType=${encodeURIComponent(bizType.value)}`,
  })
}

watch(bizType, () => {
  clearDeviceFilter()
  syncNavTitle()
})

onLoad((query) => {
  const t = decodeURIComponent(query.bizType || '')
  if (getEqBizTypeMeta(t)) {
    bizType.value = t
  } else {
    bizType.value = EQ_BIZ_TYPE.INSPECTION
  }
  const code = String(query.deviceCode || query.code || '').trim()
  if (code) applyDeviceFilter(code)
  syncNavTitle()
})

onShow(() => loadList())

onPullDownRefresh(() => {
  loadList()
  uni.stopPullDownRefresh()
})
</script>

<style lang="scss" scoped>
.eq-list-page {
  padding: 20rpx 24rpx 48rpx;
}

.search-bar {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 16rpx;
}

.search-input {
  flex: 1;
  min-width: 0;
  height: 72rpx;
  padding: 0 24rpx;
  background: $bg-card;
  border-radius: 12rpx;
  font-size: 28rpx;
}

.scan-btn {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 72rpx;
  background: $bg-card;
  border-radius: 12rpx;
}

.scan-btn--active {
  opacity: 0.75;
}

.scan-icon {
  font-size: 28rpx;
  line-height: 1;
}

.scan-label {
  margin-top: 2rpx;
  font-size: 20rpx;
  color: #1677ff;
}

.device-filter-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
  padding: 12rpx 20rpx;
  background: #e6f4ff;
  border-radius: 12rpx;
}

.chip-text {
  font-size: 26rpx;
  color: #1677ff;
  font-weight: 500;
}

.chip-clear {
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.45);
  padding: 4rpx 8rpx;
}

.tabs {
  white-space: nowrap;
  margin-bottom: 20rpx;
}

.tab {
  display: inline-block;
  padding: 12rpx 28rpx;
  margin-right: 16rpx;
  font-size: 26rpx;
  color: $text-secondary;
  background: $bg-card;
  border-radius: 999rpx;
}

.tab.active {
  color: #1677ff;
  background: #e6f4ff;
  font-weight: 600;
}

.tab-count {
  margin-left: 4rpx;
  font-size: 22rpx;
}

.empty {
  padding: 80rpx 32rpx;
  text-align: center;
}

.empty-title {
  display: block;
  font-size: 30rpx;
  color: rgba(0, 0, 0, 0.65);
  margin-bottom: 12rpx;
}

.empty-tip {
  display: block;
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.35);
  line-height: 1.5;
}

.card {
  background: $bg-card;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.04);
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.doc-no {
  font-size: 30rpx;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.88);
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 10rpx;
  font-size: 26rpx;
}

.label {
  color: rgba(0, 0, 0, 0.45);
  flex-shrink: 0;
}

.val {
  color: rgba(0, 0, 0, 0.88);
  text-align: right;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-foot {
  margin-top: 16rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid #f0f0f0;
  display: flex;
  justify-content: flex-end;
}

.btn-sm {
  margin: 0;
  background: #1677ff;
  color: #fff;
  border-radius: 8rpx;
  font-size: 24rpx;
}
</style>
