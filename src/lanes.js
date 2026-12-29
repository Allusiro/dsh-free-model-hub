/**
 * 上游免费线路（全部免密、无需 API Key）：
 * - opencode：OpenCode 匿名免费池（DeepSeek V4.1 Flash / GLM 5.3 Flash 等，实现 请求指纹，按 IP 有免费额度）
 * - kilo：Kilo AI Gateway（仅暴露 isFree 模型，支持流式与工具调用）
 * - freeai：Free.ai（OpenAI 兼容，Qwen / DeepSeek，支持流式与工具调用）
 * - pollinations：Pollinations 匿名线（上游强制非流式，下游 JSON→SSE 兼容）
 * 每条 lane 负责：模型列表抓取（含静态兜底）、请求头构造、429 冷却记录。
 * @module src/lanes.js
 */
import { OPENCODE_FREE_FALLBACK, buildOpenCodeLaneRequest, fetchOpenCodeModels } from './opencode-lane.js'
import { isFreeModelAllowed, isFreeModelIdAllowed } from './free-model-filter.js'

export const LANE_IDS = ['opencode', 'kilo', 'freeai', 'pollinations']

/** auto 降级链与模型列表排序都优先选这些模型；auto 顺序见 catalog.js 的 AUTO_ORDER。 */
export const PREFERRED_MODELS = {
  opencode: 'deepseek-v4.1-flash-free',
  kilo: 'kilo-auto/free',
  freeai: 'auto',
  pollinations: 'openai-fast',
}

export const LANE_META = {
  opencode: {
    id: 'opencode',
    name: 'OpenCode 免费',
    note: '免密 OpenCode 免费池（DeepSeek V4.1 Flash / GLM 5.3 Flash 等），仅保留 ≥100B 前沿/未标注规模的聊天模型；实现 客户端指纹，按 IP 有免费额度，限流时自动降级',
  },
  kilo: {
    id: 'kilo',
    name: 'Kilo 免费',
    note: '免密 Kilo AI Gateway，仅保留 isFree 中 ≥100B 或未标注规模的前沿模型（Auto Free / INTELLECT-4 / Nemotron Super VL 等），已过滤 <100B 小模型；约 100 次/小时/IP',
  },
  freeai: {
    id: 'freeai',
    name: 'Free.ai 免费',
    note: '免密 OpenAI 兼容线；上游当前全部模型均为 Qwen4 35B（<100B），已按 ≥100B 规则过滤为空，不再展示模型',
  },
  pollinations: {
    id: 'pollinations',
    name: 'Pollinations 免费',
    note: '免密匿名线；上游当前仅提供 30B Nemotron 3.5 Lightning（openai-fast 等别名），已按 ≥100B 规则过滤为空；上游已改为非流式并自动转 SSE，避免流式挂起',
  },
}

/** 静态兜底模型（上游 listing 不可用时使用）；同样过滤 <100B 小模型与非聊天模型。 */
const RAW_STATIC_FALLBACK = {
  opencode: [...OPENCODE_FREE_FALLBACK],
  freeai: [
    'auto', 'auto-coding', 'auto-reasoning', 'auto-fast', 'auto-chat',
    'qwen7b', 'qwen3-8b', 'qwen-coder', 'qwen3-coder', 'mistral',
    'qwen-vl', 'qwen25-vl', 'deepseek-r1', 'deepseek-r1-7b',
  ],
  kilo: [
    'kilo-auto/free', 'upstage/solar-mini-4-5-free', 'prime-intellect/intellect-4:free',
    '~recursive/flint-latest:free', 'recursive/flint-v1.1:free', 'scaledown/toolcall:free',
    'liquid/lfm-3-1.7b:free', 'particle-ai/particle-1:free', 'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3.5-lightning:free', 'nvidia/nemotron-3-ultra-550b-a55b:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'openrouter/free',
    'reflection/beam-contributor', 'stealth/glyph-cluster',
  ],
  pollinations: ['openai-fast', 'openai', 'gpt-oss', 'gpt-oss-20b', 'ovh-reasoning'],
}
const STATIC_FALLBACK = Object.fromEntries(
  Object.entries(RAW_STATIC_FALLBACK).map(([laneId, ids]) => [
    laneId,
    ids.filter(id => isFreeModelIdAllowed(laneId, id)),
  ]),
)

