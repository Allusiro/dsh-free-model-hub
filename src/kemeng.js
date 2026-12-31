// FreeModel Hub — 可萌中转站（api456.me）扩展渠道。
//
// 可萌基于新版 New API：登录后前端用短效 access_token 调接口，靠 HttpOnly Cookie
// 调 /api/user/auth/refresh 续期。每日签到有 Cloudflare Turnstile 校验，后台无法
// 代替人机验证，所以这里只做：
//   1. 浏览器登录（新窗口登录一次，插件捕获会话 Cookie）；
//   2. 读取余额（体验硬币）与今日签到状态；
//   3. 提供「打开可萌签到」入口，用户在网页手动点签到后，回插件刷新即可。
// 不自动 POST /api/user/checkin，也不接入模型调用。

import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveBrowser } from '../vendor/model-gateway/core/doubao-auth.js'

export const KEMENG_BASE = 'https://api456.me'
export const KEMENG_SIGN_IN_URL = `${KEMENG_BASE}/sign-in`
export const KEMENG_PROFILE_URL = `${KEMENG_BASE}/profile`
export const KEMENG_QUOTA_PER_COIN = 50000 // api456: quota_per_unit=500000, custom_currency_exchange_rate=10

const KEMENG_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const KEMENG_LOGIN_TTL_MS = 10 * 60 * 1000

function timeoutSignal(ms = 20000) {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined
}

function authError(message) {
  const err = new Error(message || '可萌登录已过期，请重新登录')
  err.code = 'AUTH'
  return err
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100
}

function coinText(quota) {
  const n = Number(quota)
  if (!Number.isFinite(n) || n <= 0) return ''
  return String(round2(n / KEMENG_QUOTA_PER_COIN))
}

function shanghaiDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, month: `${parts.year}-${parts.month}` }
}

function cookieMapFromHeader(header) {
  const map = new Map()
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const name = part.slice(0, idx).trim()
    if (!name) continue
    map.set(name, part.slice(idx + 1).trim())
  }
  return map
}

export function mergeKemengCookies(header, setCookies = []) {
  const map = cookieMapFromHeader(header)
  for (const raw of Array.isArray(setCookies) ? setCookies : []) {
    const first = String(raw || '').split(';')[0]
    const idx = first.indexOf('=')
    if (idx <= 0) continue
    const name = first.slice(0, idx).trim()
    if (name) map.set(name, first.slice(idx + 1).trim())
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

/** 从 CDP 的 Network.getAllCookies 结果中筛出 api456.me 的 Cookie 头。 */
export function buildKemengCookieHeader(cookies = []) {
  const map = new Map()
  for (const c of Array.isArray(cookies) ? cookies : []) {
    if (!c || !c.name) continue
    const domain = String(c.domain || '').replace(/^\./, '').toLowerCase()
    if (domain !== 'api456.me' && !domain.endsWith('.api456.me')) continue
    map.set(String(c.name), String(c.value ?? ''))
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

async function readJsonResponse(response) {
  const text = await response.text().catch(() => '')
  if (!text.trim()) return {}
  try { return JSON.parse(text) } catch { return { __raw: text.slice(0, 400) } }
}

// api456 的 Cloudflare 链路偶发 ECONNRESET（一阵一阵，几十秒后恢复），
// 网络层失败自动重试多次，避免把偶发断连当成登录失效。
async function kemengFetch(url, init = {}, timeoutMs = 15000, retries = 8) {
  let lastError = null
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fetch(url, { ...init, signal: timeoutSignal(timeoutMs) })
    } catch (error) {
      lastError = error
      if (attempt < retries) await new Promise(resolve => setTimeout(resolve, 500))
    }
  }
  throw lastError
}

function fetchFailureText(error) {
  const code = error && typeof error === 'object' && error.cause && error.cause.code ? ` (${error.cause.code})` : ''
  return `${error instanceof Error ? error.message : String(error)}${code}`
}

/** 用 Cookie 调 /api/user/auth/refresh 续期；成功后就地更新 credential 并返回它。 */
export async function refreshKemengSession(credential) {
  const cookie = String(credential?.cookie || '').trim()
  if (!cookie) throw authError('可萌登录凭据为空，请重新登录')
  let response
  try {
    response = await kemengFetch(`${KEMENG_BASE}/api/user/auth/refresh`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        cookie,
        origin: KEMENG_BASE,
        referer: `${KEMENG_BASE}/profile`,
        'user-agent': KEMENG_UA,
      },
    }, 15000, 8)
  } catch (error) {
    throw new Error(`可萌会话刷新失败：${fetchFailureText(error)}`)
  }
  const json = await readJsonResponse(response)
  const data = json && typeof json === 'object' ? (json.data && typeof json.data === 'object' ? json.data : null) : null
  if (!response.ok || json?.success === false || !data?.access_token) {
    const message = String(json?.message || json?.code || '').trim()
    if (response.status >= 500 || response.status === 429) {
      throw new Error(message || `可萌会话刷新失败（HTTP ${response.status}）`)
    }
    throw authError(message || '可萌登录已过期，请重新登录')
  }
  const setCookies = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')] : [])
  credential.cookie = mergeKemengCookies(cookie, setCookies)
  credential.accessToken = String(data.access_token)
  const expRaw = Number(data.access_expires_at)
  credential.accessExpiresAtMs = Number.isFinite(expRaw) && expRaw > 0
    ? (expRaw > 1e12 ? expRaw : expRaw * 1000)
    : Date.now() + 10 * 60 * 1000
  const user = (data.user && typeof data.user === 'object') ? data.user : {}
  if (user.id !== undefined && user.id !== null) credential.userId = String(user.id)
  if (user.username) credential.username = String(user.username)
  if (user.display_name) credential.displayName = String(user.display_name)
  if (data.session && typeof data.session === 'object' && data.session.sid) credential.sessionSid = String(data.session.sid)
  return credential
}

