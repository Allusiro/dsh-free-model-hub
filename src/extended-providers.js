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
  'kemeng',
]

export const EXTENDED_PROVIDERS = [
  {
    id: 'modelscope',
    name: '魔搭 ModelScope',
    providerDisplayName: '魔搭 ModelScope (阿里)',
    org: '阿里巴巴',
    accent: '#5B5BF5',
    note: '每日登录 200 魔粒（绑阿里云 +50）· 实时显示魔粒余额 · 支持一键签到',
    dailyNote: '每日登录自动发放 200 魔粒，绑定阿里云账号再 +50；短效魔粒 24 小时有效。配置访问令牌后可直接点「一键签到」触发当日登录发放并刷新余额；需完成邮箱验证并绑定已实名的阿里云账号才能调用 API-Inference。',
    quotaUnit: '魔粒',
    authType: 'apikey',
    loginKind: '',
    claim: true,
    claimMode: 'api',
    actionLabel: '查看魔粒明细',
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
    note: '每日首次登录领积分（Free 500 / 日）· 支持一键签到 · 也可粘贴 meoo_ak_ Key',
    dailyNote: 'Free 套餐每日首次登录赠送 500 积分（Lite 1000 / Pro 1500 / Max 2000）；点「一键签到」会自动打开 meoo.com 触发每日登录赠送并轮询到账，已到账时直接提示今日已签到；也可粘贴 meoo_ak_ Key 配置调用。',
    quotaUnit: '积分',
    authType: 'browser-key',
    loginKind: 'meoo',
    claim: true,
    claimMode: 'api',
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
    id: 'kemeng',
    name: '可萌中转站',
    providerDisplayName: '可萌中转站 (api456)',
    org: '可萌中转站',
    accent: '#E8792F',
    note: '每日签到随机领 0.1～0.3 体验硬币（当日 24:00 清零）· 人工验证：打开网页手动签到后刷新读取',
    dailyNote: '新用户注册赠 5 硬币；每日在控制台「个人中心」签到随机领 0.1～0.3 硬币，签到所得为当日有效体验额度（24:00 清零，不动老余额）。签到受 Cloudflare Turnstile 人机验证保护，插件不能代替验证：点「登录账号」登录可萌后，点「打开可萌签到」在网页手动签到，回到插件点「刷新」即可读取今日是否已签和余额。本渠道只做签到与余额读取，不接入模型调用。',
    quotaUnit: '硬币',
    authType: 'browser',
    loginKind: 'kemeng',
    claim: true,
    claimMode: 'manual',
    actionLabel: '打开可萌签到',
    actionUrl: 'https://api456.me/profile',
    helpUrl: 'https://api456.me/profile',
    helpText: '点击「登录账号」后在新窗口登录可萌控制台；之后可随时打开「个人中心」手动签到，回到本页点「刷新」读取今日状态与余额',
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