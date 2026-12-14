<template>
  <view v-if="record" class="detail-page">
    <!-- 巡检：双 Tab（对齐 WEB） -->
    <view v-if="isPatrolRoute" class="tab-bar">
      <view
        class="tab-item"
        :class="{ active: activeTab === 'overview' }"
        @tap="activeTab = 'overview'"
      >
        概览
      </view>
      <view
        class="tab-item"
        :class="{ active: activeTab === 'route' }"
        @tap="activeTab = 'route'"
      >
        路线执行 ({{ routeStops.length || record.routeStopCount || 0 }})
      </view>
    </view>

    <!-- ===== 概览 / 非巡检详情头 ===== -->
    <template v-if="!isPatrolRoute || activeTab === 'overview'">
      <view class="card">
        <view class="card-head">
          <text class="doc-no">{{ record.orderNo || '—' }}</text>
          <StatusTag :text="record.orderStatus || record.status || '—'" />
        </view>
        <view v-for="row in headerRows" :key="row.label" class="row">
          <text class="label">{{ row.label }}</text>
          <text class="val">{{ row.value }}</text>
        </view>
      </view>

      <!-- 巡检概览：路线 + 站点时间线 -->
      <template v-if="isPatrolRoute">
        <view class="card">
          <text class="section-title">路线信息</text>
          <view class="row">
            <text class="label">路线</text>
            <text class="val">{{ routeMeta.routeName || record.routeName || '—' }}</text>
          </view>
          <view class="row">
            <text class="label">进度</text>
            <text class="val">
              {{ routeMeta.doneCount || 0 }} / {{ routeMeta.stopCount || routeStops.length }} 已巡视
            </text>
          </view>
          <view v-if="routeMeta.remark" class="row">
            <text class="label">备注</text>
            <text class="val">{{ routeMeta.remark }}</text>
          </view>
        </view>

        <view class="card">
          <text class="section-title">站点巡视情况</text>
          <view
            v-for="(stop, idx) in routeStops"
            :key="stop.id"
            class="timeline-item"
            :class="stopTone(stop)"
          >
            <view class="timeline-rail">
              <text class="timeline-dot">{{ stop.routeStopSeq || idx + 1 }}</text>
              <view v-if="idx < routeStops.length - 1" class="timeline-line" />
            </view>
            <view class="timeline-card" @tap="onStopTap(stop)">
              <view class="timeline-head">
                <view class="device-wrap">
                  <text class="device-code">{{ stop.deviceCode || '—' }}</text>
                  <text class="device-name">{{ stop.deviceName || '' }}</text>
                </view>
                <view class="tag-row">
                  <text class="mini-tag" :class="stop.requireCheckItems ? 'blue' : ''">
                    {{ stop.requireCheckItems ? '填表' : '打卡' }}
                  </text>
                  <text class="mini-tag">{{ stop.status || '待执行' }}</text>
                  <text v-if="stop.sheetConclusion" class="mini-tag warn">
                    {{ stop.sheetConclusion }}
                  </text>
                </view>
              </view>
              <view class="timeline-meta">
                <text>执行人：{{ stop.executor || '—' }}</text>
                <text>时间：{{ stop.executedAt || '—' }}</text>
              </view>
              <view v-if="stopAbnormalText(stop)" class="timeline-abn">
                异常项：{{ stopAbnormalText(stop) }}
              </view>
              <view v-if="dispositionText(stop) !== '—'" class="timeline-disp">
                处置：{{ dispositionText(stop) }}
                <text v-if="stop.repairOrderNo"> · {{ stop.repairOrderNo }}</text>
              </view>
              <view v-if="stop.itemSummaries && stop.itemSummaries.length" class="pill-row">
                <view
                  v-for="it in stop.itemSummaries"
                  :key="it.key"
                  class="pill"
                  :class="it.tone"
                >
                  <text>{{ it.name }}</text>
                  <text class="pill-r">{{ it.conclusion }}</text>
                </view>
              </view>
            </view>
          </view>
        </view>
      </template>

      <!-- 点检 / 保养：项目明细在概览 -->
      <view v-else-if="isCheck || isMaintain" class="card">
        <text class="section-title">{{ isMaintain ? '保养项目' : '检查项目' }}</text>
        <view v-if="!(displayItems || []).length" class="empty-inline">暂无项目</view>
        <view v-for="it in displayItems" :key="it.key" class="item-card" :class="it.tone">
          <view class="item-card-head">
            <text class="item-name">{{ it.name }}</text>
            <text class="item-result">{{ it.resultText }}</text>
          </view>
          <text v-if="it.standard" class="item-std">合格标准：{{ it.standard }}</text>
          <view v-if="it.value || it.note" class="item-meta">
            <text v-if="it.value">实测：{{ it.value }}</text>
            <text v-if="it.note">说明：{{ it.note }}</text>
          </view>
        </view>
        <view v-if="record.sheetConclusion" class="conclusion-box">
          <text class="label">点巡结论</text>
          <text class="val">{{ record.sheetConclusion }}</text>
        </view>
        <view v-if="dispositionText(record) !== '—'" class="row">
          <text class="label">异常处置</text>
          <text class="val">{{ dispositionText(record) }}</text>
        </view>
        <view v-if="record.repairOrderNo" class="row">
          <text class="label">维修单</text>
          <text class="val">{{ record.repairOrderNo }}</text>
        </view>
      </view>
    </template>

    <!-- ===== 巡检 · 路线执行：各站检查项明细 ===== -->
    <template v-if="isPatrolRoute && activeTab === 'route'">
      <view v-for="stop in routeStops" :key="`d-${stop.id}`" class="card">
        <view class="card-head">
          <text class="section-title no-margin">
            站点 {{ stop.routeStopSeq || '—' }} · {{ stop.deviceCode }} {{ stop.deviceName }}
          </text>
          <StatusTag :text="stop.status || '—'" />
        </view>
        <view class="tag-row" style="margin-bottom: 12rpx">
          <text class="mini-tag" :class="stop.requireCheckItems ? 'blue' : ''">
            {{ stop.requireCheckItems ? '填表' : '打卡' }}
          </text>
          <text v-if="stop.sheetConclusion" class="mini-tag warn">{{ stop.sheetConclusion }}</text>
        </view>
        <view class="row">
          <text class="label">方案</text>
          <text class="val">{{ stop.standardName || '—' }}</text>
        </view>
        <view class="row">
          <text class="label">执行人</text>
          <text class="val">{{ stop.executor || '—' }}</text>
        </view>
        <view class="row">
          <text class="label">执行时间</text>
          <text class="val">{{ stop.executedAt || '—' }}</text>
        </view>

        <view
          v-if="stop.status && stop.status !== '待执行'"
          class="conclusion-box"
          :class="conclusionTone(stop.sheetConclusion || stop.status)"
        >
          <view class="conclusion-main">
            <text class="conclusion-title">整单结论</text>
            <text class="conclusion-val">{{ stop.sheetConclusion || stop.status }}</text>
          </view>
          <view class="row">
            <text class="label">异常处置</text>
            <text class="val">{{ dispositionText(stop) }}</text>
          </view>
          <view class="row">
            <text class="label">维修单</text>
            <text class="val">{{ stop.repairOrderNo || '—' }}</text>
          </view>
        </view>

        <text class="section-title" style="margin-top: 8rpx">检查项明细</text>
        <view v-if="!stopItems(stop).length" class="empty-inline">
          {{
            stop.requireCheckItems
              ? '暂无检查项'
              : stop.status === '待执行'
                ? '打卡型站点，待执行'
                : '打卡型，无检查项明细'
          }}
        </view>
        <view v-for="it in stopItems(stop)" :key="it.key" class="item-card" :class="it.tone">
          <view class="item-card-head">
            <text class="item-name">{{ it.name }}</text>
            <text class="item-result">{{ it.resultText }}</text>
          </view>
          <text v-if="it.standard" class="item-std">合格标准：{{ it.standard }}</text>
          <view v-if="it.value || it.note" class="item-meta">
            <text v-if="it.value">实测：{{ it.value }}</text>
            <text v-if="it.note">说明：{{ it.note }}</text>
          </view>
        </view>
      </view>
    </template>

    <!-- 维修 -->
    <view v-if="isRepair" class="card">
      <text class="section-title">故障与处理</text>
      <view class="block-text">
        <text class="label">故障描述</text>
        <text class="val-block">{{ record.faultDesc || '—' }}</text>
      </view>
      <view class="block-text">
        <text class="label">处理结果</text>
        <text class="val-block">{{ record.result || '—' }}</text>
      </view>
      <view class="block-text">
        <text class="label">备件消耗</text>
        <text v-if="!spareUsageLines.length" class="val-block">—</text>
        <text v-for="(line, idx) in spareUsageLines" :key="idx" class="val-block">{{ line }}</text>
      </view>
      <view v-if="record.remark" class="block-text">
        <text class="label">备注</text>
        <text class="val-block">{{ record.remark }}</text>
      </view>
    </view>

    <view v-if="canExecute" class="footer">
      <button class="btn-primary" type="primary" @tap="goExecute">
        {{ executeBtnText }}
      </button>
    </view>
  </view>
  <view v-else class="empty">
    <text>任务不存在或无权查看</text>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import {
  EQ_BIZ_TYPE,
  getEqBizTypeMeta,
  getEquipmentTaskById,
  listPatrolRouteProgress,
  isLinePending,
  formatSpareUsageLine,
} from '@/mock/equipmentTask'

