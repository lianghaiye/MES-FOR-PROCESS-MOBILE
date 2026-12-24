<template>
  <view v-if="order && step" class="page">
    <view class="card">
      <text class="section">产出登记</text>
      <text class="hint">{{ order.batchNo }} · {{ step.name }}。这一次只登记当前这一条，登记过的还可以再登。</text>
    </view>
    <view v-if="!visibleOutputs.length" class="card">
      <text class="hint">请从本步产出列表点登记进入。</text>
    </view>
    <view v-for="output in visibleOutputs" :key="output.id" class="card">
      <text class="name">{{ roleText(output.role) }} · {{ output.itemName }}</text>
      <text class="hint">预期 {{ expectedText(output) }}<text v-if="output.destination"> · 计划 {{ output.destination }}</text></text>
      <text v-if="postingsOf(output).length" class="posted-total">累计已产 {{ postedQtyText(output) }}</text>
      <text v-for="(row, index) in postingsOf(output)" :key="row.batchId || index" class="hint">
        第 {{ index + 1 }} 次 {{ row.qty }} {{ output.unit || '' }} · {{ wayText(row) }}
      </text>

      <text class="field-label">处理方式</text>
      <view class="chips">
        <view
          v-for="opt in dispositionOptions()"
          :key="opt.value"
          class="chip"
          :class="{ active: draftOf(output).disposition === opt.value }"
          @tap="setDisposition(output, opt.value)"
        >
          {{ opt.label }}
        </view>
      </view>

      <template v-if="showsDestination(draftOf(output).disposition)">
        <text class="field-label">去向类型</text>
        <view class="chips">
          <view
            v-for="opt in kindOptions(draftOf(output).disposition)"
            :key="opt.value"
            class="chip"
            :class="{ active: draftOf(output).destinationKind === opt.value }"
            @tap="setDestinationKind(output, opt.value)"
          >
            {{ opt.label }}
          </view>
        </view>

        <text class="field-label">
          去向明细
          <text v-if="isStockKind(draftOf(output).destinationKind)" class="field-opt">
            {{ locationRequired(draftOf(output).disposition) ? '必填' : '选填' }}
          </text>
        </text>
        <!-- 本步设备在制：只读 -->
        <view v-if="draftOf(output).destinationKind === DEST.STEP_WIP" class="chips">
          <view v-if="stepEquipOpt" class="chip active locked">{{ stepEquipOpt.label }}</view>
          <text v-else class="hint">本步未指定设备</text>
        </view>
        <!-- 其他设备：搜索选择，避免设备过多时芯片铺满 -->
        <view
          v-else-if="draftOf(output).destinationKind === DEST.OTHER_EQUIP"
          class="picker-input"
          @tap="openEquipmentPicker(output)"
        >
          <text :class="{ placeholder: !draftOf(output).equipmentId }">
            {{ equipmentLabelOf(output) || '搜索选择设备' }}
          </text>
          <text class="picker-arrow">选择</text>
        </view>
        <!-- 回填工序：搜索选择，避免多配方工序列表过长时芯片铺满 -->
        <template v-else-if="draftOf(output).destinationKind === DEST.ORDER_STEP">
          <view class="picker-input" @tap="openHoldStepPicker(output)">
            <text :class="{ placeholder: !holdStepLabelOf(output) }">
              {{ holdStepLabelOf(output) || '搜索选择回填工序' }}
            </text>
            <text class="picker-arrow">选择</text>
          </view>
          <text class="hint">设备（可改）</text>
          <view class="picker-input" @tap="openEquipmentPicker(output)">
            <text :class="{ placeholder: !draftOf(output).equipmentId }">
              {{ equipmentLabelOf(output) || '搜索选择设备' }}
            </text>
            <text class="picker-arrow">选择</text>
          </view>
        </template>
        <!-- 仓库 / 储罐：搜索选择，避免库位过多时芯片铺满 -->
        <view
          v-else-if="isStockKind(draftOf(output).destinationKind)"
          class="picker-input"
          @tap="openLocationPicker(output)"
        >
          <text :class="{ placeholder: !draftOf(output).locationId }">
            {{
              locationLabelOf(output) ||
              (draftOf(output).destinationKind === DEST.STOCK_TANK
                ? '搜索选择储罐'
                : '搜索选择仓库')
            }}
          </text>
          <text class="picker-arrow">选择</text>
        </view>
      </template>
      <text v-else class="hint dest-skip">该处理方式无需去向</text>

      <text class="field-label">实际产出</text>
      <input v-model="draftOf(output).qty" class="input" type="digit" placeholder="本次实产" />

      <text class="field-label">有效含量 (%)</text>
      <input
        v-model="draftOf(output).content"
        class="input"
        type="digit"
        placeholder="选填，可后补或等产出化验回填"
      />

      <text class="field-label">门禁</text>
      <text v-if="!draftOf(output).startAssay" class="hint">—</text>
      <text v-else-if="output.assayLocked" class="hint">{{ draftOf(output).assayHardGate ? '硬门禁' : '记录' }}</text>
      <view v-else class="chips">
        <view class="chip" :class="{ active: draftOf(output).assayHardGate }" @tap="draftOf(output).assayHardGate = true">硬门禁</view>
        <view class="chip" :class="{ active: !draftOf(output).assayHardGate }" @tap="draftOf(output).assayHardGate = false">记录</view>
      </view>

      <view class="assay-row" @tap="toggleAssay(output)">
        <view class="check" :class="{ on: draftOf(output).startAssay, locked: output.assayLocked }">{{ draftOf(output).startAssay ? '✓' : '' }}</view>
        <view class="assay-copy">
          <text class="assay-title">{{ output.assayLocked ? '配方必检' : '发起化验' }}</text>
          <text class="hint">勾选后生成成品检，同物料同阶段默认复用已有检单。硬门禁不挡登记。</text>
        </view>
      </view>
      <view
        v-if="draftOf(output).startAssay && hasExistingAssay(output)"
        class="assay-row"
        @tap="draftOf(output).forceNew = !draftOf(output).forceNew"
      >
        <view class="check" :class="{ on: draftOf(output).forceNew }">{{ draftOf(output).forceNew ? '✓' : '' }}</view>
        <text class="assay-title">强制新建</text>
      </view>
      <text v-if="hasCompletedAssay(output) && !draftOf(output).startAssay" class="hint">已有完成检单，可不发起</text>

      <template v-if="spawnBranchOrderEnabled && !order.productionRouteId">
        <text class="field-label">可否开下游</text>
        <text class="hint">{{ spawnOf(output).preview }}。登记只过账，开下游在下方已登记明细里做，可多笔合批。</text>
      </template>
    </view>

    <view v-if="postedRows.length" class="card">
      <view class="section-row">
        <text class="section">本步已登记</text>
        <text v-if="spawnBranchOrderEnabled && !order.productionRouteId && selectedRows.length" class="section-link" @tap="openSpawn(selectedRows)">
          {{ selectedRows.length > 1 ? `合并开下游 (${selectedRows.length})` : '开下游' }}
        </text>
      </view>
      <view v-for="row in postedRows" :key="row.batchId" class="posted-row">
        <view class="assay-row" @tap="toggleSelect(row)">
          <view v-if="spawnBranchOrderEnabled && row.canSpawn" class="check" :class="{ on: selectedIds.includes(row.batchId) }">
            {{ selectedIds.includes(row.batchId) ? '✓' : '' }}
          </view>
          <view class="assay-copy">
            <text class="assay-title">{{ row.batchNo }} · {{ row.qty }} {{ row.unit || '' }}</text>
            <text class="hint">{{ wayText(row) }}</text>
            <text v-if="spawnBranchOrderEnabled && row.branchBatchNo" class="hint">下游 {{ row.branchBatchNo }}</text>
            <text v-else-if="spawnBranchOrderEnabled && row.reason && !order.productionRouteId" class="hint">{{ row.reason }}</text>
          </view>
        </view>
        <text v-if="spawnBranchOrderEnabled && !order.productionRouteId && row.canSpawn" class="section-link" @tap="openSpawn([row])">开下游</text>
      </view>
    </view>

    <button v-if="visibleOutputs.length" class="btn" :disabled="saving" @tap="submit">确认登记</button>
    <SpawnDownstreamSheet
      v-if="spawnBranchOrderEnabled"
      :open="spawnOpen"
      :order-id="orderId"
      :records="spawnRecords"
      :choices="spawnChoices"
      @close="spawnOpen = false"
      @done="onSpawned"
    />
    <SelectEquipmentSheet
      v-model:open="equipmentPickerOpen"
      :model-value="equipmentPickerId"
      title="选择去向设备"
      @confirm="onEquipmentPicked"
    />
    <SelectLocationSheet
      v-model:open="locationPickerOpen"
      :model-value="locationPickerId"
      :title="locationPickerTitle"
      :options="locationPickerOptions"
      :allow-clear="locationPickerAllowClear"
      :empty-label="locationPickerEmptyLabel"
      @confirm="onLocationPicked"
    />
    <SelectLocationSheet
      v-model:open="holdStepPickerOpen"
      :model-value="holdStepPickerId"
      title="选择回填工序"
      :options="holdStepPickerOptions"
      allow-clear
      empty-label="工序"
      @confirm="onHoldStepPicked"
    />
  </view>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import SelectEquipmentSheet from '@/components/SelectEquipmentSheet.vue'
