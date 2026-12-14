<template>
  <view v-if="record" class="exec-page">
    <view class="card header-card">
      <view class="header-top">
        <text class="doc-no">{{ record.orderNo || '—' }}</text>
        <text class="biz-tag">{{ metaTitle }}</text>
      </view>
      <view v-for="row in headerRows" :key="row.label" class="header-row">
        <text class="header-label">{{ row.label }}</text>
        <text class="header-val">{{ row.value }}</text>
      </view>
    </view>

    <!-- 巡检本站：仅当前站点信息 + 扫码（路线总览在上一页） -->
    <view v-if="isPatrolRoute" class="card route-card">
      <view class="route-head">
        <text class="section-title no-margin">本站执行</text>
        <text class="route-progress-text">
          {{ record.routeStopSeq || '—' }}/{{ record.routeStopCount || '—' }}
        </text>
      </view>
      <view class="stop-now">
        <view class="stop-now-main">
          <text class="stop-now-name">{{ record.deviceCode }} {{ record.deviceName }}</text>
          <text class="stop-now-meta">
            {{ record.requireCheckItems ? '填表' : '打卡' }}
            <text v-if="record.routeName"> · {{ record.routeName }}</text>
          </text>
          <text v-if="needScan && scanVerified" class="scan-ok">已确认到站</text>
        </view>
        <button
          v-if="needScan && !scanVerified"
          class="btn-scan"
          size="mini"
          @tap.stop="onScanDevice"
        >
          扫一扫到站
        </button>
      </view>
    </view>

    <!-- 点检 / 巡检 -->
    <template v-if="isCheck">
      <!-- 打卡型：先选正常/异常，备注放下方 -->
      <template v-if="isQuickCheckin">
        <view class="card">
          <text class="section-title">本站结论</text>
          <text class="hint">本站为打卡型：正常可直接提交；异常请登记说明（不必填检查项）。</text>
          <view class="seg">
            <view
              class="seg-item"
              :class="{ active: quickConclusion === '正常' }"
              @tap="quickConclusion = '正常'"
            >
              标记正常
            </view>
            <view
              class="seg-item danger"
              :class="{ active: quickConclusion === '异常' }"
              @tap="quickConclusion = '异常'"
            >
              登记异常
            </view>
          </view>
          <view v-if="quickConclusion === '异常'" class="field" style="margin-top: 20rpx">
            <text class="field-label">异常说明</text>
            <textarea
              v-model="quickNote"
              class="field-textarea"
              placeholder="选填，可描述异常现象"
              :maxlength="200"
            />
            <view class="disposition-block">
              <text class="disposition-label">异常处置</text>
              <view class="radio-row" @tap="disposition = 'repair'">
                <view class="radio" :class="{ on: disposition === 'repair' }" />
                <text>生成维修工单</text>
              </view>
              <view class="radio-row" @tap="disposition = 'watch'">
                <view class="radio" :class="{ on: disposition === 'watch' }" />
                <text>待观察（不转维修）</text>
              </view>
            </view>
          </view>
        </view>
        <view class="card">
          <text class="section-title">填写{{ checkBizLabel }}结果</text>
          <view class="field">
            <text class="field-label">整体备注</text>
            <textarea v-model="remark" class="field-textarea" placeholder="选填" :maxlength="200" />
          </view>
        </view>
      </template>

      <template v-else>
        <view class="card">
        <text class="section-title">检验项目</text>
        <view
          v-for="item in formItems"
          :key="item.id"
          class="inspect-card"
          :class="itemCardClass(item)"
        >
          <view class="inspect-head">
            <view class="inspect-title-wrap">
              <text v-if="item.required" class="req">*</text>
              <text class="inspect-title">{{ item.name }}</text>
            </view>
            <text class="judge-tag" :class="conclusionTagClass(item.conclusion)">
              {{ item.conclusion || '待判定' }}
            </text>
          </view>
          <text class="inspect-std">
            合格标准：{{ item.standard || '未设置（仅记录实测值）' }}
          </text>

          <!-- 人工/选项：下拉选择（对齐 WEB a-select） -->
          <view v-if="item.judgeMode === 'manual' || item.judgeMode === 'option'" class="field">
            <picker
              :range="item.optionLabels"
              :value="optionIndex(item)"
              @change="(e) => onOptionPick(item, e)"
            >
              <view class="picker-box">
                <text :class="{ placeholder: !item.optionValue }">
                  {{ item.optionValue || `请选择${item.name}` }}
                </text>
                <text class="picker-arrow">▾</text>
              </view>
            </picker>
          </view>

          <!-- 数值区间：实测值（对齐 WEB a-input-number） -->
          <view v-else-if="item.judgeMode === 'range'" class="field value-row">
            <input
              v-model="item.value"
              class="field-input flex-1"
              type="digit"
              placeholder="请输入实测值"
              @input="() => syncItemConclusion(item)"
            />
            <text v-if="item.unit" class="unit">{{ item.unit }}</text>
          </view>

          <view v-else class="muted-record">仅记录说明</view>

          <view class="field">
            <text class="field-label">说明</text>
            <input
              v-model="item.note"
              class="field-input"
              :placeholder="notePlaceholder(item.conclusion)"
            />
          </view>
        </view>

        <view class="card conclusion-card" :class="sheetBoxClass">
          <view class="conclusion-head">
            <text class="section-title no-margin">整单结论</text>
            <text class="judge-tag" :class="sheetTagClass">{{ sheetConclusionLabel }}</text>
          </view>
          <text class="conclusion-hint">{{ sheetConclusion.reason }}</text>
          <text class="conclusion-sub">
            无需手选，系统根据检查项结论自动汇总为正常/待观察/异常；单项异常即可处置下游。
          </text>

          <view v-if="hasAbnormal" class="disposition-block">
            <text class="disposition-label">异常处置</text>
            <view class="radio-row" @tap="disposition = 'repair'">
              <view class="radio" :class="{ on: disposition === 'repair' }" />
              <text>生成维修工单</text>
            </view>
            <view class="radio-row" @tap="disposition = 'watch'">
              <view class="radio" :class="{ on: disposition === 'watch' }" />
              <text>待观察（不转维修）</text>
            </view>
            <template v-if="disposition === 'repair'">
              <view class="check-row" @tap="affectProduction = !affectProduction">
                <view class="checkbox" :class="{ on: affectProduction }" />
                <text>影响生产</text>
              </view>
              <view class="check-row" @tap="severeAbnormal = !severeAbnormal">
                <view class="checkbox" :class="{ on: severeAbnormal }" />
                <text>严重异常（设备改「故障」）</text>
              </view>
            </template>
            <text class="hint">
              「生成维修工单」与「待观察」互斥。选待观察：整单按待观察闭环，不转维修、不改设备状态。
            </text>
          </view>
        </view>
      </view>
        <view class="card">
          <text class="section-title">填写{{ checkBizLabel }}结果</text>
          <view class="field">
            <text class="field-label">整体备注</text>
            <textarea v-model="remark" class="field-textarea" placeholder="选填" :maxlength="200" />
          </view>
        </view>
      </template>
    </template>

    <!-- 保养 -->
    <template v-else-if="isMaintain">
      <view class="card">
        <text class="section-title">保养项目</text>
        <view v-for="item in maintainItems" :key="item.id" class="switch-row">
          <text>{{ item.name }}</text>
          <switch
            :checked="item.done"
            color="#1677ff"
            @change="(e) => (item.done = !!e.detail.value)"
          />
        </view>
      </view>
      <view class="card">
        <text class="section-title">保养结果</text>
        <view class="radio-row" @tap="foundAbnormal = false">
          <view class="radio" :class="{ on: !foundAbnormal }" />
          <text>保养完成</text>
        </view>
        <view class="radio-row" @tap="foundAbnormal = true">
          <view class="radio" :class="{ on: foundAbnormal }" />
          <text>发现异常</text>
        </view>
        <view v-if="foundAbnormal" class="disposition-block">
          <text class="disposition-label">请选择异常处置（可不转维修）</text>
          <view class="radio-row" @tap="abnormalDisposition = 'handled'">
            <view class="radio" :class="{ on: abnormalDisposition === 'handled' }" />
            <text>异常-已现场处理</text>
          </view>
          <view class="radio-row" @tap="abnormalDisposition = 'watch'">
            <view class="radio" :class="{ on: abnormalDisposition === 'watch' }" />
            <text>异常-观察跟进</text>
          </view>
          <view class="radio-row" @tap="abnormalDisposition = 'repair'">
            <view class="radio" :class="{ on: abnormalDisposition === 'repair' }" />
            <text>异常-转维修</text>
          </view>
          <view class="field">
            <text class="field-label">
              <text v-if="abnormalDisposition === 'repair'" class="req">*</text>
              {{ abnormalDisposition === 'repair' ? '异常现状' : '异常现象' }}
            </text>
            <textarea
              v-model="faultDesc"
              class="field-textarea"
              :placeholder="
                abnormalDisposition === 'repair' ? '请描述异常现状（必填）' : '请描述异常现象（选填）'
              "
              :maxlength="200"
            />
          </view>
        </view>
      </view>
      <view class="card">
        <view class="field">
          <text class="field-label">备注</text>
          <textarea v-model="remark" class="field-textarea" placeholder="选填" :maxlength="200" />
        </view>
      </view>
    </template>

    <!-- 维修 -->
    <template v-else-if="isRepair">
      <view class="card">
        <text class="section-title">故障描述</text>
        <text class="val-block">{{ record.faultDesc || '—' }}</text>
      </view>
      <view v-if="record.status === '待派工'" class="card">
        <text class="hint">请先接单后再填写处理结果</text>
        <button class="btn-claim" @tap="onClaim">接单</button>
      </view>
      <view v-else>
        <view class="card">
          <view class="field">
            <text class="field-label"><text class="req">*</text>处理结果</text>
            <view class="result-presets">
              <view
                v-for="label in repairResultPresets"
                :key="label"
                class="result-chip"
                :class="{ on: selectedRepairResults.includes(label) }"
                @tap="toggleRepairResult(label)"
              >
                {{ label }}
              </view>
            </view>
            <textarea
              v-model="repairResult"
              class="field-textarea"
              placeholder="可点选上方结果，也可直接填写"
              :maxlength="500"
            />
          </view>
        </view>

        <view class="spare-section">
          <text class="section-title no-margin">备件消耗</text>
          <view v-if="!spareRows.length" class="spare-empty">请添加消耗的备件</view>
          <view v-for="(row, idx) in spareRows" :key="row.key" class="spare-card">
            <view class="spare-card-head">
              <view class="spare-card-info">
                <text class="spare-card-name">{{ row.name || '—' }}</text>
                <text class="spare-card-code">{{ row.code || '—' }}</text>
              </view>
              <text class="spare-remove" @tap="removeSpareRow(idx)">删除</text>
            </view>
            <view class="spare-meta">
              <text>规格型号：{{ row.spec || '—' }}</text>
              <text>材质：{{ row.material || '—' }}</text>
            </view>
            <view class="spare-qty-row">
              <text class="qty-label">消耗数量</text>
              <view class="stepper">
                <view class="step-btn" @tap="changeSpareQty(idx, -1)">−</view>
                <input
                  class="step-val"
                  type="digit"
                  :value="String(row.qty ?? '')"
                  @input="(e) => onSpareQtyInput(idx, e)"
                />
                <view class="step-btn primary" @tap="changeSpareQty(idx, 1)">+</view>
                <text class="step-unit">{{ row.unit || '—' }}</text>
              </view>
            </view>
          </view>
          <button class="btn-add-spare" @tap="sparePickerOpen = true">添加备件</button>
        </view>

        <view class="card">
          <view class="field">
            <text class="field-label">备注</text>
            <textarea v-model="remark" class="field-textarea" placeholder="选填" :maxlength="200" />
          </view>
        </view>
      </view>
    </template>

    <view class="footer">
      <button
        class="btn-primary"
        type="primary"
        :loading="submitting"
        :disabled="repairClaimOnly"
        @tap="onSubmit"
      >
        {{ submitText }}
      </button>
    </view>
    <SparePartPicker
      v-if="sparePickerOpen"
      @select="onPickSpares"
      @close="sparePickerOpen = false"
    />
  </view>
  <view v-else class="empty">
    <text>任务不存在、已执行或无权操作</text>
  </view>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import {
  EQ_BIZ_TYPE,
  getEqBizTypeMeta,
  getEquipmentTaskById,
  listPatrolRouteProgress,
  submitCheckTask,
  submitMaintainTask,
  claimRepairOrder,
  finishRepairOrderMobile,
  listEnabledSpareParts,
  isLinePending,
} from '@/mock/equipmentTask'
import {
  CHECK_ITEM_CONCLUSION,
  getCheckItemJudgeMeta,
  resolveCheckItemConclusion,
  emptyCheckItemDraft,
  isItemFilled,
  conclusionTagClass,
} from '@/utils/equipmentCheckJudge'
import { parseDeviceQrPayload } from '@/utils/equipmentDeviceQr'
import SparePartPicker from '@/components/equipment-task/SparePartPicker.vue'
import {
  REPAIR_RESULT_PRESETS,
  detectRepairResultPresets,
  toggleRepairResultPreset,
} from '@/utils/repairResultPresets'

