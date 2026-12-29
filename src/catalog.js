/**
 * 模型目录与路由：暴露给 DSH / 网关的模型 ID（auto、lane/model、byok/provider/model）、
 * 上游路由解析、auto 降级链。目录来自 lane listing（持久化 catalog.json）+ BYOK 手动模型。
 * @module src/catalog.js
 */

import { LANE_IDS, laneEnabled } from './lanes.js'
import { parseAccountModelId } from './account-providers.js'
import { isFreeModelIdAllowed } from './free-model-filter.js'

/**
 * 保守默认容量（未知模型 / 免费线路 / BYOK 用）。
 * 注意：DSH 的 compaction-basic 在切换模型时会预留 defaultMaxTokens(4096) + headroomTokens(65536)；
 * contextWindow 若只有 32768 会「leaving no pressure budget」导致无法切到任何本插件模型。
 * 131072 给压缩压力预算留出约 61k，且主流免费上游（Qwen / Llama / Mistral / gpt-oss / DeepSeek）均支持。
 */
export const FALLBACK_CONTEXT = 131072
export const FALLBACK_MAX_TOKENS = 4096
export const DEFAULT_EFFORTS = [
  { id: 'low', name: 'Low' },
  { id: 'medium', name: 'Medium' },
  { id: 'high', name: 'High' },
]

export function defaultCatalog() {
  return { lanes: {}, updatedAt: 0 }
}

/** 规范化目录文件。 */
export function normalizeCatalog(raw) {
  const out = defaultCatalog()
  if (raw && typeof raw === 'object') {
    out.lanes = {}
    for (const id of LANE_IDS) {
      const lane = raw.lanes?.[id]
      out.lanes[id] = {
        models: Array.isArray(lane?.models)
          ? lane.models.filter(m => typeof m === 'string' && m && isFreeModelIdAllowed(id, m))
          : [],
        updatedAt: Number(lane?.updatedAt) || 0,
        error: lane?.error ? String(lane.error) : null,
      }
    }
    out.updatedAt = Number(raw.updatedAt) || 0
  }
  return out
}

/** 保存目录（合并写回）。 */
export function saveCatalog(catalogStore, view) {
  catalogStore.set(view)
}

/** 当前目录视图。 */
export function catalogView(catalogStore) {
  const raw = catalogStore.get()
  return normalizeCatalog(raw)
}

/**
 * 解析暴露模型 ID → 上游路由。
 * - `auto` → { kind:'auto' }
 * - `opencode/<model>` / `freeai/<model>` / `kilo/<model>` / `pollinations/<model>` → lane
 * - 裸的已知 lane 模型 id → 自动映射同 id
 * - `byok/<providerId>/<model>` → BYOK provider
 * 返回 null 表示找不到（调用方报 400/404 风格错误）。
 */
export function resolveRoute(modelId, settings, catalog) {
  const id = String(modelId ?? '').trim()
  if (!id) return null
  if (id === 'auto') return { kind: 'auto' }
  const slash = id.indexOf('/')
  if (slash > 0) {
    const head = id.slice(0, slash)
    const rest = id.slice(slash + 1)
    if (LANE_IDS.includes(head)) {
      if (!laneEnabled(settings, head)) return { kind: 'error', message: `线路 ${head} 未启用` }
      // 目录成员资格是建议性的（DSH 核心路由接受未列出模型）：前缀路由只要
      // lane 启用就接受，目录里有就给元数据，没有也用保守默认值。
      return { kind: 'lane', lane: head, upstreamModel: rest }
    }
    if (head === 'account') {
      // account/<provider>/<model>：账号渠道（channel-pack 注册的 provider）
      const parsed = parseAccountModelId(id)
      if (!parsed) return null
      if (settings?.accounts?.enabled === false) return { kind: 'error', message: '账号渠道已关闭（settings.accounts.enabled=false）' }
      return { kind: 'account', accountProvider: parsed.provider, upstreamModel: parsed.model }
    }
    if (head === 'byok') {
      // 重新解析：byok/<providerId>/<model>
      const second = id.indexOf('/', slash + 1)
      if (second < 0) return null
      const providerId = id.slice(slash + 1, second)
      const model = id.slice(second + 1)
      const provider = (settings.providers ?? []).find(p => p.id === providerId && p.enabled !== false)
      if (!provider) return { kind: 'error', message: `BYOK provider ${providerId} 不存在或未启用` }
      if (!Array.isArray(provider.models) || !provider.models.includes(model)) {
        return { kind: 'error', message: `provider ${providerId} 没有模型 ${model}` }
      }
      return { kind: 'byok', providerId, upstreamModel: model }
    }
    return null
  }
  // 裸模型 id：尝试映射到已知 lane。
  for (const laneId of LANE_IDS) {
    if (!laneEnabled(settings, laneId)) continue
    const models = catalog?.lanes?.[laneId]?.models ?? []
    if (models.includes(id)) return { kind: 'lane', lane: laneId, upstreamModel: id }
  }
  return null
}