import SelectLocationSheet from '@/components/SelectLocationSheet.vue'
import SpawnDownstreamSheet from '@/components/SpawnDownstreamSheet.vue'
import {
  getOrder,
  listAllOrders,
  listOutputLocations,
  outputSpawnView,
  postedSpawnState,
  postOutput,
} from '@/store/batchOrderStore'
import { getQcById } from '@/utils/qcTaskBridge'
import { canMergeSpawnOutputs, intersectDownstreamFormulaIds } from '@/utils/downstreamSpawn'
import {
  createsOutputBatchDisposition,
  isStockOutputDisposition,
  OUTPUT_DISPOSITION_LABEL,
  outputDispositionOptions,
  outputExpectedQty,
  resolveOutputDispositionDefault,
} from '@/utils/batchExecution'
import {
  OUTPUT_DESTINATION_KIND,
  applyOutputDestinationKind,
  formatOutputDestinationText,
  initOutputDestinationDraft,
  isStockDestinationKind,
  listOutputDestinationKindOptions,
  listOutputHoldStepOptions,
  outputDestinationRequiresLocation,
  parseHoldStepOptionValue,
  resolveHoldStepSelectValue,
  stepEquipmentOption,
} from '@/utils/outputDestination'
import { deviceLabelById } from '@/mock/stepEquipment'
import { canOperateStep, orderVisibleToUser } from '@/utils/batchVisibility'
import { getUser, isLoggedIn } from '@/utils/auth'
import { listMainCharges, isRouteMain as isRouteMainOrder } from '@/utils/routeInstruction'
import { isSpawnBranchOrderEnabled } from '@/config/featureFlags'