const id = ref('')
const bizType = ref(EQ_BIZ_TYPE.INSPECTION)
const record = ref(null)
const activeTab = ref('overview')
const routeMeta = ref({})
const routeStops = ref([])

const isCheck = computed(
  () => bizType.value === EQ_BIZ_TYPE.INSPECTION || bizType.value === EQ_BIZ_TYPE.PATROL,
)
const isMaintain = computed(() => bizType.value === EQ_BIZ_TYPE.MAINTAIN)
const isRepair = computed(() => bizType.value === EQ_BIZ_TYPE.REPAIR)
const spareUsageLines = computed(() => {
  const r = record.value
  if (!r) return []
  if (Array.isArray(r.spareUsages) && r.spareUsages.length) {
    return r.spareUsages.map((u) => formatSpareUsageLine(u))
  }
  const text = String(r.spareParts || '').trim()
  return text ? [text] : []
})
const isPatrolRoute = computed(
  () => bizType.value === EQ_BIZ_TYPE.PATROL && !!record.value?.routeId,
)

const canExecute = computed(() => record.value && isLinePending(record.value, bizType.value))

const executeBtnText = computed(() => {
  if (isRepair.value) return '去处理'
  if (isMaintain.value) return '去保养'
  if (bizType.value === EQ_BIZ_TYPE.PATROL) return '去巡检'
  return '去点检'
})

