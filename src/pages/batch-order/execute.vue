<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <view class="card-head">
        <text class="title">{{ step.stepNo }}. {{ step.name }}</text>
        <view class="head-tags">
          <StatusTag v-if="confirmed" text="已确认" />
          <StatusTag :text="gateText" />
        </view>
      </view>
      <text class="hint">{{ order.batchNo }} · {{ order.productName }}<text v-if="order.formulaName"> · {{ order.formulaName }} · 第 {{ order.campaignSeq || 1 }} 槽</text> · {{ order.workCenter || '—' }}</text>
      <text class="hint">执行岗位：{{ positionText }}</text>
      <text v-if="!operable && !confirmed" class="warn">非本岗阶段，仅可查看</text>
      <view v-if="confirmed" class="confirmed-banner">
        <text class="confirmed-title">本步已确认</text>
        <text class="confirmed-meta">{{ confirmInfo.operator || '—' }} · {{ confirmInfo.at || '—' }}</text>
        <text v-if="confirmInfo.equipmentName" class="confirmed-meta">执行设备 {{ confirmInfo.equipmentName }}</text>
        <text class="confirmed-meta">过程实绩已锁定。投料和产出在整单完成前仍可继续。</text>
      </view>
    </view>

    <view v-if="(step.targets || []).length" class="card">
      <view class="section-head">
        <text class="section">配方参数要求</text>
        <button v-if="operable && !confirmed" class="btn-sm" size="mini" @tap="goParam">实绩录入</button>
      </view>
      <view v-for="target in step.targets" :key="target.key" class="readonly-row">
        <text class="readonly-label">{{ target.name }}</text>
        <text class="readonly-val">
          设定 {{ target.setValue }} {{ target.unit }}（{{ target.min }}~{{ target.max }}）
        </text>
      </view>
      <view v-if="paramRounds.length" class="history">
        <view v-for="round in paramRounds" :key="round.round" class="param-round">
          <text class="param-round-title">第 {{ round.round }} 轮 · {{ round.at || '—' }}</text>
          <text
            v-for="row in round.rows"
            :key="row.key"
            class="record"
            :class="{ over: row.over }"
          >
            {{ row.name }} {{ row.value }}{{ row.unit }} {{ row.over ? '超限' : '限内' }}
            <text v-if="round.operator"> · {{ round.operator }}</text>
          </text>
        </view>
      </view>
      <text v-else-if="operable && !confirmed" class="hint">还没有实绩，可多次录入</text>
    </view>

    <!-- 本步无计划/计划外投料行时不展示整块，避免空卡片 -->
    <view v-if="feedLines.length" class="card">
      <text class="section">本步投料</text>
      <view v-for="line in feedLines" :key="line.id" class="line">
        <view class="step-head">
          <view class="line-title">
            <text class="line-name">{{ line.itemName }}</text>
            <text v-if="line.unplanned" class="line-mode extra" :class="line.extraKind || 'master'">
              {{ line.extraKind === 'other_step' ? '其他阶段' : '库存物料' }}
            </text>
            <text v-else class="line-mode">{{ modeText(line) }}</text>
          </view>
          <text class="feed-state" :class="{ done: linePosted(line) }">
            {{ linePosted(line) ? '已投' : '未投' }}
          </text>
        </view>
        <text class="hint">{{ line.unplanned ? '计划外物料，无配方参考量' : `参考量 ${refText(line)}` }}</text>
        <text class="hint">累计实加 {{ linePostedTotal(line) }}</text>
        <view v-if="linePostings(line).length" class="feed-log">
          <view class="feed-log-head" @tap="toggleFeedLog(line.id)">
            <text class="feed-log-title">过账记录（{{ linePostings(line).length }}）</text>
            <text class="feed-log-toggle">{{ isFeedLogOpen(line.id) ? '收起 ▴' : '展开 ▾' }}</text>
          </view>
          <view v-if="isFeedLogOpen(line.id)" class="feed-log-list">
            <view v-for="row in linePostings(line)" :key="row.id" class="feed-log-item">
              <text class="feed-log-main">#{{ row.seq }} {{ row.qtyText }} · {{ row.batchNo }}</text>
              <text class="feed-log-meta">
                {{ row.at }} · {{ row.sourceLabel }} · {{ row.deductLabel }}
                <text v-if="row.locationText !== '—'"> · {{ row.locationText }}</text>
              </text>
              <view v-if="patchingFeedId === row.id" class="patch-row">
                <input v-model="patchContent" class="patch-input" type="digit" placeholder="有效含量 %" />
                <text class="assay-doc-link" @tap="saveFeedPatch(row)">保存</text>
                <text class="patch-cancel" @tap="cancelContentPatch">取消</text>
              </view>
              <text v-else class="feed-log-meta">
                含量 {{ row.contentText }}
                <text v-if="row.operator"> · {{ row.operator }}</text>
                <text v-if="canPatchFeed(row)" class="assay-doc-link" @tap="startFeedPatch(row)"> 补含量</text>
              </text>
            </view>
          </view>
        </view>
        <view v-if="canFeed" class="actions">
          <button
            v-if="line.unplanned"
            class="btn-sm danger"
            size="mini"
            @tap="askRemoveUnplanned(line)"
          >
            删除
          </button>
          <button class="btn-sm" size="mini" @tap="goFeed(line)">
            {{ linePosted(line) ? '再投' : '投料' }}
          </button>
        </view>
      </view>

      <view v-if="canFeed" class="unplanned-row">
        <text class="unplanned-link" @tap="goUnplanned">+ 计划外投料</text>
        <text class="unplanned-tip">先选料回本步，再点投料</text>
      </view>
    </view>

    <view v-if="assaySchemes.length" class="card">
      <text class="section">过程化验</text>
      <view v-for="scheme in assaySchemes" :key="scheme.id" class="assay-row">
        <view class="assay-main">
          <view class="assay-name-row">
            <text class="assay-name">{{ scheme.name }}</text>
            <StatusTag :text="scheme.hardGate ? '硬门禁' : '只记录'" />
          </view>
          <view
            v-for="group in schemeItemGroups(scheme)"
            :key="group.key"
            class="assay-item-block"
          >
            <view class="assay-item-head">
              <text class="assay-item-label">{{ group.label || '—' }}</text>
              <button
                v-if="!confirmed && operable && group.canStart"
                class="btn-sm"
                size="mini"
                @tap="goAssay(scheme, group.itemId)"
              >
                {{ group.actionText }}
              </button>
            </view>
            <view v-if="group.records.length" class="assay-sheets">
              <view
                v-for="record in group.records"
                :key="record.id"
                class="assay-sheet"
                @tap="openAssayRecord(scheme, record)"
              >
                <view class="assay-doc">
                  <view class="assay-doc-head">
                    <text class="assay-doc-no">{{ record.qcNo }}</text>
                    <text
                      v-if="record.qcResult"
                      class="assay-doc-result"
                      :class="resultTone(record.qcResult)"
                    >
                      {{ record.qcResult }}
                    </text>
                    <StatusTag v-else :text="record.qcStatus || '进行中'" />
                  </view>
                  <text v-if="record.qcStatus === '已完成'" class="assay-doc-meta">
                    质检人 {{ record.inspector || record.operator || '—' }} · 质检时间 {{ record.inspectedAt || '—' }}
                  </text>
                </view>
                <text class="assay-doc-link">查看</text>
              </view>
            </view>
            <text v-else class="assay-meta">尚未发起</text>
          </view>
        </view>
      </view>
    </view>

    <view v-if="step.outputs.length" class="card">
      <text class="section">本步产出</text>
      <view v-for="output in step.outputs" :key="output.id" class="line">
        <view class="step-head">
          <view class="line-title">
            <text class="line-name">{{ output.itemName }}</text>
            <text class="line-mode">{{ outputRoleText(output.role) }}</text>
          </view>
          <text class="feed-state" :class="{ done: outputPostings(output).length }">
            {{ outputPostings(output).length ? '已登记' : '未登记' }}
          </text>
        </view>
        <text class="hint">
          预期 {{ outputExpectText(output) }}
          <text v-if="output.destination"> · 计划 {{ output.destination }}</text>
        </text>
        <text v-if="downstreamHint(output)" class="hint">{{ downstreamHint(output) }}</text>
        <text v-if="spawnableCount(output)" class="posted-total">可开下游 {{ spawnableCount(output) }} 笔</text>
        <text class="posted-total">累计已产 {{ outputPostedTotal(output) }}</text>
        <view v-if="outputPostings(output).length" class="feed-log">
          <view class="feed-log-head" @tap="toggleOutputLog(output.id)">
            <text class="feed-log-title">过账记录（{{ outputPostings(output).length }}）</text>
            <text class="feed-log-toggle">{{ isOutputLogOpen(output.id) ? '收起 ▴' : '展开 ▾' }}</text>
          </view>
          <view v-if="isOutputLogOpen(output.id)" class="feed-log-list">
            <view v-for="(row, index) in outputPostings(output)" :key="row.batchId || index" class="feed-log-item">
              <text class="feed-log-main">#{{ index + 1 }} {{ row.qty }} {{ output.unit || '' }} · {{ row.batchNo }}</text>
              <text class="feed-log-meta">
                {{ row.at || '—' }} · {{ outputWayText(row) }}
                <text v-if="row.locationName"> · {{ row.locationName }}</text>
              </text>
              <view v-if="patchingId === row.batchId" class="patch-row">
                <input v-model="patchContent" class="patch-input" type="digit" placeholder="有效含量 %" />
                <text class="assay-doc-link" @tap="saveOutputPatch(row)">保存</text>
                <text class="patch-cancel" @tap="cancelContentPatch">取消</text>
              </view>
              <text v-else class="feed-log-meta">
                含量 {{ outputContentText(row) }}
                <text v-if="row.operator"> · {{ row.operator }}</text>
                <text v-if="row.branchBatchNo"> · 下游 {{ row.branchBatchNo }}</text>
                <text v-if="canPatchOutput(row)" class="assay-doc-link" @tap="startOutputPatch(row)"> 补含量</text>
              </text>
            </view>
          </view>
        </view>
        <view v-if="operable && order.status === 'running'" class="actions">
          <button
            v-if="!order.productionRouteId && output.downstreamSpawnEnabled && outputPostings(output).length"
            class="btn-sm"
            size="mini"
            @tap="goSpawn(output)"
          >
            开下游
          </button>
          <button class="btn-sm" size="mini" @tap="goOutput(output)">
            {{ outputPostings(output).length ? '再登记' : '登记' }}
          </button>
        </view>
      </view>
    </view>

    <view v-if="outputAssayGroups.length" class="card">
      <text class="section">产出化验</text>
      <text class="hint">登记产出时勾选发起。这里只看结果，点开进入质检单详情。</text>
      <view v-for="group in outputAssayGroups" :key="group.key" class="assay-row">
        <view class="assay-main">
          <view class="assay-name-row">
            <text class="assay-name">{{ group.name }}</text>
            <StatusTag :text="group.hardGate ? '硬门禁' : '只记录'" />
          </view>
          <text class="assay-meta">
            成品检 ·
            <text :style="{ color: statusColor(group.statusText) }">{{ group.statusText }}</text>
          </text>
          <view class="assay-sheets">
            <view
              v-for="sheet in group.sheets"
              :key="sheet.qcTaskId || sheet.qcNo"
              class="assay-sheet"
              @tap="openOutputQc(sheet)"
            >
              <view class="assay-doc">
                <view class="assay-doc-head">
                  <text class="assay-doc-no">{{ sheet.qcNo || '产出化验' }}</text>
                  <text
                    v-if="sheet.qcResult"
                    class="assay-doc-result"
                    :class="resultTone(sheet.qcResult)"
                  >
                    {{ sheet.qcResult }}
                  </text>
                  <StatusTag v-else :text="sheet.qcStatus || '待质检'" />
                </view>
                <text v-if="sheet.qcStatus === '已完成'" class="assay-doc-meta">
                  质检人 {{ sheet.inspector || '—' }} · 质检时间 {{ sheet.inspectedAt || '—' }}
                </text>
              </view>
              <text class="assay-doc-link">查看</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view v-if="stepSpawned.length" class="card">
      <text class="section">本步下游指令</text>
      <view
        v-for="item in stepSpawned"
        :key="item.id"
        class="child-card"
        @tap="openDownstream(item.id)"
      >
        <view class="step-head">
          <text class="line-name">{{ item.batchNo }}</text>
          <text class="feed-state done">{{ item.statusText }}</text>
        </view>
        <text class="hint">{{ item.productName }} · {{ item.qtyText }}</text>
        <text class="hint">{{ item.formulaName }} · 来自 {{ item.fromText }}</text>
        <text class="assay-doc-link">查看这条指令</text>
      </view>
    </view>

    <view v-if="operable && !confirmed" class="card confirm-entry">
      <text class="section">本步收尾</text>
      <text class="hint">{{ confirmEntryHint }}</text>
      <button class="btn outline-block" @tap="goConfirmPage">去确认本步…</button>
    </view>
  </view>
  <view v-else class="page">
    <view class="empty">{{ loadError || '未找到步骤，请返回列表重进' }}</view>
  </view>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import StatusTag from '@/components/StatusTag.vue'
