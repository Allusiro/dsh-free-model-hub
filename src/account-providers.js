/**
 * 账号渠道元数据（10 个，顺序固定）：id 即 channel-pack 注册的 DSH provider id。
 * 模型对外暴露为 `account/<provider>/<model>`，网关与 DSH 模型选择器共用这套 ID。
 * 单独成文件是为了让 catalog.js / accounts.js / 自测都能引用而不产生循环依赖。
 * @module src/account-providers.js
 */

export const ACCOUNT_PROVIDERS = [
  { id: 'lobsterai', name: 'LobsterAI', org: '有道', hint: '浏览器登录' },
  { id: 'qoder', name: 'Qoder', org: '阿里', hint: '浏览器登录' },
  { id: 'qodercn', name: 'Qoder 中国版', org: '阿里', hint: '浏览器登录' },
  { id: 'trae', name: 'TRAE', org: '字节', hint: '浏览器登录' },
  { id: 'cline', name: 'Cline', org: 'Cline', hint: '浏览器登录' },
  { id: 'loomy', name: 'Loomy', org: '讯飞', hint: '微信扫码' },
  { id: 'raccoon', name: 'Raccoon', org: '商汤', hint: '浏览器登录' },
  { id: 'minimax', name: 'MiniMax Code', org: 'MiniMax', hint: '浏览器登录' },
  { id: 'zcode', name: 'ZCode', org: '智谱', hint: '浏览器登录' },
  { id: 'gemini', name: 'Gemini', org: 'Google', hint: '浏览器登录（可粘贴回调链接）' },
]

export const ACCOUNT_PROVIDER_IDS = ACCOUNT_PROVIDERS.map(p => p.id)

// 扩展渠道（每日签到/免费 API）：与 channel-pack 的 10 个渠道共用 account/<provider>/<model> 命名空间，
// 但由 FreeModel Hub 自有的 extended-accounts 运行时接管；provider id 不与上面 10 个重复。
import { EXTENDED_PROVIDER_IDS } from './extended-providers.js'
export const ALL_ACCOUNT_PROVIDER_IDS = [...ACCOUNT_PROVIDER_IDS, ...EXTENDED_PROVIDER_IDS]

export const ACCOUNT_MODEL_PREFIX = 'account/'

/** provider + 上游模型 id → FreeModel Hub 对外模型 ID。 */
export function accountModelId(provider, model) {
  return `${ACCOUNT_MODEL_PREFIX}${provider}/${model}`
}

/** 解析 `account/<provider>/<model>`；不是账号渠道模型或 provider 未知时返回 null。 */
export function parseAccountModelId(modelId) {
  const id = String(modelId ?? '').trim()
  if (!id.startsWith(ACCOUNT_MODEL_PREFIX)) return null
  const rest = id.slice(ACCOUNT_MODEL_PREFIX.length)
  const slash = rest.indexOf('/')
  if (slash <= 0 || slash === rest.length - 1) return null
  const provider = rest.slice(0, slash)
  const model = rest.slice(slash + 1)
  if (!ALL_ACCOUNT_PROVIDER_IDS.includes(provider)) return null
  return { provider, model }
}