const headerRows = computed(() => {
  const r = record.value
  if (!r) return []
  if (isRepair.value) {
    return [
      { label: '设备', value: `${r.deviceCode || ''} ${r.deviceName || ''}`.trim() || '—' },
      { label: '来源', value: r.source || '—' },
      { label: '来源单号', value: r.sourceOrderNo || '—' },
      { label: '报修人', value: r.reporter || '—' },
      { label: '维修人', value: r.handler || '待接单' },
      { label: '报修时间', value: r.reportedAt || '—' },
    ]
  }
  const at = r.assignType || 'person'
  let assignText = r.executor || r.orderExecutor || r.assigneeName || '—'
  if (at === 'group') {
    assignText = r.groupName ? `班组：${r.groupName}` : '班组'
  } else if (at === 'device_owner' || at === 'deviceOwner') {
    assignText = r.executor || r.orderExecutor
      ? `设备负责人：${r.executor || r.orderExecutor}`
      : '设备负责人'
  }
  const rows = [
    { label: '计划日期', value: r.planDate || routeMeta.value.planDate || '—' },
    { label: '执行人', value: assignText },
  ]
  if (isPatrolRoute.value) {
    rows.unshift({
      label: '本站设备',
      value: `${r.deviceCode || ''} ${r.deviceName || ''}`.trim() || '—',
    })
    rows.push({ label: '巡检路线', value: r.routeName || routeMeta.value.routeName || '—' })
    rows.push({
      label: '本站',
      value: `${r.routeStopSeq || '—'}/${r.routeStopCount || routeStops.value.length || '—'} · ${
        r.requireCheckItems ? '填表' : '打卡'
      }`,
    })
  } else {
    rows.unshift({
      label: '设备',
      value: `${r.deviceCode || ''} ${r.deviceName || ''}`.trim() || '—',
    })
    if (isMaintain.value) {
      rows.push({ label: '保养类型', value: r.maintainType || '—' })
      rows.push({ label: '方案', value: r.planName || '—' })
    } else {
      rows.push({ label: '方案', value: r.standardName || '—' })
    }
  }
  if (r.executedAt) rows.push({ label: '执行时间', value: r.executedAt })
  if (r.remark) rows.push({ label: '备注', value: r.remark })
  return rows
})

