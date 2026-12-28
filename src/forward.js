/**
 * 上游聊天实现（lane 与 BYOK 共用）：
 * - DSH 消息 → OpenAI chat body（工具映射、reasoning/tool 调用）
 * - fetch 上游 chat/completions，解析 SSE（兼容 data: 行、注释行、[DONE]，
 *   也兼容上游忽略 stream 直接返回 JSON 的情况）
 * - 非流式 collect / 流式事件流
 * - 超时与取消（AbortSignal）；错误不泄漏 BYOK key（只带状态码与截断消息）
 * @module src/forward.js
 */

import { parseSseLines } from './util.js'

const HEADER_TIMEOUT_MS = 20000
const IDLE_TIMEOUT_MS = 25000

/**
 * 竞速超时：Electron 的 fetch 对 AbortSignal 的支持不稳定（实测慢端点会挂死），
 * 所以用 Promise.race 兜底 —— 超时先抛错，输掉的后台 fetch 结果直接丢弃。
 */
function raceTimeout(promise, ms, message) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
    timer.unref?.()
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/** DSH ToolSchema / OpenAI function tool → OpenAI function tool。 */
export function toOpenAiTools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined
  const out = []
  for (const tool of tools) {
    if (!tool || typeof tool !== 'object') continue
    // 本地网关接收的是 OpenAI 客户端格式 { type:'function', function:{ name, description, parameters } }；
    // DSH adapter 传来的是 ToolSchema 扁平格式 { name, description, parameters }。两种都保留，
    // 否则 OpenAI 兼容客户端经网关调用时 tools 会被静默丢弃。
    const fn = tool.type === 'function' && tool.function && typeof tool.function === 'object' ? tool.function : tool
    if (typeof fn.name !== 'string' || !fn.name) continue
    out.push({
      type: 'function',
      function: {
        name: fn.name,
        description: typeof fn.description === 'string' ? fn.description : '',
        parameters: fn.parameters && typeof fn.parameters === 'object' ? fn.parameters : { type: 'object', properties: {} },
      },
    })
  }
  return out.length ? out : undefined
}

/** DSH 消息块 → 文本。 */
function blocksToText(blocks) {
  if (typeof blocks === 'string') return blocks
  if (!Array.isArray(blocks)) return ''
  return blocks.map(b => (b && typeof b.text === 'string') ? b.text : '').join('')
}

/** DSH 消息 → OpenAI chat message。 */
export function toOpenAiMessages(messages) {
  const out = []
  if (!Array.isArray(messages)) return out
  for (const message of messages) {
    const role = message?.role
    const content = message?.content
    if (role === 'system' || role === 'developer') {
      const text = blocksToText(content)
      if (text) out.push({ role: 'system', content: text })
      continue
    }
    if (role === 'user') {
      const text = blocksToText(content)
      if (text) out.push({ role: 'user', content: text })
      continue
    }
    if (role === 'assistant') {
      const text = blocksToText(content)
      const toolCalls = []
      for (const block of Array.isArray(content) ? content : []) {
        if (block?.type === 'tool-call') {
          toolCalls.push({
            id: block.id ?? `call_${toolCalls.length}`,
            type: 'function',
            function: {
              name: block.name ?? '',
              arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}),
            },
          })
        }
      }
      out.push({
        role: 'assistant',
        content: text || null,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      })
      continue
    }
    if (role === 'tool') {
      const text = blocksToText(content)
      out.push({ role: 'tool', content: text || '', tool_call_id: message.toolCallId ?? '' })
      continue
    }
    // 未知角色：按文本保留。
    const text = blocksToText(content)
    if (text) out.push({ role: 'user', content: text })
  }
  return out
}

/** 组装上游 chat/completions body（lane/BYOK 共用）。 */
export function buildChatBody({ model, messages, tools, temperature, maxTokens, topP, stop, reasoningEffort, stream, system }) {
  const body = { model, messages, stream: stream === true }
  if (system) body.messages = [{ role: 'system', content: system }, ...body.messages]
  const openAiTools = toOpenAiTools(tools)
  if (openAiTools) body.tools = openAiTools
  if (typeof temperature === 'number' && Number.isFinite(temperature)) body.temperature = temperature
  if (typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0) {
    body.max_tokens = Math.trunc(maxTokens)
  }
  if (typeof topP === 'number' && Number.isFinite(topP)) body.top_p = topP
  if (Array.isArray(stop) && stop.length > 0) body.stop = stop
  if (typeof reasoningEffort === 'string' && reasoningEffort) body.reasoning_effort = reasoningEffort
  return body
}