import { statusColor } from '@/utils/nav'
import { getOrder, getVisibleOrder, isBatchStepSequential, patchFeedContent, patchOutputContent, postedSpawnState, removeUnplannedFeedLine, resolveFeedSourceForItem } from '@/store/batchOrderStore'
import { getQcById } from '@/utils/qcTaskBridge'
import {
  ORDER_STATUS_LABEL,
  gateLabel,
  getStepQcRecords,
  isStepConfirmed,
  OUTPUT_DISPOSITION_LABEL,
  latestRecordForScheme,
  latestRecordForSchemeItem,
  listFeedPostings,
  outputExpectedQty,
  pendingRecordForScheme,
  referenceText,
  round3,
  stepConfirmErrors,
} from '@/utils/batchExecution'
import { canOperateStep, orderVisibleToUser, stepPositionNames } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import { stepAssaySchemes } from '@/utils/qcProcessConfig'
import {
  assayItemCandidatesForStep,
  assayItemLabel,
  recordAssayItemKey,
} from '@/utils/processDefaultOutputs'

const orderId = ref('')
const stepNo = ref(1)
const order = ref(null)
const loadError = ref('')
const user = ref(getUser())
const feedLogOpenMap = reactive({})
const outputLogOpenMap = reactive({})
const patchingId = ref('')
const patchingFeedId = ref('')
const patchContent = ref('')