const displayItems = computed(() => {
  const r = record.value
  if (!r) return []
  if (isMaintain.value) {
    return (r.items || []).map((it) => ({
      key: it.id,
      name: it.name,
      standard: it.standard || '',
      resultText: it.done ? '已完成' : '待执行',
      tone: it.done ? 'is-pass' : '',
      value: '',
      note: '',
    }))
  }
  const results = r.results || []
  if (results.length) {
    return results.map((hit, i) => ({
      key: hit.itemId || `r-${i}`,
      name: hit.name || '检查项',
      standard: hit.standard || '',
      resultText: hit.conclusion || (hit.ok === false ? '异常' : '—'),
      tone: conclusionTone(hit.conclusion || (hit.ok === false ? '异常' : '')),
      value: hit.value != null && String(hit.value) !== '' ? String(hit.value) : '',
      note: hit.note || '',
    }))
  }
  return (r.items || []).map((it) => {
    const hit = results.find((x) => x.itemId === it.id)
    return {
      key: it.id,
      name: it.name,
      standard: it.standard || '',
      resultText: hit ? hit.conclusion || '—' : '待执行',
      tone: hit ? conclusionTone(hit.conclusion) : '',
      value: hit?.value != null ? String(hit.value) : '',
      note: hit?.note || '',
    }
  })
})

function conclusionTone(c) {
  if (c === '异常' || String(c || '').startsWith('维修')) return 'is-fail'
  if (c === '待观察') return 'is-watch'
  if (c === '正常' || c === '已完成') return 'is-pass'
  return ''
}

function stopTone(stop) {
  if (stop.status === '异常') return 'is-fail'
  if (stop.status === '待观察') return 'is-watch'
  if (stop.status && stop.status !== '待执行') return 'is-done'
  return 'is-pending'
}

function dispositionText(row) {
  if (!row) return '—'
  if (row.status === '待执行') return '—'
  if (row.markAsWatch || row.disposition === 'watch') return '待观察（不转维修）'
  const parts = []
  if (row.disposition === 'repair' || row.repairOrderNo) parts.push('生成维修工单')
  if (row.affectProduction) parts.push('影响生产')
  if (row.severeAbnormal) parts.push('严重异常')
  if (parts.length) return parts.join('；')
  if (row.status === '待观察') return '待观察（不转维修）'
  if (row.status === '异常') return '异常（未转维修）'
  if (row.status === '已完成') return '无需处置'
  return '—'
}

function stopAbnormalText(stop) {
  const list = (stop.results || []).filter(
    (r) => r.conclusion === '异常' || r.conclusion === '待观察',
  )
  return list.map((r) => r.name).join('、')
}

function stopItems(stop) {
  const results = stop.results || []
  if (results.length) {
    return results.map((hit, i) => ({
      key: hit.itemId || `s-${stop.id}-${i}`,
      name: hit.name || '检查项',
      standard: hit.standard || '',
      resultText: hit.conclusion || '—',
      tone: conclusionTone(hit.conclusion),
      value: hit.value != null && String(hit.value) !== '' ? String(hit.value) : '',
      note: hit.note || '',
    }))
  }
  if (!stop.requireCheckItems) return []
  // 待执行填表站：无结果时不编造
  return []
}