/** OpenAI usage → TokenUsage（disjoint 计数）。 */
export function mapUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined
  const prompt = num(usage.prompt_tokens ?? usage.input_tokens)
  const completion = num(usage.completion_tokens ?? usage.output_tokens)
  if (prompt === undefined && completion === undefined) return undefined
  const cached = num(usage.prompt_tokens_details?.cached_tokens) ?? 0
  const reasoning = num(usage.completion_tokens_details?.reasoning_tokens)
  const out = {
    inputTokens: Math.max(0, (prompt ?? 0) - cached),
    outputTokens: completion ?? 0,
  }
  const total = num(usage.total_tokens)
  if (total !== undefined) out.totalTokens = total
  else out.totalTokens = (prompt ?? 0) + (completion ?? 0)
  if (cached > 0) out.cacheReadTokens = cached
  if (reasoning) out.reasoningTokens = reasoning
  return out
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : undefined
}

/** 上游错误对象（不带 key 的安全消息）。 */
export function upstreamError(error, status) {
  const message = String(error?.message ?? error).replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]').slice(0, 300)
  return { message, status: status ?? (error?.status ?? 502) }
}

/** fetch 上游 chat/completions（非流式 collect）。 */
export async function collectUpstreamChat({ url, headers, payload, signal }) {
  const controller = new AbortController()
  const onAbort = () => controller.abort(signal?.reason)
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  let response
  try {
    try {
      response = await raceTimeout(fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      }), HEADER_TIMEOUT_MS, `上游响应超时（首字节超过 ${HEADER_TIMEOUT_MS / 1000}s）`)
    } catch (error) {
      if (controller.signal.aborted && signal?.aborted) throw signal.reason ?? error
      throw new Error(`上游连接失败：${String(error?.message ?? error).slice(0, 200)}`)
    }
    if (!response.ok) {
      const retryAfter = parseRetryAfter(response)
      const detail = await raceTimeout(safeText(response), 5000, '上游错误响应读取超时')
      throw Object.assign(new Error(`上游 HTTP ${response.status}${detail ? `：${detail.slice(0, 200)}` : ''}`), { status: response.status, retryAfterMs: retryAfter })
    }
    const text = await raceTimeout(response.text(), HEADER_TIMEOUT_MS, '上游响应体读取超时')
    let json
    try { json = JSON.parse(text) } catch { throw new Error('上游返回了非 JSON 响应') }
    return { json, raw: text }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

function parseRetryAfter(response) {
  const raw = response.headers.get('retry-after')
  if (!raw) return undefined
  const seconds = Number(raw)
  if (Number.isFinite(seconds)) return Math.max(1000, seconds * 1000)
  const at = Date.parse(raw)
  if (Number.isFinite(at)) return Math.max(1000, at - Date.now())
  return undefined
}

function cleanDetail(text) {
  return String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
}

async function safeText(response) {
  try { return cleanDetail(await response.text()) } catch { return '' }
}

/**
 * 流式上游：逐事件产出 {type:'text'|'reasoning'|'tool-start'|'tool-delta'|'usage'|'done'|'error'}。
 * 兼容上游忽略 stream 直接返回 JSON 的情况（一次性产出全部事件后 done）。
 */
