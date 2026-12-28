/**
 * 聊天运行时：路由解析 → 上游请求（lane / BYOK）→ 事件流 / 非流式 collect → 统计。
 * adapter 与网关共用；auto 降级在此完成（首字节前失败切换下一候选）。
 * @module src/chat.js
 */

import { buildChatBody, collectUpstreamChat, mapUsage, streamUpstreamChat, toOpenAiMessages } from './forward.js'
import { buildLaneRequest, clearLaneError, laneEnabled, markLaneFailure } from './lanes.js'
import { autoChain, resolveRoute } from './catalog.js'
import { recordSavings } from './stats.js'
import { applyChatTokenSavers, tryLocalAnswer } from './token-saver-runtime.js'

const AUTO_FIRST_DELTA_WAIT_MS = 15000

/** 轻量 token 估算（上游不给 usage 时用）：约 4 字符 1 token。 */
function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text ?? '').length / 4))
}

/** 上游无 usage 时合成一份（输入按请求文本、输出按已产出文本）。 */
function estimateUsage(messages, text) {
  const inputText = Array.isArray(messages) ? messages.map(m => typeof m?.content === 'string' ? m.content : '').join('') : ''
  const inputTokens = estimateTokens(inputText)
  const outputTokens = estimateTokens(text)
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens }
}