const spawnBranchOrderEnabled = isSpawnBranchOrderEnabled()

const DEST = OUTPUT_DESTINATION_KIND

const orderId = ref('')
const stepNo = ref(1)
const outputId = ref('')
const order = ref(null)
const draft = reactive({})
const saving = ref(false)
const selectedIds = ref([])
const spawnOpen = ref(false)
const spawnRecords = ref([])
const equipmentPickerOpen = ref(false)
const equipmentPickerOutputId = ref('')
const equipmentPickerId = ref('')
const locationPickerOpen = ref(false)
const locationPickerOutputId = ref('')
const locationPickerId = ref('')
const locationPickerOptions = ref([])
const locationPickerTitle = ref('选择位置')
const locationPickerEmptyLabel = ref('位置')
const locationPickerAllowClear = ref(true)
const holdStepPickerOpen = ref(false)
const holdStepPickerOutputId = ref('')
const holdStepPickerId = ref('')

const step = computed(() => order.value?.steps?.find((row) => row.stepNo === Number(stepNo.value)) || null)
const visibleOutputs = computed(() => {
  const list = step.value?.outputs || []
  if (!outputId.value) return []
  return list.filter((row) => row.id === outputId.value)
})

onLoad((query) => {
  orderId.value = query.id || ''
  stepNo.value = Number(query.stepNo || 1)
  outputId.value = query.outputId || ''
})