const id = ref('')
const bizType = ref(EQ_BIZ_TYPE.INSPECTION)
const record = ref(null)
const submitting = ref(false)
const nextPendingId = ref('')
const scanVerified = ref(false)
/** 从路线总览进入：提交后回总览 / 进下一站 */
const fromRoute = ref(false)
const routeOrderId = ref('')

const formItems = ref([])
const maintainItems = ref([])
const disposition = ref('repair')
const affectProduction = ref(false)
const severeAbnormal = ref(false)
const foundAbnormal = ref(false)
const abnormalDisposition = ref('handled')
const faultDesc = ref('')
const remark = ref('')
const repairResult = ref('')
const repairResultPresets = REPAIR_RESULT_PRESETS
const selectedRepairResults = computed(() => detectRepairResultPresets(repairResult.value))

function toggleRepairResult(label) {
  const next = toggleRepairResultPreset(repairResult.value, label, selectedRepairResults.value)
  repairResult.value = next.text
}
const spareRows = ref([])
const sparePickerOpen = ref(false)
const spareCatalog = computed(() => listEnabledSpareParts())

function newSpareRow(partial = {}) {
  const part = spareCatalog.value.find((p) => p.id === partial.sparePartId)
  return {
    key: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sparePartId: partial.sparePartId || '',
    name: partial.name || part?.name || '',
    code: partial.code || part?.code || '',
    qty: partial.qty != null && partial.qty !== '' ? Number(partial.qty) : 1,
    unit: partial.unit || part?.unit || '',
    spec: partial.spec || part?.spec || '',
    material: partial.material || part?.material || '',
  }
}