async function ensureAccessToken(credential) {
  const expiresAt = Number(credential?.accessExpiresAtMs || 0)
  if (credential?.accessToken && expiresAt - 60_000 > Date.now()) return credential.accessToken
  await refreshKemengSession(credential)
  return credential.accessToken
}

/** 带 Bearer token 调可萌用户接口；401 时自动刷新一次。 */
async function kemengRequest(credential, path, options = {}) {
  let token = await ensureAccessToken(credential)
  let response
  let json = {}
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      origin: KEMENG_BASE,
      referer: `${KEMENG_BASE}/profile`,
      'user-agent': KEMENG_UA,
    }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    try {
      response = await kemengFetch(`${KEMENG_BASE}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      }, 15000, 8)
    } catch (error) {
      throw new Error(`可萌接口请求失败：${fetchFailureText(error)}`)
    }
    json = await readJsonResponse(response)
    if (response.status === 401 && attempt === 0) {
      await refreshKemengSession(credential)
      token = credential.accessToken
      continue
    }
    break
  }
  if (response.status === 401 || response.status === 403) {
    throw authError(json?.message || '可萌登录已过期，请重新登录')
  }
  if (!response.ok || json?.success === false) {
    throw new Error(String(json?.message || `可萌接口 HTTP ${response.status}`).slice(0, 200))
  }
  return json
}

async function fetchKemengUser(credential) {
  const json = await kemengRequest(credential, '/api/user/self')
  const user = json?.data && typeof json.data === 'object' ? json.data : json
  if (!user || typeof user !== 'object' || (user.id === undefined && user.username === undefined && user.quota === undefined)) {
    throw new Error('可萌用户信息返回格式异常')
  }
  return user
}

/** 读取今日签到状态；GET 接口不需要 Turnstile。 */
export async function fetchKemengCheckinStatus(credential) {
  const { month, date } = shanghaiDateParts()
  const json = await kemengRequest(credential, `/api/user/checkin?month=${encodeURIComponent(month)}`)
  const data = json?.data && typeof json.data === 'object' ? json.data : (json || {})
  const stats = data.stats && typeof data.stats === 'object' ? data.stats : {}
  const records = Array.isArray(stats.records) ? stats.records : (Array.isArray(data.records) ? data.records : [])
  const todayRecord = records.find(r => String(r?.checkin_date || '').slice(0, 10) === date) || null
  const checkedToday = stats.checked_in_today === true || data.checked_in_today === true || !!todayRecord
  const rewardQuota = Number(todayRecord?.quota_awarded ?? 0)
  const todayOnly = data.today_only === true || stats.today_only === true
  const todayQuotaRaw = data.today_quota ?? stats.today_quota
  const remainingQuota = todayQuotaRaw && typeof todayQuotaRaw === 'object'
    ? Number(todayQuotaRaw.remaining)
    : (Number.isFinite(Number(todayQuotaRaw)) ? Number(todayQuotaRaw) : NaN)
  return {
    enabled: data.enabled !== false,
    checkedToday,
    rewardCoins: Number.isFinite(rewardQuota) && rewardQuota > 0 ? round2(rewardQuota / KEMENG_QUOTA_PER_COIN) : 0,
    remainingCoins: Number.isFinite(remainingQuota) && remainingQuota >= 0 ? round2(remainingQuota / KEMENG_QUOTA_PER_COIN) : null,
    todayOnly,
    checkinDate: date,
  }
}

export function describeKemengCheckin(status) {
  if (!status || status.enabled === false) return '可萌站点当前未开启每日签到'
  if (status.checkedToday) {
    let text = '今日已签到'
    if (status.rewardCoins > 0) text += `（+${status.rewardCoins} 硬币）`
    if (status.todayOnly) text += ' · 体验额度当日 24:00 清零'
    return text
  }
  return '今日未签到 · 打开可萌签到页面手动签到后点刷新'
}

export function createKemengAdapter() {
  return {
    id: 'kemeng',

    async probe(credential) {
      try {
        const user = await fetchKemengUser(credential)
        const name = String(user.display_name || user.username || credential?.displayName || credential?.username || '可萌账号')
        let detail = '已登录可萌中转站'
        try {
          const status = await fetchKemengCheckinStatus(credential)
          detail = describeKemengCheckin(status)
        } catch { /* 签到状态读取失败不影响登录态判断 */ }
        return { state: 'signed-in', account: name, detail }
      } catch (error) {
        if (error && (error.code === 'AUTH' || error.status === 401 || error.status === 403)) {
          return { state: 'expired', detail: error instanceof Error ? error.message : String(error || '可萌登录已过期') }
        }
        throw error
      }
    },

    async quota(credential) {
      const user = await fetchKemengUser(credential)
      const raw = Number(user.quota)
      if (!Number.isFinite(raw)) throw new Error('可萌未返回体验硬币余额')
      return {
        remaining: round2(raw / KEMENG_QUOTA_PER_COIN),
        total: null,
        frozen: 0,
        note: '体验硬币（每日签到所得当日 24:00 清零）',
        fetchedAtMs: Date.now(),
        credential,
      }
    },

    // 可萌渠道只做签到/余额，不接入模型调用；返回空模型列表让 provider 仍保持 ready。
    async listModels(credential) {
      return { models: [], credential }
    },

    // 手动入口：只读取今日是否已签，不会自动调用 POST /api/user/checkin（Turnstile 校验）。
    async checkIn(credential) {
      const status = await fetchKemengCheckinStatus(credential)
      return {
        credit: 0,
        alreadyCheckedIn: status.checkedToday,
        unavailable: true,
        detail: describeKemengCheckin(status),
        status,
        credential,
      }
    },
  }
}

// ── 浏览器登录：打开 api456.me/sign-in，捕获会话 Cookie 后用 refresh 验证 ─────────

const loginSessions = new Map()

async function waitForDevToolsPort(userDataDir, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const text = await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')
      const port = Number(String(text).split(/\r?\n/)[0])
      if (Number.isInteger(port) && port > 0) return port
    } catch { /* 还没生成 */ }
    await new Promise(resolve => setTimeout(resolve, 400))
  }
  return 0
}

function cdpGetCookies(port) {
  return new Promise((resolve) => {
    const Ctor = globalThis.WebSocket
    if (typeof Ctor !== 'function') return resolve([])
    let settled = false
    const finish = (cookies) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { ws && ws.close() } catch { /* ignore */ }
      resolve(Array.isArray(cookies) ? cookies : [])
    }
    let ws = null
    const timer = setTimeout(() => finish([]), 5000)
    fetch(`http://127.0.0.1:${port}/json/list`, { signal: timeoutSignal(3000) })
      .then(res => res.json())
      .then(targets => {
        const page = (Array.isArray(targets) ? targets : []).find(t => t && t.type === 'page' && t.webSocketDebuggerUrl)
          || (Array.isArray(targets) ? targets : []).find(t => t && t.webSocketDebuggerUrl)
        if (!page?.webSocketDebuggerUrl) return finish([])
        ws = new Ctor(page.webSocketDebuggerUrl)
        let step = 1
        ws.addEventListener('open', () => {
          // 必须先 Network.enable 再 Network.getAllCookies，否则新版 Chrome 会返回空列表。
          try { ws.send(JSON.stringify({ id: step, method: 'Network.enable', params: {} })) } catch { finish([]) }
        })
        ws.addEventListener('message', (event) => {
          let msg = null
          try { msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data)) } catch { return }
          if (!msg || typeof msg.id !== 'number') return
          if (msg.id === 1) {
            if (msg.error) return finish([])
            step = 2
            try { ws.send(JSON.stringify({ id: 2, method: 'Network.getAllCookies', params: {} })) } catch { finish([]) }
          } else if (msg.id === 2) {
            finish(msg.result?.cookies || [])
          }
        })
        ws.addEventListener('error', () => finish([]))
        ws.addEventListener('close', () => finish([]))
      })
      .catch(() => finish([]))
  })
}