export function createChatRuntime(deps) {
  const { stores, laneStates, logger } = deps
  const statsRecorder = deps.stats ?? deps.statsRecorder

  function currentSettings() { return stores.settings.get() }
  function currentCatalog() { return deps.catalogView() }

  function byokHeaders(provider) {
    const headers = { 'content-type': 'application/json' }
    if (provider?.apiKey) headers.authorization = `Bearer ${provider.apiKey}`
    return headers
  }

  function byokUrl(provider) {
    return `${String(provider.baseUrl || '').replace(/\/+$/, '')}/chat/completions`
  }

  /** 一次上游调用（已解析到具体 lane/byok）。 */
  function dispatchOnce(route, body, signal, statsMeta) {
    const settings = currentSettings()
    // 关键：发给上游的 model 必须是「上游真实模型名」（route.upstreamModel），
    // 不能是对外暴露的 ID（auto、pollinations/openai-fast、byok/<id>/<model>）。
    // 同时复制消息结构：Token Saver 会原地压缩/注入 messages；auto 降级每次重试都要从
    // 未压缩的原始消息出发，不能复用上一次尝试已经被改写过的 body。
    const routedBody = { ...body, model: route.upstreamModel ?? body.model }
    if (Array.isArray(body.messages)) {
      routedBody.messages = body.messages.map(message => {
        if (!message || typeof message !== 'object') return message
        const copy = { ...message }
        if (Array.isArray(message.content)) {
          copy.content = message.content.map(part => (part && typeof part === 'object' ? { ...part } : part))
        }
        return copy
      })
    }
    // Token Saver（省 Token）：在请求真正离开本机前压缩工具输出 / 追加提示词，并累计节省统计。
    try {
      const saverReport = applyChatTokenSavers(routedBody, settings)
      recordSavings(stores.stats, saverReport)
    } catch (error) {
      logger?.warn?.(`free-model-hub: token saver failed: ${String(error?.message ?? error).slice(0, 200)}`)
    }
    if (route.kind === 'lane') {
      const req = buildLaneRequest(route.lane, settings, routedBody, statsMeta?.sessionId)
      const renameMap = req.renameMap
      const resolveToolName = renameMap && typeof renameMap.resolve === 'function'
        ? (name) => renameMap.resolve(name)
        : renameMap && typeof renameMap.get === 'function'
          ? (name) => renameMap.get(name) ?? name
          : undefined
      return {
        url: req.url,
        headers: req.headers,
        payload: req.payload,
        lane: route.lane,
        renameToolName: resolveToolName,
      }
    }
    const provider = (settings.providers ?? []).find(p => p.id === route.providerId)
    return {
      url: byokUrl(provider),
      headers: byokHeaders(provider),
      payload: routedBody,
      lane: `byok:${route.providerId}`,
    }
  }

  /** 执行一次上游调用并处理结果（非流式）。抛出时由调用方决定降级/报错。 */
  async function runOnce(route, body, signal, statsMeta) {
    const started = Date.now()
    const target = dispatchOnce(route, body, signal, statsMeta)
    try {
      const { json } = await collectUpstreamChat({ url: target.url, headers: target.headers, payload: target.payload, signal })
      const choice = (json?.choices ?? [])[0]
      if (json?.error) throw new Error(String(json.error.message ?? 'upstream error').slice(0, 300))
      let text = '', reasoning = ''
      let finishReason = choice?.finish_reason ?? 'stop'
      const toolCalls = []
      if (choice?.message) {
        const message = choice.message
        text = typeof message.content === 'string' ? message.content : Array.isArray(message.content)
          ? message.content.map(p => (p && typeof p.text === 'string') ? p.text : '').join('') : ''
        reasoning = typeof message.reasoning_content === 'string'
          ? message.reasoning_content
          : typeof message.reasoning === 'string'
            ? message.reasoning
            : Array.isArray(message.reasoning) ? message.reasoning.join('') : ''
        for (const call of message.tool_calls ?? []) {
          const rawName = call.function?.name ?? ''
          toolCalls.push({
            id: call.id ?? `call_${toolCalls.length}`,
            name: target.renameToolName ? target.renameToolName(rawName) : rawName,
            arguments: typeof call.function?.arguments === 'string' ? call.function.arguments : JSON.stringify(call.function?.arguments ?? {}),
          })
        }
      }
      if (!text && !reasoning && toolCalls.length === 0) {
        throw new Error(`上游返回空响应（${route.kind === 'lane' ? route.lane : `byok/${route.providerId}`} 没有返回文本、思考或工具调用）`)
      }
      // 上游不给 usage 时轻量估算（输入按请求文本、输出按已产出文本）。
      const usage = mapUsage(json?.usage) ?? estimateUsage(body.messages, text || reasoning || (toolCalls.length ? JSON.stringify(toolCalls) : ''))
      recordStats(statsMeta, target.lane, true, usage, started, null)
      return { text, reasoning, toolCalls, usage, finishReason, model: json?.model ?? body.model }
    } catch (error) {
      recordStats(statsMeta, target.lane, false, undefined, started, error)
      // 429/402（免费额度限流，Pollinations 用 402 表达）都冷却该 lane。
      // Free.ai 的 Daily limit reached 是日额度用尽，冷却 30 分钟避免 auto 每次都白打一次。
      if (route.kind === 'lane' && (error?.status === 429 || error?.status === 402 || error?.status === 403 || error?.status === 401)) {
        const retryAfterMs = /daily limit reached/i.test(String(error?.message ?? '')) ? 30 * 60 * 1000 : error.retryAfterMs
        markLaneFailure(laneStates, route.lane, error, retryAfterMs)
      }
      throw error
    }
  }

  function recordStats(statsMeta, lane, ok, usage, started, error) {
    if (!statsRecorder) return
    statsRecorder.record({
      ts: started,
      lane,
      model: statsMeta?.upstreamModel ?? statsMeta?.model ?? 'unknown',
      ok,
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
      totalTokens: usage?.totalTokens,
      reasoningTokens: usage?.reasoningTokens,
      latencyMs: Date.now() - started,
      ttftMs: 0,
      error: error ? String(error?.message ?? error).slice(0, 300) : null,
    })
  }

  /**
   * 非流式聊天。auto 路由在首字节前失败自动降级。
   * 返回 {text, reasoning, toolCalls, usage, finishReason, model}。
   */
  async function chat(request) {
    const settings = currentSettings()
    if (settings.enabled === false) throw new Error('FreeModel Hub 未启用（enabled:false）')
    const body = buildChatBody({
      model: request.model,
      messages: request.messages,
      tools: request.tools,
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      topP: request.topP,
      stop: request.stop,
      reasoningEffort: request.reasoningEffort,
      stream: false,
      system: request.system,
    })
    const routes = resolveRoutes(request.model, settings)
    if (routes.length === 0) {
      const error = new Error(`模型 "${request.model}" 不可用：未启用或不存在（可选：auto、opencode/<model>、kilo/<model>、freeai/<model>、pollinations/<model>、byok/<providerId>/<model>、account/<渠道>/<model>）`)
      error.status = 404
      throw error
    }
    const errors = []
    // 本地应答（内置）：五类请求的答案已在请求体里，命中则直接本机返回，不消耗上游额度。
    const localAnswer = tryLocalAnswer(body, settings, request.model)
    if (localAnswer !== null) {
      const inputTokens = Number(localAnswer.usage?.input) || 0
      const outputTokens = Number(localAnswer.usage?.output) || 0
      return {
        text: String(localAnswer.text ?? ''),
        reasoning: '',
        toolCalls: [],
        usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
        finishReason: 'stop',
        model: request.model,
      }
    }
    for (const route of routes) {
      try {
        if (route.kind === 'account') {
          // 账号渠道：走宿主 llm.stream（channel-pack 注册的 provider），单路由不降级。
          const started = Date.now()
          const lane = `account:${route.accountProvider}`
          try {
            const result = await deps.accountBridge.collect({ provider: route.accountProvider, model: route.upstreamModel, request })
            if (!result || (!result.text && !result.reasoning && !(Array.isArray(result.toolCalls) && result.toolCalls.length))) {
              throw new Error(`账号渠道 ${routeLabel(route)} 返回空响应（没有文本、思考或工具调用）`)
            }
            recordStats({ model: request.model, upstreamModel: route.upstreamModel, lane }, lane, true, result.usage, started, null)
            return result
          } catch (error) {
            recordStats({ model: request.model, upstreamModel: route.upstreamModel, lane }, lane, false, undefined, started, error)
            throw error
          }
        }
        if (route.kind === 'lane' && laneStates[route.lane]?.cooldownUntil > Date.now()) {
          errors.push(`${route.lane} 冷却中`)
          continue
        }
        const result = await runOnce(route, body, request.signal, {
          model: request.model,
          upstreamModel: route.upstreamModel,
          lane: route.kind === 'lane' ? route.lane : `byok:${route.providerId}`,
        })
        clearLaneError(laneStates, route.lane)
        return result
      } catch (error) {
        errors.push(`${routeLabel(route)}: ${String(error?.message ?? error).slice(0, 120)}`)
        if (routes.length === 1) throw error
      }
    }
    throw new Error(`所有候选线路均失败：${errors.join('；')}`)
  }

  /**
   * 流式聊天：async generator 产出 forward 事件；auto 首字节前失败切换候选。
   */
  async function* chatStream(request) {
    const settings = currentSettings()
    if (settings.enabled === false) {
      yield { type: 'error', error: { message: 'FreeModel Hub 未启用（enabled:false）', status: 503 } }
      return
    }
    const body = buildChatBody({
      model: request.model,
      messages: request.messages,
      tools: request.tools,
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      topP: request.topP,
      stop: request.stop,
      reasoningEffort: request.reasoningEffort,
      stream: true,
      system: request.system,
    })
    const routes = resolveRoutes(request.model, settings)
    if (routes.length === 0) {
      yield {
        type: 'error',
        error: {
          message: `模型 "${request.model}" 不可用：未启用或不存在（可选：auto、opencode/<model>、kilo/<model>、freeai/<model>、pollinations/<model>、byok/<providerId>/<model>、account/<渠道>/<model>）`,
          status: 404,
        },
      }
      return
    }
    const errors = []
    let committed = false
    // 本地应答：命中五类无需上游的请求时，直接在本机产出文本 / usage / done。
    const localAnswer = tryLocalAnswer(body, settings, request.model)
    if (localAnswer !== null) {
      const inputTokens = Number(localAnswer.usage?.input) || 0
      const outputTokens = Number(localAnswer.usage?.output) || 0
      yield { type: 'text', text: String(localAnswer.text ?? '') }
      yield { type: 'usage', usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens } }
      yield { type: 'done' }
      return
    }
    for (const route of routes) {
      if (route.kind === 'account') {
        // 账号渠道：走宿主 llm.stream（channel-pack 注册的 provider），单路由。
        const started = Date.now()
        const lane = `account:${route.accountProvider}`
        let ttftMs = null
        let sawOutput = false
        let usage = null
        let failed = false
        let failure = null
        let outputText = ''
        try {
          for await (const event of deps.accountBridge.stream({ provider: route.accountProvider, model: route.upstreamModel, request })) {
            if (event.type === 'error') {
              failed = true
              failure = event.error
              break
            }
            if ((event.type === 'text' || event.type === 'reasoning' || event.type === 'tool-start' || event.type === 'tool-delta') && !sawOutput) {
              sawOutput = true
              ttftMs = Date.now() - started
            }
            if (event.type === 'text') outputText += event.text
            if (event.type === 'usage') usage = event.usage
            yield event
          }
          if (!failed && !sawOutput) {
            failed = true
            failure = { message: `账号渠道 ${routeLabel(route)} 上游静默结束（没有返回文本、思考或工具调用）`, status: 502 }
          }
          if (!failed && !usage) usage = estimateUsage(body.messages, outputText)
        } catch (error) {
          failed = true
          failure = { message: String(error?.message ?? error).slice(0, 300), status: error?.status }
        } finally {
          statsRecorder?.record({
            ts: started,
            lane,
            model: route.upstreamModel,
            ok: !failed,
            inputTokens: usage?.inputTokens ?? 0,
            outputTokens: usage?.outputTokens ?? 0,
            totalTokens: usage?.totalTokens,
            reasoningTokens: usage?.reasoningTokens,
            latencyMs: Date.now() - started,
            ttftMs: ttftMs ?? 0,
            error: failed ? String(failure?.message ?? 'error').slice(0, 300) : null,
          })
        }
        if (failed) {
          yield {
            type: 'error',
            error: {
              message: `账号渠道 ${routeLabel(route)} 失败：${String(failure?.message ?? failure).slice(0, 240)}`,
              ...(typeof failure?.status === 'number' ? { status: failure.status } : { status: 502 }),
            },
          }
        }
        return
      }
      if (route.kind === 'lane' && laneStates[route.lane]?.cooldownUntil > Date.now()) {
        errors.push(`${route.lane} 冷却中`)
        continue
      }
      const started = Date.now()
      let ttftMs = null
      let sawOutput = false
      let usage = null
      let failed = false
      let failure = null
      let outputText = ''
      try {
        const target = dispatchOnce(route, body, request.signal, { model: request.model, sessionId: request.sessionId })
        for await (const event of streamUpstreamChat({ url: target.url, headers: target.headers, payload: target.payload, signal: request.signal, renameToolName: target.renameToolName })) {
          if (event.type === 'error') {
            failed = true
            failure = event.error
            break
          }
          if ((event.type === 'text' || event.type === 'reasoning' || event.type === 'tool-start' || event.type === 'tool-delta') && !sawOutput) {
            sawOutput = true
            ttftMs = Date.now() - started
          }
          if (event.type === 'text') outputText += event.text
          if (event.type === 'usage') usage = event.usage
          if (!committed && sawOutput) committed = true
          yield event
        }
        if (!failed && !committed) {
          // 上游静默结束（无任何文本/思考/工具调用）：视为候选失败，单路由也明确报错，
          // 不能给用户返回「已完成但什么都没有」的空成功。
          failed = true
          failure = { message: `${routeLabel(route)} 上游静默结束（没有返回文本、思考或工具调用）` }
        }
        if (!failed && !usage) usage = estimateUsage(body.messages, outputText)
      } catch (error) {
        failed = true
        failure = { message: String(error?.message ?? error).slice(0, 300), status: error?.status }
        if (route.kind === 'lane' && (error?.status === 429 || error?.status === 402 || error?.status === 403 || error?.status === 401)) {
          const retryAfterMs = /daily limit reached/i.test(String(error?.message ?? '')) ? 30 * 60 * 1000 : error.retryAfterMs
          markLaneFailure(laneStates, route.lane, error, retryAfterMs)
        }
      } finally {
        statsRecorder?.record({
          ts: started,
          lane: route.lane ?? `byok:${route.providerId}`,
          model: route.upstreamModel ?? request.model,
          ok: !failed,
          inputTokens: usage?.inputTokens ?? 0,
          outputTokens: usage?.outputTokens ?? 0,
          totalTokens: usage?.totalTokens,
          reasoningTokens: usage?.reasoningTokens,
          latencyMs: Date.now() - started,
          ttftMs: ttftMs ?? 0,
          error: failed ? String(failure?.message ?? 'error').slice(0, 300) : null,
        })
        if (!failed) clearLaneError(laneStates, route.lane)
      }
      if (committed) return
      errors.push(`${routeLabel(route)}: ${String(failure?.message ?? failure).slice(0, 120)}`)
    }
    yield { type: 'error', error: { message: `所有候选线路均失败：${errors.join('；')}`, status: 502 } }
  }

  /** 路由列表：auto → 降级链；其余 → 单路由（找不到报清晰错误）。 */
  function resolveRoutes(modelId, settings) {
    const catalog = currentCatalog()
    const route = resolveRoute(modelId, settings, catalog)
    if (!route) return []
    if (route.kind === 'error') return []
    if (route.kind === 'auto') return autoChain(settings, catalog)
    return [route]
  }

  function routeLabel(route) {
    if (route.kind === 'lane') return `${route.lane}/${route.upstreamModel}`
    if (route.kind === 'account') return `account/${route.accountProvider}/${route.upstreamModel}`
    return `byok/${route.providerId}/${route.upstreamModel}`
  }

  /** BYOK / 网关测试用：请求上游 /models。 */
  async function fetchProviderModels(provider, signal) {
    const base = String(provider.baseUrl || '').replace(/\/+$/, '')
    const url = `${base}/models`
    const headers = provider.apiKey ? { authorization: `Bearer ${provider.apiKey}` } : {}
    try {
      const response = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('provider 模型列表超时（8s）')), 8000)
        timer.unref?.()
        fetch(url, { headers })
          .then((r) => { clearTimeout(timer); resolve(r) })
          .catch((error) => { clearTimeout(timer); reject(error) })
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const body = await response.json()
      const ids = []
      const list = Array.isArray(body) ? body : (body?.data ?? body?.models ?? [])
      for (const item of list) {
        if (typeof item === 'string' && item) ids.push(item)
        else if (item?.id) ids.push(String(item.id))
      }
      return ids
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error
      throw error
    }
  }

  return {
    chat,
    chatStream,
    fetchProviderModels,
    currentSettings,
    currentCatalog,
    resolveRoutes,
    mapUsage,
    toOpenAiMessages,
  }
}
