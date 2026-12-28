/**
 * DSH LlmAdapter：把 GenerateOptions 转成上游 OpenAI 请求，再把上游事件流转成
 * DSH StreamChunk（block-start / text-delta / reasoning-delta / tool-call-delta /
 * block-end / usage / finish）。auto 路由的降级在 chat 运行时内完成。
 * @module src/adapter.js
 */

import { resolveAccountModelInfo, resolveModelInfo, visibleModelRows } from './catalog.js'
import { parseAccountModelId } from './account-providers.js'
import { mapUsage } from './forward.js'

export const PROVIDER = 'free-model-hub'

/** 轻量调用计数（仅用于 /v1/diagnostics/catalog 排查宿主目录刷新链路，不含任何敏感信息）。 */
export const adapterStats = { listModelsCalls: 0, resolveCalls: 0, lastListModelsAt: 0 }

/** 把 chat 运行时事件流转成 DSH StreamChunk 的收集器。 */
export function createChunkSink() {
  let nextIndex = 0
  const open = new Map()
  const out = []
  const emit = chunk => out.push(chunk)

  function slot(key, kind) {
    const existing = open.get(key)
    if (existing !== undefined) return existing
    const block = { index: nextIndex++, kind, text: '', args: '', id: '', name: '' }
    open.set(key, block)
    emit({ type: 'block-start', index: block.index, blockType: kind })
    return block
  }

  return {
    emit,
    chunks: out,
    text(key, delta) {
      if (!delta) return
      const block = slot(key ?? 'text', 'text')
      block.text += delta
      emit({ type: 'text-delta', index: block.index, text: delta })
    },
    reasoning(key, delta) {
      if (!delta) return
      const block = slot(key ?? 'reasoning', 'reasoning')
      block.text += delta
      emit({ type: 'reasoning-delta', index: block.index, text: delta })
    },
    toolStart(key, id, name) {
      const block = slot(key ?? 'tool', 'tool-call')
      if (id) block.id = id
      if (name) block.name = name
    },
    toolArgs(key, delta, id, name) {
      if (!delta && !id && !name) return
      const block = slot(key ?? 'tool', 'tool-call')
      if (id) block.id = id
      if (name) block.name = name
      if (delta) {
        block.args += delta
        emit({
          type: 'tool-call-delta',
          index: block.index,
          id: block.id,
          ...(block.name ? { name: block.name } : {}),
          argumentsDelta: delta,
        })
      }
    },
    usage(usage) { if (usage) emit({ type: 'usage', usage }) },
    closeAll() {
      for (const block of open.values()) {
        if (block.kind === 'text' && block.text !== '') {
          emit({ type: 'block-end', index: block.index, block: { type: 'text', text: block.text } })
        } else if (block.kind === 'reasoning' && block.text !== '') {
          emit({ type: 'block-end', index: block.index, block: { type: 'reasoning', text: block.text } })
        } else if (block.kind === 'tool-call') {
          emit({
            type: 'block-end', index: block.index,
            block: {
              type: 'tool-call',
              id: block.id,
              name: block.name,
              arguments: block.args === '' ? '{}' : block.args,
            },
          })
        }
      }
      open.clear()
    },
  }
}

