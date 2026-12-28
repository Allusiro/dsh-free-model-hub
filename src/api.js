/**
 * 管理 API（DSH webServer prefix /api/free-model-hub，auth 由 host 签名 Cookie 完成）。
 * 所有 handler 稳健防异常；响应 {ok:true,...} 或 {ok:false,error}；绝不回传明文 key。
 * @module src/api.js
 */

import { promises as fs } from 'node:fs'
import { applyProviderPatch, applySettingsPatch, createProvider, sanitizedSettingsView, sanitizeProvider, VERSION } from './settings.js'
import { statsView, savingsView } from './stats.js'
import { publicLocalOptimize, publicTokenSaver } from './token-saver-runtime.js'
import { CAVEMAN_LEVELS, PONYTAIL_LEVELS } from './token-saver.js'
import { OPTIMIZATIONS } from './local-optimize.js'
import { modelMetadataRows } from './catalog.js'
import { LANE_IDS, laneStatusView, fetchLaneModels } from './lanes.js'
import { normalizeCatalog } from './catalog.js'

const ICON_PATH = new URL('../icon.svg', import.meta.url)

function send(res, statusCode, value) {
  const body = JSON.stringify(value)
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

function ok(res, value) { send(res, 200, { ok: true, ...value }) }
function fail(res, statusCode, error) { send(res, statusCode, { ok: false, error: String(error).slice(0, 300) }) }

/** 请求体被拒（已发送 400/413 响应）的哨兵；必须与合法 JSON 值（包括 null）区分开。 */
const BAD_BODY = Symbol('free-model-hub:bad-body')

/** 读取请求体（限制 1MB，必须是 JSON 对象）。 */
async function readBody(req, res) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) { fail(res, 413, '请求体过大（上限 1MB）'); return BAD_BODY }
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  let parsed
  try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { fail(res, 400, '请求体不是合法 JSON'); return BAD_BODY }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    fail(res, 400, 'the request body must be a JSON object')
    return BAD_BODY
  }
  return parsed
}

