/**
 * 设置：默认值、首次启动生成网关密钥、脱敏、局部更新与校验。
 * settings.json 不导出 standard Config schema（自有文件即可）。
 * @module src/settings.js
 */

import crypto from 'node:crypto'
import { deepClone, normalizeBaseUrl, slugify } from './util.js'

export const VERSION = '0.7.0'
export const SETTINGS_NS = 'settings.freeModelHub'

export const LANE_IDS = ['opencode', 'kilo', 'freeai', 'pollinations']
/** 线路默认值修订号：0.6.1 移除匿名限 1000 字的 OVH、新增 OpenCode 免费车道并重置旧线路开关（仅迁移一次）。 */
export const LANES_REV = 3

/** 首次启动生成网关密钥：fmh- 前缀 + 随机串。 */
export function mintGatewayApiKey() {
  return `fmh-${crypto.randomBytes(24).toString('hex')}`
}

/** 默认设置（gateway.apiKey 在加载时按需生成）。 */
export function defaultSettings() {
  return {
    enabled: true,
    gateway: {
      enabled: true,
      host: '127.0.0.1',
      port: 18999,
      apiKey: '',
    },
    lanes: {
      opencode: { enabled: true, baseUrl: 'https://opencode.ai' },
      kilo: { enabled: true, baseUrl: 'https://ai-gateway.kilo.ai/api/v1' },
      freeai: { enabled: true, baseUrl: 'https://api.free.ai/v1' },
      pollinations: { enabled: true, baseUrl: 'https://text.pollinations.ai' },
    },
    lanesRev: LANES_REV,
    providers: [],
    // 账号渠道（channel-pack 的 10 个账号登录渠道）总开关：
    // false 时账号渠道模型不出现在模型目录里，`account/...` 路由直接报错。
    accounts: { enabled: true },
    // Token Saver（省 Token，内置）：工具输出压缩默认开，提示词塑形默认关。
    tokenSaver: {
      enabled: true,
      rtk: true,
      prompts: { caveman: 'off', ponytail: 'off' },
    },
    // 五类本地应答（不占用上游请求）。
    localOptimize: { enabled: true, quota: true, prefix: true, title: true, suggestion: true, filepath: true },
  }
}

/** 加载设置：无文件则生成默认值（含随机网关密钥）。 */
export function loadSettings(settingsStore) {
  const raw = settingsStore.get()
  if (!raw || typeof raw !== 'object') {
    const fresh = defaultSettings()
    fresh.gateway.apiKey = mintGatewayApiKey()
    settingsStore.set(fresh)
    return fresh
  }
  const merged = mergeDefaults(raw)
  if (!merged.gateway?.apiKey) {
    merged.gateway = { ...defaultSettings().gateway, ...(merged.gateway ?? {}) }
    merged.gateway.apiKey = mintGatewayApiKey()
  }
  // 仅当合并补全/迁移确实改变了结构时回写：旧版 settings.json 缺少 tokenSaver /
  // localOptimize / accounts 等新字段时需要落盘，否则内存与磁盘会长期保持两份不一致的结构。
  if (JSON.stringify(merged) !== JSON.stringify(raw)) settingsStore.set(merged)
  return merged
}

/** 深合并默认结构，保证 lanes 等字段存在。 */
function mergeDefaults(raw) {
  const out = defaultSettings()
  if (raw.enabled !== undefined) out.enabled = raw.enabled !== false ? true : false
  const gw = raw.gateway ?? {}
  out.gateway = {
    enabled: gw.enabled !== undefined ? gw.enabled !== false : true,
    host: typeof gw.host === 'string' && gw.host ? gw.host : out.gateway.host,
    port: Number.isInteger(gw.port) ? gw.port : out.gateway.port,
    apiKey: typeof gw.apiKey === 'string' ? gw.apiKey : out.gateway.apiKey,
  }
  const lanes = raw.lanes ?? {}
  const rev = Number(raw.lanesRev)
  // 旧版设置（无 lanesRev 或低于当前修订号）一次性迁移到新线路默认值：
  // 旧版 OpenCode 已失效且用户可能因此关闭全部线路，升级后默认启用新的可用线路；
  // 迁移完成后写入 lanesRev，之后用户在面板里的开关选择会被正常保留。
  const legacy = !Number.isFinite(rev) || rev < LANES_REV
  for (const id of LANE_IDS) {
    const lane = lanes[id] ?? {}
    const def = out.lanes[id]
    out.lanes[id] = {
      enabled: !legacy && lane.enabled !== undefined ? lane.enabled !== false : def.enabled,
      baseUrl: normalizeBaseUrl(lane.baseUrl) || def.baseUrl,
    }
  }
  out.lanesRev = LANES_REV
  out.providers = Array.isArray(raw.providers) ? raw.providers.filter(p => p && typeof p.id === 'string') : []
  out.accounts = { enabled: raw.accounts?.enabled !== false }
  const ts = raw.tokenSaver ?? {}
  const prompts = ts.prompts ?? {}
  out.tokenSaver = {
    enabled: ts.enabled !== false,
    rtk: ts.rtk !== false,
    prompts: {
      caveman: typeof prompts.caveman === 'string' && prompts.caveman ? prompts.caveman : 'off',
      ponytail: typeof prompts.ponytail === 'string' && prompts.ponytail ? prompts.ponytail : 'off',
    },
  }
  const lo = raw.localOptimize ?? {}
  out.localOptimize = {
    enabled: lo.enabled !== false,
    quota: lo.quota !== false,
    prefix: lo.prefix !== false,
    title: lo.title !== false,
    suggestion: lo.suggestion !== false,
    filepath: lo.filepath !== false,
  }
  return out
}

