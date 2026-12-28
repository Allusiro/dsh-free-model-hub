/**
 * FreeModel Hub — DSH 插件 Host 半身入口。
 *
 * - 注册 LLM adapter（单一路由 free-model-hub）
 * - 注册可配置 provider 目录与模型发现
 * - 在 DSH webServer 上注册受鉴权的管理 API（/api/free-model-hub）
 * - 启动本地 OpenAI 兼容网关（独立 http.Server，仅回环）
 * - 数据/设置/用量持久化到 <DSH_HOME>/free-model-hub
 *
 * 生命周期全部走 ctx.effect / ctx.inject：卸载或 HMR 重载时关闭网关端口、
 * 释放 adapter 路由、flush 统计，防止端口占用与路由残留。
 *
 * @module dsh-free-model-hub
 */

import { createStores } from './src/store.js'
import { loadSettings } from './src/settings.js'
import { createStatsRecorder, recordSavings } from './src/stats.js'
import { createLaneStates, fetchLaneModels, LANE_IDS } from './src/lanes.js'
import { createChatRuntime } from './src/chat.js'
import { createAdapter, adapterStats } from './src/adapter.js'
import { createGateway } from './src/gateway.js'
import { createApiRoutes } from './src/api.js'
import { createAccountChannels } from './src/accounts.js'
import { createAccountBridge } from './src/account-chat.js'
import { createExtendedAccounts } from './src/extended-accounts.js'
import { createExtendedAdapter } from './src/extended-adapter.js'
import { EXTENDED_PROVIDER_IDS } from './src/extended-providers.js'
import { normalizeCatalog } from './src/catalog.js'

export const inject = ['llm']

const PROVIDER = 'free-model-hub'

