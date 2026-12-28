// FreeModel Hub — native adapters for daily-free OpenAI-compatible providers
// that don't have an account/pack adapter yet: ModelScope (魔搭) and Cloudflare
// Workers AI.  Both are plain API-key providers.

const MODELSCOPE_BASE = 'https://api-inference.modelscope.cn/v1'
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

  return {
    ...meta,
    baseUrl: MODELSCOPE_BASE,

    async probe(credential) {
      const data = await requestModels(credential)
      const usable = data.filter(item => looksLikeChatModel(item && item.id))
      return {
        state: 'signed-in',
        accountName: 'ModelScope API',
        detail: usable.length > 0 ? `已连接，目录 ${usable.length} 个可用模型` : '已连接（暂未发现对话模型）',
      }
    },

    async quota() {
      return {
        remaining: null,
        total: null,
        note: '每日登录赠送 200 魔粒（绑阿里云 +50），短效魔粒 24 小时有效；官网魔粒页可查看流水。',
        fetchedAtMs: Date.now(),
      }
    },

    async listModels(credential) {
      const data = await requestModels(credential)
      const seen = new Set()
      const models = []
      const items = data
        .filter(item => item && looksLikeChatModel(item.id))
        .sort((a, b) => {
          const rank = id => /^(Qwen|deepseek-ai|ZhipuAI|moonshotai|MiniMaxAI|meta-llama|mistralai|google)\//i.test(String(id)) ? 0 : 1
          const d = rank(a.id) - rank(b.id)
          return d !== 0 ? d : String(a.id).localeCompare(String(b.id))
        })
      for (const item of items) {
        const id = String(item.id || '').trim()
        if (!id || seen.has(id)) continue
        seen.add(id)
        models.push({
          id,
          name: id.split('/').pop() || id,
          contextWindow: normalizeContext(item.context_window || item.contextWindow || item.max_context_length),
          maxTokens: 8192,
          note: '魔粒计费',
        })
        if (models.length >= 120) break
      }
      if (models.length === 0) throw new Error('ModelScope 没有返回可用的对话模型')
      return { models, credential }
    },

    async checkIn() {
      return {
        credit: 0,
        unavailable: true,
        detail: '每日登录魔搭自动到账 200 魔粒（绑阿里云再 +50），无需手动点击签到；请打开魔粒页登录一次。',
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