function enrichStopSummaries(stops) {
  return (stops || []).map((s) => {
    const itemSummaries = (s.results || [])
      .filter((r) => r.conclusion)
      .map((r, i) => ({
        key: r.itemId || `p-${i}`,
        name: r.name,
        conclusion: r.conclusion,
        tone: conclusionTone(r.conclusion),
      }))
    return { ...s, itemSummaries }
  })
}

function load() {
  const row = getEquipmentTaskById(bizType.value, id.value)
  record.value = row
  const meta = getEqBizTypeMeta(bizType.value)
  uni.setNavigationBarTitle({
    title: meta ? `${meta.title}详情` : '任务详情',
  })
  if (row?.orderId && bizType.value === EQ_BIZ_TYPE.PATROL && row.routeId) {
    const prog = listPatrolRouteProgress(row.orderId, row.id)
    routeMeta.value = prog
    routeStops.value = enrichStopSummaries(prog.stops || [])
  } else {
    routeMeta.value = {}
    routeStops.value = []
  }
}

function onStopTap(stop) {
  if (!stop?.id || stop.id === id.value) {
    activeTab.value = 'route'
    return
  }
  id.value = stop.id
  activeTab.value = 'route'
  load()
}

function goExecute() {
  const r = record.value
  if (bizType.value === EQ_BIZ_TYPE.PATROL && r?.routeId && r?.orderId) {
    uni.navigateTo({
      url: `/pages/equipment-task/patrol-route?orderId=${r.orderId}&lineId=${r.id || ''}`,
    })
    return
  }
  uni.navigateTo({
    url: `/pages/equipment-task/execute?id=${id.value}&bizType=${encodeURIComponent(bizType.value)}`,
  })
}

onLoad((query) => {
  id.value = query.id || ''
  const t = decodeURIComponent(query.bizType || '')
  bizType.value = getEqBizTypeMeta(t) ? t : EQ_BIZ_TYPE.INSPECTION
  activeTab.value = 'overview'
})

onShow(() => load())
</script>

<style lang="scss" scoped>
.detail-page {
  padding: 20rpx 24rpx 140rpx;
}

.tab-bar {
  display: flex;
  gap: 8rpx;
  padding: 8rpx;
  margin-bottom: 16rpx;
  background: rgba(22, 119, 255, 0.08);
  border: 1rpx solid rgba(22, 119, 255, 0.35);
  border-radius: 16rpx;
}

.tab-item {
  flex: 1;
  text-align: center;
  padding: 12rpx 8rpx;
  font-size: 26rpx;
  color: #1677ff;
  border-radius: 12rpx;
}

.tab-item.active {
  background: #1677ff;
  color: #fff;
  font-weight: 600;
}

.card {
  background: $bg-card;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16rpx;
  gap: 12rpx;
}

.doc-no {
  font-size: 32rpx;
  font-weight: 600;
}

.section-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 16rpx;
}

.section-title.no-margin {
  margin-bottom: 0;
  font-size: 28rpx;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 12rpx;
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
}

.timeline-item {
  display: flex;
  gap: 16rpx;
  min-height: 120rpx;
}

.timeline-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 44rpx;
  flex-shrink: 0;
}

.timeline-dot {
  width: 44rpx;
  height: 44rpx;
  line-height: 44rpx;
  text-align: center;
  border-radius: 50%;
  font-size: 22rpx;
  font-weight: 600;
  color: #1677ff;
  background: #e6f4ff;
  border: 1rpx solid #91caff;
}

.timeline-item.is-done .timeline-dot {
  color: #389e0d;
  background: #f6ffed;
  border-color: #b7eb8f;
}

.timeline-item.is-fail .timeline-dot {
  color: #cf1322;
  background: #fff2f0;
  border-color: #ffa39e;
}

.timeline-item.is-watch .timeline-dot {
  color: #d48806;
  background: #fffbe6;
  border-color: #ffe58f;
}

.timeline-line {
  flex: 1;
  width: 4rpx;
  min-height: 24rpx;
  margin: 6rpx 0;
  background: #e5e6eb;
}

