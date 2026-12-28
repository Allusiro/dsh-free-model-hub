// FreeModel Hub — extra account-channel providers.
//
// These are the daily free / check-in channels from aishenqi.net/free-tokens/#daily
// that can actually be bridged into DSH.  The first ten providers live in
// vendor/channel-pack (shared with 第三方组件); the ones below are owned by
// FreeModel Hub itself so they work even when DSH has no channel-pack host.
//
// No secrets live here — only static metadata used by the host and the web UI.

export const EXTENDED_PROVIDER_IDS = [
  'modelscope',
  'cloudflare',
  'meoo',
  'workbuddy',
  'lingxi',
  'xiaohuanxiong',
  'doubao',
]

export const EXTENDED_PROVIDERS = [
  {
    id: 'modelscope',
    name: '魔搭 ModelScope',
    providerDisplayName: '魔搭 ModelScope (阿里)',
    org: '阿里巴巴',
    accent: '#5B5BF5',
    note: '每日登录 200 魔粒（绑阿里云 +50）· OpenAI 兼容 API',
    dailyNote: '每日登录自动发放 200 魔粒，绑定阿里云账号再 +50；短效魔粒 24 小时有效。需完成邮箱验证并绑定已实名的阿里云账号才能调用 API-Inference。',
    quotaUnit: '魔粒',
    authType: 'apikey',
    loginKind: '',
    claim: false,
    claimMode: 'external',
    actionLabel: '去魔粒页登录领取',
    actionUrl: 'https://www.modelscope.cn/magicube/usage',
    helpUrl: 'https://www.modelscope.cn/my/myaccesstoken',
    helpText: '在 ModelScope「我的 → 访问令牌」生成 Access Token',
    configFields: [
      { key: 'apiKey', label: 'ModelScope 访问令牌', placeholder: 'ms-...', secret: true, required: true },
    ],
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    providerDisplayName: 'Cloudflare Workers AI (Cloudflare)',
    org: 'Cloudflare',
    accent: '#F38020',
    note: '每日 10,000 Neurons 免费额度 · 每天 08:00（北京时间）重置',
    dailyNote: '免费计划每天自动重置 10,000 Neurons，无需签到；部分前沿模型需要付费计划，本插件只列出免费可用的文本模型。',
    quotaUnit: 'Neurons',
    authType: 'apikey',
    loginKind: '',
    claim: false,
    claimMode: 'auto',
    actionLabel: '查看 Workers AI 用量',
    actionUrl: 'https://dash.cloudflare.com/',
    helpUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    helpText: '在 Cloudflare 控制台创建带 Workers AI 权限的 API Token，并复制账户 ID',
    configFields: [
      { key: 'accountId', label: 'Cloudflare Account ID', placeholder: '32 位账户 ID', secret: false, required: true },
      { key: 'apiKey', label: 'Workers AI API Token', placeholder: '粘贴 Cloudflare API Token', secret: true, required: true },
    ],
  },
  {
    id: 'meoo',
    name: '秒悟 Meoo',
    providerDisplayName: '秒悟 Meoo (阿里)',
    org: '阿里巴巴',
    accent: '#7C5CFF',
    note: '每日首次登录领积分（Free 500 / 日）· 也可粘贴 meoo_ak_ Key',
    dailyNote: 'Free 套餐每日首次登录赠送 500 积分（Lite 1000 / Pro 1500 / Max 2000，公告中的 2000 为 Max 档）；登录 meoo.com 后自动到账，也可点「领取/检查」查询是否到账。',
    quotaUnit: '积分',
    authType: 'browser-key',
    loginKind: 'meoo',
    claim: true,
    claimMode: 'check',
    actionLabel: '打开秒悟登录领取',
    actionUrl: 'https://meoo.com/',
    helpUrl: 'https://meoo.com/',
    helpText: '在秒悟设置 → API 密钥中生成项目 AK；或直接使用浏览器登录',
    configFields: [
      { key: 'apiKey', label: '秒悟 API Key（可选）', placeholder: 'meoo_ak_...', secret: true, required: false },
    ],
  },
  {
    id: 'workbuddy',
    name: 'WorkBuddy',
    providerDisplayName: 'WorkBuddy (腾讯)',
    org: '腾讯',
    accent: '#0052D9',
    note: '每日签到领积分 · 自动读取本机桌面客户端登录态',
    dailyNote: 'WorkBuddy 每日签到积分（以账号实际活动为准）；支持读取本机 WorkBuddy 客户端登录态，或在新窗口完成浏览器登录。',
    quotaUnit: '积分',
    authType: 'browser-native',
    loginKind: 'workbuddy',
    claim: true,
    claimMode: 'api',
    actionLabel: '打开 WorkBuddy',
    actionUrl: 'https://www.codebuddy.cn/',
    helpText: '若本机已登录 WorkBuddy 桌面客户端，打开本页刷新即可自动识别',
    configFields: [],
  },
  {
    id: 'lingxi',
    name: 'WPS 灵犀',
    providerDisplayName: 'WPS 灵犀 (金山办公)',
    org: '金山办公',
    accent: '#E8463A',
    note: '每日签到 100 智点 · 连续签到会加码',
    dailyNote: 'WPS 灵犀每日签到领 100 智点（连续签到加码），浏览器登录后可在本页一键领取每日奖励与一次性任务。',
    quotaUnit: '智点',
    authType: 'browser',
    loginKind: 'lingxi',
    claim: true,
    claimMode: 'api',
    actionLabel: '打开 WPS 灵犀',
    actionUrl: 'https://lingxi.wps.cn/',
    helpText: '点击「登录账号」后在新窗口用微信/手机号登录 WPS 灵犀',
    configFields: [],
  },
  {
    id: 'xiaohuanxiong',
    name: '商汤小浣熊',
    providerDisplayName: '商汤小浣熊 (商汤)',
    org: '商汤科技',
    accent: '#FF7A00',
    note: '每日 300 积分 · 手动领取含验证（会员 500）',
    dailyNote: '小浣熊每日赠送 300 积分（会员 500），需在小浣熊网页/客户端弹窗中点击领取并完成验证；本渠道可查看余额并直接调用模型，领取按钮会打开官方入口。',
    quotaUnit: '积分',
    authType: 'browser',
    loginKind: 'raccoon',
    claim: false,
    claimMode: 'external',
    actionLabel: '去小浣熊领取积分',
    actionUrl: 'https://xiaohuanxiong.com/',
    helpText: '点击「登录账号」后在新窗口扫码/手机号登录小浣熊',
    configFields: [],
  },
  {
    id: 'doubao',
    name: '豆包',
    providerDisplayName: '豆包 (字节)',
    org: '字节跳动',
    accent: '#4D6BFE',
    note: '豆包电脑版每日签到 200 额度 · 网页扫码登录',
    dailyNote: '豆包电脑版每天签到可领 200 额度（限豆包产品内使用，需在豆包电脑版签到）；本渠道用豆包网页登录态接入 DSH 模型选择器。',
    quotaUnit: '额度',
    authType: 'browser',
    loginKind: 'doubao',
    claim: false,
    claimMode: 'external',
    actionLabel: '去豆包电脑版签到',
    actionUrl: 'https://www.doubao.com/download',
    helpText: '点击「登录账号」后在新窗口用豆包 App 扫码登录',
    configFields: [],
  },
]

export const EXTENDED_PROVIDER_BY_ID = Object.fromEntries(EXTENDED_PROVIDERS.map(p => [p.id, p]))

/** DSH provider 展示名（与 TRAE (字节) 风格一致：渠道名 + 厂商）。 */
export function extendedProviderDisplayName(id) {
  const meta = EXTENDED_PROVIDER_BY_ID[id]
  return meta?.providerDisplayName || meta?.name || String(id || '')
}

/** 是否由 FreeModel Hub 自有的扩展渠道运行时接管。 */
export function isExtendedProvider(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(EXTENDED_PROVIDER_BY_ID, id)
}