/** auto 降级链顺序：Kilo（稳定可用）→ OpenCode 免费（DeepSeek V4.1 Flash 等）→ Free.ai → Pollinations。 */
export const AUTO_ORDER = ['kilo', 'opencode', 'freeai', 'pollinations']

export function autoChain(settings, catalog) {
  const chain = []
  const preferred = {
    opencode: 'deepseek-v4.1-flash-free',
    kilo: 'kilo-auto/free',
    freeai: 'auto',
    pollinations: 'openai-fast',
  }
  for (const laneId of AUTO_ORDER) {
    if (!LANE_IDS.includes(laneId) || !laneEnabled(settings, laneId)) continue
    const models = (catalog?.lanes?.[laneId]?.models ?? []).filter(m => typeof m === 'string' && isFreeModelIdAllowed(laneId, m))
    if (models.length === 0) continue
    const first = preferred[laneId] && models.includes(preferred[laneId]) ? preferred[laneId] : models[0]
    chain.push({ kind: 'lane', lane: laneId, upstreamModel: first })
  }
  return chain
}

/**
 * 当前可用模型行（DSH listModels 与网关 /v1/models 共用）。
 * @param {any[]} [accountRows] 账号渠道模型行（由 src/accounts.js 的 refresh() 产出，可为空）
 */
export function visibleModelRows(settings, catalog, accountRows = []) {
  if (settings.enabled === false) return []
  const rows = []
  if (autoChain(settings, catalog).length > 0) {
    rows.push({
      id: 'auto', name: 'Auto · 免费模型自动降级', lane: 'auto', upstreamModel: 'auto',
      free: true, contextWindow: FALLBACK_CONTEXT, maxTokens: FALLBACK_MAX_TOKENS,
    })
  }
  for (const laneId of LANE_IDS) {
    if (!laneEnabled(settings, laneId)) continue
    const models = (catalog?.lanes?.[laneId]?.models ?? []).filter(m => typeof m === 'string' && isFreeModelIdAllowed(laneId, m))
    for (const model of models) {
      rows.push({
        id: `${laneId}/${model}`, name: model, lane: laneId, upstreamModel: model,
        free: true, contextWindow: FALLBACK_CONTEXT, maxTokens: FALLBACK_MAX_TOKENS,
      })
    }
  }
  for (const provider of settings.providers ?? []) {
    if (provider.enabled === false) continue
    for (const model of provider.models ?? []) {
      rows.push({
        id: `byok/${provider.id}/${model}`, name: model, lane: 'byok', upstreamModel: model,
        providerId: provider.id, free: false, contextWindow: FALLBACK_CONTEXT, maxTokens: FALLBACK_MAX_TOKENS,
      })
    }
  }
  if (settings?.accounts?.enabled !== false && Array.isArray(accountRows)) {
    for (const row of accountRows) {
      if (!row || typeof row.id !== 'string' || row.id === '') continue
      rows.push({
        id: row.id,
        name: row.name ?? row.upstreamModel ?? row.id,
        accountProviderName: row.accountProviderName,
        lane: 'account',
        accountProvider: row.accountProvider,
        upstreamModel: row.upstreamModel,
        free: row.free !== false,
        contextWindow: Number.isInteger(row.contextWindow) ? row.contextWindow : FALLBACK_CONTEXT,
        maxTokens: Number.isSafeInteger(row.maxTokens) ? row.maxTokens : FALLBACK_MAX_TOKENS,
      })
    }
  }
  return rows
}