/** 组装管理 API 路由表（每个 handler 拥有完整响应生命周期）。 */
export function createApiRoutes(deps) {
  const { stores, runtime, gateway, laneStates, refreshCatalog, logger, accounts, extendedAccounts } = deps

  function currentSettings() { return stores.settings.get() }

  function accountRows() {
    try { return accounts?.rows?.() ?? [] } catch { return [] }
  }

  function buildStatus() {
    const settings = currentSettings()
    const catalog = normalizeCatalog(stores.catalog.get())
    return {
      name: 'FreeModel Hub',
      version: VERSION,
      enabled: settings.enabled !== false,
      gateway: gateway.currentStatus(),
      lanes: LANE_IDS.map(id => laneStatusView(settings, catalog, laneStates, id)),
      providers: (settings.providers ?? []).map(sanitizeProvider),
      models: modelMetadataRows(settings, catalog, accountRows()),
      accounts: accounts?.statusView?.() ?? null,
      accountsEnabled: settings.accounts?.enabled !== false,
      stats: statsView(stores.stats),
      dataDir: stores.dataDir,
      updatedAt: Date.now(),
    }
  }

  async function handleRefresh() {
    const settings = currentSettings()
    const refreshed = {}
    const lanes = {}
    for (const id of LANE_IDS) {
      lanes[id] = { models: [], error: null }
      if (settings.enabled === false || settings.lanes?.[id]?.enabled === false) {
        refreshed[id] = { modelCount: 0, error: 'disabled' }
        continue
      }
      const result = await fetchLaneModels(id, settings.lanes?.[id]?.baseUrl, settings)
      // 上游 listing 失败时 fetchLaneModels 会返回静态兜底模型；模型数按实际可用目录计，
      // 同时保留 error 供状态/排障查看。
      refreshed[id] = result.error
        ? { modelCount: result.models.length, error: result.error }
        : { modelCount: result.models.length }
      lanes[id] = { models: result.models, error: result.error }
    }
    const catalog = normalizeCatalog(stores.catalog.get())
    catalog.lanes = lanes
    catalog.updatedAt = Date.now()
    stores.catalog.set(catalog)
    // 账号渠道模型目录：重读宿主已注册 provider 的模型清单（失败不影响其它刷新）。
    try { await accounts?.refresh?.() } catch { /* ignore */ }
    return { status: buildStatus(), refreshed }
  }
  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname
    const method = req.method ?? 'GET'
    const route = `${method} ${path}`
    try {
      // ── status / settings ─────────────────────────────────────────
      if (route === 'GET /api/free-model-hub/status') {
        try { await accounts?.ensureFresh?.(1500) } catch { /* 用现有快照即可 */ }
        ok(res, buildStatus())
        return
      }
      if (route === 'GET /api/free-model-hub/settings') {
        ok(res, { settings: sanitizedSettingsView(currentSettings()) })
        return
      }
      if (route === 'PUT /api/free-model-hub/settings') {
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        let next
        try {
          next = applySettingsPatch(currentSettings(), body)
        } catch (error) {
          fail(res, 400, String(error?.message ?? error))
          return
        }
        stores.settings.set(next)
        // 设置立即生效：网关按设置重启，adapter 路由实时读设置。
        // 全局总开关或网关开关任一关闭，都必须停掉监听（仅看 gateway.enabled 会漏掉全局关闭）。
        if (next.enabled !== false && next.gateway.enabled !== false) await gateway.start()
        else await gateway.stop()
        ok(res, { status: buildStatus() })
        return
      }

      // ── refresh ──────────────────────────────────────────────────
      if (route === 'POST /api/free-model-hub/refresh') {
        const result = await handleRefresh()
        ok(res, result)
        return
      }

      // ── accounts（账号渠道：只重读目录/统计，登录与开关走宿主 channel-pack RPC）──
      if (route === 'POST /api/free-model-hub/accounts/refresh') {
        try { await accounts?.refresh?.() } catch (error) {
          fail(res, 500, String(error?.message ?? error))
          return
        }
        ok(res, { status: buildStatus() })
        return
      }

      // ── 扩展渠道（每日签到 / 免费 API，由 FreeModel Hub 自有运行时管理）──
      if (route === 'GET /api/free-model-hub/extended/state') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        ok(res, { state: extendedAccounts.stateView() })
        return
      }
      if (route === 'POST /api/free-model-hub/extended/refresh') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          await extendedAccounts.refresh(body?.provider || undefined, { force: true })
        } catch (error) { fail(res, 502, String(error?.message ?? error)); return }
        ok(res, { state: extendedAccounts.stateView() })
        return
      }
      if (route === 'POST /api/free-model-hub/extended/credentials') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const state = await extendedAccounts.addCredential(body?.provider, body?.values || body?.credential || {})
          ok(res, { state })
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/login/start') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const login = await extendedAccounts.startLogin(body?.provider)
          ok(res, { login })
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/login/poll') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const result = await extendedAccounts.pollLogin(body?.loginId)
          ok(res, result)
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/checkin') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const result = await extendedAccounts.checkInProvider(body?.provider, body?.accountId || undefined)
          ok(res, { result, state: extendedAccounts.stateView() })
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/checkin-all') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        try {
          const result = await extendedAccounts.checkInAll()
          ok(res, result)
        } catch (error) { fail(res, 500, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/account/remove') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const state = await extendedAccounts.removeAccount(body?.provider, body?.accountId)
          ok(res, { state })
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/account/setActive') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const state = await extendedAccounts.setActiveAccount(body?.provider, body?.accountId)
          ok(res, { state })
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }
      if (route === 'POST /api/free-model-hub/extended/provider') {
        if (!extendedAccounts) { fail(res, 503, '扩展渠道运行时未初始化'); return }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        try {
          const state = extendedAccounts.setProviderEnabled(body?.provider, body?.enabled !== false)
          ok(res, { state })
        } catch (error) { fail(res, 400, String(error?.message ?? error)); return }
        return
      }

      // ── Token Saver（省 Token，内置）────────────────────
      if (route === 'GET /api/free-model-hub/token-saver') {
        send(res, 200, { ...publicTokenSaver(currentSettings().tokenSaver), savings: savingsView(stores.stats) })
        return
      }
      if (route === 'POST /api/free-model-hub/token-saver') {
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        if (!body || typeof body !== 'object' || Array.isArray(body)) { fail(res, 400, 'the request body must be a JSON object'); return }
        const current = currentSettings().tokenSaver ?? {}
        const prompts = { ...(current.prompts ?? {}) }
        if (body.prompts !== null && typeof body.prompts === 'object') {
          if (body.prompts.caveman !== undefined) {
            const level = String(body.prompts.caveman)
            if (!CAVEMAN_LEVELS.includes(level)) { fail(res, 400, `caveman level must be one of ${CAVEMAN_LEVELS.join(', ')}`); return }
            prompts.caveman = level
          }
          if (body.prompts.ponytail !== undefined) {
            const level = String(body.prompts.ponytail)
            if (!PONYTAIL_LEVELS.includes(level)) { fail(res, 400, `ponytail level must be one of ${PONYTAIL_LEVELS.join(', ')}`); return }
            prompts.ponytail = level
          }
        }
        const next = {
          ...current,
          prompts,
          ...body.enabled === undefined ? {} : { enabled: body.enabled === true },
          ...body.rtk === undefined ? {} : { rtk: body.rtk === true },
        }
        stores.settings.set({ ...currentSettings(), tokenSaver: next })
        ok(res, { tokenSaver: publicTokenSaver(next) })
        return
      }
      // ── 五类本地应答 ─────────────────────────────────────────────
      if (route === 'GET /api/free-model-hub/local-optimize') {
        send(res, 200, publicLocalOptimize(currentSettings().localOptimize))
        return
      }
      if (route === 'POST /api/free-model-hub/local-optimize') {
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        if (!body || typeof body !== 'object' || Array.isArray(body)) { fail(res, 400, 'the request body must be a JSON object'); return }
        const current = currentSettings().localOptimize ?? {}
        const next = { ...current }
        if (body.enabled !== undefined) next.enabled = body.enabled === true
        for (const kind of OPTIMIZATIONS) if (body[kind] !== undefined) next[kind] = body[kind] === true
        stores.settings.set({ ...currentSettings(), localOptimize: next })
        ok(res, { localOptimize: publicLocalOptimize(next) })
        return
      }

      // ── stats ────────────────────────────────────────────────────
      if (route === 'GET /api/free-model-hub/stats') {
        ok(res, statsView(stores.stats))
        return
      }

      // ── providers CRUD ───────────────────────────────────────────
      if (route === 'POST /api/free-model-hub/providers') {
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        if (!body?.baseUrl) { fail(res, 400, '缺少 baseUrl'); return }
        const { list, created } = createProvider(currentSettings(), body)
        const next = { ...currentSettings(), providers: list }
        stores.settings.set(next)
        // 新建时 models 为空则尝试 discovery 补全（失败不阻止保存）。
        if ((created.models ?? []).length === 0) {
          try {
            const ids = await runtime.fetchProviderModels(created)
            if (ids.length) {
              const withModels = { ...currentSettings(), providers: currentSettings().providers.map(p => p.id === created.id ? { ...p, models: ids } : p) }
              stores.settings.set(withModels)
            }
          } catch { /* discovery 失败不阻止保存 */ }
        }
        ok(res, { provider: sanitizeProvider(currentSettings().providers.find(p => p.id === created.id)) })
        return
      }
      const providerMatch = /^PUT \/api\/free-model-hub\/providers\/([^/]+)$/.exec(route)
      if (providerMatch) {
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        const provider = currentSettings().providers.find(p => p.id === providerMatch[1])
        if (!provider) { fail(res, 404, `provider ${providerMatch[1]} 不存在`); return }
        const next = applyProviderPatch(provider, body)
        const list = currentSettings().providers.map(p => p.id === provider.id ? next : p)
        stores.settings.set({ ...currentSettings(), providers: list })
        ok(res, { provider: sanitizeProvider(next) })
        return
      }
      const deleteMatch = /^DELETE \/api\/free-model-hub\/providers\/([^/]+)$/.exec(route)
      if (deleteMatch) {
        const list = currentSettings().providers.filter(p => p.id !== deleteMatch[1])
        stores.settings.set({ ...currentSettings(), providers: list })
        ok(res, {})
        return
      }
      const testMatch = /^POST \/api\/free-model-hub\/providers\/([^/]+)\/test$/.exec(route)
      if (testMatch) {
        const provider = currentSettings().providers.find(p => p.id === testMatch[1])
        if (!provider) { fail(res, 404, `provider ${testMatch[1]} 不存在`); return }
        const started = Date.now()
        try {
          const ids = await runtime.fetchProviderModels(provider)
          const lastTest = { ok: true, at: Date.now(), latencyMs: Date.now() - started, modelCount: ids.length }
          const list = currentSettings().providers.map(p => p.id === provider.id ? { ...p, lastTest } : p)
          stores.settings.set({ ...currentSettings(), providers: list })
          ok(res, { ok: true, latencyMs: lastTest.latencyMs, models: ids })
        } catch (error) {
          const lastTest = { ok: false, at: Date.now(), latencyMs: Date.now() - started, error: String(error?.message ?? error).slice(0, 200) }
          const list = currentSettings().providers.map(p => p.id === provider.id ? { ...p, lastTest } : p)
          stores.settings.set({ ...currentSettings(), providers: list })
          // ok:false 但 HTTP 200，方便 UI 展示。
          ok(res, { ok: false, latencyMs: lastTest.latencyMs, error: lastTest.error })
        }
        return
      }

      // ── icon ─────────────────────────────────────────────────────
      if (route === 'GET /api/free-model-hub/icon') {
        try {
          const content = await fs.readFile(ICON_PATH)
          res.writeHead(200, {
            'content-type': 'image/svg+xml',
            'cache-control': 'public, max-age=3600',
          })
          res.end(content)
        } catch {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
          res.end('icon not found')
        }
        return
      }

      // 未知路由 / 方法：只有“路径存在、方法不支持”才回 405；未知子路由一律 404。
      const knownPaths = [
        [/^\/api\/free-model-hub\/status$/, ['GET']],
        [/^\/api\/free-model-hub\/settings$/, ['GET', 'PUT']],
        [/^\/api\/free-model-hub\/refresh$/, ['POST']],
        [/^\/api\/free-model-hub\/accounts\/refresh$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/state$/, ['GET']],
        [/^\/api\/free-model-hub\/extended\/refresh$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/credentials$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/login\/start$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/login\/poll$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/checkin$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/checkin-all$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/account\/remove$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/account\/setActive$/, ['POST']],
        [/^\/api\/free-model-hub\/extended\/provider$/, ['POST']],
        [/^\/api\/free-model-hub\/token-saver$/, ['GET', 'POST']],
        [/^\/api\/free-model-hub\/local-optimize$/, ['GET', 'POST']],
        [/^\/api\/free-model-hub\/stats$/, ['GET']],
        [/^\/api\/free-model-hub\/providers$/, ['POST']],
        [/^\/api\/free-model-hub\/icon$/, ['GET']],
        [/^\/api\/free-model-hub\/providers\/[^/]+$/, ['PUT', 'DELETE']],
        [/^\/api\/free-model-hub\/providers\/[^/]+\/test$/, ['POST']],
      ]
      for (const [pattern, methods] of knownPaths) {
        if (!pattern.test(path)) continue
        if (!methods.includes(method)) {
          res.setHeader?.('allow', methods.join(', '))
          fail(res, 405, `方法不允许：${method} ${path}`)
          return
        }
        // 走到这里说明路径和方法本应有对应 handler，属内部遗漏，按未知路由处理。
        break
      }
      fail(res, 404, `未知路由：${method} ${path}`)
    } catch (error) {
      logger?.warn?.(`free-model-hub: api handler error: ${String(error?.stack ?? error).slice(0, 500)}`)
      if (res.headersSent) { res.destroy(); return }
      fail(res, 500, String(error?.message ?? error))
    }
  }

  // 兼容直接调用（不经 webServer 的自测）。
  async function handler(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    req.url = url.pathname + url.search
    await handle(req, res)
  }
  handler.raw = handle

  return handler
}