async function closeKemengSession(session) {
  if (!session) return
  loginSessions.delete(session.loginId)
  try { session.child?.kill?.() } catch { /* ignore */ }
  await new Promise(resolve => setTimeout(resolve, 250))
  try { await rm(session.userDataDir, { recursive: true, force: true }) } catch { /* Chrome 可能仍占用，留给系统临时清理 */ }
}

export async function cancelKemengLogin(loginId) {
  const session = loginSessions.get(loginId)
  if (!session) return false
  await closeKemengSession(session)
  return true
}

function accountIdForKemeng(userId, cookie) {
  const basis = String(userId || '') || String(cookie || '')
  const hash = createHash('sha256').update(basis).digest('hex').slice(0, 10)
  return `kemeng-${hash}`
}

export async function startKemengLogin() {
  const executable = process.env.DSH_KEMENG_BROWSER || resolveBrowser()
  if (!executable) throw new Error('未找到可用的 Chrome / Edge 浏览器，请先安装浏览器后重试')
  const userDataDir = await mkdtemp(join(tmpdir(), 'fmh-kemeng-'))
  const args = [
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--new-window',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    KEMENG_SIGN_IN_URL,
  ]
  const child = spawn(executable, args, { stdio: 'ignore', detached: true })
  child.unref?.()
  const port = await waitForDevToolsPort(userDataDir)
  if (!port) {
    try { child.kill() } catch { /* ignore */ }
    try { await rm(userDataDir, { recursive: true, force: true }) } catch { /* ignore */ }
    throw new Error('可萌登录窗口启动失败（浏览器未开放调试端口）')
  }
  const loginId = randomUUID()
  const session = { loginId, child, userDataDir, port, startedAt: Date.now(), lastRefreshAt: 0 }
  loginSessions.set(loginId, session)
  const timer = setTimeout(() => { void closeKemengSession(session) }, KEMENG_LOGIN_TTL_MS)
  timer.unref?.()
  return { loginId, verificationUri: KEMENG_SIGN_IN_URL, expiresIn: 600, browser: true }
}