function removeSpareRow(idx) {
  spareRows.value.splice(idx, 1)
}

function onPickSpares(items) {
  const list = Array.isArray(items) ? items : [items]
  let added = 0
  list.forEach((part) => {
    if (!part?.id) return
    if (spareRows.value.some((row) => row.sparePartId === part.id)) return
    spareRows.value.push(
      newSpareRow({
        sparePartId: part.id,
        name: part.name,
        code: part.code,
        qty: 1,
        unit: part.unit,
        spec: part.spec,
        material: part.material,
      }),
    )
    added += 1
  })
  sparePickerOpen.value = false
  if (!added) {
    uni.showToast({ title: '所选备件已在明细中', icon: 'none' })
  }
}

function changeSpareQty(idx, delta) {
  const row = spareRows.value[idx]
  if (!row) return
  row.qty = Math.max(0, Number(row.qty || 0) + delta)
}

function onSpareQtyInput(idx, e) {
  const row = spareRows.value[idx]
  if (!row) return
  const val = Number(e.detail.value)
  row.qty = Number.isFinite(val) ? val : 0
}
const quickConclusion = ref('正常')
const quickNote = ref('')

const isCheck = computed(
  () => bizType.value === EQ_BIZ_TYPE.INSPECTION || bizType.value === EQ_BIZ_TYPE.PATROL,
)
const isMaintain = computed(() => bizType.value === EQ_BIZ_TYPE.MAINTAIN)
const isRepair = computed(() => bizType.value === EQ_BIZ_TYPE.REPAIR)
const isPatrolRoute = computed(
  () => bizType.value === EQ_BIZ_TYPE.PATROL && !!record.value?.routeId,
)
/** 巡检路线打卡站 */
const isQuickCheckin = computed(
  () => isPatrolRoute.value && record.value?.requireCheckItems !== true,
)
const needScan = computed(
  () => isPatrolRoute.value && record.value?.requireScan !== false,
)

