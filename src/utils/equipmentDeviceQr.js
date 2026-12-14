/**
 * 解析设备二维码（与 WEB buildDeviceQrPayload 约定一致）
 * 示例：idom://equipment/device?code=EQ-CNC-001
 * 亦兼容纯设备编码 / URL 中的 code 参数
 */

export function buildDeviceQrPayload(code) {
  const c = String(code || '').trim()
  return c ? `idom://equipment/device?code=${encodeURIComponent(c)}` : ''
}

/**
 * @param {string} raw 扫码原文
 * @returns {{ ok: boolean, code?: string, message?: string }}
 */
export function parseDeviceQrPayload(raw) {
  const text = String(raw || '').trim()
  if (!text) return { ok: false, message: '未识别到有效内容' }

  // idom://equipment/device?code=XXX
  const idom = text.match(/^idom:\/\/equipment\/device\?(.*)$/i)
  if (idom) {
    const params = new URLSearchParams(idom[1])
    const code = String(params.get('code') || '').trim()
    if (code) return { ok: true, code }
    return { ok: false, message: '二维码缺少设备编码' }
  }

  // http(s) 链接带 code=
  try {
    if (/^https?:\/\//i.test(text)) {
      const u = new URL(text)
      const code = String(u.searchParams.get('code') || u.searchParams.get('deviceCode') || '').trim()
      if (code) return { ok: true, code }
    }
  } catch {
    /* ignore */
  }

  // JSON { code: 'EQ-...' }
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text)
      const code = String(obj.code || obj.deviceCode || '').trim()
      if (code) return { ok: true, code }
    } catch {
      /* ignore */
    }
  }

  // 纯编码：字母数字与常见分隔符
  if (/^[A-Za-z0-9][A-Za-z0-9._\-/#]{1,63}$/.test(text)) {
    return { ok: true, code: text }
  }

  return { ok: false, message: '无法识别为设备二维码' }
}
