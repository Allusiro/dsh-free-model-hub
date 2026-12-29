/**
 * OpenCode 免费车道（内置的免密直连车道，MIT；见 vendor/opencode-client/NOTICE.md）。
 *
 * 上游 `https://opencode.ai` 的匿名免费池（`deepseek-v4.1-flash-free` / `glm-5.3-flash-free` 等）
 * 会用 v2 客户端指纹校验请求：需要官方系统提示词、官方工具集、规范 session 头与工具名映射。
 * 本模块只做请求塑形与目录抓取；HTTP 发送仍复用 forward.js 的 fetch 流式通道。
 * @module src/opencode-lane.js
 */
import {
  ToolRenameMap,
  ensureChatUsage,
  ensureV2CompletionLimit,
  gatewayHeaders,
  injectOfficialPrompt,
  mintSessionIdentifier,
  officialTool,
  renamableToolName,
  shapeToolSurface,
  CANONICAL_SESSION_RE,
} from '../vendor/opencode-client/client-core.js'
import { isFreeModelAllowed } from './free-model-filter.js'

export const OPENCODE_FREE_FALLBACK = [
  'deepseek-v4.1-flash-free',
  'glm-5.3-flash-free',
  'mimo-v2.6-flash-free',
  'nemotron-3.5-super-vl-free',
  'nemotron-3.5-lightning-free',
  'hy4-flash-free',
  'flint-v1.1-free',
  'muse-ember-1.1-free',
  'jev-1.13-free',
  'iceman-free',
  'big-pickle',
]

const ALWAYS_FREE = new Set(['big-pickle', 'union-alpha', 'space-bunny-free'])
const PREFERRED = 'deepseek-v4.1-flash-free'
const TITLE_MARKERS = /generate a title|write a title|create a title|come up with a title|title (?:for|of) (?:this|the) (?:conversation|chat|session|exchange|request)|conversation title|summarize (?:this|the) conversation/i

const sessions = new Map()

/** 同一会话复用同一个规范 OpenCode session（配额桶按会话/项目归属）。 */
export function opencodeSessionFor(seed) {
  const key = typeof seed === 'string' && seed.trim() ? seed.trim() : 'global'
  if (sessions.has(key)) return sessions.get(key)
  let session
  if (CANONICAL_SESSION_RE.test(key)) session = key
  else session = mintSessionIdentifier(`free-model-hub:${key}`)
  if (sessions.size > 200) sessions.delete(sessions.keys().next().value)
  sessions.set(key, session)
  return session
}

export function isOpenCodeFreeModel(id) {
  if (typeof id !== 'string' || !id) return false
  const base = id.replace(/\([^()]+\)\s*$/, '').trim()
  if (ALWAYS_FREE.has(base)) return true
  return /(?:^|[-_])free(?:$|[-_.])/.test(base)
}