const reuseHoldSiblingOrders = computed(() => {
  const current = order.value
  if (!current) return []
  const mainId = isRouteMainOrder(current)
    ? current.id
    : String(current.routeInstructionId || '').trim()
  if (!mainId) return []
  return listMainCharges(listAllOrders(), mainId, { includeCancelled: true })
})
const holdStepOptions = computed(() =>
  listOutputHoldStepOptions(order.value, reuseHoldSiblingOrders.value),
)
const holdStepPickerOptions = computed(() =>
  (holdStepOptions.value || []).map((opt) => ({
    id: opt.value,
    name: opt.label,
    kind: '',
    code: '',
  })),
)
const stepEquipOpt = computed(() =>
  stepEquipmentOption(order.value, stepNo.value),
)

onShow(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/index' })
    return
  }
  order.value = getOrder(orderId.value)
  visibleOutputs.value.forEach((output) => {
    if (draft[output.id]) return
    const spawn = outputSpawnView(output)
    const disposition = resolveOutputDispositionDefault({
      role: output.role,
      itemName: output.itemName,
      output: {
        ...output,
        itemId: output.itemId,
        downstreamSpawnEnabled: spawn.enabled,
        downstreamFormulaIds: (spawn.choices || []).map((c) => c.id),
      },
      order: order.value,
      orders: listAllOrders(),
    })
    const locked = Boolean(output.assayLocked) || (output.assayScopes || []).includes('成品检')
    const completed = completedAssay(output)
    const dest = createsOutputBatchDisposition(disposition)
      ? initOutputDestinationDraft({
          order: order.value,
          stepNo: stepNo.value,
          disposition,
          locations: listOutputLocations(disposition),
        })
      : {
          destinationKind: '',
          equipmentId: '',
          locationId: '',
          holdStepNo: null,
        }
    draft[output.id] = {
      qty: '',
      disposition,
      destinationKind: dest.destinationKind || '',
      equipmentId: dest.equipmentId || '',
      locationId: dest.locationId || '',
      holdStepNo: dest.holdStepNo ?? null,
      destinationEquipTouched: false,
      content: completed.content || '',
      startAssay: locked,
      assayHardGate: locked ? output.assayHardGate !== false : true,
      forceNew: false,
    }
  })
})

function draftOf(output) {
  return (
    draft[output.id] || {
      qty: '',
      disposition: '',
      destinationKind: '',
      equipmentId: '',
      locationId: '',
      holdStepNo: null,
      startAssay: false,
      assayHardGate: true,
    }
  )
}

function spawnOf(output) {
  return outputSpawnView(output, draftOf(output).disposition)
}

const postedRows = computed(() =>
  (order.value?.outputsPosted || [])
    .filter((row) => Number(row.stepNo) === Number(stepNo.value) && row.outputId === outputId.value)
    .map((row) => {
      const state = postedSpawnState(order.value, row)
      return { ...row, canSpawn: state.canSpawn, reason: state.reason }
    }),
)
const selectedRows = computed(() => postedRows.value.filter((row) => selectedIds.value.includes(row.batchId) && row.canSpawn))
const spawnChoices = computed(() => {
  const ids = intersectDownstreamFormulaIds(spawnRecords.value)
  return ids
    .map((id) => outputSpawnView({ downstreamSpawnEnabled: true, downstreamFormulaIds: [id] }).choices[0])
    .filter(Boolean)
})

function postingsOf(output) {
  return (order.value?.outputsPosted || []).filter((row) => row.outputId === output.id)
}

function postedQty(output) {
  return postingsOf(output).reduce((sum, row) => sum + (Number(row.qty) || 0), 0)
}

function postedQtyText(output) {
  return `${postedQty(output)} ${output.unit || ''}`
}

function wayText(row) {
  const way = OUTPUT_DISPOSITION_LABEL[row.disposition] || '已登记'
  const dest = formatOutputDestinationText({
    locationId: row.locationId,
    locationName: row.locationName,
    equipmentId: row.equipmentId,
    holdStepNo: row.holdStepNo,
    order: order.value,
  })
  return dest ? `${way} · ${dest}` : way
}