export async function pollKemengLogin(loginId) {
  const session = loginSessions.get(loginId)
  if (!session) return { done: true, error: '登录会话不存在或已过期，请重新发起' }
  if (Date.now() - session.startedAt > KEMENG_LOGIN_TTL_MS) {
    await closeKemengSession(session)
    return { done: true, error: '登录等待超时，请重新发起' }
  }
  const cookies = await cdpGetCookies(session.port)
  const cookieHeader = buildKemengCookieHeader(cookies)
  const names = cookieMapFromHeader(cookieHeader)
  if (!names.has('session') && !names.has('new_api_has_session') && !names.has('new_api_refresh')) return { done: false }
  // 登录后先等 Cookie 落盘，再验证 refresh；refresh 成功才认为拿到有效登录态。
  if (Date.now() - session.lastRefreshAt < 1200) return { done: false }
  session.lastRefreshAt = Date.now()
  const credential = { kind: 'cookie', cookie: cookieHeader }
  try {
    await refreshKemengSession(credential)
  } catch (error) {
    if (error && error.code === 'AUTH') return { done: false }
    return { done: false }
  }
  const userId = credential.userId || ''
  const label = credential.displayName || credential.username || '可萌账号'
  const account = {
    id: accountIdForKemeng(userId, credential.cookie),
    label,
    credential,
  }
  await closeKemengSession(session)
  return { done: true, account }
}
