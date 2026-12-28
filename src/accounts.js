/**
 * 账号渠道运行时：把 第三方组件（channel-pack，MIT）的 10 个账号渠道接入 FreeModel Hub。
 *
 * 两种工作模式（同一宿主里 channel-pack 只能有一个实例：provider 注册、RPC 路径、
 * 网关端口与状态文件都不能重复占用）：
 * - `shared`  ：宿主里已经有别的插件挂好了账号渠道（例如 第三方组件 正在运行）。
 *               这里不挂 pack，直接复用宿主已注册的 provider 与 `accountPool` 服务。
 * - `embedded`：宿主里没有任何账号渠道时，动态挂载自带的 `vendor/channel-pack/pack.js`
 *               （与 上游客户端 相同的 `apply(scoped, { disableOpencode: true })` 挂载方式）。
 * - `pending` / `failed` / `unavailable`：启动中 / 挂载失败 / 宿主缺少 llm 服务。
 *
 * 模型目录：只把「有启用账号」的渠道模型放进目录，对外 ID 为 `account/<provider>/<model>`。
 * 聊天转发由 `src/account-chat.js` 通过宿主 `llm.stream` 完成（见 adapter/chat 的 account 分支）。
 *
 * @module src/accounts.js
 */

import { ACCOUNT_PROVIDERS, ACCOUNT_PROVIDER_IDS, accountModelId, parseAccountModelId } from './account-providers.js'

/** 与 catalog.FALLBACK_CONTEXT 一致：需大于 DSH compaction 的 4096 maxTokens + 65536 headroom。 */
export const ACCOUNT_FALLBACK_CONTEXT_WINDOW = 131072
export const ACCOUNT_FALLBACK_MAX_TOKENS = 4096

/** 等宿主里已有的账号渠道完成注册的宽限期（毫秒）。上游客户端 的 pack 是异步 import 的，冷启动可能较慢。 */
const EXTERNAL_WAIT_MS = 8000
const POLL_MS = 200
/** `ensureFresh` 的默认新鲜度阈值：目录读取比这更旧就先刷新一次。 */
const FRESH_MS = 1200

function delay(ms) { return new Promise(resolve => { const t = setTimeout(resolve, ms); t.unref?.() }) }

