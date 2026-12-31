// FreeModel Hub — native adapters for daily-free OpenAI-compatible providers
// that don't have an account/pack adapter yet: ModelScope (魔搭) and Cloudflare
// Workers AI.  Both are plain API-key providers.

const MODELSCOPE_BASE = 'https://api-inference.modelscope.cn/v1'
const MODELSCOPE_WEB = 'https://www.modelscope.cn'
const MODELSCOPE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const MODELSCOPE_DAILY_RULES = new Set(['daily_active', 'aliyun_bindlogin'])
const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4'

function timeoutSignal(ms = 25000) {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined
}

async function readJson(response) {
  const text = await response.text()
  if (text.trim() === '') return {}
  try { return JSON.parse(text) } catch { return { __raw: text.slice(0, 500) } }
}

function errorText(json, fallback) {
  if (json && Array.isArray(json.errors) && json.errors.length > 0) {
    const s = json.errors.map(e => (e && (e.message || e.code)) || '').filter(Boolean).join('; ')
    if (s) return s
  }
  if (json && typeof json.error === 'string' && json.error) return json.error
  if (json && typeof json.message === 'string' && json.message) return json.message
  if (json && typeof json.detail === 'string' && json.detail) return json.detail
  return fallback
}

function authError(message) {
  const err = new Error(message || '鉴权失败，请检查或更新 API 凭据')
  err.code = 'AUTH'
  return err
}