function roleText(role) {
  return { main: '主产品', co: '联产品', by: '副产品', recycle: '回收料', waste: '废弃物' }[role] || '产出'
}

function dispositionOptions() {
  return outputDispositionOptions()
}

function assayRecords(output) {
  return (order.value?.outputQcRecords || []).filter((row) => {
    if (output.itemId && row.itemId && row.itemId !== output.itemId) return false
    if (output.role && row.role && row.role !== output.role) return false
    if (Number(row.stepNo) !== Number(stepNo.value)) return false
    const task = row.taskId ? getQcById(row.taskId) : null
    return task?.qcStatus !== '已终止'
  })
}

function hasExistingAssay(output) {
  return assayRecords(output).length > 0
}

function completedAssay(output) {
  const rows = assayRecords(output)
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const task = rows[i].taskId ? getQcById(rows[i].taskId) : null
    if ((task?.qcStatus || rows[i].qcStatus) !== '已完成') continue
    const values = task?.lineItems?.[0]?.fieldValues || []
    const hit = values.find((item) => {
      const code = String(item.fieldCode || '')
      if (!code || code.startsWith('QC_')) return false
      return Number(item.value) > 0
    })
    return { done: true, content: hit ? String(hit.value) : '' }
  }
  return { done: false, content: '' }
}

function hasCompletedAssay(output) {
  return completedAssay(output).done
}

function toggleAssay(output) {
  if (output.assayLocked || (output.assayScopes || []).includes('成品检')) return
  const row = draftOf(output)
  row.startAssay = !row.startAssay
  if (!row.startAssay) row.forceNew = false
  else if (row.assayHardGate == null) row.assayHardGate = true
}

function toggleSelect(row) {
  if (!row.canSpawn) return
  if (selectedIds.value.includes(row.batchId)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== row.batchId)
    return
  }
  selectedIds.value = [...selectedIds.value, row.batchId]
}

function openSpawn(rows) {
  const list = (rows || []).filter((row) => row.canSpawn)
  if (!list.length) return
  if (!canMergeSpawnOutputs(list)) {
    uni.showToast({ title: '只能合并同一物料且下游配方有交集的产出', icon: 'none' })
    return
  }
  spawnRecords.value = list
  spawnOpen.value = true
}

function onSpawned() {
  selectedIds.value = []
  order.value = getOrder(orderId.value)
}

function showsDestination(disposition) {
  return createsOutputBatchDisposition(disposition)
}

function kindOptions(disposition) {
  return listOutputDestinationKindOptions(disposition)
}

function isStockKind(kind) {
  return isStockDestinationKind(kind)
}

function locationRequired(disposition) {
  return outputDestinationRequiresLocation(disposition)
}

function placesOf(output) {
  const row = draftOf(output)
  return listOutputLocations(row.disposition, { destinationKind: row.destinationKind })
}

function syncDestinationFields(output) {
  const row = draftOf(output)
  const tmp = {
    destinationKind: row.destinationKind,
    disposition: row.disposition,
    stepNo: stepNo.value,
    equipmentId: row.equipmentId,
    locationId: row.locationId,
    holdStepNo: row.holdStepNo,
    destinationEquipTouched: row.destinationEquipTouched,
  }
  applyOutputDestinationKind(
    tmp,
    order.value,
    listOutputLocations(row.disposition, { destinationKind: row.destinationKind }),
  )
  row.equipmentId = tmp.equipmentId || ''
  row.locationId = tmp.locationId || ''
  row.holdStepNo = tmp.holdStepNo
}

function setDisposition(output, value) {
  const row = draftOf(output)
  row.disposition = value
  row.destinationEquipTouched = false
  if (!createsOutputBatchDisposition(value)) {
    row.destinationKind = ''
    row.equipmentId = ''
    row.locationId = ''
    row.holdStepNo = null
    return
  }
  const dest = initOutputDestinationDraft({
    order: order.value,
    stepNo: stepNo.value,
    disposition: value,
    locations: listOutputLocations(value),
  })
  row.destinationKind = dest.destinationKind
  row.equipmentId = dest.equipmentId || ''
  row.locationId = dest.locationId || ''
  row.holdStepNo = dest.holdStepNo
}