/** 模型展示元数据（status API 的 models 数组）。 */
export function modelMetadataRows(settings, catalog, accountRows = []) {
  return visibleModelRows(settings, catalog, accountRows).map(row => ({
    id: row.id, lane: row.lane, upstreamModel: row.upstreamModel, name: row.name,
    free: row.free === true,
    contextWindow: row.contextWindow ?? FALLBACK_CONTEXT,
    maxTokens: row.maxTokens ?? FALLBACK_MAX_TOKENS,
    ...(row.providerId ? { providerId: row.providerId } : {}),
    ...(row.accountProvider ? { accountProvider: row.accountProvider } : {}),
  }))
}

/** resolveModel 元数据（DSH 强校验：context.contextWindow、defaultMaxTokens、reasoning.efforts）。 */
export function resolveModelInfo(route, modelId) {
  const base = {
    provider: 'free-model-hub',
    id: modelId,
    name: modelId,
    inputModalities: ['text'],
    context: { contextWindow: FALLBACK_CONTEXT },
    defaultMaxTokens: FALLBACK_MAX_TOKENS,
    reasoning: { efforts: DEFAULT_EFFORTS, defaultEffort: 'medium' },
  }
  if (modelId === 'auto') {
    return { ...base, name: 'Auto · 免费模型自动降级' }
  }
  return base
}

/**
 * 账号渠道模型的 DSH ModelInfo：能力元数据取自上游 provider（llm.resolveModelInfo），
 * 缺失时退回保守默认值。上游未声明 reasoning 时**不**附带 reasoning 字段，
 * 免得给一个不支持思考档位的模型暴露无效选项。
 */
export function resolveAccountModelInfo(modelId, upstreamInfo) {
  const contextWindow = Number.isInteger(upstreamInfo?.context?.contextWindow) && upstreamInfo.context.contextWindow > 0
    ? upstreamInfo.context.contextWindow : FALLBACK_CONTEXT
  const defaultMaxTokens = Number.isSafeInteger(upstreamInfo?.defaultMaxTokens) && upstreamInfo.defaultMaxTokens > 0
    ? upstreamInfo.defaultMaxTokens : FALLBACK_MAX_TOKENS
  const info = {
    provider: 'free-model-hub',
    id: modelId,
    name: typeof upstreamInfo?.name === 'string' && upstreamInfo.name ? upstreamInfo.name : modelId,
    inputModalities: ['text'],
    context: { contextWindow },
    defaultMaxTokens,
  }
  const efforts = upstreamInfo?.reasoning?.efforts
  if (Array.isArray(efforts) && efforts.length > 0) {
    const valid = efforts.filter(e => e && typeof e.id === 'string' && e.id && typeof e.name === 'string' && e.name)
    if (valid.length > 0) {
      const defaultEffort = typeof upstreamInfo.reasoning.defaultEffort === 'string'
        && valid.some(e => e.id === upstreamInfo.reasoning.defaultEffort)
        ? upstreamInfo.reasoning.defaultEffort : undefined
      info.reasoning = {
        efforts: valid.map(e => ({ id: e.id, name: e.name, ...(typeof e.description === 'string' ? { description: e.description } : {}) })),
        ...(defaultEffort ? { defaultEffort } : {}),
      }
    }
  }
  return info
}
