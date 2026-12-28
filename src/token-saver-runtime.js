/**
 * Token Saver 运行时适配（适配自第三方组件 2.9.0）：
 * - 公开设置视图（与 上游客户端 `/token-saver`、`/local-optimize` 响应结构一致）
 * - 对 OpenAI chat payload / DSH 账号消息应用提示词注入、RTK 工具输出压缩
 * - 从请求体识别并本地应答五类「无需上游」的请求
 * @module src/token-saver-runtime.js
 */

import {
  CAVEMAN_LEVELS,
  PONYTAIL_LEVELS,
  activePrompts,
  applyTokenSavers,
  compressText,
  saverConfig,
} from './token-saver.js'
import { OPTIMIZATIONS, tryOptimizations } from './local-optimize.js'

const INJECT_MARKER = '<!-- fmh-token-saver -->'
const INJECT_MARKER_END = '<!-- /fmh-token-saver -->'

/** `/token-saver` GET/POST 的公开返回结构（与上游一致）。 */
export function publicTokenSaver(section) {
  const config = saverConfig({ tokenSaver: section })
  return {
    enabled: config.enabled,
    rtk: config.rtk,
    prompts: { caveman: config.caveman, ponytail: config.ponytail },
    cavemanLevels: CAVEMAN_LEVELS,
    ponytailLevels: PONYTAIL_LEVELS,
  }
}

/** `/local-optimize` GET/POST 的公开返回结构（与上游一致）。 */
export function publicLocalOptimize(section) {
  const config = section ?? {}
  const out = { enabled: config.enabled !== false }
  for (const kind of OPTIMIZATIONS) out[kind] = config[kind] !== false
  return out
}

/** 传给 tryOptimizations 的开关：总开关关闭时返回 null，表示不启用任何本地应答。 */
export function optimizeConfig(section) {
  const view = publicLocalOptimize(section)
  return view.enabled === true ? view : null
}

/** 对 OpenAI chat wire 的 payload 应用 Token Saver（原地修改）。返回 上游客户端 同结构 report。 */
export function applyChatTokenSavers(payload, settings) {
  return applyTokenSavers(payload, 'chat', saverConfig(settings))
}

/** 尝试本地应答（无上游请求）；没有命中返回 null。 */
export function tryLocalAnswer(payload, settings, model) {
  const config = optimizeConfig(settings?.localOptimize)
  if (config === null) return null
  return tryOptimizations(payload, { enabled: config, model })
}

/**
 * 对账号渠道的 DSH 原生请求（account-chat 的 buildOptions 结果）应用压缩：
 * - 提示词注入：追加到 options.system（没有 system 时追加到首条 system 消息 / 新增 system 消息）
 * - RTK：压缩 role=tool 的消息文本内容块
 * 返回标准结构的 report（原地修改 options，调用方负责先克隆消息）。
 */
export function applyDshAccountTokenSavers(options, settings) {
  const config = saverConfig(settings)
  const report = { prompt: null, rtk: null, saved: 0, bytesBefore: 0, bytesAfter: 0, notes: [] }
  if (config.enabled === false || !options || typeof options !== 'object') return report

  if (config.caveman !== 'off' || config.ponytail !== 'off') {
    try {
      const prompts = activePrompts({ caveman: config.caveman, ponytail: config.ponytail })
      if (prompts.length > 0) {
        const text = prompts.map(entry => entry.text).join('\n\n')
        const segment = `${INJECT_MARKER}\n\n${text}\n\n${INJECT_MARKER_END}`
        let injected = false
        if (typeof options.system === 'string' && options.system) {
          if (!options.system.includes(INJECT_MARKER)) {
            options.system = `${options.system}\n\n${segment}`
            injected = true
          }
        } else if (Array.isArray(options.messages)) {
          const systemMessage = options.messages.find(m => m && m.role === 'system' && Array.isArray(m.content))
          const already = Array.isArray(options.messages) && options.messages.some(m => Array.isArray(m?.content) && m.content.some(p => typeof p?.text === 'string' && p.text.includes(INJECT_MARKER)))
          if (systemMessage) {
            if (!already) { systemMessage.content.push({ type: 'text', text: segment }); injected = true }
          } else if (!already) {
            options.messages.unshift({ id: `fmh-saver-${Date.now()}`, role: 'system', content: [{ type: 'text', text: segment }], source: { kind: 'system-prompt' } })
            injected = true
          }
        }
        report.prompt = { injected, reason: injected ? 'injected' : 'not-applicable', families: prompts.map(entry => `${entry.id}:${entry.level}`) }
      }
    } catch (error) {
      report.notes.push(`prompt-failed:${error?.message ?? error}`)
    }
  }

  if (config.rtk !== false && Array.isArray(options.messages)) {
    try {
      const stats = { enabled: true, bytesBefore: 0, bytesAfter: 0, saved: 0, hits: [] }
      for (const message of options.messages) {
        if (!message || message.role !== 'tool' || !Array.isArray(message.content)) continue
        for (const part of message.content) {
          if (part && part.type === 'text' && typeof part.text === 'string') {
            part.text = compressText(part.text, stats, 'dsh-tool')
          }
        }
      }
      stats.saved = stats.bytesBefore - stats.bytesAfter
      report.rtk = stats
      report.saved = stats.saved
      report.bytesBefore = stats.bytesBefore
      report.bytesAfter = stats.bytesAfter
    } catch (error) {
      report.notes.push(`rtk-failed:${error?.message ?? error}`)
    }
  }
  return report
}