const metaTitle = computed(() => getEqBizTypeMeta(bizType.value)?.title || '设备任务')
const checkBizLabel = computed(() =>
  bizType.value === EQ_BIZ_TYPE.PATROL ? '巡检' : '点检',
)

const hasAbnormal = computed(() =>
  formItems.value.some((i) => i.conclusion === CHECK_ITEM_CONCLUSION.ABNORMAL),
)

const sheetConclusion = computed(() => {
  const list = formItems.value
  if (!list.length) return { status: 'pending', reason: '暂无检查项，结论待判定' }
  const incomplete = list.filter((it) => it.required !== false && !isItemFilled(it, it))
  if (incomplete.length) {
    return {
      status: 'pending',
      reason: `检查项尚未全部录入完成，结论待自动判定（缺 ${incomplete.length} 项）`,
    }
  }
  if (list.some((i) => i.conclusion === CHECK_ITEM_CONCLUSION.ABNORMAL)) {
    return {
      status: 'abnormal',
      reason: '存在异常项，整单自动判定为「异常」；可在下方选择异常处置',
    }
  }
  if (list.some((i) => i.conclusion === CHECK_ITEM_CONCLUSION.WATCH)) {
    return {
      status: 'watch',
      reason: '存在待观察项，整单自动判定为「待观察」',
    }
  }
  return {
    status: 'ok',
    reason: '检查项均正常，整单自动判定为「正常」',
  }
})

const sheetConclusionLabel = computed(() => {
  const s = sheetConclusion.value.status
  if (s === 'ok') return '正常'
  if (s === 'abnormal') return '异常'
  if (s === 'watch') return '待观察'
  return '待判定'
})

const sheetTagClass = computed(() => conclusionTagClass(sheetConclusionLabel.value === '待判定' ? '' : sheetConclusionLabel.value))

const sheetBoxClass = computed(() => {
  const s = sheetConclusion.value.status
  if (s === 'ok') return 'is-pass'
  if (s === 'abnormal') return 'is-fail'
  if (s === 'watch') return 'is-watch'
  return 'is-pending'
})

const repairClaimOnly = computed(
  () => isRepair.value && record.value?.status === '待派工',
)

const submitText = computed(() => {
  if (isRepair.value) {
    if (record.value?.status === '待派工') return '请先接单'
    return '提交完工'
  }
  if (isMaintain.value) return '提交保养'
  if (isQuickCheckin.value) return '确认并返回'
  if (bizType.value === EQ_BIZ_TYPE.PATROL) return '确认并返回'
  return '提交点检'
})

const headerRows = computed(() => {
  const r = record.value
  if (!r) return []
  if (isRepair.value) {
    return [
      { label: '设备', value: `${r.deviceCode || ''} ${r.deviceName || ''}`.trim() || '—' },
      { label: '来源', value: r.source || '—' },
      { label: '状态', value: r.status || '—' },
    ]
  }
  const rows = [
    { label: '设备', value: `${r.deviceCode || ''} ${r.deviceName || ''}`.trim() || '—' },
    { label: '计划日期', value: r.planDate || '—' },
  ]
  if (isPatrolRoute.value) {
    rows.push({ label: '路线', value: r.routeName || '—' })
    rows.push({
      label: '本站',
      value: `${r.routeStopSeq || '—'}/${r.routeStopCount || '—'} · ${
        r.requireCheckItems ? '填表' : '打卡'
      }`,
    })
  } else {
    rows.push({ label: '方案', value: r.planName || r.standardName || '—' })
  }
  if (!isPatrolRoute.value && isCheck.value) {
    rows.push({ label: '执行状态', value: r.status || '—' })
  }
  if (isPatrolRoute.value && r.requireCheckItems) {
    rows.push({ label: '方案', value: r.planName || r.standardName || '—' })
  }
  return rows
})

watch(hasAbnormal, (v) => {
  if (!v) {
    disposition.value = 'repair'
    affectProduction.value = false
    severeAbnormal.value = false
  }
})