const step = computed(
  () =>
    order.value?.steps?.find((row) => Number(row.stepNo) === Number(stepNo.value)) || null,
)
const operable = computed(() =>
  Boolean(
    order.value &&
      step.value &&
      orderVisibleToUser(order.value, user.value) &&
      canOperateStep(step.value, user.value),
  ),
)
const positionText = computed(() => {
  const names = stepPositionNames(step.value)
  return names.length ? names.join('、') : '未指定岗位'
})
const confirmed = computed(() => (order.value && step.value ? isStepConfirmed(order.value, step.value.stepNo) : false))
const canFeed = computed(() => operable.value && order.value?.status === 'running')
const confirmInfo = computed(
  () => order.value?.confirmedSteps?.find((row) => row.stepNo === Number(stepNo.value)) || {},
)
const gateText = computed(() => (step.value ? gateLabel(step.value.releaseMode) : ''))
const feedLines = computed(() =>
  (order.value?.feedLines || []).filter((line) => Number(line.stepNo) === Number(stepNo.value)),
)
const assaySchemes = computed(() => stepAssaySchemes(step.value))
const paramHistory = computed(() =>
  (order.value?.paramActuals || []).filter((row) => row.stepNo === Number(stepNo.value)),
)
const paramRounds = computed(() => {
  const grouped = new Map()
  paramHistory.value.forEach((row) => {
    const roundNo = Number(row.round) || 1
    if (!grouped.has(roundNo)) {
      grouped.set(roundNo, { round: roundNo, at: row.at || '', operator: row.operator || '', rows: [] })
    }
    grouped.get(roundNo).rows.push(row)
  })
  return [...grouped.values()].sort((a, b) => a.round - b.round)
})
const workBlockers = computed(() => {
  if (!order.value || !step.value || confirmed.value) return []
  return stepConfirmErrors(order.value, step.value, { sequential: isBatchStepSequential() }).filter(
    (msg) => !String(msg).startsWith('请记录'),
  )
})
const confirmEntryHint = computed(() => {
  if (workBlockers.value.length) return `还有未完成项：${workBlockers.value[0]}。可先点进去查看。`
  return '进入确认页填写批记录。确认后不能再记过程实绩。'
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
  user.value = getUser()
  reload()
})

