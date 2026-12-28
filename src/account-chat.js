/**
 * 账号渠道聊天桥：把 FreeModel Hub 的请求（OpenAI 形态消息或 DSH 原生消息）转成
 * DSH GenerateOptions，调用宿主 `llm.stream`（channel-pack 注册的账号渠道 provider），
 * 再把 DSH StreamChunk 转成 FreeModel Hub 事件流：
 *   text / reasoning / tool-delta（自带连续的工具序号 index）/ usage / done / error
 *
 * 账 model ID 形如 `account/<provider>/<model>`，由 `src/catalog.js` 的 resolveRoute 解析。
 * @module src/account-chat.js
 */

import { randomUUID } from 'node:crypto'
import { applyDshAccountTokenSavers } from './token-saver-runtime.js'

/** DSH ToolSchema（{name,description,parameters}）与 OpenAI function tool 两种输入都接受。 */
export function toDshTools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined
  const out = []
  for (const tool of tools) {
    if (!tool || typeof tool !== 'object') continue
    if (typeof tool.name === 'string' && tool.name) {
      out.push({
        name: tool.name,
        description: typeof tool.description === 'string' ? tool.description : '',
        parameters: tool.parameters && typeof tool.parameters === 'object' && !Array.isArray(tool.parameters)
          ? tool.parameters : { type: 'object', properties: {} },
      })
      continue
    }
    const fn = tool.type === 'function' ? tool.function : undefined
    if (fn && typeof fn === 'object' && typeof fn.name === 'string' && fn.name) {
      const parameters = fn.parameters
      out.push({
        name: fn.name,
        description: typeof fn.description === 'string' ? fn.description : '',
        parameters: parameters && typeof parameters === 'object' && !Array.isArray(parameters)
          ? parameters : { type: 'object', properties: {} },
      })
    }
  }
  return out.length ? out : undefined
}

function contentText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map(part => {
    if (typeof part === 'string') return part
    if (part && typeof part.text === 'string') return part.text
    return ''
  }).join('')
}

/**
 * OpenAI chat 消息 → DSH 消息（仅网关路径需要；adapter 路径直接透传 DSH 原生消息）。
 * 形状对齐 channel-pack 网关的 convertMessage：system / user / assistant(+tool-call) / tool。
 */
export function openAiMessagesToDsh(messages, { provider = 'account', model = 'account' } = {}) {
  const out = []
  if (!Array.isArray(messages)) return out
  for (const raw of messages) {
    if (!raw || typeof raw !== 'object') continue
    const role = raw.role
    if (role === 'system' || role === 'developer') {
      out.push({
        id: randomUUID(), role: 'system',
        content: [{ type: 'text', text: contentText(raw.content) }],
        source: { kind: 'system-prompt' },
      })
    } else if (role === 'user') {
      out.push({
        id: randomUUID(), role: 'user',
        content: [{ type: 'text', text: contentText(raw.content) }],
        source: { kind: 'user' },
      })
    } else if (role === 'assistant') {
      const blocks = []
      if (typeof raw.reasoning_content === 'string' && raw.reasoning_content) {
        blocks.push({ type: 'reasoning', text: raw.reasoning_content })
      }
      const text = contentText(raw.content)
      if (text) blocks.push({ type: 'text', text })
      for (const call of Array.isArray(raw.tool_calls) ? raw.tool_calls : []) {
        const fn = call?.function ?? {}
        if (typeof fn.name !== 'string' || !fn.name) continue
        blocks.push({
          type: 'tool-call',
          id: typeof call.id === 'string' && call.id ? call.id : `call_${randomUUID().slice(0, 8)}`,
          name: fn.name,
          arguments: typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments ?? {}),
        })
      }
      if (blocks.length === 0) continue
      out.push({
        id: randomUUID(), role: 'assistant', content: blocks,
        source: { kind: 'model', provider, model },
      })
    } else if (role === 'tool') {
      const callId = raw.tool_call_id
      if (typeof callId !== 'string' || !callId) continue
      out.push({
        id: randomUUID(), role: 'tool', toolCallId: callId, isError: false,
        content: [{ type: 'text', text: contentText(raw.content) }],
        source: { kind: 'tool', callId },
      })
    }
  }
  return out
}