watch(disposition, (v) => {
  if (v !== 'repair') {
    affectProduction.value = false
    severeAbnormal.value = false
  }
})

function itemCardClass(item) {
  if (item.conclusion === CHECK_ITEM_CONCLUSION.ABNORMAL) return 'is-fail'
  if (item.conclusion === CHECK_ITEM_CONCLUSION.WATCH) return 'is-watch'
  if (item.conclusion === CHECK_ITEM_CONCLUSION.OK && isItemFilled(item, item)) return 'is-pass'
  return ''
}

function notePlaceholder(conclusion) {
  if (conclusion === CHECK_ITEM_CONCLUSION.ABNORMAL) return '异常现象说明（必填）'
  if (conclusion === CHECK_ITEM_CONCLUSION.WATCH) return '待观察说明（必填）'
  return '备注'
}

function optionIndex(item) {
  const idx = (item.optionLabels || []).indexOf(item.optionValue)
  return idx >= 0 ? idx : 0
}

function syncItemConclusion(item) {
  item.conclusion = resolveCheckItemConclusion(item, item)
}

function onOptionPick(item, e) {
  const idx = Number(e.detail.value)
  const label = item.optionLabels[idx]
  item.optionValue = label || ''
  syncItemConclusion(item)
}

function refreshRouteProgress(orderId, lineId) {
  if (!orderId || bizType.value !== EQ_BIZ_TYPE.PATROL) {
    nextPendingId.value = ''
    return
  }
  const prog = listPatrolRouteProgress(orderId, lineId)
  nextPendingId.value = prog.nextPendingId || ''
}

function openRouteOverview() {
  const oid = routeOrderId.value || record.value?.orderId
  if (!oid) {
    uni.navigateBack({ delta: 1 })
    return
  }
  uni.redirectTo({
    url: `/pages/equipment-task/patrol-route?orderId=${oid}`,
  })
}

function onScanDevice() {
  uni.scanCode({
    onlyFromCamera: false,
    scanType: ['qrCode', 'barCode'],
    success: (res) => {
      const parsed = parseDeviceQrPayload(res?.result)
      if (!parsed.ok) {
        uni.showToast({ title: parsed.message || '无法识别', icon: 'none' })
        return
      }
      const expect = String(record.value?.deviceCode || '')
        .trim()
        .toLowerCase()
      if (String(parsed.code).trim().toLowerCase() !== expect) {
        uni.showToast({
          title: `设备不匹配，应为 ${record.value?.deviceCode || ''}`,
          icon: 'none',
          duration: 2500,
        })
        return
      }
      scanVerified.value = true
      uni.showToast({ title: '到站确认成功', icon: 'success' })
    },
    fail: (err) => {
      if (/cancel/i.test(err?.errMsg || '')) return
      uni.showModal({
        title: '请输入本站设备编码',
        editable: true,
        placeholderText: record.value?.deviceCode || '设备编码',
        success: (r) => {
          if (!r.confirm) return
          const parsed = parseDeviceQrPayload(r.content || '')
          const expect = String(record.value?.deviceCode || '')
            .trim()
            .toLowerCase()
          if (!parsed.ok || String(parsed.code).trim().toLowerCase() !== expect) {
            uni.showToast({ title: '设备编码不匹配', icon: 'none' })
            return
          }
          scanVerified.value = true
          uni.showToast({ title: '到站确认成功', icon: 'success' })
        },
      })
    },
  })
}

function backToRouteOverview() {
  // 从总览进入：返回上一页；否则（如扫码直达）redirect 到总览，避免栈里缺总览页
  if (fromRoute.value) {
    uni.navigateBack({ delta: 1 })
    return
  }
  openRouteOverview()
}

function goNextStopOrBack() {
  const nextId = nextPendingId.value
  const oid = routeOrderId.value || record.value?.orderId
  const useRouteFlow =
    bizType.value === EQ_BIZ_TYPE.PATROL && (fromRoute.value || !!record.value?.routeId) && oid

  if (useRouteFlow && nextId) {
    uni.showModal({
      title: '本站已完成',
      content: '是否继续下一站？',
      confirmText: '下一站',
      cancelText: '返回路线',
      success: (r) => {
        if (r.confirm) {
          uni.redirectTo({
            url: `/pages/equipment-task/execute?id=${nextId}&bizType=${encodeURIComponent(
              EQ_BIZ_TYPE.PATROL,
            )}&from=${fromRoute.value ? 'route' : ''}&orderId=${oid}`,
          })
          return
        }
        backToRouteOverview()
      },
    })
    return
  }
  if (useRouteFlow) {
    setTimeout(() => backToRouteOverview(), 400)
    return
  }
  setTimeout(() => {
    uni.navigateBack({ delta: 1 })
  }, 400)
}