export async function* streamUpstreamChat({ url, headers, payload, signal, renameToolName }) {
  const restore = typeof renameToolName === 'function' ? renameToolName : undefined
  const controller = new AbortController()
  const onAbort = () => controller.abort(signal?.reason)
  if (signal?.aborted) controller.abort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  try {
    let response
    try {
      response = await raceTimeout(fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      }), HEADER_TIMEOUT_MS, `上游响应超时（首字节超过 ${HEADER_TIMEOUT_MS / 1000}s）`)
    } catch (error) {
      if (controller.signal.aborted && signal?.aborted) throw signal.reason ?? error
      throw new Error(`上游连接失败：${String(error?.message ?? error).slice(0, 200)}`)
    }
    if (!response.ok) {
      const retryAfter = parseRetryAfter(response)
      const detail = await raceTimeout(safeText(response), 5000, '上游错误响应读取超时')
      throw Object.assign(new Error(`上游 HTTP ${response.status}${detail ? `：${detail.slice(0, 200)}` : ''}`), { status: response.status, retryAfterMs: retryAfter })
    }
    const contentType = String(response.headers.get('content-type') ?? '')
    const stream = contentType.includes('text/event-stream') || contentType.includes('application/octet-stream')
    if (!stream) {
      // 上游忽略 stream：整体 JSON。
      const text = await raceTimeout(response.text(), HEADER_TIMEOUT_MS, '上游响应体读取超时')
      let json
      try { json = JSON.parse(text) } catch { throw new Error('上游返回了非 JSON 响应') }
      yield* jsonToEvents(json, restore)
      yield { type: 'done' }
      return
    }
    if (!response.body) throw new Error('上游返回空流')
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      while (true) {
        // 每次 read 竞速静默超时：Electron 的 fetch 对 AbortSignal 支持不稳定，
        // race 保证再慢的上游也不会挂死插件。
        const { done, value } = await raceTimeout(reader.read(), IDLE_TIMEOUT_MS, '上游流静默超时（25s 无数据）')
        if (done) { buffer += decoder.decode(); break }
        buffer += decoder.decode(value, { stream: true })
        let index
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index)
          buffer = buffer.slice(index + 1)
          // parseSseLines 给的是 {data} 原始块；这里统一转成类型化事件，
          // 与非 SSE 分支（jsonToEvents）同一词汇，消费者按 event.type 分发。
          for (const event of parseSseLines([line])) {
            if (event.done) { yield { type: 'done' }; continue }
            if (event.data === undefined) continue
            yield* jsonToEvents(event.data, restore)
          }
        }
      }
      if (buffer.trim()) {
        for (const event of parseSseLines([buffer])) {
          if (event.done) { yield { type: 'done' }; continue }
          if (event.data === undefined) continue
          yield* jsonToEvents(event.data, restore)
        }
      }
    } finally {
      try { reader.releaseLock() } catch { /* ignore */ }
    }
    yield { type: 'done' }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

/** OpenAI chat.completion / chunk JSON → 事件流。工具名可经 renameToolName 还原。 */
export function* jsonToEvents(json, renameToolName) {
  const restore = typeof renameToolName === 'function' ? renameToolName : (name) => name
  const choice = (json?.choices ?? [])[0]
  if (json?.error) {
    yield { type: 'error', error: { message: String(json.error.message ?? 'upstream error').slice(0, 300), status: json.error.code ? 502 : undefined } }
    return
  }
  if (choice) {
    // 有些上游（如魔搭 ModelScope）的流式 chunk 同时带 delta 和占位的 message 字段
    // （message.content / reasoning_content 都是空字符串）。此前优先读 message，导致
    // 整段推理与回答都被丢掉、只看到 finish，DSH 里表现为「已完成但没有任何输出」。
    // 只要存在 delta 就优先按增量解析，非流式完整 message 才走 message 分支。
    const delta = choice.delta && typeof choice.delta === 'object' ? choice.delta : undefined
    if (delta) {
      if (typeof delta.content === 'string' && delta.content) yield { type: 'text', text: delta.content }
      if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) yield { type: 'reasoning', text: delta.reasoning_content }
      else if (typeof delta.reasoning === 'string' && delta.reasoning) yield { type: 'reasoning', text: delta.reasoning }
      for (const call of delta.tool_calls ?? []) {
        yield {
          type: 'tool-delta',
          index: call.index ?? 0,
          id: call.id,
          name: call.function?.name ? restore(call.function.name) : call.function?.name,
          argumentsDelta: typeof call.function?.arguments === 'string' ? call.function.arguments : '',
        }
      }
    } else if (choice.message) {
      const message = choice.message
      const text = typeof message.content === 'string' ? message.content : Array.isArray(message.content)
        ? message.content.map(p => (p && typeof p.text === 'string') ? p.text : '').join('') : ''
      if (text) yield { type: 'text', text }
      const reasoning = typeof message.reasoning_content === 'string'
        ? message.reasoning_content
        : typeof message.reasoning === 'string'
          ? message.reasoning
          : Array.isArray(message.reasoning) ? message.reasoning.join('') : ''
      if (reasoning) yield { type: 'reasoning', text: reasoning }
      for (const call of message.tool_calls ?? []) {
        yield {
          type: 'tool-start',
          toolCall: {
            id: call.id ?? `call_${Math.random().toString(36).slice(2)}`,
            name: restore(call.function?.name ?? ''),
            arguments: typeof call.function?.arguments === 'string' ? call.function.arguments : JSON.stringify(call.function?.arguments ?? {}),
          },
        }
      }
    }
    if (choice.finish_reason) yield { type: 'finish', reason: choice.finish_reason }
  }
  const usage = mapUsage(json?.usage)
  if (usage) yield { type: 'usage', usage }
}
