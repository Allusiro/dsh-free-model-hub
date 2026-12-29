/**
 * 免费线路模型体积过滤：删除小于 100B 参数的小模型，保留 ≥100B 或上游未标注参数量的模型
 * （以及 auto/router 等不带固定参数量的路由项）。
 *
 * 判定优先级：
 * 1. 模型类型 / 输出模态不是聊天（decision、tool-call-only 等）直接过滤；
 * 2. 从 id / name / canonical_id / description 解析显式参数规模（如 35B、39.8B、120B-a12b）；
 *    同一文本里出现多个数字（例如「12B active out of 120B total」）取最大值作为总参数量；
 * 3. 上游未写参数量时，用已知模型规模表补齐（如 Nemotron 3.5 Lightning = 30B、Flint 1.1 = 39.8B）；
 * 4. 旧缓存里只有模型 ID、没有元数据时，用各 lane 已知的小模型 ID 集合兜底。
 *
 * 未知规模默认保留，避免误删新的前沿大模型。
 * @module src/free-model-filter.js
 */

export const FREE_MODEL_MIN_PARAMS_B = 100

/** 已知模型总参数量（B）。key 用 normalizeModelSlug 归一化。 */
const KNOWN_MODEL_SIZES_B = new Map([
  ['nemotron-3.5-lightning', 30],
  ['nvidia/nemotron-3.5-lightning', 30],
  ['nvidia/nemotron-3.5-super-vl', 120],
  ['nvidia/nemotron-3.5-super-vl-120b-a12b', 120],
  ['nemotron-3.5-super-vl', 120],
  ['recursive/flint-v1.1', 39.8],
  ['recursive/flint-latest', 39.8],
  ['flint-v1.1', 39.8],
  ['flint-latest', 39.8],
  ['upstage/solar-mini-4-5', 34],
  ['solar-mini-4-5', 34],
  ['liquid/lfm-3-1.7b', 1.7],
  ['lfm-3-1.7b', 1.7],
  ['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', 30],
  ['qwen4-35b', 35],
])

/** 旧缓存（仅有模型 ID）与静态兜底里已知 <100B / 非聊天模型的集合。 */
const KNOWN_SMALL_LANE_IDS = {
  freeai: new Set([
    'auto', 'auto-coding', 'auto-reasoning', 'auto-fast', 'auto-chat',
    'qwen7b', 'qwen3-8b', 'qwen-coder', 'qwen3-coder', 'mistral',
    'qwen-vl', 'qwen25-vl', 'deepseek-r1', 'deepseek-r1-7b',
  ]),
  pollinations: new Set(['openai-fast', 'openai', 'gpt-oss', 'gpt-oss-20b', 'ovh-reasoning']),
  opencode: new Set(['nemotron-3.5-lightning-free', 'flint-v1.1-free', 'jev-1.13-free']),
  kilo: new Set([
    'upstage/solar-mini-4-5-free',
    '~recursive/flint-latest:free',
    'recursive/flint-v1.1:free',
    'scaledown/toolcall:free',
    'liquid/lfm-3-1.7b:free',
    'nvidia/nemotron-3.5-lightning:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  ]),
}

const NON_CHAT_TEXT = /never generates text|constrained decoding model|text-embedding|embedding model|text-to-speech|speech-to-text|rerank/i

export function normalizeModelSlug(value) {
  return String(value ?? '').trim().toLowerCase()
    .replace(/\([^()]*\)\s*$/, '')
    .replace(/:(?:free|auto)$/i, '')
    .replace(/[-_]free$/i, '')
    .replace(/^~/, '')
    .replace(/_/g, '-')
    .replace(/\s+/g, '-')
}

/** 从文本中解析显式参数量（B），多个数字时取最大值；找不到返回 0。 */
export function parseModelSizeB(text) {
  if (typeof text !== 'string' || !text) return 0
  const sizes = []
  const rxB = /(\d+(?:\.\d+)?)\s*(?:b|bn)(?![a-z])/gi
  const rxBillion = /(\d+(?:\.\d+)?)\s*billion/gi
  for (const match of text.matchAll(rxB)) {
    const n = Number(match[1])
    if (Number.isFinite(n) && n > 0) sizes.push(n)
  }
  for (const match of text.matchAll(rxBillion)) {
    const n = Number(match[1])
    if (Number.isFinite(n) && n > 0) sizes.push(n)
  }
  return sizes.length ? Math.max(...sizes) : 0
}

/** 查询已知模型规模（B）；未知返回 0。 */
export function knownModelSizeB(info = {}) {
  const candidates = [info.canonicalId, info.canonical_id, info.id, info.slug, ...(Array.isArray(info.aliases) ? info.aliases : [])]
  let max = 0
  for (const candidate of candidates) {
    const slug = normalizeModelSlug(candidate)
    if (!slug) continue
    const known = KNOWN_MODEL_SIZES_B.get(slug)
    if (known > 0) max = Math.max(max, known)
  }
  return max
}

/** 解析模型总参数量（B），优先显式标签，其次已知规模表；未知返回 0。 */
export function freeModelSizeB(info = {}) {
  const explicit = [
    parseModelSizeB(info.id),
    parseModelSizeB(info.name),
    parseModelSizeB(info.canonicalId),
    parseModelSizeB(info.canonical_id),
    parseModelSizeB(info.description),
    parseModelSizeB(Array.isArray(info.aliases) ? info.aliases.join(' ') : ''),
  ]
  const maxExplicit = Math.max(0, ...explicit)
  if (maxExplicit > 0) return maxExplicit
  return knownModelSizeB(info)
}

/** 是否应暴露在免费线路中；false 表示 <100B、非聊天或已知小模型。 */
export function isFreeModelAllowed(info = {}) {
  const id = String(info.id ?? '').trim()
  if (!id) return false
  if (info.lane && KNOWN_SMALL_LANE_IDS[info.lane]?.has(id)) return false
  if (typeof info.type === 'string' && info.type && info.type !== 'chat') return false
  const outputs = info.outputModalities ?? info.modalities?.output
  if (Array.isArray(outputs) && outputs.length > 0 && !outputs.some(m => /^text$/i.test(String(m)))) return false
  const description = String(info.description ?? '')
  if (NON_CHAT_TEXT.test(description)) return false
  const sizeB = freeModelSizeB(info)
  return !(sizeB > 0 && sizeB < FREE_MODEL_MIN_PARAMS_B)
}

/** 判断一个纯模型 ID 是否允许（用于旧 catalog 缓存 / 静态兜底）。 */
export function isFreeModelIdAllowed(lane, id) {
  return isFreeModelAllowed({ lane, id })
}