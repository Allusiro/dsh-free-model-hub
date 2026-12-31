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
import { createModelScopeAdapter, createCloudflareAdapter, markModelScopeModelUnavailable } from './extended-adapters.js'
import { createKemengAdapter, pollKemengLogin, startKemengLogin } from './kemeng.js'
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
    kemeng: createKemengAdapter(),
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

  /** 指定账号优先；未指定或指定账号已不可用时回退到当前首选账号。 */
  function pickAccount(pid, accountId) {
    if (pid === 'doubao') return activeAccount(pid)
    const st = ensureProvider(pid)
    if (accountId) {
      const acc = st.accounts.find(a => a.id === accountId)
      if (isUsableAccount(acc)) return acc
      return null
    }
    const acc = activeAccount(pid)
    return isUsableAccount(acc) ? acc : undefined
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
  // 账号级临时冷却（按渠道 + 模型 + 账号）：某个账号限流/上游异常时切到下一个账号，
  // 后续请求在冷却期内自动跳过它；冷却结束后仍会优先回到第一个账号。
  const accountCooldowns = new Map()
  const cooldownKey = (pid, model, accountId) => `${pid}\u0000${String(model || '')}\u0000${accountId}`

  function cooldownFor(pid, model, accountId) {
    const item = accountCooldowns.get(cooldownKey(pid, model, accountId))
    if (!item) return null
    if (Number(item.until) <= nowMs()) {
      accountCooldowns.delete(cooldownKey(pid, model, accountId))
      return null
    }
    return item
  }

  function anyCooldownFor(pid, accountId) {
    const now = nowMs()
    let found = null
    for (const [key, item] of accountCooldowns) {
      if (!key.startsWith(`${pid}\u0000`) || !key.endsWith(`\u0000${accountId}`)) continue
      if (Number(item?.until) <= now) {
        accountCooldowns.delete(key)
        continue
      }
      if (!found || Number(item.until) > Number(found.until)) found = item
    }
    return found
  }

  function clearCooldown(pid, model, accountId) {
    accountCooldowns.delete(cooldownKey(pid, model, accountId))
  }

  function markCooldown(pid, model, accountId, ms, reason) {
    const duration = Math.max(1000, Math.min(Math.floor(Number(ms) || 0), 30 * 60 * 1000))
    const until = nowMs() + duration
    const key = cooldownKey(pid, model, accountId)
    const prev = accountCooldowns.get(key)
    if (!prev || Number(prev.until) < until) {
      accountCooldowns.set(key, { until, reason: String(reason || '').slice(0, 160) })
    }
  }

  function clearProviderCooldowns(pid) {
    for (const key of [...accountCooldowns.keys()]) {
      if (key.startsWith(`${pid}\u0000`)) accountCooldowns.delete(key)
    }
  }

  function isUsableAccount(acc) {
    return !!acc && acc.enabled !== false && acc.state !== 'expired' && acc.state !== 'signed-out' && !!acc.credential
  }

  /** 可用账号的调用顺序：当前首选账号优先，其余按登录顺序；冷却中的账号排到最后。 */
  function orderedUsableAccounts(pid, model) {
    const st = ensureProvider(pid)
    const usable = st.accounts.filter(isUsableAccount)
    if (usable.length === 0) return []
    const active = usable.find(a => a.id === st.activeAccountId)
    const ordered = active ? [active, ...usable.filter(a => a !== active)] : usable
    const hot = []
    const cold = []
    for (const acc of ordered) {
      const cd = cooldownFor(pid, model, acc.id)
      if (cd) cold.push({ acc, until: Number(cd.until) || 0 })
      else hot.push(acc)
    }
    cold.sort((a, b) => a.until - b.until)
    return [...hot, ...cold.map(x => x.acc)]
  }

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

      // 余额：逐个查询全部可用账号，供卡片汇总「总积分」；每个账号仍各自保留独立余额。
      for (const acc of usable) {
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
    const cd = anyCooldownFor(pid, acc.id)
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
      coolingDown: !!cd,
      cooldownUntil: cd ? cd.until : 0,
      cooldownReason: cd ? cd.reason : '',
    }
  }

  /** 把一个渠道下所有可用账号的余额合并为卡片「总积分」；单账号余额仍原样保留。 */
  function aggregateQuota(accounts) {
    const usable = (Array.isArray(accounts) ? accounts : []).filter(a => a && a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out')
    const list = usable.map(a => a.quota).filter(q => q && typeof q === 'object')
    if (list.length === 0) return null
    if (list.length === 1) return { ...list[0] }
    const num = (v) => {
      if (typeof v === 'number' && Number.isFinite(v)) return v
      if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
      return null
    }
    const round = (n) => Math.round(n * 100) / 100
    const remaining = list.map(q => num(q.remaining)).filter(v => v !== null)
    const totals = list.map(q => num(q.total)).filter(v => v !== null)
    const expiring = list.map(q => num(q.expiringSoon)).filter(v => v !== null)
    const percents = list.map(q => num(q.remainingPercent)).filter(v => v !== null)
    const nearest = list.map(q => num(q.nearestExpiryMs)).filter(v => v !== null)
    const fetched = list.map(q => num(q.fetchedAtMs)).filter(v => v !== null)
    const out = {
      accountCount: list.length,
      note: `共 ${list.length} 个账号合计`,
      fetchedAtMs: fetched.length ? Math.max(...fetched) : nowMs(),
    }
    if (remaining.length > 0) out.remaining = round(remaining.reduce((n, v) => n + v, 0))
    if (totals.length > 0) out.total = round(totals.reduce((n, v) => n + v, 0))
    if (expiring.length > 0) out.expiringSoon = round(expiring.reduce((n, v) => n + v, 0))
    if (percents.length === list.length) out.remainingPercent = round(percents.reduce((n, v) => n + v, 0) / percents.length)
    if (nearest.length > 0) out.nearestExpiryMs = Math.min(...nearest)
    if (remaining.length > 0) out.exhausted = remaining.every(v => v <= 0)
    else if (list.every(q => q.exhausted === true)) out.exhausted = true
    return out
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
      quota: pid === 'doubao' ? sanitizeQuota(st.quota) : aggregateQuota(accounts),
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
    // 新配置不抢占已有首选账号：它排在账号列表末尾，只有手动设为首选才会提前。
    const stAfter = ensureProvider(pid)
    if (!stAfter.activeAccountId) stAfter.activeAccountId = accountId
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
    for (const key of [...accountCooldowns.keys()]) {
      if (key.startsWith(`${pid}\u0000`) && key.endsWith(`\u0000${accountId}`)) accountCooldowns.delete(key)
    }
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
    clearProviderCooldowns(pid)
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
    kemeng: pollKemengLogin,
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
    else if (pid === 'kemeng') started = await startKemengLogin()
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
    // 多账号时保留第一个账号作为首选，只有首个账号时才自动设为当前；
    // 后续账号按登录顺序追加，主账号不可用时请求会自动切到下一个。
    const stAfterLogin = ensureProvider(pid)
    if (!stAfterLogin.activeAccountId) stAfterLogin.activeAccountId = String(account.id)
    stAfterLogin.lastRefreshAt = 0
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
    if (meta.claimMode === 'manual') {
      return {
        provider: pid,
        supported: false,
        unavailable: true,
        needsSite: true,
        detail: '可萌每日签到需要打开网页手动完成 Cloudflare 人机验证；请点「打开可萌签到」，签到后回本页点「刷新」读取今日状态与余额。',
        actionUrl: meta.actionUrl,
        actionLabel: meta.actionLabel,
        results: [],
      }
    }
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
      // 半自动/人工验证渠道（如可萌）不参与全局一键签到，避免用户误以为后台已代签。
      if (meta.claimMode === 'manual') continue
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
  async function resolveChatTarget(pid, accountId) {
    const meta = EXTENDED_PROVIDER_BY_ID[pid]
    if (!meta) throw new Error('未知扩展渠道：' + pid)
    const st = ensureProvider(pid)
    if (!st.enabled) throw new Error(`${meta.name} 渠道已停用`)

    if (pid === 'doubao') {
      if (!hasDoubaoCredentials()) throw new Error('豆包还没有登录，请先在「账号渠道」里扫码登录')
      await ensureShims()
      if (!doubaoShim) throw new Error('豆包本机转发服务启动失败')
      return {
        accountId: 'doubao-local',
        baseUrl: `${doubaoBase.replace(/\/+$/, '')}/v1`,
        apiKey: doubaoShim.token(),
        extraHeaders: {},
        persist: null,
      }
    }

    if (pid === 'workbuddy') {
      const acc = pickAccount(pid, accountId)
      if (!acc) throw new Error('WorkBuddy 还没有登录账号')
      await ensureShims()
      if (!workbuddyShim) throw new Error('WorkBuddy 本机转发服务启动失败')
      return {
        accountId: acc.id,
        baseUrl: workbuddyShim.url,
        apiKey: workbuddyShim.token,
        extraHeaders: { 'x-mgw-account': acc.id },
        persist: null,
      }
    }

    if (pid === 'lingxi') {
      const acc = pickAccount(pid, accountId)
      if (!acc) throw new Error('WPS 灵犀还没有登录账号')
      await ensureShims()
      if (!lingxiShim) throw new Error('WPS 灵犀本机转发服务启动失败')
      return {
        accountId: acc.id,
        baseUrl: `${lingxiShim.url.replace(/\/+$/, '')}/v1`,
        apiKey: lingxiShim.token,
        extraHeaders: { 'x-mgw-account': acc.id },
        persist: null,
      }
    }

    const acc = accountId ? pickAccount(pid, accountId) : activeAccount(pid)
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
      accountId: acc.id,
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

  /** 判断某个账号失败是否应自动切换下一个账号，以及冷却多久。 */
  function classifyAccountFailure(error) {
    const msg = errText(error)
    const status = Number(error?.status)
    const code = String(error?.code || '')
    const retryAfter = Number(error?.retryAfterMs)
    if (status === 401 || code === 'AUTH' || error?.kind === 'auth' || /invalid.?token|token.?expired|登录已过期|登录态已失效|未登录|鉴权失败|invalid_grant|unauthor/i.test(msg)) {
      return { failover: true, retryable: false, cooldownMs: 0, markExpired: true, kind: 'auth' }
    }
    if (status === 403 || /forbidden|permission denied|access_rejected|无权限/i.test(msg)) {
      return { failover: true, retryable: false, cooldownMs: 5 * 60 * 1000, markExpired: false, kind: 'forbidden' }
    }
    if (status === 429 || /Throttling|ServiceOverloaded|too many requests|rate.?limit|overloaded|频率|限流|请求过多|server busy|上游繁忙|负载过高|quota|额度|积分不足|余额不足|insufficient|points? exceeded/i.test(msg)) {
      const ms = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(Math.max(Math.floor(retryAfter), 2000), 30 * 60 * 1000)
        : 5 * 60 * 1000
      return { failover: true, retryable: true, cooldownMs: ms, markExpired: false, kind: 'rate' }
    }
    if (status === 408 || status === 425 || (status >= 500 && status <= 599) || /temporarily unavailable|上游连接失败|上游响应超时|timeout|network|fetch failed|ECONN|ETIMEDOUT|socket|empty|空响应/i.test(msg)) {
      return { failover: true, retryable: true, cooldownMs: 20 * 1000, markExpired: false, kind: 'transient' }
    }
    if (/model[_ ]not[_ ]supported|not supported|不支持.{0,6}模型|当前仅支持配置模型|invalid.?request/i.test(msg)) {
      return { failover: true, retryable: false, cooldownMs: 5 * 60 * 1000, markExpired: false, kind: 'model' }
    }
    return { failover: true, retryable: false, cooldownMs: 15 * 1000, markExpired: false, kind: 'other' }
  }

  function noteAccountFailure(pid, modelId, accountId, error, cls) {
    if (!accountId || accountId === 'doubao-local') return
    const message = errText(error)
    if (cls.markExpired) {
      const st = ensureProvider(pid)
      const acc = st.accounts.find(a => a.id === accountId)
      if (acc) {
        acc.state = 'expired'
        acc.stateDetail = message.slice(0, 200)
        acc.error = message.slice(0, 200)
        rawState().providers[pid] = st
        persist()
      }
      return
    }
    if (cls.cooldownMs > 0) markCooldown(pid, modelId, accountId, cls.cooldownMs, message)
  }

  function accountLabelOf(pid, accountId) {
    if (accountId === 'doubao-local') return '豆包网页登录'
    const acc = ensureProvider(pid).accounts.find(a => a.id === accountId)
    return acc?.nickname || acc?.label || accountId || '账号'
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

      // 多账号顺序：首选账号优先，其余按登录顺序；上游限流/鉴权/服务异常时自动切下一个。
      let candidateIds
      if (provider === 'doubao') {
        candidateIds = ['doubao-local']
      } else {
        const ordered = orderedUsableAccounts(provider, modelId)
        if (ordered.length === 0) {
          await resolveChatTarget(provider) // 抛出与原逻辑一致的「未登录/凭据缺失」提示
          return
        }
        candidateIds = ordered.map(a => a.id)
      }

      const multiAccount = candidateIds.length > 1
      const maxRounds = multiAccount ? 1 : MAX_ATTEMPTS
      let lastError = null
      let retryableIds = new Set(candidateIds)
      const failures = []

      for (let round = 1; round <= maxRounds; round += 1) {
        const nextRetryable = new Set()
        for (const accountId of candidateIds) {
          if (request.signal?.aborted) throw request.signal.reason || new Error('请求已取消')
          if (round > 1 && !retryableIds.has(accountId)) continue
          if (provider !== 'doubao') {
            const acc = ensureProvider(provider).accounts.find(a => a.id === accountId)
            if (!isUsableAccount(acc)) continue
          }

          let target
          try {
            target = await resolveChatTarget(provider, accountId)
          } catch (error) {
            if (request.signal?.aborted) throw error
            const cls = classifyAccountFailure(error)
            lastError = error
            failures.push({ accountId, error })
            noteAccountFailure(provider, modelId, accountId, error, cls)
            if (cls.retryable) nextRetryable.add(accountId)
            if (multiAccount) warn(`${meta?.name || provider} 账号「${accountLabelOf(provider, accountId)}」准备失败（${errText(error).slice(0, 120)}），自动切换到下一个账号`)
            continue
          }

          const headers = {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            ...(target.apiKey ? { authorization: `Bearer ${target.apiKey}` } : {}),
            ...target.extraHeaders,
          }
          const url = chatUrlFor(provider, target.baseUrl)
          let yieldedAnything = false
          let sawOutput = false
          try {
            for await (const event of streamUpstreamChat({ url, headers, payload, signal: request.signal })) {
              if (!event) continue
              if (event.type === 'done') continue
              if (event.type === 'error') {
                // 还没产出任何内容时把 SSE/JSON 里的 error 当作账号失败处理，才能自动换号；
                // 已经开始输出后不再重放，只把错误事件透传给客户端。
                if (!sawOutput) {
                  const streamError = new Error(String(event.error?.message || `${meta?.name || provider} 上游返回错误`))
                  if (typeof event.error?.status === 'number') streamError.status = event.error.status
                  throw streamError
                }
                yieldedAnything = true
                yield event
                continue
              }
              if (event.type === 'text' || event.type === 'reasoning' || event.type === 'tool-start' || event.type === 'tool-delta') sawOutput = true
              yieldedAnything = true
              yield event
            }
            if (target.persist) { try { target.persist() } catch { /* ignore */ } }
            if (!sawOutput) {
              // 上游 200 但什么都没给：按异常处理，切下一个账号或重试，不能让界面显示「已完成」却空白。
              throw new Error(`${meta?.name || provider} 上游返回空响应（没有文本、思考或工具调用）`)
            }
            clearCooldown(provider, modelId, accountId)
            yield { type: 'done' }
            return
          } catch (error) {
            // 已经向客户端吐字后不重放，避免重复回答；尚未输出任何内容才自动换号。
            if (yieldedAnything) throw error
            if (request.signal?.aborted) throw error
            const cls = classifyAccountFailure(error)
            lastError = error
            failures.push({ accountId, error })
            noteAccountFailure(provider, modelId, accountId, error, cls)
            if (cls.retryable) nextRetryable.add(accountId)
            if (multiAccount) {
              warn(`${meta?.name || provider} 账号「${accountLabelOf(provider, accountId)}」失败（${errText(error).slice(0, 140)}），自动切换到下一个账号`)
            }
            continue
          }
        }

        retryableIds = nextRetryable
        if (round >= maxRounds || retryableIds.size === 0) break
        if (!lastError || request.signal?.aborted) break
        const delayMs = retryDelayMs(lastError, round)
        warn(`${meta?.name || provider} 上游暂时不可用（${errText(lastError).slice(0, 160)}），${delayMs}ms 后自动重试（${round}/${maxRounds - 1}）`)
        await waitBeforeRetry(delayMs, request.signal)
      }

      if (multiAccount) {
        const detail = failures.slice(0, 4).map(({ accountId, error }) =>
          `${accountLabelOf(provider, accountId)}：${errText(error).slice(0, 90)}`).join('；')
        const summary = new Error(`所有可用账号均调用失败（共 ${candidateIds.length} 个）：${detail || '上游异常'}`)
        if (typeof lastError?.status === 'number') summary.status = lastError.status
        summary.failoverSummary = true
        throw summary
      }
      throw lastError || new Error(`${meta?.name || provider} 没有可用账号`)
    } catch (error) {
      let surfaced = error
      const rawMessage = errText(error)
      // Meoo 套餐/项目可调用模型会变化：命中「当前仅支持配置模型」时强制刷新目录，
      // 让 DSH 模型选择器立刻移除不可用模型，并给出明确提示。
      if (provider === 'meoo' && /当前仅支持配置模型|MODEL_NOT_SUPPORTED|model[_ ]not[_ ]supported|不支持.{0,6}模型/i.test(rawMessage)) {
        void refreshProvider('meoo', { force: true }).catch(() => {})
        surfaced = new Error('秒悟 Meoo 当前账号不支持这个模型，已自动刷新可用模型目录，请重新选择列表中的模型')
        if (typeof error?.status === 'number') surfaced.status = error.status
      } else if (provider === 'modelscope' && /has no provider supported|model_not_found|invalid_model|user token expired|does not exist or you do not have access|授权令牌无效/i.test(rawMessage)) {
        // 魔搭目录里挂名但当前没有推理提供方的模型：标记不可用并刷新目录，立刻从模型列表移除。
        markModelScopeModelUnavailable(modelId)
        void refreshProvider('modelscope', { force: true }).catch(() => {})
        surfaced = new Error('魔搭 ModelScope 的这个模型当前没有可用的推理提供方（目录挂名但未接 API-Inference），已自动从列表移除；请改选其他魔搭模型')
        if (typeof error?.status === 'number') surfaced.status = error.status
      } else if (!error?.failoverSummary && isTransientUpstreamError(error)) {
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
    _internals: { adapters, store, addOrUpdateAccount, rawState, persist, clearProviderCooldowns },
  }
}