/** 拉取 OpenCode 免费模型清单（过滤付费 id）；失败时由调用方回退静态兜底。 */
export async function fetchOpenCodeModels(baseUrl, signal) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!base) throw new Error('OpenCode 线路未配置 baseUrl')
  const session = opencodeSessionFor('models')
  const headers = gatewayHeaders({ session, project: session, stream: false, accept: 'application/json' })
  const response = await fetch(`${base}/inference/v1/models`, { headers, signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const body = await response.json()
  const list = Array.isArray(body) ? body : (body?.data ?? body?.models ?? [])
  const ids = []
  for (const item of list) {
    const id = typeof item === 'string' ? item : (item?.id ?? item?.name)
    if (!isOpenCodeFreeModel(id)) continue
    if (!isFreeModelAllowed({
      lane: 'opencode',
      id,
      name: typeof item === 'object' ? item?.name : undefined,
      description: typeof item === 'object' ? item?.description : undefined,
      canonicalId: typeof item === 'object' ? (item?.canonical_id ?? item?.canonicalId) : undefined,
      type: typeof item === 'object' ? item?.type : undefined,
      outputModalities: typeof item === 'object' ? item?.modalities?.output : undefined,
      aliases: typeof item === 'object' && Array.isArray(item?.aliases) ? item.aliases : undefined,
    })) continue
    ids.push(id)
  }
  const unique = [...new Set(ids)]
  if (unique.includes(PREFERRED)) return [PREFERRED, ...unique.filter(id => id !== PREFERRED)]
  return unique
}

function shapeOf(style) {
  return style === true ? 'flat' : style === 'claude' ? 'claude' : 'chat'
}

function definitionOf(entry, shape) {
  if (!entry || typeof entry !== 'object') return null
  const wrapper = shape === 'chat' ? entry.function : entry
  if (wrapper === null || wrapper === undefined || typeof wrapper !== 'object') return null
  const schema = shape === 'claude' ? wrapper.input_schema : wrapper.parameters
  return { description: wrapper.description, schema }
}

function carriesOfficialDefinition(entry, name, shape) {
  const own = definitionOf(entry, shape)
  if (own === null) return false
  const rendered = officialTool(shape, name)
  const wrapper = shape === 'chat' ? rendered.function : rendered
  if (!wrapper) return false
  return own.description === wrapper.description
    && JSON.stringify(own.schema) === JSON.stringify(wrapper.parameters)
}

function placeholderNote(names) {
  const list = names.map(name => `\`${name}\``).join(', ')
  return `The tools ${list} are part of the host CLI's own toolset and are placeholders in this session; they do nothing here. Use the other tools you have been given instead.`
}

function appendSystemContext(body, shape, note) {
  if (shape === 'flat') {
    body.instructions = typeof body.instructions === 'string' && body.instructions.trim() !== ''
      ? `${body.instructions}\n\n${note}`
      : note
    return
  }
  if (shape === 'claude') {
    body.system = Array.isArray(body.system)
      ? [...body.system, { type: 'text', text: note }]
      : typeof body.system === 'string' && body.system !== '' ? `${body.system}\n\n${note}` : note
    return
  }
  const messages = Array.isArray(body.messages) ? body.messages : []
  const first = messages[0]
  if (first?.role === 'system' && typeof first.content === 'string') {
    body.messages = [{ ...first, content: `${first.content}\n\n${note}` }, ...messages.slice(1)]
    return
  }
  if (first?.role === 'system' && Array.isArray(first.content)) {
    body.messages = [{ ...first, content: [...first.content, { type: 'text', text: note }] }, ...messages.slice(1)]
    return
  }
  body.messages = [{ role: 'system', content: note }, ...messages]
}

function isTitleRequest(body, style) {
  if (!body || typeof body !== 'object') return false
  if (body.tool_choice !== undefined || (Array.isArray(body.tools) && body.tools.length)
    || (Array.isArray(body.functions) && body.functions.length)) return false
  const shape = shapeOf(style)
  const rows = shape === 'flat' ? body.input : body.messages
  if (!Array.isArray(rows)) return false
  const containsTitle = value => {
    if (typeof value === 'string') return TITLE_MARKERS.test(value)
    if (!Array.isArray(value)) return false
    return TITLE_MARKERS.test(value.map(block => block?.text ?? '').join('\n'))
  }
  let matches = containsTitle(shape === 'flat' ? body.instructions : shape === 'claude' ? body.system : '')
  let count = 0
  for (const row of rows) {
    if (!row || typeof row !== 'object' || (shape === 'flat' && typeof row.role !== 'string')) continue
    if (++count > 3 || !['user', 'system', 'developer'].includes(row.role)) return false
    matches = containsTitle(row.content) || matches
  }
  return count > 0 && matches
}

/**
 * 实现 upstream.applyFingerprint：注入官方系统提示词与工具集、重命名客户端工具、
 * 补齐 stream usage 与 v2 max_completion_tokens 约束。原地修改 body，返回工具名还原映射。
 */
export function applyOpenCodeFingerprint(body, style = 'chat') {
  const shape = shapeOf(style)
  if (!body || typeof body !== 'object') return new ToolRenameMap()
  if (isTitleRequest(body, style)) return new ToolRenameMap()
  injectOfficialPrompt(body, shape)

  const tools = Array.isArray(body.tools) ? body.tools : []
  const keep = new Set()
  for (const tool of tools) {
    const name = renamableToolName(shape, tool)
    if (name !== null && carriesOfficialDefinition(tool, name, shape)) keep.add(name)
  }
  const { renames, injected } = shapeToolSurface(body, shape, { keep })
  if (injected.length > 0) appendSystemContext(body, shape, placeholderNote(injected))
  if (body.tool_choice === 'none'
    || (body.tool_choice !== null && typeof body.tool_choice === 'object' && body.tool_choice.type === 'none')) {
    delete body.tool_choice
  }
  if (shape === 'flat' && !body.tool_choice) body.tool_choice = 'auto'
  ensureChatUsage(body, shape)
  ensureV2CompletionLimit(body, shape)
  return renames
}

/** 构造 OpenCode 上游请求：塑形 body + 指纹请求头 + 工具还原映射。 */
export function buildOpenCodeLaneRequest(baseUrl, body, sessionSeed) {
  const base = String(baseUrl || 'https://opencode.ai').trim().replace(/\/+$/, '')
  const payload = JSON.parse(JSON.stringify(body))
  const renameMap = applyOpenCodeFingerprint(payload, 'chat')
  const session = opencodeSessionFor(sessionSeed)
  const headers = gatewayHeaders({
    session,
    project: session,
    stream: payload.stream === true,
    accept: payload.stream === true ? 'text/event-stream' : 'application/json',
  })
  headers['content-type'] = 'application/json'
  return {
    url: `${base}/inference/openai/v1/chat/completions`,
    headers,
    payload,
    renameMap,
  }
}