/** Free.ai 列表过滤掉非聊天模型（当前 14 个均为聊天模型，留作防护）。 */
const FREEAI_NON_CHAT = /(embedding|image|audio|tts|whisper|rerank)/i

const KILO_HEADERS = {
  'user-agent': 'free-model-hub',
  'http-referer': 'https://kilo.ai/',
  'x-title': 'FreeModel Hub',
}

/** lane 运行时状态：cooldownUntil / lastError（内存 + 随 catalog 持久化）。 */
export function createLaneStates() {
  const states = {}
  for (const id of LANE_IDS) states[id] = { cooldownUntil: null, lastError: null }
  return states
}

export function laneEnabled(settings, laneId) {
  return settings?.lanes?.[laneId]?.enabled !== false && settings.enabled !== false
}

export function laneBaseUrl(settings, laneId) {
  return settings?.lanes?.[laneId]?.baseUrl || ''
}

/** lane 状态视图（status API）。 */
export function laneStatusView(settings, catalog, states, laneId) {
  const enabled = laneEnabled(settings, laneId)
  const state = states[laneId] ?? {}
  const models = catalog?.lanes?.[laneId]?.models ?? []
  let status = 'disabled'
  if (enabled) {
    if (state.cooldownUntil && state.cooldownUntil > Date.now()) status = 'cooldown'
    else if (state.lastError) status = 'error'
    else status = models.length > 0 ? 'ready' : 'unknown'
  }
  return {
    id: laneId,
    name: LANE_META[laneId].name,
    enabled,
    baseUrl: settings?.lanes?.[laneId]?.baseUrl ?? '',
    status,
    lastError: state.lastError ?? null,
    cooldownUntil: state.cooldownUntil ?? null,
    modelCount: models.length,
    note: LANE_META[laneId].note,
  }
}

/** 429/失败时记录冷却（Retry-After 秒数，最长半小时；失败兜底 30s）。 */
export function markLaneFailure(states, laneId, error, retryAfterMs) {
  const state = states[laneId]
  if (!state) return
  const delay = Math.min(Math.max(1000, Math.trunc(retryAfterMs ?? 30000)), 30 * 60 * 1000)
  state.cooldownUntil = Date.now() + delay
  state.lastError = String(error?.message ?? error).slice(0, 300)
}

export function clearLaneError(states, laneId) {
  const state = states[laneId]
  if (!state) return
  state.lastError = null
  state.cooldownUntil = null
}

/** 抓取 lane 模型列表（8–10s 超时），返回模型 id 数组；失败回退静态兜底。 */
export async function fetchLaneModels(laneId, baseUrl, settings, signal) {
  const meta = LANE_META[laneId]
  if (!meta) return { models: [], error: `未知线路 ${laneId}` }
  if (!laneEnabled(settings, laneId)) return { models: [], error: null, disabled: true }
  const url = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!url) return { models: [], error: `线路 ${laneId} 未配置 baseUrl` }
  try {
    if (laneId === 'opencode') {
      const ids = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { const e = new Error('线路模型列表超时（15s）'); e.code = 'ETIMEDOUT'; reject(e) }, 15000)
        timer.unref?.()
        fetchOpenCodeModels(url, signal).then(
          (value) => { clearTimeout(timer); resolve(value) },
          (error) => { clearTimeout(timer); reject(error) },
        )
      })
      return { models: sortPreferred('opencode', ids.length ? ids : STATIC_FALLBACK.opencode), error: null }
    }
    const listUrl = `${url}/models`
    const headers = laneId === 'kilo' ? { ...KILO_HEADERS } : {}
    // 竞速超时兜底（Electron fetch 的 AbortSignal 支持不稳定，race 保证不挂死）。
    let response
    try {
      response = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('线路模型列表超时（15s）')), 15000)
        timer.unref?.()
        fetch(listUrl, { headers })
          .then((r) => { clearTimeout(timer); resolve(r) })
          .catch((error) => { clearTimeout(timer); reject(error) })
      })
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error
      throw error
    }
    if (!response.ok) {
      return { models: STATIC_FALLBACK[laneId] ?? [], error: `HTTP ${response.status}` }
    }
    const body = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('线路模型列表响应读取超时（15s）')), 15000)
      timer.unref?.()
      response.json()
        .then((j) => { clearTimeout(timer); resolve(j) })
        .catch((error) => { clearTimeout(timer); reject(error) })
    })
    const candidates = extractModelCandidates(body)
    const filtered = []
    const seen = new Set()
    for (const { id, entry } of candidates) {
      if (seen.has(id)) continue
      if (laneId === 'kilo') {
        // 仅暴露 isFree 模型；listing 无该字段时视为不可用。
        if (entry?.isFree !== true) continue
      }
      if (laneId === 'freeai' && FREEAI_NON_CHAT.test(id)) continue
      const allowed = isFreeModelAllowed({
        lane: laneId,
        id,
        name: entry?.name ?? entry?.id,
        description: entry?.description,
        canonicalId: entry?.canonical_id ?? entry?.canonicalId,
        type: entry?.type,
        outputModalities: entry?.modalities?.output,
        aliases: entry?.aliases,
      })
      if (!allowed) continue
      seen.add(id)
      filtered.push(id)
    }
    const models = sortPreferred(laneId, filtered)
    return { models: models.length ? models : (STATIC_FALLBACK[laneId] ?? []), error: null }
  } catch (error) {
    return { models: STATIC_FALLBACK[laneId] ?? [], error: String(error?.message ?? error).slice(0, 200) }
  }
}