function reload() {
  loadError.value = ''
  try {
    const visible = getVisibleOrder(orderId.value, user.value)
    const next = visible || getOrder(orderId.value)
    // 过账是原地改库存对象。引用不变时返回本页不会触发重绘。
    order.value = next ? JSON.parse(JSON.stringify(next)) : null
    if (!order.value) {
      loadError.value = `未找到指令 ${orderId.value || '—'}`
      return
    }
    if (!step.value) {
      loadError.value = `指令 ${order.value.batchNo || orderId.value} 没有第 ${stepNo.value} 步`
    }
  } catch (error) {
    order.value = null
    loadError.value = error?.message || '加载执行页失败'
  }
}

function assertOperable() {
  if (!operable.value) throw new Error('非本岗阶段，不可操作')
}

function linePosted(line) {
  return (order.value?.feeds || []).some((feed) => feed.lineId === line.id && feed.stepNo === line.stepNo)
}

function schemeLatest(scheme) {
  return latestRecordForScheme(order.value, stepNo.value, scheme.id)
}

/** 生产岗只发起检单；录入在质检任务模块（化验员） */
function schemeHasLaunch(scheme) {
  return Boolean(schemeLatest(scheme)?.taskId)
}

function canStartAssayItem(scheme, itemId) {
  if (!itemId) return false
  if (scheme.hardGate && schemeHasLaunch(scheme)) return false
  if (pendingRecordForScheme(order.value, stepNo.value, scheme.id, itemId)) return false
  const last = latestRecordForSchemeItem(order.value, stepNo.value, scheme.id, itemId)
  if (!last) return true
  if (last.qcStatus !== '已完成') return false
  return scheme.allowMultiple !== false
}