function load() {
  const row = getEquipmentTaskById(bizType.value, id.value)
  if (!row || !isLinePending(row, bizType.value)) {
    record.value = null
    return
  }
  record.value = row
  scanVerified.value = false
  quickConclusion.value = '正常'
  quickNote.value = ''
  refreshRouteProgress(row.orderId, row.id)
  const meta = getEqBizTypeMeta(bizType.value)
  const titleMap = {
    [EQ_BIZ_TYPE.INSPECTION]: '执行点检',
    [EQ_BIZ_TYPE.PATROL]: row.routeStopSeq
      ? `巡检站点 ${row.routeStopSeq}/${row.routeStopCount || '—'}`
      : '执行巡检',
    [EQ_BIZ_TYPE.MAINTAIN]: '执行保养',
    [EQ_BIZ_TYPE.REPAIR]: '处理维修',
  }
  uni.setNavigationBarTitle({
    title: titleMap[bizType.value] || meta?.title || '执行任务',
  })

  if (isCheck.value) {
    disposition.value = 'repair'
    affectProduction.value = false
    severeAbnormal.value = false
    remark.value = ''
    formItems.value = (row.items || []).map((it) => {
      const metaJ = getCheckItemJudgeMeta(it)
      const draft = emptyCheckItemDraft(it)
      return {
        ...it,
        judgeMode: metaJ.mode,
        optionLabels: metaJ.options.map((o) => o.label),
        optionValue: draft.optionValue,
        conclusion: draft.conclusion,
        value: draft.value,
        note: draft.note,
      }
    })
  }
  if (isMaintain.value) {
    foundAbnormal.value = false
    abnormalDisposition.value = 'handled'
    faultDesc.value = ''
    maintainItems.value = (row.items || []).map((it) => ({
      id: it.id,
      name: it.name,
      done: it.done !== false,
    }))
  }
  if (isRepair.value) {
    repairResult.value = row.result || ''
    const usages = Array.isArray(row.spareUsages) ? row.spareUsages : []
    spareRows.value = usages.length
      ? usages.map((u) => newSpareRow(u))
      : []
    remark.value = row.remark || ''
  }
}

async function onClaim() {
  const res = claimRepairOrder(id.value)
  if (!res.ok) {
    uni.showToast({ title: res.message || '接单失败', icon: 'none' })
    return
  }
  uni.showToast({ title: '已接单', icon: 'success' })
  load()
}

async function onSubmit() {
  if (submitting.value || repairClaimOnly.value) return
  if (needScan.value && !scanVerified.value) {
    uni.showToast({ title: '请先扫码确认到站', icon: 'none' })
    return
  }
  submitting.value = true
  try {
    let res
    if (isCheck.value) {
      if (isQuickCheckin.value) {
        const isAbn = quickConclusion.value === '异常'
        res = submitCheckTask(id.value, {
          quickMode: true,
          quickConclusion: quickConclusion.value,
          quickNote: quickNote.value,
          markAsWatch: isAbn && disposition.value === 'watch',
          createRepair: isAbn && disposition.value === 'repair',
          affectProduction: false,
          severeAbnormal: false,
          remark: remark.value,
        })
      } else {
        for (const item of formItems.value) {
          syncItemConclusion(item)
          const metaJ = getCheckItemJudgeMeta(item)
          if (metaJ.mode === 'range' && !String(item.value ?? '').trim()) {
            uni.showToast({ title: `请填写「${item.name}」实测值`, icon: 'none' })
            return
          }
          if (
            (metaJ.mode === 'manual' || metaJ.mode === 'option') &&
            !String(item.optionValue || '').trim()
          ) {
            uni.showToast({ title: `请选择「${item.name}」结论`, icon: 'none' })
            return
          }
          if (
            (item.conclusion === CHECK_ITEM_CONCLUSION.ABNORMAL ||
              item.conclusion === CHECK_ITEM_CONCLUSION.WATCH) &&
            !String(item.note || '').trim()
          ) {
            uni.showToast({ title: `请填写「${item.name}」说明`, icon: 'none' })
            return
          }
        }
        const results = {}
        formItems.value.forEach((it) => {
          results[it.id] = {
            conclusion: it.conclusion,
            optionValue: it.optionValue,
            value: it.value,
            note: it.note,
            ok: it.conclusion === CHECK_ITEM_CONCLUSION.OK,
          }
        })
        const markAsWatch = hasAbnormal.value && disposition.value === 'watch'
        const doRepair = hasAbnormal.value && disposition.value === 'repair'
        res = submitCheckTask(id.value, {
          results,
          markAsWatch,
          createRepair: doRepair,
          affectProduction: doRepair ? affectProduction.value : false,
          severeAbnormal: doRepair ? severeAbnormal.value : false,
          remark: remark.value,
        })
      }
    } else if (isMaintain.value) {
      const doneMap = {}
      maintainItems.value.forEach((it) => {
        doneMap[it.id] = !!it.done
      })
      const sheetConclusion = !foundAbnormal.value
        ? '保养完成'
        : abnormalDisposition.value === 'watch'
          ? '异常-观察跟进'
          : abnormalDisposition.value === 'repair'
            ? '异常-转维修'
            : '异常-已现场处理'
      res = submitMaintainTask(id.value, {
        doneMap,
        sheetConclusion,
        faultDesc: foundAbnormal.value ? faultDesc.value : '',
        remark: remark.value,
      })
    } else if (isRepair.value) {
      const usages = spareRows.value
        .filter((r) => r.sparePartId)
        .map((r) => ({
          sparePartId: r.sparePartId,
          name: r.name,
          qty: r.qty === '' || r.qty == null ? null : Number(r.qty),
          unit: r.unit,
          spec: r.spec,
          material: r.material,
        }))
      const bad = usages.find((u) => u.qty == null || Number.isNaN(u.qty) || u.qty < 0)
      if (bad) {
        uni.showToast({ title: '已选备件请填写用量', icon: 'none' })
        submitting.value = false
        return
      }
      res = finishRepairOrderMobile(id.value, {
        result: repairResult.value,
        spareUsages: usages,
        remark: remark.value,
      })
    }
    if (!res?.ok) {
      uni.showToast({ title: res?.message || '提交失败', icon: 'none' })
      return
    }
    // 刷新进度以便「下一站」
    if (record.value?.orderId) {
      refreshRouteProgress(record.value.orderId, id.value)
    }
    uni.showToast({ title: '提交成功', icon: 'success' })
    goNextStopOrBack()
  } finally {
    submitting.value = false
  }
}