/** 校验并应用局部更新（enabled / gateway / lanes / providers）。返回新设置。 */
export function applySettingsPatch(current, patch) {
  const next = deepClone(current)
  if (patch && typeof patch === 'object') {
    if (patch.enabled !== undefined) next.enabled = patch.enabled !== false ? true : false
    const gw = patch.gateway
    if (gw && typeof gw === 'object') {
      if (gw.enabled !== undefined) next.gateway.enabled = gw.enabled !== false
      if (gw.host !== undefined) {
        // host 固定回环：只接受回环字面量。
        next.gateway.host = isLoopbackLiteral(gw.host) ? gw.host : next.gateway.host
      }
      if (gw.port !== undefined) {
        const port = Math.trunc(Number(gw.port))
        if (!Number.isInteger(port) || port < 1024 || port > 65535) {
          throw new Error('gateway.port 必须是 1024–65535 的整数')
        }
        next.gateway.port = port
      }
      // apiKey 不在管理 API 里明文回写：只在首次生成。
    }
    const lanes = patch.lanes
    if (lanes && typeof lanes === 'object') {
      for (const id of LANE_IDS) {
        const lane = lanes[id]
        if (!lane || typeof lane !== 'object') continue
        if (lane.enabled !== undefined) next.lanes[id].enabled = lane.enabled !== false
        if (lane.baseUrl !== undefined) {
          next.lanes[id].baseUrl = normalizeBaseUrl(lane.baseUrl) || next.lanes[id].baseUrl
        }
      }
    }
    const accounts = patch.accounts
    if (accounts && typeof accounts === 'object' && accounts.enabled !== undefined) {
      next.accounts = { ...(next.accounts ?? {}), enabled: accounts.enabled !== false }
    }
  }
  return next
}

function isLoopbackLiteral(host) {
  const h = String(host ?? '').toLowerCase()
  return h === '127.0.0.1' || h === '::1' || h === 'localhost'
}

/** 新建 BYOK provider：slug id、归一化 baseUrl、脱敏保存。 */
export function createProvider(current, body) {
  const taken = new Set(current.providers.map(p => p.id))
  const id = slugify(body?.name ?? 'provider', taken)
  const models = normalizeModelsInput(body?.models)
  const provider = {
    id,
    name: String(body?.name ?? id).slice(0, 80) || id,
    baseUrl: normalizeBaseUrl(body?.baseUrl) || '',
    apiKey: typeof body?.apiKey === 'string' ? body.apiKey : '',
    models,
    enabled: body?.enabled !== false,
    lastTest: null,
  }
  return { list: [...current.providers, provider], created: provider }
}

/** 局部更新 provider；apiKey 未提供保留旧值；clearApiKey 清空。 */
export function applyProviderPatch(provider, body) {
  const next = { ...provider }
  if (body?.name !== undefined) next.name = String(body.name).slice(0, 80) || provider.name
  if (body?.baseUrl !== undefined) next.baseUrl = normalizeBaseUrl(body.baseUrl)
  if (body?.apiKey !== undefined && body.apiKey !== '') next.apiKey = String(body.apiKey)
  if (body?.clearApiKey === true) next.apiKey = ''
  if (body?.enabled !== undefined) next.enabled = body.enabled !== false
  if (body?.models !== undefined) next.models = normalizeModelsInput(body.models)
  return next
}

/** models 输入兼容数组 / 逗号分隔 / 换行分隔。 */
export function normalizeModelsInput(input) {
  if (Array.isArray(input)) return input.map(m => String(m).trim()).filter(Boolean)
  if (typeof input !== 'string' || !input.trim()) return []
  return input.split(/[\n,]/).map(m => m.trim()).filter(Boolean)
}

/** 脱敏：绝不返回明文 key，只给 hasApiKey 与掩码预览。 */
export function sanitizeProvider(provider) {
  const key = provider?.apiKey ?? ''
  const mask = key ? `••••${key.slice(-4)}` : ''
  return {
    id: provider?.id,
    name: provider?.name,
    baseUrl: provider?.baseUrl,
    enabled: provider?.enabled !== false,
    models: Array.isArray(provider?.models) ? provider.models : [],
    hasApiKey: Boolean(key),
    apiKeyMask: mask,
    lastTest: provider?.lastTest ?? null,
  }
}

/** 设置视图（管理 API 用）：不含任何明文 key。 */
export function sanitizedSettingsView(settings) {
  return {
    enabled: settings.enabled !== false,
    gateway: {
      enabled: settings.gateway.enabled !== false,
      host: settings.gateway.host,
      port: settings.gateway.port,
    },
    lanes: Object.fromEntries(LANE_IDS.map(id => [id, {
      enabled: settings.lanes?.[id]?.enabled !== false,
      baseUrl: settings.lanes?.[id]?.baseUrl,
    }])),
    lanesRev: settings.lanesRev ?? LANES_REV,
    providers: (settings.providers ?? []).map(sanitizeProvider),
    accounts: { enabled: settings.accounts?.enabled !== false },
    tokenSaver: settings.tokenSaver ?? defaultSettings().tokenSaver,
    localOptimize: settings.localOptimize ?? defaultSettings().localOptimize,
  }
}
