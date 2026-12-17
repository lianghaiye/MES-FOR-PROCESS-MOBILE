/**
 * 生产侧单位：主产品/物料主单位为账本尺子；同量纲可换算，跨质量/体积不自动换。
 * 与 Web `src/utils/productionUnit.js` 对齐（自含质量/体积换算，不依赖 metalWeightCalc）。
 */

const UNIT_ALIASES = {
  吨: 't',
  公斤: 'kg',
  千克: 'kg',
  克: 'g',
  升: 'L',
  毫升: 'mL',
  ml: 'mL',
  l: 'L',
  立方米: 'm3',
  'm³': 'm3',
}

function roundNumber(n, digits = 6) {
  const x = Number(n)
  if (!Number.isFinite(x)) return null
  const m = 10 ** digits
  return Math.round(x * m) / m
}

export function normalizeProductionUnit(unit) {
  const raw = String(unit || '').trim()
  if (!raw) return ''
  return UNIT_ALIASES[raw] || raw
}

export function sameProductionUnit(left, right) {
  const a = normalizeProductionUnit(left).toLowerCase()
  const b = normalizeProductionUnit(right).toLowerCase()
  return Boolean(a) && a === b
}

function massToKg(qty, unit) {
  const n = Number(qty)
  if (!(n >= 0) || !Number.isFinite(n)) return null
  if (unit === 'g') return n / 1000
  if (unit === 'kg') return n
  if (unit === 't') return n * 1000
  return null
}

function kgToMassUnit(kg, unit) {
  const n = Number(kg)
  if (!(n >= 0) || !Number.isFinite(n)) return null
  if (unit === 'g') return roundNumber(n * 1000, 6)
  if (unit === 'kg') return roundNumber(n, 6)
  if (unit === 't') return roundNumber(n / 1000, 9)
  return null
}

function convertMassUnits(qty, fromUnit, toUnit) {
  const kg = massToKg(qty, fromUnit)
  if (kg == null) return null
  return kgToMassUnit(kg, toUnit)
}

function volumeToLiters(qty, unit) {
  const n = Number(qty)
  if (!(n >= 0) || !Number.isFinite(n)) return null
  if (unit === 'mL') return n / 1000
  if (unit === 'L') return n
  if (unit === 'm3') return n * 1000
  return null
}

function litersToVolumeUnit(liters, unit) {
  const n = Number(liters)
  if (!(n >= 0) || !Number.isFinite(n)) return null
  if (unit === 'mL') return roundNumber(n * 1000, 6)
  if (unit === 'L') return roundNumber(n, 6)
  if (unit === 'm3') return roundNumber(n / 1000, 9)
  return null
}

function convertVolumeUnits(qty, fromUnit, toUnit) {
  const liters = volumeToLiters(qty, fromUnit)
  if (liters == null) return null
  return litersToVolumeUnit(liters, toUnit)
}

/** 同量纲换算；无法换算返回 null */
export function convertCompatibleUnits(qty, fromUnit, toUnit) {
  const from = normalizeProductionUnit(fromUnit)
  const to = normalizeProductionUnit(toUnit)
  if (!(Number(qty) >= 0) || !Number.isFinite(Number(qty))) return null
  if (!from || !to) return null
  if (sameProductionUnit(from, to)) return Number(qty)
  const mass = convertMassUnits(qty, from, to)
  if (mass != null) return mass
  return convertVolumeUnits(qty, from, to)
}

export function unitsComparable(left, right) {
  if (sameProductionUnit(left, right)) return true
  return convertCompatibleUnits(1, left, right) != null
}

/**
 * 把数量换到目标单位后再比较。
 * @returns {{ ok: boolean, qty?: number, message?: string }}
 */
export function qtyInUnit(qty, fromUnit, toUnit) {
  if (sameProductionUnit(fromUnit, toUnit)) {
    return { ok: true, qty: Number(qty) }
  }
  const converted = convertCompatibleUnits(qty, fromUnit, toUnit)
  if (converted == null) {
    return {
      ok: false,
      message: `单位「${fromUnit || '—'}」与「${toUnit || '—'}」无法换算`,
    }
  }
  return { ok: true, qty: converted }
}

export function formatQtyWithUnit(qty, unit, formatQty = (n) => n) {
  if (qty == null || qty === '') return '—'
  const text = typeof formatQty === 'function' ? formatQty(qty) : String(qty)
  const u = String(unit || '').trim()
  return u ? `${text} ${u}` : String(text)
}