.timeline-card {
  flex: 1;
  min-width: 0;
  margin-bottom: 16rpx;
  padding: 16rpx;
  background: #fafbfc;
  border: 1rpx solid #f0f0f0;
  border-radius: 12rpx;
}

.timeline-item.is-fail .timeline-card {
  background: #fff2f0;
  border-color: #ffa39e;
}

.timeline-item.is-watch .timeline-card {
  background: #fffbe6;
  border-color: #ffe58f;
}

.timeline-item.is-done .timeline-card {
  background: #f6ffed;
  border-color: #b7eb8f;
}

.timeline-head {
  display: flex;
  justify-content: space-between;
  gap: 12rpx;
  align-items: flex-start;
}

.device-code {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.88);
}

.device-name {
  display: block;
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.55);
  margin-top: 4rpx;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  justify-content: flex-end;
}

.mini-tag {
  font-size: 20rpx;
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  background: #f5f5f5;
  color: rgba(0, 0, 0, 0.65);
}

.mini-tag.blue {
  background: #e6f4ff;
  color: #1677ff;
}

.mini-tag.warn {
  background: #fff2f0;
  color: #cf1322;
}

.timeline-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx 20rpx;
  margin-top: 10rpx;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.45);
}

.timeline-abn,
.timeline-disp {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.88);
}

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 12rpx;
}

.pill {
  display: inline-flex;
  gap: 8rpx;
  align-items: center;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  background: #f5f5f5;
  border: 1rpx solid #f0f0f0;
}

.pill.is-pass {
  background: #f6ffed;
  border-color: #b7eb8f;
}

.pill.is-fail {
  background: #fff2f0;
  border-color: #ffa39e;
}

.pill.is-watch {
  background: #fffbe6;
  border-color: #ffe58f;
}

.pill-r {
  color: rgba(0, 0, 0, 0.45);
}

.item-card {
  padding: 16rpx;
  margin-bottom: 12rpx;
  border-radius: 12rpx;
  background: #fafbfc;
  border: 1rpx solid #f0f0f0;
}

.item-card.is-pass {
  background: #f6ffed;
  border-color: #b7eb8f;
}

.item-card.is-fail {
  background: #fff2f0;
  border-color: #ffa39e;
}

.item-card.is-watch {
  background: #fffbe6;
  border-color: #ffe58f;
}

.item-card-head {
  display: flex;
  justify-content: space-between;
  gap: 12rpx;
}

.item-name {
  font-size: 28rpx;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.88);
}

.item-std {
  display: block;
  margin-top: 6rpx;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.45);
}

.item-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx 16rpx;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.88);
}

.item-result {
  font-size: 24rpx;
  color: #1677ff;
  flex-shrink: 0;
}

.conclusion-box {
  margin-top: 12rpx;
  padding: 16rpx;
  border-radius: 12rpx;
  background: #fafbfc;
  border: 1rpx solid #e5e6eb;
}

.conclusion-box.is-pass {
  background: #f6ffed;
  border-color: #b7eb8f;
}

.conclusion-box.is-fail {
  background: #fff2f0;
  border-color: #ffa39e;
}

.conclusion-box.is-watch {
  background: #fffbe6;
  border-color: #ffe58f;
}

.conclusion-main {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 8rpx;
}

.conclusion-title {
  font-size: 26rpx;
  font-weight: 600;
}

.conclusion-val {
  font-size: 26rpx;
  color: #1677ff;
  font-weight: 600;
}

.block-text {
  margin-bottom: 16rpx;
}

.val-block {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  color: rgba(0, 0, 0, 0.88);
  line-height: 1.5;
}

.empty-inline {
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.35);
  margin-bottom: 8rpx;
}

.empty {
  padding: 120rpx 40rpx;
  text-align: center;
  color: rgba(0, 0, 0, 0.45);
}

.footer {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #fff;
  box-shadow: 0 -4rpx 16rpx rgba(0, 0, 0, 0.06);
}

.btn-primary {
  background: #1677ff;
  color: #fff;
  border-radius: 12rpx;
}
</style>
