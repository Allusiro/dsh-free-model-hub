// FreeModel Hub — 扩展账号渠道运行时。
//
// 负责 7 个「每日免费 / 签到」平台的账号状态、余额、模型目录、签到与聊天转发：
//   ModelScope（魔搭）、Cloudflare Workers AI（原生 API Key 适配）
//   秒悟 Meoo、WorkBuddy、WPS 灵犀、商汤小浣熊、豆包（复用 MIT 许可的 model-gateway 适配器）
//
// 与 channel-pack 的 10 个渠道相互独立：不依赖 DSH 的 channel-pack / connection 服务，
// 模型仍以 account/<provider>/<model> 的形式出现在 FreeModel Hub 的模型目录中。

import { createHash } from 'node:crypto'
import { createJsonFileStore } from './store.js'
import { applyChatTokenSavers, tryLocalAnswer } from './token-saver-runtime.js'
import {
  EXTENDED_PROVIDERS,
  EXTENDED_PROVIDER_BY_ID,
  EXTENDED_PROVIDER_IDS,
  isExtendedProvider,
} from './extended-providers.js'
import { createModelScopeAdapter, createCloudflareAdapter } from './extended-adapters.js'
import { createMeooAdapter } from '../vendor/model-gateway/adapters/meoo.js'
import { createWorkBuddyAdapter } from '../vendor/model-gateway/adapters/workbuddy.js'
import { createLingxiAdapter } from '../vendor/model-gateway/adapters/lingxi.js'
import { createRaccoonAdapter } from '../vendor/model-gateway/adapters/raccoon.js'
import {
  accountFromCredential as doubaoAccountFromCredential,
  createDoubaoAdapter,
  onDoubaoLogin,
  onDoubaoLogout,
} from '../vendor/model-gateway/adapters/doubao.js'
import {
  disposeLogins,
  pollDoubaoLogin,
  pollLingxiLogin,
  pollMeooLogin,
  pollRaccoonLogin,
  pollWorkBuddyLogin,
  startDoubaoLogin,
  startLingxiLogin,
  startMeooLogin,
  startRaccoonLogin,
  startWorkBuddyLogin,
} from '../vendor/model-gateway/core/login.js'
import {
  clearCredentials as clearDoubaoCredentials,
  hasCredentials as hasDoubaoCredentials,
} from '../vendor/model-gateway/core/doubao-auth.js'
import { startWorkBuddyShim } from '../vendor/model-gateway/core/workbuddy-shim.js'
import { startLingxiShim } from '../vendor/model-gateway/core/lingxi-shim.js'
import { createDoubaoShim } from '../vendor/model-gateway/core/doubao-shim.js'
import { buildChatBody, streamUpstreamChat } from './forward.js'

const STORE_FILE = 'extended-accounts.json'
const MIN_CONTEXT = 131072
const REFRESH_TTL_MS = 30_000
const MAX_MODELS = 160
const STATE_VERSION = 4

const DEFAULT_STATE = () => ({ version: STATE_VERSION, providers: {} })

function nowMs() { return Date.now() }

function errText(error) {
  return error instanceof Error ? error.message : String(error || '未知错误')
}

function isAuthishError(error) {
  if (!error) return false
  if (error.code === 'AUTH' || error.kind === 'auth' || error.status === 401 || error.status === 403) return true
  return /unauthor|forbidden|invalid.?token|token.?expired|401|403|登录已过期|未登录|鉴权|没有登录/i.test(errText(error))
}

function cleanQuota(raw) {
  if (!raw || typeof raw !== 'object') return null
  const { credential: _credential, ...rest } = raw
  const quota = { ...rest }
  if (!Number.isFinite(Number(quota.fetchedAtMs))) quota.fetchedAtMs = nowMs()
  return quota
}

function normalizeModel(model) {
  if (!model || typeof model !== 'object') return null
  const id = String(model.id || model.modelId || model.model || '').trim()
  if (!id) return null
  const contextRaw = Number(
    model.contextWindow ?? model.context_window ?? model.maxContextTokens ?? model.context?.contextWindow ?? 0
  )
  const maxRaw = Number(model.maxTokens ?? model.max_output_tokens ?? model.defaultMaxTokens ?? 0)
  return {
    ...model,
    id,
    name: String(model.name || model.displayName || id),
    contextWindow: Math.max(Number.isFinite(contextRaw) && contextRaw > 0 ? Math.floor(contextRaw) : MIN_CONTEXT, MIN_CONTEXT),
    maxTokens: Number.isFinite(maxRaw) && maxRaw > 0 ? Math.min(Math.max(Math.floor(maxRaw), 1024), 131072) : 8192,
    vision: model.vision === true || (Array.isArray(model.inputModalities) && model.inputModalities.includes('image')) || undefined,
    reasoning: model.reasoning === true || !!model.reasoningEffort || undefined,
    badge: model.badge || model.billingLabel || model.limitLabel || '',
    note: model.note || model.promo || '',
  }
}

function normalizeModelList(value) {
  const list = Array.isArray(value) ? value : Array.isArray(value?.models) ? value.models : []
  const seen = new Set()
  const out = []
  for (const item of list) {
    const m = normalizeModel(item)
    if (!m || seen.has(m.id)) continue
    seen.add(m.id)
    out.push(m)
    if (out.length >= MAX_MODELS) break
  }
  return out
}

function accountFingerprint(credential) {
  try {
    const basis = [
      credential?.uid, credential?.userId, credential?.nickname,
      credential?.refreshToken, credential?.accessToken, credential?.token,
      credential?.apiKey, credential?.accountId,
    ].map(v => String(v ?? '')).join('|')
    return createHash('sha256').update(basis).digest('hex').slice(0, 12)
  } catch { return '' }
}