onLoad((query) => {
  id.value = query.id || ''
  const t = decodeURIComponent(query.bizType || '')
  bizType.value = getEqBizTypeMeta(t) ? t : EQ_BIZ_TYPE.INSPECTION
  fromRoute.value = query.from === 'route'
  routeOrderId.value = query.orderId || ''
  load()
})
</script>

<style lang="scss" scoped>
.exec-page {
  padding: 20rpx 24rpx 160rpx;
}

.card {
  background: $bg-card;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.header-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12rpx;
}

.doc-no {
  font-size: 32rpx;
  font-weight: 600;
}

.biz-tag {
  font-size: 22rpx;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
  background: #e6f4ff;
  color: #1677ff;
}

.header-row {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8rpx;
  font-size: 26rpx;
}

.header-label {
  color: rgba(0, 0, 0, 0.45);
}

.header-val {
  color: rgba(0, 0, 0, 0.88);
}

.section-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  margin-bottom: 16rpx;
}

.section-title.no-margin {
  margin-bottom: 0;
}

.inspect-card {
  padding: 20rpx;
  margin-bottom: 16rpx;
  border: 1rpx solid #e5e6eb;
  border-radius: 12rpx;
  background: #fafafa;
}

.inspect-card.is-pass {
  border-color: #b7eb8f;
  background: #f6ffed;
}

.inspect-card.is-fail {
  border-color: #ffa39e;
  background: #fff1f0;
}

.inspect-card.is-watch {
  border-color: #ffe58f;
  background: #fffbe6;
}

.inspect-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}

.inspect-title-wrap {
  display: flex;
  align-items: center;
  gap: 6rpx;
  flex: 1;
  min-width: 0;
}

.inspect-title {
  font-size: 28rpx;
  font-weight: 600;
}

.inspect-std {
  display: block;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.45);
  margin-bottom: 12rpx;
}

.judge-tag {
  flex-shrink: 0;
  font-size: 22rpx;
  padding: 4rpx 12rpx;
  border-radius: 6rpx;
  background: #f5f5f5;
  color: rgba(0, 0, 0, 0.45);
}

.judge-tag.tag-ok {
  background: #f6ffed;
  color: #389e0d;
}

.judge-tag.tag-fail {
  background: #fff1f0;
  color: #cf1322;
}

.judge-tag.tag-watch {
  background: #fffbe6;
  color: #d48806;
}

.judge-tag.tag-pending {
  background: #f5f5f5;
  color: rgba(0, 0, 0, 0.45);
}

.req {
  color: #ff4d4f;
  font-size: 22rpx;
}

.picker-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 72rpx;
  padding: 0 20rpx;
  background: #fff;
  border: 1rpx solid #e5e6eb;
  border-radius: 8rpx;
  font-size: 26rpx;
}

.picker-box .placeholder {
  color: rgba(0, 0, 0, 0.25);
}

.picker-arrow {
  color: rgba(0, 0, 0, 0.25);
  font-size: 22rpx;
}

.value-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.flex-1 {
  flex: 1;
}

.unit {
  font-size: 26rpx;
  color: rgba(0, 0, 0, 0.65);
}

.muted-record {
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.45);
  margin-bottom: 8rpx;
}

.field {
  margin-top: 12rpx;
}

.field-label {
  display: block;
  font-size: 24rpx;
  color: rgba(0, 0, 0, 0.65);
  margin-bottom: 8rpx;
}

.result-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-bottom: 12rpx;
}

.result-chip {
  padding: 8rpx 16rpx;
  border: 1rpx solid #d9d9d9;
  border-radius: 8rpx;
  background: #fff;
  color: rgba(0, 0, 0, 0.88);
  font-size: 24rpx;
  line-height: 36rpx;
}

.result-chip.on {
  background: #1677ff;
  border-color: #1677ff;
  color: #fff;
}

.field-input {
  height: 72rpx;
  padding: 0 20rpx;
  background: #fff;
  border: 1rpx solid #e5e6eb;
  border-radius: 8rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.spare-section {
  margin-bottom: 24rpx;
}

.btn-add-spare {
  margin-top: 8rpx;
  height: 64rpx;
  line-height: 64rpx;
  font-size: 26rpx;
  color: #1677ff;
  background: #fff;
  border: 1rpx dashed #1677ff;
  border-radius: 8rpx;
}

.btn-add-spare::after {
  border: none;
}

.spare-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 8rpx 0 16rpx;
}

