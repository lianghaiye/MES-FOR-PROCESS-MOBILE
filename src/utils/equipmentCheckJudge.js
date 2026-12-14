/**
 * 点检/巡检执行判定（对齐 WEB equipmentCheckJudge，精简版）
 */

export const CHECK_ITEM_CONCLUSION = {
  OK: '正常',
  ABNORMAL: '异常',
  WATCH: '待观察',
}

const DEFAULT_MANUAL_OPTIONS = [
  { label: '正常', value: '正常', conclusion: CHECK_ITEM_CONCLUSION.OK },
  { label: '异常', value: '异常', conclusion: CHECK_ITEM_CONCLUSION.ABNORMAL },
  { label: '待观察', value: '待观察', conclusion: CHECK_ITEM_CONCLUSION.WATCH },
]

function inferMode(item = {}) {
  const rule = String(item.judgeRule || '').trim()
  if (rule === 'manual') return 'manual'
  if (rule === 'range') return 'range'
  if (rule === 'optionPass' || rule === 'equals') return 'option'
  if (rule === 'none') return 'record'
  if (item.checkType === '数值' || item.type === 'number') return 'range'
  if (item.checkType === '勾选' || item.checkType === '选项') return 'manual'
  return 'manual'
}

/** 方案/指标字段 → 执行态判定元数据 */
export function getCheckItemJudgeMeta(item = {}) {
  const mode = inferMode(item)

  if (mode === 'manual') {
    const raw = Array.isArray(item.manualOptionItems) ? item.manualOptionItems : []
    const options = raw.length
      ? raw
          .map((o) => {
            const value = String(o.value || o.label || '').trim()
            if (!value) return null
            let conclusion = CHECK_ITEM_CONCLUSION.OK
            const result = o.result || o.conclusion || ''
            if (result === 'fail' || result === '异常' || value === '异常') {
              conclusion = CHECK_ITEM_CONCLUSION.ABNORMAL
            } else if (result === 'partial' || result === '待观察' || value === '待观察') {
              conclusion = CHECK_ITEM_CONCLUSION.WATCH
            }
            return { label: value, value, conclusion }
          })
          .filter(Boolean)
      : DEFAULT_MANUAL_OPTIONS.slice()
    return { mode: 'manual', options }
  }

  if (mode === 'option') {
    const passSet = new Set((item.passOptions || []).map((o) => String(o).trim()).filter(Boolean))
    let labels = (item.options || [])
      .map((v) => (typeof v === 'string' ? v : v?.value))
      .map((v) => String(v || '').trim())
      .filter(Boolean)
    if (!labels.length) {
      labels = ['正常', '异常', '待观察']
      passSet.add('正常')
    }
    return {
      mode: 'option',
      options: labels.map((label) => ({
        label,
        value: label,
        conclusion: passSet.has(label)
          ? CHECK_ITEM_CONCLUSION.OK
          : label === '待观察'
            ? CHECK_ITEM_CONCLUSION.WATCH
            : CHECK_ITEM_CONCLUSION.ABNORMAL,
      })),
    }
  }

  if (mode === 'range') {
    return { mode: 'range', options: [] }
  }

  return { mode: 'record', options: [] }
}

function evaluateRange(item, rawValue) {
  if (rawValue === undefined || rawValue === null || rawValue === '') return ''
  const num = Number(rawValue)
  if (!Number.isFinite(num)) return ''
  const min = item.standardMin ?? item.min
  const max = item.standardMax ?? item.max
  const hasMin = min !== '' && min != null
  const hasMax = max !== '' && max != null
  if (!hasMin && !hasMax) {
    // 从标准文案兜底解析 ≤60 / ≥10 / 10~60
    const text = String(item.standard || item.standardText || '')
    const le = text.match(/[≤<=]\s*([\d.]+)/)
    const ge = text.match(/[≥>=]\s*([\d.]+)/)
    const range = text.match(/([\d.]+)\s*[~～\-]\s*([\d.]+)/)
    if (range) {
      if (num < Number(range[1]) || num > Number(range[2])) return 'fail'
      return 'pass'
    }
    if (le && num > Number(le[1])) return 'fail'
    if (ge && num < Number(ge[1])) return 'fail'
    if (le || ge) return 'pass'
    return ''
  }
  if (hasMin && num < Number(min)) return 'fail'
  if (hasMax && num > Number(max)) return 'fail'
  return 'pass'
}

/** 根据录入解析最终结论 */
export function resolveCheckItemConclusion(item = {}, draft = {}) {
  const meta = getCheckItemJudgeMeta(item)
  if (meta.mode === 'manual' || meta.mode === 'option') {
    const hit = meta.options.find((o) => o.value === draft.optionValue)
    if (hit) return hit.conclusion
    if (draft.conclusion) return draft.conclusion
    return CHECK_ITEM_CONCLUSION.OK
  }
  if (meta.mode === 'range') {
    const ev = evaluateRange(item, draft.value)
    if (ev === 'fail') return CHECK_ITEM_CONCLUSION.ABNORMAL
    if (ev === 'pass') return CHECK_ITEM_CONCLUSION.OK
    return draft.conclusion || CHECK_ITEM_CONCLUSION.OK
  }
  return CHECK_ITEM_CONCLUSION.OK
}

export function emptyCheckItemDraft(item = {}) {
  const meta = getCheckItemJudgeMeta(item)
  const defaultOpt =
    meta.options.find((o) => o.conclusion === CHECK_ITEM_CONCLUSION.OK) || meta.options[0]
  return {
    optionValue: defaultOpt?.value || '',
    conclusion: defaultOpt?.conclusion || CHECK_ITEM_CONCLUSION.OK,
    value: '',
    note: '',
  }
}

export function isItemFilled(item, draft) {
  if (!draft) return false
  const meta = getCheckItemJudgeMeta(item)
  if (meta.mode === 'range') {
    return draft.value !== undefined && draft.value !== null && String(draft.value).trim() !== ''
  }
  if (meta.mode === 'manual' || meta.mode === 'option') {
    return !!String(draft.optionValue || '').trim()
  }
  return true
}

export function conclusionTagClass(conclusion) {
  if (conclusion === CHECK_ITEM_CONCLUSION.ABNORMAL) return 'tag-fail'
  if (conclusion === CHECK_ITEM_CONCLUSION.WATCH) return 'tag-watch'
  if (conclusion === CHECK_ITEM_CONCLUSION.OK) return 'tag-ok'
  return 'tag-pending'
}
