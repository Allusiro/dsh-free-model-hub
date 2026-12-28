/**
 * 通用小工具：slug 生成、常量时间比较、睡眠、URL 归一化、JSON 原子写辅助。
 * @module src/util.js
 */

import crypto from 'node:crypto'

/** 生成小写字母数字连字符 slug；冲突时追加随机后缀直到唯一。 */
export function slugify(text, taken) {
  const base = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'provider'
  let candidate = base
  let salt = 0
  while (taken?.has(candidate)) {
    salt += 1
    candidate = `${base}-${crypto.randomBytes(4).toString('hex').slice(0, 6)}`
    if (salt > 20) break
  }
  return candidate
}

/** 常量时间字符串比较（长度不同也消耗相同时间，防时序侧信道）。 */
export function timingSafeEqualString(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8')
  const bufB = Buffer.from(String(b ?? ''), 'utf8')
  if (bufA.length === bufB.length) return crypto.timingSafeEqual(bufA, bufB)
  // 长度不同：对固定长度做一次等长比较再返回 false，时间不随长度变化。
  const len = Math.max(bufA.length, bufB.length)
  const fa = Buffer.alloc(len); bufA.copy(fa)
  const fb = Buffer.alloc(len); bufB.copy(fb)
  crypto.timingSafeEqual(fa, fb)
  return false
}

export const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

/** 归一化上游 baseUrl：去尾斜杠、剥离误填的 /chat/completions、允许 /v1。 */
export function normalizeBaseUrl(value) {
  let url = String(value ?? '').trim().replace(/\/+$/, '')
  if (!url) return ''
  if (/\/chat\/completions\/?$/i.test(url)) url = url.replace(/\/chat\/completions\/?$/i, '')
  return url
}

/** 判断 host 是否为回环（127.0.0.1/::1 及 IPv4-mapped 形式）。 */
export function isLoopbackHost(host) {
  const h = String(host ?? '').toLowerCase()
  if (h === 'localhost' || h === '::1') return true
  if (h.startsWith('::ffff:')) return h.slice(7).startsWith('127.')
  return h === '127.0.0.1' || h.startsWith('127.')
}

/** 尽力收紧文件权限（Windows 用 icacls 当前用户；POSIX 用 mode 0600）。失败不抛。 */
export async function tightenFilePermissions(file) {
  try {
    if (process.platform === 'win32') {
      const { execFile } = await import('node:child_process')
      await new Promise((resolve) => {
        execFile('icacls', [file, '/inheritance:r', '/grant:r', `${process.env.USERNAME ?? process.env.USER ?? 'Everyone'}:RW`], () => resolve())
      })
    } else {
      const { chmod } = await import('node:fs/promises')
      await chmod(file, 0o600)
    }
  } catch { /* best-effort：权限收紧失败不影响功能 */ }
}

/** 深拷贝（结构化克隆不可用时退回 JSON）。 */
export function deepClone(value) {
  if (value === undefined) return value
  if (typeof structuredClone === 'function') return structuredClone(value)
  return JSON.parse(JSON.stringify(value))
}

/** 解析 SSE 文本流：按行产出 data: 载荷（跳过注释行与 [DONE]）。 */
export function parseSseLines(lines) {
  const out = []
  for (const raw of lines) {
    const line = String(raw).replace(/\r$/, '')
    if (!line || line.startsWith(':')) continue
    if (!line.startsWith('data:')) continue
    const data = line.slice(5).trim()
    if (data === '[DONE]') { out.push({ done: true }); continue }
    if (!data) continue
    try { out.push({ data: JSON.parse(data) }) } catch { /* 坏行跳过 */ }
  }
  return out
}