function schemeItemGroups(scheme) {
  const candidates = assayItemCandidatesForStep(step.value, order.value, scheme)
  const records = schemeRecords(scheme)
  if (!candidates.length) {
    return [
      {
        key: `${scheme.id}::_`,
        itemId: '',
        label: '—',
        records,
        canStart: false,
        actionText: '发起',
      },
    ]
  }
  const used = new Set()
  const groups = candidates.map((cand) => {
    const itemRecords = records.filter((record) => {
      const task = record.taskId ? getQcById(record.taskId) : null
      const key = recordAssayItemKey(record, task)
      const hit =
        key === cand.itemId ||
        Boolean(cand.itemCode && key === cand.itemCode) ||
        (!key && candidates.length === 1)
      if (hit) used.add(record.id || record.taskId || record.qcNo)
      return hit
    })
    const last = latestRecordForSchemeItem(order.value, stepNo.value, scheme.id, cand.itemId)
    return {
      key: `${scheme.id}::${cand.itemId}`,
      itemId: cand.itemId,
      label: assayItemLabel(cand),
      records: itemRecords,
      canStart: canStartAssayItem(scheme, cand.itemId),
      actionText: last ? '再发起' : '发起',
    }
  })
  const leftover = records.filter((record) => !used.has(record.id || record.taskId || record.qcNo))
  if (leftover.length && groups[0]) groups[0].records = [...groups[0].records, ...leftover]
  return groups
}

function resultTone(text) {
  const value = String(text || '')
  if (value.includes('不合格') || value.includes('不通过')) return 'tone-fail'
  if (value.includes('让步') || value.includes('部分')) return 'tone-warn'
  if (value.includes('合格') || value.includes('通过')) return 'tone-pass'
  return ''
}

function schemeRecords(scheme) {
  return getStepQcRecords(order.value, stepNo.value)
    .filter((row) => String(row.schemeId || '') === String(scheme.id))
    .slice()
    .reverse()
}

function openAssayRecord(scheme, record) {
  if (!record?.taskId) {
    uni.showToast({ title: '检单不存在', icon: 'none' })
    return
  }
  // 批次侧只读查看；录入在质检任务模块
  const scope = encodeURIComponent('生产过程检')
  uni.navigateTo({
    url: `/pages/qc-task/detail?id=${record.taskId}&bizScope=${scope}&from=batch`,
  })
}

function refText(line) {
  return referenceText(line, order.value)
}

function linePostings(line) {
  return listFeedPostings(order.value, { stepNo: stepNo.value, lineId: line.id })
}

function linePostedTotal(line) {
  const rows = linePostings(line)
  if (!rows.length) return `0 ${line.unit || ''}`
  const total = round3(rows.reduce((sum, row) => sum + Number(row.actualQty || 0), 0))
  return `${total} ${line.unit || ''}`
}

function isFeedLogOpen(lineId) {
  return feedLogOpenMap[lineId] !== false
}

function toggleFeedLog(lineId) {
  feedLogOpenMap[lineId] = !isFeedLogOpen(lineId)
}

function modeText(line) {
  return { qty: '固定量', ratio: '配比', content: '按含量', assay: '化验公式' }[line.calcMode] || ''
}

const stepSpawned = computed(() => {
  const rows = []
  ;(order.value?.outputsPosted || [])
    .filter((row) => Number(row.stepNo) === Number(stepNo.value))
    .forEach((row) => {
      const allocations = Array.isArray(row.downstreamAllocations) && row.downstreamAllocations.length
        ? row.downstreamAllocations
        : row.branchOrderId
          ? [{ orderId: row.branchOrderId, batchNo: row.branchBatchNo, qty: row.qty }]
          : []
      allocations.forEach((item) => {
        const child = getOrder(item.orderId)
        rows.push({
          id: item.orderId,
          batchNo: child?.batchNo || item.batchNo || '—',
          statusText: ORDER_STATUS_LABEL[child?.status] || '待下发',
          productName: child?.productName || '—',
          qtyText: child?.qty != null ? `${child.qty} ${child.unit || ''}`.trim() : `${item.qty || row.qty} ${row.unit || ''}`.trim(),
          formulaName: child?.formulaName || row.branchFormulaName || '—',
          fromText: `${row.itemName || '产出'} · ${row.batchNo || '—'}`,
        })
      })
    })
  return rows
})

function openDownstream(id) {
  if (!id) return
  uni.navigateTo({ url: `/pages/batch-order/detail?id=${id}` })
}

function downstreamHint(output) {
  if (order.value?.productionRouteId) return ''
  const ids = output?.downstreamFormulaIds || []
  if (!output?.downstreamSpawnEnabled || !ids.length) return ''
  return '去向为废弃的不能开。其余在「开下游」里单笔或合并开。'
}