function setDestinationKind(output, kind) {
  const row = draftOf(output)
  row.destinationKind = kind
  row.destinationEquipTouched = false
  syncDestinationFields(output)
}

function equipmentLabelOf(output) {
  const id = draftOf(output).equipmentId
  return id ? deviceLabelById(id) : ''
}

function openEquipmentPicker(output) {
  equipmentPickerOutputId.value = output.id
  equipmentPickerId.value = draftOf(output).equipmentId || ''
  equipmentPickerOpen.value = true
}

function onEquipmentPicked(equipmentId) {
  const output = visibleOutputs.value.find((row) => row.id === equipmentPickerOutputId.value)
  if (!output) return
  const row = draftOf(output)
  row.equipmentId = String(equipmentId || '').trim()
  row.destinationEquipTouched = true
}

function holdStepValueOf(output) {
  const row = draftOf(output)
  if (row.holdStepNo == null || row.holdStepNo === '') return ''
  const orderId = String(row.holdOrderId || order.value?.id || '').trim()
  const holdOrder =
    row.holdOrder ||
    reuseHoldSiblingOrders.value.find((item) => item.id === orderId) ||
    listAllOrders().find((item) => item.id === orderId) ||
    order.value
  return (
    resolveHoldStepSelectValue({
      options: holdStepOptions.value,
      orderId,
      holdStepNo: row.holdStepNo,
      holdOrder,
    }) || ''
  )
}

function holdStepLabelOf(output) {
  const key = holdStepValueOf(output)
  if (!key) return ''
  const hit = (holdStepOptions.value || []).find((opt) => opt.value === key)
  return hit?.label || ''
}

function openHoldStepPicker(output) {
  holdStepPickerOutputId.value = output.id
  holdStepPickerId.value = holdStepValueOf(output)
  holdStepPickerOpen.value = true
}

function onHoldStepPicked(value) {
  const output = visibleOutputs.value.find((row) => row.id === holdStepPickerOutputId.value)
  if (!output) return
  const row = draftOf(output)
  const text = String(value || '').trim()
  if (!text) {
    row.holdStepNo = null
    row.holdOrderId = ''
    row.holdOrder = null
  } else {
    const parsed = parseHoldStepOptionValue(text)
    row.holdStepNo = parsed.stepNo
    row.holdOrderId = parsed.orderId || order.value?.id || ''
    row.holdOrder =
      reuseHoldSiblingOrders.value.find((item) => item.id === parsed.orderId) ||
      listAllOrders().find((item) => item.id === parsed.orderId) ||
      order.value
  }
  row.destinationEquipTouched = false
  syncDestinationFields(output)
}

function locationLabelOf(output) {
  const id = draftOf(output).locationId
  if (!id) return ''
  const hit = placesOf(output).find((row) => row.id === id)
  return hit?.name || id
}

function openLocationPicker(output) {
  const row = draftOf(output)
  const isTank = row.destinationKind === DEST.STOCK_TANK
  locationPickerOutputId.value = output.id
  locationPickerId.value = row.locationId || ''
  locationPickerOptions.value = placesOf(output)
  locationPickerTitle.value = isTank ? '选择储罐' : '选择仓库'
  locationPickerEmptyLabel.value = isTank ? '储罐' : '仓库'
  locationPickerAllowClear.value = !locationRequired(row.disposition)
  locationPickerOpen.value = true
}

function onLocationPicked(locationId) {
  const output = visibleOutputs.value.find((row) => row.id === locationPickerOutputId.value)
  if (!output) return
  draftOf(output).locationId = String(locationId || '').trim()
}

function expectedText(output) {
  const qty = outputExpectedQty(output, order.value)
  if (qty == null) return '待确认数量'
  return `${qty} ${output.unit}`
}

