/** 批次二维码：`批次号|批次数量`；兼容只扫批次号 */

export function parseBatchQrPayload(raw) {
  const text = String(raw || '').trim()
  if (!text) return { batchNo: '', qty: null, raw: text }
  const idx = text.lastIndexOf('|')
  if (idx <= 0) return { batchNo: text, qty: null, raw: text }
  const batchNo = text.slice(0, idx).trim()
  const qty = Number(text.slice(idx + 1).trim())
  return {
    batchNo: batchNo || text,
    qty: Number.isFinite(qty) ? qty : null,
    raw: text,
  }
}