function spawnableCount(output) {
  return outputPostings(output).filter((row) => postedSpawnState(order.value, row).canSpawn).length
}

function goSpawn(output) {
  uni.navigateTo({
    url: `/pages/batch-order/spawn?id=${orderId.value}&stepNo=${stepNo.value}&outputId=${output.id}`,
  })
}

function outputRoleText(role) {
  return { main: '主产品', co: '联产品', by: '副产品', recycle: '回收料', waste: '废弃物' }[role] || '产出'
}

function outputExpectText(output) {
  const qty = outputExpectedQty(output, order.value)
  if (qty == null) return '待确认数量'
  return `${qty} ${output.unit || ''}`
}

function outputPostings(output) {
  return (order.value?.outputsPosted || []).filter(
    (row) => row.outputId === output.id && Number(row.stepNo) === Number(stepNo.value),
  )
}

function outputPostedTotal(output) {
  const rows = outputPostings(output)
  const total = round3(rows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0))
  return `${total} ${output.unit || ''}`
}

function isOutputLogOpen(outputId) {
  return outputLogOpenMap[outputId] !== false
}

function toggleOutputLog(outputId) {
  outputLogOpenMap[outputId] = !isOutputLogOpen(outputId)
}

function outputWayText(row) {
  return OUTPUT_DISPOSITION_LABEL[row.disposition] || '已登记'
}

function outputContentText(row) {
  if (row.contentPending || row.contentUsed == null || row.contentUsed === '') return '待补'
  return `${row.contentUsed}%`
}

function canPatchOutput(row) {
  const filled = row.contentUsed != null && row.contentUsed !== '' && Number(row.contentUsed) > 0
  return !filled && operable.value && order.value?.status === 'running'
}

function canPatchFeed(row) {
  const filled = row.contentUsed != null && row.contentUsed !== '' && Number(row.contentUsed) > 0
  return !filled && operable.value && order.value?.status === 'running'
}

function cancelContentPatch() {
  patchingId.value = ''
  patchingFeedId.value = ''
  patchContent.value = ''
}

function startFeedPatch(row) {
  cancelContentPatch()
  patchingFeedId.value = row.id
}