/** 把首选模型排到最前面，方便 UI 展示与 fallback 默认选择。 */
function sortPreferred(laneId, ids) {
  const preferred = PREFERRED_MODELS[laneId]
  const unique = [...new Set(ids)]
  if (!preferred || !unique.includes(preferred)) return unique
  return [preferred, ...unique.filter(id => id !== preferred)]
}

function extractModelCandidates(body) {
  const out = []
  const push = (item) => {
    if (typeof item === 'string' && item) out.push({ id: item, entry: null })
    else if (item && typeof item === 'object') {
      // OpenAI 用 id，Pollinations listing 用 name —— 两者都收。
      const id = typeof item.id === 'string' && item.id
        ? item.id
        : (typeof item.name === 'string' && item.name ? item.name : '')
      if (id) out.push({ id, entry: item })
      // Pollinations listing 附带别名（openai / gpt-oss …）；别名继承同一个 model entry 的元数据，方便统一过滤。
      if (Array.isArray(item.aliases)) {
        for (const alias of item.aliases) {
          if (typeof alias === 'string' && alias) out.push({ id: alias, entry: item })
        }
      }
    }
  }
  if (Array.isArray(body)) body.forEach(push)
  else if (Array.isArray(body?.data)) body.data.forEach(push)
  else if (Array.isArray(body?.models)) body.models.forEach(push)
  return out
}

function findModelEntry(body, id) {
  const lists = [body?.data, body?.models, body]
  for (const list of lists) {
    if (!Array.isArray(list)) continue
    const hit = list.find(m => (typeof m === 'string' ? m === id : m?.id === id))
    if (hit && typeof hit !== 'string') return hit
  }
  return undefined
}
void findModelEntry

/** 把 chat body 构造成 lane 的上游请求。 */
export function buildLaneRequest(laneId, settings, body, sessionSeed) {
  if (laneId === 'opencode') {
    const baseUrl = String(settings?.lanes?.opencode?.baseUrl || 'https://opencode.ai').trim()
    return buildOpenCodeLaneRequest(baseUrl, body, sessionSeed)
  }
  const baseUrl = String(settings?.lanes?.[laneId]?.baseUrl || '').trim().replace(/\/+$/, '')
  const payload = { ...body }
  if (laneId === 'pollinations') {
    // Pollinations 匿名流式请求会挂起（30s+ 无首字节）：上游统一非流式，
    // 下游 streamUpstreamChat 已支持把整段 JSON 转成 SSE（jsonToEvents）。
    payload.stream = false
  }
  const url = laneId === 'pollinations' ? `${baseUrl}/openai/chat/completions` : `${baseUrl}/chat/completions`
  const headers = { 'content-type': 'application/json' }
  if (payload.stream) headers.accept = 'text/event-stream'
  if (laneId === 'kilo') Object.assign(headers, KILO_HEADERS)
  return { url, headers, payload }
}