export function createExtendedAccounts({ logger, getSettings, recordSavings: recordSaver } = {}) {
  const warn = (...args) => { try { logger?.warn?.(...args) } catch { /* ignore */ } }
  const info = (...args) => { try { logger?.info?.(...args) } catch { /* ignore */ } }

  const store = createJsonFileStore(STORE_FILE, DEFAULT_STATE())

  // ── state ──────────────────────────────────────────────────────────────────
  function rawState() {
    const current = store.read()
    if (!current || typeof current !== 'object') return DEFAULT_STATE()
    if (!current.providers || typeof current.providers !== 'object') current.providers = {}
    if (typeof current.version !== 'number') current.version = STATE_VERSION
    return current
  }

  /**
   * 0.4.3：清空旧版 Meoo 富目录缓存的时间戳；
   * 0.6.2：清空 ModelScope 旧缓存（去掉 :auto 与 ≤200B 模型）；
   * 0.6.3：强制刷新 ModelScope 余额/签到信息，移除已下线的豆包与商汤小浣熊扩展渠道状态。
   */
  function migrateState() {
    const state = rawState()
    const version = Number(state.version) || 1
    if (version >= STATE_VERSION) return
    state.version = STATE_VERSION
    const meoo = state.providers && state.providers.meoo
    if (meoo && typeof meoo === 'object') {
      meoo.lastRefreshAt = 0
      meoo.modelsUpdatedAt = 0
    }
    const modelscope = state.providers && state.providers.modelscope
    if (modelscope && typeof modelscope === 'object') {
      if (version < 3) modelscope.models = []
      if (Array.isArray(modelscope.accounts)) {
        for (const acc of modelscope.accounts) {
          if (!acc || typeof acc !== 'object') continue
          acc.quota = null
          acc.quotaError = ''
        }
      }
      modelscope.lastRefreshAt = 0
      modelscope.modelsUpdatedAt = 0
    }
    if (state.providers && typeof state.providers === 'object') {
      delete state.providers.doubao
      delete state.providers.xiaohuanxiong
    }
    store.set(state)
  }

  function ensureProvider(pid) {
    const state = rawState()
    let st = state.providers[pid]
    if (!st || typeof st !== 'object') st = {}
    if (!Array.isArray(st.accounts)) st.accounts = []
    if (typeof st.enabled !== 'boolean') st.enabled = true
    if (typeof st.activeAccountId !== 'string') st.activeAccountId = ''
    if (!Array.isArray(st.models)) st.models = []
    st.models = st.models.map(normalizeModel).filter(Boolean)
    state.providers[pid] = st
    return st
  }

  function persist() {
    const state = rawState()
    for (const pid of EXTENDED_PROVIDER_IDS) ensureProvider(pid)
    store.set(state)
    rebuildRows()
    scheduleOnChange()
  }

  let onChange = null
  let onChangeScheduled = false
  function scheduleOnChange() {
    if (typeof onChange !== 'function' || onChangeScheduled) return
    onChangeScheduled = true
    queueMicrotask(() => {
      onChangeScheduled = false
      try { onChange() } catch { /* ignore */ }
    })
    setTimeout(() => { onChangeScheduled = false }, 1500).unref?.()
  }
  function setOnChange(fn) { onChange = fn }

  function allProviderStates() {
    for (const pid of EXTENDED_PROVIDER_IDS) ensureProvider(pid)
    return rawState().providers
  }

  // ── adapters ───────────────────────────────────────────────────────────────
  const adapters = {
    modelscope: createModelScopeAdapter(),
    cloudflare: createCloudflareAdapter(),
    meoo: createMeooAdapter(),
    workbuddy: createWorkBuddyAdapter({ warn }),
    lingxi: createLingxiAdapter(),
  }

  // WorkBuddy / Lingxi 需要本地 shim 做协议转换；豆包需要本地 shim 做 SSE 翻译。
  let shimsPromise = null
  const wbRefreshAt = new Map()
  let workbuddyShim = null
  let lingxiShim = null
  let doubaoShim = null
  let doubaoBase = ''

  function activeAccount(pid) {
    if (!isExtendedProvider(pid)) return undefined
    if (pid === 'doubao') {
      return hasDoubaoCredentials()
        ? { id: 'doubao-local', label: '豆包网页登录', credential: doubaoAccountFromCredential().credential }
        : undefined
    }
    const st = ensureProvider(pid)
    const usable = (a) => a && a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out'
    let acc = st.accounts.find(a => a.id === st.activeAccountId)
    if (!usable(acc)) acc = st.accounts.find(usable)
    if (!acc && st.accounts.length > 0 && !st.accounts[0].state) acc = st.accounts[0]
    if (acc && st.activeAccountId !== acc.id) {
      st.activeAccountId = acc.id
      rawState().providers[pid] = st
    }
    return acc
  }

  async function activeCredential(pid) {
    const acc = activeAccount(pid)
    if (!acc) throw new Error(`${EXTENDED_PROVIDER_BY_ID[pid]?.name || pid} 还没有登录/配置凭据`)
    return acc.credential
  }

  function adoptCredential(pid, accountId, next) {
    if (!next || pid === 'doubao') return
    const st = ensureProvider(pid)
    const acc = st.accounts.find(a => a.id === accountId)
    if (acc) acc.credential = next
  }

  async function ensureShims() {
    if (shimsPromise) return shimsPromise
    shimsPromise = (async () => {
      try {
        workbuddyShim = await startWorkBuddyShim({
          warn,
          credential: async (accountId) => {
            const st = ensureProvider('workbuddy')
            const acc = (accountId && st.accounts.find(a => a.id === accountId)) || activeAccount('workbuddy')
            if (!acc) throw new Error('WorkBuddy 还没有登录账号')
            let cred = acc.credential
            const expiresAt = Number(cred?.expiresAtMs) || 0
            const lastTry = wbRefreshAt.get(acc.id) || 0
            if (expiresAt > 0 && expiresAt - nowMs() < 10 * 60 * 1000 && nowMs() - lastTry > 60 * 1000
              && typeof adapters.workbuddy.refresh === 'function') {
              wbRefreshAt.set(acc.id, nowMs())
              try {
                const next = await adapters.workbuddy.refresh(cred)
                if (next) {
                  cred = next
                  adoptCredential('workbuddy', acc.id, cred)
                  persist()
                }
              } catch { /* 交给上游错误提示；下次请求再试 */ }
            }
            return cred
          },
          persistCredential: async (accountId, next) => {
            adoptCredential('workbuddy', accountId, next)
            persist()
          },
        })
      } catch (error) {
        warn('WorkBuddy shim 启动失败：' + errText(error))
      }
      try {
        lingxiShim = await startLingxiShim({
          warn,
          credential: async (accountId) => {
            const st = ensureProvider('lingxi')
            const acc = (accountId && st.accounts.find(a => a.id === accountId)) || activeAccount('lingxi')
            if (!acc) throw new Error('WPS 灵犀还没有登录账号')
            return acc.credential
          },
        })
      } catch (error) {
        warn('WPS 灵犀 shim 启动失败：' + errText(error))
      }
    })()
    return shimsPromise
  }

  // ── refresh ────────────────────────────────────────────────────────────────
  const inflight = new Map()

  function addOrUpdateAccount(pid, account) {
    if (!account || !account.id) return
    const st = ensureProvider(pid)
    const existing = st.accounts.find(a => a.id === account.id)
    if (existing) {
      existing.credential = account.credential ?? existing.credential
      if (account.label) existing.label = account.label
      if (account.sourcePath) existing.sourcePath = account.sourcePath
    } else {
      st.accounts.push({
        id: String(account.id),
        label: String(account.label || account.id),
        credential: account.credential,
        state: 'signed-in',
        enabled: true,
        addedAt: nowMs(),
        ...(account.sourcePath ? { sourcePath: account.sourcePath } : {}),
      })
    }
    if (!st.activeAccountId) st.activeAccountId = String(account.id)
    rawState().providers[pid] = st
  }

  async function importWorkBuddyNative(st) {
    if (pidHasAccounts('workbuddy')) return
    try {
      let found = await adapters.workbuddy.discoverNative?.()
      if (!Array.isArray(found) || found.length === 0) found = await adapters.workbuddy.discoverBackups?.()
      for (const item of Array.isArray(found) ? found : []) addOrUpdateAccount('workbuddy', item)
      if (st.accounts.length > 0) info('已从本机 WorkBuddy 客户端导入登录态')
    } catch { /* 没装客户端是正常情况 */ }
  }

  function pidHasAccounts(pid) {
    const st = ensureProvider(pid)
    return st.accounts.length > 0
  }

  async function refreshProvider(pid, opts = {}) {
    if (!isExtendedProvider(pid)) throw new Error('未知扩展渠道：' + pid)
    if (inflight.has(pid)) return inflight.get(pid)
    const task = (async () => {
      const st = ensureProvider(pid)
      const adapter = adapters[pid]
      const now = nowMs()
      if (!opts.force && st.lastRefreshAt && now - st.lastRefreshAt < REFRESH_TTL_MS) return
      st.lastRefreshAt = now
      let lastError = ''

      if (pid === 'doubao') {
        try {
          const auth = await adapter.probe()
          if (auth?.state === 'signed-in' || hasDoubaoCredentials()) {
            try {
              const quotaRaw = await adapter.quota()
              st.quota = cleanQuota(quotaRaw)
              st.quotaError = ''
            } catch (error) { st.quotaError = errText(error) }
            try {
              const listed = await adapter.listModels()
              const models = normalizeModelList(listed)
              if (models.length > 0) {
                st.models = models
                st.modelsUpdatedAt = nowMs()
              }
            } catch (error) { lastError = errText(error) }
          } else {
            st.models = []
            st.quota = null
          }
        } catch (error) { lastError = errText(error) }
        st.lastError = lastError
        rawState().providers[pid] = st
        persist()
        return
      }

      if (pid === 'workbuddy') {
        await importWorkBuddyNative(st)
        if (st.accounts.length === 0) {
          st.models = []
          st.lastError = ''
          st.lastRefreshAt = nowMs()
          rawState().providers[pid] = st
          persist()
          return
        }
      }

      if (st.accounts.length === 0) {
        st.models = []
        st.lastError = ''
        rawState().providers[pid] = st
        persist()
        return
      }

      for (const acc of st.accounts) {
        let auth = null
        try {
          auth = await adapter.probe(acc.credential)
          if ((!auth || auth.state !== 'signed-in') && typeof adapter.refresh === 'function') {
            try {
              const refreshed = await adapter.refresh(acc.credential)
              if (refreshed) {
                acc.credential = refreshed
                auth = await adapter.probe(acc.credential)
              }
            } catch { /* refresh 失败则沿用初次 probe 结果 */ }
          }
        } catch (error) {
          if (isAuthishError(error)) {
            auth = { state: 'expired', detail: errText(error) }
          } else {
            acc.state = acc.state || 'signed-in'
            acc.error = errText(error)
            acc.stateDetail = errText(error)
            continue
          }
        }
        acc.state = (auth && auth.state) || 'signed-in'
        acc.stateDetail = String((auth && (auth.detail || auth.reason)) || '')
        acc.error = acc.state === 'expired' || acc.state === 'signed-out' ? acc.stateDetail : ''
        const nm = auth && (auth.account || auth.accountName)
        if (typeof nm === 'string' && nm.trim() !== '') acc.nickname = nm.trim()
        acc.lastProbeAt = nowMs()
      }

      const usable = st.accounts.filter(a => a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out')
      if (usable.length === 0) {
        st.models = []
        st.activeAccountId = ''
        st.lastError = st.accounts.map(a => a.error || a.stateDetail).filter(Boolean).join('；')
        rawState().providers[pid] = st
        persist()
        return
      }
      if (!usable.some(a => a.id === st.activeAccountId)) st.activeAccountId = usable[0].id

      // 余额：最多查前 4 个可用账号，避免账号多时刷新过慢。
      for (const acc of usable.slice(0, 4)) {
        if (typeof adapter.quota !== 'function') break
        try {
          const raw = await adapter.quota(acc.credential)
          if (raw?.credential) adoptCredential(pid, acc.id, raw.credential)
          acc.quota = cleanQuota(raw)
          acc.quotaError = ''
        } catch (error) {
          acc.quotaError = errText(error)
          if (isAuthishError(error)) acc.state = 'expired'
        }
      }

      // 模型目录：用当前账号尝试；失败时尝试下一个可用账号。
      const tryAccounts = [
        ...usable.filter(a => a.id === st.activeAccountId),
        ...usable.filter(a => a.id !== st.activeAccountId),
      ]
      let listed = false
      for (const acc of tryAccounts) {
        try {
          const result = await adapter.listModels(acc.credential)
          if (result?.credential) adoptCredential(pid, acc.id, result.credential)
          const models = normalizeModelList(result)
          if (models.length > 0) {
            st.models = models
            st.modelsUpdatedAt = nowMs()
            st.activeAccountId = acc.id
            listed = true
            break
          }
        } catch (error) {
          if (isAuthishError(error)) acc.state = 'expired'
          acc.error = errText(error)
          lastError = errText(error)
        }
      }
      if (!listed) {
        const stillUsable = st.accounts.filter(a => a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out')
        if (stillUsable.length === 0) st.models = []
        if (lastError) st.lastError = lastError
      } else {
        st.lastError = ''
      }
      rawState().providers[pid] = st
      persist()
    })()
    inflight.set(pid, task)
    try { await task } finally { inflight.delete(pid) }
  }

  async function refresh(providerId, opts = {}) {
    if (providerId && isExtendedProvider(providerId)) {
      await refreshProvider(providerId, { force: true, ...opts })
      return
    }
    await Promise.allSettled(EXTENDED_PROVIDER_IDS.map(pid => refreshProvider(pid, { force: opts.force === true })))
  }

  // ── rows / model info ──────────────────────────────────────────────────────
  let rowsCache = []
  let modelInfoCache = new Map()

  function providerUsable(pid) {
    const st = ensureProvider(pid)
    if (!st.enabled) return false
    if (pid === 'doubao') return hasDoubaoCredentials() && st.models.length > 0
    return st.accounts.some(a => a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out') && st.models.length > 0
  }

  function rebuildRows() {
    const rows = []
    const infoMap = new Map()
    for (const pid of EXTENDED_PROVIDER_IDS) {
      if (!providerUsable(pid)) continue
      const st = ensureProvider(pid)
      const providerName = EXTENDED_PROVIDER_BY_ID[pid]?.name || pid
      for (const model of st.models) {
        const id = `account/${pid}/${model.id}`
        const displayName = `${providerName} · ${model.name || model.id}`
        rows.push({
          id,
          name: displayName,
          accountProviderName: providerName,
          provider: 'free-model-hub',
          lane: 'account',
          accountProvider: pid,
          upstreamModel: model.id,
          free: true,
          contextWindow: model.contextWindow,
          maxTokens: model.maxTokens,
          inputModalities: model.vision ? ['text', 'image'] : ['text'],
        })
        infoMap.set(id, {
          name: displayName,
          context: { contextWindow: model.contextWindow },
          defaultMaxTokens: model.maxTokens,
        })
      }
    }
    rowsCache = rows
    modelInfoCache = infoMap
  }

  function rows() {
    return rowsCache.slice()
  }

  function modelInfoForId(modelId) {
    return modelInfoCache.get(modelId)
  }

  /** 独立 DSH provider 的模型清单：返回渠道原始模型 ID（不带 account/ 前缀）。 */
  function providerModels(providerId) {
    if (!isExtendedProvider(providerId) || !providerUsable(providerId)) return []
    const st = ensureProvider(providerId)
    return st.models.map(model => ({
      id: model.id,
      name: model.name || model.id,
      contextWindow: model.contextWindow,
      maxTokens: model.maxTokens,
      vision: !!model.vision,
      badge: model.badge || '',
      note: model.note || '',
    }))
  }

  function providerModelInfo(providerId, modelId) {
    if (!isExtendedProvider(providerId)) return null
    const st = ensureProvider(providerId)
    const model = st.models.find(m => m.id === modelId)
    if (!model) return null
    return {
      id: model.id,
      name: model.name || model.id,
      contextWindow: model.contextWindow,
      maxTokens: model.maxTokens,
      vision: !!model.vision,
      badge: model.badge || '',
      note: model.note || '',
    }
  }

  function hasProvider(id) {
    return isExtendedProvider(id)
  }

  // ── serialization for UI ───────────────────────────────────────────────────
  function sanitizeQuota(q) {
    if (!q) return null
    return cleanQuota(q)
  }

  function accountView(pid, acc, activeId) {
    return {
      id: acc.id,
      label: acc.nickname || acc.label || acc.id,
      active: acc.id === activeId,
      enabled: acc.enabled !== false,
      state: acc.state || 'unknown',
      stateDetail: acc.stateDetail || '',
      error: acc.error || '',
      quota: sanitizeQuota(acc.quota),
      quotaError: acc.quotaError || '',
      lastProbeAt: acc.lastProbeAt || 0,
    }
  }

  function providerView(meta) {
    const pid = meta.id
    const st = ensureProvider(pid)
    let accounts = []
    let activeId = st.activeAccountId
    if (pid === 'doubao') {
      if (hasDoubaoCredentials()) {
        const acc = { id: 'doubao-local', label: '豆包网页登录', state: 'signed-in', quota: st.quota }
        accounts = [accountView(pid, acc, 'doubao-local')]
        activeId = 'doubao-local'
      } else activeId = ''
    } else {
      accounts = st.accounts.map(acc => accountView(pid, acc, activeId))
      if (!activeId && accounts.length > 0) activeId = accounts[0].id
    }
    const activeAcc = accounts.find(a => a.active) || accounts[0] || null
    const usableCount = accounts.filter(a => a.enabled && a.state !== 'expired' && a.state !== 'signed-out').length
    let state = 'unconfigured'
    if (!st.enabled) state = 'disabled'
    else if (accounts.length === 0) state = 'unconfigured'
    else if (usableCount === 0 && st.accounts.length > 0) state = 'expired'
    else if (st.models.length > 0) state = 'ready'
    else if (st.lastError) state = 'error'
    else state = 'ready'
    return {
      ...meta,
      enabled: st.enabled,
      state,
      accounts,
      activeAccountId: activeId || '',
      quota: activeAcc ? activeAcc.quota : (pid === 'doubao' ? sanitizeQuota(st.quota) : null),
      models: st.models,
      modelCount: st.models.length,
      modelsUpdatedAt: st.modelsUpdatedAt || 0,
      lastError: st.lastError || '',
      lastRefreshAt: st.lastRefreshAt || 0,
      lastCheckIn: st.lastCheckIn || null,
    }
  }

  function stateView() {
    const providers = EXTENDED_PROVIDERS.map(providerView)
    const connected = providers.filter(p => p.state === 'ready' || p.state === 'error').length
    const models = providers.reduce((n, p) => n + p.modelCount, 0)
    const accounts = providers.reduce((n, p) => n + p.accounts.length, 0)
    return { providers, counts: { providers: providers.length, connected, accounts, models } }
  }

  // ── credential / account management ────────────────────────────────────────
  async function validateCredential(pid, credential) {
    const adapter = adapters[pid]
    if (!adapter) throw new Error('未知扩展渠道：' + pid)
    let probe = null
    try { probe = await adapter.probe(credential) } catch (error) {
      if (!isAuthishError(error)) throw error
      throw new Error('凭据验证失败：' + errText(error))
    }
    if (probe && probe.state && probe.state !== 'signed-in') {
      throw new Error('凭据验证失败：' + (probe.detail || probe.reason || probe.state))
    }
    if (typeof adapter.listModels === 'function') {
      let listed
      try { listed = await adapter.listModels(credential) } catch (error) {
        throw new Error('读取模型目录失败：' + errText(error))
      }
      const models = normalizeModelList(listed)
      if (models.length === 0) throw new Error('凭据有效，但没有返回可用模型')
    }
    return probe
  }

  async function addCredential(pid, values = {}) {
    const meta = EXTENDED_PROVIDER_BY_ID[pid]
    if (!meta) throw new Error('未知扩展渠道：' + pid)
    const fields = Array.isArray(meta.configFields) ? meta.configFields : []
    if (fields.length === 0) throw new Error(`${meta.name} 不支持 API Key 方式，请使用登录按钮`)
    const credential = {}
    for (const field of fields) {
      const raw = values && values[field.key] !== undefined && values[field.key] !== null ? String(values[field.key]).trim() : ''
      if (field.required && raw === '') throw new Error(`请填写「${field.label}」`)
      if (raw !== '') credential[field.key] = raw
    }
    if (pid === 'cloudflare') {
      if (!/^[a-zA-Z0-9_-]{16,64}$/.test(credential.accountId || '')) throw new Error('Cloudflare Account ID 格式不正确')
    }
    if (pid === 'meoo' && credential.apiKey && !/^meoo_ak_/i.test(credential.apiKey)) {
      throw new Error('秒悟 API Key 应以 meoo_ak_ 开头；若没有，请直接使用浏览器登录')
    }
    if (Object.keys(credential).length === 0) throw new Error('没有可保存的凭据')
    await validateCredential(pid, credential)
    const accountId = `${pid}-api`
    const label = pid === 'cloudflare'
      ? `Cloudflare ${String(credential.accountId).slice(-4)}`
      : pid === 'meoo'
        ? (credential.apiKey ? '秒悟 API Key' : meta.name)
        : 'ModelScope API'
    addOrUpdateAccount(pid, { id: accountId, label, credential })
    rawState().providers[pid].activeAccountId = accountId
    persist()
    await refreshProvider(pid, { force: true })
    return stateView()
  }

  async function removeAccount(pid, accountId) {
    const meta = EXTENDED_PROVIDER_BY_ID[pid]
    if (!meta) throw new Error('未知扩展渠道：' + pid)
    if (pid === 'doubao') {
      onDoubaoLogout()
      clearDoubaoCredentials()
      const st = ensureProvider(pid)
      st.models = []
      st.quota = null
      st.lastError = ''
      st.lastRefreshAt = 0
      persist()
      return stateView()
    }
    const st = ensureProvider(pid)
    st.accounts = st.accounts.filter(a => a.id !== accountId)
    if (st.activeAccountId === accountId) st.activeAccountId = st.accounts[0]?.id || ''
    if (st.accounts.length === 0) {
      st.models = []
      st.lastError = ''
      st.activeAccountId = ''
    }
    persist()
    if (st.accounts.length > 0) await refreshProvider(pid, { force: true })
    return stateView()
  }

  async function setActiveAccount(pid, accountId) {
    const st = ensureProvider(pid)
    if (!st.accounts.some(a => a.id === accountId)) throw new Error('账号不存在')
    st.activeAccountId = accountId
    persist()
    await refreshProvider(pid, { force: true })
    return stateView()
  }

  function setProviderEnabled(pid, enabled) {
    if (!isExtendedProvider(pid)) throw new Error('未知扩展渠道：' + pid)
    const st = ensureProvider(pid)
    st.enabled = enabled !== false
    persist()
    return stateView()
  }

  // ── login ──────────────────────────────────────────────────────────────────
  const pendingLogins = new Map()
  const loginPollers = {
    meoo: pollMeooLogin,
    workbuddy: pollWorkBuddyLogin,
    lingxi: pollLingxiLogin,
    raccoon: pollRaccoonLogin,
    doubao: pollDoubaoLogin,
  }

  async function startLogin(pid) {
    const meta = EXTENDED_PROVIDER_BY_ID[pid]
    if (!meta) throw new Error('未知扩展渠道：' + pid)
    if (!meta.loginKind) throw new Error(`${meta.name} 请使用 API Key 配置`)
    let started
    if (pid === 'meoo') started = await startMeooLogin()
    else if (pid === 'workbuddy') started = await startWorkBuddyLogin({ global: false })
    else if (pid === 'lingxi') started = await startLingxiLogin()
    else if (pid === 'xiaohuanxiong') started = await startRaccoonLogin()
    else if (pid === 'doubao') started = await startDoubaoLogin()
    else throw new Error('该渠道暂不支持网页登录')
    if (!started || !started.loginId) throw new Error('创建登录会话失败')
    pendingLogins.set(started.loginId, { provider: pid, kind: meta.loginKind })
    return {
      loginId: started.loginId,
      provider: pid,
      verificationUri: started.verificationUri || meta.actionUrl || '',
      expiresIn: started.expiresIn || 0,
      browser: started.browser === true,
    }
  }

  async function pollLogin(loginId) {
    if (!loginId) throw new Error('缺少 loginId')
    const pending = pendingLogins.get(loginId)
    if (!pending) return { done: true, error: '登录会话不存在或已过期，请重新发起' }
    const poller = loginPollers[pending.kind]
    if (!poller) { pendingLogins.delete(loginId); return { done: true, error: '不支持的登录类型' } }
    let result
    try { result = await poller(loginId) } catch (error) {
      pendingLogins.delete(loginId)
      return { done: true, error: errText(error) }
    }
    if (!result || result.done !== true) return { done: false }
    pendingLogins.delete(loginId)
    if (result.error) return { done: true, error: String(result.error) }
    const pid = pending.provider
    const account = result.account
    if (!account || !account.id) return { done: true, error: '登录响应缺少账号信息' }

    if (pid === 'doubao') {
      onDoubaoLogin()
      const st = ensureProvider(pid)
      st.lastRefreshAt = 0
      persist()
      await refreshProvider(pid, { force: true })
      return { done: true, success: true, provider: pid, account: { id: 'doubao-local', label: '豆包网页登录' }, state: stateView() }
    }

    addOrUpdateAccount(pid, {
      id: String(account.id),
      label: account.label || account.nickname || String(account.id),
      credential: account.credential,
    })
    rawState().providers[pid].activeAccountId = String(account.id)
    rawState().providers[pid].lastRefreshAt = 0
    persist()
    await refreshProvider(pid, { force: true })
    return {
      done: true,
      success: true,
      provider: pid,
      account: { id: String(account.id), label: String(account.label || account.nickname || account.id) },
      state: stateView(),
    }
  }

  // ── check-in ───────────────────────────────────────────────────────────────
  async function checkInProvider(pid, accountId) {
    const meta = EXTENDED_PROVIDER_BY_ID[pid]
    if (!meta) throw new Error('未知扩展渠道：' + pid)
    const adapter = adapters[pid]
    const st = ensureProvider(pid)
    if (!st.enabled) throw new Error(`${meta.name} 渠道已停用`)
    let targets = []
    if (pid === 'doubao') {
      if (hasDoubaoCredentials()) targets = [{ id: 'doubao-local', label: '豆包网页登录', credential: {} }]
    } else {
      targets = st.accounts.filter(a => a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out')
      if (accountId) targets = targets.filter(a => a.id === accountId)
    }
    if (targets.length === 0) throw new Error(`${meta.name} 还没有可领取的账号，请先登录或配置 API Key`)
    if (typeof adapter.checkIn !== 'function') {
      return {
        provider: pid,
        supported: false,
        unavailable: true,
        detail: meta.dailyNote,
        actionUrl: meta.actionUrl,
        actionLabel: meta.actionLabel,
        results: [],
      }
    }
    const results = []
    for (const acc of targets) {
      try {
        const raw = await adapter.checkIn(acc.credential)
        if (raw?.credential) adoptCredential(pid, acc.id, raw.credential)
        const { credential: _c, ...outcome } = raw || {}
        results.push({
          accountId: acc.id,
          label: acc.nickname || acc.label || acc.id,
          ...outcome,
        })
      } catch (error) {
        results.push({ accountId: acc.id, label: acc.nickname || acc.label || acc.id, error: errText(error) })
      }
    }
    // 灵犀的签到接口领到积分时也会把 alreadyCheckedIn 标成 true（它表示「今天已签」），
    // 这里按「本次调用是否真的拿到了积分」来区分新领 / 已签，避免汇总里把新领算成 0。
    const didClaim = (r) => !r.error && !r.unavailable && Number(r.credit) > 0
      && (r.alreadyCheckedIn !== true || pid === 'lingxi')
    const summary = {
      credit: results.reduce((n, r) => n + (Number.isFinite(Number(r.credit)) ? Number(r.credit) : 0), 0),
      claimed: results.filter(didClaim).length,
      already: results.filter(r => (r.alreadyCheckedIn === true && !didClaim(r)) || r.unavailable === true).length,
      failed: results.filter(r => r.error).length,
    }
    st.lastCheckIn = {
      at: nowMs(),
      ...summary,
      detail: results.map(r => r.error || r.detail || '').filter(Boolean).join('；').slice(0, 500),
    }
    rawState().providers[pid] = st
    persist()
    await refreshProvider(pid, { force: true }).catch(() => {})
    const needsSite = results.some(r => r.detail && /meoo\.com|打开|登录|未到账|今天还没有/i.test(String(r.detail)))
    return {
      provider: pid,
      supported: true,
      ...summary,
      needsSite,
      actionUrl: meta.actionUrl,
      actionLabel: meta.actionLabel,
      detail: st.lastCheckIn.detail,
      results,
    }
  }

  async function checkInAll() {
    const results = []
    for (const meta of EXTENDED_PROVIDERS) {
      if (!meta.claim) continue
      const st = ensureProvider(meta.id)
      const hasAcc = meta.id === 'doubao' ? hasDoubaoCredentials() : st.accounts.length > 0
      if (!st.enabled || !hasAcc) continue
      try { results.push(await checkInProvider(meta.id)) } catch (error) {
        results.push({ provider: meta.id, supported: true, failed: 1, results: [], detail: errText(error) })
      }
    }
    return { results, state: stateView() }
  }

  // ── chat routing ───────────────────────────────────────────────────────────
  async function resolveChatTarget(pid) {
    const meta = EXTENDED_PROVIDER_BY_ID[pid]
    if (!meta) throw new Error('未知扩展渠道：' + pid)
    const st = ensureProvider(pid)
    if (!st.enabled) throw new Error(`${meta.name} 渠道已停用`)

    if (pid === 'doubao') {
      if (!hasDoubaoCredentials()) throw new Error('豆包还没有登录，请先在「账号渠道」里扫码登录')
      await ensureShims()
      if (!doubaoShim) throw new Error('豆包本机转发服务启动失败')
      return {
        baseUrl: `${doubaoBase.replace(/\/+$/, '')}/v1`,
        apiKey: doubaoShim.token(),
        extraHeaders: {},
        persist: null,
      }
    }

    if (pid === 'workbuddy') {
      const acc = activeAccount(pid)
      if (!acc) throw new Error('WorkBuddy 还没有登录账号')
      await ensureShims()
      if (!workbuddyShim) throw new Error('WorkBuddy 本机转发服务启动失败')
      return {
        baseUrl: workbuddyShim.url,
        apiKey: workbuddyShim.token,
        extraHeaders: { 'x-mgw-account': acc.id },
        persist: null,
      }
    }

    if (pid === 'lingxi') {
      const acc = activeAccount(pid)
      if (!acc) throw new Error('WPS 灵犀还没有登录账号')
      await ensureShims()
      if (!lingxiShim) throw new Error('WPS 灵犀本机转发服务启动失败')
      return {
        baseUrl: `${lingxiShim.url.replace(/\/+$/, '')}/v1`,
        apiKey: lingxiShim.token,
        extraHeaders: { 'x-mgw-account': acc.id },
        persist: null,
      }
    }

    const acc = activeAccount(pid)
    if (!acc) throw new Error(`${meta.name} 还没有登录/配置凭据`)
    const adapter = adapters[pid]
    let credential = acc.credential
    if (typeof adapter.refresh === 'function') {
      try { credential = await adapter.refresh(credential) || credential } catch (error) {
        if (isAuthishError(error)) {
          const ast = ensureProvider(pid)
          const target = ast.accounts.find(a => a.id === acc.id)
          if (target) target.state = 'expired'
          persist()
        }
        throw new Error(`${meta.name} 登录态刷新失败：${errText(error)}`)
      }
    }
    let target
    if (typeof adapter.inferenceTarget === 'function') {
      target = await adapter.inferenceTarget(credential)
      if (target?.credential) credential = target.credential
    } else {
      const apiKey = typeof adapter.resolveApiKey === 'function' ? await adapter.resolveApiKey(credential) : ''
      const baseUrl = typeof adapter.chatBase === 'function' ? adapter.chatBase(credential) : ''
      target = { baseUrl, apiKey }
      if (pid === 'meoo' && credential) {
        // resolveApiKey 会把 serviceAk 写到传入对象上；持久化回来避免每次请求重复换 AK。
        credential = { ...credential }
      }
    }
    if (!target || !target.baseUrl) throw new Error(`${meta.name} 未返回可用的推理地址`)
    return {
      baseUrl: String(target.baseUrl),
      apiKey: String(target.apiKey || ''),
      extraHeaders: target.extraHeaders || {},
      persist: () => {
        adoptCredential(pid, acc.id, credential)
        persist()
      },
    }
  }

  function chatUrlFor(pid, baseUrl) {
    const base = baseUrl.replace(/\/+$/, '')
    if (pid === 'workbuddy') return `${base}/chat/completions`
    return `${base}/chat/completions`
  }

  /** 上游临时过载/限流：仅在尚未向客户端产出任何内容前自动重试。 */
  function isTransientUpstreamError(error) {
    if (!error) return false
    const status = Number(error.status)
    if (status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599)) return true
    return /Throttling|ServiceOverloaded|too many requests|rate.?limit|overloaded|temporarily unavailable|server busy|上游繁忙|限流|负载过高|上游连接失败|上游响应超时/i.test(errText(error))
  }

  function retryDelayMs(error, attempt) {
    const fromHeader = Number(error?.retryAfterMs)
    if (Number.isFinite(fromHeader) && fromHeader > 0) return Math.min(Math.max(Math.floor(fromHeader), 400), 8000)
    return Math.min(1000 * attempt, 5000)
  }

  function waitBeforeRetry(ms, signal) {
    if (!(ms > 0) || signal?.aborted) return Promise.resolve()
    return new Promise(resolve => {
      const finish = () => {
        clearTimeout(timer)
        signal?.removeEventListener?.('abort', onAbort)
        resolve()
      }
      const onAbort = () => finish()
      const timer = setTimeout(finish, ms)
      timer.unref?.()
      signal?.addEventListener?.('abort', onAbort, { once: true })
    })
  }

  async function* stream({ provider, model, request }) {
    const meta = EXTENDED_PROVIDER_BY_ID[provider]
    const modelId = String(model || '')
    const MAX_ATTEMPTS = 3
    try {
      const payload = buildChatBody({
        model: modelId,
        messages: request.messages ?? [],
        tools: request.tools,
        temperature: request.temperature,
        topP: request.topP,
        maxTokens: request.maxTokens,
        stop: request.stop,
        reasoningEffort: request.reasoningEffort,
        stream: true,
        system: request.system,
      })
      const settings = typeof getSettings === 'function' ? getSettings() : null
      if (settings) {
        try {
          // 本地应答（实现）：五类无需上游的请求直接在本机返回，不消耗账号额度。
          // 放在解析账号/API Key 之前，这样即使账号凭据缺失或过期也能直接回答。
          const local = tryLocalAnswer(payload, settings, modelId)
          if (local !== null) {
            const inputTokens = Number(local.usage?.input) || 0
            const outputTokens = Number(local.usage?.output) || 0
            yield { type: 'text', text: String(local.text ?? '') }
            yield { type: 'usage', usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens } }
            yield { type: 'done' }
            return
          }
          const saverReport = applyChatTokenSavers(payload, settings)
          if (typeof recordSaver === 'function') recordSaver(saverReport)
        } catch (error) {
          warn(`${meta?.name || provider} token saver 失败（已按原请求发送）：${errText(error).slice(0, 160)}`)
        }
      }
      const target = await resolveChatTarget(provider)
      const headers = {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...(target.apiKey ? { authorization: `Bearer ${target.apiKey}` } : {}),
        ...target.extraHeaders,
      }
      const url = chatUrlFor(provider, target.baseUrl)
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        let yieldedAnything = false
        let sawOutput = false
        let forwardedError = false
        try {
          for await (const event of streamUpstreamChat({ url, headers, payload, signal: request.signal })) {
            yieldedAnything = true
            if (event && event.type === 'done') continue
            if (event && event.type === 'error') forwardedError = true
            if (event && (event.type === 'text' || event.type === 'reasoning' || event.type === 'tool-start' || event.type === 'tool-delta')) sawOutput = true
            yield event
          }
          if (target.persist) { try { target.persist() } catch { /* ignore */ } }
          if (!sawOutput && !forwardedError) {
            // 上游 200 但什么都没给：给出明确错误，不能让界面显示「已完成」却空白。
            throw new Error(`${meta?.name || provider} 上游返回空响应（没有文本、思考或工具调用）`)
          }
          yield { type: 'done' }
          return
        } catch (error) {
          // 只有在还没有向客户端输出任何内容时才重试；已经吐字后不重放，避免重复回答。
          if (!yieldedAnything && attempt < MAX_ATTEMPTS && !request.signal?.aborted && isTransientUpstreamError(error)) {
            const delayMs = retryDelayMs(error, attempt)
            warn(`${meta?.name || provider} 上游暂时不可用（${errText(error).slice(0, 160)}），${delayMs}ms 后自动重试（${attempt}/${MAX_ATTEMPTS - 1}）`)
            await waitBeforeRetry(delayMs, request.signal)
            if (request.signal?.aborted) throw error
            continue
          }
          throw error
        }
      }
    } catch (error) {
      let surfaced = error
      const rawMessage = errText(error)
      // Meoo 套餐/项目可调用模型会变化：命中「当前仅支持配置模型」时强制刷新目录，
      // 让 DSH 模型选择器立刻移除不可用模型，并给出明确提示。
      if (provider === 'meoo' && /当前仅支持配置模型|MODEL_NOT_SUPPORTED|model[_ ]not[_ ]supported|不支持.{0,6}模型/i.test(rawMessage)) {
        void refreshProvider('meoo', { force: true }).catch(() => {})
        surfaced = new Error('秒悟 Meoo 当前账号不支持这个模型，已自动刷新可用模型目录，请重新选择列表中的模型')
        if (typeof error?.status === 'number') surfaced.status = error.status
      } else if (isTransientUpstreamError(error)) {
        surfaced = new Error(`${rawMessage}（已自动重试 ${MAX_ATTEMPTS - 1} 次仍失败，上游暂时繁忙，请稍后再试）`)
        if (typeof error?.status === 'number') surfaced.status = error.status
      }
      warn(`${meta?.name || provider} 请求失败：${errText(surfaced)}`)
      yield {
        type: 'error',
        error: {
          message: errText(surfaced).slice(0, 300),
          ...(typeof surfaced?.status === 'number' ? { status: surfaced.status } : {}),
        },
      }
    }
  }

  async function collect({ provider, model, request }) {
    let text = ''
    let reasoning = ''
    const toolCalls = new Map()
    let usage = null
    let failure = null
    for await (const event of stream({ provider, model, request })) {
      if (!event || typeof event !== 'object') continue
      if (event.type === 'error') { failure = event.error || { message: '扩展渠道请求失败' }; break }
      if (event.type === 'text') text += event.text || ''
      else if (event.type === 'reasoning') reasoning += event.text || ''
      else if (event.type === 'tool-start' && event.toolCall) {
        const idx = toolCalls.size
        toolCalls.set(idx, {
          id: event.toolCall.id || `call_${idx}`,
          name: event.toolCall.name || '',
          arguments: event.toolCall.arguments ?? '{}',
        })
      } else if (event.type === 'tool-delta') {
        const idx = Number.isFinite(Number(event.index)) ? Number(event.index) : 0
        const current = toolCalls.get(idx) ?? { id: event.id || `call_${idx}`, name: '', arguments: '' }
        if (event.id) current.id = event.id
        if (event.name) current.name = event.name
        current.arguments += event.argumentsDelta ?? ''
        toolCalls.set(idx, current)
      } else if (event.type === 'usage' && event.usage) usage = event.usage
    }
    if (failure) {
      const err = new Error(String(failure.message ?? '扩展渠道调用失败'))
      if (typeof failure.status === 'number') err.status = failure.status
      throw err
    }
    const calls = [...toolCalls.values()]
      .filter(call => call.name)
      .map(call => ({ id: call.id, name: call.name, arguments: call.arguments === '' ? '{}' : call.arguments }))
    return {
      text,
      reasoning,
      toolCalls: calls,
      usage,
      finishReason: calls.length ? 'tool_calls' : 'stop',
      model: model || '',
    }
  }

  // ── startup / dispose ──────────────────────────────────────────────────────
  async function start() {
    migrateState()
    for (const pid of EXTENDED_PROVIDER_IDS) ensureProvider(pid)
    rebuildRows()
    void ensureShims().catch(() => {})
    const jobs = []
    for (const pid of EXTENDED_PROVIDER_IDS) {
      const st = ensureProvider(pid)
      if (pid === 'doubao' ? hasDoubaoCredentials() : (st.accounts.length > 0 || pid === 'workbuddy')) {
        jobs.push(refreshProvider(pid, { force: false }).catch(error => warn(`${pid} 启动刷新失败：${errText(error)}`)))
      }
    }
    await Promise.allSettled(jobs)
    rebuildRows()
  }

  async function dispose() {
    try { disposeLogins() } catch { /* ignore */ }
    for (const shim of [workbuddyShim, lingxiShim]) {
      try { await shim?.close?.() } catch { /* ignore */ }
    }
    try { await doubaoShim?.close?.() } catch { /* ignore */ }
    workbuddyShim = null
    lingxiShim = null
    doubaoShim = null
    shimsPromise = null
    await store.flush()
  }

  // Initial load so synchronous rows()/stateView() work immediately.
  for (const pid of EXTENDED_PROVIDER_IDS) ensureProvider(pid)
  rebuildRows()

  return {
    start,
    dispose,
    setOnChange,
    refresh,
    rows,
    modelInfoForId,
    providerModels,
    providerModelInfo,
    hasProvider,
    stateView,
    addCredential,
    removeAccount,
    setActiveAccount,
    setProviderEnabled,
    startLogin,
    pollLogin,
    checkInProvider,
    checkInAll,
    stream,
    collect,
    // 供自测使用
    _internals: { adapters, store },
  }
}