.add-link {
  color: #1677ff;
  font-size: 28rpx;
}

.spare-empty {
  text-align: center;
  color: #8c8c8c;
  padding: 40rpx 0 16rpx;
  font-size: 26rpx;
}

.spare-card {
  background: #fff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.spare-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.spare-card-name {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #262626;
}

.spare-card-code {
  display: block;
  margin-top: 4rpx;
  font-size: 24rpx;
  color: #8c8c8c;
}

.spare-remove {
  font-size: 26rpx;
  color: #ff4d4f;
}

.spare-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx 24rpx;
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #595959;
}

.spare-qty-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 20rpx;
}

.qty-label {
  font-size: 26rpx;
  color: #262626;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.step-btn {
  width: 56rpx;
  height: 56rpx;
  border-radius: 8rpx;
  background: #f5f6f8;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32rpx;
  color: #595959;
}

.step-btn.primary {
  background: #1677ff;
  color: #fff;
}

.step-val {
  width: 88rpx;
  text-align: center;
  font-size: 30rpx;
  font-weight: 600;
}

.step-unit {
  margin-left: 4rpx;
  font-size: 24rpx;
  color: #8c8c8c;
}

.field-textarea {
  width: 100%;
  min-height: 140rpx;
  padding: 16rpx 20rpx;
  background: #f5f6f8;
  border-radius: 8rpx;
  font-size: 26rpx;
  box-sizing: border-box;
}

.conclusion-card.is-pass {
  border: 1rpx solid #b7eb8f;
}

.conclusion-card.is-fail {
  border: 1rpx solid #ffa39e;
}

.conclusion-card.is-watch {
  border: 1rpx solid #ffe58f;
}

.conclusion-card.is-pending {
  border: 1rpx solid #e5e6eb;
}

.conclusion-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8rpx;
}

.conclusion-hint {
  display: block;
  font-size: 26rpx;
  color: rgba(0, 0, 0, 0.88);
  margin-bottom: 8rpx;
}

.conclusion-sub {
  display: block;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.45);
  line-height: 1.5;
}

.seg {
  display: flex;
  gap: 12rpx;
  margin-top: 8rpx;
}

.seg-item {
  flex: 1;
  height: 64rpx;
  line-height: 60rpx;
  text-align: center;
  font-size: 26rpx;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.65);
  border-radius: 8rpx;
  border: 2rpx solid #d9d9d9;
  background: #fff;
  box-sizing: border-box;
}

.seg-item.active {
  border-color: #1677ff;
  background: #e6f4ff;
  color: #1677ff;
}

.seg-item.danger.active {
  border-color: #ff4d4f;
  background: #fff1f0;
  color: #cf1322;
}

.disposition-block {
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 1rpx dashed #e5e6eb;
}

.disposition-label {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  margin-bottom: 12rpx;
}

.radio-row,
.check-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 12rpx 0;
  font-size: 28rpx;
}

.radio,
.checkbox {
  width: 32rpx;
  height: 32rpx;
  border: 2rpx solid #d9d9d9;
  border-radius: 50%;
  box-sizing: border-box;
}

.checkbox {
  border-radius: 6rpx;
}

.radio.on,
.checkbox.on {
  border-color: #1677ff;
  background: #1677ff;
  box-shadow: inset 0 0 0 6rpx #fff;
}

.checkbox.on {
  box-shadow: none;
  position: relative;
}

.checkbox.on::after {
  content: '';
  position: absolute;
  left: 8rpx;
  top: 3rpx;
  width: 10rpx;
  height: 16rpx;
  border: 3rpx solid #fff;
  border-top: 0;
  border-left: 0;
  transform: rotate(45deg);
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12rpx 0;
  font-size: 28rpx;
}

.hint {
  display: block;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.45);
  margin: 8rpx 0 12rpx;
  line-height: 1.5;
}

.route-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16rpx;
}

.route-progress-text {
  font-size: 26rpx;
  font-weight: 600;
  color: #1677ff;
}

.stop-now {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 16rpx 20rpx;
  border-radius: 12rpx;
  background: #e6f4ff;
  border: 1rpx solid #91caff;
}

.stop-now-main {
  flex: 1;
  min-width: 0;
}

.stop-now-name {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.88);
}

.stop-now-meta {
  display: block;
  margin-top: 6rpx;
  font-size: 22rpx;
  color: rgba(0, 0, 0, 0.45);
}

.scan-ok {
  display: block;
  margin-top: 6rpx;
  font-size: 22rpx;
  color: #52c41a;
}

.btn-scan {
  flex-shrink: 0;
  margin: 0;
  padding: 0 20rpx;
  height: 56rpx;
  line-height: 56rpx;
  font-size: 24rpx;
  background: #1677ff;
  color: #fff;
  border-radius: 8rpx;
}

.val-block {
  display: block;
  font-size: 26rpx;
  line-height: 1.5;
  color: rgba(0, 0, 0, 0.88);
}

.btn-claim {
  margin-top: 16rpx;
  background: #1677ff;
  color: #fff;
  border-radius: 12rpx;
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

.btn-primary[disabled] {
  opacity: 0.5;
}

.empty {
  padding: 120rpx 40rpx;
  text-align: center;
  color: rgba(0, 0, 0, 0.45);
}
</style>