export function apply(ctx, config) {
  const logger = ctx.logger ?? console
  const stores = createStores()
  loadSettings(stores.settings) // 首次启动生成默认设置与网关密钥
  const laneStates = createLaneStates()
  const statsRecorder = createStatsRecorder(stores.stats)
  // 账号渠道（10 个 channel-pack 账号渠道）：宿主已有则共享，没有则挂载自带的 vendor pack。
  // 另外由 FreeModel Hub 自有运行时提供 7 个每日签到/免费 API 扩展渠道（不依赖 channel-pack）。
  const extendedAccounts = createExtendedAccounts({
    logger,
    getSettings: () => stores.settings.get(),
    recordSavings: report => recordSavings(stores.stats, report),
  })
  const accounts = createAccountChannels({
    logger,
    llm: ctx.llm,
    extended: extendedAccounts,
    ctx,
    stats: adapterStats,
    // DSH 按 provider 缓存模型目录；任何账号渠道/扩展渠道模型增删后，通知宿主重新拉取
    // 对应 provider 的 listModels，否则登录/启停/刷新后模型不会出现在模型选择器里。
    onModelsUpdated: () => {
      for (const providerId of [PROVIDER, ...EXTENDED_PROVIDER_IDS]) {
        try { ctx.emit?.('llm/models-updated', providerId) } catch (error) {
          logger.warn?.(`free-model-hub: emit llm/models-updated failed: ${String(error?.message ?? error).slice(0, 200)}`)
        }
      }
    },
  })
  const accountBridge = createAccountBridge({
    llm: ctx.llm, accounts, extended: extendedAccounts, logger,
    getSettings: () => stores.settings.get(),
    recordSavings: report => recordSavings(stores.stats, report),
  })
  extendedAccounts.setOnChange(() => { accounts.scheduleRefresh(120) })
  void extendedAccounts.start().then(() => { accounts.scheduleRefresh(0) }).catch((error) => {
    logger.warn?.(`free-model-hub: extended channels start failed: ${String(error?.message ?? error).slice(0, 200)}`)
  })

  const runtime = createChatRuntime({
    stores,
    stats: statsRecorder,
    laneStates,
    catalogView: () => normalizeCatalog(stores.catalog.get()),
    accountBridge,
    logger,
  })
  const gateway = createGateway(runtime, stores, laneStates, logger, accounts)
  const adapter = createAdapter(runtime, () => normalizeCatalog(stores.catalog.get()), accounts)
  const extendedAdapter = createExtendedAdapter(extendedAccounts, runtime)

  let disposed = false

  // ── adapter 注册 ─────────────────────────────────────────────────
  const registration = ctx.llm.registerAdapter([PROVIDER], adapter)
  // 7 个扩展账号渠道各自注册为独立 DSH provider（与 TRAE (字节) 一致的展示方式）。
  const extendedRegistration = ctx.llm.registerAdapter(EXTENDED_PROVIDER_IDS, extendedAdapter)
  ctx.llm.registerConfigurableProviders?.([
    { provider: PROVIDER, displayName: 'FreeModel Hub', settingsNs: 'settings.freeModelHub', settingsPath: [] },
  ])
  ctx.llm.registerModelDiscovery?.('settings.freeModelHub', async () => {
    // 发现即刷新目录（只刷 listing，不发真实对话探测）。
    await refreshCatalog()
    const rows = await adapter.listModels(PROVIDER)
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      inputModalities: row.inputModalities,
    }))
  })

  // ── 账号渠道（channel-pack）：宿主已有（如 上游客户端）则共享，否则自带挂载 ──
  ctx.inject(['credentials', 'commands', 'llm'], (scoped) => {
    let stopped = false
    scoped.effect(() => () => { stopped = true }, 'free-model-hub: account channels')
    void accounts.bootstrap({ scoped, isStopped: () => stopped || disposed }).catch((error) => {
      logger.warn?.(`free-model-hub: account channels bootstrap failed: ${String(error?.message ?? error).slice(0, 200)}`)
    })
  })
  // channel-pack 在账号/模型/登录变化后会发这个事件；防抖重读目录，让账号渠道模型清单跟上。
  ctx.on?.('llm/adapters-updated', () => { accounts.scheduleRefresh(120) })

  // ── 管理 API（webServer 可选依赖，缺失时 pends，不阻塞模型通道）──────
  const apiHandler = createApiRoutes({ stores, runtime, gateway, laneStates, logger, accounts, extendedAccounts })
  ctx.inject(['webServer'], (scoped) => {
    const server = scoped.webServer
    scoped.effect(
      () => server.register({ kind: 'prefix', path: '/api/free-model-hub', auth: 'required', handler: apiHandler }),
      'free-model-hub: api routes',
    )
    logger.info?.('free-model-hub: management API mounted at /api/free-model-hub')
  })

  // ── 网关（enabled 时启动；失败不让插件崩溃）────────────────────────
  async function startGateway() {
    if (disposed) return
    const current = stores.settings.get()
    if (current.enabled === false || current.gateway?.enabled === false) return
    const status = await gateway.start()
    if (status.running) logger.info?.(`free-model-hub: gateway listening at ${status.url ?? `http://${status.host}:${status.port}/v1`}`)
    else logger.warn?.(`free-model-hub: gateway not running: ${status.error}`)
  }
  void startGateway()

  // ── 目录刷新（后台；失败静默，静态兜底生效）────────────────────────
  async function refreshCatalog() {
    if (disposed) return {}
    const refreshed = {}
    const current = stores.settings.get()
    const next = normalizeCatalog(stores.catalog.get())
    for (const laneId of LANE_IDS) {
      if (current.enabled === false || current.lanes?.[laneId]?.enabled === false) {
        refreshed[laneId] = { modelCount: 0, error: 'disabled' }
        continue
      }
      const result = await fetchLaneModels(laneId, current.lanes?.[laneId]?.baseUrl, current)
      next.lanes[laneId] = { models: result.models, updatedAt: Date.now(), error: result.error }
      refreshed[laneId] = result.error
        ? { modelCount: result.models.length, error: result.error }
        : { modelCount: result.models.length }
    }
    next.updatedAt = Date.now()
    stores.catalog.set(next)
    return refreshed
  }
  void refreshCatalog().catch(error => logger.warn?.(`free-model-hub: initial catalog refresh failed: ${String(error?.message ?? error).slice(0, 200)}`))

  // ── 生命周期 ─────────────────────────────────────────────────────
  ctx.effect(() => async () => {
    disposed = true
    // 先摘路由与 API，再关网关端口，最后 flush 统计。
    try { accounts.dispose() } catch { /* ignore */ }
    try { await extendedAccounts.dispose() } catch { /* ignore */ }
    try { registration() } catch { /* 已释放 */ }
    try { extendedRegistration?.() } catch { /* 已释放 */ }
    await gateway.stop()
    await statsRecorder.flush()
    await stores.flush()
  }, 'free-model-hub: lifecycle')

  // webServer 不可用时管理 API 不挂载（模型通道不受影响）。
  logger.info?.('free-model-hub: applied (provider free-model-hub)')
}

// 只使用命名导出（export function apply + export const inject），与上游一致。
// 不要再添加 `export default { apply }`：混用导出形式会让 Loader 忽略 inject，
// 激活时报 `cannot get property "llm" without inject`。