function saveFeedPatch(row) {
  try {
    assertOperable()
    patchFeedContent(orderId.value, { feedId: row.id, content: patchContent.value })
    cancelContentPatch()
    reload()
    uni.showToast({ title: '含量已补录', icon: 'success' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

function startOutputPatch(row) {
  cancelContentPatch()
  patchingId.value = row.batchId
}

function saveOutputPatch(row) {
  try {
    assertOperable()
    patchOutputContent(orderId.value, { batchId: row.batchId, content: patchContent.value })
    cancelContentPatch()
    reload()
    uni.showToast({ title: '含量已补录', icon: 'success' })
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  }
}

const outputAssayGroups = computed(() => {
  const records = (order.value?.outputQcRecords || []).filter(
    (row) => Number(row.stepNo) === Number(stepNo.value) && (row.taskId || row.qcNo),
  )
  const groups = []
  records.forEach((row) => {
    const key = `${row.role || ''}|${row.itemId || row.taskId}`
    let group = groups.find((item) => item.key === key)
    if (!group) {
      const output = (step.value?.outputs || []).find(
        (item) => item.itemId === row.itemId && (!row.role || item.role === row.role),
      )
      const role = outputRoleText(output?.role || row.role)
      group = {
        key,
        name: output?.itemName ? `${role} · ${output.itemName}` : '产出化验',
        hardGate: row.hardGate !== false,
        sheets: [],
      }
      groups.push(group)
    }
    const task = row.taskId ? getQcById(row.taskId) : null
    group.sheets.push({
      qcTaskId: row.taskId,
      qcNo: task?.qcNo || row.qcNo,
      qcStatus: task?.qcStatus || row.qcStatus || '待质检',
      qcResult: task?.qcResult || row.qcResult || '',
      inspector: task?.inspector || '',
      inspectedAt: task?.inspectedAt || '',
    })
  })
  return groups.map((group) => {
    const latest = group.sheets[group.sheets.length - 1]
    return {
      ...group,
      statusText: latest?.qcResult || latest?.qcStatus || '待质检',
    }
  })
})

function openOutputQc(row) {
  const taskId = row.qcTaskId
  if (!taskId) {
    uni.showToast({ title: '化验单不存在', icon: 'none' })
    return
  }
  const task = getQcById(taskId)
  const scope = encodeURIComponent(task?.bizScope || '成品检')
  uni.navigateTo({ url: `/pages/qc-task/detail?id=${taskId}&bizScope=${scope}&from=batch` })
}

function goAssay(scheme, itemId) {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  if (scheme.hardGate && schemeHasLaunch(scheme)) {
    uni.showToast({ title: '硬门禁仅可发起一次', icon: 'none' })
    return
  }
  if (!canStartAssayItem(scheme, itemId)) {
    uni.showToast({ title: '当前不可再发起', icon: 'none' })
    return
  }
  // 生产岗：只填取样位置并发起该物料检单，不进入录入
  uni.navigateTo({
    url: `/pages/batch-order/assay?id=${orderId.value}&stepNo=${stepNo.value}&schemeId=${scheme.id}&itemId=${encodeURIComponent(itemId || '')}`,
  })
}

function goFeed(line) {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  // 无可投批次也进投料页，由投料页空态提示；不在执行页拦截
  const source = resolveFeedSourceForItem(order.value, line.itemId, stepNo.value)
  const sourceQuery = source ? `&source=${source}` : ''
  uni.navigateTo({
    url: `/pages/batch-order/feed?id=${orderId.value}&stepNo=${stepNo.value}&lineId=${line.id}${sourceQuery}`,
  })
}

function askRemoveUnplanned(line) {
  const posted = linePostings(line).length
  uni.showModal({
    title: posted ? '删除并退回库存？' : '删除这条计划外投料？',
    content: posted
      ? `「${line.itemName}」已过账 ${posted} 笔，删除后数量退回原批次。`
      : `从本步移除「${line.itemName}」。`,
    confirmText: '删除',
    confirmColor: '#cf1322',
    success(res) {
      if (!res.confirm) return
      try {
        assertOperable()
        removeUnplannedFeedLine({
          orderId: orderId.value,
          stepNo: stepNo.value,
          lineId: line.id,
        })
        reload()
        uni.showToast({ title: posted ? '已删除并退回' : '已删除', icon: 'success' })
      } catch (error) {
        uni.showToast({ title: error.message, icon: 'none' })
      }
    },
  })
}

function goUnplanned() {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/batch-order/unplanned-pick?id=${orderId.value}&stepNo=${stepNo.value}`,
  })
}

function goOutput(output) {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/batch-order/output?id=${orderId.value}&stepNo=${stepNo.value}&outputId=${output.id}`,
  })
}

function goParam() {
  try {
    assertOperable()
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/batch-order/param?id=${orderId.value}&stepNo=${stepNo.value}`,
  })
}

function goConfirmPage() {
  uni.navigateTo({
    url: `/pages/batch-order/confirm?id=${orderId.value}&stepNo=${stepNo.value}`,
  })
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
  border-radius: 24rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card-head,
.step-head,
.actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.head-tags {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
}

.confirmed-banner {
  margin-top: 16rpx;
  padding: 16rpx 20rpx;
  border-radius: 12rpx;
  background: #f6ffed;
  border: 1rpx solid #b7eb8f;
}

.confirmed-title {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #237804;
}

.confirmed-meta {
  display: block;
  margin-top: 4rpx;
  font-size: 24rpx;
  color: #389e0d;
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

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 12rpx;
}

.section-head .section {
  margin-bottom: 0;
  flex: 1;
}

.hint,
.record {
  display: block;
  margin-top: 8rpx;
  color: $text-secondary;
  font-size: 24rpx;
  line-height: 1.5;
}

.posted-total {
  display: inline-block;
  margin-top: 8rpx;
  padding: 4rpx 16rpx;
  border-radius: 999rpx;
  background: $primary-light;
  color: $primary;
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.6;
}

.readonly-row {
  display: flex;
  justify-content: space-between;
  gap: 16rpx;
  padding: 12rpx 0;
  border-top: 1rpx solid #f0f0f0;
  font-size: 26rpx;
}

.readonly-row:first-of-type {
  border-top: none;
}

.readonly-label {
  color: $text-primary;
}

.readonly-val {
  color: $text-secondary;
  text-align: right;
}

.history {
  margin-top: 8rpx;
  padding-top: 8rpx;
  border-top: 1rpx dashed #f0f0f0;
}

.param-round {
  margin-top: 12rpx;
}

.param-round-title {
  display: block;
  font-size: 24rpx;
  font-weight: 600;
  color: $text-primary;
}

.record.over {
  color: #cf1322;
}

.assay-row {
  padding: 20rpx 0;
  border-top: 1rpx solid #f0f0f0;
}

.assay-row:first-of-type {
  border-top: none;
  padding-top: 8rpx;
}

.assay-main {
  flex: 1;
  min-width: 0;
}

.assay-name-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.assay-name {
  font-size: 28rpx;
  font-weight: 600;
  color: $text-primary;
}

.assay-item-block {
  margin-top: 16rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid #f5f5f5;
}

.assay-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.assay-item-label {
  flex: 1;
  min-width: 0;
  font-size: 26rpx;
  color: $text-primary;
}

.assay-meta {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: $text-secondary;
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

.assay-sheet {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  min-height: 64rpx;
  margin-top: 8rpx;
  padding: 8rpx 0;
}

.assay-doc {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4rpx;
  flex: 1;
  min-width: 0;
}

.assay-doc-head {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-width: 0;
}

.assay-doc-meta {
  font-size: 24rpx;
  line-height: 1.4;
  color: $text-secondary;
}

.assay-doc-no {
  font-size: 26rpx;
  color: $text-primary;
}

.assay-doc-result {
  font-size: 26rpx;
  flex-shrink: 0;
}

.assay-doc-link {
  flex-shrink: 0;
  font-size: 28rpx;
  color: $primary;
}

.assay-actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.line {
  padding: 20rpx 0;
  border-top: 1rpx solid #f0f0f0;
}

.line:first-of-type {
  border-top: none;
  padding-top: 8rpx;
}

.line-title {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex: 1;
  min-width: 0;
}

.line-name {
  font-size: 28rpx;
  font-weight: 600;
  color: $text-primary;
}

.line-mode {
  font-size: 22rpx;
  color: #86909c;
  background: #f2f3f5;
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
}

.line-mode.extra.master {
  color: $primary;
  background: $primary-light;
}

.line-mode.extra.other_step {
  color: #ad6800;
  background: #fff7e6;
}

.child-card {
  margin-top: 16rpx;
  padding: 16rpx;
  border: 1rpx solid #e5e6eb;
  border-radius: 12rpx;
}

.feed-state {
  font-size: 22rpx;
  color: #ad6800;
  background: #fff7e6;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
  flex-shrink: 0;
}

.feed-state.done {
  color: #389e0d;
  background: #f6ffed;
}

.actions {
  justify-content: flex-end;
  gap: 12rpx;
  margin-top: 12rpx;
}

.feed-log {
  margin-top: 12rpx;
  padding: 12rpx 16rpx;
  background: #f7f8fa;
  border-radius: 12rpx;
}

.feed-log-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.feed-log-title {
  font-size: 24rpx;
  font-weight: 600;
  color: $text-primary;
}

.feed-log-toggle {
  font-size: 24rpx;
  color: $primary;
}

.feed-log-list {
  margin-top: 8rpx;
}

.feed-log-item {
  padding: 10rpx 0;
  border-top: 1rpx solid #eceff2;
}

.feed-log-item:first-child {
  border-top: none;
}

.feed-log-main {
  display: block;
  font-size: 26rpx;
  color: $text-primary;
  font-weight: 500;
}

.feed-log-meta {
  display: block;
  margin-top: 4rpx;
  color: $text-secondary;
  font-size: 20rpx;
  line-height: 1.45;
}

.patch-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 8rpx;
}

.patch-input {
  flex: 1;
  height: 64rpx;
  padding: 0 16rpx;
  background: #fff;
  border-radius: 8rpx;
  font-size: 26rpx;
}

.patch-cancel {
  font-size: 26rpx;
  color: $text-secondary;
}

.unplanned-row {
  margin-top: 8rpx;
  padding-top: 16rpx;
  border-top: 1rpx dashed $border;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.unplanned-link {
  font-size: 26rpx;
  color: $primary;
  padding: 8rpx 0;
}

.unplanned-tip {
  font-size: 22rpx;
  color: #c0c4cc;
}

.confirm-entry {
  border: 1rpx dashed $border;
}

.btn,
.btn-sm {
  margin: 0;
  font-size: 28rpx;
  border-radius: 12rpx;
}

.btn {
  margin-top: 16rpx;
  height: 64rpx;
  line-height: 64rpx;
}

.btn.secondary {
  background: #f2f3f5;
  color: $text-primary;
}

.btn.primary {
  background: $primary;
  color: #fff;
}

.btn.outline-block {
  background: #fff;
  color: $text-primary;
  border: 1rpx solid $border;
}

.btn-sm {
  margin-top: 0;
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  padding: 0 24rpx;
}

.btn-sm.outline {
  background: #fff;
  color: $primary;
  border: 1rpx solid $primary;
}

.btn-sm.danger {
  background: #fff;
  color: #cf1322;
  border: 1rpx solid #ffccc7;
}

.warn {
  display: block;
  margin-top: 8rpx;
  color: #d48806;
  font-size: 24rpx;
}

.empty {
  padding: 120rpx 32rpx;
  text-align: center;
  color: $text-secondary;
  font-size: 28rpx;
  line-height: 1.5;
}
</style>