function prettyFromId(id) {
  return String(id || '').replace(/^@cf\//, '').replace(/\//g, ' · ')
}

const NON_CHAT_RE = /(embed|embedding|rerank|whisper|audio|speech|tts|asr|image|images|video|diffusion|flux|stable-diffusion|caption|ocr)/i

function looksLikeChatModel(id) {
  return typeof id === 'string' && id.trim() !== '' && !NON_CHAT_RE.test(id)
}

function normalizeContext(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 8192 ? Math.floor(n) : 131072
}

// ModelScope 目录同时返回基础模型和冗余的 `:auto` 路由别名（同一模型的重复项）。
// 这里按用户要求只保留正文对话模型：去掉 `:auto` 重复项、mini/lite 小模型，以及名称里
// 显式标注参数规模 ≤ 200B 的模型（例如 27B / 35B-A3B / 122B）。未标注参数量的前沿模型保留，
// 避免误删 DeepSeek-V4 / Kimi-K3 / GLM-5 这类没有显式参数标签的大模型。
const MODELSCOPE_AUTO_RE = /:auto$/i
const MODELSCOPE_SMALL_NAME_RE = /(?:^|[-_\s])(?:mini|lite|tiny|small)(?:$|[-_\s])/i
const MODELSCOPE_PARAM_RE = /(\d+(?:\.\d+)?)\s*([BT])/gi
const MODELSCOPE_MIN_PARAMS_B = 200

function modelScopeParamB(id) {
  const name = String(id || '').split('/').pop() || String(id || '')
  let max = 0
  for (const match of name.matchAll(MODELSCOPE_PARAM_RE)) {
    let n = Number(match[1])
    if (!Number.isFinite(n)) continue
    if (/^t$/i.test(match[2])) n *= 1000
    if (n > max) max = n
  }
  return max
}

export function isVisibleModelScopeModel(id) {
  const value = String(id || '').trim()
  if (!looksLikeChatModel(value)) return false
  if (MODELSCOPE_AUTO_RE.test(value)) return false
  const base = value.split('/').pop() || value
  if (MODELSCOPE_SMALL_NAME_RE.test(base)) return false
  const params = modelScopeParamB(base)
  if (params > 0 && params <= MODELSCOPE_MIN_PARAMS_B) return false
  return true
}

// ModelScope /v1/models 只给模型目录，不等于有推理提供方；实际调用可能 400
// "has no provider supported"。首次见到/超过 TTL 的模型用 max_tokens=1 探活，
// 把确定不可用的模型从列表里过滤掉（成功探活仅消耗约 1 魔粒，并有缓存）。
const MS_PROBE_TTL_OK_MS = 12 * 60 * 60 * 1000
const MS_PROBE_TTL_UNAVAILABLE_MS = 3 * 60 * 60 * 1000
const MS_PROBE_TTL_TRANSIENT_MS = 10 * 60 * 1000
const msAvailabilityCache = new Map()

function msKeyHash(apiKey) {
  let h = 2166136261
  const s = String(apiKey || '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

function msCacheKey(apiKey, id) {
  return `${msKeyHash(apiKey)}|${id}`
}

/** 请求时撞到「无 provider」等确定不可用错误：把该模型标记为不可用，下一次目录刷新即移除。 */
export function markModelScopeModelUnavailable(id) {
  const suffix = `|${String(id || '')}`
  if (!id) return
  const now = Date.now()
  for (const key of msAvailabilityCache.keys()) {
    if (key.endsWith(suffix)) msAvailabilityCache.set(key, { state: 'unavailable', at: now })
  }
}

async function probeModelScopeChat(apiKey, id) {
  try {
    const response = await fetch(`${MODELSCOPE_BASE}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ model: id, messages: [{ role: 'user', content: 'hi' }], max_tokens: 1, stream: false }),
      signal: timeoutSignal(20000),
    })
    const text = await response.text().catch(() => '')
    if (response.ok) return 'ok'
    if (response.status === 400 && /has no provider supported/i.test(text)) return 'unavailable'
    if (response.status === 404 && /model_not_found|not found|does not exist/i.test(text)) return 'unavailable'
    // 目录读取已经验证过 API Key 有效；单个模型返回 401/403（例如上游提供方
    // 报 user token expired / invalid_model）说明该模型当前不可调用，直接过滤。
    if (response.status === 401 || response.status === 403) return 'unavailable'
    return 'transient'
  } catch {
    return 'transient'
  }
}

function msProbeTtl(state) {
  return state === 'ok' ? MS_PROBE_TTL_OK_MS : state === 'unavailable' ? MS_PROBE_TTL_UNAVAILABLE_MS : MS_PROBE_TTL_TRANSIENT_MS
}

async function probeModelScopeModels(apiKey, ids) {
  const states = new Map()
  const now = Date.now()
  const queue = []
  for (const id of ids) {
    const cached = msAvailabilityCache.get(msCacheKey(apiKey, id))
    if (cached && now - cached.at < msProbeTtl(cached.state)) {
      states.set(id, cached.state)
    } else {
      queue.push(id)
    }
  }
  let cursor = 0
  const worker = async () => {
    while (cursor < queue.length) {
      const id = queue[cursor++]
      const state = await probeModelScopeChat(apiKey, id)
      msAvailabilityCache.set(msCacheKey(apiKey, id), { state, at: Date.now() })
      states.set(id, state)
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, () => worker()))
  // 并发探活时个别模型会瞬时 429，复查一次，避免把「无提供方（400）」误当繁忙留下。
  const retry = []
  for (const [id, state] of states) if (state === 'transient') retry.push(id)
  for (const id of retry) {
    await new Promise(resolve => setTimeout(resolve, 350))
    const state = await probeModelScopeChat(apiKey, id)
    msAvailabilityCache.set(msCacheKey(apiKey, id), { state, at: Date.now() })
    states.set(id, state)
  }
  return states
}

function modelScopeWebHeaders(apiKey, extra = {}) {
  return {
    Cookie: `m_session_id=${apiKey}`,
    'User-Agent': MODELSCOPE_UA,
    Referer: `${MODELSCOPE_WEB}/magicube/usage`,
    Accept: 'application/json, text/plain, */*',
    ...extra,
  }
}

function beijingDateString(ms = Date.now()) {
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function magicubeRowDate(row) {
  return String(row && (row.gmt_created || row.created_at) || '').trim().slice(0, 10).replace(/\//g, '-')
}

function isDailyEarnRow(row, today) {
  const type = String(row && (row.type || row.direction) || '').toUpperCase()
  const rule = String(row && row.rule_key || '').toLowerCase()
  return type === 'EARN' && MODELSCOPE_DAILY_RULES.has(rule) && magicubeRowDate(row) === today
}

function magicubeRowKey(row) {
  return [magicubeRowDate(row), row.type || row.direction || '', row.rule_key || '', row.total_amount ?? ''].join('|')
}

function sumMagicubeRows(rows) {
  return (Array.isArray(rows) ? rows : []).reduce((sum, row) => {
    const n = Number(row && row.total_amount)
    return sum + (Number.isFinite(n) ? n : 0)
  }, 0)
}

// ── ModelScope（魔搭）────────────────────────────────────────────────────────

export function createModelScopeAdapter() {
  const key = 'modelscope'
  const meta = { key, displayName: '魔搭 ModelScope' }

  async function requestModels(credential, signal) {
    const apiKey = String(credential && credential.apiKey || '').trim()
    if (!apiKey) throw authError('缺少 ModelScope 访问令牌')
    const response = await fetch(`${MODELSCOPE_BASE}/models`, {
      method: 'GET',
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      signal: signal || timeoutSignal(25000),
    })
    const json = await readJson(response)
    if (response.status === 401 || response.status === 403) {
      throw authError(errorText(json, `ModelScope 拒绝访问（HTTP ${response.status}）`))
    }
    if (!response.ok) throw new Error(errorText(json, `ModelScope 目录读取失败（HTTP ${response.status}）`))
    const data = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : Array.isArray(json) ? json : []
    return data
  }

  async function requestBalance(apiKey) {
    const response = await fetch(`${MODELSCOPE_WEB}/openapi/v1/magicubes/balance`, {
      method: 'GET',
      headers: modelScopeWebHeaders(apiKey),
      signal: timeoutSignal(20000),
    })
    const json = await readJson(response)
    if (response.status === 401 || response.status === 403) {
      throw authError('ModelScope 访问令牌无效或已过期，请重新生成')
    }
    if (!response.ok || (json && json.success === false)) {
      throw new Error(errorText(json, `ModelScope 余额读取失败（HTTP ${response.status}）`))
    }
    const data = (json && json.data) || {}
    const available = Number(data.available_balance)
    const total = Number(data.total_balance)
    const frozen = Number(data.frozen_amount)
    return {
      available: Number.isFinite(available) ? available : null,
      total: Number.isFinite(total) ? total : null,
      frozen: Number.isFinite(frozen) ? frozen : 0,
      disabled: data.is_disabled === true,
    }
  }

  async function requestTransactions(apiKey) {
    const response = await fetch(`${MODELSCOPE_WEB}/openapi/v1/magicubes/transactions?page=1&page_size=50`, {
      method: 'GET',
      headers: modelScopeWebHeaders(apiKey),
      signal: timeoutSignal(20000),
    })
    const json = await readJson(response)
    if (response.status === 401 || response.status === 403) {
      throw authError('ModelScope 访问令牌无效或已过期，请重新生成')
    }
    if (!response.ok || (json && json.success === false)) {
      throw new Error(errorText(json, `ModelScope 魔粒流水读取失败（HTTP ${response.status}）`))
    }
    const data = (json && json.data) || {}
    return Array.isArray(data.records) ? data.records
      : Array.isArray(data.list) ? data.list
        : Array.isArray(data.items) ? data.items : []
  }

  async function triggerLoginGrant(apiKey) {
    const response = await fetch(`${MODELSCOPE_WEB}/api/v1/users/login/info`, {
      method: 'GET',
      headers: modelScopeWebHeaders(apiKey),
      signal: timeoutSignal(20000),
    })
    const json = await readJson(response)
    if (response.status === 401 || response.status === 403) {
      throw authError('ModelScope 访问令牌无效或已过期，请重新生成')
    }
    const code = Number(json && (json.Code ?? json.code))
    if (!response.ok || (Number.isFinite(code) && code !== 0 && code !== 200)) {
      if (Number.isFinite(code) && (code === 401 || code === 403)) {
        throw authError('ModelScope 登录态已失效，请重新生成访问令牌')
      }
      throw new Error(errorText(json, `ModelScope 签到触发失败（HTTP ${response.status}）`))
    }
    return json
  }

  return {
    ...meta,
    baseUrl: MODELSCOPE_BASE,

    async probe(credential) {
      const data = await requestModels(credential)
      const usable = data.filter(item => item && isVisibleModelScopeModel(item.id))
      return {
        state: 'signed-in',
        accountName: 'ModelScope API',
        detail: usable.length > 0 ? `已连接，目录 ${usable.length} 个候选模型` : '已连接（暂未发现超过 200B 的对话模型）',
      }
    },

    async quota(credential) {
      const apiKey = String(credential && credential.apiKey || '').trim()
      if (!apiKey) throw authError('缺少 ModelScope 访问令牌')
      const bal = await requestBalance(apiKey)
      const parts = []
      if (bal.available !== null) parts.push(`可用 ${bal.available} 魔粒`)
      if (bal.frozen > 0) parts.push(`冻结 ${bal.frozen} 魔粒`)
      return {
        remaining: bal.available,
        total: bal.total,
        note: `${parts.join('，') || '余额已读取'}；每日登录自动到账 200 魔粒（绑阿里云再 +50），短效魔粒 24 小时有效。`,
        fetchedAtMs: Date.now(),
      }
    },

    async listModels(credential) {
      const apiKey = String(credential && credential.apiKey || '').trim()
      if (!apiKey) throw authError('缺少 ModelScope 访问令牌')
      const data = await requestModels(credential)
      const seen = new Set()
      const candidates = []
      const items = data
        .filter(item => item && isVisibleModelScopeModel(item.id))
        .sort((a, b) => {
          const rank = id => /^(Qwen|deepseek-ai|ZhipuAI|moonshotai|MiniMaxAI|meta-llama|mistralai|google)\//i.test(String(id)) ? 0 : 1
          const d = rank(a.id) - rank(b.id)
          return d !== 0 ? d : String(a.id).localeCompare(String(b.id))
        })
      for (const item of items) {
        const id = String(item.id || '').trim()
        if (!id || seen.has(id)) continue
        seen.add(id)
        candidates.push(item)
      }
      // 逐个探活：把「目录里有、实际没有推理提供方」的模型过滤掉（结果有缓存）。
      const availability = await probeModelScopeModels(apiKey, candidates.map(item => String(item.id).trim()))
      const models = []
      for (const item of candidates) {
        const id = String(item.id || '').trim()
        const state = availability.get(id) || 'transient'
        if (state === 'unavailable') continue
        models.push({
          id,
          name: id.split('/').pop() || id,
          contextWindow: normalizeContext(item.context_window || item.contextWindow || item.max_context_length),
          maxTokens: 8192,
          note: state === 'transient' ? '魔粒计费（暂时繁忙/限流）' : '魔粒计费',
        })
        if (models.length >= 120) break
      }
      if (models.length === 0) throw new Error('ModelScope 当前没有探测到可用的 ≥200B 对话模型（目录里挂名但无推理提供方的模型已过滤）')
      return { models, credential }
    },

    async checkIn(credential) {
      const apiKey = String(credential && credential.apiKey || '').trim()
      if (!apiKey) throw authError('缺少 ModelScope 访问令牌')
      const today = beijingDateString()
      let before = []
      try {
        before = await requestTransactions(apiKey)
      } catch (err) {
        if (err && err.code === 'AUTH') throw err
      }
      const alreadyRows = before.filter(row => isDailyEarnRow(row, today))
      if (alreadyRows.length > 0) {
        const gainedToday = sumMagicubeRows(alreadyRows)
        return {
          credit: 0,
          alreadyCheckedIn: true,
          detail: `今日已签到，今日已领 ${gainedToday} 魔粒，无需重复签到`,
        }
      }
      await triggerLoginGrant(apiKey)
      let after = []
      try {
        after = await requestTransactions(apiKey)
      } catch (err) {
        if (err && err.code === 'AUTH') throw err
      }
      const beforeKeys = new Set(before.map(magicubeRowKey))
      const newRows = after.filter(row => isDailyEarnRow(row, today) && !beforeKeys.has(magicubeRowKey(row)))
      const gained = sumMagicubeRows(newRows) || sumMagicubeRows(after.filter(row => isDailyEarnRow(row, today)))
      if (gained > 0) {
        return {
          credit: gained,
          alreadyCheckedIn: false,
          detail: `签到成功，到账 ${gained} 魔粒`,
        }
      }
      let bal = null
      try { bal = await requestBalance(apiKey) } catch { /* ignore */ }
      const extra = bal && bal.available !== null ? `，当前可用 ${bal.available} 魔粒` : ''
      return {
        credit: 0,
        alreadyCheckedIn: false,
        detail: `已触发每日登录签到，魔粒流水暂未刷新${extra}；稍后点刷新查看`,
      }
    },

    async inferenceTarget(credential) {
      const apiKey = String(credential && credential.apiKey || '').trim()
      if (!apiKey) throw authError('缺少 ModelScope 访问令牌')
      return { baseUrl: MODELSCOPE_BASE, apiKey }
    },
  }
}

// ── Cloudflare Workers AI ────────────────────────────────────────────────────

// 官方文档列出这些前沿模型需要 Workers Paid / AI Gateway credits，不放进免费列表。
const CF_PAID_ONLY_RE = /(kimi-k2\.6|glm-5\.[23]|deepseek-v4)/i
const CF_FALLBACK_MODELS = [
  '@cf/meta/llama-3.1-8b-instruct',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/qwen/qwen2.5-coder-32b-instruct',
  '@cf/mistral/mistral-7b-instruct-v0.1',
]

export function createCloudflareAdapter() {
  const key = 'cloudflare'
  const meta = { key, displayName: 'Cloudflare Workers AI' }

  function credParts(credential) {
    const accountId = String(credential && credential.accountId || '').trim()
    const apiKey = String(credential && credential.apiKey || '').trim()
    if (!accountId) throw authError('缺少 Cloudflare Account ID')
    if (!apiKey) throw authError('缺少 Cloudflare API Token')
    return { accountId, apiKey }
  }

  async function searchModels(credential, limit = 100) {
    const { accountId, apiKey } = credParts(credential)
    const url = `${CLOUDFLARE_API}/accounts/${encodeURIComponent(accountId)}/ai/models/search?task=${encodeURIComponent('Text Generation')}&per_page=${limit}`
    const response = await fetch(url, {
      method: 'GET',
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      signal: timeoutSignal(25000),
    })
    const json = await readJson(response)
    if (response.status === 401 || response.status === 403) {
      throw authError(errorText(json, `Cloudflare 拒绝访问（HTTP ${response.status}）`))
    }
    if (!response.ok || json.success === false) {
      const err = new Error(errorText(json, `Cloudflare API 失败（HTTP ${response.status}）`))
      err.status = response.status
      throw err
    }
    return Array.isArray(json.result) ? json.result : []
  }

  function toModels(rows) {
    const seen = new Set()
    const models = []
    for (const row of Array.isArray(rows) ? rows : []) {
      const name = String(row && row.name || '').trim()
      if (!name || seen.has(name)) continue
      const taskName = String((row && row.task && row.task.name) || (typeof row.task === 'string' ? row.task : '') || '')
      if (taskName && !/Text Generation/i.test(taskName)) continue
      if (!looksLikeChatModel(name) || CF_PAID_ONLY_RE.test(name)) continue
      seen.add(name)
      models.push({
        id: name,
        name: prettyFromId(name),
        contextWindow: normalizeContext(row.context_window || row.contextWindow || row.properties?.context_window || row.properties?.max_input_tokens),
        maxTokens: 8192,
        note: 'Workers AI 免费额度',
      })
    }
    models.sort((a, b) => a.id.localeCompare(b.id))
    return models
  }

  return {
    ...meta,
    async probe(credential) {
      try {
        const rows = await searchModels(credential, 1)
        return { state: 'signed-in', accountName: 'Cloudflare Workers AI', detail: `已连接，文本模型目录可访问（示例 ${rows.length} 项）` }
      } catch (err) {
        if (err && err.code === 'AUTH') return { state: 'expired', accountName: 'Cloudflare Workers AI', detail: err.message }
        throw err
      }
    },

    async quota() {
      return {
        remaining: null,
        total: 10000,
        note: '每日 10,000 Neurons 免费额度，每天 00:00 UTC（北京时间 08:00）自动重置；无需签到。',
        fetchedAtMs: Date.now(),
      }
    },

    async listModels(credential) {
      let rows = []
      let fallback = false
      try {
        rows = await searchModels(credential, 100)
      } catch (err) {
        if (err && err.code === 'AUTH') throw err
        rows = []
      }
      let models = toModels(rows)
      if (models.length === 0) {
        fallback = true
        models = CF_FALLBACK_MODELS.map(id => ({
          id,
          name: prettyFromId(id),
          contextWindow: 131072,
          maxTokens: 8192,
          note: 'Workers AI 免费额度',
        }))
      }
      return { models, credential, detail: fallback ? '实时目录读取失败，已使用内置免费模型清单' : '' }
    },

    async checkIn() {
      return {
        credit: 0,
        alreadyCheckedIn: true,
        detail: 'Cloudflare Workers AI 每天自动重置 10,000 Neurons，无需签到。',
      }
    },

    async inferenceTarget(credential) {
      const { accountId, apiKey } = credParts(credential)
      return {
        baseUrl: `${CLOUDFLARE_API}/accounts/${encodeURIComponent(accountId)}/ai/v1`,
        apiKey,
      }
    },
  }
}