export function createAccountChannels({ logger, llm, extended, onModelsUpdated, ctx, stats } = {}) {
  let service = llm ?? null
  let scopedCtx = null
  let disposed = false

  let mode = 'pending' // pending | shared | embedded | failed | unavailable
  let error = ''

  let rowsCache = []
  let infoCache = new Map()
  let providerStats = ACCOUNT_PROVIDERS.map(p => ({ ...p, accounts: null, enabledAccounts: null, models: 0 }))
  let refreshedAt = 0
  let rowsSignature = ''

  let inflight = null
  let refreshTimer = null

  function setMode(next, message = '') {
    mode = next
    error = message ? String(message).slice(0, 300) : ''
  }

  /** 宿主 llm 服务里当前已注册的账号渠道 provider id 列表。 */
  function presentProviders() {
    try {
      const list = service?.listProviders?.() ?? []
      const ids = new Set((Array.isArray(list) ? list : []).map(p => p && p.id))
      return ACCOUNT_PROVIDER_IDS.filter(id => ids.has(id))
    } catch { return [] }
  }

  /** 账号渠道模型行签名：只有模型目录真的变化时才通知宿主刷新 DSH 模型选择器。 */
  function signatureOf(rows) {
    return rows.map(row => (row && typeof row.id === 'string' ? row.id : '')).join('\u0001')
  }

  /** DSH 的模型目录由宿主按 provider 缓存；模型增删后必须发 llm/models-updated 才会重拉。 */
  function publishModelsIfChanged(rows) {
    const nextSignature = signatureOf(rows)
    if (nextSignature === rowsSignature) return
    rowsSignature = nextSignature
    if (typeof onModelsUpdated !== 'function') return
    try { onModelsUpdated(rows) } catch (err) {
      logger?.warn?.(`free-model-hub: onModelsUpdated failed: ${String(err?.message ?? err).slice(0, 200)}`)
    }
  }

  /** channel-pack 在宿主里提供的账号池服务（shared/embedded 两种模式都能读到）。 */
  function accountPool() {
    try { return scopedCtx?.get?.('accountPool') ?? null } catch { return null }
  }

  /** 重读所有账号渠道的模型清单与账号统计；并发调用共享同一次刷新。 */
  function refresh() {
    if (disposed) return Promise.resolve(rowsCache)
    if (inflight) return inflight
    inflight = (async () => {
      if (!service) {
        rowsCache = extended?.rows?.() ?? []
        refreshedAt = Date.now()
        publishModelsIfChanged(rowsCache)
        return rowsCache
      }
      const nextRows = []
      const nextInfos = new Map()
      const nextStats = ACCOUNT_PROVIDERS.map(p => ({ ...p, accounts: null, enabledAccounts: null, models: 0 }))
      const statById = new Map(nextStats.map(s => [s.id, s]))

      const pool = accountPool()
      if (pool && typeof pool.listAccounts === 'function') {
        for (const provider of ACCOUNT_PROVIDERS) {
          try {
            const list = await pool.listAccounts(provider.id)
            if (Array.isArray(list)) {
              const stat = statById.get(provider.id)
              stat.accounts = list.length
              stat.enabledAccounts = list.filter(a => a && a.enabled !== false).length
            }
          } catch { /* 拿不到账号数时保持 null（按「有账号」处理，不隐藏模型） */ }
        }
      }

      for (const provider of ACCOUNT_PROVIDERS) {
        let models = []
        try { models = await service.listModels(provider.id) } catch { continue }
        if (!Array.isArray(models) || models.length === 0) continue
        const stat = statById.get(provider.id)
        stat.models = models.length
        // 只有存在启用中的账号时才把该渠道模型挂进目录；拿不到账号数（null）时不隐藏。
        if (stat.enabledAccounts !== null && stat.enabledAccounts <= 0) continue
        const providerName = provider.name || provider.id
        for (const model of models) {
          if (!model || typeof model.id !== 'string' || !model.id) continue
          let info = null
          try { info = await service.resolveModelInfo(provider.id, model.id) } catch { /* 元数据缺失时用保守默认 */ }
          const upstreamName = model.name || model.id
          // DSH 模型选择器把同一 provider 的模型平铺展示，只显示 name；加渠道前缀才能一眼区分来源并可用平台名搜索。
          const displayName = `${providerName} · ${upstreamName}`
          if (info) nextInfos.set(`${provider.id}\u0000${model.id}`, { ...info, name: displayName })
          nextRows.push({
            id: accountModelId(provider.id, model.id),
            name: displayName,
            accountProviderName: providerName,
            lane: 'account',
            accountProvider: provider.id,
            upstreamModel: model.id,
            free: true,
            contextWindow: Number.isInteger(info?.context?.contextWindow) && info.context.contextWindow > 0
              ? info.context.contextWindow : ACCOUNT_FALLBACK_CONTEXT_WINDOW,
            maxTokens: Number.isSafeInteger(info?.defaultMaxTokens) && info.defaultMaxTokens > 0
              ? info.defaultMaxTokens : ACCOUNT_FALLBACK_MAX_TOKENS,
          })
        }
      }

      // 扩展渠道（每日签到/免费 API）由 FreeModel Hub 自有运行时提供，和 channel-pack 共用 account/ 命名空间。
      if (extended && typeof extended.rows === 'function') {
        for (const row of extended.rows()) {
          if (!row || !row.id || nextRows.some(r => r.id === row.id)) continue
          nextRows.push(row)
        }
      }

      rowsCache = nextRows
      infoCache = nextInfos
      providerStats = nextStats
      refreshedAt = Date.now()
      publishModelsIfChanged(rowsCache)
      return rowsCache
    })().catch(err => {
      logger?.warn?.(`free-model-hub: account channel refresh failed: ${String(err?.message ?? err).slice(0, 200)}`)
      return rowsCache
    }).finally(() => { inflight = null })
    return inflight
  }

  /** 目录读取入口：超过 maxAgeMs 就同步刷新一次（同时吸收进行中的刷新）。 */
  async function ensureFresh(maxAgeMs = FRESH_MS) {
    if (disposed) return rowsCache
    if (inflight) return inflight
    if (Date.now() - refreshedAt > maxAgeMs) return refresh()
    return rowsCache
  }

  /** 防抖刷新（`llm/adapters-updated` 事件可能连发多次）。
   * 若触发时已有刷新正在进行，等待它结束后再核对一次扩展渠道清单，
   * 保证登录/停用扩展账号后一定会把变化发布给 DSH 模型目录。 */
  function scheduleRefresh(delayMs = 120) {
    if (disposed) return
    if (refreshTimer) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void (async () => {
        await refresh()
        const latest = extended?.rows?.() ?? []
        const cachedExt = rowsCache.filter(row => row && extended?.hasProvider?.(row.accountProvider))
        const changed = latest.length !== cachedExt.length
          || latest.some(row => !cachedExt.some(cached => cached.id === row.id))
        if (changed) await refresh()
        publishModelsIfChanged(rowsCache)
      })().catch(err => {
        logger?.warn?.(`free-model-hub: scheduled refresh failed: ${String(err?.message ?? err).slice(0, 200)}`)
      })
    }, delayMs)
    refreshTimer.unref?.()
  }

  /**
   * 启动流程：先等宿主里已有的账号渠道（例如 上游客户端）注册 provider；宽限期内没有
   * 任何账号渠道出现，才挂载自带的 channel-pack。
   * @param {{ scoped?: any, isStopped?: () => boolean }} options
   */
  async function bootstrap({ scoped, isStopped } = {}) {
    if (disposed) return mode
    scopedCtx = scoped ?? scopedCtx
    if (!service) { setMode('unavailable', '宿主未提供 llm 服务'); return mode }
    const stopped = () => disposed || (typeof isStopped === 'function' && isStopped())

    // 宿主里已有账号渠道的两种信号：已注册的渠道 provider，或 channel-pack 的 accountPool 服务。
    const hasHostChannels = () => presentProviders().length > 0 || accountPool() !== null
    const deadline = Date.now() + EXTERNAL_WAIT_MS
    while (!stopped()) {
      if (hasHostChannels()) break
      if (Date.now() >= deadline) break
      await delay(POLL_MS)
    }
    if (stopped()) return mode

    if (hasHostChannels()) {
      setMode('shared')
      await refresh()
      logger?.info?.('free-model-hub: account channels running in shared mode (host already provides them)')
      return mode
    }

    try {
      const pack = await import(new URL('../vendor/channel-pack/pack.js', import.meta.url).href)
      if (stopped()) return mode
      pack.apply(scoped, { disableOpencode: true })
      setMode('embedded')
      await refresh()
      logger?.info?.('free-model-hub: account channels mounted (embedded channel-pack)')
    } catch (err) {
      setMode('failed', String(err?.message ?? err))
      logger?.warn?.(`free-model-hub: account channels unavailable: ${String(err?.message ?? err).slice(0, 240)}`)
    }
    return mode
  }

  /** 账号渠道模型目录行（`account/<provider>/<model>`），已按「有启用账号」过滤。 */
  function rows() { return rowsCache }

  /** 解析 `account/<provider>/<model>` 并取上游模型元数据（缓存自 llm.resolveModelInfo）。 */
  function modelInfoForId(modelId) {
    const parsed = parseAccountModelId(modelId)
    if (!parsed) return undefined
    if (extended?.hasProvider?.(parsed.provider)) {
      const extInfo = extended.modelInfoForId?.(modelId)
      if (extInfo) return extInfo
    }
    return infoCache.get(`${parsed.provider}\u0000${parsed.model}`)
  }

  /**
   * 诊断视图：只返回计数与错误文本（不含任何账号/密钥），供 /v1/diagnostics/catalog 排查
   * 宿主模型目录与 llm/models-updated 事件链路。
   */
  async function diagnose() {
    const out = {
      mode,
      error,
      rows: rowsCache.length,
      extendedRows: extended?.rows?.().length ?? null,
      providers: null,
      hostModels: null,
      hostModelsError: null,
      extendedHostModels: null,
      resolvedErrors: [],
      hooks: null,
      emitError: null,
      adapterStats: stats ? { ...stats } : null,
    }
    try {
      if (service?.listProviders) out.providers = service.listProviders().map(p => p && p.id).filter(Boolean)
    } catch (e) { out.providersError = String(e?.message ?? e).slice(0, 300) }
    try {
      if (service?.listModels) {
        const models = await service.listModels('free-model-hub')
        out.hostModels = Array.isArray(models) ? models.length : null
        if (Array.isArray(models)) {
          for (const model of models) {
            try { await service.resolveModelInfo?.('free-model-hub', model.id) } catch (e) {
              if (out.resolvedErrors.length < 20) out.resolvedErrors.push({ id: model.id, error: String(e?.message ?? e).slice(0, 300) })
            }
          }
        }
      }
    } catch (e) { out.hostModelsError = String(e?.message ?? e).slice(0, 500) }
    try {
      if (service?.listModels && extended?.stateView) {
        out.extendedHostModels = {}
        for (const p of (extended.stateView().providers || [])) {
          try {
            const models = await service.listModels(p.id)
            out.extendedHostModels[p.id] = Array.isArray(models) ? models.length : null
          } catch (e) {
            out.extendedHostModels[p.id] = { error: String(e?.message ?? e).slice(0, 200) }
          }
        }
      }
    } catch (e) { out.extendedHostModelsError = String(e?.message ?? e).slice(0, 300) }
    try {
      const hooks = ctx?.events?._hooks
      if (hooks) {
        out.hooks = {
          modelsUpdated: hooks['llm/models-updated']?.length ?? 0,
          adaptersUpdated: hooks['llm/adapters-updated']?.length ?? 0,
        }
      }
    } catch (e) { out.hooksError = String(e?.message ?? e).slice(0, 200) }
    if (typeof ctx?.emit === 'function') {
      try {
        ctx.emit('llm/models-updated', 'free-model-hub')
        for (const p of (extended?.stateView?.().providers || [])) ctx.emit('llm/models-updated', p.id)
      } catch (e) { out.emitError = String(e?.message ?? e).slice(0, 300) }
    }
    return out
  }

  /** 管理 API /status 的账号渠道视图。 */
  function statusView() {
    return {
      mode,
      error,
      updatedAt: refreshedAt,
      modelCount: rowsCache.length,
      providers: providerStats.map(p => ({
        id: p.id, name: p.name, org: p.org, hint: p.hint,
        accounts: p.accounts, enabledAccounts: p.enabledAccounts, models: p.models,
      })),
      extended: extended && typeof extended.stateView === 'function' ? extended.stateView() : null,
    }
  }

  function dispose() {
    disposed = true
    if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null }
  }

  return {
    get mode() { return mode },
    get error() { return error },
    diagnose,
    bootstrap,
    refresh,
    ensureFresh,
    scheduleRefresh,
    rows,
    modelInfoForId,
    statusView,
    dispose,
  }
}