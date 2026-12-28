/**
 * 本地 OpenAI 兼容网关：独立 node:http.Server，仅绑回环地址（默认 127.0.0.1:18999）。
 * - GET /health（免鉴权，仅公开状态，绝不包含 apiKey / keyPrefix；完整状态经 DSH Cookie 鉴权的管理 API 返回）
 * - GET /v1/models、POST /v1/chat/completions（Bearer / x-api-key，常量时间比较）
 * - 非流式 chat.completion + 流式 chat.completion.chunk SSE
 * - 启动失败不让插件崩溃（status.running:false + error），dispose 关闭端口与连接
 * @module src/gateway.js
 */

import http from 'node:http'
import { timingSafeEqualString, isLoopbackHost } from './util.js'
import { visibleModelRows, normalizeCatalog } from './catalog.js'

const MAX_BODY_BYTES = 1024 * 1024
/** 请求体被拒（已发送 400/413 响应）的哨兵；不能与合法 JSON null 混淆。 */
const BAD_BODY = Symbol('free-model-hub:gateway-bad-body')

export function createGateway(runtime, stores, getLaneStates, logger, accounts) {
  let server = null
  let status = { running: false, error: null, host: '127.0.0.1', port: 18999 }

  function apiKey() {
    const settings = stores.settings.get()
    return settings?.gateway?.apiKey ?? ''
  }

  function gatewayEnabled() {
    const settings = stores.settings.get()
    return settings?.enabled !== false && settings?.gateway?.enabled !== false
  }

  /** 启动网关（幂等：已在跑则先关旧的）。 */
  async function start() {
    const settings = stores.settings.get()
    const host = settings?.gateway?.host || '127.0.0.1'
    const port = Number(settings?.gateway?.port) || 18999
    if (!isLoopbackHost(host)) {
      status = { running: false, error: `拒绝绑定非回环地址 ${host}（仅支持 127.0.0.1 / ::1）`, host, port }
      return status
    }
    if (server) await stop()
    status = { running: false, error: null, host, port }
    server = http.createServer((req, res) => { void handle(req, res) })
    server.on('error', (error) => {
      status = { running: false, error: String(error?.message ?? error).slice(0, 200), host, port }
      logger?.warn?.(`free-model-hub: gateway failed to start: ${status.error}`)
    })
    try {
      await new Promise((resolve, reject) => {
        server.once('listening', resolve)
        server.once('error', reject)
        server.listen(port, host)
      })
      status = { running: true, error: null, host, port }
    } catch (error) {
      status = { running: false, error: String(error?.message ?? error).slice(0, 200), host, port }
    }
    return status
  }

  /** 关闭网关：server.close + closeAllConnections（SSE 连接一并清理）。 */
  function stop() {
    const current = server
    server = null
    status = { ...status, running: false }
    if (!current) return Promise.resolve()
    return new Promise((resolve) => {
      current.closeAllConnections?.()
      current.close(() => resolve())
      setTimeout(resolve, 1500)
    })
  }

  /** 对外健康/状态：不含 apiKey 与任何密钥片段（/health 免鉴权）。 */
  function publicStatus() {
    return {
      enabled: gatewayEnabled(),
      host: status.host,
      port: status.port,
      running: status.running,
      error: status.error,
      url: status.running ? `http://${status.host}:${status.port}/v1` : null,
    }
  }

  /** 管理 API 专用（需 DSH Cookie 鉴权）：面板复制密钥所需的完整状态。 */
  function currentStatus() {
    const key = apiKey()
    return {
      ...publicStatus(),
      apiKey: key,
      keyPreview: key ? `${key.slice(0, 6)}…${key.slice(-4)}` : '',
    }
  }

  function sendJson(res, statusCode, value, headers = {}) {
    const body = JSON.stringify(value)
    res.writeHead(statusCode, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    })
    res.end(body)
  }

  function sendError(res, statusCode, message, type = 'invalid_request_error', code) {
    sendJson(res, statusCode, { error: { message: String(message).slice(0, 300), type, code } })
  }

  function authorized(req) {
    const key = apiKey()
    if (!key) return true // 未配置 key 时本地回环不强制（首次启动已自动生成，正常情况不会走到）。
    const header = req.headers.authorization
    const bearer = typeof header === 'string' ? /^Bearer\s+(.+)$/i.exec(header)?.[1] : undefined
    const xKey = req.headers['x-api-key']
    const candidate = bearer ?? (typeof xKey === 'string' ? xKey : undefined)
    if (!candidate) return false
    return timingSafeEqualString(candidate, key)
  }

  async function readBody(req, res) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        sendError(res, 413, '请求体过大（上限 1MB）', 'invalid_request_error', 'body_too_large')
        return BAD_BODY
      }
      chunks.push(chunk)
    }
    if (!chunks.length) return {}
    let parsed
    try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {
      sendError(res, 400, '请求体不是合法 JSON', 'invalid_request_error', 'invalid_json')
      return BAD_BODY
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      sendError(res, 400, 'the request body must be a JSON object', 'invalid_request_error', 'invalid_body')
      return BAD_BODY
    }
    return parsed
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname
    try {
      if (path === '/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, name: 'FreeModel Hub', gateway: publicStatus() })
        return
      }
      if (!path.startsWith('/v1/')) {
        sendError(res, 404, `未知路径 ${path}`, 'invalid_request_error', 'not_found')
        return
      }
      if (!authorized(req)) {
        sendError(res, 401, '网关鉴权失败：缺少或错误的 API Key', 'authentication_error', 'invalid_api_key')
        return
      }
      if (path === '/v1/models' && req.method === 'GET') {
        const rows = await listModels()
        sendJson(res, 200, {
          object: 'list',
          data: rows.map(row => ({
            id: row.id,
            object: 'model',
            created: Math.floor(Date.now() / 1000),
            owned_by: 'free-model-hub',
            ...(row.name ? { name: row.name } : {}),
            ...(row.free !== undefined ? { free: row.free } : {}),
            ...(row.contextWindow ? { context_window: row.contextWindow } : {}),
          })),
        })
        return
      }
      if (path === '/v1/diagnostics/catalog' && req.method === 'GET') {
        sendJson(res, 200, await accounts.diagnose())
        return
      }
      if (path === '/v1/chat/completions') {
        if (req.method !== 'POST') {
          res.writeHead(405, { allow: 'POST', 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: { message: 'method not allowed', type: 'invalid_request_error' } }))
          return
        }
        const body = await readBody(req, res)
        if (body === BAD_BODY) return
        await chatCompletions(req, res, body)
        return
      }
      sendError(res, 404, `未知路径 ${path}`, 'invalid_request_error', 'not_found')
    } catch (error) {
      if (res.headersSent) { res.destroy(); return }
      sendError(res, 502, String(error?.message ?? error).replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]'), 'api_error')
    }
  }

  async function listModels() {
    const settings = stores.settings.get()
    const catalog = normalizeCatalog(stores.catalog.get())
    const accountRows = accounts ? await accounts.ensureFresh() : []
    return visibleModelRows(settings, catalog, accountRows)
  }

  /** POST /v1/chat/completions：非流式 + 流式（上游非流式时也能合成流）。 */
  async function chatCompletions(req, res, body) {
    const settings = stores.settings.get()
    if (settings.enabled === false) {
      sendError(res, 503, 'FreeModel Hub 未启用（enabled:false）', 'config_error', 'hub_disabled')
      return
    }
    const model = String(body?.model ?? '').trim()
    if (!model) {
      sendError(res, 400, '缺少 model 字段', 'invalid_request_error', 'missing_model')
      return
    }
    const stream = body.stream === true
    const request = {
      model,
      messages: Array.isArray(body?.messages) ? body.messages : [],
      stream,
      temperature: body?.temperature,
      maxTokens: body?.max_tokens ?? body?.max_completion_tokens,
      topP: body?.top_p,
      stop: body?.stop,
      reasoningEffort: body?.reasoning_effort,
      tools: body?.tools,
      system: undefined,
      signal: abortSignal(res),
    }
    if (stream) {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      })
      const id = `chatcmpl-${Math.random().toString(36).slice(2, 10)}`
      const created = Math.floor(Date.now() / 1000)
      const chunkBase = { id, object: 'chat.completion.chunk', created, model }
      let roleSent = false
      let lastUsage = null
      let errored = false
      let hadToolCalls = false
      // 直接交给 Node 的响应缓冲：res.write 在背压时仍会接收并排队，不能自行缓存到 8KB
      // （那会让流式响应看起来卡住），也不能在末尾 res.end() 时丢掉尚未写出的尾包。
      const write = (text) => {
        if (!res.writableEnded) res.write(text)
      }
      try {
        for await (const event of runtime.chatStream(request)) {
          if (event.type === 'error') {
            if (!res.writableEnded) {
              write(sse(JSON.stringify({
                ...chunkBase,
                choices: [{ index: 0, delta: {}, finish_reason: 'error' }],
                error: { message: String(event.error?.message ?? 'upstream error').slice(0, 200) },
              })))
            }
            errored = true
            break
          }
          if (event.type === 'text') {
            if (!roleSent) {
              write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })))
              roleSent = true
            }
            write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: { content: event.text }, finish_reason: null }] })))
          } else if (event.type === 'reasoning') {
            write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: { reasoning_content: event.text }, finish_reason: null }] })))
          } else if (event.type === 'tool-start') {
            hadToolCalls = true
            if (!roleSent) {
              write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })))
              roleSent = true
            }
            write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: { tool_calls: [{ index: event.index ?? 0, id: event.toolCall.id, type: 'function', function: { name: event.toolCall.name, arguments: '' } }] }, finish_reason: null }] })))
          } else if (event.type === 'tool-delta') {
            hadToolCalls = true
            const toolIndex = event.index ?? 0
            const fnPart = { arguments: event.argumentsDelta }
            if (event.name) fnPart.name = event.name
            const callPart = { index: toolIndex, ...(event.id ? { id: event.id } : {}), ...(event.name ? { type: 'function' } : {}), function: fnPart }
            write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: { tool_calls: [callPart] }, finish_reason: null }] })))
          } else if (event.type === 'usage') {
            lastUsage = openAiUsage(event.usage)
            write(sse(JSON.stringify({ ...chunkBase, choices: [], usage: lastUsage })))
          }
          res.flushHeaders?.()
        }
        if (!res.writableEnded && !errored) {
          write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: {}, finish_reason: hadToolCalls ? 'tool_calls' : 'stop' }], ...(lastUsage ? { usage: lastUsage } : {}) })))
          write('data: [DONE]\n\n')
          res.end()
        } else if (!res.writableEnded && errored) {
          write('data: [DONE]\n\n')
          res.end()
        }
      } catch (error) {
        if (!res.writableEnded) {
          try {
            write(sse(JSON.stringify({ ...chunkBase, choices: [{ index: 0, delta: {}, finish_reason: 'error' }] })))
            write('data: [DONE]\n\n')
            res.end()
          } catch { /* 客户端已断开 */ }
        }
      }
      return
    }
    // 非流式
    try {
      const result = await runtime.chat(request)
      const id = `chatcmpl-${Math.random().toString(36).slice(2, 10)}`
      const created = Math.floor(Date.now() / 1000)
      const toolCalls = (result.toolCalls ?? []).map((call, index) => ({
        id: call.id ?? `call_${index}`,
        type: 'function',
        function: { name: call.name, arguments: typeof call.arguments === 'string' ? call.arguments : JSON.stringify(call.arguments ?? {}) },
      }))
      sendJson(res, 200, {
        id,
        object: 'chat.completion',
        created,
        model: result.model ?? model,
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: result.text || null,
            ...(result.reasoning ? { reasoning_content: result.reasoning } : {}),
            ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
          },
          finish_reason: toolCalls.length ? 'tool_calls' : finishReasonOf(result.finishReason),
        }],
        usage: openAiUsage(result.usage),
      })
    } catch (error) {
      const message = String(error?.message ?? error).replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]').slice(0, 300)
      const status = error?.status === 429 ? 429
        : error?.status >= 400 && error?.status < 500 ? error.status
        : /HTTP 4\d\d/.test(message) ? 400 : 502
      sendError(res, status, message, status === 429 ? 'rate_limit_error' : status === 404 ? 'invalid_request_error' : 'api_error',
        status === 429 ? 'rate_limited' : status === 404 ? 'model_not_found' : undefined)
    }
  }

  function abortSignal(res) {
    const controller = new AbortController()
    // 不能用 req 的 'close'：在 Node 18+/24 中请求体读完后它就会触发（会误取消上游）。
    // 客户端中途断开表现为响应流未正常结束就 close。
    res.on('close', () => {
      if (!res.writableEnded) controller.abort()
    })
    return controller.signal
  }

  function sse(payload) { return `data: ${payload}\n\n` }

  function finishReasonOf(reason) {
    if (reason === 'tool_calls' || reason === 'tool-calls') return 'tool_calls'
    if (reason === 'length' || reason === 'max-tokens') return 'length'
    return 'stop'
  }

  function openAiUsage(usage) {
    // chat 运行时返回的是 DSH TokenUsage 形状（inputTokens/outputTokens/totalTokens）。
    if (!usage) return { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
    const input = usage.inputTokens ?? 0
    const output = usage.outputTokens ?? 0
    return {
      prompt_tokens: input,
      completion_tokens: output,
      total_tokens: usage.totalTokens ?? input + output,
      ...(usage.reasoningTokens ? { reasoning_tokens: usage.reasoningTokens } : {}),
      ...(usage.cacheReadTokens ? { prompt_tokens_details: { cached_tokens: usage.cacheReadTokens } } : {}),
    }
  }

  return {
    start,
    stop,
    currentStatus,
    handle,
  }
}