function submit() {
  if (saving.value) return
  saving.value = true
  try {
    const user = getUser()
    if (!orderVisibleToUser(order.value, user) || !canOperateStep(step.value, user)) {
      throw new Error('非本岗阶段，不可产出过账')
    }
    const rows = visibleOutputs.value.map((output) => {
      const d = draftOf(output)
      return {
        outputId: output.id,
        qty: d.qty,
        disposition: d.disposition,
        destinationKind: d.destinationKind,
        locationId: d.locationId,
        equipmentId: d.equipmentId,
        holdStepNo: d.holdStepNo,
        holdOrderId: d.holdOrderId || '',
        content: d.content,
        startAssay: d.startAssay,
        assayHardGate: d.assayHardGate,
        forceNew: d.forceNew,
      }
    })
    if (!rows.length) throw new Error('请从本步选择要登记的产出')
    const result = postOutput(orderId.value, stepNo.value, rows, user?.displayName || '')
    if (result.qcNotes?.length) {
      uni.showToast({ title: result.qcNotes[0], icon: 'none', duration: 2500 })
      setTimeout(() => uni.navigateBack(), 800)
      return
    }
    const stock = rows.filter((row) => isStockOutputDisposition(row.disposition)).length
    const linked = result.linked || []
    const title = result.qcNotes?.length
      ? result.qcNotes[0]
      : linked.length
        ? `已登记，${linked[0]}`
        : stock === rows.length
          ? '产出已入库'
          : '产出已登记'
    uni.showToast({
      title,
      icon: result.qcNotes?.length ? 'none' : 'success',
    })
    setTimeout(() => uni.navigateBack(), 400)
  } catch (error) {
    uni.showToast({ title: error.message, icon: 'none' })
  } finally {
    setTimeout(() => {
      saving.value = false
    }, 400)
  }
}
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  background: $bg-page;
  padding: 24rpx;
  padding-bottom: 48rpx;
}

.card {
  background: $bg-card;
  border-radius: $radius;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.card.skipped {
  opacity: 0.55;
}

.section,
.name {
  display: block;
  font-size: 32rpx;
  font-weight: 600;
}

.section-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.section-link {
  color: $primary;
  font-size: 26rpx;
}

.posted-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 16rpx;
}

.check.locked {
  opacity: 0.7;
}

.include-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.include-row .name {
  flex: 1;
}

.include-label {
  color: $text-secondary;
  font-size: 24rpx;
}

.hint,
.field-label {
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

.field-label {
  margin-top: 20rpx;
  color: $text-primary;
  font-size: 26rpx;
}

.field-opt {
  margin-left: 8rpx;
  color: $text-secondary;
  font-size: 22rpx;
  font-weight: 400;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 12rpx;
}

.chip {
  padding: 10rpx 20rpx;
  border-radius: 999rpx;
  background: $bg-page;
  color: $text-primary;
  font-size: 24rpx;
}

.chip.active {
  background: rgba(48, 112, 104, 0.12);
  color: $primary;
  font-weight: 600;
}

.chip.locked {
  opacity: 0.9;
}

.dest-skip {
  margin-top: 16rpx;
}

.assay-row {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
  margin-top: 20rpx;
}

.check {
  width: 36rpx;
  height: 36rpx;
  margin-top: 4rpx;
  border: 2rpx solid #c9cdd4;
  border-radius: 8rpx;
  text-align: center;
  line-height: 32rpx;
  font-size: 24rpx;
  color: #fff;
  flex-shrink: 0;
}

.check.on {
  background: $primary;
  border-color: $primary;
}

.assay-copy {
  flex: 1;
}

.assay-title {
  display: block;
  font-size: 28rpx;
  color: $text-primary;
}

.input {
  margin-top: 12rpx;
  height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  box-sizing: border-box;
}

.picker-input {
  margin-top: 12rpx;
  height: 64rpx;
  min-height: 64rpx;
  padding: 0 20rpx;
  background: $bg-page;
  border-radius: 12rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  box-sizing: border-box;
  font-size: 28rpx;
  color: $text-primary;
}

.picker-input .placeholder {
  color: #86909c;
}

.picker-arrow {
  flex-shrink: 0;
  color: $primary;
  font-size: 26rpx;
}

.btn {
  margin-top: 16rpx;
  height: 64rpx;
  line-height: 64rpx;
  background: $primary;
  color: #fff;
  font-size: 28rpx;
  border-radius: 12rpx;
}
</style>
