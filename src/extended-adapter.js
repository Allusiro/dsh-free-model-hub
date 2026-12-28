/**
 * 7 个扩展账号渠道（魔搭 ModelScope / Cloudflare / 秒悟 Meoo / WorkBuddy /
 * WPS 灵犀 / 商汤小浣熊 / 豆包）各自独立的 DSH LlmAdapter。
 *
 * 和 TRAE (字节) 一样，每个渠道单独注册成一个 DSH provider：
 *   - providerInfo(provider) 显示「渠道名 (厂商)」
 *   - listModels(provider) 返回该渠道自己的模型（原始模型 ID，不加平台前缀）
 *   - stream() 直接路由到 extendedAccounts.stream({ provider, model })
 *
 * 不再把这些模型塞进 free-model-hub 的模型列表里。
 * @module src/extended-adapter.js
 */

import { EXTENDED_PROVIDER_BY_ID, EXTENDED_PROVIDER_IDS, extendedProviderDisplayName } from './extended-providers.js'
import { createChunkSink } from './adapter.js'
import { FALLBACK_CONTEXT, FALLBACK_MAX_TOKENS } from './catalog.js'
import { mapUsage } from './forward.js'

export function createExtendedAdapter(extendedAccounts, runtime) {
  function isKnown(provider) {
    return EXTENDED_PROVIDER_IDS.includes(provider)
  }

  async function listProviderModels(provider) {
    if (!isKnown(provider)) return []
    // 有账号时按 TTL 刷新（刚登录/启停后 rows 已重建，这里只补一次目录）；未配置会立刻返回。
    try { await extendedAccounts.refresh(provider, { force: false }) } catch { /* 保留缓存目录 */ }
    return extendedAccounts.providerModels(provider)
  }

  async function resolveProviderModel(provider, model) {
    if (!isKnown(provider)) throw new Error(`未知账号渠道：${provider}`)
    const info = extendedAccounts.providerModelInfo(provider, model)
    const contextWindow = Number.isInteger(info?.contextWindow) && info.contextWindow > 0
      ? info.contextWindow
      : FALLBACK_CONTEXT
    const defaultMaxTokens = Number.isSafeInteger(info?.maxTokens) && info.maxTokens > 0
      ? info.maxTokens
      : FALLBACK_MAX_TOKENS
    return {
      provider,
      id: model,
      name: info?.name || model,
      inputModalities: ['text'],
      context: { contextWindow },
      defaultMaxTokens,
    }
  }

  const adapter = {
    providerInfo(provider) {
      return { id: provider, name: extendedProviderDisplayName(provider) }
    },

    providerRetryPolicy(_provider) {
      return undefined
    },

    imageRequestPricing(_provider, _model) {
      return undefined
    },

    imageRequestTarget(_provider, _model, image) {
      return {
        width: image.width,
        height: image.height,
        maxImageBytes: image.bytes,
        imageTargetBytes: image.bytes,
      }
    },

    async prepareCall(provider, model, signal) {
      return {
        model: await this.resolveModel(provider, model, signal),
        stream: options => this.stream({ ...options, provider: options.provider || provider }),
      }
    },

    async listModels(provider) {
      const models = await listProviderModels(provider)
      return models.map(model => ({
        provider,
        id: model.id,
        name: model.name,
        description: model.note || `${extendedProviderDisplayName(provider)} 账号渠道模型`,
        inputModalities: ['text'],
      }))
    },

    async resolveModel(provider, model) {
      return resolveProviderModel(provider, model)
    },

    async * stream(options) {
      const provider = options.provider
      const model = options.model
      const sink = createChunkSink()
      const controller = new AbortController()
      const onAbort = () => controller.abort(options.signal?.reason)
      if (options.signal?.aborted) controller.abort()
      else options.signal?.addEventListener('abort', onAbort, { once: true })
      const toolKeys = new Map()
      const toolKey = (event) => {
        if (event.index !== undefined) {
          const key = `index:${event.index}`
          if (event.id) toolKeys.set(String(event.id), key)
          return key
        }
        if (event.id && toolKeys.has(String(event.id))) return toolKeys.get(String(event.id))
        return `id:${event.id ?? '0'}`
      }
      try {
        if (!isKnown(provider)) {
          yield {
            type: 'finish',
            reason: {
              kind: 'error',
              failure: { message: `未知账号渠道：${provider}`, code: 'server' },
            },
          }
          return
        }
        const messages = runtime.toOpenAiMessages(options.messages ?? [])
        for await (const event of extendedAccounts.stream({
          provider,
          model,
          request: {
            messages,
            tools: options.tools,
            temperature: options.temperature,
            maxTokens: options.maxTokens,
            stop: options.stop,
            reasoningEffort: options.reasoningEffort,
            system: options.system,
            signal: controller.signal,
          },
        })) {
          if (controller.signal.aborted) break
          if (event.type === 'text') sink.text('text', event.text)
          else if (event.type === 'reasoning') sink.reasoning('reasoning', event.text)
          else if (event.type === 'tool-start') sink.toolStart(`id:${event.toolCall.id}`, event.toolCall.id, event.toolCall.name)
          else if (event.type === 'tool-delta') sink.toolArgs(toolKey(event), event.argumentsDelta, event.id, event.name)
          else if (event.type === 'usage') sink.usage(mapUsage(event.usage) ?? event.usage)
          else if (event.type === 'error') {
            sink.closeAll()
            while (sink.chunks.length) yield sink.chunks.shift()
            yield {
              type: 'finish',
              reason: {
                kind: 'error',
                failure: {
                  message: String(event.error?.message ?? 'upstream error').slice(0, 300),
                  code: 'server',
                  ...(event.error?.status ? { status: event.error.status } : {}),
                },
              },
            }
            return
          }
          while (sink.chunks.length) yield sink.chunks.shift()
        }
        sink.closeAll()
        const hasToolCall = sink.chunks.some(c => c.type === 'block-end' && c.block?.type === 'tool-call')
        while (sink.chunks.length) yield sink.chunks.shift()
        yield {
          type: 'finish',
          reason: controller.signal.aborted
            ? { kind: 'aborted', failure: { message: 'request aborted', code: 'aborted' } }
            : { kind: hasToolCall ? 'tool-calls' : 'stop' },
        }
      } finally {
        controller.abort()
        options.signal?.removeEventListener('abort', onAbort)
      }
    },
  }

  return adapter
}

export { EXTENDED_PROVIDER_BY_ID }