/**
 * 账号渠道调用桥。
 * @param {{ llm: any, accounts?: any, logger?: any }} deps
 */
export function createAccountBridge({ llm, accounts, extended, logger, getSettings, recordSavings: recordSaver } = {}) {
  async function resolveInfo(provider, model) {
    const cached = accounts?.modelInfoForId?.(`account/${provider}/${model}`)
    if (cached) return cached
    try { return await llm.resolveModelInfo(provider, model) } catch { return undefined }
  }

  function buildOptions({ provider, model, request, info }) {
    const dshMessages = Array.isArray(request.nativeMessages) && request.nativeMessages.length > 0
      ? request.nativeMessages
      : openAiMessagesToDsh(request.messages, { provider, model })
    if (!Array.isArray(dshMessages) || dshMessages.length === 0) {
      throw Object.assign(new Error('消息为空，无法调用账号渠道'), { status: 400 })
    }
    const options = { provider, model, messages: dshMessages }

    const tools = toDshTools(request.tools)
    if (tools) options.tools = tools
    if (typeof request.system === 'string' && request.system) options.system = request.system
    if (typeof request.temperature === 'number' && Number.isFinite(request.temperature)) options.temperature = request.temperature
    if (Number.isFinite(request.maxTokens) && request.maxTokens > 0) options.maxTokens = Math.trunc(request.maxTokens)
    if (request.stop !== undefined && request.stop !== null) {
      const stop = typeof request.stop === 'string' ? [request.stop]
        : Array.isArray(request.stop) ? request.stop.filter(item => typeof item === 'string') : undefined
      if (stop && stop.length) options.stop = stop
    }
    // reasoningEffort 只在模型确实声明了该档位时才透传，否则交给宿主用默认档。
    const effort = request.reasoningEffort
    if (typeof effort === 'string' && effort) {
      const efforts = info?.reasoning?.efforts
      if (Array.isArray(efforts) && efforts.some(item => item && item.id === effort)) options.reasoningEffort = effort
    }
    // 与 channel-pack 网关一致：只有 trae 需要 sessionId。
    if (typeof request.sessionId === 'string' && request.sessionId && provider === 'trae') options.sessionId = request.sessionId
    if (request.signal) options.signal = request.signal
    // Token Saver（实现）：对账号渠道的 DSH 原生消息做工具输出压缩 / 提示词塑形。
    try {
      const settings = typeof getSettings === 'function' ? getSettings() : null
      if (settings) {
        // 克隆消息，避免原地修改调用方的 options.messages / request.nativeMessages。
        options.messages = Array.isArray(options.messages)
          ? options.messages.map(message => message && typeof message === 'object'
            ? { ...message, content: Array.isArray(message.content) ? message.content.map(part => part && typeof part === 'object' ? { ...part } : part) : message.content }
            : message)
          : options.messages
        const report = applyDshAccountTokenSavers(options, settings)
        if (typeof recordSaver === 'function') recordSaver(report)
      }
    } catch (error) {
      logger?.warn?.(`free-model-hub: account token saver failed: ${String(error?.message ?? error).slice(0, 200)}`)
    }
    return options
  }

  /** 流式：产出 FreeModel Hub 事件（text / reasoning / tool-delta / usage / done / error）。 */
  async function* stream({ provider, model, request }) {
    // 扩展渠道（每日签到/免费 API）由 FreeModel Hub 自有运行时直接转发，不经过宿主 channel-pack。
    if (extended?.hasProvider?.(provider)) {
      for await (const event of extended.stream({ provider, model, request })) {
        if (event && event.type === 'error') {
          const failure = event.error ?? {}
          const message = String(failure.message ?? '扩展渠道上游返回错误')
          yield {
            type: 'error',
            error: {
              message: message.slice(0, 300),
              ...(typeof failure.status === 'number' ? { status: failure.status } : {}),
            },
          }
          return
        }
        yield event
      }
      return
    }
    const info = await resolveInfo(provider, model)
    let options
    try { options = buildOptions({ provider, model, request, info }) } catch (err) {
      yield { type: 'error', error: { message: String(err?.message ?? err).slice(0, 300), status: err?.status ?? 400 } }
      return
    }

    const toolIndexByBlock = new Map() // DSH block index → FMH 工具序号（0 起）
    const toolNameByIndex = new Map()
    let nextTool = 0
    let sawFinish = false
    let errored = false

    try {
      for await (const chunk of llm.stream(options)) {
        if (!chunk || typeof chunk !== 'object') continue
        if (chunk.type === 'text-delta') {
          if (chunk.text) yield { type: 'text', text: chunk.text }
        } else if (chunk.type === 'reasoning-delta') {
          if (chunk.text) yield { type: 'reasoning', text: chunk.text }
        } else if (chunk.type === 'tool-call-delta') {
          const blockIndex = typeof chunk.index === 'number' ? chunk.index : 0
          let toolIndex = toolIndexByBlock.get(blockIndex)
          if (toolIndex === undefined) { toolIndex = nextTool++; toolIndexByBlock.set(blockIndex, toolIndex) }
          if (typeof chunk.name === 'string' && chunk.name) toolNameByIndex.set(toolIndex, chunk.name)
          const name = toolNameByIndex.get(toolIndex)
          yield {
            type: 'tool-delta',
            index: toolIndex,
            id: typeof chunk.id === 'string' && chunk.id ? chunk.id : `call_${toolIndex}`,
            ...(name ? { name } : {}),
            argumentsDelta: typeof chunk.argumentsDelta === 'string' ? chunk.argumentsDelta : '',
          }
        } else if (chunk.type === 'usage') {
          if (chunk.usage) yield { type: 'usage', usage: chunk.usage }
        } else if (chunk.type === 'finish') {
          sawFinish = true
          if (chunk.reason && chunk.reason.kind === 'error') {
            errored = true
            const failure = chunk.reason.failure ?? {}
            yield {
              type: 'error',
              error: {
                message: String(failure.message ?? '账号渠道上游返回错误').slice(0, 300),
                ...(typeof failure.status === 'number' ? { status: failure.status } : {}),
              },
            }
          }
        }
      }
    } catch (err) {
      errored = true
      const message = String(err?.message ?? err).slice(0, 300)
      yield {
        type: 'error',
        error: {
          message: `账号渠道 ${provider}/${model} 调用失败：${message}`,
          ...(typeof err?.status === 'number' ? { status: err.status } : {}),
        },
      }
    }
    if (!errored) {
      void sawFinish
      yield { type: 'done' }
    }
  }

  /** 非流式：把事件流收集成 {text, reasoning, toolCalls, usage, finishReason, model}。 */
  async function collect({ provider, model, request }) {
    if (extended?.hasProvider?.(provider)) {
      return extended.collect({ provider, model, request })
    }
    let text = ''
    let reasoning = ''
    let usage = null
    const toolCalls = new Map()
    let failure = null
    for await (const event of stream({ provider, model, request })) {
      if (event.type === 'error') { failure = event.error; break }
      if (event.type === 'text') text += event.text
      else if (event.type === 'reasoning') reasoning += event.text
      else if (event.type === 'tool-delta') {
        const current = toolCalls.get(event.index) ?? { id: event.id || `call_${event.index}`, name: '', arguments: '' }
        if (event.id) current.id = event.id
        if (event.name) current.name = event.name
        current.arguments += event.argumentsDelta ?? ''
        toolCalls.set(event.index, current)
      } else if (event.type === 'usage') usage = event.usage
    }
    if (failure) {
      const err = new Error(String(failure.message ?? '账号渠道调用失败'))
      if (typeof failure.status === 'number') err.status = failure.status
      throw err
    }
    const calls = [...toolCalls.values()].filter(call => call.name).map(call => ({
      id: call.id,
      name: call.name,
      arguments: call.arguments === '' ? '{}' : call.arguments,
    }))
    return { text, reasoning, toolCalls: calls, usage, finishReason: calls.length ? 'tool_calls' : 'stop', model }
  }

  return { stream, collect }
}