/** FreeModel Hub adapter（单一路由 free-model-hub）。 */
export function createAdapter(runtime, catalogView, accounts) {
  async function visibleRows() {
    const settings = runtime.currentSettings()
    if (settings.enabled === false) return []
    const catalog = catalogView()
    // 账号渠道模型由各自独立的 DSH provider 适配器提供（channel-pack 注册的 10 个渠道
    // 与 FreeModel Hub 自有的 7 个扩展渠道），不再塞进 FreeModel Hub 的模型列表里，
    // 否则 DSH 模型选择器会把它们平铺在 FreeModel Hub 下、并出现重复的带前缀模型名。
    // 本地网关 /v1/models 与状态接口仍保留 account/<provider>/<model> 别名。
    const accountRows = accounts ? await accounts.ensureFresh() : []
    const rows = []
    for (const row of visibleModelRows(settings, catalog, accountRows)) {
      if (row.lane === 'account') continue
      rows.push({
        provider: PROVIDER,
        id: row.id,
        name: row.name,
        description: row.lane === 'auto'
          ? '免费模型自动降级：按顺序尝试已启用的免费线路，某条失败自动切换'
          : row.lane === 'account'
            ? `账号渠道 · ${row.accountProviderName || row.accountProvider}（需在 FreeModel Hub 的「账号渠道」页登录）`
            : row.free ? '免密免费线路' : '自带 Key 的 OpenAI 兼容线路',
        inputModalities: ['text'],
      })
    }
    return rows
  }

  return {
    providerInfo(provider) {
      return { id: provider, name: 'FreeModel Hub' }
    },

    /** 宿主 LlmAdapter 契约：返回 undefined 表示沿用宿主默认重试策略。 */
    providerRetryPolicy(_provider) {
      return undefined
    },

    /** 本适配器仅声明文本模型，不额外声明图片计价。 */
    imageRequestPricing(_provider, _model) {
      return undefined
    },

    /** 宿主 LlmAdapter 契约：保留归一化图片的尺寸与字节预算（原样透传）。 */
    imageRequestTarget(_provider, _model, image) {
      return {
        width: image.width,
        height: image.height,
        maxImageBytes: image.bytes,
        imageTargetBytes: image.bytes,
      }
    },

    /**
     * 宿主 LlmAdapter 契约：宿主的一次调用准备阶段会直接调用本方法。
     * 绑定当前适配器实例，返回模型元数据与流式入口。
     */
    async prepareCall(provider, model, signal) {
      return {
        model: await this.resolveModel(provider, model, signal),
        stream: options => this.stream(options),
      }
    },

    async listModels(provider) {
      adapterStats.listModelsCalls += 1
      adapterStats.lastListModelsAt = Date.now()
      return visibleRows()
    },

    async resolveModel(provider, model) {
      adapterStats.resolveCalls += 1
      if (parseAccountModelId(model)) {
        const upstream = accounts?.modelInfoForId?.(model)
        return resolveAccountModelInfo(model, upstream)
      }
      return resolveModelInfo({ kind: 'any' }, model)
    },

    /**
     * stream(options)：DSH 消息 → 上游请求 → 事件流 → StreamChunk。
     * 尊重 options.signal；取消时以 aborted finish 收尾。
     */
    async * stream(options) {
      const sink = createChunkSink()
      const messages = runtime.toOpenAiMessages(options.messages ?? [])
      const controller = new AbortController()
      const onAbort = () => controller.abort(options.signal?.reason)
      if (options.signal?.aborted) controller.abort()
      else options.signal?.addEventListener('abort', onAbort, { once: true })
      // 工具块键：优先 index（OpenAI 增量流的稳定累加键），id 兜底并建立映射。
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
        for await (const event of runtime.chatStream({
          model: options.model,
          messages,
          // 账号渠道分支优先用 DSH 原生消息（避免 DSH→OpenAI→DSH 往返丢失 reasoning/tool 细节）。
          nativeMessages: options.messages,
          tools: options.tools,
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          topP: undefined,
          stop: options.stop,
          reasoningEffort: options.reasoningEffort,
          system: options.system,
          sessionId: options.sessionId,
          signal: controller.signal,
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
          // 'done' / 'finish' 事件：上游结束信号，块在 closeAll 里收尾。
          while (sink.chunks.length) yield sink.chunks.shift()
        }
        sink.closeAll()
        const hasToolCall = sink.chunks.some(c => c.type === 'block-end' && c.block?.type === 'tool-call')
        while (sink.chunks.length) yield sink.chunks.shift()
        const aborted = controller.signal.aborted
        yield {
          type: 'finish',
          reason: aborted
            ? { kind: 'aborted', failure: { message: 'request aborted', code: 'aborted' } }
            : { kind: hasToolCall ? 'tool-calls' : 'stop' },
        }
      } finally {
        controller.abort()
        options.signal?.removeEventListener('abort', onAbort)
      }
    },
  }
}
