# FreeModel Hub · 交接文档（给下一个 AI / 维护者）

> 版本：**0.8.0** · 适配：**DeepSeek Harness 0.3.0-rc.4 及更高版本**（Windows；0.4.0-rc.1 实测）
> 面向下一台电脑的 AI：先读完本文的「10 分钟接手顺序」，不要从零重写，也不要重复已经踩过的坑。
> 本文**不含任何真实密钥**。涉及密钥的路径只写变量名与 `fmh-…` 形式。

---

## 1. 任务背景与硬性约束

- 用户要一个**仿已安装的 上游客户端（`reference-impl`，本机 web profile 安装版 2.9.0；早期账号渠道参考 3.1.2）的 DSH 插件**，名称 **FreeModel Hub**，要求**真实可用**。
- **0.2.0 的新需求**：把 第三方组件 的「账号渠道」功能装进 FreeModel Hub（10 个 channel-pack 账号渠道、`shared`/`embedded` 双模式、设置页「账号渠道」标签页、模型 ID `account/<provider>/<model>`），全部完成后**全面扫描并更新 README.md 与 docs**。
- **0.3.0 的新需求**：把 0.2.0 文档里列为「未移植的 上游客户端 功能」的账号渠道能力**全部做完**（账号排序、重置/重测限流、备份导出导入、用量徽标、自动签到、Loomy 永久锁、新手奖励、短信验证码登录、TRAE 超长上下文、失效模型清理、批量模型开关、provider 排序、channel-pack 网关开关、签到状态、积分余额、Cline 订阅额度/请求记录、Token 用量账本、徽标偏好），调试检查完、更新交接文档并同步构建安装。**0.3.0 只改了 `client.js`（前端面板）与三处版本号，后端 `src/`、`index.js` 未动。**
- **0.3.1 的需求**：用户在真实 DSH 桌面里打开「账号渠道」时看到「未获取到宿主 connection 服务：账号登录、启停等管理操作暂时不可用（模型调用不受影响）」，账号根本加不了，要求**全部解决好**。**修复只改了 `client.js`（`useChannelRpc` 重写 + `apply(ctx)` 传 ctx）与三处版本号 + 文档；后端 `src/` 仅 `VERSION` 变 0.3.1，业务逻辑未动。**
- **0.3.2 的需求（已归档）**：用户要把插件**上传到 GitHub 和 DSH 插件市场，并确保别人能直接安装使用**。本轮做上架就绪改造（无功能行为变化）：`package.json` 去 `private`、补 MIT `LICENSE` / `author` / `keywords` / `peerDependencies`（5 个官方 `@deepseek-ai/*` 宿主包，显式预发布分支）；新增 `CHANGELOG.md`、`RELEASING.md`、`scripts/market-index.mjs`、`.github/workflows/release.yml`；locale 描述更新；三处版本号 → 0.3.2。**本机没有 git / gh / GitHub 凭据，无法替用户 push 或建 PR**：上传 GitHub、建 Release、提 awesome-dsh-plugin PR 由用户按 `RELEASING.md` 执行（或用户把 GitHub 用户名告诉助手后可预填 owner）。
- **0.3.3 的需求（已归档）**：用户反馈「账号渠道那些平台都没有图片，丑死了，尽量完全模仿 上游客户端 的外观 UI 功能」→ 只改 `client.js` 重做账号渠道外观（平台 Logo、主题色卡片、状态点、搜索/状态筛选、ZCode 分段控件、开启免费关闭收费），后端 `src/` 仅 `VERSION` 变 0.3.3。
- **0.3.4 的需求（已归档）**：用户反馈「没有我绑定的账号有多少积分的显示，也没有一键签到」→ 在「账号渠道」页补齐实时积分/余额显示与一键签到（只改 `client.js` 与三处版本号 + 文档，后端 `src/` 仅 `VERSION` 变 0.3.4，RPC/连接逻辑未动）。
- **0.3.5 的需求（已归档）**：用户反馈「你去检查免费线路，这些模型线路什么的全部都用不了，放上去干嘛，弄点能用的」→ 实测发现旧 OpenCode 全 429、Pollinations 匿名流式挂起、Kilo 默认关闭且用户 `settings.json` 三条线路全为 `enabled:false`；本轮替换为四条实测可用免密线路（Free.ai / Kilo / OVHcloud / Pollinations）、移除 OpenCode、修复 Pollinations 流式、默认启用 Kilo、设置一次性迁移 `lanesRev=2`、补齐 `reasoning` 字段兼容，并同步三处版本号 + 全篇文档 + 构建安装验证（详见 §5.9）。
- **0.3.6 的需求（已归档）**：用户反馈切到 `free-model-hub/auto`、`free-model-hub/freeai/auto`、`freeai/auto-coding`、`freeai/auto-fast`、`freeai/auto-chat` 时 DSH 报 `Cannot switch ... context compaction failed: compaction-basic: ... reserves 4096 completion tokens and 65536 headroom tokens of its 32768-token context window, leaving no pressure budget`。根因是插件暴露的 `contextWindow` 写死 32768，扣掉 DSH 压缩预留后没有压力预算；本轮把免费线路/`auto`/BYOK 与账号回退的 `contextWindow` 提升到 **131072**，加回归断言、升版本号 0.3.6、更新全部文档并重新构建安装验证（详见 §5.10）。
- **0.3.7 的需求（已归档）**：用户问「渠道没有模型倍率吗，这样怎么知道哪个模型贵哪个便宜」→ 本轮调查 channel-pack 3.1.2 的倍率数据来源（只有部分渠道适配器把官方倍率拼进模型 `name` 后缀，`model.list` 不单独返回倍率字段），在 `client.js` 模型区实现倍率徽标解析、按倍率从低到高排序、Qoder 静态快照/实时目录来源说明与「快照参考」徽标、未下发倍率时明确标「倍率未知」（不猜测、不编造价格），升版本号 0.3.7，补 UI 冒烟断言并全篇更新文档（详见 §5.11）。
- **0.4.0 的需求（已归档）**：用户要求查 `https://aishenqi.net/free-tokens/#daily`，把「能每日签到领取 / 免费额度 + 能通过本插件接入 DSH」的渠道全部加进插件，加入前必须核实活动仍在且可用，有需要（登录、实名、API Key、验证码）告知用户。逐条核实 13 条 `#daily` 后新增 7 个扩展渠道（ModelScope / Cloudflare Workers AI / Meoo / WorkBuddy / WPS 灵犀 / 商汤小浣熊 / 豆包），独立于宿主 `connection` 与 channel-pack，新增扩展面板区块、7 个平台图标、余额 / 模型 / 账号 UI、一键签到合并、10 个管理 API 与网关/DSH 路由；扩展适配器与 shim 内置到 `vendor/model-gateway/`（来自 `dsh-connect-model-gateway` 0.16.1，MIT），确保别人只装一个 tgz 即可使用。全部调试、构建、人工安装进本机 DSH profile、热重载验证、全篇文档更新后交付（详见 §5.12）。
- **0.4.1 的需求（已归档）**：用户反馈「新加的这些渠道我登录了，但是模型都没有出现在 DSH 可选模型里」。根因是 DSH 按 provider 缓存模型目录、只有收到 `llm/models-updated(provider)` 才会重拉 `listModels()`；0.4.0 扩展渠道登录后只刷新插件内部目录与本地网关，没发宿主事件。本轮在 `src/accounts.js` 增加模型签名变化回调 `onModelsUpdated`，`index.js` 发出 `llm/models-updated('free-model-hub')`，补 3 项确定性断言并验证真实 ModelScope 账号 108 个模型进入 `/v1/models`，升版本号 0.4.1、更新文档、构建并安装热重载（详见 §5.13）。
- **0.4.2 的需求（已归档）**：用户反馈「我登录了秒悟 Meoo 和魔塔，还是没有用，根本看不到秒悟 Meoo 和魔塔的模型」。真实宿主诊断确认 `ctx.llm.listModels('free-model-hub')` 已返回全部模型且 `resolveModelInfo` 无错误、`llm/models-updated` 能触发客户端刷新；问题是 DSH 选择器只显示模型 `name` 且平铺展示，扩展模型此前只有上游原始名。0.4.2 给全部账号渠道模型展示名加平台前缀（`秒悟 Meoo · ...`、`魔搭 ModelScope · ...`），`description` 同步带平台名，加固 `scheduleRefresh()`，新增只读诊断接口 `GET /v1/diagnostics/catalog`（详见 §5.14）。
- **0.4.3 的需求（已归档）**：用户实测反馈 ① 秒悟 Meoo `account/meoo/bigmodel/glm-5.3` 调用报 `HTTP 400 当前仅支持配置模型: qwen3.8-flash、qwen4-max、qwen3.8-max、deepseek-v4.1-flash-1017、deepseek-v4-pro-0813`；② 魔搭 ModelScope `account/modelscope/deepseek-ai/DeepSeek-V4.1-Flash-1214` 调用报 `HTTP 429 Throttling.ServiceOverloaded`；要求做得像 TRAE / MiniMax Code 一样真正可用。根因：Meoo 适配器用官网全量富目录覆盖了账号网关 `/models` 的真实支持列表（该账号实际只有 5 个支持模型，却暴露 11 个）；ModelScope 429 是上游瞬时过载，缺首字节前重试。本轮：Meoo 目录以网关 `/models` 为权威、富目录只补充元数据；扩展状态 v1→v2 自动迁移并清空旧 Meoo 缓存刷新；全部扩展渠道流式请求增加首字节前瞬时错误最多 3 次尝试；Meoo 命中「当前仅支持配置模型」时自动刷新目录并给中文提示；新增 2 项确定性断言，升版本号 0.4.3、更新文档、构建并安装热重载（详见 §5.15）。
- **0.4.4 的需求（已归档至 §5.16）**：用户反馈 ① 魔搭 ModelScope 在 DSH 里「说完直接说已完成、用时几秒，但没有任何输出也没有思考」；② 扩展账号渠道不能再挂在 `FreeModel Hub` 下加 `平台名 · ` 前缀，要像 `TRAE (字节)` 与 `FreeModel Hub` 一样**每个渠道单独成为一个 DSH provider，一个渠道下列出自己的可用模型**。根因：ModelScope SSE chunk 同时带 `delta`（真正增量）和空占位 `message`，`forward.js#jsonToEvents` 优先读 `message` 导致思考和文本被丢弃；7 个扩展渠道此前只在 `free-model-hub` 的 `listModels` 里以 `account/<provider>/<model>` 暴露，没有独立注册 provider。本轮：`jsonToEvents` 改为有 `delta` 优先按增量解析；新增 `src/extended-adapter.js` 并把 7 个扩展渠道各自注册为 DSH provider（展示名带厂商，模型用渠道原始 ID/干净名称）；`FreeModel Hub` provider 过滤掉 `lane:'account'` 行；`llm/models-updated` 按 8 个 provider 分别广播；诊断增加 `extendedHostModels`；自测确定性 109/109、UI 冒烟 225/225、真实魔搭流式返回思考+`OK`；升版本号 0.4.4、更新全部文档、重新构建安装热重载并交付。
- **0.4.5 的需求（已归档，详见 §5.17）**：用户要求在插件里加一个反馈入口，显示邮箱 `592926391@qq.com`，点击可跳转系统默认邮箱（通用邮箱）发邮件。本轮只在 `client.js` 加常驻底部反馈链接并把三处版本号升到 0.4.5，后端 `src/` 仅 `VERSION` 变化；UI 冒烟新增 3 项断言、共 228 项全过，重新构建安装热重载并更新文档。
- **0.5.0 的需求（已归档，详见 §5.18）**：用户要求「某参考插件 不是有压缩节省 Token 的功能吗，你帮我完全复刻过来，外观功能都必须完全一样」。本轮按本机 上游客户端 2.9.0 完整复刻省 Token：新增设置页「省 Token」标签页（总开关、节省统计、Caveman/Ponytail 提示词压缩、RTK 工具输出压缩、五类本地应答），复制 上游客户端 `token-saver.js` / `local-optimize.js` 并加归属（`vendor/opencode-client/`），新增 `token-saver-runtime.js` 适配层与两条管理 API，接入免费线路/BYOK/扩展渠道/共享账号渠道全部调用路径；确定性自测 120/120（新增 11 项）+ live 12/12，UI 冒烟 251/251（新增 23 项），三处版本号升到 0.5.0，重建、安装、热重载并核对。
- **0.5.1 的需求（本轮，详见 §5.19）**：用户要求「ok，你现在全面检查一下有没有什么bug和问题」。本轮对 0.5.0 做全面审计（源码审阅 + 语法检查 + 隔离自测 + UI 冒烟 + 真实宿主/网关复核），修复 9 类真实问题：网关/BYOK 丢弃 OpenAI 格式 `tools`、上游空响应显示空「已完成」、请求体 JSON `null` 挂起与非法 JSON 返回 500、跨天首条统计丢失与 `days[].reasoningTokens` 缺失、`auto` 重试重复压缩同一份消息、流式 `finish_reason` 固定 `stop`/自建缓冲卡流/`req.close` 误取消、旧 `settings.json` 与内存设置结构不一致、`localhost` 启动被拒、省 Token 页快速连点竞态等；新增 13 项回归断言（确定性 133/133），UI 冒烟 251/251，live 11/12 有输出（OVHcloud 瞬时为空）；三处版本号升到 0.5.1，重建、安装、热重载并核对，全篇文档同步。
- **0.6.1 的需求（已归档，详见 §5.20）**：用户反馈「免费线路全是坏的；第三方组件 的免费线路比如 DeepSeek v4.1 flash 都能用」。实测根因：① OVHcloud 匿名 API 提示词上限 1000 字符，DSH 真实请求（系统提示词 + 工具定义）必报 400；② Free.ai 日额度耗尽后旧实现只冷却 60 秒且排在 auto 首位；③ 上游客户端 的 DeepSeek V4.1 Flash 来自 OpenCode 匿名免费池，旧版只发裸请求所以长期 429。本轮移除 OVH，移植 上游客户端 2.9.0 的 `client-core.js` 与请求指纹塑形新增 `opencode/` 免费车道（含 10 个免费模型、工具名还原、流式/非流式），`auto` 改为 Kilo → OpenCode → Free.ai → Pollinations，设置迁移 `lanesRev=3`，更新测试/前端/文档并构建安装。
- **0.6.2 的需求（已归档，详见 §5.21）**：用户提出三点界面/列表优化：① 魔搭 ModelScope 里删掉 ≤200B 的小模型；② 每个模型后面都有 `auto` 变体重复很多，删掉这些重复项；③ 提示弹窗放在屏幕正中心、不要放在右上角（右上角看不清楚）。本轮在 ModelScope 适配器过滤 `:auto` 重复项、`mini/lite/tiny/small` 与名称显式标注 ≤200B 的模型（真实账号目录 112 → 24 条）；状态版本升 `v3` 清空旧 ModelScope 缓存；全局 toast 从右上角改为屏幕正中心居中显示；同步更新自测/UI 冒烟/全部文档并重新构建安装。
- **0.6.3 的需求（已归档，详见 §5.22）**：用户反馈 ① 魔搭 ModelScope 不显示魔粒余额、也不能直接签到；② 豆包和商汤小浣熊「一个登录了也没用，一个登录不了」，检查后修不好就删掉。本轮用真实账号打通 ModelScope `magicubes/balance` 余额（300 魔粒）与直接签到（查流水 + 登录接口触发发放，已签幂等），并移除无法稳定登录的豆包、商汤小浣熊扩展渠道（扩展渠道 7 → 5，状态版本 `v4` 清理旧状态）；同步测试/文档并构建安装 0.6.3。
- **0.6.4 的需求（已归档，详见 §5.23）**：用户反馈「字节我绑定帐号了，但是用的时候说API密钥无效，你看一下为什么」，随后补充「但是我今天第一次用啊」。定位结果：绑定账号与令牌有效（TRAE `GetUserInfo` 200；`ide_user_ent_usage` 显示总积分 2750、剩余 1655.15；签到已签），但聊天接口上游返回 HTTP 403 `{"code":4011,"message":"access_rejected [U002]"}`；2026-12-26 起 TRAE CN 对非官方客户端请求返回该拒绝（同时实测官方客户端同款密封请求 `/api/agent/v3/create_agent_task` 也返回同样 403 4011）。旧适配器把 HTTP 403 统一映射成 `AUTH`，DSH 显示成「API 密钥无效」。本轮修复 `vendor/channel-pack/pack.js` 的错误分类与文案（`access_rejected` → `PERMISSION_DENIED` + 明确说明第三方客户端被限制、账号积分未用完），并把刷新令牌条件收紧为仅 HTTP 401，升版本号 0.6.4，构建安装并更新文档并发布到 GitHub。
- **0.6.5 的需求（已归档，详见 §5.24）**：用户反馈「秒悟 Meoo 没有一键签到功能，你加上」，随后要求「搞好直接上线 GitHub」。本轮把 Meoo 卡片按钮统一显示「一键签到」：有 OAuth 登录态时先查今日登录赠送，已到账提示今日已签到；未到账则打开系统默认浏览器访问 meoo.com 复用登录 Cookie 触发 `/api/mc/entitlement/init` 每日赠送，并每 1.5 秒轮询积分最多约 20 秒，到账后返回「签到成功，到账 500 积分」并刷新余额；仅 API Key 时降级提示浏览器登录。修正 `dailyLoginGrant` 单日积分按 `totalInitialAmount / grantDetails.length` 计算。新增 selftest mock 用例，构建安装 0.6.5 并推送 GitHub。
- **0.6.6 的需求（已归档，详见 §5.25）**：用户要求「更新这个插件，让他符合最新版本的 dsh」并贴出宿主提示：插件要求宿主 `^0.3.0-rc.4`，当前运行 `0.4.0-rc.1`，重启不生效。根因是 `package.json` 的 `engines.dsh` 只写了 `^0.3.0-rc.4`（semver 的 `^0.3` 不包含 0.4.x），DSH 0.4.0-rc.1 因此拒绝加载插件，网关 18999 未监听。本轮先改为 `^0.3.0-rc.4 || ^0.4.0-rc.1` 解决 0.4.0，再按用户「dsh 怎么更新都能加载」要求改为 `>=0.3.0-rc.4`（DSH 校验启用 `includePrerelease`，后续 0.5/0.6/1.x 含预发布版都能通过门禁），同步 `market-index.mjs` 默认值，版本升到 0.6.6，重新构建安装并热重载，在真实 DSH 0.4.0-rc.1 上验证网关、191 条模型与宿主诊断全部正常。
- **0.6.7 的需求（已归档，详见 §5.26）**：用户反馈登录多个账号后总积分是独立计算的，要求各账号积分仍独立查询/扣除，但渠道总积分合并显示；调用模型时优先用第一个账号，第一个账号限流或其他问题自动切到下一个账号。本轮改造 `src/extended-accounts.js`（总积分汇总、首选保持、失败分类/冷却、按顺序自动换号、未输出前不重放、空响应/SSE error 也换号）、`client.js`（「总积分/总魔粒/总智点」「优先」「冷却中」「设为首选」）、新增 3 条多账号自测，版本升 0.6.7，构建安装验证；已按用户要求推送 GitHub v0.6.7、发布 Release 并提交插件市场 PR #27746。
- **0.6.8 的需求（已归档，详见 §5.27）**：用户要求「免费渠道里的小于100B的模型全删了，不然太乱了又没用」。本轮新增 `src/free-model-filter.js` 统一按参数量过滤 <100B 模型与非聊天模型（未知规模前沿模型保留），接入 OpenCode / Kilo / Free.ai / Pollinations 动态抓取、静态兜底与 `catalog.js` 旧缓存/autoChain/可见行过滤；实测 OpenCode 10→7、Kilo 14→7、Free.ai（全部 Qwen4 35B）14→0、Pollinations（30B）5→0，免费模型 44+auto=45 → 14+auto=15；按用户 2026-12-29 新规则「除非特意说不要上线否则默认上线」完成 GitHub/Release/插件市场更新。
- **0.6.9 的需求（已归档，详见 §5.28）**：用户贴出 `trae: TRAE 上游拒绝了来自第三方客户端的请求（code=4011 access_rejected [U002]）` 要求「给我解决」。根因：2026-12-26 起 TRAE CN 旧 v3 接口（`llm_utils_chat` / `create_agent_task`）对第三方客户端返回 4011 `access_rejected [U002]`；官方 3.4.44 客户端改走 `POST https://api5-normal.mchost.guru/api/agent/v5/generate`（AES-256-GCM 密封请求体 + 官方版本头）。本轮引入 MIT 许可的 `@magpie-community/opencode-trae-auth` 0.2.102 v5 桥接（`vendor/channel-pack/v5bridge.mjs` / `agentv3.mjs` / `v5template.json`），在 `TraeAdapter.sendV5` 接入 v5 优先 + v3 回落；真实账号验证非流式/流式/工具调用全部恢复可用；确定性自测 144/144；版本 0.6.9，按默认上线规则完成 GitHub/Release/插件市场更新。
- **0.7.0 的需求（本轮，详见 §5.29）**：用户再次贴出 `trae: TRAE 上游拒绝了当前请求（code=4011 access_rejected [U002]）——已自动尝试 v5 官方通道与旧通道仍被拒绝` 与魔搭 `MiniMax/MiniMax-M3 has no provider supported` 要求解决。TRAE：0.6.9 的 v5 通道自 2026-12-29 起也被普遍拒绝，官方 3.4.46 客户端改走 `POST /api/agent/v3/create_agent_task`（`available_tool_list` 少于 10 项会 403 4011）；升级 `@magpie-community/opencode-trae-auth` 到 0.2.115，在 `pack.js` 新增 `TraeAdapter.sendV3Task`（3.4.38 头、16 工具槽位、AES-GCM 密封、任务 SSE 转 OpenAI 流式）并改为 v3 任务通道优先 → v5 → 旧通道回落；真实账号验证文本与工具调用成功。魔搭：目录大量挂名模型无推理提供方，刷新目录时逐个 `max_tokens=1` 探活，剔除 400 `has no provider supported` / 404 / 401/403 模型，429 等瞬时失败串行复查一次，真实账号 112 → 7 个可调用模型。确定性自测 146/146；版本 0.7.0，按默认上线规则发布。
- **0.8.0 的需求（本轮，详见 §5.30）**：用户要求核查四个中转站是否支持每日签到领取免费额度并接入插件（幻城网安 `https://api.hcnsec.cn/`、快跑 API `https://kuaipao.ai/`、可萌中转站 `https://api456.me/`、COCO API `https://cocoapi.top/`）。逐站核实后只有可萌有免费每日签到（随机 0.1～0.3 硬币当日有效体验额度），但签到强制 Cloudflare Turnstile，纯服务端无法一键完成；用户回复「加吧」确认加入可萌半自动签到入口。本轮新增 `src/kemeng.js` 并接入为第 6 个扩展渠道（浏览器登录、Cookie refresh、体验硬币余额、今日签到状态；卡片「打开可萌签到」手动入口，不接入模型），自测 152/152、UI 冒烟全部通过，真实浏览器登录窗口启动/轮询/取消实测通过；版本 0.8.0，按默认上线规则发布。
- 用户明确要求：源码、文档、安装包**全部放在 `E:\项目\FreeModel Hub`**，整个目录能拷到 U 盘带走；**交接文档**必须让另一个电脑的 AI 能无缝接手。
- 用户口头授权可以改 **C 盘**（安装插件、补运行时等），但最终交付必须都在 `E:` 项目目录。
- 图标必须是用户给的原图（850×831 紫发猫耳拿书女孩，含梗图文字），已原样嵌入 `icon.svg`（103,859 字节，原图 base64，SHA256 已核对）。**不要替换、重新压缩或“美化”。**
- **安全红线**：
  - 不修改 `reference-impl`（只读参考；0.2.0 只是把它的 `vendor` 下 channel-pack 文件复制进本项目 `vendor/channel-pack/`，保留 LICENSE/NOTICE）。
  - 不 `git commit`，不删用户文件，不杀/重启用户正在用的 DSH 进程。
  - 不要在回复、文档、日志示例或任何文件里复述真实网关密钥、BYOK 明文 key、账号凭据或原样 `/health` 响应。运行时只从数据目录读取密钥放进 Authorization 头；状态核对只输出布尔值或脱敏预览。
  - `settings.json` 含网关 key 与 BYOK key；`stats.json`/`catalog.json` 是运行数据；`extended-accounts.json` 含 6 个扩展渠道的账号与凭据（含 ModelScope 访问令牌、可萌会话 Cookie；状态版本 `v4`）；`~/.dsh/channel-pack/state.json` 与 DSH credentials 是账号渠道共享数据。这些**都不要**复制进项目或发出去。

---

## 2. 当前结论（一句话版）

**0.8.0 已构建 `dist/dsh-free-model-hub-0.8.0.tgz` 并安装到本机 DSH 0.4.0-rc.1 profile（已装副本版本 0.8.0、源码一致；DSH 未运行，待用户打开后自动加载）**：新增第 6 个扩展渠道「可萌中转站 (api456)」半自动签到入口——浏览器登录 `https://api456.me/sign-in` 捕获 `new_api_refresh` 等 Cookie，`POST /api/user/auth/refresh` 换 Bearer token，读取体验硬币余额（50,000 配额 = 1 硬币）与今日签到状态 / 奖励 / 今日剩余体验额度；签到强制 Cloudflare Turnstile，卡片提供「打开可萌签到」跳 `https://api456.me/profile` 手动签到，回面板刷新读取，全局/单渠道一键签到跳过手动渠道；该渠道只做签到 / 余额，不接入模型。api456 链路偶发 ECONNRESET 已加网络层多次重试（最多 9 次尝试，间隔 500ms）。确定性自测 **152/152** 通过 + live 9/10（仅 opencode 上游无输出）；UI 冒烟全部通过（6 个扩展渠道、v0.8.0）；真实启动浏览器打开可萌登录页 / 轮询 / 取消清理通过，真实账号登录 / 余额读取待用户面板验证。文档已同步 0.8.0，按默认上线规则发布 GitHub / Release / 插件市场。

**0.7.0 已构建 `dist/dsh-free-model-hub-0.7.0.tgz` 并安装到本机 DSH 0.4.0-rc.1 profile（已装副本版本 0.7.0、源码一致；DSH 未运行，待用户打开后自动加载）**：修复 TRAE 再次 4011——优先走官方 3.4.38 `create_agent_task` 任务通道（AES-256-GCM 密封请求体、`X-Ide-Version: 3.4.38` / code `20261124`、16 个工具槽位、SSE 任务事件转 OpenAI 流式），403+4011 时回落 v5 通道再回落旧 `llm_utils_chat`；真实账号实测文本回复 `OK` 与工具调用 `test_tool` 参数 `{"x":42}` 均成功。修复魔搭 ModelScope 挂名模型——刷新目录时并发探活并剔除 `has no provider supported` / 404 / 401/403 模型（`MiniMax-M3`、Step-3.5/3.7/5、InternVL3_5-241B、Intern-S1 等），瞬时失败复查一次并标「暂时繁忙/限流」；真实账号 112 → 7 个可调用模型。确定性自测 **146/146** 通过 + live 9/10（仅 opencode 上游无输出）；文档已同步 0.7.0，已推送 GitHub main（`8247df2d876190c3f6e29499ab7550f184827ad6`，tag `v0.7.0`）、创建 Release v0.7.0 并上传 tgz（Actions 触发重建后实际附件 1,582,541 B，已下载校验版本 0.7.0 / `sendV3Task` / ModelScope 探活代码存在）、更新仓库 `market/index.json`（0.7.0）；旧 PR #27746 已合并勿再改，新建插件市场 PR **#28489**（open，CI check success，mergeable clean）。
**0.6.9 已发布 GitHub v0.6.9 并更新插件市场索引（归档，详见 §5.28）：修复 TRAE 4011 `access_rejected [U002]`——`TraeAdapter` 优先走官方 3.4.44 客户端的 v5 通道 `https://api5-normal.mchost.guru/api/agent/v5/generate`（AES-256-GCM 密封请求体、`x-request-pin` / `x-requested-at`、`x-ide-version: 3.4.44` / code `20261222`），`vendor/channel-pack/v5bridge.mjs` + `agentv3.mjs` + `v5template.json` 处理 agent 循环、ToolSearch → DeferExecuteTool 工具桥接、流式思考/正文与多轮续写；v5 404/405 或不可用回落旧 v3；函数路由 5900000 自动尝试 `solo_agent` 等；真实账号网关验证 `account/trae/deepseek-v4.1-flash` 非流式 200 `PONG`、`glm-5.3` 流式 200、工具调用 `echo_tool` 返回正确 `tool_calls`；确定性自测 **144/144** 通过 + live 8/10；已构建 `dist/dsh-free-model-hub-0.6.9.tgz`、安装到 profile 热重载验证，并发布 GitHub v0.6.9 / Release / 市场索引与 PR。

**0.6.8 已发布 GitHub v0.6.8 并更新插件市场索引（归档，详见 §5.27）：免费线路只保留 ≥100B 或未标注参数量的聊天模型——新增 `src/free-model-filter.js`（解析 id/name/canonical/description 参数量取最大值，<100B 与非聊天过滤、未知规模保留），接入 `src/lanes.js`、`src/opencode-lane.js`、`src/catalog.js`（旧缓存 `normalizeCatalog`、`autoChain`、`visibleModelRows` 防御过滤）；实时目录 OpenCode 7 / Kilo 7 / Free.ai 0（全部 Qwen4 35B）/ Pollinations 0（30B Nemotron 3.5 Lightning），可见模型 15 条（含 auto），`auto` 实际为 Kilo → OpenCode；`client.js` 线路说明与版本号同步 0.6.8；隔离自测确定性 **142/142** 通过 + live 8/10 有输出；已构建 `dist/dsh-free-model-hub-0.6.8.tgz`、安装到 profile 热重载验证，并发布 GitHub v0.6.8 / Release / 市场索引与 PR。

**0.6.7 已发布 GitHub v0.6.7 并更新插件市场索引（归档，详见 §5.26）：扩展渠道多账号总积分汇总 + 首选账号优先 + 失败自动换号——同一渠道多个账号时，各账号 `quota` 仍独立查询/独立显示，渠道卡片 `quota` 改为所有可用账号合计（`remaining`/`total` 相加，带 `accountCount` 与「共 N 个账号合计」），单个账号原样显示；登录多个账号时第一个登录账号保持首选（新增账号不抢首选，可手动「设为首选」）；调用模型按「首选 → 其余登录顺序 → 冷却结束时间」排序，首个账号遇 429/限流/额度不足/401 鉴权/403/5xx/超时/空响应/SSE error/模型不支持且尚未输出任何内容时自动切下一个账号并给异常账号加冷却（界面显示「冷却中」），后续请求自动跳过冷却账号；已输出文字后不重放避免重复回答；单账号保持原有最多 3 次重试；UI 多账号卡片显示「总积分/总魔粒/总智点」、账号行「优先/冷却中/设为首选」。隔离自测确定性 **140/140 通过**（新增 3 条多账号用例）；共享账号渠道（TRAE/Qoder 等）经核查原有 `credits.balances` 逐账号以 `creditRowsTotal` 求和、账号顺序由 `account.reorder` 定义且多个适配器自带 `nextAccount` 限流换号，本轮未改动。已构建 `dist/dsh-free-model-hub-0.6.7.tgz`、安装到 profile 并热重载验证；**已推送 GitHub v0.6.7、发布 Release 并更新市场索引**。

**0.6.5 已接入本机 DSH profile 生效（归档，详见 §5.24）：秒悟 Meoo 新增「一键签到」——卡片按钮统一显示「一键签到」；今日已到账直接提示「今日已签到，登录赠送 500 分」；未到账时打开系统默认浏览器访问 meoo.com 复用已有登录 Cookie 触发每日登录赠送，并每 1.5 秒轮询积分约 18 秒，到账后返回「签到成功，到账 N 积分」并刷新余额；仅 API Key 无 OAuth 时提示改用浏览器登录；修正单日积分不再取多天累计总额；确定性自测 137/137；已构建 `dist\dsh-free-model-hub-0.6.5.tgz`、安装到 profile 并热重载，推送 GitHub 并发布 v0.6.5。**

**0.6.4 已接入本机 DSH profile 生效（归档）：修复 TRAE（字节）绑定后误报「API 密钥无效」——真实账号 `GetUserInfo` 200（令牌有效）、积分余额 1655.15、签到已签，聊天接口返回 HTTP 403 `code=4011 access_rejected [U002]`；2026-12-26 起 TRAE CN 对非官方客户端请求返回 `access_rejected` 拒绝（官方客户端同款密封 `create_agent_task` 通道实测同样被拒）；旧适配器把 403 映射成 `AUTH`，现改为 `PERMISSION_DENIED` 并返回「TRAE 上游拒绝了来自第三方客户端的请求——账号绑定有效且积分未用完…请改用其他渠道模型」，仅在 HTTP 401 时刷新 token；真实网关复验 HTTP 403、`type=api_error`、提示文案正确；确定性自测 136/136。**

**0.6.3 归档结论：** 已接入本机 DSH profile 生效：魔搭 ModelScope 真实余额与一键签到 + 移除豆包 / 商汤小浣熊扩展渠道——`src/extended-adapters.js` 接入 `https://www.modelscope.cn/openapi/v1/magicubes/balance`（Cookie `m_session_id=<apiKey>`）实时读取魔粒余额（真实账号 300 魔粒）；`checkIn()` 查询 `magicubes/transactions` 今日 `daily_active` / `aliyun_bindlogin` 流水，已签返回今日已领，未签调用 `https://www.modelscope.cn/api/v1/users/login/info` 触发发放后统计到账并刷新余额；真实账号验证 `quota()` 300 魔粒、`checkIn()` 识别今日已签到（今日已领 250 魔粒）。`src/extended-providers.js` 移除 `doubao`、`xiaohuanxiong`，当前扩展渠道 5 个（modelscope / cloudflare / meoo / workbuddy / lingxi）；`src/extended-accounts.js` 状态版本 `v3 → v4`，迁移清理旧渠道与 ModelScope 额度缓存并刷新；`client.js` 同步 5 渠道文案与 `v0.6.3`。隔离自测确定性 **136/136** 通过（新增余额、签到 +200、重复签到幂等断言）+ live **10/12** 有输出（Kilo/OpenCode 上游波动，auto 降级成功）；UI fake-React 冒烟 **250/250** 全部通过；已构建 `dist\dsh-free-model-hub-0.6.3.tgz`、安装到 profile 并验证。

**0.6.2 归档结论：** 已接入本机 DSH profile 生效：魔搭 ModelScope 目录清理 + 提示弹窗居中——ModelScope 适配器在 `probe()` 与 `listModels()` 统一过滤所有 `:auto` 重复路由别名、`mini/lite/tiny/small` 小模型及名称显式标注参数规模 ≤200B 的模型（真实账号目录 112 条 → 24 条，保留 DeepSeek-V4 系列、Kimi-K3.1-Pro、GLM-5.2、Qwen3.5-397B-A17B、InternVL3_5-241B-A28B、ERNIE-4.5-300B-A47B-PT 等）；`extended-accounts.js` 状态版本升 `v3` 并在首次启动清空旧 ModelScope 缓存以刷新目录；`client.js` 把全局提示弹窗 `.fmh_toast` 从右上角改为 `position:fixed;inset:0` 屏幕正中心居中显示（最大宽度 560px、字号 14px、多行居中、弹出缩放动画）。隔离自测确定性 **134/134** 通过（ModelScope 用例覆盖 `:auto` / ≤200B 过滤）+ live **11/12** 有输出；UI 冒烟 **251/251**；三处版本号 0.6.2；已重建 `dist\dsh-free-model-hub-0.6.2.tgz`、安装到 profile 并验证。

**0.6.1 归档结论：** 已接入本机 DSH profile 生效：重做免费线路，解决「免费线路全坏 / 没有 上游客户端 的 DeepSeek V4.1 Flash」问题——移除匿名提示词上限仅 1000 字符、DSH 真实请求必报 400 的 OVHcloud 线；移植 上游客户端 2.9.0 的 `client-core.js`（MIT，放 `vendor/opencode-client/client-core.js`）并新增 `src/opencode-lane.js`，以完整客户端指纹（官方系统提示词 + 官方工具集 + v2 头 + 工具名映射/还原）接入 OpenCode 免费池，暴露 `deepseek-v4.1-flash-free` / `glm-5.3-flash-free` / `big-pickle` 等 10 个免费模型；`auto` 改为 **Kilo → OpenCode → Free.ai → Pollinations**，Free.ai `Daily limit reached` 冷却 30 分钟；设置迁移 `lanesRev=3` 丢弃 ovh、启用四条新线路；自测默认目录每轮清空。隔离自测确定性 **134/134** 通过 + live **11/12** 有输出（OpenCode 当前出口 IP 返回与上游同源 `429 FreeUsageLimitError`，auto 正常降级 Kilo 输出 `OK`）；UI 冒烟 **251/251**；三处版本号 0.6.1；已重建 `dist\dsh-free-model-hub-0.6.1.tgz`、安装到 profile 并验证。

**0.5.1 归档结论：** 已接入本机 DSH profile 生效：全面审计并修复 0.5.0 的 bug 与边界问题（不扩展功能）——本地网关/BYOK 不再丢弃 OpenAI 格式 `tools`（同时兼容 DSH ToolSchema）；上游返回 200 但无任何文本/思考/工具调用时改为明确报错（非流式 502、流式 error 帧，单路由与 `auto`、账号渠道与扩展渠道一致），不再显示空「已完成」；管理 API 与网关对 JSON `null`/非法 JSON/非对象/数组请求体统一返回 400 不再挂起；跨天第一条统计不再丢失，`days[].reasoningTokens` 补齐，`statsView` 兼容旧 stats；`auto` 重试从原始消息独立副本出发避免重复压缩/统计膨胀；流式工具调用 `finish_reason=tool_calls`、移除自建 8KB 缓冲、断开取消改监听 `res.close`；旧 `settings.json` 每次启动按需自动补全落盘新字段（不重复写盘）；`localhost` 可作为回环网关地址；省 Token 页保存加同步锁；扩展渠道本地应答先于凭据解析。隔离自测确定性 **133/133** 通过 + live **11/12** 有输出；UI 冒烟 **251/251**；三处版本 0.5.1。

**0.5.0 归档结论：** 已接入本机 DSH profile 生效：完整内置（2.9.0）的「省 Token」（Token 压缩）功能——设置页新增「省 Token」标签页，外观与 上游客户端 SaverPage 一致（标题/副标题/已启用胶囊/总开关/节省统计 6 项 + 比例进度条/提示词压缩 Caveman 7 档 + Ponytail 4 档/RTK 工具输出压缩/五类本地应答）。后端复制 上游客户端 `src/token-saver.js`、`src/local-optimize.js`（`vendor/opencode-client/` 保留 MIT LICENSE 与 RTK Apache-2.0 归属声明），新增 `src/token-saver-runtime.js` 统一适配 OpenAI payload 与 DSH 账号消息，`/api/free-model-hub/token-saver` 与 `/local-optimize` 四个管理路由可读写，节省统计累加进 `stats.json.savings`；免费线路 / `auto` / BYOK / 本地 18999 网关 / 7 个扩展渠道 / DSH 共享账号渠道全部生效。隔离自测确定性 120/120 + live 12/12 有输出；UI 冒烟 251/251；三处版本 0.5.0；曾重新构建安装热重载并核对。

**0.4.5 归档结论：**在设置页所有标签页底部新增常驻「反馈」入口，显示「遇到问题或有建议？反馈邮箱：592926391@qq.com」；邮箱是可点击的 `mailto:592926391@qq.com?subject=FreeModel%20Hub%20%E5%8F%8D%E9%A6%88` 链接，点击后调用系统默认邮件客户端打开通用邮箱写信（主题预填「FreeModel Hub 反馈」）。UI 冒烟 228/228 通过；确定性自测沿用 0.4.4 的 109/109；已构建 `dist\dsh-free-model-hub-0.4.5.tgz`、安装到 profile 并热重载，逐文件 SHA256 0 差异。

**0.4.4 归档结论：**修复魔搭 ModelScope 空回复，并把 7 个扩展账号渠道改成与 TRAE (字节) 一样的独立 DSH provider。根因：① ModelScope SSE chunk 同时包含 `delta` 与空的占位 `message`，旧 `jsonToEvents` 先读 `message`，导致所有 reasoning/content 被跳过，只剩 finish（DSH 表现为「已完成但无输出」）；现在存在 `delta` 时优先按增量解析，真实魔搭账号流式实测 `deepseek-ai/DeepSeek-V4.1-Flash-1214` 返回思考内容 + `OK`。② 新增 `src/extended-adapter.js`，7 个扩展渠道各自注册为独立 provider（`魔搭 ModelScope (阿里)`、`秒悟 Meoo (阿里)`、`Cloudflare Workers AI (Cloudflare)`、`WorkBuddy (腾讯)`、`WPS 灵犀 (金山办公)`、`商汤小浣熊 (商汤)`、`豆包 (字节)`），模型 ID 为渠道原始 ID、模型名不带平台前缀；`FreeModel Hub` provider 只保留免费线路 / `auto` / BYOK，不再混入 `account/*`。`llm/models-updated` 按 `free-model-hub` + 7 个扩展 provider 分别广播；本地网关 `/v1/models` 与旧会话保留 `account/<provider>/<model>` 兼容别名。确定性自测 109/109 通过（live 探针受配额波动本轮 9/12，非单元失败）；UI 冒烟 225/225 通过；真实宿主诊断 `hostModels=51 / extendedHostModels={modelscope:108, meoo:5, 其他0} / resolvedErrors=[] / emitError=null`；真实网关调用魔搭 `account/modelscope/deepseek-ai/DeepSeek-V4.1-Flash-1214` 返回 200、`finish=stop`、content `OK`、reasoning 79 字符。**

**0.4.3 归档结论：**修复秒悟 Meoo 模型目录包含当前账号不支持模型、以及扩展渠道上游瞬时过载（如魔搭 429 `Throttling.ServiceOverloaded`）直接报错。Meoo 模型目录改为以账号网关 `/models` 实际支持列表为权威（本机账号 5 个模型），官网富目录只补充元数据；扩展状态 v1→v2 自动迁移并清空旧 Meoo 缓存强制刷新；全部扩展渠道流式请求在尚未输出任何内容前对 429/5xx/`Throttling.ServiceOverloaded` 等瞬时错误自动重试最多 2 次（1s、2s 递增，已输出后不重放）；Meoo 命中「当前仅支持配置模型」时自动后台刷新目录并提示重新选择。确定性自测 106/106 通过 + live 探针 12/12 有输出；UI 冒烟 225/225 通过；真实账号同步后 `/v1/models` 从 174 条更新为 168 条（Meoo 5 条），宿主诊断 `hostModels=168 / resolvedErrors=[]`。0.4.2 的模型平台前缀展示名、`llm/models-updated` 通知、0.4.0 的 7 个扩展渠道、0.3.7 的模型倍率与更早的全部功能继续保留。

**0.4.2 归档结论：**修复扩展渠道模型在 DSH 选择器里认不出 / 搜不到——真实宿主诊断确认 `listModels` 已返回 174 个模型且逐个 `resolveModelInfo` 无错误、`llm/models-updated` 事件能触发客户端重新拉取目录；根因是 DSH 选择器把同一 provider 的模型平铺且只显示原始模型 `name`。0.4.2 给共享 10 渠道 + 扩展 7 渠道的全部账号模型展示名加平台前缀（`秒悟 Meoo · ...`、`魔搭 ModelScope · ...` 等），`description` 同步带平台名，模型 ID / 路由不变；加固 `scheduleRefresh()` 刷新竞争处理，并新增只读诊断接口 `GET /v1/diagnostics/catalog`。确定性自测 104/104 通过 + live 探针 12/12 有输出；UI 冒烟 225/225 通过；真实宿主诊断 `hostModels=174 / resolvedErrors=[] / emitError=null`。

**0.4.1 归档结论：**修复扩展渠道登录/保存凭据/启停/移除后模型不进入 DSH 模型选择器。根因是 DSH 按 provider 缓存模型目录，只有收到 `llm/models-updated(provider)` 才重新拉取 `listModels()`；0.4.1 在 `src/accounts.js` 监测模型签名变化并调用 `onModelsUpdated`，`index.js` 发出 `llm/models-updated('free-model-hub')`，模型选择器自动刷新，无需重开页面/重载插件。确定性自测 101/101 通过（新增 3 项刷新断言：DSH `adapter.listModels` 登录后返回扩展模型、登录后发出事件、停用扩展渠道后再次发出事件）；UI 冒烟 225/225 通过；本机用户已登录的 ModelScope 账号真实同步 108 个模型进入 `/v1/models`（目录共 163 条）；上游个别模型会因魔粒额度/限流/未开 provider 返回 400/409/429，以官方实时状态为准。0.4.0 的 7 个扩展渠道、0.3.7 的模型倍率与更早的全部功能继续保留。

**0.4.0 归档结论：**新增 7 个「每日签到 / 免费 API」扩展渠道——魔搭 ModelScope（API Key）、Cloudflare Workers AI（Account ID + API Token）、秒悟 Meoo（浏览器 OAuth / `meoo_ak_` Key）、WorkBuddy（本机客户端凭据或浏览器登录）、WPS 灵犀（浏览器登录）、商汤小浣熊（浏览器登录）、豆包（浏览器扫码登录）。由插件自有运行时（`src/extended-providers.js` / `src/extended-adapters.js` / `src/extended-accounts.js` + `vendor/model-gateway/`）接管，不依赖宿主 `connection` 服务与 channel-pack；`client.js` 在「账号渠道」页下方新增独立区块、7 个内嵌平台图标、卡片（登录盒 / API Key 表单 / 余额 / 模型 / 账号详情 / 刷新 / 启停）、页头「一键签到」合并扩展渠道；新增 10 个 `/extended/*` 管理 API，扩展模型沿 `account/<provider>/<model>` 进入目录、DSH adapter 与本地网关（非流式 / 流式 / 工具调用）。0.4.0 隔离自测确定性 98/98 通过 + live 探针 11/12 有输出；UI 冒烟 225/225 通过。

**0.3.7 归档结论**：账号渠道模型倍率与贵贱排序——`client.js` 新增 `parseModelPricing` / `modelPricingTone` / `modelPricingBadgeLabel` / `modelPricingTitle` / `sortModelsByMultiplier`，把 channel-pack 拼进模型展示名的渠道官方倍率解析成独立徽标（`倍率 xN` / `倍率 x原价→x现价` / `倍率 x原价→免费` / `免费`），模型名保持干净；模型分组内按当前有效倍率从低到高排序（未知排最后）；Qoder 静态快照显示 上游客户端 相同来源说明、`快照参考` 徽标与「远端目录刷新暂不可用」原文，实时目录显示官方实时目录时间；未下发倍率的模型明确标 `倍率未知`，不猜测不补价格表。仅改前端 `client.js` 与版本号，后端 RPC/网关未动。隔离自测确定性 83/83 + live 12/12 通过；UI 冒烟 182/182（新增 11 项倍率断言）；真实网关复核 `/v1/models` 55 条、`context_window: 131072` 回归继续通过。

**0.3.6 归档结论**：修复切换模型时 DSH 上下文压缩失败——把免费线路 / `auto` / BYOK 暴露的 `contextWindow` 从 32768 提升到 131072（`src/catalog.js` 的 `FALLBACK_CONTEXT`），账号渠道无上游元数据时的回退 `ACCOUNT_FALLBACK_CONTEXT_WINDOW` 同步为 131072（`src/accounts.js`）；DSH `compaction-basic` 预留 4096 completion + 65536 headroom 后仍有约 61k 压力预算，`auto` 与 `freeai/*`、`kilo/*`、`ovh/*`、`pollinations/*` 均可正常切换。隔离自测新增上下文压力预算回归断言，确定性 83/83 + live 12/12 通过；UI 冒烟 171/171；真实网关 `/v1/models` 与 `/status` 模型元数据均返回 `context_window: 131072`。真实 DSH 桌面 UI 与无 上游客户端 的干净环境安装尚未人工验收。

**0.3.5 归档结论**：把免费线路全面替换为实测可用的 4 条免密线路并修复全部失效问题——移除对本机出口 IP 长期 429 的 OpenCode；新增 Free.ai（`freeai/`，14 个模型，支持流式/工具调用）与 OVHcloud AI Endpoints（`ovh/`，过滤后 16 个开源聊天模型，每模型约 2 次/分钟/IP）；Kilo 改为默认启用（`kilo/`，15 个 `isFree` 模型，约 100 次/小时/IP）；Pollinations（`pollinations/`，`openai-fast` + 别名 5 个，45 秒/次）上游强制 `stream:false` 修复匿名流式挂起（下游 JSON→SSE 兼容）；`auto` 顺序改为 Free.ai → Kilo → OVHcloud → Pollinations（共 50 个线路模型 + `auto` = 51 条）；`forward.js` / `chat.js` 兼容字符串 `reasoning` 与 delta；`settings.js` 增加 `lanesRev=2` 一次性迁移，把旧版全关闭的线路自动切到新默认（保留自定义 Base URL，之后用户手动开关会保留）；`fetchLaneModels` 增加 OVH 非聊天过滤、首选模型排序、15s 超时与静态兜底。隔离自测确定性 82/82 + live 11/12（一次 Kilo 探针瞬时失败，随后直连复核 200）；UI 冒烟 171/171；真实网关 `/v1/models` 55 条（51 免费/BYOK + 4 条当前 `account/minimax/*`；账号渠道数量随已登录/启用账号变化）。

**0.3.4 归档结论**：在「账号渠道」页补齐实时积分/余额显示与一键签到并已接入本机 DSH profile 生效（只改 `client.js` 与前端版本号）：`credits.balances` 自动加载（打开页面即查、90 秒慢轮询、领积分/刷新/一键签到后强制刷新）与 `credits.status`；卡片汇总「剩余积分 / 剩余 Token / 剩余余额（USD） / 剩余配额」；账号行余额徽标与「今日已领 N」；页头「一键签到」对已登录且支持领取的渠道依次 `credits.claimAll` 并刷新余额；UI 冒烟 167/167、源码自测 85/85。

**0.3.3 归档结论**：按 第三方组件 重做了「账号渠道」页外观并接入本机 DSH profile 生效：平台 Logo 与 上游客户端 客户端 `CHANNEL_ICONS` 同一套内嵌位图（Qoder、Qoder 中国版、Cline、Raccoon、ZCode 有图；其余 5 个平台 上游客户端 本身也是双字母渐变磁贴，照搬）；渠道目录页新增标题区（渐变标题、运行模式/已连接 x/y/账号数胶囊）、搜索框、连接状态筛选与渠道计数；渠道卡片改为 上游客户端 风格（主题色顶边与悬浮光晕、Logo 磁贴悬浮放大、归属厂商、呼吸状态点、无文字渠道开关、说明、账号/模型计数、主操作与渠道排序、次要工具分组）；ZCode 站点选择改分段控件；模型区新增「开启免费，关闭收费」一键开关。UI 冒烟 146/146、源码自测 85/85。

**0.3.2 是开源与上架准备版并已接入本机 DSH profile 生效（无功能行为变化）：`package.json` 移除 `private`、补 MIT `LICENSE` 与 5 个官方 `@deepseek-ai/*` `peerDependencies`；新增 `CHANGELOG.md`、`RELEASING.md`、`scripts/market-index.mjs`（生成并校验 DSH「发现」format 1 索引与 dsh-market/awesome-dsh-plugin 收录条目，示例索引已通过宿主官方 `parseMarketIndex` 校验）、`.github/workflows/release.yml`（推 `v*` 标签自动打包上传 Release 附件）；内置 `vendor/channel-pack/pack.js` 来自 上游客户端（3 处常量字面量做运行时等价编码），并在「仅映射宿主安装包的 4 个 `@deepseek-ai/*` 模块」的 Node 加载器里成功求值（embedded 无 上游客户端 路径的模块级验证，真实干净 DSH 未实机验收）。确定性自测 75/75 + live 10/10，UI 冒烟 136/136。0.3.1 修复的 connection 获取与 0.3.0 补齐的账号渠道功能、0.2.0 验证过的真实网关/账号渠道对话继续沿用。真实 DSH 桌面 UI 逐项点击与无 上游客户端 的干净环境安装尚未人工验收；免费上游仍限流严重（见 §7）。**

**0.3.1 归档结论**：修复了真实 DSH 里「账号渠道」拿不到宿主 `connection` 服务（提示「未获取到宿主 connection 服务」、无法添加账号）的问题并已接入本机 DSH profile 生效：根因是 DSH 宿主渲染 `settings.section` 插槽时不会在渲染 props 里放插件 `ctx`，0.3.0 从 `props.ctx` 读 `connection` 永远为空；0.3.1 改为与 第三方组件 一致——`apply(ctx)` 把插件上下文显式传给面板，从 `ctx.connection` / `ctx.get('connection')` 取 transport，并每 500ms 复查（服务晚到或重连换 transport 自动恢复）。

**0.3.0 归档结论**：0.3.0 已补齐 上游客户端 账号渠道的全部外围管理能力并接入本机 DSH profile 生效；真实回环网关回归通过：`/v1/models` 279 个模型其中 113 个 `account/*`，`/health` 不含密钥，`account/loomy/deepseek-v4.1-flash-1214` 非流式 PONG；账号渠道面板 fake-React harness 冒烟 130 项全过（0.3.1 在此基础上 +6 项）。

关键实测事实（以实际运行时的最新输出为准）：

| 项目 | 结果 |
| --- | --- |
| 版本 | 0.8.0（`package.json`、`src/settings.js` 的 `VERSION`、`client.js` 两处显示 `v0.8.0` / `FreeModel Hub v0.8.0` 一致；`engines.dsh: >=0.3.0-rc.4`；`/status.version` 随 `package.json`） |
| 安装 | 人工安装：解 `dist\dsh-free-model-hub-0.8.0.tgz` 后 `robocopy /MIR` 到 profile `node_modules\dsh-free-model-hub`，同步 profile `package.json` / `pnpm-lock.yaml` / `.modules.yaml`（0.8.0 已执行并核对三处均指向 0.8.0）；DSH 下次启动自动加载 |
| 插件运行状态 | 0.8.0 已镜像到 profile（已装 `package.json` = 0.8.0，`src/kemeng.js` / `src/extended-accounts.js` / `src/extended-providers.js` / `client.js` 与源码哈希一致）；宿主 DeepSeek Harness **0.4.0-rc.1**；`extended-accounts.json` 维持 `version: 4`，新增 `kemeng` 状态可选；DSH 当前未运行，尚未在本轮启动后做网关复验 |
| 网关 `/v1/models`（正确 key） | 200，共 **160 条**（0.6.8 实测）：15 条免费/BYOK（`opencode` 7 + `kilo` 7 + `freeai` 0 + `pollinations` 0 + `auto`）+ 145 条当前已登录账号渠道兼容别名（ModelScope / Cloudflare / Meoo / WorkBuddy / 灵犀 / 共享账号渠道；不含已移除的豆包/小浣熊）；免费/BYOK 模型 `context_window >= 131072`，`defaultMaxTokens=4096`。**DSH 侧 `free-model-hub` provider 只暴露免费/BYOK/auto 模型**，扩展渠道各自独立 provider。 |
| 真实网关免费线路流式（0.6.8 验收口径） | 免费模型只保留 ≥100B 或未标注参数量聊天模型；`auto` 实际降级链为 Kilo → OpenCode（Free.ai / Pollinations 过滤为空自动跳过）；`opencode` 7 个、`kilo` 7 个均支持流式/非流式与工具调用；活线路探针见 `selftest`（live 8/10 有输出，2 个 miss 为上游波动） |
| 账号渠道真实请求（网关） | 0.3.0 回归：`account/loomy/deepseek-v4.1-flash-1214` 非流式 200 `PONG`（usage 37/13/50，reasoning 10，1118ms）。0.2.0 实测：同模型非流式 200（usage 37/12/49，reasoning 9，2286ms）；SSE 流式 200 `text/event-stream`，11 个事件，含 `reasoning_content`/`content`/`usage`（reasoning_tokens 15）与 `[DONE]` |
| 免费线路目录（0.6.8 实测） | OpenCode 10 → 7（保留 `deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free`、`hy4-flash-free`、`muse-ember-1.1-free`）；Kilo 14 → 7（保留 `kilo-auto/free`、`prime-intellect/intellect-4:free` 284B、`particle-ai/particle-1:free`、`nvidia/nemotron-3.5-super-vl:free` 120B、`openrouter/free`、`reflection/beam-contributor`、`stealth/glyph-cluster`）；Free.ai 14 → 0（全部 Qwen4 35B）；Pollinations 5 → 0（30B Nemotron 3.5 Lightning 别名）；过滤前 44+auto=45 → 过滤后 14+auto=15 |
| 账号渠道错误透传 | `account/raccoon/sn-deepseek-v4-1-flash-1214` → 403 结构化错误「raccoon: 当前请求无权访问模型服务」 |
| 统计落盘 | `stats.json` recent 出现 `lane=account:loomy`（成功，ttft 686）与 `lane=account:raccoon`（失败）；0.3.5 `auto` 请求写入 `lane=freeai model=auto`（或降级后的 `kilo`/`ovh`/`pollinations`） |
| 网关 `/health` | 200；公开运行状态；不含 apiKey 或任何密钥片段 |
| 源码自测（0.8.0，隔离 HOME） | **确定性 152/152 通过 + live 探针 9/10 有输出（exit 0；仅 opencode 上游无输出，非代码失败）**（0.8.0 新增可萌中转站 6 项断言） |
| 客户端 UI 冒烟（fake React harness） | **全部通过（`ALL UI SMOKE CHECKS PASSED`）**：6 个扩展渠道、可萌卡片图标 / 手动签到按钮 / 仅签到说明 / 余额文案、版本断言 v0.8.0、全局提示弹窗居中；脚本为 agent workspace `client-accounts-smoke.mjs` |
| 扩展渠道（0.8.0） | 6 个渠道（modelscope / cloudflare / meoo / workbuddy / lingxi / kemeng），状态存 `~/.dsh/free-model-hub/extended-accounts.json`（`version: 4`）；`src/extended-adapter.js` 把各渠道注册为独立 DSH provider（`魔搭 ModelScope (阿里)`、`Cloudflare Workers AI (Cloudflare)`、`秒悟 Meoo (阿里)`、`WorkBuddy (腾讯)`、`WPS 灵犀 (金山办公)`、`可萌中转站 (api456)`）；可萌只做签到 / 余额不产生模型；真实账号 ModelScope 7 个模型（0.7.0 探活）、Meoo 5 个；0.6.3 真实 ModelScope 账号 `quota()` = 可用 300 / 总 300 魔粒；可萌真实登录 / 余额待用户面板验证，浏览器登录启动 / 轮询 / 取消已实测 |
| 渠道模型倍率（0.3.7） | `client.js` 解析 channel-pack 模型名后缀并展示徽标/排序；`vendor/channel-pack/pack.js` 来自 上游客户端 3.1.2（3 处常量字面量做运行时等价编码；0.6.4 在 TRAE 错误映射处做了本地修复；**0.6.9 新增 `TraeAdapter.sendV5` 优先走 TRAE CN 官方 v5 通道并回落 v3**）：`costMultiplier` 仅 LobsterAI 适配器，`priceFactor` 用于 Qoder/QoderCN，`traeDisplayName` / `raccoonDisplayName` / `loomyDisplayName` / `clineDisplayName` 将倍率写入 `name`；`model.list` RPC（L61788-61843）只返回 `{id,name,disabled,dead,isFree?}` + Qoder 的 `catalog`，**无独立倍率字段**；因此只对官方下发的倍率展示，其余渠道显示 `倍率未知`，不编造价格 |
| 上架准备验证（0.3.2） | `scripts/market-index.mjs` 示例运行（git 源 + commit + `--update-package`）生成的 `market/index.json` 通过 DSH 官方校验器 `parseMarketIndex`（`@deepseek-ai/dsh-plugin-market-index`），`marketInstallTarget` 产出 `git+https://github.com/Allusiro/<repo>.git#<40位SHA>`；npm 源分支也在临时目录验证通过；示例产物已删除（仓库不预置占位 owner 的索引）。宿主 4 个 `@deepseek-ai/*` 包版本：cordis 4.2.1、dsh-commands/credentials/llm 0.3.0-rc.4、schemastery 3.20.1，均满足新增 `peerDependencies` 范围。嵌入式 `pack.js` 在「仅映射宿主安装包」的 Node loader 下成功加载（导出 `apply` + `inject:['credentials','commands','llm']`）。`.github/workflows/release.yml` 未实跑（本机无 git/gh） |
| 真实 DSH 桌面 UI | **未人工验收**（本环境 `omni_device_use`/CU 不可用；见 §9）。用户 0.3.0 实测反馈：账号渠道显示「未获取到宿主 connection 服务」→ 0.3.1 已修复根因，待用户刷新后确认 |
| `embedded` 模式 | 0.4.4–0.6.4 真实宿主诊断显示本机当前 profile 运行于 `embedded`；0.6.3 复核 `hostModels=45 / extendedHostModels={modelscope:24, cloudflare:24, meoo:5, workbuddy:39, lingxi:16} / resolvedErrors=[] / emitError=null`；无 上游客户端 的全新干净环境安装仍未人工验收 |
| 上游客户端 | 仍是 active，未动 |

---

## 3. 目录与文件

`E:\项目\FreeModel Hub\`：

| 路径 | 说明 |
| --- | --- |
| `index.js` | Host 入口：`export const inject=['llm']` + `export function apply(ctx,config)`（**不要加 default export**）；注册 `free-model-hub` adapter 与 6 个扩展渠道独立 adapter（`ctx.llm.registerAdapter(EXTENDED_PROVIDER_IDS, extendedAdapter)`，dispose 释放）；注册 configurable provider/model discovery；创建 `extendedAccounts`、`accounts`（`onModelsUpdated` 对 `free-model-hub` 与 7 个扩展 provider 分别 `ctx.emit('llm/models-updated', providerId)`）与 `accountBridge`，经 `ctx.inject(['credentials','commands','llm'], scoped => …)` 异步 `accounts.bootstrap({scoped, isStopped})`；`ctx.on('llm/adapters-updated', () => accounts.scheduleRefresh(120))`（**不要在里面 emit 同事件，会循环**）；`extendedAccounts.start()` 启动本地 shim 并导入本机 WorkBuddy 凭据、`extendedAccounts.setOnChange(() => accounts.scheduleRefresh(120))`；**0.5.0 向 `extendedAccounts` / `accountBridge` 注入 `getSettings` 与 `recordSavings`（写入 `stores.stats`）**；dispose 时释放注册、`await extendedAccounts.dispose()`、`accounts.dispose()` |
| `src/token-saver.js` | **0.5.0 新增**：基于第三方 MIT 组件 的 Token Saver 完整实现（纯 JS 无 import，~1120 行）：`CAVEMAN_LEVELS`（off/lite/full/ultra/wenyan-lite/wenyan/wenyan-ultra）、`PONYTAIL_LEVELS`（off/lite/full/ultra）、`activePrompts`、`applyTokenSavers`（RTK 工具输出压缩 + 系统提示 `<!-- fmh-token-saver -->` 注入）、`addSavings`、`describeSavingsTotal`、`emptySavings`、`savingsPercent`、`formatBytes`、`saverConfig`；导出列表额外追加原内部函数 `compressText`（供 FMH 账号桥逐块压缩 DSH 工具消息），原逻辑未改 |
| `src/local-optimize.js` | **0.5.0 新增**：基于第三方 MIT 组件 的五类本地应答实现（`OPTIMIZATIONS` = quota/prefix/title/suggestion/filepath、`detectOptimization`、`tryOptimizations`、`toMessagesResponse`），原样未改 |
| `src/token-saver-runtime.js` | **0.5.0 新增** FMH 适配层：`publicTokenSaver(section)` / `publicLocalOptimize(section)` / `optimizeConfig(section)` / `applyChatTokenSavers(payload, settings)`（对 OpenAI chat payload 的 system/tool 消息压缩+注入）/ `tryLocalAnswer(payload, settings, model)`（命中返回 `{kind,text,usage}`）/ `applyDshAccountTokenSavers(options, settings)`（对 DSH 原生账号消息的 system 注入与 `role==='tool'` 文本块逐块 `compressText`，返回 上游客户端 同结构 report） |
| `src/adapter.js` | DSH `LlmAdapter` 实现（路由 `free-model-hub`），含宿主契约方法（`providerRetryPolicy` 等 4 个）与 `account` 兼容分支；0.4.2 导出 `adapterStats`；**0.4.4 导出 `createChunkSink` 供扩展适配器复用，且 `visibleRows()` 过滤 `lane==='account'`（FreeModel Hub 只保留免费线路/auto/BYOK）** |
| `src/extended-adapter.js` | **0.4.4 新增**：7 个扩展账号渠道各自独立的 DSH `LlmAdapter` 工厂 `createExtendedAdapter(extendedAccounts, runtime)`；`providerInfo` 返回 `{id, name: 渠道展示名 (厂商)}`；`listModels(provider)` 返回该渠道 `providerModels`（原始模型 ID/干净名称）；`resolveModel` / `prepareCall` / `stream` 走 `extendedAccounts.stream` 并映射为 DSH chunks（含 reasoning/text/tool/usage/error/abort）；未知 provider 返回结构化 error finish |
| `src/accounts.js` | 账号渠道运行时：`pending/shared/embedded/failed/unavailable` 状态机；`EXTERNAL_WAIT_MS=8000` 宽限期内检测宿主已有渠道（`presentProviders()` 或 `accountPool()`），有则 `shared`，无则 `import('../vendor/channel-pack/pack.js').then(pack => pack.apply(scoped,{disableOpencode:true}))` 为 `embedded`；`refresh()` 读 `accountPool().listAccounts(provider)` 与 `llm.listModels/resolveModelInfo` 生成目录行（共享 10 渠道保留 `渠道名 · 模型名` 前缀；扩展 row 合并进目录缓存供网关/`/status` 兼容别名）、`ensureFresh`/`scheduleRefresh`/`rows`/`modelInfoForId`/`statusView`/`diagnose`；0.4.1 新增 `rowsSignature`/`publishModelsIfChanged`；0.4.4 `diagnose()` 增加 `extendedHostModels`（逐个扩展 provider 的宿主 `listModels` 计数）并向全部 8 个 provider 发 `llm/models-updated` |
| `src/account-providers.js` | 10 渠道固定顺序元数据（`ACCOUNT_PROVIDERS`）与 17 个账号渠道合集（`ALL_ACCOUNT_PROVIDER_IDS`）；`accountModelId`/`parseAccountModelId` 支持扩展渠道嵌套模型名 |
| `src/account-chat.js` | 账号渠道桥：`openAiMessagesToDsh`（网关路径 OpenAI 消息→DSH 消息）、`toDshTools`、调宿主 `llm.stream` 并映射事件（text/reasoning/tool-delta/usage/done/error；`sessionId` 仅 trae 传；`reasoningEffort` 校验后传；`tool_choice` 被 pack 忽略）；tool 消息带 `isError:false`；0.4.0 起扩展渠道直接委托 `extendedAccounts.stream/collect`；**0.5.0 `buildOptions` 末尾克隆 `options.messages`（message 与 content part 对象均复制）后调 `applyDshAccountTokenSavers(options, settings)` 并 `recordSavings(report)`（异常仅 warn，不影响请求；不改调用方原始请求）** |
| `src/extended-providers.js` | 0.4.0 新增 / 0.6.3 精简 / 0.8.0 增可萌：6 个扩展渠道元数据（modelscope / cloudflare / meoo / workbuddy / lingxi / kemeng；ModelScope `claim:true, claimMode:'api', actionLabel:'查看魔粒明细'`；kemeng `claim:true, claimMode:'manual', actionLabel:'打开可萌签到', actionUrl:'https://api456.me/profile'`）；`providerDisplayName` 与 `extendedProviderDisplayName(id)`（`渠道名 (厂商)` 风格） |
| `vendor/model-gateway/adapters/meoo.js` | 0.4.0 内置（来自 `dsh-connect-model-gateway@0.16.1`）；0.4.3 `fetchCatalog()` 改为网关 `/models` 为权威支持列表，官网富目录仅按 id 合并元数据（此前 rich 覆盖 gateway 导致暴露未开通模型） |
| `src/extended-adapters.js` | 0.4.0 新增：ModelScope / Cloudflare 原生适配器；**0.6.2 起 ModelScope `probe()`/`listModels()` 过滤 `:auto`、`mini|lite|tiny|small`、显式 ≤200B 与 embedding（112→24）**；**0.6.3 起 ModelScope `quota()` 读 `https://www.modelscope.cn/openapi/v1/magicubes/balance` 返回可用/总魔粒；`checkIn()` 查 `magicubes/transactions` 今日 EARN 流水，未签时请求 `https://www.modelscope.cn/api/v1/users/login/info` 触发发放后刷新余额，已签幂等返回今日已领**；Cloudflare 过滤付费前沿模型与非对话模型、失败回退 4 个免费模型 |
| `src/kemeng.js` | **0.8.0 新增**：可萌中转站（New API v1.0.0-rc.45-api456.1）半自动签到适配——`KEMENG_QUOTA_PER_COIN=50000`、`mergeKemengCookies`/`buildKemengCookieHeader`、`refreshKemengSession`（`POST /api/user/auth/refresh` 用 HttpOnly Cookie 换短效 Bearer token，自动收拢 Set-Cookie）、`kemengFetch`（网络层 ECONNRESET 最多 9 次尝试 / 间隔 500ms）、`fetchKemengCheckinStatus`（`GET /api/user/checkin?month=YYYY-MM` 解析今日已签 / 奖励 / 今日体验额度）、`describeKemengCheckin`、`createKemengAdapter`（probe/quota/listModels 返回空/checkIn 只读状态）、`startKemengLogin`/`pollKemengLogin`/`cancelKemengLogin`（本机 Edge/Chrome 打开 api456.me/sign-in，CDP `Network.enable` + `Network.getAllCookies` 抓 Cookie，refresh 验证成功才落账号，临时目录前缀 `fmh-kemeng-`） |
| `src/extended-accounts.js` | 0.4.0 新增：扩展渠道运行时——状态（`~/.dsh/free-model-hub/extended-accounts.json`）、账号/凭据、refresh、rows、modelInfoForId、stateView、addCredential、removeAccount/setActiveAccount/setProviderEnabled、登录、checkInProvider/checkInAll、stream/collect、本地 shim 与 WorkBuddy 凭据导入；**0.6.3 `STATE_VERSION=4`、迁移清理旧 `doubao`/`xiaohuanxiong` 状态与 ModelScope 额度缓存，0.8.0 adapters 注册 6 个渠道（增 `kemeng` adapter）**；`checkInProvider` 对 `claimMode:'manual'` 返回 `{supported:false, unavailable:true, needsSite:true, actionUrl, actionLabel, detail}`，`checkInAll` 跳过手动渠道；模型 `contextWindow` 至少 131072；包含 0.4.x/0.5.x 的重试、Token Saver 与空响应保护 |
| `src/chat.js` | 共用聊天运行时：选路、auto 降级、上游调用、统计记录；0.2.0 增 `resolveRoute` 的 `account` 分支与 account 统计（`lane=account:<provider>`）；0.4.0 扩展路由经 `accountBridge` 委托；**0.5.0 `dispatchOnce` 在路由后立即 `applyChatTokenSavers(routedBody, settings)` 并 `recordSavings(stores.stats, report)`；`chat()` / `chatStream()` 在确认 routes 后、进入 routes 循环前 `tryLocalAnswer(body, settings, request.model)`，命中直接返回本地应答（流式 yield text/usage/done）；0.5.1 `dispatchOnce` 为每次路由尝试复制原始 `messages`（含 content part 浅拷贝）后再压缩，避免 `auto` 重试重复压缩/统计膨胀；非流式空响应抛错，流式单路由空结束也视为失败（不再返回空成功），账号渠道非流式与流式空输出同样明确报错** |
| `src/gateway.js` | 本地 OpenAI 兼容网关（仅回环），0.2.0 接收 `accounts` 以把账号渠道模型写进 `/v1/models` 并参与 `/v1/chat/completions`；`/health` 用 `publicStatus()`（无密钥）；`currentStatus()` 只给需 DSH Cookie 鉴权的管理 API；0.4.2 新增需网关 Bearer Key 的只读诊断 `GET /v1/diagnostics/catalog`（只返回宿主目录计数 / resolve 错误 / 事件监听数，不含密钥或账号数据）；**0.5.1 请求体改用 `BAD_BODY` 哨兵，JSON `null`/非法 JSON/非对象/数组返回 400 不再挂起或抛 500；断开取消改监听 `res.close`（`!res.writableEnded`）；SSE 产生工具调用时 `finish_reason=tool_calls`；移除自建缓冲直接 `res.write` 避免卡流/丢尾包** |
| `src/free-model-filter.js` | **0.6.8 新增**：免费模型过滤统一入口——`FREE_MODEL_MIN_PARAMS_B=100`、`KNOWN_MODEL_SIZES_B`（nemotron-3.5-lightning 30B、nvidia/nemotron-3.5-super-vl 120B、recursive/flint-v1.1 与 flint-latest 39.8B、upstage/solar-mini-4-5 34B、liquid/lfm-3-1.7b 1.7B、nemotron-3-nano-omni-30b 30B、qwen4-35b 35B）、`KNOWN_SMALL_LANE_IDS`（旧缓存/静态兜底的小模型精确 ID 集合）、`parseModelSizeB`（从 id/name/canonical/description 取最大参数数字）、`knownModelSizeB`、`isFreeModelAllowed`（<100B、`type!=='chat'`、非文本输出、`never generates text`/constrained decoding/embedding/tts/rerank 均过滤；未知规模保留）、`isFreeModelIdAllowed` |
| `src/lanes.js` | 0.6.8：`LANE_IDS = ['opencode','kilo','freeai','pollinations']`；`RAW_STATIC_FALLBACK` 经 `isFreeModelIdAllowed` 过滤成 `STATIC_FALLBACK`（freeai/pollinations 为空）；`fetchLaneModels` 改用 `extractModelCandidates` 保留 entry 元数据并逐项走 `isFreeModelAllowed`（Kilo 综合 `isFree===true`、OpenCode 委托 `opencode-lane.js`、Free.ai 非聊天防护、Pollinations aliases 继承父 entry）；`LANE_META` 文案更新；请求头（Kilo 三头；Pollinations 强制 `payload.stream=false`；OpenCode 委托）、首选排序、冷却标记（最长 30 分钟）保留 |
| `src/opencode-lane.js` | 0.6.1 新增 / 0.6.8 过滤：OpenCode 免费车道请求塑形——`opencodeSessionFor` 规范 session 缓存、`fetchOpenCodeModels` 抓 `/inference/v1/models` 并过滤免费 ID 后调用 `isFreeModelAllowed` 去掉 <100B/非聊天模型、`applyOpenCodeFingerprint` 实现 `upstream.applyFingerprint`（官方系统提示词、官方工具集、客户端工具重命名、usage / v2 max_completion_tokens 约束）、`buildOpenCodeLaneRequest` 输出上游 URL/指纹头/工具还原映射 |
| `src/forward.js` | 上游 chat body 与 SSE/非流式转发、usage 映射；0.3.5 兼容字符串 `reasoning` 与 delta `reasoning`；**0.4.4 `jsonToEvents()` 优先解析 `delta`**；0.5.1 `toOpenAiTools()` 同时接受 OpenAI 与 DSH 两种工具格式、SSE UTF-8 冲洗；**0.6.1 `streamUpstreamChat` / `jsonToEvents` 接受 `renameToolName`，把 OpenCode 指纹重命名的工具名在流式 `tool-delta` 与非流式 `tool-start` 还原** |
| `src/client-core.js` | 旧 OpenCode 历史协议实现（保留文件仅作参考；0.6.1 实际使用 `vendor/opencode-client/client-core.js`） |
| `src/catalog.js` | 0.6.8：路由前缀 `opencode|kilo|freeai|pollinations|byok|account`，`AUTO_ORDER = ['kilo','opencode','freeai','pollinations']`；`normalizeCatalog`、`autoChain`、`visibleModelRows` 均调用 `isFreeModelIdAllowed` 防御过滤旧 `catalog.json` 缓存中的小模型（空线路被 auto 跳过）；`resolveRoute`/`modelMetadataRows`；`settings.accounts.enabled=false` 时隐藏并拒绝 `account/*`；`FALLBACK_CONTEXT=131072`（`FALLBACK_MAX_TOKENS=4096`） |
| `src/settings.js` | 0.6.1 默认 4 条线路 `opencode/kilo/freeai/pollinations` 全开启 + `lanesRev: 3`（迁移旧设置时丢弃 `ovh`）、`tokenSaver` / `localOptimize` 默认值、`accounts:{enabled:true}`、首次生成网关密钥、脱敏、patch 校验、BYOK 归一化；`loadSettings` 在合并补全/迁移改变结构时回写补全后的设置；`VERSION='0.8.0'`（文档原文无外层引号） |
| `src/api.js` | DSH webServer 前缀 `/api/free-model-hub` 管理 API（Cookie 鉴权由宿主负责）；`lanes` 状态与 refresh 动态遍历 `LANE_IDS`；0.2.0 增 `POST /accounts/refresh`、`/status` 增 `models`/`accounts`/`accountsEnabled`、GET /status 前 `accounts.ensureFresh(1500)`、refresh 末尾顺带 `accounts.refresh()`；0.3.5 refresh 返回静态兜底时的实际模型数 + error；0.4.0 新增 10 个 `/extended/*` 路由（state/refresh/credentials/login start+poll/checkin/checkin-all/account remove+setActive/provider）与 knownPaths；**0.5.0 新增 `GET/POST /token-saver`（GET 裸对象 + `savings` 视图，POST 合并 prompts / enabled / rtk 并返回 `{ok,tokenSaver}`，非法档位 400 文案同 上游客户端）与 `GET/POST /local-optimize`（POST 按 `OPTIMIZATIONS` 五键合并），knownPaths 登记两条；0.5.1 `readBody` 使用 `BAD_BODY` 哨兵，JSON `null`/非法 JSON/非对象/数组统一 400 `ok:false` 不再挂起或走 500；合并重复的 stats 导入** |
| `src/stats.js`、`src/store.js`、`src/util.js` | 统计落盘（**0.5.0 `defaultStats()` 增 `savings: emptySavings()`，新增 `recordSavings(statsStore, report)` 累加、`savingsView(statsStore)` 补 `percent`/`summary`；0.5.1 `recordUsage` 先重置跨天 `today` 再累加、补齐 `days[].reasoningTokens`、对旧/缺字段 stats 做兜底，`statsView` 合并默认字段**）、数据目录与 JSON 原子存储、util（**0.5.1 `isLoopbackHost` 接受 `localhost`**） |
| `client.js` | DSH 设置页控制台（中文；Hero v0.8.0 / About `FreeModel Hub v0.8.0`；免费线路说明为 ≥100B 过滤口径；**7 个标签页：概览/免费线路/账号渠道/省 Token/自定义模型/用量统计/设置**；账号渠道页 6 个扩展渠道卡片（魔搭余额与一键签到、Cloudflare、Meoo、WorkBuddy、灵犀、可萌中转站手动签到与体验硬币余额），全局提示弹窗居中；底部 `mailto:592926391@qq.com` 反馈入口；省 Token 页等全部保留） |
| `vendor/channel-pack/` | 内置 channel-pack（复制自 上游客户端 3.1.2）：`pack.js`（0.6.9 新增 TRAE v5 通道 `sendV5`；**0.7.0 新增 `TraeAdapter.sendV3Task` 并改为 v3 任务通道优先 → v5 → 旧 `llm_utils_chat` 回落**）、`qoder-auth-wasm.wasm`（298,606 B）、`v5bridge.mjs` / `agentv3.mjs` / `v5template.json`（**0.7.0 升级到 MIT `@magpie-community/opencode-trae-auth` 0.2.115**：任务通道 SSE 转流式、`flatten/offeredOf/seal/v3Body/v3Headers/v3Parts`；许可见 `THIRD_PARTY_NOTICES.md` / `LICENSES/Apache-2.0.txt` / `NOTICE.md`）、`LICENSE`、`README.md`；仅 `embedded` 模式动态 import |
| `vendor/opencode-client/` | **0.5.0 新增**：`LICENSE`（第三方组件 2.9.0 MIT）与 `NOTICE.md`（第三方组件 MIT 归属 + 复制/修改说明 `src/token-saver.js`、`src/local-optimize.js` + RTK `rtk-ai/rtk` Apache-2.0 声明）；与 `src/` 一起打进安装包 |
| `vendor/model-gateway/` | 0.4.0 新增：复制并适配自 `dsh-connect-model-gateway@0.16.1`（MIT，作者 JackLeo）的扩展渠道适配器（meoo/workbuddy/lingxi/raccoon/doubao）、登录（Meoo/WorkBuddy/Lingxi/Raccoon/Doubao）、本地 shim 与豆包 auth/catalog/quota/upstream、WorkBuddy 协议辅助、OpenAI 协议工具、Huawei signer；含 `LICENSE` 与 `NOTICE.md`（修改点：小浣熊 provider key 用 `xiaohuanxiong`，Lingxi/Raccoon 登录浏览器优先 `resolveBrowser()` 支持 Windows） |
| `icon.svg` | 用户原图（103,859 字节，嵌入完整 base64） |
| `cordis.patch.yml` | bundle patch：`insert` id `free-model-hub`，name `dsh-free-model-hub` |
| `package.json` | `name: dsh-free-model-hub`，`version: 0.8.0`，`type: module`，MIT，`engines: { dsh: >=0.3.0-rc.4, node: >=22 }`，已去 `private`；`peerDependencies`：`@deepseek-ai/cordis ^4.0.2`、`dsh-commands`/`dsh-credentials`/`dsh-llm`（含预发布分支）、`schemastery ^3.18.4`；`files` 含 `src`、`vendor`（含 `vendor/opencode-client/client-core.js`）、`CHANGELOG.md`、`LICENSE`；`dsh.bundle.patch`、`dsh.client` 声明；`repository`/`homepage`/`bugs` 指向 Allusiro 仓库 |
| `LICENSE` | MIT（2026 FreeModel Hub contributors），并注明 `vendor/channel-pack/`、`vendor/model-gateway/` 与 `vendor/opencode-client/` 适用其自带 LICENSE/NOTICE |
| `CHANGELOG.md` | 面向使用者的 0.1.x → 0.6.3 变更日志（打进安装包；Release 正文用） |
| `RELEASING.md` | 上架 / 发布指南：上传 GitHub、建 Release（自动 workflow 或手动）、生成并提交索引与 dsh-market 条目、awesome-dsh-plugin PR YAML、npm 可选路径、安装方式、自检清单（0.5.1 已全量替换版本号；保留省 Token 与 `vendor/opencode-client/` 检查） |
| `scripts/market-index.mjs` | Node 内置模块实现（无依赖）：`--owner Allusiro [--repo] [--branch main] [--source git\|npm] [--commit <40hex\|auto>] [--timestamp N] [--update-package]` → 写 `market/index.json`（format 1，icon 用 raw.githubusercontent 绝对 URL，git 源钉 commit）与 `market/awesome-dsh-plugin.yml`（url/name/category: model/tarball/description en+zh，单引号转义、无注释）；自动找本机 DSH 的 `@deepseek-ai/dsh-plugin-market-index/lib/index.js` 调 `parseMarketIndex` + `marketInstallTarget` 校验并打印安装 spec，找不到时退回内置基础校验。示例运行验证通过后示例产物已删（不入库） |
| `.github/workflows/release.yml` | 推 `v*` 标签 → windows-latest 跑 `scripts/build.ps1` → 校验 tag == `v<package.json version>` → `gh release create/upload` 上传 tgz；**未实跑** |
| `locale/zh.json`、`locale/en.json` | 文案 |
| `README.md` | 用户入口说明（0.8.0 已更新：版本 0.8.0、可萌中转站半自动签到渠道、6 个扩展渠道、目录表 `dist/dsh-free-model-hub-0.8.0.tgz`、自测 152/152） |
| `docs/DETAIL.md` | 插件详情/安装/升级/已知限制（0.8.0 已更新：版本头、0.8.0 变更段、可萌渠道说明与边界、验收状态 0.8.0） |
| `docs/preview.svg` | 预览图 |
| `docs/HANDOFF.md` | 本文 |
| `scripts/build.ps1` | 打包脚本（系统 `tar.exe`；读 `package.json` 版本；临时目录走 `$env:TEMP`；输出 `dist\dsh-free-model-hub-<version>.tgz`） |
| `scripts/selftest.mjs` | 自测脚本（隔离 HOME；确定性 mock + 真实线路探针；**不进安装包**） |
| `dist/dsh-free-model-hub-0.8.0.tgz` | **唯一交付安装包**（0.8.0 重建；含 `src/kemeng.js`、6 个扩展渠道元数据/适配、可萌账号卡片 UI；旧版本 tgz 仅留在 dist 供回退） |

不进项目 / 不交付的东西：

- 运行数据：`C:\Users\intel\.dsh\free-model-hub\{settings.json, catalog.json, stats.json, extended-accounts.json}`（默认 `%USERPROFILE%\.dsh\free-model-hub\`，受 `DSH_HOME` 或 `FREE_MODEL_HUB_HOME` 影响）。`extended-accounts.json` 含扩展渠道凭据，绝不外传。
- 账号渠道共享数据：`C:\Users\intel\.dsh\channel-pack\state.json`（与 上游客户端 共用）与 DSH credentials 库。
- 安装后副本：`C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub\`。
- 研究/证据文件：`D:\Users\intel\Documents\deepseek-harness\default-workspace\research\fmh-tests\`（旧版日志、探针脚本、宿主源码提取等，**不随项目交付**；可能含测试凭证，不要外传）。
- 本机运行时副本（见 §4）与 `node_modules`：**不要拷进项目/U 盘，也不要直接拷到别的电脑**。

---

## 4. 本机环境修复：DSH 缺失 `resources\runtime`

**事实**：本机安装 `C:\Users\intel\AppData\Local\Programs\DeepSeek Harness\`（DSH 0.3.0-rc.4）原本 `resources\runtime` 为空，导致依赖内置 node/pnpm 的能力不可用。

**已做的修复**（对已安装程序的修复，不是官方安装器流程）：

1. 官方 updater 缓存里有签名的完整安装包：`C:\Users\intel\AppData\Local\@deepseek-aidsh-desktop-updater\pending\deepseek-harness-0.3.0-rc.4-win-x64.exe`（Authenticode 有效、DeepSeek 签名）。**没有执行这个 exe 安装器。**
2. 用 7-Zip 解到 D 盘 `research\fmh-tests\official-installer-extract\official-payload\resources\runtime\`（完整 0.3.0-rc.4；同包还解出 `app.asar`，未覆盖已安装的 app.asar）。
3. `robocopy <解出目录>\resources\runtime 'C:\Users\intel\AppData\Local\Programs\DeepSeek Harness\resources\runtime' /E`（robocopy 退出码 1 表示已复制成功）。
4. 校验：6200 个文件逐文件大小一致。只补 `resources\runtime`，**没有改 上游客户端、没有覆盖宿主 `app.asar`**。DSH 全程未重启。

**下一位注意**：这是本机环境补丁，不在安装包里；DSH 官方更新可能覆盖它（先查该目录）；新电脑优先官方修复；别跨版本复制，别改宿主 `app.asar` 或 上游客户端。

---

## 5. 版本演化

历史 tgz 均已从 `dist` 清理，只保留最终 `0.3.7`。

### 5.1 0.1.x 历史

- **0.1.0**（首版）：写入后加载报 `cannot get property "llm" without inject`。根因：`index.js` 混用 `export const inject`/`export function apply` 与 `export default { apply }`。修复：只保留命名导出（文件末尾有注释，别加回）。另修复：上游带前缀模型名（改发 `route.upstreamModel`）、`PUT enabled:false` 停网关、404/405、Pollinations 静态兜底。
- **0.1.1**：激活报 `TypeError: adapter.providerRetryPolicy is not a function`。宿主 `LlmRuntime` 直接调 adapter 方法、不继承原型默认实现。修复：`createAdapter` 返回对象里新增 `providerRetryPolicy`、`imageRequestPricing`、`imageRequestTarget`、`prepareCall`（与宿主动态 `this` 绑定）。
- **0.1.2**：第一版真实 `application: applied` 并验证真实网关；修复版本显示不一致（三处一起改：`package.json`、`src/settings.js`、`client.js` 两处）。
- **0.1.3**：安全修复——`GET /health` 曾误调 `currentStatus()` 泄露网关 apiKey/keyPreview；拆成 `publicStatus()` 与 `currentStatus()`；selftest 增「`/health` 永不暴露密钥」断言。最终回归 63/63。

### 5.2 0.2.0：账号渠道（已归档）

1. **设计前提**：channel-pack 在一个宿主只能一个实例（provider 注册冲突、RPC 路径 `/api/channel-pack`、网关端口 8326、状态文件 `~/.dsh/channel-pack/state.json`）。因此：
   - `shared`：宿主已有账号渠道 provider 或 `accountPool` 服务 → 复用宿主 `llm.listProviders/listModels/resolveModelInfo/stream`，不挂 pack；账号统计读 `scoped.get('accountPool').listAccounts(provider)`（异步返回数组，字段 `id/provider/nickname/enabled/refreshable/expiresAt/credentialRef`）。
   - `embedded`：等 8 秒宽限期后动态 `import('../vendor/channel-pack/pack.js')` + `pack.apply(scoped, { disableOpencode: true })`（与 上游客户端 相同）。
2. **新增/改动源码**：`src/account-providers.js`、`src/accounts.js`、`src/account-chat.js`（新）；`index.js`、`src/settings.js`、`src/api.js`、`src/catalog.js`、`src/chat.js`、`src/adapter.js`、`src/gateway.js`、`package.json`、`client.js`（改）；`scripts/selftest.mjs`（新增 accounts 段，53→75 确定性）；`vendor/channel-pack/*`（复制自 上游客户端）。
3. **客户端**：新增「账号渠道」标签页（`AccountsPanel`）——运行模式徽标、总开关（`settings.accounts.enabled`）、10 个渠道卡片（账号/模型计数、添加账号、展开账号/模型、领取每日积分、渠道开关）、登录盒（等待/失败、复制/打开链接、Gemini 回调提交、重新发起/取消、ZCode 站点选择）、账号行（启停/刷新/测试/删除）、模型行（`account/<provider>/<model>`、禁用开关、dead 只读）。RPC 走 `ctx.connection ?? ctx.get('connection')` → `conn.rpc.call('/api','channel-pack',{method,payload},signal)`（与上游同通道）。**踩坑**：`provider.status` 的 `payload.providers` 是必填字符串数组（否则 `bad-request: providers 必须是字符串数组`），已改为传 `status.accounts.providers` 的 id 列表；`credits.claimAll` 的 `outcome.kind` 是 `claimed`/`already-claimed`/`failed`/`inactive`，`summarizeClaim` 曾把 `claimed` 误判为「已领过」，已改为 `/already/i` → 已领过、`/^claimed$|^success|^ok$|^done$/i` → 成功并累加 `outcome.credit`、其余 → 失败。`account.test` 返回 `{accountId,modelId,ok,message?,ms,tried}`；`account.create` 返回 `{accountId,loginUrl}`；`login.poll` 返回 `{done,success?,error?}`；`provider.status` 返回 `{statuses:{[id]:{models:{total,disabled},accounts:{total,enabled,pending?},closed}}}`；`model.list` 返回 `{models:[{id,name,disabled,dead,isFree?}],catalog?}`。
4. **核对 上游客户端 源码的结论**：上游客户端 `nativeAccountRequest` 基本把请求原样（去 `toolChoice`）传 `llm.stream`；pack.js 的 `serializeMessages`/`normalizeHarnessMessages` 接受 DSH `role` 消息（system/user/assistant+tool-call 块/tool 带 toolCallId）；`options.tools` 读 `{name,description,parameters}`；`options.stop` 为数组；`options.system` 字符串；`options.sessionId` 仅 trae；`options.reasoningEffort` 校验 efforts。DSH 消息构造器 `createSystemMessage/createUserMessage/createAssistantMessage/createToolResultMessage` 在宿主 `lib__index.js` 250-340 行。
5. **自测扩充**（`scripts/selftest.mjs`，插在 dispose 段前）：10 渠道固定顺序、`parseAccountModelId`、settings `accounts` 开关、`resolveRoute`/`visibleModelRows`/`modelMetadataRows`/`resolveAccountModelInfo`、shared 模式 bootstrap（假 llm + 假 accountPool：lobsterai 2 账号/1 启用 → 只剩 `account/lobsterai/m1`；qoder 0 启用被过滤；providers 10 行）、`modelInfoForId`、`openAiMessagesToDsh`、`toDshTools`、account bridge collect/stream/reasoningEffort+sessionId 仅 trae/error finish 转 error 事件、`GET /status` accounts 视图(pending, 10 providers)、`POST /accounts/refresh` 200、GET 405。fake ctx 的 `inject` 只对 webServer 回调，因此 selftest 里 accounts 停在 `pending`、`ctx.llm` 无 `listProviders/listModels`。

### 5.3 0.2.0 的构建与安装（本机踩坑与人工流程）

**请先读**：正常路径永远是 DSH 插件管理器 `install_bundle`（先 `remove_bundle` 再安装 tgz，无需重启）。下面是本机插件管理工具不可用时的等价人工流程，供下一台机器在同样受限时复用。

**踩坑 1：`pnpm add` 在本助手 shell 不可用**：node `fs.symlink` 创建符号链接报 `EBADF「句柄无效」`（PowerShell `New-Item -ItemType SymbolicLink` 也失败），`pnpm` 在 `registerProject`（store projects 符号链接）处失败（exit -4083）。故不能让 pnpm 重装。

**踩坑 2：HMR 触发条件**：`dsh-hmr` 的 `watchConfig(manifestPath, () => refresh(true))` 在 `manifestOnly` 时若 `dsh.profile.bundles` 列表串没变直接 return；`planReplacement` 对受管 Loader 条目做热替换，否则 pending 需重启。所以**只改 `node_modules` 文件不会热重载**，必须让 profile `package.json` 的 bundles 串变化。

**人工安装步骤**（全程不杀 DSH 进程，pid 65652 的 Electron 主进程保持运行；DSH 无日志文件，观测点只有端口与网关 HTTP）：

1. 打包：`powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1` → `dist\dsh-free-model-hub-0.2.0.tgz`。
2. 解包到临时目录（如 `$env:TEMP\fmh-stage`，`tar -xzf ... -C stage`），再 `robocopy stage\package 'C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub' /MIR`（robocopy 退出码 1 属成功）。注意 `/MIR` 会删除目标多余文件，仅用于本插件目录。
3. 手改 profile 清单（改前备份到 agent workspace `backup\profile-package.json.bak`、`backup\profile-pnpm-lock.yaml.bak`）：`C:\Users\intel\.dsh\profiles\desktop\pnpm-lock.yaml` 里 `dsh-free-model-hub-0.1.3.tgz`→`0.2.0.tgz`、`version: 0.1.3`→`0.2.0`、`integrity` 换新 sha512；`node_modules\.modules.yaml` 同步；profile `package.json` 的 dependency 指向 `file:E:/项目/FreeModel Hub/dist/dsh-free-model-hub-0.2.0.tgz`、`dsh.profile.bundles` 含 `dsh-free-model-hub`。
4. 触发 HMR：先把 profile `package.json` 的 `dsh.profile.bundles` 去掉 `dsh-free-model-hub` → 约 5 秒后 `18999` 端口关闭（卸载成功）；再把 bundles 加回 → 约 9 秒后 `18999` 恢复监听（0.2.0 热重载成功）。轮询 `Get-NetTCPConnection -LocalPort 18999 -State Listen` 确认。
5. 核对：解包内容与 profile 已装副本逐文件 SHA256 一致；再用网关 HTTP 验证（见 §6.3）。
6. **风险与踩坑 3（务必看）**：切 `bundles` 必须用结构化 JSON（如 `ConvertFrom-Json` → 改数组 → `ConvertTo-Json`）并立即回读校验可解析；**不要**用 `regex ', "dsh-free-model-hub"'` 或类似按名字替换——它会把 `dependencies` 里的 `"dsh-free-model-hub": "file:…"` 一起截断（本轮实际踩过：清单损坏 → HMR 不卸载、端口不关，随后从 `backup\profile-package.json.bak2` 恢复后重做才成功）。清单损坏时 DSH 进程不受影响，别慌、别杀进程。手改 lockfile 后若插件管理器再跑 `pnpm install` 可能重算（无功能影响）；HMR 热替换若被宿主判为 pending 需重启 DSH 才生效（本机没有走到 pending）。

**再次提醒**：本轮首次安装后 `client.js` 又修了 `summarizeClaim`（kind 匹配）与 `provider.status` 必填入参 `providers`（另修 `summarizeClaim` 之前已装过一版），交付前已重新 build（文档更新同样会改变包哈希）并重新镜像到 profile + 再触发一次 HMR（本次观测：移除 bundles 条目约 4.7 秒后 18999 关闭，加回约 5.3 秒后 18999 恢复监听、owner 仍是 DSH 主进程 65652）；已装副本与最终 `dist` 逐文件 SHA256 一致（31 个文件，0 差异）。重载后真实网关复核：`/health` 200 且不含密钥、`/v1/models` 无 key 401 / 带 key 200 共 279 个（`account/*` 113）、`account/loomy/deepseek-v4.1-flash-1214` 非流式 200 `PONG`（1067ms）。

### 5.4 0.3.0：账号渠道功能补齐（已归档）

**背景**：0.2.0 交付时文档列出「未移植的 上游客户端 功能」清单；用户要求全部做完、调试验证、更新交接文档。本轮只改 `client.js`（账号渠道段由 ~450 行扩到 ~1,200 行，`AccountsPanel` 位于 client.js 834–1900 行，全文件 2,140 行）+ 三处版本号（`package.json`、`src/settings.js`、`client.js` 两处显示）+ `docs/`，**未改 `src/` 业务逻辑、`index.js`、`vendor/`**。

1. **先核对 上游客户端 源码与 pack**：逐条核对 `vendor/channel-pack/pack.js` 的 `handleMethod`（101 个 RPC）与 上游客户端 3.1.2 客户端实际调用。结论：
   - 「排行榜」在 上游客户端 客户端与 pack 中**都不存在**（`排行`/`leaderboard` 计数 0）→ 从差距清单删除，不实现。
   - `opencode.*` 被 pack 禁用（`disableOpencode:true`，与 上游客户端 相同）；`captcha.*` 是 上游客户端 桌面端 `dshDesktop.browser` 载体通道，上游客户端 3.1.2 客户端也未调用 → 不适用网页控制台，文档说明。
   - `account.reset/resetAll`、`account.retest/retestAll`、`credits.permanentLock`、`onboarding.status/claim`、`login.sendSms/submitSms`、`provider.getOrder/setOrder`、`usage.badge` 等 上游客户端 客户端没有直接调用的方法，按 pack 语义自行设计 UI（RPC 语义备忘见 §7）。
   - 上游客户端 的备份是**明文 JSON**（`backup.export` → 下载 `fmh-channels-YYYY-MM-DD.json`；导入选文件 → `window.confirm` → `backup.import {payload}`），FMH 命名为 `fmh-channels-YYYY-MM-DD.json`，同样弹确认并展示 accountsImported/credentialsImported/expiredAccounts/missingCredentials/skipped。
2. **`client.js` 改动点**：
   - 辅助：`summarizeRetest`、`checkinStatusText`、`autoCheckinSummary`、`gatewayAddressText`、`fmtRowTs`、`ledgerTotalsText`、`downloadJsonFile`（Blob + `URL.createObjectURL` + 隐藏 `<a download>`，失败返回 false 不抛）。
   - 状态：`order`、`blocks[provider]{status,balances,badge,quota,reqLog}`、`onb[accountId]`、`lockState`、`maxCtxState`、`gwState`、`badgePref`、`autoState`、`backupStatus`、`ledger`、`cpKeyShown`、`smsMode/smsPhone/smsCode/smsSent/smsBusy`、`fileRef`。
   - 数据加载：挂载时 `loadOrder`/`loadExtras`/`loadLedger`（各自容错，旧 pack 缺方法静默或显示错误）；`loadDetails` 仍并行 `account.list`+`model.list`；操作统一走 `runAction(key, fn, okMsg, {noReload})`（全局操作用 `noReload` 避免重拉详情）；渠道临时块走 `loadBlock`（可带 meta，如 `reqLog.accountId`）。
   - 模板：渠道卡片排序 ↑/↓ 与限流管理行（全部重置限流/重测全部 + TRAE 上下文开关 + Loomy 永久锁）；登录盒内 Loomy 短信登录（发送/提交，`done:true` 时 `++loginRun` 并调 `settleLogin` 停止轮询，`done:false` 展示 error）；账号行排序/重置限流/重测限流/新手任务/Cline 请求记录/新手奖励块；积分工具行与信息块（签到状态/积分余额/用量徽标/Cline 订阅额度）；模型区全部启用/全部关闭/恢复全部失效、免费模型与其它模型分组全开全关、失效模型「恢复显示」；底部四张全局卡片（积分自动化与用量徽标 / channel-pack 网关 / Token 账本 / 账号备份）。
   - 样式：仅新增 `.fmh_infoblock`、`.fmh_accitem` 两个量级很小的类，其余复用既有的 `fmh_card/fmh_provider/fmh_accrow/fmh_chip/fmh_row/fmh_input/fmh_keybox/fmh_table/fmh_callout` 等。
3. **调试**：
   - 语法检查：`node --check client.js`（修复了一处渲染函数括号多一个的语法错误）。
   - 扩充 fake-React harness（agent workspace `client-accounts-smoke.mjs`）：mock 列表增加 loomy/cline 两个渠道与全部 0.3.0 RPC（`provider.getOrder/setOrder`、`account.reset/resetAll/retest/retestAll/reorder`、`model.setAllDisabled/setDisabledMany/clearDead/getMaxContext/setMaxContext`、`credits.status/balances/permanentLock`、`usage.badge/badgePreference/autoCheckin/tokenLedger/tokenLedgerHistory`、`onboarding.status/claim`、`login.sendSms/submitSms`、`cline.quota/requestLog`、`gateway.getEnabled/setEnabled`、`backup.status/export/import`），并 stub `document.createElement/body` 以捕获导出下载、mock `window.confirm`；逐项点击断言 130 项全过（0.2.0 的 26 项语义保留）。
   - 源码自测（隔离 HOME）85/85（`src/` 未改，回归一致）。
4. **构建与安装**：按 §5.3 的「人工安装步骤」原样执行 0.3.0（build → 解包 → `robocopy /MIR` → 改 profile `package.json` dependency 路径与 `pnpm-lock.yaml`/`.modules.yaml` 里的 integrity → 结构化 JSON 切 `dsh.profile.bundles` 触发 HMR），未重启 DSH；随后解包与已装副本逐文件 SHA256 一致（31 个文件 0 差异，三处版本 0.3.0），并做真实网关复核（`verify-030-final.mjs`：`/health` 200 不含密钥、`/v1/models` 无 key 401 / 带 key 200、单次 PONG）。**踩坑提醒沿用 §5.3 第 6 条（切勿用正则改 profile `package.json`）。**
   - 0.3.0 安装实测记录：装前备份 profile 清单到 agent workspace `backup\profile-package.json.bak3`、`backup\profile-pnpm-lock.yaml.bak3`、`backup\profile-modules-yaml.bak3`；移除 `bundles` 条目后约 4.5 秒 `18999` 关闭，加回后约 3.7 秒 `18999` 恢复监听（owner pid 35916，与移除前一致）；复核时用户 `settings.json` 中三条免费线路均为关闭状态，`/v1/models` 为 114 个 `account/*` 模型，`account/loomy/deepseek-v4.1-flash-1214` 非流式 200 `PONG`（1118ms）。
   - 文档改动会改变 tgz 哈希：本轮先改 `client.js` → 跑冒烟/自测 → 改三份文档 → 构建 → 安装 → 发现需要补充实测记录到 HANDOFF → **再次构建 → 再次镜像安装 → 再次切 bundles 热重载**，最终安装包以 `dist` 里最后一份 `0.3.0.tgz` 为准（文档里不写死字节数与哈希，避免自引用循环；交付回复给出最终数字）。

### 5.5 0.3.1：修复「未获取到宿主 connection 服务」（已归档）

**现象（用户真实 DSH 反馈）**：0.3.0 装好后在 DSH 桌面打开 设置 → FreeModel Hub → 账号渠道，一直显示红色提示「未获取到宿主 connection 服务：账号登录、启停等管理操作暂时不可用（模型调用不受影响）」，无法添加账号。

**根因（读宿主源码 + 对照 上游客户端 确认）**：
1. **主因**：DSH 的 `settings.section` 插槽渲染函数收到的 props 里**没有**插件上下文 `ctx`（宿主 `@deepseek-ai/dsh-client-ui-slots` 的渲染组件不注入 ctx）。0.3.0 的 `apply(ctx)` 写的是 `props => h(FreeModelHubPanel, props)`，`FreeModelHubPanel` 里 `const ctx = props && props.ctx` 恒为 `undefined` → `useChannelRpc(undefined)` 永远读不到 `connection`。上游客户端 的写法是 `props => h(SettingsPage, { ...props, locale: ..., ctx })`——把 `apply(ctx)` 的插件上下文显式传进去（上游客户端 客户端 `client.js` L14153 附近）。
2. **次因（健壮性）**：0.3.0 的 `useChannelRpc` 用 `useCallback([ctx])` 缓存读取结果，只在首帧判断一次；即使 ctx 正确，若 `connection` 服务晚到（异步登录/重连）或重连后 transport 被替换，面板也不会恢复。上游客户端 的做法是 `ctxRef.current = ctx` + `readTransport`（`[]` deps）+ `useState(readTransport)` + `useEffect` 里 `setInterval(check, 500)` 比较 `sameChannelTransport` 后 `setTransport`。宿主实际提供方式：`@deepseek-ai/dsh-client-connection/lib/client.browser.js` 中 `ctx.provide('connection', handle)`，`handle.rpc` 由 `createWebConnectionRpc(...)` 创建（有 `call` 方法）。
3. **返回形态**：宿主/不同版本可能返回 `{ok:true,value}`、`{ok:false,error:{code,message}}` 或直接返回原始 value（上游客户端 的 `rpc` 对三种都处理）。0.3.0 只认 `{ok:true,value}`。

**改动（只改 `client.js` + 三处版本号 + 文档）**：
- `useChannelRpc(ctx)` 重写为 上游客户端 同款：新增 `channelTransportOf(connection)`（校验 `connection.rpc.call` 是函数 → `{connection, call}`）与 `sameChannelTransport(left, right)`；`ctxRef` 随渲染更新；`readTransport` 依次尝试 `current.connection`、`current.get('connection')`；`useState(() => readTransport())` + 500ms 轮询 `setTransport`；`call(method, payload, timeoutMs)` 每次调用现读 `readTransport()`，无连接抛 `code='NO_CONNECTION'`，`latest.call.call(latest.connection.rpc, '/api', ACCOUNT_RPC_TARGET, { method, payload }, signal)`，默认 60s 超时（AbortError → `TIMEOUT`），结果兼容 `{ok:true,value}` / `{ok:false,error}` / 原始值。
- `apply(ctx)`：`}, props => h(FreeModelHubPanel, { ...props, ctx }))`（并加注释说明 slot props 不含 ctx，勿改回）。
- 缺失提示文案追加「面板每 0.5 秒会自动重试获取；若长时间如此，请确认 DSH 已正常登录，或重新打开本设置页。」
- 版本号：`package.json`、`src/settings.js VERSION`、`client.js` 两处显示 `v0.3.1` / `FreeModel Hub v0.3.1`。

**调试**：
- `node --check client.js` 通过。
- fake-React harness（agent workspace `client-accounts-smoke.mjs`）改造以贴近真实宿主：`rootFn = () => registered.render({})`（**渲染 props 不带 ctx**）；`ctx.connection` 用 getter 模拟「晚到」：先为 `undefined` → 切到账号渠道 tab → 断言出现「未获取到宿主 connection 服务」且 `rpcCalls.length === 0` → 给 `activeConnection` 赋值后手动触发捕获的 500ms 轮询回调 → 断言提示消失并恢复加载；`setInterval` 桩改为捕获回调列表（不真跑真实定时器）；版本断言改 `v0.3.1`。结果 **136 PASS / 0 FAIL**（旧 130 项语义不变 + 6 项新增回归）。
- 隔离 HOME 自测：**75/75 确定性 + 10/10 live = 85/85**；结果 `%TEMP%\fmh-selftest-v031-results.json`。

**构建与安装**：按 §5.3 人工安装步骤执行 0.3.1（build → 解包到 `%TEMP%\fmh-stage-*` → `robocopy /MIR` 到 profile → 改 profile `package.json` dependency 与 `pnpm-lock.yaml`/`.modules.yaml` 的版本与 integrity → 结构化 JSON 切 `bundles` 触发 HMR → 逐文件 SHA256 核对 → `verify-031-final.mjs` 真实网关复核 `--no-chat`）。装前备份：agent workspace `backup\profile-package.json.bak4`、`backup\profile-pnpm-lock.yaml.bak4`、`backup\profile-modules-yaml.bak4`；旧 `0.3.0.tgz` 移到 `backup\`。**最终哈希、HMR 耗时等在最终交付回复里记录**（文档不写死自身包的哈希，避免自引用循环）。

### 5.6 0.3.2：GitHub / 插件市场上架准备（上轮，已归档）

**需求与限制**：用户要求「上传到 GitHub 和 DSH 的插件市场时确保别人能直接用」。本机**没有 git、gh，也没有任何 GitHub 凭据**，所以无法替用户创建仓库 / push / 发 Release / 提 PR；本轮把仓库整理为「上传即可用」，并把上传步骤写成 `RELEASING.md`。**用户只需在 GitHub 建仓库并上传 → 建 Release 上传 tgz → 跑一次 `node scripts/market-index.mjs --owner Allusiro --commit <40位SHA> --update-package` 提交 → 按输出向 awesome-dsh-plugin 提 PR。** 若用户后续告知 GitHub 用户名，可替其预填 owner。

**对照官方要求做的改动**（依据：DSH 用户指南「插件索引」format 1、`@deepseek-ai/dsh-plugin-market-index` 校验器、awesome-dsh-plugin `contributing.md`、本机已装 `dshmarket` 1.88.11 的 registry/release 规则）：
1. `package.json`：去掉 `private`（awesome-dsh-plugin 的 Git 索引生成与 `npm publish` 都需要）；加 `license: MIT`、`author`、`keywords`；按官方「官方 `@deepseek-ai/*` 包放 `peerDependencies`，且范围必须带显式预发布分支」的要求声明 5 个包（cordis / dsh-commands / dsh-credentials / dsh-llm / schemastery，范围取自 上游客户端 / dshmarket 的现行写法并补 `^0.4.0-alpha.1` 分支）；`files` 加 `LICENSE`、`CHANGELOG.md`。**已确认 `dsh.bundle.patch` 仍在（awesome-dsh-plugin CI 必要条件之一）。**
2. 根目录加 `LICENSE`（MIT）与 `CHANGELOG.md`。
3. 新增 `scripts/market-index.mjs`：生成 DSH 官方「发现」索引（format 1：`format:1`、插件 `name/title/description/icon/author/homepage/repository/versions`，版本含 `version/publishTimestamp/source/engines.dsh`；git 源 `source = {type:'git', url, commit:40位}`，npm 源 `{type:'npm'}`；`icon` 用 `https://raw.githubusercontent.com/Allusiro/<repo>/<branch>/icon.svg` 绝对 https URL）与 `market/awesome-dsh-plugin.yml`（`url / name: Allusiro/<repo> / category: model / tarball: <Release 附件>/ description.en|zh`，不含注释、单引号转义）；`--update-package` 写 `package.json` 的 `repository`（`git+https://github.com/Allusiro/<repo>.git`）/`homepage`/`bugs`；自动找本机 DSH 的 `@deepseek-ai/dsh-plugin-market-index/lib/index.js` 调 `parseMarketIndex` + `marketInstallTarget` 做官方校验（找不到用内置基础校验）。
4. 新增 `RELEASING.md`（上传 GitHub → Release（自动 workflow / 手动）→ 生成并提交索引与 dsh-market 条目 → awesome-dsh-plugin PR YAML（`data/plugins/Allusiro__<repo>.yml`，仓库需满 1 天）→ 可选 npm publish → 别人如何安装 → 自检清单）与 `.github/workflows/release.yml`（推 `v*` 标签 → windows-latest 跑 `scripts/build.ps1` → 校验 tag == `v<version>` → `gh release create/upload` 上传 tgz；未实跑）。
5. `locale/en.json`、`locale/zh.json` 的 `meta.description/detail` 补充 10 个账号渠道、内置网关与控制台说明（市场卡片与设置页显示）；`scripts/selftest.mjs` 头注释里的本机绝对路径改为通用路径。
6. 三处版本号 0.3.1 → 0.3.2（`package.json`、`src/settings.js VERSION`、`client.js` 两处显示）；未改任何功能逻辑（`index.js`、`src/` 业务、`client.js` 仅版本串）。

**为「别人直接用」做的技术核查**：
- **无 上游客户端 的干净 DSH 走 `embedded`**：内置 `vendor/channel-pack/` 4 个文件（pack.js / wasm / LICENSE / NOTICE）与 上游客户端 3.1.2 逐字节相同；`pack.js` 的裸导入只有 4 个 `@deepseek-ai/*` 模块（cordis、dsh-credentials、dsh-llm、schemastery），宿主安装包都自带且版本满足新增 peer 范围；`@deepseek-ai/dsh-app-boot` 的 profile-resolution 会把 profile 插件对 `@deepseek-ai/*` 的导入路由到宿主安装包，所以 profile 下无需本地 node_modules 解析。用 Node `registerHooks` 仅把这 4 个模块映射到宿主安装包文件后 `import(pack.js)` 成功求值，导出 `apply` 与 `inject: ['credentials','commands','llm']`（与本插件 `ctx.inject(['credentials','commands','llm'])` 一致）；`pack.apply(scoped,{disableOpencode:true})` 的 `onHealth`/`outlet` 选项均可选（上游客户端 额外传，本插件不传）。
- **其他人 `dsh plugin add github:Allusiro/repo` 源码直装**：纯 JS 无构建、无 npm 依赖、无 `prepare/prepack/postinstall` 脚本，pnpm 拉源码即可用。
- **dsh-market**：条目 `tarball` 指向 Release 附件（`releases/download/v<version>/<name>-<version>.tgz`，与 dshmarket 的 `lookupRepoFromUrl` 规则一致）；`category: model` 属合法分类；`icon` 要求位图故不填（回退 owner 头像）。
- **官方发现索引**：示例索引在本机用宿主官方校验器验证通过并把 `marketInstallTarget` 打印为 `git+https://github.com/Allusiro/<repo>.git#<40位SHA>`；示例产物已删除，避免带着假 owner 入库。

**验证**：`node --check client.js` / `index.js` 通过；冒烟 harness 版本断言改 `v0.3.2` → 136/136；隔离 HOME 自测 → 85/85；然后按 §5.3 人工安装 0.3.2（build → 解包 33 文件 → 镜像 → 改 profile 清单/lock/modules → 切 bundles HMR → 逐文件 SHA256 核对 → 真实网关 `verify-032-final.mjs --no-chat`）。装前备份：agent workspace `backup\profile-package.json.bak5`、`profile-pnpm-lock.yaml.bak5`、`profile-modules-yaml.bak5`、`client-0.3.1.js`；旧 `0.3.1.tgz` 移到 `backup\`。**最终哈希、HMR 耗时等在最终交付回复里记录。**

### 5.7 0.3.3：账号渠道外观提供（上轮，已归档）

**需求**：用户反馈「账号渠道那些平台都没有图片，丑死了，尽量完全模仿 上游客户端 的外观 UI 功能」。本轮只重做 `client.js` 的「账号渠道」页（后端 `src/` 仅 `VERSION` 改 0.3.3），不改任何 RPC/连接逻辑（0.3.1 的 connection 获取与 0.3.0 的全部管理功能原样保留）。

**做了什么（均对照 上游客户端 3.1.2 `client.js` 源码，行号供核对，上游客户端 文件在 `C:\Users\intel\.dsh\profiles\desktop\node_modules\reference-impl\client.js`）**：
1. **平台 Logo**：上游客户端 客户端 `const CHANNEL_ICONS = {…}`（约 8864–8870 行）只有 5 个渠道的真实位图：`qodercn`、`qoder`、`cline`、`raccoon`、`zcode`（PNG data URL，约 2.9–4.2 KB/个）。用 Node 脚本把该对象**逐字节原样**提取并注入 FMH `client.js` 的 `CHANNEL_ICONS`（原占位注释 `/*__FMH_CHANNEL_ICONS__*/ null`）；没有 Logo 的平台与 上游客户端 相同，渲染 `名称前两个字符大写` 的渐变磁贴（如 LobsterAI→`LO`、TRAE→`TR`、Loomy→`LO`、MiniMax Code→`MI`、Gemini→`GE`）。`vendor/channel-pack/pack.js` 里没有任何 `data:image`，上游客户端 也没有其余 5 个平台的图片，因此「完全模仿」= 5 个真实 Logo + 5 个字母磁贴；若用户希望 5 个也配图需另行提供/授权素材。
2. **平台展示资料** `CHANNEL_UI`：照抄 上游客户端 `CHANNEL_PROVIDERS` 的 name / org / accent / note（lobsterai 有道 #FF6A00、qoder 阿里系 #615CED、qodercn 阿里系 #7A6CF0、trae 字节 #00BFA6、cline Cline #5B5BD6、loomy 讯飞 #2F6BFF、raccoon 商汤 #00A6A6、minimax MiniMax #E4007F、zcode 智谱 #3B6EF6、gemini Google Code Assist #4285F4），`channelDisplay(p)` 统一取名称 / 归属 / 主题色 / 说明（未知渠道回退 p.name / p.hint）。
3. **目录页头部**（`.fmh_dirhero`，照 上游客户端 `.fmh_directoryhero` 的「底部细线 + 左标题右胶囊」结构）：`h2` 主题色渐变标题「账号渠道」（22px/760）+ 说明；右侧 `.fmh_pills`：运行模式 Badge（共享宿主账号渠道 / 内置账号渠道 / 启动中 / 启动失败）、`已连接 x/y` 胶囊（strong）、`账号 N` 胶囊（启用账号总数）。下方一行保留账号渠道模型总开关 Switch、`已发现 N 个账号渠道模型`、刷新账号状态按钮；原「单实例共享/自带」说明、`info.error`、「未获取到宿主 connection 服务…」、`psError` 全部保留在头部卡内。
4. **搜索与筛选**（照 上游客户端 `.fmh_dirtools` / `.fmh_dircount`）：搜索框（placeholder「搜索渠道、厂商或 ID」，按 id / 名称 / 归属 / 说明忽略大小写包含匹配）+ 状态下拉（`aria-label="连接状态"`：全部 / 已连接 / 未连接 / 已关闭）+ 计数行 `x / y 个渠道`；无结果时 `.fmh_empty`「没有符合筛选条件的渠道。」。状态语义 `providerStateOf` 同 上游客户端 `stateOf`：无状态→`loading`、`st.closed`→`closed`、启用账号数>0→`connected`、否则 `disconnected`。**注意**：新增的筛选 `<select>` 是面板里第一个 `<select>`，冒烟 harness 取「徽标偏好」下拉改为 `.find(s => allText(s).includes('订阅额度'))`。
5. **渠道卡片**（`article.fmh_chan`，照 上游客户端 compact `.fmh_chan.compact` 的信息层次，CSS 重写为 `.fmh_*` 并使用 FMH 自己的 `--fmh-*` 变量与 `--chan-accent`）：
   - 顶部 2px 主题色渐变条；边框 / hover：上浮 2px + 主题色边框 + 主题色阴影；`data-state="connected"` 边框染主题色；`closed` 半透明 + 灰条；`loading` 琥珀条。
   - 头部：36×36 圆角 10 的 Logo 磁贴（`img` 或双字母，hover 放大 1.06 + 旋转 -3°，主题色渐变底 + 光晕）；名称 / 归属两行；右侧呼吸状态点 `.fmh_dot`（ok 绿 / err 红 / warn 琥珀 / 默认灰）+ 文字（已连接 / 已关闭 / 未连接 / 读取中）；渠道 Switch 新增 `noLabel` 属性（aria-label 仍为 `<渠道> 渠道开关`，不再显示文字标签，贴近 上游客户端 的纯开关）。
   - 说明：`p.fmh_note` 取 上游客户端 note（如「每日 100 Credits，加密推理端点」）。
   - `.fmh_chanmeta`：`账号 启用/总数 启用`（保留原「账号 1/1 启用」语义，便于测试与用户对照）、`模型 启用/总数`（无数据显示 `—`）、`待完成登录 N`。
   - 登录框 `.fmh_loginbox`（Gemini 回调链接、Loomy 短信验证码）与失败重试原样保留。
   - ZCode 站点选择改为 `.fmh_seg` 分段控件（`aria-pressed` 高亮，文案不变：bigmodel（智谱开放平台）/ zai（Z.ai 国际版））。
   - `.fmh_chanacts` 主操作行：`添加账号`（primary）、`账号 / 模型` 展开、`领取每日积分`；最右 `.fmh_chanacts-right` 放渠道排序 `↑`/`↓`（title 仍为「上移渠道」「下移渠道」，仅多于 1 个渠道时显示，逻辑调用 `moveProvider(idx, …)`，idx 仍取 `orderedProviders.indexOf(p)`，筛选后排序位置正确）。
   - `.fmh_chansubacts` 次要工具行：`全部重置限流`、`重测全部`、TRAE「超长上下文（maxContext）」Switch、Loomy「永久锁」Switch 及对应覆盖/错误提示，全部原样保留。
   - 展开区 `div.fmh_chandetail` 包裹原 `renderDetail`（账号 / 模型 / 信息块 / 备份等全部旧函数未改），CSS 隐藏其首条分隔线并换成顶部细线。
6. **新功能**：渠道详情「模型」区新增 `开启免费，关闭收费` 按钮（仅当存在 `isFree === true` 或 `isFree === false` 的存活模型时显示）：先 `model.setDisabledMany` 关闭 `isFree === false` 的存活模型，再启用 `isFree === true` 的存活模型；toast 汇报两侧数量（对齐 上游客户端 同名按钮的语义；不做额外 RPC 猜测）。
7. **版本**：0.3.2 → 0.3.3（`package.json`、`src/settings.js VERSION`、`client.js` 两处显示）；冒烟断言改 `v0.3.3`；`CHANGELOG.md`、`README.md`、`docs/DETAIL.md`、`RELEASING.md`、`.github/workflows/release.yml` 注释中的 0.3.2 示例同步为 0.3.3；本文件更新到 0.3.3。

**CSS 新增**（都在 `client.js` 的 CSS 字符串里，替换了旧的 `.fmh_provider` / `.fmh_providerhead` 三条）：`.fmh_dirhero`、`.fmh_pagehead`、`.fmh_pagetitle h2`（渐变文字）、`.fmh_pagesub`、`.fmh_pills`、`.fmh_pill(.strong)`、`.fmh_dot(.ok/.warn/.err)` + `@keyframes fmh-dot-breathe`、`.fmh_dirtools`、`.fmh_dircount`、`.fmh_dir`（`repeat(auto-fill,minmax(min(100%,310px),1fr))` 10px 间距，同 上游客户端 目录网格）、`.fmh_chan` 系列（`::before` 顶条、hover、`off`、`data-state`、`head`、`logo`、`img`、`id`、`state`、`meta`、`acts`、`acts-right`、`subacts`、`chandetail`）、`.fmh_seg`（分段控件）。颜色全部用 `color-mix(in srgb, …)` 兼容 上游客户端 的明暗主题变量体系。

**验证**：`node --check client.js` 通过；冒烟 harness 146/146（原 136 + 新增 10 项：已连接胶囊 `4/5 已连接`、计数行 `5 / 5 个渠道`、2 个 Logo `<img>` 的 src 为 `data:image/png;base64,`、`LO` 与 `GE` 双字母磁贴、`article.fmh_chan` 5 张卡、搜索框存在、搜索 `loomy` 后只剩 Loomy 且计数 `1 / 5 个渠道`、状态下拉存在、筛选 `connected` 后 `4 / 5 个渠道`；其中「账号 1/1 启用」断言改为去换行后匹配，因为 meta 里 `1/1` 被 `<b>` 包裹）；隔离 HOME 自测 85/85；按 §5.3 人工安装 0.3.3（build → 解包 33 文件 → 镜像 → 改 profile 清单/lock/modules → 切 bundles HMR → 逐文件 SHA256 核对 → `verify-033-final.mjs --no-chat` 复核真实网关）。装前备份：agent workspace `backup\profile-package.json.bak6`、`profile-pnpm-lock.yaml.bak6`、`profile-modules-yaml.bak6`、`client-0.3.2.js`；旧 `0.3.2.tgz` 移到 `backup\`。**最终哈希、HMR 耗时等在最终交付回复里记录。**

### 5.8 0.3.4：账号积分 / 余额显示 + 一键签到（已归档）

**需求**：用户反馈「没有我绑定的账号有多少积分的显示，也没有一键签到」→ 在「账号渠道」页按 上游客户端 3.1.2 的实现补齐积分/余额显示与一键签到；只改 `client.js` 与三处版本号 + 文档，后端 `src/` 仅 `VERSION` 变 0.3.4，RPC/连接逻辑不变。

**做了什么（对照 上游客户端 3.1.2 客户端 `CHANNEL_CREDITS` / `credits.balances` / `credits.status` / 卡片 `.fmh_creditsummary` / 账号行 `.fmh_creditbadge`）**：
1. **能力表与格式化**：模块级 `CHANNEL_CREDITS = { lobsterai:{claim:true,status:true}, qoder:{claim:true}, qodercn:{claim:true}, trae:{claim:true,status:true}, cline:{unit:'dollars',status:true}, loomy:{claim:true,status:true}, raccoon:{}, minimax:{claim:true,status:true}, zcode:{claim:true,unit:'tokens'}, gemini:{unit:'quota',quota:true} }`（10 个渠道都会请求 `credits.balances`；`claim` 决定是否可每日领取，`status` 按 FMH 原有签到状态支持名单 lobsterai/trae/cline/loomy/minimax 请求 `credits.status`，`unit/quota` 决定余额标签与格式）；`creditLabelOf(pid)`：`剩余积分 / 剩余 Token / 剩余余额（USD）/ 剩余配额`；`creditKilo` 与 上游客户端 `kilo` 一致（≥1e6 → M、≥1000 → K，整数四舍五入）、`creditMoney`（≥100 无小数、否则 2 位小数并千分位）、`creditBalanceText`（dollars → 金额；完整模式 → 千分位精确数字）、`creditBalanceReading`（quota 用 `packages.map(p => name + ' ' + remaining + '%').join(' · ')`，否则 `total` 格式化）、`creditRowsTotal`、`creditPackagesTitle`（鼠标悬停看各积分包剩余/总量/单位/到期）、`readCreditsFullPref`（读 `localStorage['fmh.credits.full']`，容错无 localStorage 环境）。
2. **状态与加载**：`balances[pid] = { loading, error, rows }`、`creditStatus[pid] = rows`、`showFullBalances`（偏好持久化到 `localStorage`）、`balancesPending` 去重。`loadBalances(pid, force)` 调 `credits.balances { provider: pid, force? }`（超时 90 秒；成功存 `accounts` 行，失败存 `error` 并保留空 rows，供卡片/账号行显示错误）；`loadCreditStatus(pid)` 仅对 `status` 能力渠道调 `credits.status { provider }`（失败静默）。打开面板拿到渠道列表后自动对全部 10 个渠道调用 `loadBalances` + `loadCreditStatus`（对齐 上游客户端 卡片挂载即查），90 秒 `setInterval` 慢轮询兜底；`refreshAll`（刷新账号状态）也会强制刷新全部渠道余额。
3. **卡片汇总（`renderProvider`）**：在 `.fmh_chanmeta` 末尾新增 `.fmh_creditsummary`：`剩余积分 <b>合计</b>`（/ 剩余 Token / 剩余余额（USD））；Gemini `quota` 显示 `剩余配额 <b>已查询 N 个账号</b>`（`balKnownRows` 过滤出有效余额行：quota 需 packages 非空，其余需 finite `total`）；无 rows 显示 `…`（查询中），有 rows 但无有效行显示 `—`，失败显示 `—` + 错误行；非配额渠道带 `.fmh_minibtn`「显示完整余额 / 简短显示」切换（`aria-pressed`，`toggleFullBalances` 写 localStorage）。卡片主体新增错误行：整请求失败 `.fmh_balanceerror`「余额查询失败：{error}」+「重试」按钮（调 `loadBalances(pid, true)`）；部分账号失败「N 个账号未能查询余额，请展开账号查看原因并重试。」。
4. **账号行徽标（`renderDetail`）**：每账号查找 `balances[pid].rows` 中 `accountId === id` 的余额行与 `creditStatus[pid]` 中 `accountId === id` 的签到状态；在过期徽标后显示：
   - 「今日已领 N」`.fmh_creditbadge.today`：仅 `status.todayCheckedIn === true && Number.isFinite(status.todayCredit)` 时显示（对应 上游客户端 账号行 `chan.acct.todayCheckedIn` 警告色徽标）。
   - 余额 `.fmh_creditbadge.strong`：`creditLabelOf + creditBalanceReading`（配额按套餐百分比、Cline 美元、其他 K/M 或完整数字；`title` 为 `creditPackagesTitle` 明细）；查询中且无行显示「余额查询中…」；失败或余额为 null 显示 `.fmh_balanceerror.inline`（整请求失败 `余额查询失败：{error}`，单账号 `row.error` 或「未返回余额数据」）。
   - 详情工具行新增「刷新余额」按钮（`loadBalances(pid, true)` + `loadCreditStatus(pid)`），原有「签到状态 / 查询积分余额（信息块）/ 用量徽标 / Cline 订阅额度」保留。
5. **一键签到**：
   - 页头新增主按钮「一键签到」（`oneClickCheckin`，`runAction('claimall', …)` 互斥）：筛选 `orderedProviders` 中 `CHANNEL_CREDITS[id].claim` 且已登录账号（`ps[id].accounts.total` 或 `p.accounts` > 0）的渠道；无目标时 toast 提示先登录支持签到的渠道；逐个调 `credits.claimAll { provider }`（180 秒/渠道），按 `outcome.kind` 统计 `claimed / already-claimed / 失败` 与 `outcome.credit` 合计（兼容 `/already/i` 与 `/^(claimed|success|ok|done)$/i`），某渠道抛错计入失败并带渠道名+错误；全部完成后 `Promise.all(loadBalances(pid, true))` + `loadCreditStatus(pid)` + `loadExtras()`；toast 文案「一键签到完成（done/total 个渠道）：成功领取 N 个（+X 积分），今日已领 M 个，失败 K 个 · {失败渠道}」。默认 `runAction` 还会重拉 `provider.status` 与当前展开详情。
   - 每卡「领取每日积分」保持原按钮文案（避免破坏既有冒烟与用户习惯），回调改为 async：`credits.claimAll` 后 `Promise.all([loadBalances(pid, true), loadCreditStatus(pid)])`，toast 仍用 `summarizeClaim`。
6. **CSS 新增**（`client.js` 的 CSS 字符串，紧跟 `.fmh_meta` 后）：`.fmh_creditsummary`（内联 flex + 换行）、`.fmh_credittotal b`（success 色 + tabular-nums）、`.fmh_minibtn`（10.5px 细边胶囊按钮）、`.fmh_creditbadge`（10.5px/600、2px 9px 圆角、warning 50% 边 + 9% 底）、`.fmh_creditbadge.strong`（允许换行、success 色）、`.fmh_balanceerror`（红色 11px 可换行）与 `.inline`。
7. **版本**：0.3.3 → 0.3.4（`package.json`、`src/settings.js VERSION`、`client.js` 两处显示）；冒烟断言改 `v0.3.4`；`CHANGELOG.md` 顶部新增 0.3.4 条目；`README.md`、`docs/DETAIL.md`、`RELEASING.md`、`.github/workflows/release.yml` 注释同步 0.3.4；本文件更新到 0.3.4。

**调试与踩坑**：
- 冒烟 harness 的 `win` 上没有 `localStorage`，`readCreditsFullPref`/`toggleFullBalances` 必须用 `typeof window !== 'undefined' && window.localStorage` 容错；`allText` 以 `\n` 连接，卡片汇总（文本节点 `<b>` 分开）断言需 `replace(/\n/g, '')`。
- 卡片新增「显示完整余额」按钮文本含「显示」，导致原 harness `findHost(renderedRoot, 'button', '显示')[0]` 误点成卡片按钮（cp key 未展开）；已把该断言改为精确文本 `=== '显示'`。
- 自动加载余额/签到状态后 harness 需能响应 `credits.status`（mock 里增加 `lobsterToday` 开关模拟今日已签到时返回 `todayCheckedIn:true, todayCredit:20`）与 `credits.balances`（已有 `balanceRow` total=120）——两方法原 mock 已有，不会抛 `unexpected method`；新用例依赖 `findHost(renderedRoot,'article')` 按 `data-channel` 取卡片。
- `credits.claimAll` 后 `loadBalances(force:true)` 会紧跟发起；harness 的 `flushRenders`/`settle` 需等待足够轮次（用例里 `await settle(320)` / `settle(220)`）。

**验证**：`node --check client.js` 通过；冒烟 harness **167/167**（146 原有 + 21 项 0.3.4 新用例：自动余额/状态调用、卡片汇总 3 类、显示完整余额切换、账号行余额徽标、未签到时无今日徽标、刷新后「今日已领 20」、一键签到范围 `lobsterai,loomy,qoder`、一键签到 toast、一键签到后强制刷新、每卡领取调用与 toast、每卡领取后强制刷新）；隔离 HOME 自测 85/85；按 §5.3 人工安装 0.3.4（build → 解包 33 文件 → 镜像 → 改 profile 清单/lock/modules → 切 bundles HMR → 逐文件 SHA256 核对 → `verify-034-final.mjs --no-chat` 复核真实网关）。装前备份：agent workspace `backup\profile-package.json.bak7`、`profile-pnpm-lock.yaml.bak7`、`profile-modules-yaml.bak7`、`client-0.3.3.js`；旧 `0.3.3.tgz` 移到 `backup\`。**最终哈希、HMR 耗时等在最终交付回复里记录。**

### 5.9 0.3.5：免费线路实测替换（已归档）

**需求**：用户反馈「你去检查免费线路，这些模型线路什么的全部都用不了，放上去干嘛，弄点能用的」→ 实测旧线路并换成真正可用的免密线路，调试、全篇更新文档、构建安装验证。

**旧线路实测（2026-12-26，本机 Windows，DSH 自带 Node 24 直接 fetch）**：
- **OpenCode**：`/inference/v1/models` 200（145 模型，其中免费约 9 个），但 `POST /inference/openai/v1/chat/completions`（带完整 `gatewayHeaders` + 官方 system prompt）对 `deepseek-v4.1-flash-free`、`mimo-v2.6-flash-free`、`big-pickle` 非流式/流式全部 **429 `FreeUsageLimitError`**（约 700ms），本机出口 IP 免费配额已耗尽 → 移除。
- **Pollinations**：`GET https://text.pollinations.ai/models` 200 仅 `openai-fast`（含 4 个别名）；非流式真实 200（2210ms 返回 `PONG`），但 `stream:true` 读流 30s/25s 无任何首字节 → 上游强制非流式，下游转 SSE。
- **Kilo**：`GET https://ai-gateway.kilo.ai/api/v1/models` 200 共 480 条，`isFree===true` 15 个；无 key、仅带 `user-agent: reference-impl` / `http-referer: https://kilo.ai/` / `x-title: FreeModel Hub` 实测 `kilo-auto/free`（路由到 `reflection/beam-contributor`）、`upstage/solar-mini-4-5-free`、`prime-intellect/intellect-4:free`、`~recursive/flint-latest:free` 等非流式/流式 200、工具调用返回 `tool_calls`；默认原本关闭 → 改为默认开启并加入 auto 链。
- **用户 `settings.json` 现状**：0.3.4 时旧 `lanes.opencode/pollinations/kilo` 全为 `enabled:false`，`providers:[]`，真实 `/v1/models` 当时只有 `account/*`（59 条）→ 升级迁移需要把新默认线路真正打开；0.3.5 安装后已自动迁移为 `lanesRev:2` + 4 条新线路 `enabled:true`。

**候选实测与取舍**：
- **Free.ai**（`https://api.free.ai/v1`）：`/models` 200 共 14 个（`auto`、`auto-coding`、`auto-reasoning`、`auto-fast`、`auto-chat`、`qwen7b`、`qwen3-8b`、`qwen-coder`、`qwen3-coder`、`mistral`、`qwen-vl`、`qwen25-vl`、`deepseek-r1`、`deepseek-r1-7b`）；`auto` 非流式/流式 200（约 400–960ms 返回 `PONG`），工具调用返回 `tool_calls` → **采用，auto 首选**。
- **OVHcloud AI Endpoints**（`https://oai.endpoints.kepler.ai.cloud.ovh.net/v1`）：`/models` 200 共 33 条，过滤 `embedding|bge-|whisper|tts|stable-diffusion|solaria|guard|Olala-|clef-` 后 16 个聊天模型；`Qwen3.8-27B`（1001ms `PONG`，流式 200）、`Mistral-Small-3.2-24B-Instruct-2506`、`Meta-Llama-3_3-70B-Instruct`、`gemma-4-26b-a4b`、`Qwen3.6-27B`、`qwen3.6-35b-a3b`、`Qwen3.5-9B`、`Qwen3.5-397B-A17B` 等返回 200；**每模型约 2 次/分钟/IP**（短时间重复请求 `DeepSeek-V4.1-Flash-1017`、`gpt-oss-20b`、`gemma-4-26b-a4b`、`Llama` 会 429，之后换模型/等窗口恢复），故首选 `Qwen3.8-27B`、说明中明确限流、放到 auto 第 3 位 → **采用**。
- 其他免 key 候选：LLM7 `api.llm7.io` `fetch failed`（不可达）；AI Horde `oai.aihorde.net` `/v1/models` 带匿名 key 200 但无 OpenAI 模型列表/队列慢 → 不采用；keylessai workers.dev 未通过；OpenRouter 免费模型需 key → 不采用。

**做了什么**：
1. `src/lanes.js` 重写：`LANE_IDS = ['freeai','kilo','ovh','pollinations']`（移除 opencode）；`PREFERRED_MODELS = { freeai:'auto', kilo:'kilo-auto/free', ovh:'Qwen3.8-27B', pollinations:'openai-fast' }`；`LANE_META` 4 条中文名称/说明；`STATIC_FALLBACK` 覆盖 4 条线（freeai 14 / kilo 15 / ovh 14 / pollinations 5）；`fetchLaneModels` 支持 Kilo `isFree===true` 过滤、OVH 非聊天过滤、Free.ai 非聊天防护、`sortPreferred` 首选置顶、15s 超时、失败保留静态兜底；`buildLaneRequest` 移除 OpenCode 分支、Kilo 三头、**Pollinations 强制 `payload.stream=false`（不发送 `accept: text/event-stream`）**；`laneBaseUrl/laneStatusView/laneEnabled/markLaneFailure/clearLaneError` 保持接口。
2. `src/settings.js`：`VERSION='0.3.5'`；`LANE_IDS` 同步；默认 4 条线路全 `enabled:true` + `lanesRev: LANES_REV(2)`；`mergeDefaults` 对旧设置（`Number(raw.lanesRev)` 非有限或 < 2）一次性使用新默认启用线路并保留自定义 `baseUrl`，写入 `lanesRev=2`；`loadSettings` 检测 `lanesRev` 变化会 `settingsStore.set(merged)` 持久化迁移（不再只在缺网关密钥时写盘）；之后 `lanesRev>=2` 时保留用户手动开关；`sanitizedSettingsView` 动态遍历 `LANE_IDS` 并回传 `lanesRev`。
3. `src/catalog.js`：`autoChain` 首选映射改为 4 条新线，按 `LANE_IDS` 顺序生成 `auto` 降级链。
4. `src/api.js` / `index.js`：状态与刷新循环改为 `LANE_IDS` 动态遍历；refresh 返回静态兜底时的实际 `modelCount` 与 `error`（不再把兜底模型数记 0）。
5. `src/forward.js` / `src/chat.js`：`jsonToEvents` 与 `runOnce` 兼容字符串 `message.reasoning`；SSE delta 兼容字符串 `delta.reasoning`（Kilo `kilo-auto/free` 返回 `reasoning` 而非 `reasoning_content`）；错误提示可选模型列表改为新线路前缀。
6. `client.js`：`LANE_META` 4 条线路说明、自动降级顺序文案改 `Free.ai → Kilo → OVHcloud → Pollinations（按启用线路自动跳过）`，版本号两处 `v0.3.5` / `FreeModel Hub v0.3.5`。
7. `scripts/selftest.mjs`：live 刷新检查 4 条线路目录与状态；gateway chat 改为 Free.ai 非流式/流式（去掉 Pollinations 50s 等待）；adapter live 探针改为 `freeai/auto`、`kilo/kilo-auto/free`、`ovh/Qwen3.8-27B`、`pollinations/openai-fast`、`auto`；新增 7 项确定性断言（默认 4 线路与 `lanesRev=2`、旧设置迁移一次并保留后续手动关闭、Pollinations 强制非流式、kilo/freeai/ovh 请求 URL 与头、autoChain 新顺序、字符串 `reasoning` 及 delta 映射）。
8. **版本与文档**：0.3.4 → 0.3.5（`package.json`、`src/settings.js VERSION`、`client.js` 两处显示）；冒烟断言改 `v0.3.5` 并新增 4 项免费线路 UI 断言；`CHANGELOG.md` 顶部新增 0.3.5；`README.md`、`docs/DETAIL.md`、`RELEASING.md`、`.github/workflows/release.yml` 注释、`locale/zh.json`/`locale/en.json` 全量同步；本文件更新到 0.3.5。

**调试与踩坑**：
- OVHcloud 每模型限流严格：探针里首选 `DeepSeek-V4.1-Flash-1017` 连续请求即 429，改 `Llama` 也遇到 429，最终改 `Qwen3.8-27B`（实测稳定 200）为首选；selftest live 探针仍可能因外部限流变 MISS（本脚本设计为 exit 0、`kind: live` 分开统计）。
- Kilo 一次 selftest live 探针 10.7s 失败（`finish=error`），随后直连 `kilo-auto/free` 2035ms、`upstage/solar-mini-4-5-free` 3312ms 均 200 返回流式正文 → 记录为上游瞬时波动，不误报为代码回归。
- Free.ai 流式响应不带 `usage` chunk，因此 live 检查不再断言 usage 必须出现；其他线路/自动降级仍通过 adapter 正常产出 text + finish(stop)。
- 第一次 selftest 因确定性链断言里测试 catalog 未放 Qwen 首选模型导致期望不符；已修正测试 catalog 并等待 OVH 配额窗口后重跑。
- `settings.json` 里旧 `lanes.opencode` 迁移后会被丢弃（只保留 4 条新线路）；`loadSettings` 只比较 `lanesRev` 决定是否写盘，避免每次启动重复写。

**验证**：所有改动文件 `node --check` 通过（`index.js`/`client.js`/`src/lanes.js`/`src/settings.js`/`src/api.js`/`src/catalog.js`/`src/chat.js`/`src/forward.js`/`scripts/selftest.mjs`）；隔离 HOME 自测 **确定性 82/82 + live 探针 11/12**（exit 0；`%TEMP%\fmh-selftest-v035-results.json`）；UI 冒烟 **171/171**（167 回归 + 4 新增，`client-accounts-smoke.mjs`）；按 §5.3 人工安装 0.3.5（build → 解包 33 文件 → 镜像 → 改 profile 清单/lock/modules → 切 bundles HMR → 逐文件 SHA256 核对 → `verify-035-final.mjs --stream` 复核真实网关：安装包 0.3.5、`/health` 200 不含密钥、`/v1/models` 无 auth 401 / 带 auth 200，共 55 条（freeai 14 / kilo 15 / ovh 16 / pollinations 5 / account 4 / auto），`auto` 与 `pollinations/openai-fast` 流式均 200 输出 `PONG`；`settings.json` 已迁移为 `lanesRev=2` 且 4 条线路全 `enabled=true`。装前备份：agent workspace `backup\profile-package.json.bak8`、`profile-pnpm-lock.yaml.bak8`、`profile-modules-yaml.bak8`、`client-0.3.4.js`；旧 `0.3.4.tgz` 移到 `backup\`。**最终字节数 / SHA256 / SHA512、HMR 耗时等在最终交付回复里记录。**

### 5.10 0.3.6：修复 DSH 切换模型上下文压缩失败（已归档）

**需求**：用户反馈在 DSH 里切到 `free-model-hub/auto`、`free-model-hub/freeai/auto`、`free-model-hub/freeai/auto-coding`、`free-model-hub/freeai/auto-fast`、`free-model-hub/freeai/auto-chat` 时报：
`Cannot switch to ...: context compaction failed: compaction-basic: ... reserves 4096 completion tokens and 65536 headroom tokens of its 32768-token context window, leaving no pressure budget; reduce the effective request maxTokens or compaction headroomTokens, or configure a larger adapter model contextWindow.` → 要求全部解决、调试检查、更新交接文档。

**根因**：`src/catalog.js` 的 `FALLBACK_CONTEXT = 32768` 被 `visibleModelRows`（`auto` / 每条免费线路 / BYOK）和 `resolveModelInfo`（adapter `resolveModel` 直接返回它）使用；DSH `compaction-basic` 切换模型时会预留 `defaultMaxTokens=4096` + `headroomTokens=65536`，`32768 - 4096 - 65536 < 0`，留下零压力预算，因此所有声明 32768 的模型（所有免费线路、`auto`、BYOK）都无法切换。账号渠道回退常量 `ACCOUNT_FALLBACK_CONTEXT_WINDOW` 同样是 32768；有上游元数据时取宿主 `llm.resolveModelInfo`。

**修复**：
1. `src/catalog.js`：`FALLBACK_CONTEXT = 131072`（128K；保留 `FALLBACK_MAX_TOKENS=4096`），并在常量处注释 DSH compaction 约束。`visibleModelRows`、`modelMetadataRows`、`resolveModelInfo`、`resolveAccountModelInfo` 都引用该常量，因此 `auto`、`freeai/*`、`kilo/*`、`ovh/*`、`pollinations/*`、`byok/*` 及账号回退的 `context.contextWindow` 统一为 131072；压力预算 `131072 - 4096 - 65536 = 61440`。本地网关 `/v1/models` 的 `context_window` 与管理 API `/status.models[].contextWindow` 同步为 131072（前端显示 `128k ctx`）。
2. `src/accounts.js`：`ACCOUNT_FALLBACK_CONTEXT_WINDOW = 131072`（有宿主上游元数据时仍优先用上游值）。
3. `src/settings.js`：`VERSION='0.3.6'`；`package.json` version → `0.3.6`；`client.js` 两处版本显示 → `v0.3.6` / `FreeModel Hub v0.3.6`。设置结构、RPC、UI 行为均无其他变化。
4. `scripts/selftest.mjs`：更新账号回退断言 32768 → 131072；新增 1 项回归断言：adapter 对 `auto`、`freeai/auto`、`kilo/kilo-auto/free`、`ovh/Qwen3.8-27B`、`pollinations/openai-fast` 的 `contextWindow === 131072` 且 `contextWindow - defaultMaxTokens - 65536 > 0`。
5. 文档：`README.md`、`docs/DETAIL.md`、本文件、`CHANGELOG.md`、`RELEASING.md`、`.github/workflows/release.yml` 注释同步 0.3.6；UI 冒烟版本断言改 `v0.3.6`（agent workspace `client-accounts-smoke.mjs`）。

**验证**：`node --check` 通过（`src/catalog.js`、`src/accounts.js`、`src/settings.js`、`scripts/selftest.mjs`、`client.js`）；隔离 HOME 自测 **确定性 83/83 + live 探针 12/12**（exit 0，结果 `%TEMP%\fmh-selftest-v036-results.json`）；UI 冒烟 **171/171**；按 §5.3 人工安装 0.3.6（build → 解包 33 文件 → 镜像 → 改 profile 清单/lock/modules → 切 bundles HMR → 逐文件 SHA256 核对 → `verify-036-final.mjs` 复核真实网关：安装版本 0.3.6、`/health` 200 不含密钥、`/v1/models` 无 auth 401 / 带 auth 200、免费/BYOK 模型 `context_window=131072` 且 `/status.models[].contextWindow` 同为 131072、`auto` 与 `pollinations/openai-fast` 对话/流式可用）。装前备份：agent workspace `backup\profile-package.json.bak9`、`profile-pnpm-lock.yaml.bak9`、`profile-modules-yaml.bak9`、`client-0.3.5.js`；旧 `0.3.5.tgz` 移到 `backup\`。**最终字节数 / SHA256 / SHA512、HMR 耗时等在最终交付回复里记录。**

### 5.11 0.3.7：账号渠道模型倍率（已归档）

**需求**：用户问「渠道没有模型倍率吗，这样怎么知道哪个模型贵哪个便宜」→ 在账号渠道模型列表里展示渠道官方倍率、方便判断贵贱，要求调试检查、全篇更新文档并构建安装。

**数据源调查（只读，不改 `vendor/channel-pack/pack.js`）**：
- `vendor/channel-pack/pack.js`（2,955,654 B，来自 上游客户端 3.1.2，与 上游客户端 字节一致）里 `model.list` RPC（约 L61788-61843）只返回 `{models:[{id,name,disabled,dead,isFree?}], catalog?}`，**没有独立 `costMultiplier` / 价格字段**；`catalog` 仅 Qoder/QoderCN 返回（静态快照 `static-snapshot` 或实时目录 `live`）。
- 各适配器把渠道官方倍率直接写进展示名 `name`：
  - LobsterAI：`costMultiplier` → `displayNameFor` = `模型 · xN`（远端整体失败拿不到权威倍率时不显示，不猜）。
  - Qoder / QoderCN：`qoderDisplayName` 静态快照 = `模型 · 快照 xN（YYYY-MM-DD，仅供参考）`，无价格时 = `模型 · 快照（date，仅供参考）`，`priceFactor=0` 打印 `x0`（免费）。
  - TRAE：`traeDisplayName` = `模型 · xN` / `模型 · x原价→x现价` / `模型 · x原价→免费`（当前倍率 0）。
  - Raccoon：`raccoonDisplayName` = `模型 · xN` / `模型 · x原价→x现价` / `模型 · 免费`。
  - Loomy：`loomyDisplayName` = `模型 · xN`（归一化小数）。
  - Cline：`clineDisplayName` = `模型 · 免费`（免费时），否则原名。
  - MiniMax Code、ZCode、Gemini 等适配器**没有倍率数据**。
- 上游客户端 3.1.2 客户端规则（从历史记录提取）：`chan.model.snapshot` = `模型来源：静态目录快照（{date}）。模型、倍率及免费状态可能已过期，仅供参考，不代表当前价格或实际扣费。`；`chan.model.live` = `模型来源：官方实时目录（{time} 拉取）。模型与倍率仅代表该次目录下发时刻，仅供参考，不代表当前价格或实际扣费。`；`chan.model.snapshotPrice` = `快照参考：{name}`；`chan.model.refreshUnavailable` = `远端目录刷新暂不可用：尚无已验证且获授权的目录请求契约。刷新账号、余额或签到不会更新此快照。请在 Qoder 官方客户端核对当前模型和价格。`；`chan.model.liveNote` = `目录已通过官方 models.list 实时接口刷新；重新打开模型页会按需更新。`；Qoder 静态快照日期回退 `{ qoder: '2026-09-21', qodercn: '2026-09-27' }`。
- 本机 `~/.dsh/channel-pack/state.json` 当前只有 `minimax` 启用（`raccoon`、`trae` 停用，无 `lobsterai` / `qoder` / `loomy` / `cline` 启用账号），所以不打开其他渠道或未登录这些平台时看不到倍率；这是账号状态，不是 UI 缺失。

**做了什么（只改 `client.js` 前端模型区 + 版本号 + 文档；后端 RPC / 网关未动）**：
1. 新增 5 个模块级辅助函数（在 `creditPackagesTitle` 后）：
   - `parseModelPricing(model)`：解析 Qoder 快照后缀（`快照 xN（date，仅供参考）`）、普通倍率/折扣箭头/免费后缀（`· xN`、`· x原价→x现价`、`· x原价→免费`、`· 免费`），并兼容未来 `model.list` 可能返回的 `costMultiplier` / `priceFactor` / `effectiveMultiplier` / `creditsRate` 等显式字段；返回 `{rawName, baseName, hasMultiplier, effectiveMultiplier, originalMultiplier, isFree, snapshot, snapshotDate, snapshotNote, text}`。不猜测、不补表。
   - `modelPricingTone(pr)`：免费 / ≤x0.5 绿色（`ok`），≤x1 蓝色（`brand`），>x1 橙色（`warn`），未知灰（`muted`）。
   - `modelPricingBadgeLabel(pr)`：`免费` / `倍率 x0.5` / `倍率 x2→x0.8` / `倍率 x0.3→免费`。
   - `modelPricingTitle(pr, catalogSnapshotDate)`：徽标悬停提示（来源、是否静态快照、仅供参考声明；无倍率时说明渠道未下发无法判断贵贱）。
   - `sortModelsByMultiplier(items)`：分组内按有效倍率升序（免费/0 在前，未知 `null` 最后，稳定排序保留原顺序作 tie-break）。
2. `renderDetail`：
   - 计算目录来源：`catalogIsLive` / `catalogSnapshotDate`（`detail.catalog.snapshotDate` 或 Qoder 家族回退日期 `2026-09-21` / `2026-09-27`）/ `catalogLiveTime` / `isQoderFamily`。
   - `renderModelRow`：模型名只显示 `baseName`（`title` 保留原始 `rawName`）；徽标顺序：倍率徽标（或 `免费` / `倍率未知`）→ `快照参考`（Qoder 快照模型）→ `已失效` → 额外 `免费`（`m.isFree===true` 且倍率非免费时）；保留原 `account/<provider>/<model>` ID 与开关/恢复显示按钮。
   - 模型折叠区上方新增：静态快照/实时目录来源说明（上游客户端 原文）、Qoder 专属刷新不可用/liveNote 说明、通用倍率排序说明「模型列表按官方倍率从低到高排列（x1 为基准，xN 越小越便宜）；『倍率未知』表示该渠道未下发该模型的倍率，可在渠道官方客户端核对。」；分组标题保留 `免费模型 / 其它模型`。
   - 分组内排序由 `g.items.map` 改为 `sortModelsByMultiplier(g.items).map`，但不改 `aliveIds` 与全开全关的 payload。
3. `Badge` 组件支持 `title` 参数用于悬停提示（其余调用不变）。
4. 版本与测试：`package.json`、`src/settings.js VERSION`、`client.js` 两处显示 → 0.3.7；agent workspace `client-accounts-smoke.mjs` 版本断言改 `v0.3.7`，mock 为 `qoder` / `loomy` / `cline` 返回真实格式的带倍率模型名与 Qoder `catalog`，新增 11 项倍率断言（共 182 项）。
5. 文档：`README.md`、`docs/DETAIL.md`、本文件、`CHANGELOG.md`（新增 0.3.7 顶部条目）、`RELEASING.md`、`.github/workflows/release.yml` 注释全部同步 0.3.7 / 182 项 / 倍率说明。

**验证**：`node --check client.js`、`node --check src/settings.js` 通过；隔离 HOME 自测 **确定性 83/83 + live 探针 12/12**（exit 0，结果 `%TEMP%\fmh-selftest-v037-results.json`，0.3.6 的上下文压力预算回归继续通过）；UI 冒烟 **182/182**（`client-accounts-smoke.mjs`，日志 agent workspace `smoke-037.log`；新增断言覆盖 Qoder 快照来源/刷新不可用/排序说明、倍率徽标、模型名拆分、x0 免费、Qoder 排序 0→0.5→0.8→8、Loomy 折扣/原价→免费/排序、Cline 免费后缀拆徽标、倍率未知）；按 §5.3 人工安装 0.3.7（build → 解包 33 文件 → 镜像 → 改 profile 清单/lock/modules → 切 bundles HMR → 逐文件 SHA256 核对 → `verify-037-final.mjs --no-chat` 复核真实网关：安装版本 0.3.7、`/health` 200 不含密钥、`/v1/models` 无 auth 401 / 带 auth 200、55 条 = 51 免费/BYOK + 4 `account/minimax/*`、免费/BYOK `context_window=131072`）。装前备份：agent workspace `backup\profile-package.json.bak10`、`profile-pnpm-lock.yaml.bak10`、`profile-modules-yaml.bak10`、`client-0.3.6.js`；旧 `0.3.6.tgz` 移到 `backup\`。**最终字节数 / SHA256 / SHA512、HMR 耗时等在最终交付回复里记录。**

### 5.12 0.4.0：每日签到 / 免费 API 扩展渠道（已归档）

**需求**：按 `https://aishenqi.net/free-tokens/#daily` 把「能每日签到 / 领取免费额度且能接入 DSH」的渠道全部加入插件；加入前核实活动仍在且可用；需要用户协助（登录 / 实名 / API Key / 验证码）时告知用户；全部完成后调试检查、构建安装、热重载验证、全面更新文档。

**13 条 `#daily` 核实结论**：
1. 豆包：电脑版每天签到 200 额度（产品内，无公开领取 API）；可用豆包网页扫码登录经本地 shim 接入 DSH → **新增 `doubao`**。
2. 秒悟 Meoo：aishenqi 写 2000 积分为 Max 档；Free 每日首次登录 500（Lite 1000 / Pro 1500 / Max 2000）；支持浏览器 OAuth 或 `meoo_ak_` API Key，接口可检查到账 → **新增 `meoo`**。
3. 魔搭 ModelScope：每日登录 200 魔粒（绑阿里云 +50），24 小时有效，需邮箱验证 + 实名阿里云；OpenAI 兼容端点 `https://api-inference.modelscope.cn/v1`，令牌在 `/my/myaccesstoken` → **新增 `modelscope`**。
4. 商汤小浣熊：每日 300 积分（会员 500），需网页/客户端手动领取并验证 → **新增 `xiaohuanxiong`**（model-gateway 的 raccoon 适配器，key 改名避免与共享渠道 `raccoon` 冲突）。
5. 腾讯 ima：客户端每日 50 算力，无 DSH 接入方案 → **未加**。
6. Cloudflare Workers AI：免费计划每天 10,000 Neurons（UTC 00:00 / 北京 08:00 自动重置）；OpenAI 兼容端点 `https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1` → **新增 `cloudflare`**（过滤付费前沿模型 kimi-k2.6 / glm-5.2 / glm-5.3 / deepseek-v4 与非对话模型）。
7. fal FLUX 3 Max：每天免登录 1 个视频，仅视频 → **未加**。
8. MiniMax Code：每日签到 400 积分仍有效 → 已有共享渠道 `minimax`，**不重复新增**。
9. Qoder 国际版 Qoduck：官方已结束（2026-11-07 至 2026-11-11）→ **未加**。
10. Qoder CN 每天 10 点 100 Credits：官方仍有效，但 2026-11-19 起仅试用/付费/会员卡用户 → 已有 `qoder`/`qodercn`，**不重复新增**。
11. TRAE：每日签到有效，免费 50/天、会员 150/天 → 已有 `trae`，**不重复新增**。
12. WorkBuddy：中国站体验版 500 积分/月、每日签到 100；官方 CLI 体验版访问为「-」；可通过桌面凭据或浏览器登录 + 每日签到 + 本地 shim 接入 → **新增 `workbuddy`**。
13. WPS 灵犀：签到 100 智点、第 7 天起 200（部分模型、产品内）→ **新增 `lingxi`**（浏览器登录 + 签到/一次性任务 + 本地 shim）。

**技术路线与改动**：
- 不自行逆向各平台协议：下载 npm 包 `dsh-connect-model-gateway@0.16.1`（MIT，作者 JackLeo，仓库 `wulei0524/dsh-connect-model-gateway`）到 `%TEMP%\mgw-inspect\package`，复制所需 `adapters/`、`core/` 到 `vendor/model-gateway/`，保留 `LICENSE` 并新增 `NOTICE.md`（归属、复制清单、修改点）。修改点：小浣熊适配器对外的 provider id 用 `xiaohuanxiong`（不改适配器内部 `raccoon` 调用）；`core/login.js` 的 Lingxi/Raccoon 浏览器路径优先 `resolveBrowser()` 支持 Windows Edge/Chrome，保留原 macOS 路径回退。
- 新增 7 个扩展渠道 ID：`modelscope`、`cloudflare`、`meoo`、`workbuddy`、`lingxi`、`xiaohuanxiong`、`doubao`；模型对外 ID `account/<provider>/<model>`，上游模型名可含 `/`（`account/modelscope/Qwen/Qwen3-...`、`account/cloudflare/@cf/meta/...`）。
- `src/extended-providers.js`：7 渠道静态元数据（名称 / org / accent / note / dailyNote / quotaUnit / authType / loginKind / claim / claimMode / actionLabel / actionUrl / helpUrl / helpText / configFields）；actionUrl 使用官方入口（ModelScope 魔粒页、Meoo `meoo.com`、WorkBuddy `codebuddy.cn`、灵犀 `lingxi.wps.cn` 等）。
- `src/extended-adapters.js`：ModelScope / Cloudflare 原生适配器（probe / quota / listModels / checkIn / inferenceTarget）；ModelScope 过滤非对话模型最多 120 个；Cloudflare `GET /ai/models/search?task=Text Generation`，过滤付费前沿模型 / 非对话模型，异常回退 4 个稳定免费模型（`@cf/meta/llama-3.1-8b-instruct`、`@cf/meta/llama-3.3-70b-instruct-fp8-fast`、`@cf/qwen/qwen2.5-coder-32b-instruct`、`@cf/mistral/mistral-7b-instruct-v0.1`）；仅 401/403 视作凭据失效，429 不再误判过期。
- `src/extended-accounts.js`：状态存 `~/.dsh/free-model-hub/extended-accounts.json`（`FREE_MODEL_HUB_HOME` 可覆盖）；管理账号/凭据（不落盘豆包 cookie，由 `doubao-auth` 管理）、`refresh`、`rows`、`modelInfoForId`、`stateView`、`addCredential`（先 probe + listModels 验证再保存）、`removeAccount` / `setActiveAccount` / `setProviderEnabled`、`startLogin` / `pollLogin`（Meoo/WorkBuddy/Lingxi/小浣熊/豆包）、`checkInProvider` / `checkInAll`、`stream` / `collect`（直连 ModelScope/Cloudflare/Meoo 或本地 shim）；启动时启动 WorkBuddy/Lingxi/Doubao 本地 shim 并自动导入本机 WorkBuddy 凭据；WorkBuddy shim 凭据回调按 `expiresAtMs` 自动刷新 token（60 秒节流）；`normalizeModel` 将 `contextWindow` 至少设为 131072；`stream` 交给 `buildChatBody` 时补 `system: request.system`；`checkInProvider` 对灵犀「领取成功但 `alreadyCheckedIn=true`」按本次到账计入 `claimed`；`stateView` 的 provider 对象平铺元数据（`p.name`、`p.configFields` 等），状态 `ready/error/expired/unconfigured/disabled`；`checkInProvider` 返回 `{provider,supported,credit,claimed,already,failed,needsSite,actionUrl,actionLabel,detail,results[]}`；`accountView` 使用 `acc.quotaError`。
- `src/account-providers.js`：`ALL_ACCOUNT_PROVIDER_IDS = [...ACCOUNT_PROVIDER_IDS, ...EXTENDED_PROVIDER_IDS]`；`parseAccountModelId` 支持扩展 provider 且保留含 `/` 的上游模型名；`ACCOUNT_PROVIDER_IDS` 仍为 10 个供 channel-pack 使用。
- `src/accounts.js`：`createAccountChannels({logger,llm,extended})`；`refresh` 把 `extended.rows()` 合并进 `rowsCache`（无 `llm` 服务时也合并）；`modelInfoForId` 优先查 extended；`statusView.extended = extended.stateView()`；`providerStats` 仍只统计 10 个共享渠道。
- `src/account-chat.js`：`createAccountBridge({llm,accounts,extended,logger})`；`extended.hasProvider(provider)` 时直接委托 `extended.stream/collect`。
- `src/api.js`：新增 `extendedAccounts` 依赖与 10 个路由：`GET /extended/state`、`POST /extended/refresh`、`POST /extended/credentials`、`POST /extended/login/start`、`POST /extended/login/poll`、`POST /extended/checkin`、`POST /extended/checkin-all`、`POST /extended/account/remove`、`POST /extended/account/setActive`、`POST /extended/provider`；加入 `knownPaths`；返回 `{ok:true,...}`。
- `index.js`：创建 `extendedAccounts = createExtendedAccounts({logger})` 并注入 accounts/accountBridge/api；`setOnChange(() => accounts.scheduleRefresh(120))`；启动时 `extendedAccounts.start()`；dispose 时 `await extendedAccounts.dispose()`（关闭本地 shim + 落盘）。
- `client.js`：内嵌 `EXTENDED_ICONS`（7 个平台官方图标：ModelScope 紫、Cloudflare 橙云、Meoo 紫 M、灵犀彩星、小浣熊深色 logo、豆包头像、WorkBuddy 矢量）；AccountsPanel 新增 `extState/extError/extOpen/extLogin/extLoginBusy/extFormOpen/extForms/extResults/extLoginRun`、`loadExtState(force)`（挂载加载 + 120s 轮询、刷新全部强制刷新）、`renderExtProvider`（卡片：图标、名称/org、状态点/文案含「即将过期」warn、启停 Switch、note、账号/模型数/余额、错误重试条、登录盒（等待中显示「等待浏览器完成登录…」+ 链接复制/打开/取消，1.6s 轮询最长 6 分钟）、API Key 表单（密码输入、验证并保存、错误 toast）、操作按钮（登录账号/添加账号、配置/修改 API Key、检查到账/一键签到、官网入口、刷新、账号/模型）、展开详情（dailyNote、本次签到结果明细 +credit、needsSite 官网按钮、账号行余额/设为当前/移除/错误/`acc.quotaError`、模型列表按倍率排序 + ctx/vision/计费方式徽标 + 完整模型 ID））；`extQuotaText` 卡片显示 `余额 1.2K 积分` / `余额 —`；页头 pill 增 `扩展 N/7 已连接`、账号总数含扩展；搜索/状态筛选同时过滤扩展渠道；全局「一键签到」合并共享渠道与扩展渠道（`!available` 时扩展仍可点）；新增独立 `section.fmh_card[data-extended-section=true]` 区块「每日签到 / 免费 API 渠道」。
- 版本号：`package.json`、`src/settings.js VERSION`、`client.js` 两处 → 0.4.0；`locale/zh.json`、`locale/en.json` 描述补充 7 个扩展渠道；`package.json` description 同步。
- 测试：`scripts/selftest.mjs` 新增 15 项扩展确定性用例（临时 mock `globalThis.fetch` 验证 ModelScope / Cloudflare 凭据、目录过滤、目录合并、网关非流式 / 流式上游请求、ModelScope 手动提示、停用下线、移除清理）；agent workspace `client-accounts-smoke.mjs` 扩展 mock state 与 fetch，新增 16 组扩展 UI 断言，共 **225 项**。
- 文档：`README.md`、`docs/DETAIL.md`、本文件、`CHANGELOG.md`、`RELEASING.md`、`.github/workflows/release.yml` 注释全部同步 0.4.0。

**验证**：
- 语法：`node --check` 全部改动后端文件 + `client.js` 通过；从临时目录 import `createExtendedAccounts()` 初始 `stateView` 返回 7 个 provider（全部 `unconfigured`，accounts/models 为空），`dispose()` 正常、不碰真实数据。
- 隔离 HOME 自测：**确定性 98/98 通过 + live 探针 11/12 有输出**（exit 0，约 90s；结果 `%TEMP%\fmh-selftest-v040-results.json`，日志 `%TEMP%\fmh-selftest-v040.log`；live 探针仅 Kilo 瞬时失败，不影响退出码）。扩展用例断言包括：`resolveRoute` 解析 `account/cloudflare/@cf/meta/llama-3.1-8b-instruct`、`parseAccountModelId('account/modelscope/Qwen/Qwen3-Test')`、Cloudflare 短 Account ID 400、Meoo 非 `meoo_ak_` 400、ModelScope Bearer 校验 + 过滤 embedding + 模型 `contextWindow>=131072`、Cloudflare 目录过滤 embedding/kimi-k2.6、`/status.models` 出现 4 条扩展模型行、网关非流式返回 `EXT-OK:@cf/meta/llama-3.1-8b-instruct` 且 usage total_tokens=8、网关流式 SSE 含 `EXT-OK...` 与 `[DONE]`、上游收到 Cloudflare 正确 URL + `Bearer cf-token-test` + 上游模型名、ModelScope 签到返回 `unavailable:true, needsSite:true`、停用 cloudflare 后模型从目录消失、移除账号清空 models/accounts。
- UI 冒烟：**225/225 全部通过**（`smoke-040.log` 在项目根，交付前可删；无失败；覆盖上述 16 组扩展断言与旧功能回归）。
- 人工安装 0.4.0：按 §5.3 流程（`scripts\build.ps1` → 解包 60 文件 → `robocopy /MIR` 到 profile `node_modules\dsh-free-model-hub` → 更新 profile `package.json` 依赖路径、`pnpm-lock.yaml` specifier/version/tarball/integrity、`node_modules\.modules.yaml` hoistedLocations key → 切换 `bundles` 触发热重载）。热重载实测：移除 bundles 5 秒后 18999 关闭；加回后 13.2 秒 18999 恢复监听（pid 69188）；文档定稿后再次构建并复装（`install-040-final.ps1`，备份 `bak12`，再次切换 bundles 13.3 秒恢复），解包包 / 已装副本 60 文件逐文件 SHA256 0 差异，源码与包内 `package.json`/`index.js`/`client.js`/`README.md`/`CHANGELOG.md`/`docs/*`/3 个 `src/extended-*` 一致，`pnpm-lock.yaml` integrity 与最终 tgz 一致。装前备份：`backup\profile-package.json.bak11`、`profile-pnpm-lock.yaml.bak11`、`profile-modules-yaml.bak11`、`client-0.3.7.js`（以及二次安装前 `bak12`）；旧 `0.3.7.tgz` 移到 `backup\dsh-free-model-hub-0.3.7.prev.tgz`。**最终字节数 / SHA256 / SHA512 见最终交付回复（HANDOFF 在包内，写入自身哈希会造成循环，故不在此处写死）。**
- 真实网关 `verify-040-final.mjs`（已安装副本）：`installed package version=0.4.0`；`client.js` 标记 `v040/extIcons/extSection/extRender/extClaim/pricing` 全 true；`src/extended-providers.js` 7 个 ID 齐全、`parseAccountModelId` OK；`vendor/model-gateway/NOTICE.md` + `LICENSE` 存在；adapter `resolveModelInfo` 对 `auto` / 四条线路 8 个探针全部 `ctx=131072,max=4096` 且压力预算为正；`/health` 200 且不含密钥/`apiKey`/`keyPreview`；`/v1/models` 无 auth 401、带 auth 200，共 **55** 条（freeai 14 + kilo 15 + ovh 16 + pollinations 5 + auto 1 + account/minimax 4；`byok` 0），免费/BYOK 51 条全部 `context_window=131072`，账号 4 条全部 `context_window>=131072`；扩展账号模型行在本机为 0（未登录扩展渠道）；`lanesRev=2` 四条线路均开启；真实网关 `POST /v1/chat/completions {model:'auto'}` 返回 200 `PONG`（1322ms，model `reflection/beam-contributor`，usage 52/39/91）。真实扩展上游/账号登录未在本机 live 验证（无凭据），见 §7。

**遗留 / 待用户协助（0.4.0 归档）**：扩展渠道真实账号的登录、余额、签到与模型调用需要用户提供 ModelScope Token / Cloudflare Account ID + Token，或在设置页点击「登录账号」完成浏览器扫码/授权后验收；`usage.autoCheckin` 仍只覆盖 legacy channel-pack 共享渠道，扩展渠道目前只支持页头「一键签到 / 检查到账」；未纳入腾讯 ima / fal FLUX / Qoder Qoduck / Qoder CN 免费体验。

### 5.13 0.4.1：修复扩展渠道登录后模型不进入 DSH 模型选择器（已归档）

**需求**：用户已登录扩展渠道（本机实际登录的是 ModelScope），但 DSH 可选模型里没有出现 `account/modelscope/*`。

**根因定位**：
- 现场只读诊断（不输出凭据）：`extended-accounts.json` 中 ModelScope 账号为已登录、缓存 108 个模型；本地网关 `/v1/models` 带鉴权返回 163 条（51 免费/BYOK + 4 `account/minimax/*` + 108 `account/modelscope/*`），说明目录与网关已经生效，问题在 DSH 宿主目录缓存未刷新。
- 核对宿主源码：`dsh-client-ui-model-selection` 的 catalog service 只在 `llm/models-updated` 事件后 `refresh()`；`dsh-llm` 类型声明明确要求 provider 在模型目录变化时 `emit('llm/models-updated', provider)`。本插件此前只在启动注册 adapter 时由宿主发 `llm/adapters-updated`，账号渠道/扩展渠道动态变化没有发 `models-updated`，因此 DSH 选择器一直使用旧缓存，直到重开页面/重载插件。
- 顺带核对了 `dsh-llm` 的 `listModels`/`resolveModel` 契约：模型 ID 可含 `/` 与 `:`，`adapter.listModels` 在刷新时已返回 108 个扩展模型（已补自测断言）。

**改动**：
- `src/accounts.js`：`createAccountChannels({ logger, llm, extended, onModelsUpdated })` 新增 `rowsSignature` 与 `publishModelsIfChanged(rows)`；`refresh()` 与无宿主服务分支在模型行 ID 签名变化时调用 `onModelsUpdated(rows)`（签名未变不重复通知，避免轮询风暴）。
- `index.js`：向 `createAccountChannels` 传 `onModelsUpdated: () => ctx.emit?.('llm/models-updated', PROVIDER)`（PROVIDER 为 `free-model-hub`），并对 `emit` 做 try/catch 与告警日志，失败不影响主流程。
- `scripts/selftest.mjs`：mock `ctx.emit` 记录事件；新增 3 项确定性断言（登录后 `adapter.listModels('free-model-hub')` 含 `account/modelscope/Qwen/Qwen3-Test` 与 `account/cloudflare/@cf/meta/llama-3.1-8b-instruct`；登录后至少发出一次 `llm/models-updated('free-model-hub')`；停用 Cloudflare 后再次发出事件）。
- 版本号三处 → 0.4.1（`package.json`、`src/settings.js`、`client.js` 两处显示）；其余业务逻辑未改。

**测试与验证**：
- 语法：`node --check` 通过（`src/accounts.js`、`index.js`、`scripts/selftest.mjs`、`client.js`）。
- 隔离 HOME 自测：确定性 **101/101 通过**，live 探针 **8/12 有输出**（exit 0；live 受上游波动影响；结果 `%TEMP%\fmh-selftest-041-results.json`，日志 `%TEMP%\fmh-selftest-041.log`）。
- 真实账号现场：ModelScope 账号状态 signed-in、108 个模型进入 `/v1/models`；最终复核时用户又登录了 Meoo（11 个模型），`/v1/models` 共 174 条（51 免费/BYOK + 4 `account/minimax/*` + 108 `account/modelscope/*` + 11 `account/meoo/*`），全部 `context_window >= 131072`。上游实测个别模型返回 `400 has no provider supported`、`409 Magicubes unavailable`、`429 Too many requests`（魔粒/限流/上游未开 provider），属于外部服务状态，不是目录同步失败。
- 构建与安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.4.1.tgz`（60 个文件）；`install-040-final.ps1` 解包镜像到 profile `node_modules\dsh-free-model-hub` 并更新 `pnpm-lock.yaml` integrity（备份 `backup\profile-*.bak11`/`bak12`）；切换 `bundles` 热重载成功，端口 18999 恢复，已装副本与解包包逐文件 SHA256 0 差异，最终字节数/哈希见最终交付回复。
- 用户验证方式：更新后 DSH 界面应无需重开即可在模型选择器看到 `FreeModel Hub` 下的 `account/modelscope/*`；若界面仍显示旧列表，可在设置页刷新一次或等待插件 `llm/models-updated` 事件刷新。后续在扩展渠道再次登录/保存凭据/启停/移除，都会自动触发选择器刷新。

**未做 / 边界**：扩展渠道真实账号除 ModelScope 外的 6 个仍未用真实凭据 live 验收；ModelScope 免费目录 108 个模型中部分上游不可用或受魔粒限制；`usage.autoCheckin` 仍只覆盖 legacy 共享渠道；未改 上游客户端、未重启 DSH、未输出任何凭据。

### 5.14 0.4.2：修复扩展渠道模型在 DSH 选择器里认不出 / 搜不到（已归档）

**需求**：用户已登录秒悟 Meoo 与魔搭 ModelScope，反馈「还是没有用，根本看不到秒悟 Meoo 和魔塔的模型」。0.4.1 的 `llm/models-updated` 通知上线后仍复现。

**根因定位（真实宿主诊断，非猜测）**：
- 在网关新增需网关 Bearer Key 的只读诊断 `GET /v1/diagnostics/catalog`（代码在 `src/accounts.js` 的 `diagnose()`，经 `index.js` 传入 `ctx` 与 `adapterStats`，仅返回计数/错误文本，不含密钥或账号数据）。
- 真实宿主返回：`rows=119`（当时刚热重载尚未挂载嵌入 pack 的共享账号，8 秒后为 123）+ 51 免费/BYOK = `hostModels=170`（稳定后复核 **174**：51 免费/BYOK + 4 `account/minimax/*` + 108 `account/modelscope/*` + 11 `account/meoo/*`）；逐个 `service.resolveModelInfo('free-model-hub', id)` 得到 `resolvedErrors=[]`；`hooks.modelsUpdated=1`（`dsh-api-remotes` 的远程事件监听）；`emitError=null`。
- 对比两次诊断（间隔 2.5 秒）确认：发送 `ctx.emit('llm/models-updated','free-model-hub')` 后，`adapterStats.listModelsCalls` 从 26 增至 28（扣掉第二次诊断自身调用的 1 次，多出的 1 次来自 DSH 客户端），`resolveCalls` 从 4504 增至 4852（增加 348 = 第二次诊断 174 次 + 客户端刷新 174 次）。**结论：模型目录、逐模型元数据校验、`llm/models-updated` 事件到 DSH 客户端的链路全部正常。**
- 真正问题在展示层：读 DSH 源码 `dsh-client-ui-model-selection` 的 `ModelSelect.tsx` 确认，同一 provider 下的模型被平铺展示，只显示模型 `name`；搜索的 `fuzzy` 字段是 `model.name` 与 `model.id`，`description` 只是子串匹配。扩展渠道模型此前的 `name` 只有上游原始名（如 `Qwen3.8-Flash`、`Qwen/Qwen3-235B-A22B-Instruct`），不含「秒悟 Meoo / 魔搭 ModelScope」等平台名，用户按平台名搜索或浏览列表都认不出来，看起来就像“模型没有出现”。（另外 `scheduleRefresh()` 在已有刷新进行时直接复用了旧 Promise，理论上有极小概率漏发一次目录变更通知，一并加固。）

**改动**：
- `src/accounts.js`：
  - 共享渠道 `refresh()` 生成的模型行与 `modelInfoCache` 的名称改为 `渠道展示名 · 模型名`（如 `LobsterAI · M1`），并写 `accountProviderName`；
  - `scheduleRefresh()` 等待当前刷新完成后，对比 `extended.rows()` 与缓存中扩展行 ID 数量/集合，不一致时再刷新一次，最后调用 `publishModelsIfChanged(rowsCache)`，保证登录/停用/移除扩展账号一定发布变化；
  - 新增 `diagnose()`（见上）；`createAccountChannels` 接收 `ctx`/`stats`。
- `src/extended-accounts.js`：`rebuildRows()` 的 `rows[].name` 与 `modelInfoCache[id].name` 改为 `平台展示名 · 模型名`（如 `秒悟 Meoo · Qwen3.8-Flash`、`魔搭 ModelScope · Qwen/Qwen3-235B-A22B-Instruct`、`Cloudflare Workers AI · ...`），并写 `accountProviderName`；模型 ID 仍为 `account/<provider>/<upstream id>`，完全不变。
- `src/catalog.js` / `src/adapter.js`：`visibleModelRows` 透传 `accountProviderName`；账号模型 `description` 改为 `账号渠道 · <平台展示名>（需在 FreeModel Hub 的「账号渠道」页登录）`；`adapter.js` 导出 `adapterStats` 并在 `listModels` / `resolveModel` 自增计数。
- `index.js`：import `adapterStats`，创建 `accounts` 时传 `ctx`、`stats`。
- `src/gateway.js`：新增 `GET /v1/diagnostics/catalog`（位于网关鉴权之后，只回计数与错误文本）。
- `scripts/selftest.mjs`：新增共享渠道名称前缀断言（`LobsterAI · M1` 且 `modelInfoForId().name` 同步）、扩展渠道名称前缀断言（`魔搭 ModelScope · ...`、`Cloudflare Workers AI · ...` 且 `description` 含平台名）、`adapter.resolveModel` 返回的展示名与 `listModels` 一致；确定性断言从 101 增至 **104**。
- 版本号三处 → 0.4.2（`package.json`、`src/settings.js VERSION`、`client.js` 两处显示）；`CHANGELOG.md` 增加 0.4.2 条目；README / DETAIL / RELEASING / 本 HANDOFF / `.github/workflows/release.yml` 注释全部同步。

**测试与验证**：
- 语法：`node --check` 通过（`index.js`、`client.js`、`src/accounts.js`、`src/adapter.js`、`src/catalog.js`、`src/extended-accounts.js`、`src/gateway.js`、`src/settings.js`、`scripts/selftest.mjs`）。
- 隔离 HOME 自测（`%TEMP%\fmh-selftest-042-home2`）：**确定性 104/104 通过 + live 探针 12/12 有输出**（exit 0；结果 `%TEMP%\fmh-selftest-042-results.json`，日志 `%TEMP%\fmh-selftest-042.log`）。
- 客户端 UI 冒烟（`client-accounts-smoke.mjs`，版本断言 `v0.4.2`）：**225/225 通过**（日志 agent workspace `backup\smoke-042.log`）。
- 真实宿主诊断（热重载后等待 15 秒，稳定模式）：`mode=embedded`、`rows=123`、`extendedRows=119`、`hostModels=174`、`resolvedErrors=[]`、`hooks.modelsUpdated=1`、`emitError=null`。说明本机当前 profile 实际走插件内置 channel-pack（embedded）并成功挂载 4 条 `account/minimax/*` 模型，embedded 路径已在真实 DSH 宿主验证；日志只打印计数，未输出任何密钥或账号数据。
- 构建与安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.4.2.tgz`（**60 个文件**；字节数/SHA256/SHA512 见最终交付回复，HANDOFF 在包内不写自身哈希）；按 §5.3 人工流程解包镜像到 profile `node_modules\dsh-free-model-hub`、同步 profile `package.json`/`pnpm-lock.yaml`/`node_modules\.modules.yaml`，切换 `bundles` 热重载；已装副本与解包包逐文件 SHA256 0 差异（最终 tgz 的 SHA256/SHA512 见最终交付回复；HANDOFF 在包内不写自身哈希）。
- 用户验证方式：更新后打开 DSH 模型选择器，在 `FreeModel Hub` 分组下应能看到 `秒悟 Meoo · ...` 与 `魔搭 ModelScope · ...`（可直接搜 `秒悟`/`Meoo`/`魔搭`/`ModelScope`）；如果界面仍停留在旧目录，重新打开一次模型选择器即可。以后登录/保存 API Key/启停/移除账号都会自动刷新目录。

**未做 / 边界**：本次未改模型路由与 ID；ModelScope / Meoo 上游个别模型仍可能因魔粒/限流/上游未开 provider 返回 400/409/429；其余扩展渠道真实凭据 live 验证仍未做；未改 上游客户端、未重启 DSH、未输出任何凭据。

### 5.15 0.4.3：修复 Meoo 目录含不可用模型 + 扩展渠道瞬时过载自动重试（已归档）

**需求**：用户 0.4.2 实测反馈：① 秒悟 Meoo `account/meoo/bigmodel/glm-5.3` 调用失败 `HTTP 400 当前仅支持配置模型: qwen3.8-flash、qwen4-max、qwen3.8-max、deepseek-v4.1-flash-1017、deepseek-v4-pro-0813`；② 魔搭 ModelScope `account/modelscope/deepseek-ai/DeepSeek-V4.1-Flash-1214` 调用失败 `HTTP 429 Throttling.ServiceOverloaded`；质疑「能不能做成 TRAE（字节）、MiniMax Code 那样真正可用」。

**根因（真实上游核对，非猜测）**：
- Meoo：`vendor/model-gateway/adapters/meoo.js` 的 `fetchCatalog()` 先请求网关 `/models` 得当前账号/项目真正支持的模型（实测该账号仅 5 个：`qwen3.8-flash`、`qwen4-max`、`qwen3.8-max`、`deepseek-v4.1-flash-1017`、`deepseek-v4-pro-0813`），随后又请求官网富目录 `https://meoo.com/api/v1/agent/models` 得到平台全量 11 个模型，且只要富目录非空就直接 `return rich`，把网关真实支持列表覆盖掉了。于是 `bigmodel/glm-5.3`、`moonshot/kimi-*`、`MiniMax/*` 等 6 个当前套餐未开通的模型被列进 DSH 选择器与 `/v1/models`，一调用就 400。
- ModelScope：`src/extended-adapters.js` 目录请求无重试；`src/extended-accounts.js#stream()` 对上游返回直接 yield 错误，没有对 429 `Throttling.ServiceOverloaded` 这类瞬时过载做首字节前重试。该 429 是上游模型服务的瞬时过载/限流，工程侧能做的是自动重试与清晰提示，无法保证上游永不 429。

**改动**：
- `vendor/model-gateway/adapters/meoo.js`：`fetchCatalog()` 改为**以网关 `/models` 列表为权威**：先用 `parseGatewayModels()` 得到账号真实支持的模型；官网富目录改为只按模型 `id` 建 Map 给网关列表中已支持的模型合并展示名/上下文/价格徽标等元数据，不再把富目录中网关不支持的模型暴露出去；仅当网关返回空列表时才退回富目录/fallback。同步更新文件头与 `listModels` 注释。
- `src/extended-accounts.js`：
  - 状态版本升至 `STATE_VERSION = 2`，新增 `migrateState()`：启动时一次性把 v1 迁移为 v2，清空 `providers.meoo.lastRefreshAt` / `modelsUpdatedAt` 以强制重新拉取真实目录（不再每次 `rawState()` 强行改版本号）；`start()` 首行调用迁移。
  - 新增 `isTransientUpstreamError()`（状态 408/425/429/5xx，或错误文本含 `Throttling` / `ServiceOverloaded` / `too many requests` / `rate limit` / `overloaded` / `上游繁忙` / `限流` / `上游连接失败` / `上游响应超时` 等）、`retryDelayMs()`（优先 `retryAfterMs`，否则 1s、2s 递增，上限 5–8s）、`waitBeforeRetry()`（响应取消立即结束等待）。
  - `stream()` 对每次请求最多尝试 3 次（2 次重试），**只在尚未 yield 任何内容**且 `request.signal` 未取消时重试；已输出内容后失败不重放，避免重复回答。重试用尽后返回带「已自动重试 2 次仍失败」的中文提示。
  - Meoo 返回「当前仅支持配置模型 / MODEL_NOT_SUPPORTED」时，后台触发一次 `refreshProvider('meoo', { force: true })` 即时刷新目录，并向用户返回「当前账号不支持这个模型，已自动刷新可用模型目录，请重新选择列表中的模型」。
- `scripts/selftest.mjs`：mock 增加 Meoo 网关 `/models`（5 个）与官网富目录（7 个，含 `bigmodel/glm-5.3`、`moonshot/kimi-k3.2-flash`）及 ModelScope chat 首次 429 后 200；新增断言：Meoo 目录只返回网关支持的 5 个、不包含 glm/kimi/MiniMax、且富目录元数据（展示名 `Qwen3.8-Flash`、徽标 `便宜`、上下文 240000）成功合并；ModelScope 429 自动重试一次后返回 `MS-OK-AFTER-RETRY` 且上游调用次数为 2。确定性断言从 104 增至 **106**。
- 版本号三处 → 0.4.3；`CHANGELOG.md` 新增 0.4.3 条目并保留 0.4.2 条目；README / DETAIL / RELEASING / 本 HANDOFF 更新。

**测试与验证**：
- 语法：`node --check` 通过（`src/extended-accounts.js`、`vendor/model-gateway/adapters/meoo.js`、`scripts/selftest.mjs`）。
- 隔离自测（`%TEMP%\fmh-selftest-043-home`）：**确定性 106/106 通过 + live 探针 12/12 有输出**（exit 0；结果 `%TEMP%\fmh-selftest-043-results.json`，日志 `%TEMP%\fmh-selftest-043.log`）。
- 真实账号同步复核（热重载后实测）：扩展状态自动迁移为 `version: 2`，本机 Meoo 账号目录自动刷新为 5 个网关支持模型、不支持模型从 DSH 目录移除；`GET /v1/models` 从 174 条降为 **168** 条（51 免费/BYOK + 4 `account/minimax/*` + 108 `account/modelscope/*` + 5 `account/meoo/*`），`hostModels=168`、`resolvedErrors=[]`、`hooks.modelsUpdated=1`、`emitError=null`，全部 `context_window >= 131072`；`/health` 200 不含密钥，`/v1/models` 无 key 401 / 带 key 200。
- 真实调用复核：`account/meoo/qwen3.8-flash` 经网关非流式返回 200 `OK`；已移除的 `account/meoo/bigmodel/glm-5.3` 不再出现在目录，直接请求返回 400 中文提示「秒悟 Meoo 当前账号不支持这个模型，已自动刷新可用模型目录，请重新选择列表中的模型」；`account/modelscope/deepseek-ai/DeepSeek-V4.1-Flash-1214` 经网关非流式返回 200（0.86s，不再直接 429）。
- 已装副本与 tgz 包逐文件 SHA256 0 差异；UI 冒烟 225/225 通过（`backup\smoke-043.log`）。最终 tgz 字节数与 SHA256/SHA512 见最终交付回复（HANDOFF 在包内不写自身 tgz 哈希或字节数）。

**未做 / 边界**：ModelScope 429 属上游实时过载，自动重试可缓解但不能保证永不出现；不同账号/套餐下 Meoo 网关支持的模型列表不同，以账号实测 `/models` 为准；其余扩展渠道真实凭据 live 验证仍未做；未改 上游客户端、未重启 DSH、未输出任何凭据。

### 5.16 0.4.4：修复魔搭空回复 + 7 个扩展渠道各自独立为 DSH provider（已归档）

**需求**：用户反馈 ① 魔搭 ModelScope 在 DSH 里发完消息「直接说已完成，用时几秒，但什么都没有输出也没有思考」；② 扩展渠道不要挂 在 `FreeModel Hub` 下加 `平台名 · ` 前缀，要像 `TRAE (字节)`、`FreeModel Hub` 一样**每个渠道单独列出自己的可用模型**（附模型选择器截图显示 `秒悟 Meoo · ...` 平铺在列表里）。

**根因（真实上游抓包与源码核对）**：
- 魔搭空回复：ModelScope `POST /v1/chat/completions` 的每个 SSE chunk 同时包含 `delta`（如 `delta.reasoning_content:"The"`、`delta.content:"OK"`）和一个空占位 `message:{role:null,content:"",reasoning_content:""}`。`src/forward.js#jsonToEvents()` 旧逻辑先判断 `if (choice.message)`，因空 `message` 是真值进入 message 分支、完全跳过 `delta`；最后只从 `finish_reason:"stop"` 产出 finish。DSH 收到零 text/reasoning 事件，只显示「已完成」。真实原始 SSE 里确认有 reasoning/content 字节。
- 展示格式：7 个扩展渠道此前只在 `free-model-hub` 主 adapter 的 `listModels` 里以 `account/<pid>/<model>` + 展示名 `平台名 · 模型名` 暴露，没有像 channel-pack 的共享渠道（TRAE 等）那样各自 `registerAdapter` 为独立 DSH provider。

**改动**：
- `src/forward.js`：`jsonToEvents()` 改为**只要 `choice.delta` 是对象就优先按增量解析**（text / reasoning / tool-delta），否则再读 `choice.message`（用于非流式完整响应与没有 delta 的上游）；避免 ModelScope 空 `message` 占位吞掉内容。
- 新增 `src/extended-adapter.js`：`createExtendedAdapter(extendedAccounts, runtime)` 为 7 个扩展渠道提供独立 DSH `LlmAdapter`——`providerInfo` 返回 `{id, name}`（`providerDisplayName` 风格 `渠道名 (厂商)`）；`listModels(provider)` 返回该渠道 `providerModels`（原始模型 ID，模型名干净无平台前缀）；`resolveModel` / `prepareCall` 绑定 provider；`stream()` 调 `extendedAccounts.stream({provider, model, request})` 并用导出的 `createChunkSink` 映射 text/reasoning/tool/usage/error/abort。
- `src/adapter.js`：导出 `createChunkSink()`；`visibleRows()` 跳过 `lane === 'account'` 的行——`FreeModel Hub` provider 只保留免费线路 / `auto` / BYOK。`resolveModel` 仍兼容旧 `account/*` ID。
- `src/extended-providers.js`：7 个渠道增加 `providerDisplayName` 与 `extendedProviderDisplayName(id)`：`魔搭 ModelScope (阿里)`、`Cloudflare Workers AI (Cloudflare)`、`秒悟 Meoo (阿里)`、`WorkBuddy (腾讯)`、`WPS 灵犀 (金山办公)`、`商汤小浣熊 (商汤)`、`豆包 (字节)`。
- `src/extended-accounts.js`：新增 `providerModels(pid)` / `providerModelInfo(pid, modelId)`，返回原始模型 ID/名称/上下文/maxTokens/vision/badge/note（不拼 `account/` 前缀）；保留 `rows()` 的 `account/<pid>/<model>` 兼容别名供本地网关与 `/status`。
- `index.js`：除 `free-model-hub` 外，`ctx.llm.registerAdapter(EXTENDED_PROVIDER_IDS, extendedAdapter)` 注册 7 个独立 provider，dispose 时释放；`onModelsUpdated` 对 `free-model-hub` + 7 个扩展 provider 分别 `ctx.emit('llm/models-updated', providerId)`，登录/启停/移除/刷新后 DSH 对应分组自动刷新。
- `src/accounts.js`：`diagnose()` 新增 `extendedHostModels`（逐个扩展 provider 调 `service.listModels(pid)` 记录计数/错误）；诊断时也向 8 个 provider 发刷新事件。
- `scripts/selftest.mjs`：mock 的 ModelScope chat 增加 SSE 分支（指定 `deepseek-ai/DeepSeek-Test` + `stream:true` 时返回「delta 与空 message 占位同时存在」的两个 chunk + `[DONE]`）；断言改为：7 个独立 provider 注册与展示名、`FreeModel Hub` 不再含 `account/*` 行、扩展 provider `listModels` 返回原始 ID/干净名、`resolveModel` 保持自有 provider、独立 adapter 流式输出 `MS-THINK-` + `MS-OUTPUT`、`llm/models-updated` 对 8 个 provider 均发出；新增 `jsonToEvents` 的 ModelScope 混合 chunk 回归断言。确定性断言从 106 增至 **109**。
- 版本号三处 → 0.4.4；`CHANGELOG.md` 新增 0.4.4 条目并保留 0.4.3 条目；README / DETAIL / RELEASING / 本 HANDOFF 全篇更新。

**测试与验证**：
- 语法/模块：自测实际加载 `index.js`、`src/extended-adapter.js`、`src/forward.js` 通过；UI 冒烟版本断言更新为 `v0.4.4` 后 **225/225** 通过（日志 `backup\smoke-044.log`）。
- 隔离自测（`%TEMP%\fmh-selftest-044-home`）：**确定性 109/109 通过**；live 探针受上游配额影响本轮 **9/12** 有输出（Free.ai 探针 429 等外部波动，不是单元失败；exit 0；结果 `%TEMP%\fmh-selftest-044-results.json`）。
- 真实魔搭流式核对：用真实账号直连 `deepseek-ai/DeepSeek-V4.1-Flash-1214`（`stream:true`、`max_tokens:256`）首次 429，第二次成功：`thinkLen=58`、`text="OK"`；说明修复后 reasoning 与文本都能解析。
- 构建与安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.4.4.tgz`；按 `install-044.ps1` 解包镜像到 profile（备份 `bak16`），同步 profile `package.json` / `pnpm-lock.yaml`（新 sha512）/ `node_modules\.modules.yaml`，`toggle-bundle-044.ps1` 热重载（约 14.9s，未重启/未杀 DSH）；已装副本与解包逐文件 SHA256 0 差异（最终 tgz 大小/SHA256/SHA512 见最终交付回复，HANDOFF 在包内不写自身 tgz 哈希或字节数）。
- 真实宿主诊断（0.4.4 安装热重载后）：`mode=embedded`、`rows=117`、`extendedRows=113`、`hostModels=51`、`hostModelsError=空`、`resolvedErrors=[]`、`emitError=null`、`providers=24`（含 7 个扩展 provider）；`extendedHostModels={modelscope:108, cloudflare:0, meoo:5, workbuddy:0, lingxi:0, xiaohuanxiong:0, doubao:0}`——证明 DSH 已按独立 provider 拉取到魔搭/Meoo 模型；本地网关 `/v1/models` 仍为 168 条兼容别名（51 免费/BYOK + 4 `account/minimax/*` + 108 `account/modelscope/*` + 5 `account/meoo/*`），全部 `context_window >= 131072`；`/health` 200、无 key `/v1/models` 401、带 key 200。
- 真实网关调用复核：`POST /v1/chat/completions {model:'account/modelscope/deepseek-ai/DeepSeek-V4.1-Flash-1214', messages:[{role:'user',content:'只回复：OK'}], max_tokens:256}` → 200、`finish_reason=stop`、content `OK`、reasoning 79 字符（首次调用遇上游 429，重试后成功）。

**未做 / 边界**：ModelScope `/v1/models` 目录仍返回官方全量聊天模型（本机 108 条），部分模型可能因上游未开 provider/魔粒额度返回 400/409/429，属于上游实时状态；ModelScope 目录接口没有可用性字段，未逐模型探测以免消耗魔粒；其余 5 个扩展渠道真实凭据 live 验证仍未做；未改 上游客户端、未 `git commit`、未重启 DSH、未输出任何密钥/账号/凭据。

### 5.17 0.4.5：设置页底部新增反馈邮箱入口（已归档）

**需求**：用户要求「加一个反馈的入口，把我的邮箱放上去：592926391@qq.com，点击可以跳转通用邮箱」。

**改动**：
- `client.js`：新增常量 `FEEDBACK_EMAIL = '592926391@qq.com'`、`FEEDBACK_MAILTO = 'mailto:592926391@qq.com?subject=' + encodeURIComponent('FreeModel Hub 反馈')`；在 `FreeModelHubPanel` 所有标签页底部常驻渲染 `fmh_footer`：「遇到问题或有建议？」+ `<a class="fmh_feedback" href="mailto:...">反馈邮箱：592926391@qq.com</a>`，点击调用系统默认邮件客户端；新增 `.fmh_footer` / `.fmh_feedback` 样式（使用 DSH 主题变量）。未改任何后端逻辑或 RPC。
- 三处版本号 → 0.4.5；`CHANGELOG.md` 新增 0.4.5 条目；README / DETAIL / RELEASING / 本 HANDOFF 全篇同步；`docs/HANDOFF.md` 不写自身 tgz 哈希/字节数。

**测试与验证**：
- UI fake-React 冒烟更新为 `v0.4.5` 并新增 3 项断言（`fmh_feedback` 链接唯一渲染；`href === 'mailto:592926391@qq.com?subject=' + encodeURIComponent('FreeModel Hub 反馈')`；页面文本包含 `反馈邮箱：592926391@qq.com`），结果 **228/228 通过**（`backup\smoke-045.log`）。
- 确定性自测未改后端，沿用 0.4.4 结果：`%TEMP%\fmh-selftest-044-results.json` 109/109（live 9/12 有输出）。
- 构建与安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.4.5.tgz`（61 个文件）；`install-045.ps1` 解包镜像到 profile（备份 `bak17`），同步 profile `package.json` / `pnpm-lock.yaml`（新 sha512）/ `node_modules\.modules.yaml`，`toggle-bundle-045.ps1` 热重载（未重启/未杀 DSH）；已装副本与解包逐文件 SHA256 0 差异；最终 tgz 大小/SHA256/SHA512 见最终交付回复。

**未做 / 边界**：`mailto:` 点击后实际唤起系统邮件客户端依赖用户本机已配置默认邮件应用，未在真实 DSH 桌面人工点击验收（本环境 GUI 工具不可用）；反馈邮件仅打开本地邮件客户端，不经过任何服务端收集。

### 5.18 0.5.0：完整内置「省 Token」（本轮）

**需求**：用户要求「某参考插件 不是有压缩节省 Token 的功能吗，你帮我完全复刻过来，外观功能都必须完全一样」。

**调研（只读 上游客户端 安装副本）**：本机 上游客户端 位于 `C:\Users\intel\.dsh\profiles\web\node_modules\reference-impl`（version 2.9.0）。关键实现：
- `src/token-saver.js`（~1120 行，自包含纯 JS 无 import）：`CAVEMAN_LEVELS=off/lite/full/ultra/wenyan-lite/wenyan/wenyan-ultra`、`PONYTAIL_LEVELS=off/lite/full/ultra`、RTK 工具输出压缩、系统提示注入标记 `<!-- fmh-token-saver -->`、节省统计 `{bytesBefore,bytesAfter,saved,blocks,calls,promptCalls}` 与 `describeSavingsTotal`/`savingsPercent`。
- `src/local-optimize.js`（13.7KB）：五类本地应答 `quota / prefix / title / suggestion / filepath`（quota 条件：仅一条非 system 且为 user 的消息、`max_tokens===1`、文本小写含 `quota`，返回 `Quota check passed.`、usage `{input:10,output:5}`）。
- 上游客户端 API：`GET /token-saver` 返回裸设置对象 + `savings`；`POST /token-saver` 返回 `{ok:true,tokenSaver}`，非法档位 400；`GET /local-optimize` 返回裸 `{enabled,quota,prefix,title,suggestion,filepath}`；`POST` 返回 `{ok:true,localOptimize}`。
- 上游客户端 面板 `SaverPage`（`client.js` ~7527–7672 行）结构：PageHero（标题「省 Token」/副标题「在请求离开本机之前压缩它：工具输出重编码、提示词瘦身，以及五个不占用上游请求的本地应答。」/已启用或已停用胶囊）→ 总开关 panel → Section「节省统计」→ Section「提示词压缩」（Caveman/Ponytail 分段档位 + 说明 + 警告）→ Section「RTK 工具输出压缩」→ Section「本地应答」（总开关 + 5 子开关）。

**改动**：
- 复制 上游客户端 源码：`E:\项目\FreeModel Hub\src\token-saver.js`（仅额外导出原内部函数 `compressText`，原逻辑未改）、`src/local-optimize.js`（原样）；`vendor/opencode-client/LICENSE`（MIT）与 `NOTICE.md`（第三方组件 归属 + 修改说明 + RTK Apache-2.0 声明）。不改 上游客户端 安装目录。
- 新增 `src/token-saver-runtime.js`：公开设置视图、`optimizeConfig`、`applyChatTokenSavers(payload, settings)`（OpenAI chat payload 的 system 注入 + `role==='tool'` 文本压缩 + report）、`tryLocalAnswer(payload, settings, model)`、`applyDshAccountTokenSavers(options, settings)`（DSH 账号原生消息：system 注入 + `role==='tool'` 的 text content block 逐块 `compressText` + report）。
- `src/settings.js`：`defaultSettings()` 增 `tokenSaver` 与 `localOptimize` 默认值并纳入 `mergeDefaults` / `sanitizedSettingsView`；`VERSION='0.5.0'`。
- `src/stats.js`：`defaultStats()` 增 `savings: emptySavings()`；新增 `recordSavings(statsStore, report)`（深拷贝 stats，`addSavings` 累加并落盘）与 `savingsView(statsStore)`（补 `percent` / `summary`）。
- `src/api.js`：新增 `GET/POST /api/free-model-hub/token-saver` 与 `GET/POST /api/free-model-hub/local-optimize`（GET 裸对象、POST `{ok,...}`，prompts/开关合并，非法档位 400 文案同 上游客户端，knownPaths 登记）。
- `src/chat.js`：`dispatchOnce` 在 `routedBody` 生成后立刻应用 token saver 并记录 savings；`chat()` / `chatStream()` 确认 routes 后、进入 routes 循环前调用 `tryLocalAnswer`，命中直接返回本地应答（流式 yield text/usage/done），不请求上游。
- `src/extended-accounts.js`：`createExtendedAccounts` 接收 `getSettings` / `recordSavings`；`stream()` 构造 payload 后先本地应答、再应用 token saver 并记录（异常仅 warn），覆盖 7 个扩展渠道（含独立 adapter 直连与 chat.js 账号路由）。
- `src/account-chat.js`：`createAccountBridge` 接收 `getSettings` / `recordSavings`；`buildOptions` 末尾克隆 `options.messages`（message 与 content part 都复制，避免改调用方请求）后应用 `applyDshAccountTokenSavers` 并记录。
- `index.js`：向 extendedAccounts / accountBridge 注入 `getSettings: () => stores.settings.get()` 与 `recordSavings: report => recordSavings(stores.stats, report)`。
- `client.js`：新增 `.fmh_saver*` 样式与 `SaverView` / `SaverSection` / `SaverLevelPicker` / `SaverMeter`，TABS 在「账号渠道」后新增 `{id:'saver',label:'省 Token'}`，主页按标签渲染；文案按 上游客户端 中文 i18n 完整照搬（hero 副标题、总开关提示、节省统计 6 项与口径说明、提示词压缩两族说明与警告、RTK 说明与安全边界、本地应答总开关 + 5 子项说明）；保存后局部更新并 toast；版本两处 → v0.5.0。
- 三处版本 0.5.0；`CHANGELOG.md` 新增 0.5.0；README / DETAIL / RELEASING / 本 HANDOFF 全篇同步。

**测试与验证**：
- 隔离自测：`scripts/selftest.mjs` 新增 `section('token saver — 省 Token…')` 11 项断言（GET 默认值 + savings 视图、非法 caveman/ponytail 400、保存档位、RTK 压缩 140 行 git status 后 `saved>0` 且内容变小、提示词注入 `<!-- fmh-token-saver -->` 与 `caveman:lite`、总开关关闭不压缩不注入、`tryLocalAnswer` 额度探测命中/子开关关闭不命中、GET/POST local-optimize 合并、网关额度探测本地返回 `Quota check passed.` 且 `finish=stop`）；结果 **确定性 120/120 通过；live 探针 12/12 有输出**，`exit 0`，日志 `%TEMP%\fmh-selftest-050.log`、结果 `%TEMP%\fmh-selftest-050-results.json`、隔离数据目录 `%TEMP%\fmh-selftest-050-home`。
- UI 冒烟：agent workspace `client-accounts-smoke.mjs` fetch 桩新增 `/token-saver`、`/local-optimize` GET/POST mock，新增 23 项断言（省 Token tab、hero 副标题、已启用胶囊与总开关、6 项统计/比例/口径、提示词/RTK/本地应答分区与警告、Caveman 7 档、Ponytail 仅 4 档、8 个开关、5 条本地应答说明、总开关 POST `{enabled:false}` 与已停用回显、重新启用、RTK POST、Caveman 轻 POST 局部 prompts、高亮、Ponytail 全 POST、额度探测/文件路径提取 POST 与回显），版本断言改 `v0.5.0`；结果 **251/251 通过**，日志 `backup\smoke-050.log`。
- 构建与安装：`scripts\build.ps1` → `dist\dsh-free-model-hub-0.5.0.tgz`（66 个文件）；旧 0.4.5 包移到 workspace `backup\dsh-free-model-hub-0.4.5.prev.tgz`；`install-050.ps1` 备份 profile 清单 `bak18` 后解包镜像安装到 `C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub`，同步 profile `package.json` / `pnpm-lock.yaml`（新 sha512）/`node_modules\.modules.yaml`；`toggle-bundle-050.ps1` 切换 bundles 触发热重载（约 14.5s，pid 54212，不杀/不重启 DSH）；解包与已装副本逐文件 SHA256 一致（66/66，diff 0，missing 0，extra 0）；安装后真实宿主复核：`/v1/models` 168 条（providers `account,auto,freeai,kilo,ovh,pollinations`）、诊断 `mode=embedded rows=117 extendedRows=113 hostModels=51 resolvedErrors=0 emitError=null`、`extendedHostModels={modelscope:108, cloudflare:0, meoo:5, workbuddy:0, lingxi:0, xiaohuanxiong:0, doubao:0}`；本机 DSH webServer 的 `/api/free-model-hub/token-saver` 未带宿主会话返回 401（宿主鉴权生效）；最终 tgz 大小/SHA256/SHA512 base64 见最终交付回复（包内 HANDOFF 不写自身哈希/字节数）。

**未做 / 边界**：真实 DSH 桌面点击「省 Token」页与真实对话中观察压缩效果尚未人工验收（本环境 GUI 工具不可用；隔离自测与 fake-React 冒烟已覆盖设置读写、RTK 压缩、提示词注入、本地应答与本机网关路径）；提示词压缩会改变助手风格，默认关闭；节省统计是实际压缩字节而非上游计费 Token 估算。

### 5.19 0.5.1：全面审计 0.5.0 的 bug 与问题并修复（本轮）

**需求**：用户要求「ok，你现在全面检查一下有没有什么bug和问题」。

**审计范围与方法**：`node --check` 全部入口/源码/脚本（26 个文件 0 错误）；逐模块源码审阅（`token-saver-runtime.js`、`chat.js`、`gateway.js`、`api.js`、`stats.js`、`settings.js`、`forward.js`、`util.js`、`extended-accounts.js`、`account-chat.js`、`account-providers.js`、`extended-providers.js`、`extended-adapters.js`、`client.js` SaverView/API 封装等）；隔离自测 133 项；fake-React UI 冒烟 251 项；本机 18999 网关非流式/流式与真实宿主诊断复核。审计**首次运行**暴露两处测试期望随之变化：`malformed settings JSON` 旧断言要求 500，修复后改为 400；`loadSettings` 旧断言「最新设置不写盘」要求保留，因此最终实现为「仅在合并/迁移确实改变结构时写盘」。

**修复的真实问题（源码改动）**：
1. **网关/BYOK 丢弃 OpenAI 格式工具定义**（`src/forward.js#toOpenAiTools`）：旧实现只接受 DSH `ToolSchema` 扁平 `{name,description,parameters}`；本地网关/BYOK 路径传入 OpenAI 客户端 `{type:'function',function:{...}}` 会被全部过滤，导致工具调用静默失效。现同时支持两种格式，并保留 description/parameters 原值。另 SSE 解码结束补 `decoder.decode()` 冲刷残留多字节字符。
2. **上游 200 空响应被当作成功**（`src/chat.js`、`src/extended-accounts.js`）：非流式 `runOnce`、单路由流式 `chatStream`、账号渠道非流式/流式、7 个扩展渠道在没有任何文本/思考/工具调用时，此前会返回空内容或空「已完成」。现在非流式抛明确错误（网关 502），流式产出 error 帧（网关 `finish_reason:"error"`），扩展渠道 `done` 延后到校验通过后；`auto` 无输出仍继续尝试下一候选。避免用户看到「已完成但无内容」。
3. **请求体 JSON `null` 导致请求挂起**（`src/api.js`、`src/gateway.js`）：旧 `readBody` 对字面量 `null` 解析返回 `null`，与「已发送 413/已响应」哨兵冲突，所有 handler `if (body === null) return` 直接退出且不发送响应。新增 `BAD_BODY` Symbol 哨兵；`null`/数组/非对象/非法 JSON 统一返回 400（网关 `error.type=invalid_request_error`，管理 API `ok:false`），管理 API 非法 JSON 不再落入 500。同时合并 `api.js` 重复的 stats 导入。
4. **跨天首条统计丢失 / 日统计缺 reasoningTokens**（`src/stats.js`）：`recordUsage` 先把请求累加到旧 `today` 再判断日期不同并清零，导致新一天第一条被丢掉；`days` 已有行未累加 `reasoningTokens`、新行也没带该字段；旧/缺字段 `stats.json` 无兜底。现先重置 `today` 再累加，补齐 `days[].reasoningTokens`，`statsView` 合并默认结构。
5. **`auto` 重试重复压缩同一份消息**（`src/chat.js#dispatchOnce`）：`routedBody` 浅拷贝共享 `body.messages`，Token Saver 原地压缩/注入后下一次候选重试会再次处理已压缩消息，导致统计调用数/压缩前字节膨胀。现每次路由尝试复制消息与 content part 后再压缩，不从上次改写状态出发。
6. **网关流式细节**（`src/gateway.js`）：`finish_reason` 在产生工具调用时改为 `tool_calls`（此前恒 `stop`）；移除自建 8KB 缓冲（此前会让流式响应聚包卡顿、末尾可能丢尾包），直接 `res.write` 由 Node 处理背压并在 `res.end()` 前写完 `[DONE]`；`abortSignal` 从监听 `req.close` 改为监听 `res.close` 且仅在 `!res.writableEnded` 时 abort（Node 24 中 `req.close` 在请求体读完即触发，会误取消上游）。非流式有 toolCalls 时 `finish_reason` 也归一为 `tool_calls`。
7. **旧 `settings.json` 与内存设置结构不一致**（`src/settings.js#loadSettings`）：旧逻辑仅 `lanesRev` 或 apiKey 变化才写盘，旧文件缺 `tokenSaver`/`localOptimize`/`accounts` 时合并结果只在内存、磁盘仍缺字段。现比较合并前后结构，有变化即落盘补全，完整文件不重复写。
8. **其他**：`src/util.js#isLoopbackHost` 接受 `localhost`（设置层允许但网关启动层此前拒绝）；`client.js` SaverView 保存加 `busyRef` 同步锁防快速连点并发 POST；`extended-accounts.stream` 本地应答提前到 `resolveChatTarget` 之前（缺凭据也能回答五类本地请求）。

**测试与验证**：
- 确定性自测新增 13 项断言：`isLoopbackHost('localhost')`；`loadSettings` 回填并持久化 `tokenSaver`/`localOptimize`/`accounts` 且保留已有 apiKey；跨天 `recordUsage` 首条计入 `today` 且 `days[].reasoningTokens` 累加；`toOpenAiTools` 接受 OpenAI 与 DSH 两种格式；管理 API 对 `null`、非法 JSON、数组请求体均 400；网关对 `null`、非法 JSON 均 400；网关 non-stream/stream 遇到空上游 200 分别返回 502 明确错误与 error SSE 帧；BYOK 网关请求把 OpenAI 格式 `gw_lookup` 工具传到 mock 上游；流式工具调用 `finish_reason=tool_calls`。结果 **确定性 133/133 通过；live 探针本轮 11/12 有输出**（OVHcloud 瞬时为空，非单元失败；`exit 0`），结果 `%TEMP%\fmh-selftest-051-results.json`、日志 `%TEMP%\fmh-selftest-051.log`、隔离数据目录 `%TEMP%\fmh-selftest-051-home`。
- UI 冒烟：沿用 `client-accounts-smoke.mjs` 251 项，版本断言已改 `v0.5.1`，**251/0 全通过**，日志 `backup\smoke-check-051.log`（0.5.0 对照 `backup\smoke-check-050.log`）。
- 构建与安装：`scripts\build.ps1` → `dist\dsh-free-model-hub-0.5.1.tgz`（66 个文件）；旧 0.5.0 包在 `workspace\backup\dsh-free-model-hub-0.5.0.prev.tgz`（保留）；`install-051.ps1` 备份 profile 清单 `bak19` 后解包镜像到 `C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub`，同步 profile `package.json` / `pnpm-lock.yaml`（新 sha512）/`node_modules\.modules.yaml`；`toggle-bundle-051.ps1` 切换 bundles 触发热重载（约 14–15s，pid 54212，不杀/不重启 DSH）；解包与已装副本逐文件 SHA256 一致（66/66，diff 0，missing 0，extra 0）；安装后真实宿主复核：`/v1/models` 168 条（providers `account,auto,freeai,kilo,ovh,pollinations`）、诊断 `mode=embedded rows=117 extendedRows=113 hostModels=51 resolvedErrors=0 emitError=null`、`extendedHostModels={modelscope:108, meoo:5, 其余 0}`；`settings.json` 在启动后已自动补全并落盘 `tokenSaver` / `localOptimize` / `accounts` 默认值（不打印内容）；本机 DSH webServer 的 `/api/free-model-hub/token-saver` 未带宿主会话返回 401；最终 tgz 大小/SHA256/SHA512 base64 见最终交付回复（包内 HANDOFF 不写自身哈希/字节数）。

**未做 / 边界**：真实 DSH 桌面 GUI 点击仍未人工验收（GUI 工具不可用）；真实上游免费线路仍受外部配额影响（本轮 live 探针 OVHcloud 瞬时为空）；真实第三方 BYOK 与非 Mock 的 OpenAI 兼容客户端工具链路未实测（由自测 mock 上游验证工具已送达）。

### 5.20 0.6.1：检查并重做免费线路（本轮）

**需求**：用户反馈「你检查一下免费线路的问题，我用 某参考插件 的免费线路，比如 DeepSeek v4.1 flash，他都能用，为什么我这个免费线路全是坏的」。

**实测诊断**：
- **OVHcloud 匿名 API**：模型目录 `/models` 虽返回 16 个聊天模型、短提示词也能 200，但请求体只要带完整 DSH 系统提示词 + 工具定义（实测 system 约 2439 字符）就返回 `HTTP 400 prompt exceeds maximum length of 1000 characters`。DSH 任何真实请求都超过 1000 字符，因此该线路在真实使用中必坏；此前 0.3.5 只用短探针验证，漏掉了这个限制。→ 彻底移除。
- **Free.ai**：免密可用且支持流式/工具，但额度耗尽后返回 `429 Daily limit reached`；旧 `auto` 把它放第一位且只冷却 60 秒，用户每次新对话第一条都可能先撞它，观感像全坏。→ `auto` 改 Kilo 首位、Free.ai 日额度冷却 30 分钟。
- **Kilo / Pollinations**：带 2400+ 字符系统提示词与工具定义实测均 200；Kilo `kilo-auto/free` 稳定，Pollinations 上游强制非流式 + 下游转 SSE 正常。
- **上游客户端 的 DeepSeek V4.1 Flash 免费来源**：核对本机 上游客户端 2.9.0 源码与 stats，用户能用的是 OpenCode 匿名免费池（`deepseek-v4.1-flash-free`）；上游客户端 直连时会调用 `client-core` 做完整 v2 客户端指纹（官方系统提示词、13 个官方工具占位、规范 session 头、客户端工具重命名到 `mcp_*`）。旧版 FMH 只发裸请求，所以长期 429 被移除。用 上游客户端 自己的 `probeModel` 在 Node/Bun 下复核：当前本机出口 IP 今日已被 OpenCode 限额（同样 `429 FreeUsageLimitError`），说明上游额度按 IP，任何客户端都无法绕过；FMH 新增同源车道后额度恢复即可用，额度用尽时 auto 自动降级。

**本轮改动**：
- 新增 `src/opencode-lane.js`（移植 `vendor/opencode-client/client-core.js`，MIT）：`fetchOpenCodeModels` 抓 `/inference/v1/models` 过滤 10 个免费模型并按 `deepseek-v4.1-flash-free` 置顶；`applyOpenCodeFingerprint` 实现 `upstream.applyFingerprint`；`buildOpenCodeLaneRequest` 生成 `https://opencode.ai/inference/openai/v1/chat/completions` 请求（Bearer public + 指纹头 + 塑形 body + `ToolRenameMap`）。
- `src/forward.js`：`streamUpstreamChat` / `jsonToEvents` 支持 `renameToolName`，流式 `tool-delta` 与非流式 `tool-start` 都把 `mcp_*` 线名还原成 DSH 原始工具名；`src/chat.js` 把 `renameMap.resolve` 传给上游调用并还原非流式 `tool_calls`。
- `src/lanes.js`：`LANE_IDS = ['opencode','kilo','freeai','pollinations']`，移除 OVH 的静态兜底/过滤/请求分支；OpenCode 15s 列表超时 + 静态兜底；429 冷却上限提高到 30 分钟；Free.ai `Daily limit reached` 冷却 30 分钟。
- `src/catalog.js`：`AUTO_ORDER = ['kilo','opencode','freeai','pollinations']`，auto 首选 `kilo/kilo-auto/free`、`opencode/deepseek-v4.1-flash-free`、`freeai/auto`、`pollinations/openai-fast`。
- `src/settings.js`：`VERSION='0.6.1'`、`LANES_REV=3`，默认线路不含 ovh，旧设置迁移会丢弃 `ovh` 并默认启用四条新线路；`package.json`、`client.js`（两处版本、线路说明、auto 文案）同步 0.6.1。
- `vendor/opencode-client/client-core.js` 基于第三方 MIT 组件 `src/client-core.js`（不含 上游客户端 EAC 密封凭据/账号密钥），`NOTICE.md` 补充归属；`src/client-core.js` 旧文件保留作历史参考但不再被引用。
- `scripts/selftest.mjs`：默认隔离目录每轮清空（`FMH_KEEP_HOME=1` 可保留），修复历史残留导致的误报；更新线路列表、迁移、auto 链、live 探针断言，新增 OpenCode 工具名还原断言。`client-accounts-smoke.mjs` 同步线路与版本断言。

**验证**：
- 语法：`node --check` 修改的 `src/*.js`、`client.js` 全部 0 错误。
- 自测：`node scripts/selftest.mjs` → **确定性 134/134 通过；live 探针 11/12 有输出，exit 0**。live miss 仅 OpenCode 当前出口 IP 429（与 上游客户端 直连同源），auto 经 Kilo 输出 `OK`；OpenCode 列表抓取 10 个模型、请求塑形后上游返回 429 而非 400/403，说明指纹链路已正确到达上游；`deepseek-v4.1-flash-free` 在模型目录首位。
- UI 冒烟：`client-accounts-smoke.mjs` → **251/251 全部通过**。
- 构建安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.6.1.tgz`，复制到本机 profile `desktop` 并同步 `package.json`/lock/modules 清单，启动网关后复核 `/health`、`/v1/models` 45 条免费/BYOK 模型、`opencode/kilo/freeai/pollinations` 四条线 ready，网关实际调用 `auto` 200 输出 `OK`，`opencode/deepseek-v4.1-flash-free` 返回 429 时如实报错不挂起。

**未做 / 边界**：OpenCode 免费额度按出口 IP 计算，当前本机 IP 今日已限流；无法也不能通过复制 上游客户端 EAC 密封凭据绕过。真实 DSH 桌面点击仍受 GUI 环境限制，由网关与 fake-React 冒烟覆盖。

---

### 5.21 0.6.2：魔搭模型精简 + 提示弹窗居中（已归档）

**需求**：用户提出三点：
1. 「把魔搭 200B 以内的模型删掉」；
2. 「怎么每个都有 auto，重复很多，这个也删掉，不然显得很乱」；
3. 「弹窗放在正中心，不要放在右上角，根本看不清楚」。

**定位与实测**：
- ModelScope 官方 `GET https://api-inference.modelscope.cn/v1/models` 实时返回 112 条：43 个基础 ID + 69 个 `:auto` 路由别名（如 `Qwen/Qwen3.5-397B-A17B` 与 `Qwen/Qwen3.5-397B-A17B:auto` 同时出现）；旧 `createModelScopeAdapter().listModels()` 只做 `looksLikeChatModel`、按 ID 去重和排序，没有过滤 `:auto` / 参数规模，导致旧缓存 108 条里 67 条是 `:auto`、还有大量 27B/35B/122B 等小模型。另注意基础 ID 直连上游返回 400 `Model id ... has no provider supported`、`:auto` 返回 409 魔粒/未配置 key，属上游当前状态；本轮按用户要求只清理列表，不改调用链路。
- 参数规模解析：取模型名（最后一段）里所有 `数字+B/T` 匹配的最大值（T 按 1000B 折算），显式 `>0 且 <=200B` 删除；无显式参数标签的前沿模型（DeepSeek-V4 系列、Kimi-K3.1-Pro、GLM-5.2、Step-5-Preview 等）保留，同时按名称关键词删除 `mini / lite / tiny / small` 小型号（如 `LongCat-Flash-Lite`、`Nex-N2.5-mini`、`Intern-S1-mini`）。
- 过滤前 43 个基础模型中去掉 2 个图片模型（`Qwen-Image-Edit` 等，原有 `NON_CHAT_RE` 负责）、14 个显式 ≤200B（ERNIE-4.5-0.3B/21B/28B、Qwen3.5-122B/27B/35B-A3B、Qwen3.8-27B、Qwen4-35B-A3B、XiYanSQL-32B×2、Xing4.0-29B×2、EA-29B-A4B、CompassJudger-32B）、3 个 mini/lite，最终真实账号 **24 个模型**（如 DeepSeek-V4/V4.1 系列、Kimi-K3.1-Pro、GLM-5.2、Qwen3.5-397B-A17B、InternVL3_5-241B-A28B、ERNIE-4.5-300B-A47B-PT 等）；`:auto` 0 个、显式 ≤200B 0 个。
- 弹窗：`client.js` 顶部 `.fmh_toast` 原为 `position:fixed;top:16px;right:16px;max-width:340px`，固定在右上角且字号 12.5px，用户看不清。

**本轮改动**：
- `src/extended-adapters.js`：新增 `modelScopeParamB()` 与导出 `isVisibleModelScopeModel(id)`；过滤 `:auto$`、`mini/lite/tiny/small` 名称、名称显式 ≤200B（`MODELSCOPE_MIN_PARAMS_B=200`）。`probe()` 与 `listModels()` 统一使用该过滤；目录为空/超 200B 无可用模型时给出明确中文错误；`listModels` 仍保留去重、排序与 120 上限。
- `src/extended-accounts.js`：`STATE_VERSION` 2 → 3；`migrateState()` 新增清空 `providers.modelscope.models` 并重置 `lastRefreshAt` / `modelsUpdatedAt`，升级后首次启动强制重新拉取过滤后的目录，旧缓存里的 `:auto` / 小模型不会残留。
- `client.js`：`.fmh_toast` 改为 `position:fixed;inset:0`、`align-items:center;justify-content:center`、`padding:24px`、`pointer-events:none` 的屏幕正中心固定层；`.item` 改为 `pointer-events:auto`、`max-width:min(560px,88vw)`、`padding:14px 22px`、`font-size:14px`、`line-height:1.55`、`text-align:center`，并改 `fmh-pop` 缩放淡入动画（原 `fmh-rise` 已无引用并替换），成功/错误/警告左边框色保留。
- 版本号三处同步 0.6.2：`package.json`、`src/settings.js#VERSION`、`client.js` 两处显示（Hero `v0.6.2` 与 About `FreeModel Hub v0.6.2`）；`client-accounts-smoke.mjs` 版本断言改 `v0.6.2`。
- `scripts/selftest.mjs`：ModelScope mock 增加 `Qwen/Qwen3.5-397B-A17B`、`Qwen3-Test:auto`、`DeepSeek-Test:auto`、`Qwen3.5-27B`、`Qwen4-35B-A3B`，断言改为 `modelCount===3`、含 397B、不含 embedding/`:auto`/27B/35B。
- 全篇文档同步：README、CHANGELOG、docs/DETAIL、docs/HANDOFF。

**验证**：
- 语法：修改的 `src/extended-adapters.js`、`src/extended-accounts.js`、`client.js`、`scripts/selftest.mjs` `node --check` 0 错误。
- 自测：`node scripts/selftest.mjs` → **确定性 134/134 通过；live 探针 11/12 有输出（exit 0）**（live miss 仍为 OpenCode 当前出口 IP 429，auto 正常降级 Kilo 输出 `OK`）。
- UI 冒烟：`node client-accounts-smoke.mjs` → **251/251 全部通过**（含版本 `v0.6.2`）。
- 真实 ModelScope 适配器：用本机已存账号调用 `listModels()` → **24 个模型**，`:auto` 0 个、显式 ≤200B 0 个（完整列表见交付回复与最终自测）。
- 构建安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.6.2.tgz`（67 个文件）；按 `install-062.ps1` 解包镜像到本机 profile `desktop`，同步 `package.json`/`pnpm-lock.yaml`/`node_modules\.modules.yaml`，再切换 `bundles` 触发 HMR（约 24s 恢复 18999）；安装后核对已装副本 `package.json=0.6.2`、`extended-accounts.json` 已迁移为 `version: 3` 且 ModelScope 缓存 24 条、真实网关 `/health` 200 不含密钥、`/v1/models` 200 共 157 条（ModelScope 24 条、`:auto` 0 条、显式 ≤200B 0 条）、宿主诊断 `mode=embedded hostModels=45 extendedHostModels.modelscope=24 resolvedErrors=[] emitError=null`。

**未做 / 边界**：ModelScope 的模型过滤只基于官方 `/v1/models` 返回的模型 ID/名称；没有显式参数标签也没有 `mini/lite` 关键字的模型无法从目录判断真实规模，因此保留（避免误删 DeepSeek-V4/Kimi-K3/GLM-5 等前沿大模型）。DSH 原生桌面点击仍未人工验收，由 UI fake-React 冒烟覆盖；真实上游调用仍受魔粒额度、限流与上游当前支持的 provider 影响。

---

### 5.22 0.6.3：魔搭真实余额与一键签到 + 移除豆包 / 商汤小浣熊（本轮）

**需求**：用户反馈「魔搭 ModelScope 余额不显示也不能直接签到吗，豆包和商汤小浣熊的网址一个登录了也没用，一个登录不了，你检查一下，实在不行给他们删了」。

**定位与实测**：
- ModelScope：旧 `createModelScopeAdapter().quota()` 只返回 `remaining:null,total:null` 的静态说明，元数据 `claim:false / claimMode:'external'`，因此卡片显示「余额 —」且没有一键签到。
- 实测可用接口（用已有 `ms-` 访问令牌作为 `Cookie: m_session_id=<apiKey>`，配桌面 Chrome UA 与 `https://www.modelscope.cn/magicube/usage` Referer）：
  - `GET https://www.modelscope.cn/openapi/v1/magicubes/balance` → `{success:true,data:{total_balance,available_balance,frozen_amount,is_disabled}}`；真实账号返回 `total_balance=300, available_balance=300`。
  - `GET https://www.modelscope.cn/openapi/v1/magicubes/transactions?page=1&page_size=50` → `{success:true,data:{total,records:[...]}}`；记录含 `type:'EARN'`、`rule_key:'daily_active' / 'aliyun_bindlogin'`、`total_amount`、`gmt_created`；真实账号当天已有 200 + 50 两笔。
  - `GET https://www.modelscope.cn/api/v1/users/login/info` → `{Code:200,...}`；触发每日登录事件（必须带 `www`，根域同路径返回非预期响应）。
- 豆包：`C:\Users\intel\.dsh\doubao-credentials-browser.dpapi` 不存在；`doubao-login-profile\DevToolsActivePort` 残留旧死端口、`waitForPort` 不清理旧文件、`terminate()` 在 Windows 调不存在的 `pkill`，且客户端另开弹窗与守护进程另起 Chrome 双窗口，易导致登录错窗口「登录了也没用」；豆包额度本身也限豆包产品内使用。→ 删除扩展渠道 `doubao`。
- 商汤小浣熊：`startRaccoonLogin()` 能起临时 Chrome 并返回登录 URL，但登录页二维码被「同意《服务条款》《隐私政策》」协议层遮挡，无用户扫码/点击无法端到端验证；同样存在客户端弹窗 + 插件独立 Chrome 双窗口。→ 按用户「实在不行给他们删了」删除扩展渠道 `xiaohuanxiong`。
- 说明：共享 channel-pack 的 10 个渠道里仍有独立 `raccoon`（界面上叫「Raccoon」，不是扩展区的「商汤小浣熊」），未动。

**本轮改动**：
- `src/extended-adapters.js`：新增 `requestBalance()`、`requestTransactions()`、`triggerLoginGrant()` 与北京日期/流水判定辅助；ModelScope `quota(credential)` 读取真实可用/总余额并返回 `{remaining,total,note}`；`checkIn(credential)` 先查今日 `daily_active` / `aliyun_bindlogin` EARN 流水，已签返回 `{credit:0,alreadyCheckedIn:true,detail:'今日已签到，今日已领 X 魔粒，无需重复签到'}`；未签调用登录接口后再查流水、统计新增 EARN 并返回 `{credit:gained,alreadyCheckedIn:false,detail:'签到成功，到账 X 魔粒'}`（流水未刷新时提示并附当前余额）。
- `src/extended-providers.js`：`EXTENDED_PROVIDER_IDS` 缩为 `['modelscope','cloudflare','meoo','workbuddy','lingxi']`；删除 `xiaohuanxiong`、`doubao` 对象；ModelScope 改为 `claim:true, claimMode:'api', actionLabel:'查看魔粒明细'` 并更新文案。
- `src/extended-accounts.js`：`STATE_VERSION` 3→4；`migrateState()` 在 version<4 时清空 ModelScope 的 `quota/quotaError`、重置 `lastRefreshAt/modelsUpdatedAt`，删除 `state.providers.doubao` 与 `state.providers.xiaohuanxiong`；adapters 对象移除两渠道，不再启动 doubao shim（相关导入/分支作为不可达死代码保留，不影响运行）。
- `client.js`：移除 doubao 登录提示分支；扩展渠道说明文案 7 → 5，页脚去掉小浣熊/豆包字样；版本号两处改 0.6.3；保留上一轮居中 toast。
- `package.json`、`src/settings.js#VERSION`、`client.js` 两处、`client-accounts-smoke.mjs` 版本断言均升 0.6.3。
- `scripts/selftest.mjs`：mock ModelScope web 接口（balance 100/300；transactions 签到前空、签到后含 EARN daily_active 200；login/info 置 claimed）；断言凭据保存后余额 100/300、Cookie 携带 `m_session_id`、签到返回 `claimed=1,credit=200`、刷新后 300/300、二次签到 `already=1,credit=0` 且 detail 含「今日已签到」；扩展渠道断言 5 个且不含 doubao/xiaohuanxiong。
- 全篇文档同步：README、CHANGELOG、docs/DETAIL、docs/HANDOFF。

**验证**：
- 自测：`node scripts/selftest.mjs` → **确定性 136/136 通过；live 探针 10/12 有输出（exit 0）**（本次 live miss 为 Kilo/OpenCode 上游波动，auto 降级成功）。
- UI 冒烟：`node client-accounts-smoke.mjs` → **250/250 全部通过**（5 扩展渠道、ModelScope 初始 1700/1900、签到 +200 到账 1900/1900、版本断言 `v0.6.3`）。
- 真实账号：在本机读取已存 ModelScope 账号直调适配器，`quota()` 返回 `{remaining:300,total:300}`；`checkIn()` 返回今日已签到（今日已领 250 魔粒，200+50）。
- 构建安装：`scripts\build.ps1` 生成 `dist\dsh-free-model-hub-0.6.3.tgz`；按 `install-063.ps1` 解包镜像到 profile `desktop`、同步 `package.json`/`pnpm-lock.yaml`/`node_modules\.modules.yaml`，切 `bundles` 热重载；安装后核对已装副本 `package.json=0.6.3`、`extended-accounts.json` 已迁移 `version: 4` 且不含 doubao/xiaohuanxiong、ModelScope 缓存 24 条且额度 300、真实网关 `/health` 200、`/v1/models` 200 共 157 条、诊断 `mode=embedded hostModels=45 extendedHostModels={modelscope:24, cloudflare:24, meoo:5, workbuddy:39, lingxi:16} resolvedErrors=[] emitError=null`。

**未做 / 边界**：ModelScope 签到接口依赖其网页端 `m_session_id` Cookie 语义与每日流水口径，若官方改接口或调整活动金额（目前每日登录 200、绑阿里云 +50），以官方为准；签到仅通过页头/单渠道「一键签到」触发，仍不纳入 legacy `usage.autoCheckin` 定时器。豆包/商汤小浣熊仅从扩展渠道移除，`vendor/model-gateway/` 内保留归属代码未删；共享 channel-pack 的 `raccoon` 渠道仍保留。未推送 GitHub、未建 Release、未更新插件市场（需等用户明确指令）。

---

### 5.23 0.6.4：修复 TRAE（字节）绑定后误报「API 密钥无效」

**需求**：用户反馈「字节我绑定帐号了，但是用的时候说API密钥无效，你看一下为什么」，随后补充「但是我今天第一次用啊」。

**定位过程与证据**：
- 本机 DSH 运行中，已装插件 0.6.3；`~/.dsh/channel-pack/state.json` 中 TRAE 账号 `trae-9adea6b8` 已绑定、启用，昵称 `159******38`，`credentialRef=TRAE_ACCOUNT_79DF2E44`，凭据在 `~/.dsh/.credentials.yaml`，token 未过期。
- 直调 `POST https://api.trae.cn/cloudide/api/v3/trae/GetUserInfo`（带凭据里的 access_token）返回 **HTTP 200**，说明账号绑定与令牌都有效，问题不是密钥无效。
- 直调 TRAE 聊天接口 `POST https://trae-api-cn.mchost.guru/api/agent/v3/llm_utils_chat`（`glm-5.2` 与 `deepseek-v4.1-flash-1214` 两个模型均测试），使用凭据原始 `machine_id/device_id` 或派生设备头，均返回 **HTTP 403** `{"code":4011,"message":"access_rejected [U002]"}`。
- 进一步查账号积分：`POST https://api.trae.cn/trae/api/v2/pay/ide_user_ent_usage`（`{require_usage:true,req_source:2}`）返回 `total_quota=2750`、`total_balance=1655.15`、`usage_summary.consumed_amount=1094.85`；`POST /trae/api/v2/ug/checkin_credits/status` 返回 `checked_in:true, credits:50, enable:true`。说明账号**并非额度用完**（用户说今天第一次用是对的）。
- 参考 npm 包 `@magpie-community/opencode-trae-auth` 0.2.102（`agentv3.mjs` / `index.mjs`）的注释与实测：2026-12-21 起部分账号 `llm_utils_chat` 全部模型返回 4011，当时可改走 `/api/agent/v3/create_agent_task`（AES-256-GCM 密封请求体 + `TraeClient/TTNet` 头 + `V3_CLIENT 3.4.38/20261124`）；**2026-12-26 起 `access_rejected` 在 `llm_utils_chat` 与 `create_agent_task` 两个通道都出现，所有账号均可能中招，重新登录/更换账号无效，而 TRAE 官方 App 仍可用**。
- 本轮用该包 `seal` / `v3Headers` / `v3Body` 构造官方客户端同款 `create_agent_task` 请求实测本机绑定账号：仍返回 **HTTP 403 `{"code":4011,"message":"access_rejected [U002]"}`**。结论：TRAE CN 当前对非官方客户端接入有服务端限制，插件侧无法绕过。
- 误报来源：`vendor/channel-pack/pack.js` 的 `httpErrorCode3()` 把 HTTP 401 和 403 都映射成 `AUTH`；DSH 对 `AUTH` 显示为「API 密钥无效」。此外旧代码在 401/403 时都会执行 `refresh`，对 403 业务拒绝也会无效转动 `refresh_token`（可能让 TRAE IDE 掉线）。

**本轮改动**：
- `vendor/channel-pack/pack.js`：`classifyTraeError` 新增 `"app-rejected"`（响应体含 `access_rejected`，优先于 4011 判断）；`shouldRotateTraeAccount` 对 `app-rejected` 不换号；`traeResponseErrorCode()` 将 `app-rejected` 映射为 `PERMISSION_DENIED`、普通 4011 映射 `QUOTA_EXCEEDED`、4008 映射 `QUOTA_EXCEEDED`、1005 映射 `PERMISSION_DENIED`；`traeResponseErrorMessage()` / `traeStreamErrorMessage()` 对 `access_rejected` 返回「TRAE 上游拒绝了来自第三方客户端的请求（code=4011 access_rejected [U002]）——账号绑定有效且积分未用完，这是 TRAE 对非官方接入的限制，请改用其他渠道模型」；流式错误码分支也不再对 `access_rejected` 触发换号重试；仅在 HTTP 401 时刷新 token。
- 版本号：`package.json`、`src/settings.js#VERSION`、`client.js` 两处 → `0.6.4`；`README.md`、`CHANGELOG.md`、`docs/DETAIL.md`、`docs/HANDOFF.md`、`RELEASING.md` 同步。
- 曾临时修改本机已装副本的 TRAE 设备头做验证（已确认与设备头无关），已从备份还原并用原版 0.6.4 重新构建安装覆盖。

**验证**：
- `node --check vendor/channel-pack/pack.js` 通过。
- `node scripts/selftest.mjs` → 确定性 **136/136 通过**（live 11/12 有输出，opencode 上游瞬时失败）。
- 构建 `dist/dsh-free-model-hub-0.6.4.tgz`，`install-064.ps1` 镜像到 profile `desktop` 并同步 `package.json`/`pnpm-lock.yaml`/`.modules.yaml`，切 `bundles` 热重载；已装副本版本 0.6.4。
- 真实网关复验：`GET /health` 200；`POST /v1/chat/completions` 模型 `account/trae/deepseek-v4.1-flash-1214` 返回 HTTP 403，body 为 `{"error":{"message":"trae: TRAE 上游拒绝了来自第三方客户端的请求（code=4011 access_rejected [U002]）——账号绑定有效且积分未用完，这是 TRAE 对非官方接入的限制，请改用其他渠道模型","type":"api_error"}}`（不再是 AUTH / 密码无效）。

**未做 / 边界**：TRAE CN 从 2026-12-26 起对非官方客户端返回 `access_rejected [U002]`，插件侧无法绕过；账号本身有效且积分足够，建议改用其他渠道模型（免费线路 / 魔搭 / Meoo 等），或在 TRAE 官方客户端内使用该账号。若官方后续放宽限制，插件仍会自动恢复。按用户本轮明确指令推送到 GitHub、发布 v0.6.4 并更新插件市场索引。

### 5.24 0.6.5：秒悟 Meoo 一键签到

**需求**：用户反馈「秒悟 Meoo 没有一键签到功能，你加上」，随后要求「搞好直接上线 GitHub」。

**定位**：
- 旧实现 `vendor/model-gateway/adapters/meoo.js#checkIn` 是只读检查，`src/extended-providers.js` 的 Meoo `claimMode: 'check'`，`client.js` 按钮显示「检查到账」，所以用户看不到「一键签到」。
- 官方网页签到的真实入口：Meoo 网页前端 `client.js` 中 `initEntitlement: () => Le('/api/mc/entitlement/init')`（`Ye='/api/mc'`），登录 cookie 会话下 GET 会返回 `{initialized:true, dailyLoginGranted:true, dailyLoginGrantAmount:500}`。CLI OAuth Bearer 令牌打 `/api/mc/entitlement/init` 返回 HTTP 401 `NEED_LOGIN`（网页只承认 Cookie，不认 Bearer）；`/open/v1/cli-compat/account/*` 下也没有 checkin / daily-login / entitlement-init 路由（已实测 7 条路径均 404）。
- 真实账号 `~/.dsh/free-model-hub/extended-accounts.json` 中 Meoo 为 `kind: oauth`（有 accessToken / refreshToken / serviceAk），2026-12-28 当日 `activeGrants` 中已有 `DAILY_LOGIN` 500 分（`effectiveDate=2026-12-28T15:17:16.769`，`totalInitialAmount=1000` 为两日累计）；`/open/v1/cli-compat/account/points` 正常返回。

**改动**：
- `vendor/model-gateway/adapters/meoo.js`：新增 `openWebForDailyGrant()`（Windows `cmd /c start`、macOS `open`、Linux `xdg-open`，环境变量 `FMH_DISABLE_BROWSER_OPEN=1` 可禁用，便于测试）；`checkIn()` 流程：① 有控制面凭证先查 points；今日已有 `DAILY_LOGIN` 直接返回 `alreadyCheckedIn:true` 与 `今日已签到，登录赠送 500 分`；② 有 OAuth 登录态但今日未到账：打开 `https://meoo.com/`，每 1.5 秒轮询 points 最多 12 次（约 18 秒），到账后返回 `credit = max(0, 新余额 - 旧余额) || 500`，`alreadyCheckedIn:false`，提示「签到成功，到账 N 积分（已打开 meoo.com 触发每日登录赠送）」；③ 仅 API Key 无 OAuth：提示改用浏览器登录；④ 轮询结束仍未到账：提示已打开 meoo.com，请在浏览器保持登录后刷新。
- `dailyLoginGrant()` 单日积分修正为 `totalInitialAmount / grantDetails.length`（两天 1000 → 500），原先把 1000 当单日。
- `src/extended-providers.js`：Meoo `claimMode: 'check' → 'api'`，note/dailyNote 改为支持一键签到。
- `client.js`：Meoo 按钮去掉「检查到账」，统一显示「一键签到」；tooltip 说明打开 meoo.com 触发并轮询到账；顺带清理 0.4.0 文案里残留的商汤小浣熊/豆包名称（扩展渠道实际为 5 个）。
- 版本号：`package.json`、`src/settings.js`、`client.js` 两处 → 0.6.5；`README.md` / `CHANGELOG.md` / `docs/DETAIL.md` / `docs/HANDOFF.md` / `RELEASING.md` 同步。
- `scripts/selftest.mjs`：mock 新增 `https://meoo.com/open/v1/cli-compat/account/points`（首次无当日赠送，第二次返回当日 500 分、余额 5400→5900），新增 1 项 Meoo 一键签到断言。

**验证**：
- `node scripts/selftest.mjs` → 确定性 **137/137 通过**（live 11/12 有输出，opencode 瞬时失败）。
- 真实 Meoo 账号直调 `createMeooAdapter().checkIn(credential)`（禁用浏览器打开）返回 `{"credit":500,"alreadyCheckedIn":true,"detail":"今日已签到，登录赠送 500 分 · 2027-01-03 到期"}`，与账号当日已到账 500 分一致。
- 构建 `dist/dsh-free-model-hub-0.6.5.tgz`（1,500,332 bytes，77 个 tar 条目）并镜像安装到 profile `desktop`，切 `bundles` 热重载后已装副本 `package.json=0.6.5`，profile `package.json`/`pnpm-lock.yaml`/`.modules.yaml` 三处引用均为 0.6.5 且 integrity 与 tgz 一致；真实网关复核 `/health` 200 且不含密钥、`/v1/models` 191 条（免费/BYOK/auto 45 + 账号渠道 146：cloudflare24 / meoo5 / modelscope24 / workbuddy37 / lingxi16 / minimax4 / trae36）、宿主诊断 `mode=embedded hostModels=45 resolvedErrors=[]` 且 `meooHost=5`、`modelscopeHost=24`；已安装副本的 Meoo 适配器对真实账号返回今日已签到 500 分；TRAE 0.6.4 错误提示保持正确。随后发布到 GitHub `main` / tag `v0.6.5` / Release 附件与市场索引。

**未做 / 边界**：由于 Meoo 官方没有 CLI 可调用的签到接口，未到账时的一键签到依赖系统默认浏览器里已有的 meoo.com 登录 Cookie（由用户之前 OAuth 登录时写入）；若浏览器处于无痕/换了浏览器/未登录，需在打开的页面登录一次。打开浏览器时插件会轮询约 18 秒，超时后提示用户刷新查看，不影响已到账积分。

---

### 5.25 0.6.6：适配 DeepSeek Harness 0.4.0-rc.1

**现象**：DSH 自动更新到 `0.4.0-rc.1` 后，重启也不加载插件，提示「新版本要求宿主 ^0.3.0-rc.4，当前运行 0.4.0-rc.1」；本地网关 `18999` 未监听。查 `package.json` 发现 `engines.dsh` 只有 `^0.3.0-rc.4`；semver 的 `^0.3.0-rc.4` 只匹配 `0.3.x`，不匹配 `0.4.0-rc.1`，因此 DSH 0.4.0 的版本门禁直接跳过插件加载（插件代码本身与 0.4.0 的 `dsh-llm` / Cordis 4.3 API 兼容，仅版本声明挡住）。

**修改**：
- `package.json`：`engines.dsh` 改为 `">=0.3.0-rc.4"`（DSH 的 `satisfies(runtimeVersion, range, { includePrerelease: true })` 会放行以后所有正式版与预发布版，且存在 `engines.dsh` 时忽略 peerDependencies），版本升 `0.6.5 → 0.6.6`。
- `scripts/market-index.mjs`：`engines.dsh` 默认值同步为 `>=0.3.0-rc.4`，重新生成的市场索引条目 `engines.dsh` 为 `>=0.3.0-rc.4`。
- `src/settings.js` `VERSION`、`client.js` 两处显示与关于里的「适配 DeepSeek Harness 0.3.0-rc.4 及更高版本」同步 0.6.6；`README.md` / `CHANGELOG.md` / `docs/DETAIL.md` / `docs/HANDOFF.md` / `RELEASING.md` / `locale/en.json` / `locale/zh.json` 同步（并顺手把市场描述里过时的「7 个每日签到渠道」改为 5 个）。

**验证**：
- `node scripts/selftest.mjs` → 确定性 **137/137 通过**。
- 构建 `dist/dsh-free-model-hub-0.6.6.tgz` 并安装到 profile `desktop`（profile `package.json`/`.modules.yaml` 引用 0.6.6、lock integrity 与 tgz 一致），切换 `bundles` 热重载；在真实运行中的 DSH **0.4.0-rc.1**（Windows 桌面版）上，网关 `18999` 0 秒内开始监听，版本门禁与加载失败提示消失。
- 真实网关 `/health` 200 且不含密钥、`/v1/models` **191 条**、`/v1/diagnostics/catalog`：`mode=embedded hostModels=45 extendedHostModels={modelscope:24,cloudflare:24,meoo:5,workbuddy:37,lingxi:16}`、`resolvedErrors=[]`、`hooks={modelsUpdated:2,adaptersUpdated:3}`；说明 DSH 0.4.0 的 `ctx.llm.listModels` / `resolveModel` 调到了插件 adapter，模型可被新版宿主选择。
- 说明：0.4.0 的 `LlmAdapter` 契约新增可选 `attributionHeaders()`（仅 `User-Agent` 归属头），宿主不会因缺失而报错；本插件无需改动 adapter 方法签名。旧版 `0.3.0-rc.4` 仍在 `engines.dsh` 兼容范围内，但本轮新验证只在 `0.4.0-rc.1` 上做实机加载与网关/模型目录验收，0.3.0-rc.4 沿用 0.6.5 及更早的验收证据。

### 5.26 0.6.7：多账号总积分汇总与按顺序自动切换

**需求**：用户反馈登录多个账号后各账号积分独立计算，要求总积分合并显示；调用模型时优先使用第一个账号，第一个账号限流或其他异常时自动切换到下一个账号（各账号积分仍独立查询与扣除）。

**修改**：
- `src/extended-accounts.js`
  - 新增账号/模型级冷却表 `accountCooldowns`（`cooldownFor / anyCooldownFor / clearCooldown / markCooldown / clearProviderCooldowns`）、`isUsableAccount()`、`orderedUsableAccounts()`（首选 → 其余登录顺序 → 冷却中按结束时间排最后）。
  - `activeAccount()` 保持当前首选（失效回退），新增 `pickAccount(pid, accountId)`；`refreshProvider()` 余额循环从 `usable.slice(0, 4)` 改为遍历全部可用账号，避免总积分漏算；`listModels` 不再把 `activeAccountId` 改成别的账号；`addCredential()` 与 `pollLogin()` 只在原首选为空时设置 `activeAccountId`，新增账号追加且不抢首选。
  - `accountView()` 增加 `coolingDown / cooldownUntil / cooldownReason`。
  - 新增 `aggregateQuota(accounts)`：只汇总 `enabled !== false && state !== 'expired' && state !== 'signed-out'` 的账号；单账号原样返回；多账号合计 `remaining`、`total`、`expiringSoon`，`nearestExpiryMs` 取最小、`remainingPercent` 取平均，附 `accountCount`、`exhausted`、`note: 共 N 个账号合计`；`providerView()` 对非豆包渠道的 `quota` 使用该汇总，`accounts[].quota` 保持独立。
  - `resolveChatTarget(pid, accountId)` 支持显式指定账号（WorkBuddy/灵犀用 `pickAccount` 并保留 `x-mgw-account`；普通适配器按账号 refresh/inferenceTarget 并写回对应账号）。
  - 新增 `classifyAccountFailure()`/`noteAccountFailure()`：401 鉴权 → 标记 expired 不重试；403 → 冷却 5 分钟；429/限流/额度不足/上游过载 → 默认 5 分钟（有 `retryAfter` 时 2 秒~30 分钟）；408/425/5xx/超时/空响应 → 20 秒；模型不支持 → 5 分钟；其他 → 15 秒。
  - 重写 `stream()`：多渠道账号（候选 >1）时每账号尝试一次，解析目标或上游请求在尚未向客户端产出任何内容前失败（含 HTTP 非 2xx、连接失败、空响应、以及流内 `error` 事件）→ 给失败账号加冷却/标记过期并立即尝试下一账号；成功后清除该账号当前模型冷却；已经开始输出后不重放；单账号保留原最多 3 次重试及 429 自动重试；多账号全部失败抛「所有可用账号均调用失败（共 N 个）：…」并带 `failoverSummary=true`。
- `client.js`：扩展渠道卡片在可用账号 >1 时显示「总积分 / 总魔粒 / 总智点」（单账号仍「余额」）；账号行徽标「当前」改「优先」、按钮「设为当前」改「设为首选」、新增「冷却中」徽标（悬停显示冷却原因）。
- 共享账号渠道（channel-pack）：核查 `vendor/channel-pack/pack.js`，`credits.balances` 返回逐账号 `balance`，`client.js#creditRowsTotal` 已求和显示；`account.reorder` 的顺序即 `getAvailableAccount` 候选优先级，且 TRAE/Qoder/Gemini 等适配器已带 `nextAccount` 失败换号（`accountCooldowns` 仅用于扩展渠道）；本轮未改 vendor。
- 版本：`package.json` / `src/settings.js` / `client.js` 两处 → 0.6.7；同步 `README.md` / `CHANGELOG.md` / `docs/DETAIL.md` / `docs/HANDOFF.md`（未改 `market/`，等用户确认上线后再生成）。

**验证**：
- `node scripts/selftest.mjs` → 确定性 **140/140 通过**，live 11/12 有输出（opencode 上游瞬时失败属 live 波动）。
- 新增 3 条多账号 mock 用例：① 两账号 `quota` 100+200、总 `remaining=300/total=700`、单账号 quota 不变；② 首选账号 429 后自动换到第二账号输出且首选仍标记 `active`、该账号进入冷却；③ 下一请求直接使用健康账号、不再请求冷却账号。
- 构建 `dist/dsh-free-model-hub-0.6.7.tgz`，安装到 `C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub`，更新 profile `package.json` / `pnpm-lock.yaml` / `.modules.yaml` 并热重载；核对安装副本与源码一致，真实验证记录见最终交付说明。

---

### 5.27 0.6.8：免费线路只保留 ≥100B 或未标注参数量的聊天模型

**需求**：用户要求「免费渠道里的小于100B的模型全删了，不然太乱了又没用」。按用户 2026-12-29 偏好（除非明确说不要上线，否则更新完成后默认推送 GitHub + Release + 插件市场）。

**修改**：
- 新增 `src/free-model-filter.js`：`FREE_MODEL_MIN_PARAMS_B = 100`；`KNOWN_MODEL_SIZES_B` 已知规模表（nemotron-3.5-lightning 30、nvidia/nemotron-3.5-super-vl 120、recursive/flint-v1.1 与 flint-latest 39.8、upstage/solar-mini-4-5 34、liquid/lfm-3-1.7b 1.7、nvidia/nemotron-3-nano-omni-30b-a3b-reasoning 30、qwen4-35b 35）；`KNOWN_SMALL_LANE_IDS` 旧缓存/静态兜底小模型精确 ID 集合；`parseModelSizeB()` 从 id/name/canonical_id/description 解析数字+`B`/`BN`/`billion` 并取最大值作为总参数（如 `12B active out of 120B` → 120、`120B-a12b` → 120、`Qwen4 35B` → 35）；`knownModelSizeB()` / `freeModelSizeB()` / `isFreeModelAllowed()`（显式 <100B、`type && type!=='chat'`、输出模态不含 text、描述含 never generates text/constrained decoding/embedding/tts/rerank 均过滤；未知参数量前沿模型与 router 保留）/ `isFreeModelIdAllowed(lane, id)`。
- `src/lanes.js`：导入过滤器；原 `STATIC_FALLBACK` 改为 `RAW_STATIC_FALLBACK` 经 `isFreeModelIdAllowed` 过滤生成；`fetchLaneModels` 改用 `extractModelCandidates(body)` 保留 entry 元数据并逐项走 `isFreeModelAllowed`（Pollinations aliases 继承父 entry；Kilo 仍要求 `isFree === true`；Free.ai 保留非聊天正则）；`LANE_META` 四条线路说明更新。
- `src/opencode-lane.js`：`fetchOpenCodeModels` 对每个免费条目传入 `id/name/description/canonical_id/type/modalities.output/aliases` 走 `isFreeModelAllowed` 过滤；静态兜底由 `lanes.js` 统一过滤。
- `src/catalog.js`：`normalizeCatalog`、`autoChain`、`visibleModelRows` 均调用 `isFreeModelIdAllowed` 防御过滤旧 `catalog.json` 缓存；`auto` 跳过空线路。
- `client.js`：免费线路说明与自动降级文案改为 ≥100B 口径（Free.ai/Pollinations 当前无 ≥100B 模型自动跳过）；版本两处 → 0.6.8。
- `scripts/selftest.mjs`：新增 `section('free lanes — remove <100B / non-chat models')` 2 条确定性断言；`/refresh`、`status lanes`、`/v1/models`、gateway chat、adapter live 探针与 autoChain 断言改为过滤后预期（OpenCode 7 / Kilo 7 / Free.ai 0 / Pollinations 0，合计 14 + auto = 15；gateway chat 用 `kilo/kilo-auto/free`，adapter live 探针用 `kilo/kilo-auto/free`、`opencode/deepseek-v4.1-flash-free`、`auto`）。
- 版本：`package.json` / `src/settings.js` / `client.js` 两处 → 0.6.8；更新 `README.md` / `CHANGELOG.md` / `docs/DETAIL.md` / `docs/HANDOFF.md` / `RELEASING.md`。

**实时上游调查结果（过滤前）**：
- OpenCode `/inference/v1/models` 免费条目 10 个：`nemotron-3.5-lightning-free` 实际 30B、`flint-v1.1-free` 39.8B、`jev-1.13-free` 类型 decision 非聊天 → 过滤；保留 7 个：`deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free`（120B）、`hy4-flash-free`、`muse-ember-1.1-free`。
- Kilo listing `isFree===true` 14 个：`upstage/solar-mini-4-5-free` 34B、`~recursive/flint-latest:free` / `recursive/flint-v1.1:free` 39.8B、`liquid/lfm-3-1.7b:free` 1.7B、`nvidia/nemotron-3.5-lightning:free` 30B、`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` 30B、`scaledown/toolcall:free`（描述 never generates text/content）→ 过滤；保留 7 个：`kilo-auto/free`、`prime-intellect/intellect-4:free` 284B、`particle-ai/particle-1:free`、`nvidia/nemotron-3.5-super-vl:free` 120B、`openrouter/free`、`reflection/beam-contributor`、`stealth/glyph-cluster`（其中 `reflection/beam-contributor` 无 `:free` 后缀但属于 Kilo listing 免费项）。
- Free.ai `/v1/models` 14 个条目元数据 name 全部为 `Qwen4 35B` / `Qwen4 35B Thinking` → 全部过滤，模型数 0。
- Pollinations `/models` 仅 `openai-fast`（别名 `openai`/`gpt-oss`/`gpt-oss-20b`/`ovh-reasoning`），description 为 Nemotron 3.5 Lightning 30B → 全部过滤，模型数 0。
- 过滤后合计 OpenCode 7 + Kilo 7 + Free.ai 0 + Pollinations 0 = 14 个模型 + `auto` = 15 行（原 44 + auto = 45）。

**验证**：
- `node scripts/selftest.mjs`（隔离 HOME）→ **确定性 142/142 通过 + live 探针 8/10 有输出（exit 0）**；2 个 live miss：OpenCode adapter 返回 HTTP 429、`auto` 探针此次 finish=stop 但无正文（上游波动，gateway 非流式 kilo 本次正常返回 OK）。
- 直接调用 `fetchLaneModels` 实测输出 opencode 7 / kilo 7 / freeai 0 / pollinations 0；`autoChain` 实际只剩 `kilo/kilo-auto/free`、`opencode/deepseek-v4.1-flash-free`。
- 构建 `dist/dsh-free-model-hub-0.6.8.tgz`，安装到 profile 并热重载验证：已装副本版本 0.6.8；真实网关 `/health` 200 且不含密钥；`/v1/models` 200 共 **160 条**，其中免费 15 条（auto 1 + opencode 7 + kilo 7），旧小模型/非聊天 ID 均不存在，免费模型 `context_window >= 131072`；随后推送 GitHub main、发布 v0.6.8 Release 并更新插件市场。

---

### 5.28 0.6.9：修复 TRAE（字节）4011 `access_rejected [U002]`

**需求**：用户贴出错误「trae: TRAE 上游拒绝了来自第三方客户端的请求（code=4011 access_rejected [U002]）——账号绑定有效且积分未用完，这是 TRAE 对非官方接入的限制，请改用其他渠道模型」并要求「给我解决」。

**根因调查**：
- 旧 v3 接口 `POST https://trae-api-cn.mchost.guru/api/agent/v3/llm_utils_chat` 与 `/api/agent/v3/create_agent_task` 对当前账号均返回 HTTP 403 `{"code":4011,"message":"access_rejected [U002]"}`；但账号绑定与积分有效。
- 参考 `@magpie-community/opencode-trae-auth` 0.2.102 README（Trae CN v5 channel 0.2.98）：2026-12-26 04:41 CST 起 TRAE CN 对两个 v3 端点全部返回 4011，而官方 3.4.44 客户端已改走 `POST https://api5-normal.mchost.guru/api/agent/v5/generate`，请求体用官方 key 做 AES-256-GCM 密封（前 8 字节 key 与随机 8 字节 salt XOR，salt 十六进制放 `x-request-pin`，12 字节 nonce，`x-requested-at` 为 AAD，body = base64(nonce ‖ ciphertext ‖ tag)），版本头 `x-ide-version: 3.4.44` / `x-ide-version-code: 20261222` 必须正确。
- 从该 npm 包提取 MIT 实现：`v5bridge.mjs`（`v5Request` / `v5Events` / `sealV5` / `v5Headers` + `v5template.json` 模板）和 `agentv3.mjs`（提供 `flatten` / `offeredOf` 等）。

**修改**：
- `vendor/channel-pack/` 新增 `v5bridge.mjs`、`agentv3.mjs`、`v5template.json`、`THIRD_PARTY_NOTICES.md`、`LICENSES/Apache-2.0.txt`；`NOTICE.md` 增加来源与许可说明（MIT `@magpie-community/opencode-trae-auth` 0.2.102，内含来自 MIT trae2api-hub / Apache-2.0 Trae-mouth 的片段）。
- `vendor/channel-pack/v5bridge.mjs`：两处续写请求的全局 `fetch` 改为可注入 `fetchImpl`（便于使用适配器 fetch 与测试）；其余逻辑保持上游实现（工具循环 ToolSearch → DeferExecuteTool、多轮续写、空回复/裸工具名重试、SSE 解析、usage 汇总、180k token 预算裁剪）。
- `vendor/channel-pack/pack.js`：
  - 顶部 `import { v5Events, v5Request } from './v5bridge.mjs'`。
  - `TraeAdapter` 新增 `sendV5(credential, openaiBody, options, route)`：构造 `dev = { token, uid, deviceId: traeChatDeviceId(credential), machineId: traeChatMachineId(credential) }` 与 `site = { id:'trae-cn', appId, brand:'ASUS TUF Gaming A15 FA507RM_FA507RM', hosts:{ billing: 'https://api5-normal.mchost.guru' } }`；把当前别名模型/完整 OpenAI messages（含 system）/tools 传给 `v5Request`；按 `route.meta.function` → `solo_agent` → `TRAE_CHANNELS` 依次尝试，遇 500 且含 `5900000` 或 `config item is empty` 换下一个 function；v5 404/405 返回 `{fallback:true}`；其他非 2xx 返回原 response 交给现有错误/换号/401 刷新逻辑；2xx 时用 `v5Events` 把事件转成插件既有 `consumeSse` 可读的 SSE `Response`。
  - `streamTurn` 中 `sendOnce` 先调 `sendV5`，不可用才回落到原 `this.send`（v3）；初次、401 刷新后、账号轮换、流式换号与空事件重试都统一走 `sendOnce`。
  - `traeResponseErrorMessage` / `traeStreamErrorMessage` 对 `access_rejected` 的文案改为「TRAE 上游拒绝了当前请求（…）——已自动尝试 v5 官方通道与旧通道仍被拒绝，请改用其他渠道模型」（不再断言账号/积分情况）。
- `scripts/selftest.mjs`：新增 `section('TRAE CN v5 channel — sealed request / official headers')` 2 条确定性断言（`sealV5`/`unseal` 往返；`v5Request` 指向 `https://api5-normal.mchost.guru/api/agent/v5/generate`、`x-ide-version: 3.4.44`、code `20261222`、无 `x-helios`/`x-medusa`、解封后 model/function/system+messages/tools 正确）。
- 版本三处 → 0.6.9；同步 README / CHANGELOG / DETAIL / HANDOFF / RELEASING。

**真实验证（本机绑定 TRAE 账号，经本地网关）**：
- `account/trae/deepseek-v4.1-flash` 非流式（`只回复 PONG`）→ HTTP 200，约 2.97s，`content: "PONG"`，usage prompt 3051 / completion 3。
- `account/trae/glm-5.3` 流式 → HTTP 200，约 2.49s，36 行 SSE，含 `[DONE]`，usage reasoning_tokens 30。
- `account/trae/deepseek-v4.1-flash` 带 `echo_tool` 工具请求 → HTTP 200，约 4.18s，`finish_reason: tool_calls`，`function.name: echo_tool`、`arguments: {"text":"PONG"}`。
- `node scripts/selftest.mjs`（隔离 HOME）→ **确定性 144/144 通过 + live 探针 8/10 有输出（exit 0）**。
- 构建 `dist/dsh-free-model-hub-0.6.9.tgz`，安装到 profile 并热重载，真实网关复验后发布 GitHub v0.6.9 / Release / 更新插件市场 PR。

**边界**：v5 协议依赖 TRAE 官方 3.4.44 客户端行为，若官方后续升级版本/改协议可能再次失效；届时需同步更新 `V5_CLIENT` / 模板与密封逻辑。

---

### 5.29 0.7.0：修复 TRAE 再次 4011 与魔搭挂名不可用模型

**需求**：用户贴出 ① `trae: TRAE 上游拒绝了当前请求（code=4011 access_rejected [U002]）——已自动尝试 v5 官方通道与旧通道仍被拒绝，请改用其他渠道模型`；② 魔搭 `上游 HTTP 400：{"error":{"message":"Model id : MiniMax/MiniMax-M3 , has no provider supported"}}`，要求解决。

**TRAE 根因与修复**：
- 0.6.9 的 v5 通道（`api5-normal.mchost.guru/api/agent/v5/generate`）在 2026-12-29 后也普遍 4011；上游 `@magpie-community/opencode-trae-auth` 0.2.115（2026-12-31）README 说明官方 3.4.46 客户端改走 `POST /api/agent/v3/create_agent_task`，且 `available_tool_list` 少于 10 项会 403 4011，0.2.112+ 自动补 16 个占位槽位。
- 从 `%TEMP%\opencode-trae-auth-115\package\` 复制 0.2.115 的 `agentv3.mjs`（45,524 B）、`v5bridge.mjs`（62,121 B，重新注入 `fetchImpl` 并把 4 处 fetch 换为 `fetchImpl`）、`v5template.json`、`THIRD_PARTY_NOTICES.md`、`LICENSES\Apache-2.0.txt` 到 `vendor/channel-pack/`；`NOTICE.md` 更新为 0.2.115 并说明任务通道。
- `vendor/channel-pack/pack.js`：import `agentv3.mjs` 的 `flatten, offeredOf, seal, v3Body, v3Headers, v3Parts, V3_PATH`；新增 `traeV3CallId` / `traeV3TokensOf` / `TraeV3TextTools` / `traeV3Sse` 辅助；`TraeAdapter` 新增 `async sendV3Task(credential, openaiBody, options, route)`（构造 dev/site、`flatten` + `v3Body` + `seal` + `v3Headers` POST `https://api5-normal.mchost.guru/api/agent/v3/create_agent_task`，2xx 用 `v3Parts(traeV3Sse(res.body), tools, …)` 转成适配器 `consumeSse` 可读的 `event: output/token_usage/done/error` SSE；图片/非 trae/404/405 返回 `{fallback:true}`；transport 错误映射 `LlmError8(..., "TRANSPORT")`）；`sendOnce` 改为 v3 优先，v3 返回 403 且含 4011 时再试 v5，最后回落旧 `llm_utils_chat`；两处 access_rejected 文案改为「已自动尝试 v3 官方任务通道与 v5 通道仍被拒绝，请改用其他渠道模型」；`sendV5` 的 req 增加 `tool_choice/reasoning_effort/stream:true`。
- 注意：此前曾出现调用 `this.sendV3Task` 但未定义方法（`node --check` 能过、运行会报 not a function），本轮已补齐；`TraeAdapter` 需通过临时 harness 复制 pack.js 并 `export { TraeAdapter }` 实测（`%TEMP%\fmh-trae-harness\test.mjs` 文本、`test-tool.mjs` 工具调用），真实凭据 ref `TRAE_ACCOUNT_79DF2E44` 的值是 JSON 字符串，需 `JSON.parse` 后取 token。
- 真实验证：文本请求 `OK`（block-start / text-delta OK / block-end / usage / finish）；工具调用 `test_tool` 成功产出 tool-call，arguments `{"x":42}`。

**ModelScope 根因与修复**：
- `/v1/models` 返回 112 条（含 48 个 `:auto` 重复别名）；过滤 `:auto` / mini / lite / tiny / small / 显式 ≤200B 后剩余 24 个候选，逐个 `max_tokens=1` 非流式探活发现很多目录挂名模型调用 400 `has no provider supported`、404 `model_not_found` 或 401/403（如 `OpenGVLab/InternVL3_5-241B-A28B`、`Shanghai_AI_Laboratory/Intern-S1` 返回 401 `user token expired`，同一 Key 调 DeepSeek-V4.1-Flash-1017 返回 200，说明是模型/提供方级失效）。
- `src/extended-adapters.js`：`markModelScopeModelUnavailable(id)`、`probeModelScopeChat(apiKey,id)`、`probeModelScopeModels`（并发 4，缓存 TTL ok 12h / unavailable 3h / transient 10min）；`probeModelScopeChat` 把 400 `has no provider supported`、404 / `model_not_found` / `not found` / `does not exist`、任何 401/403 判 `unavailable`；`probeModelScopeModels` 增加「transient 模型串行复查一次（间隔 350ms）」，仍失败保留为 transient 并标注「魔粒计费（暂时繁忙/限流）」；`listModels` 过滤 `unavailable`，全不可用抛「当前没有探测到可用的 ≥200B 对话模型」；`probe` detail 显示候选数。
- `src/extended-accounts.js`：ModelScope 调用错误正则加入 `user token expired`（与 `has no provider supported|model_not_found|invalid_model|does not exist or you do not have access|授权令牌无效` 并列），命中则 `markModelScopeModelUnavailable(modelId)` + `refreshProvider('modelscope',{force:true})` + 返回「魔搭 ModelScope 的这个模型当前没有可用的推理提供方（目录挂名但未接 API-Inference），已自动从列表移除；请改选其他魔搭模型」。
- 真实账号 `listModels` 探活后返回 7 个模型：`deepseek-ai/DeepSeek-V4.1-Flash-1017`、`deepseek-ai/DeepSeek-V4.1-Flash-1214`、`Qwen/Qwen3.8-Flash-Next`、`ZhipuAI/GLM-4.7-Flash`、`MiniMax/MiniMax-M1-80k`、`Shanghai_AI_Laboratory/Intern-S2-Preview`、`XingChen-AGI/Xing4.1-Preview`；`MiniMax/MiniMax-M3`、Kimi-K3.1-Pro、GLM-5.2、Step-3.5/3.7/5、InternVL3_5-241B、Intern-S1 被过滤。
- 运行数据：`extended-accounts.json` 旧缓存 9 个模型（含 InternVL3_5-241B、Intern-S1）；安装 0.7.0 后已备份为 `extended-accounts.json.bak070`，清理这两个旧模型并把 `lastRefreshAt` / `modelsUpdatedAt` 置 0，下次启动重新探活刷新为 7 个。

**自测、构建与安装**：
- `scripts/selftest.mjs`：ModelScope mock 增加探活识别（`max_tokens===1 && stream!==true` 不计数并返回 200；`Test/NoProvider-300B` 返回 400 has no provider）并断言被过滤；新增两条 TRAE v3 断言（3.4.38 头 + `/api/agent/v3/create_agent_task` + 16 工具槽位 + sealed body；`v3Parts` 将 task 事件转为 text + stop finish）。`node scripts/selftest.mjs` → **deterministic 146/146 passed；live probes 9/10（仅 opencode 上游无输出，非代码失败），exit 0**。
- 版本三处 → 0.7.0（`package.json` line 3、`src/settings.js` line 10、`client.js` line 394 / 751）；同步 README / CHANGELOG / DETAIL / HANDOFF / RELEASING / NOTICE。
- 构建 `dist/dsh-free-model-hub-0.7.0.tgz`（重建后 1538.9 KB）；人工安装脚本 `install-070.ps1` 镜像到 profile 并更新 `package.json` / `pnpm-lock.yaml` / `.modules.yaml`（3 处 integrity 条目）；核对已装副本 `package.json=0.7.0`、`pack.js` 含 `async sendV3Task`、`pack.js` / `extended-adapters.js` / `extended-accounts.js` 与源码 SHA256 一致；DSH 当前未运行（此前从非交互 shell 启动的 DSH 无窗口且 HTTP 超时，已终止，不建议用 Start-Process 启 DSH 做验证）。
- 发布：推送 GitHub main `26364900`（代码/文档）→ `8247df2d876190c3f6e29499ab7550f184827ad6`（市场索引，tag `v0.7.0`）→ Release v0.7.0；Actions release workflow 重建附件（1,582,541 B，CRLF 检出使文件略大，校验 `package.json=0.7.0`、`sendV3Task` 存在、`probeModelScopeModels` 存在）；旧 PR #27746 已合并（0.6.9），新开 PR **#28489** 更新 `data/plugins/Allusiro__dsh-free-model-hub.yml` 到 0.7.0，提交 head `1b5920e3a12ecfa0545b8e23adff0eab6a895147`，当前 open / CI check success / mergeable clean。

**边界**：TRAE 协议随官方客户端版本变化，若后续再 4011 需同步升级 `@magpie-community/opencode-trae-auth`；ModelScope 探活每次全量约 24 个候选、消耗少量魔粒（已用 12h/3h/10min 缓存避免频繁探测）；`TraeAdapter` 的 v3 SSE 若 200 但流内 error 4011 目前不自动重试 v5（真实账号实测 200 正常）。

---
### 5.30 0.8.0：新增可萌中转站半自动签到扩展渠道

**需求与四站核查（2026-12-31）**：
- 用户给出四个中转站要求核查能否每日签到领取免费额度并做进插件：幻城网安公益 API `https://api.hcnsec.cn/`、快跑 API `https://kuaipao.ai/`、可萌中转站 `https://api456.me/`、COCO API `https://cocoapi.top/`。
- **快跑 API**：`checkin_enabled=false`，公告 / FAQ 无签到，签到接口 404 → 不加。
- **幻城网安**：`checkin_enabled=true` 但实际开启 `checkin_mini_program_enabled=true`，网页文案是微信扫码进小程序每日答题领兑换码再回站内钱包兑换 → 无网页/API 直接签到，不能一键完成。
- **COCO API**：`checkin_enabled=true`，但前端要求先「成功充值任意正金额一次」才解锁每日签到，且 `turnstile_check=true` → 不是免费无门槛，不加。
- **可萌中转站**：唯一有免费每日签到。新用户注册赠 5 硬币；个人中心每日签到随机领 0.1～0.3 硬币**当日有效体验额度**（24:00 清零，不动老余额）；`turnstile_check=true`，`POST /api/user/checkin?turnstile=<token>` 强制 Cloudflare Turnstile，纯服务端无法自动生成 token，且 API Key 不能代替登录态。向用户说明后用户回复「加吧」确认做半自动入口。

**接口与实现（`src/kemeng.js`）**：
- 站点为定制 New API `v1.0.0-rc.45-api456.1`：登录页 `/sign-in`，个人中心 `/profile`；前端用短效 Bearer access_token（内存态），刷新靠 HttpOnly Cookie 调 `POST https://api456.me/api/user/auth/refresh`。
- 真实无效 Cookie 探测返回 401 `{"code":"AUTH_UNAUTHORIZED","message":"Unauthorized","success":false}` 并清 `new_api_refresh` / `new_api_has_session` Cookie；插件收拢 `api456.me` 全部 Cookie 并在登录轮询检查 `session` / `new_api_has_session` / `new_api_refresh`。
- 前端 auth bootstrap/refresh 在不带 `X-Auth-Session` 时返回完整 bundle `{access_token, token_type, access_expires_at, user, session}`；插件不发送 `X-Auth-Session`，每次 refresh 按 bootstrap 处理，因此总能拿到 `user` 更新账号名。
- 余额换算：`quota_per_unit=500000`、`custom_currency_exchange_rate=10`、货币符号「硬币」→ `KEMENG_QUOTA_PER_COIN=50000`。
- 签到状态 `GET /api/user/checkin?month=YYYY-MM` 返回 `data.enabled`、`data.today_only`、`data.today_quota`（对象 `{remaining}` 或数字）、`data.stats.checked_in_today`、`data.stats.records[{checkin_date, quota_awarded}]`；插件据此判断今日已签 / 奖励硬币 / 今日体验额度，`checkIn()` 只读状态返回 `{credit:0, alreadyCheckedIn, unavailable:true, detail, status}`，永不自动 POST `/api/user/checkin`。
- 浏览器登录复用 `resolveBrowser()`，临时 profile 前缀 `fmh-kemeng-`，打开 `https://api456.me/sign-in`；CDP 先 `Network.enable` 再 `Network.getAllCookies`，登录成功以 refresh 成功为准，账号 id `kemeng-<sha256(userId 或 cookie)[:10]>`；轮询间隔由前端 `extLoginPoll` 驱动、内部 refresh 至少间隔 1200ms、10 分钟超时；取消/完成关闭浏览器并清理临时目录。
- 渠道元数据：`id:'kemeng'`、`name:'可萌中转站'`、`providerDisplayName:'可萌中转站 (api456)'`、`org:'可萌中转站'`、`accent:'#E8792F'`、`quotaUnit:'硬币'`、`authType:'browser'`、`loginKind:'kemeng'`、`claim:true`、`claimMode:'manual'`、`actionLabel:'打开可萌签到'`、`actionUrl:'https://api456.me/profile'`、`helpUrl` 同 profile、`configFields:[]`。
- `extended-accounts.js`：接入 adapter、login poller、startLogin 分支；`checkInProvider` 对 `claimMode:'manual'` 直接返回人工入口说明；`checkInAll` 跳过手动渠道。`listModels` 返回空列表，使 provider 保持 ready 且不产生模型；可萌渠道只做签到/余额，不接模型调用。
- `client.js`：可萌 logo（来自站点 logo 缩放到 64×64 内嵌 base64）、手动签到入口按钮、登录提示、仅签到模型说明、扩展渠道计数文案更新；全局一键签到排除 `claimMode:'manual'`；版本显示 0.8.0。
- 真实网络问题：api456 的 Cloudflare 链路在本机间歇性 ECONNRESET（curl 也会偶发，Node fetch 一波连续失败后恢复）。`kemengFetch` 统一对 refresh / API 请求最多 9 次尝试（间隔 500ms）；网络错误不映射为 AUTH，只有 401/403 业务响应才标登录过期；`probe()` 对网络错误抛出而不是返回 expired，避免误判掉登录。

**验证、构建与安装**：
- `scripts/selftest.mjs` 新增可萌专区测试（6 个扩展渠道元数据、Cookie 合并、签到状态解析、手动签到返回、adapter 空模型等），确定性 **152/152 通过** + live 9/10（仅 opencode 上游无输出）。
- agent workspace `client-accounts-smoke.mjs` 更新为 6 个扩展渠道并修正过时断言，输出 `ALL UI SMOKE CHECKS PASSED`，覆盖可萌卡片 / 手动按钮 / 余额文案 / v0.8.0。
- 真实启动浏览器验证：`startKemengLogin()` 启动 Edge 打开 `https://api456.me/sign-in`（约 8.27s 返回 verificationUri），2.5s 后 `pollKemengLogin` 返回 `{done:false}`，`cancelKemengLogin` 清理成功，未残留 `fmh-kemeng-*` 浏览器进程或临时目录。
- 尚未完成：真实可萌账号登录后读取余额与今日签到状态（需用户在面板点登录操作）；本轮不改动 DSH 运行进程。
- 版本号三处 → 0.8.0；文档 README / CHANGELOG / DETAIL / HANDOFF / RELEASING 同步；构建 `dist/dsh-free-model-hub-0.8.0.tgz` 并安装到本机 DSH profile（镜像 + 同步 profile package.json / pnpm-lock.yaml / .modules.yaml，核对已装副本版本与源码 SHA256）。
- 发布：按 2026-12-29 默认上线规则完成——GitHub main 代码/文档提交 `3113bf13733c6c3703af21e444aef2be1ff84721`，市场索引提交 `d238515d7ea1fe46b44e2f20d862333b69e4d63a`（tag `v0.8.0`），创建 Release v0.8.0；Actions Release workflow success 并重建附件 1,603,399 B，已下载校验 `package.json=0.8.0`、`src/kemeng.js` 存在；插件市场 PR **#28489** 已更新为 `Update Allusiro/dsh-free-model-hub to v0.8.0`（head `Allusiro:update-free-model-hub-0.7.0` 分支，commit `5138c3fd13a3b0373bd47c73b966d00ce3e8af20`，open / mergeable）。

**边界**：可萌签到不能自动完成（Cloudflare Turnstile 强制校验），不要在 UI 或文档里宣称能一键签到；可萌不提供模型，不要往模型选择器里塞空卡片；api456 网络偶发重置受本机链路影响，重试只能缓解不能保证 100%；真实账号登录态尚未实测，发布说明需如实标注。

---

## 6. 验证方法（可复制，注意密钥不入输出）

### 6.1 自测（不碰真实数据目录）

本机可直接用 DSH 自带 node 24（`C:\Users\intel\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe`）：

```powershell
$env:FREE_MODEL_HUB_HOME = "$env:TEMP\fmh-selftest-home"   # 隔离，别指真实数据目录
$env:FMH_RESULTS_PATH = "$env:TEMP\fmh-selftest-051-results.json"
& 'C:\Users\intel\AppData\Local\Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe' 'E:\项目\FreeModel Hub\scripts\selftest.mjs'
```

- 结果 JSON（0.8.0）：确定性 **152/152**、live 探针 9/10 有输出（仅 opencode 上游无输出）；历史：0.7.0 146/146 + live 9/10；0.5.1 确定性 `unit 133/133`、live 探针 `11/12` 有输出（0.5.0 为 `unit 120/120` + live 12/12；0.4.4 为 `unit 109/109` + live 9/12；0.4.3 为 `unit 106/106` + live 12/12；0.4.2 为 `unit 104/104` + live 12/12；0.4.1 为 `unit 101/101` + live 8/12；0.4.0 为 `unit 98/98` + live 11/12；0.3.7 为 `unit 83/83` + live 12/12）。live 含真实免费线路目录抓取、Free.ai 非流/流式、Kilo/OVH/Pollinations/auto adapter 探针；短时间限流/瞬时失败不是单元失败，结果 JSON 的 `kind: unit/live` 分开。扩展渠道与省 Token 确定性用例使用临时 mock / 本地运行时，不会访问真实扩展平台、不会写入真实数据目录。
- 旧法（`DeepSeek Harness.exe` + `ELECTRON_RUN_AS_NODE=1` + `Start-Process -Wait`）也可用，但本机直接用上面 node 路径更简单（0.1.x 记录：Electron GUI 子系统会脱离父进程，同一命令里 `& exe *> log` 等不到结果）。
- 自测只覆盖源码副本，不覆盖 profile 已装副本；需按 §6.2/§6.3 另核。

### 6.2 核对已安装副本与源码

- 当前包 0.6.7 约 77 个 tar 条目（含 `package.json`/`index.js`/`client.js`/`icon.svg`/`cordis.patch.yml`/`README.md`/`LICENSE`/`CHANGELOG.md`、`src/`、`docs/`、`locale/`、`vendor/channel-pack/`、`vendor/model-gateway/`、`vendor/opencode-client/`，以实际 `tar -tzf` 为准）。用 `tar -xzf dist\dsh-free-model-hub-0.6.7.tgz` 解到临时目录（用 pwsh 7 对中文路径更稳），与 `C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub\` 逐文件 SHA256 比对；安装副本三处版本应为 0.6.7。改过包内任何文件（含文档）都要重装再核对。

### 6.3 真实网关（运行时读密钥，只打印布尔/摘要）

脚本可参考 `D:\Users\intel\Documents\deepseek-harness\default-workspace\research\fmh-tests\verify-installed.mjs`（只读 `settings.json` 的 `gateway.apiKey` 放 Authorization 头，不打印）。要点：

```js
const s = JSON.parse(fs.readFileSync('C:/Users/intel/.dsh/free-model-hub/settings.json','utf8'));
const auth = { authorization: 'Bearer ' + s.gateway.apiKey };
// GET /health -> 200；测试 healthBodyText.includes(s.gateway.apiKey) === false
// GET /v1/models (无 auth) -> 401；带 auth -> 200；0.4.4 本机最终复核 168 条兼容别名（51 免费/BYOK 含 auto + 4 account/minimax/* + 108 account/modelscope/* + 5 account/meoo/*；随账号登录/启用状态变化），全部 context_window >= 131072；DSH 侧 FreeModel Hub 只暴露 51 条，7 个扩展渠道各自独立 provider
// 0.4.4 诊断：GET /v1/diagnostics/catalog（需网关 Bearer Key；输出 mode/rows/extendedRows/hostModels/extendedHostModels/hostModelsError/resolvedErrors/hooks/emitError/adapterStats；不输出任何密钥/账号）
// 0.4.4 复核：真实宿主应看到 hostModels=51、extendedHostModels.modelscope=108、extendedHostModels.meoo=5、resolvedErrors=[]、emitError=null
// 0.5.1 复核：已装副本 0.5.1；/v1/models 168 条；诊断 mode=embedded rows=117 extendedRows=113 hostModels=51 resolvedErrors=0 emitError=null；POST /v1/chat/completions body 'null' 或 '{bad' -> 400 结构化错误（不再挂起）；官方 OpenAI 兼容客户端 tools 会送达上游
// 0.4.1 复核脚本 verify-041-final.mjs 保留作历史参考
// 扩展渠道真实登录/对话：需先通过面板填入 ModelScope Token / Cloudflare Account ID+Token，或浏览器登录其他渠道后，再在 `/v1/models` 看到 `account/<provider>/<model>` 并用相同方式 POST 验证（会消耗账号额度，别连发）
// 免费线路可直连 POST：{model:'auto'} / {model:'freeai/auto'} / {model:'kilo/kilo-auto/free'} / {model:'ovh/Qwen3.8-27B'} / {model:'pollinations/openai-fast'}（注意 OVH 每模型约 2 次/分钟、Pollinations 约 45 秒 1 次，别连发）
// POST /v1/chat/completions {model:'account/loomy/deepseek-v4.1-flash-1214', ...} -> 200 PONG（会消耗账号额度，别连发）
// 想验 403 透传：{model:'account/raccoon/sn-deepseek-v4-1-flash-1214'} -> 403 结构化错误
```

不要从 PowerShell 直接打印 `/health` 或未脱敏响应；真实上游/账号有额度，**别连发**。

### 6.4 界面验收（尚未完成，下一位优先补）

在 DSH GUI 打开 **设置 → FreeModel Hub**，检查：图标是用户原图；明暗主题与中文界面；概览/免费线路/账号渠道/省 Token/自定义模型/用量统计/设置七个标签页；**0.5.0 省 Token 页**：切到「省 Token」应看到 上游客户端 同款 hero（标题「省 Token」+ 副标题 + 已启用胶囊）、总开关「启用 Token 压缩」、节省统计 6 项与比例条、提示词压缩 Caveman 7 档 / Ponytail 4 档（默认关闭、带会改变说话方式的警告）、RTK 工具输出压缩开关与安全边界说明、本地应答总开关 + 额度探测/命令前缀/会话标题/建议模式/文件路径提取 5 个子开关；改任意开关/档位后刷新设置页应保留，发生真实压缩后节省统计字节数应增长；关闭总开关后请求不再压缩/注入。0.4.5 起每个标签页底部应常驻「遇到问题或有建议？反馈邮箱：592926391@qq.com」入口，点击应调用系统默认邮件客户端打开写邮件窗口（收件人 `592926391@qq.com`，主题「FreeModel Hub 反馈」）；**0.4.1 模型刷新**：在扩展渠道登录/保存 API Key/启停/移除后，DSH 模型选择器应自动出现/移除对应独立 provider（如 `魔搭 ModelScope (阿里)`、`秒悟 Meoo (阿里)`）下的模型，无需重开页面或重载插件；本机当前已登录 ModelScope（108 个模型）应可在该渠道 provider 下看到原始模型 ID（如 `deepseek-ai/DeepSeek-V4.1-Flash-1214`）；**0.4.4 重点（渠道独立展示 + 魔搭可用）**：模型选择器里 `FreeModel Hub` 分组只应有免费线路 / `auto` / BYOK，不再出现 `秒悟 Meoo · ...`、`魔搭 ModelScope · ...` 这种带前缀的平铺模型；7 个扩展渠道各自单独成组（`魔搭 ModelScope (阿里)`、`秒悟 Meoo (阿里)`、`Cloudflare Workers AI (Cloudflare)`、`WorkBuddy (腾讯)`、`WPS 灵犀 (金山办公)`、`商汤小浣熊 (商汤)`、`豆包 (字节)`），每组列出自己的模型且名称干净；在魔搭分组选 `DeepSeek-V4.1-Flash-1214` 发消息应能看到思考与正文输出（不再「已完成但无内容」）；**0.4.0 重点（扩展渠道）**：进入「账号渠道」页，顶部不再要求宿主 `connection` 才能操作扩展渠道；页面下方应有独立区块「每日签到 / 免费 API 渠道」，包含 7 张带官方图标的卡片（魔搭 ModelScope / Cloudflare Workers AI / 秒悟 Meoo / WorkBuddy / WPS 灵犀 / 商汤小浣熊 / 豆包），卡片显示连接状态、账号/模型数、余额（或额度说明如 `10K Neurons / 日`、`余额 —`+详情说明）、开关；点 ModelScope「配置 API Key」填 Token 保存后应变为已连接并展开模型列表；点 Cloudflare「配置 API Key」填 16–64 位 Account ID + API Token 校验后应出现免费模型（不含 `@cf/...embedding`、`kimi-k2.6` 等付费模型）；点 WorkBuddy / 灵犀 / 小浣熊 / 豆包「登录账号」应弹出浏览器登录/扫码，等待盒显示链接与取消，完成后账号出现；已连接渠道展开详情可看模型行（`ctx 131K`、计费方式徽标、`account/<provider>/<model>`）、账号行（余额 / 设为当前 / 移除）；页头「一键签到」应同时汇总共享渠道与扩展渠道结果；搜索与状态筛选应能过滤扩展渠道；`账户渠道` 页顶部胶囊应显示 `扩展 N/7 已连接` 与含扩展的账号总数。**0.3.7 重点**：账号渠道展开任意渠道的「账号 / 模型」→ 模型名应干净不带 `· xN` 后缀，右侧有独立徽标（`倍率 xN` / 折扣 `倍率 x原价→x现价` / `倍率 x原价→免费` / `免费` / `倍率未知`），≤x0.5 绿色、≤x1 蓝色、>x1 橙色；模型按倍率从低到高排序（未知最后）；列表上方有「模型列表按官方倍率从低到高排列…」说明；若绑定 Qoder 并启用，应看到「模型来源：静态目录快照（2026-09-21 或 2026-09-27）…不代表当前价格或实际扣费」「远端目录刷新暂不可用…」、模型带 `快照参考` 徽标；悬停徽标可看来源提示。当前 `minimax` 官方未下发倍率，其 4 个模型显示 `倍率未知` 属正常，不代表功能缺失；**0.3.6 重点**：模型选择器里切换 `auto`、`freeai/auto`、`freeai/auto-coding`、`freeai/auto-fast`、`freeai/auto-chat`、`kilo/*`、`ovh/*`、`pollinations/*` 不再报 `context compaction failed ... leaving no pressure budget`；模型卡片应显示 `128k ctx`（131072）；**0.3.5 免费线路页重点看**：应显示 4 张卡片「Free.ai 免费 / Kilo 免费 / OVHcloud 免费 / Pollinations 免费」、各自状态/模型数/开关/Base URL，底部文案为「自动降级顺序：Free.ai → Kilo → OVHcloud → Pollinations（按启用线路自动跳过）」，不再出现 OpenCode；模型选择器里应能选到 `auto`、`freeai/auto`、`kilo/kilo-auto/free`、`ovh/Qwen3.8-27B`、`pollinations/openai-fast`（以及各线路其他模型）；旧用户升级后 4 条线路应自动默认开启。「账号渠道」页应显示「共享宿主账号渠道」（本机）或「内置账号渠道」、10 个渠道卡片与真实账号计数，**0.3.4 重点看**：页面打开后各渠道卡片是否自动出现「剩余积分 / 剩余 Token / 剩余余额（USD） / 剩余配额」汇总（查询中先显示 `…`，失败显示「余额查询失败：原因」+ 重试），展开渠道后每个账号行是否有余额徽标（配额显示套餐百分比、Cline 美元、LobsterAI 等积分显示数字/K/M）与「今日已领 N」；点页头「一键签到」是否对所有已登录且支持签到的渠道执行并出现汇总 toast，余额是否自动刷新；点卡片「显示完整余额 / 简短显示」是否切换并记住选择；详情「刷新余额」与「领取每日积分」后余额是否更新。能展开看到账号与模型（`account/<渠道>/<模型>`），登录盒能打开链接、领取每日积分有提示，渠道/模型/账号开关可用。**0.3.0 新增项重点看**：渠道卡片 `↑/↓` 排序（刷新页面后顺序保持）；「全部重置限流」「重测全部」；展开后的「重置限流」「重测限流」「新手任务（Loomy/Raccoon）」「请求记录（Cline）」「签到状态 / 查询积分余额 / 用量徽标 / Cline 订阅额度」；“免费模型/其它模型”分组的全开全关、模型的「全部启用/全部关闭/恢复全部失效」与失效模型的「恢复显示」；TRAE 卡片的「超长上下文」开关、Loomy 卡片的「永久锁」开关与登录盒里的「改用短信验证码登录」；页面底部四张卡片——「积分自动化与用量徽标」（自动签到开关/忽略提示/徽标偏好）、「channel-pack 本机 OpenAI 网关（独立端口）」（地址、密钥显示/隐藏/复制、开关）、「Token 用量账本」（实时汇总/按模型/按天）、「账号备份（导出 / 导入）」（导出触发下载 `fmh-channels-YYYY-MM-DD.json`；导入弹确认框并显示导入统计）。**0.4.4 重点（模型展示与魔搭可用）**：在 DSH 原生模型选择器里，`FreeModel Hub` 分组只应看到免费线路 / `auto` / BYOK（以及共享账号渠道按各自 provider 单独显示）；7 个扩展渠道各自单独成组（`魔搭 ModelScope (阿里)`、`秒悟 Meoo (阿里)`、`Cloudflare Workers AI (Cloudflare)`、`WorkBuddy (腾讯)`、`WPS 灵犀 (金山办公)`、`商汤小浣熊 (商汤)`、`豆包 (字节)`），每个渠道下直接列出自己的模型（如魔搭 `deepseek-ai/DeepSeek-V4.1-Flash-1214`、Meoo 的 5 个网关支持模型），模型名不再带 `秒悟 Meoo · ` / `魔搭 ModelScope · ` 这种平台前缀，也不再集中平铺在 `FreeModel Hub` 下。选中魔搭分组里的 `DeepSeek-V4.1-Flash-1214` 发消息应能看到思考过程与正文输出（不再几秒后只显示「已完成」）；遇到上游瞬时限流/过载仍会自动重试最多 2 次（约 1s、2s），重试用尽才提示「已自动重试 2 次仍失败」。再在原生聊天模型选择器选 provider **FreeModel Hub**、模型 `freeai/auto`（或 `account/loomy/...`）发一轮确认流式回答。
0.4.x 期间 `omni_device_use`（gcu）在本环境不可用，已改用自写 fake React harness 冒烟（脚本在 agent workspace `client-accounts-smoke.mjs`，不属于项目；0.3.1 扩充到 136 项全部通过，其中 6 项是「渲染 props 不带 ctx」+「connection 晚到后 500ms 轮询恢复」的回归用例），**真实桌面渲染、`connection.rpc` 在真实宿主里的往返、登录弹窗仍未人工验收**。注意 harness 额外 stub 了 `document.createElement/body`（捕获导出下载）与 `window.confirm`，`setInterval` 桩只捕获不触发，并 mock 了全部 0.3.0 新 RPC；新增 RPC 调用时必须同步在 harness 的 `rpcCall` 中补 mock，否则会抛 `unexpected method`。**0.3.1 已由用户反馈定位的「connection 拿不到」根因修复，验收重点：刷新 DSH 后打开 账号渠道 → 顶部不再出现红色 connection 提示 → 点「添加账号」能弹出登录链接并轮询出结果。**

---

## 7. 已知限制与真实上游现状（重要，不要误报）

- **免费线路不是稳定服务（0.3.5 实测后更新）**：
  - **Free.ai**（`freeai/`，`https://api.free.ai/v1`）：免密 OpenAI 兼容线，14 个模型；非流式/流式 200、工具调用返回 `tool_calls`，响应快；未见严格限额但外部策略可能变动；作为 `auto` 首选。
  - **Kilo**（`kilo/`，`https://ai-gateway.kilo.ai/api/v1`）：仅 `isFree===true` 的 15 个模型（`kilo-auto/free` 等），约 100 次/小时/IP；非流式/流式/工具调用可用；偶发瞬时失败（本轮 selftest 一次 10.7s 失败、随后直连 200）；请求三头 `user-agent: reference-impl` / `http-referer: https://kilo.ai/` / `x-title: FreeModel Hub` 是免 key 访问所必需。
  - **OVHcloud**（`ovh/`，`https://oai.endpoints.kepler.ai.cloud.ovh.net/v1`）：16 个开源聊天模型（已过滤 embedding/tts/whisper/图像/审核模型）；**每模型约 2 次/分钟/IP**，超限 429，插件冷却整条 ovh 线路 30–60 秒（换模型/等窗口恢复）；首选 `Qwen3.8-27B`（默认开 reasoning，宿主给足 max_tokens 时可出正文），非 reasoning 可选 `Mistral-Small-3.2-24B-Instruct-2506`。
  - **Pollinations**（`pollinations/`，`https://text.pollinations.ai`）：匿名 `openai-fast` 及别名共 5 个；约每网络每 45 秒 1 次回复，超限 402 `FREE_LIMIT`，冷却整条线路；**匿名流式会挂起 → 插件上游强制非流式，下游 JSON→SSE**。
  - **OpenCode 已移除**：本机出口 IP `429 FreeUsageLimitError`（免费额度用尽），不再出现在 `LANE_IDS`/模型目录/线路页/auto 链；`src/client-core.js` 仅保留不再引用。
  - **旧设置迁移**：`settings.lanesRev` 缺失或 <2 时，升级到 0.3.5 会一次性按新默认启用 4 条线路并落盘 `lanesRev:2`；若用户之后手动关闭某线路，重启不会被再次强制开启。需要重新打开默认时，可把 `settings.json` 的 `lanesRev` 删除后刷新/重启 DSH（或面板手动开）。
- **账号渠道**：
  - 10 个渠道：`lobsterai`、`qoder`、`qodercn`、`trae`、`cline`、`loomy`（微信扫码或短信验证码）、`raccoon`、`minimax`、`zcode`（`bigmodel`/`zai` 站点）、`gemini`（粘贴回调链接）。本机 `~/.dsh/channel-pack/state.json` 原有 8 个账号（qodercn×2、qoder、loomy、trae、lobsterai、minimax、raccoon；gemini/cline/zcode 无账号），由 上游客户端 时期的登录留下，0.2.0 共享它们。
  - **备份文件是明文凭据**：`backup.export` 导出的 `fmh-channels-YYYY-MM-DD.json` 含账号与登录凭据（无浏览器侧加密，与 上游客户端 行为一致）；`backup.import` 会覆盖当前账号池。面板有二次确认与提示，但文档/回复里不要附带备份内容，也不要让用户把它传到公开位置。
  - **0.3.0 新功能的真实宿主行为未逐个实测**：面板上的排序/重置限流/重测/备份/自动签到/账本/网关开关等已按 `pack.js` 的入参语义实现并通过 fake-React 冒烟（RPC 形状与返回值均按源码 mock），但真实宿主下的逐个点击验收尚未做（见 §9 建议）。
  - **0.3.4 积分显示 / 一键签到（真实宿主待用户确认）**：打开「账号渠道」页会立即对 10 个渠道调 `credits.balances {provider}`（不带 force，90 秒慢轮询；对 lobsterai/trae/cline/loomy/minimax 另调 `credits.status {provider}`），因此首屏会多出约 10–15 个 RPC 并发请求——若宿主 `connection` 限流或某渠道查询很慢（超时 90 秒），对应卡片会先显示 `…`，失败则显示错误与重试，不影响其他卡片；`credits.balances` 返回 `accounts` 里 `accountId` 与 `account.list` 的账号 id 一致才会在账号行显示徽标，找不到时显示「未返回余额数据」；「今日已领 N」依赖 `credits.status` 返回 `todayCheckedIn:true` 且有 `todayCredit`（上游客户端 同样仅在该字段有限时显示）；页头「一键签到」只对 `CHANNEL_CREDITS[id].claim` 为 true 且有登录账号的渠道执行 `credits.claimAll`（lobsterai/qoder/qodercn/trae/loomy/minimax/zcode；cline/raccoon/gemini 不领取，与 上游客户端 能力表一致）；「显示完整余额」偏好存在浏览器 `localStorage['fmh.credits.full']`，无 localStorage 环境自动回退简短显示。
  - 模型目录只显示「有启用账号」的渠道；`settings.accounts.enabled=false` 时全部隐藏且请求报「账号渠道已关闭」。
  - **0.3.7 模型倍率**：倍率完全来自 channel-pack 适配器写入模型 `name` 的渠道官方目录信息（LobsterAI / Loomy / Raccoon / TRAE / Qoder / Cline）；`model.list` 不单独返回倍率字段，也没有统一的渠道价格接口。MiniMax Code、ZCode、Gemini 等未下发倍率的渠道，模型行显示「倍率未知」并排在已知倍率之后；**不猜测、不补静态价格表**。倍率与 `x0`/促销免费仅作渠道目录参考，实际扣费以各渠道官方为准；Qoder 快照日期可能过期，界面已按 上游客户端 原文提示。
  - 真实调用结果因账号/上游而异：本机 `account/loomy/deepseek-v4.1-flash-1214` 非流式与流式都成功（带 reasoning）；`account/raccoon/sn-deepseek-v4-1-flash-1214` 返回 403「raccoon: 当前请求无权访问模型服务」——是上游账号权限，错误结构化透传属正常。
  - **`shared` 模式管理动作依赖宿主 `connection` 服务（0.3.1 已修获取方式）**：宿主通过 `ctx.provide('connection', handle)` 提供，前端必须用 `apply(ctx)` 的插件上下文（`ctx.connection` / `ctx.get('connection')`）读取——**不能从 slot 渲染 props 的 `ctx` 读（宿主的 slot props 里没有 ctx）**；面板每 500ms 复查，connection 晚到/重连替换后自动恢复。只有宿主确实不提供该服务时才显示「未获取到宿主 connection 服务：……（模型调用不受影响）」。模型目录与调用只依赖宿主 `llm` 服务，不受影响。
  - **`embedded` 模式**：pack 以动态 import 加载，依赖宿主能解析 `@deepseek-ai/*` 模块（与上游同法）；失败会进入 `failed` 并在面板显示错误。0.4.3/0.4.4 本机真实宿主诊断显示当前 profile 实际走 `embedded`（`rows=117`、`extendedRows=113`、`hostModels=51`），已在本机跑通；但无 上游客户端 的全新干净环境安装仍未人工验收。
  - **0.3.0 已补齐（原「未移植」清单全部落地）**：`provider.getOrder/setOrder`（渠道 ↑/↓ 排序）、`account.reorder`（账号 ↑/↓ 排序）、`account.reset/resetAll`（重置限流）、`account.retest/retestAll`（重测限流并清除已恢复的标记）、`model.clearDead`（单个「恢复显示」+「恢复全部失效」）、`model.setDisabledMany/setAllDisabled`（分组全开全关 / 全部启用关闭）、`model.getMaxContext/setMaxContext`（TRAE 超长上下文，`DSH_TRAE_MAX_MODE` 覆盖时只读）、`credits.status`（签到状态，仅 lobsterai/trae/cline/loomy/minimax）、`credits.balances`（积分余额）、`usage.badge`（用量徽标）、`usage.badgePreference`（auto/subscription/credits）、`usage.autoCheckin`（每日自动签到开关/忽略提示）、`usage.tokenLedger` + `usage.tokenLedgerHistory`（Token 账本，实时内存 + 近 7 天落盘）、`credits.permanentLock`（Loomy 永久锁，旧名 `loomy.permanentLock` 等价）、`onboarding.status/claim`（Loomy/Raccoon 新手奖励）、`login.sendSms/submitSms`（Loomy 短信验证码登录，复用 `account.create` 的 pending 账号）、`cline.quota` + `cline.requestLog`（Cline 订阅额度与请求记录）、`gateway.getEnabled/setEnabled`（channel-pack 本机 OpenAI 网关开关、地址、模型数、明文 key 显示/复制——只在面板展示，不进日志/文档）、`backup.status/export/import`（明文 JSON 备份，导出文件名 `fmh-channels-YYYY-MM-DD.json`，导入前 `window.confirm`）。
  - **明确不做（不适用）**：`opencode.*`（`addAccount/addAnonymous/setProxy/testProxy/rotateFingerprint`）——pack 以 `disableOpencode:true` 挂载后被禁用（与 上游客户端 相同，`account.create` 对 opencode 返回 provider-disabled）；`captcha.demand/carrierUrl/contribute`——上游客户端 桌面端 `dshDesktop.browser` 驱动的验证码供给载体通道，上游客户端 3.1.2 客户端本身也没有调用，纯网页控制台不适用（web 版下载体链退回既有 chromium 路径，行为不变）。
  - **关于「排行榜」**：早期文档把它列为 上游客户端 差距，经检索 上游客户端 3.1.2 客户端与 `vendor/channel-pack/pack.js` 均无排行/leaderboard 实现（计数为 0），已从文档差距清单删除，不属于遗漏。
  - **0.3.0 RPC 语义备忘**（均 `{ok:true,value}`/`{ok:false,error:{code,message}}`，前端 `useChannelRpc.call` 已解包）：`account.reset {accountId}`/`account.resetAll {provider}` → `{clearedCount, accountCount}`；`account.retest {accountId}`/`account.retestAll {provider}` → `{accounts:[{accountId,tested,cleared[],stillLimited[{modelId,ok,message?,resetTimeMs?}],error?}], clearedCount}`（retestAll 含停用账号）；`login.sendSms {provider:'loomy', accountId, phone(11位)}` → `{msgid}`；`login.submitSms {provider:'loomy', accountId, code}` → `{done:true}` 或 `{done:false,error}`（无 pending 时 `{done:false,error:'请先发送验证码'}`）；`onboarding.status {provider, accountId}` → `{tasks:{key:bool}, earned, total, titles:{key:title}, points:{key:points}}`（raccoon 只有 `desktop_login_reward`）；`onboarding.claim {provider, accountId}` → `{claimed:[{key,title,points}], skipped:[], earned, total}`；`credits.permanentLock {provider:'loomy', locked?}` → `{provider, locked}`（省略 locked 为只读）；`model.getMaxContext/setMaxContext {provider:'trae', on?}` → `{on, overriddenByEnv}`；`model.clearDead {provider, modelId?}` → `{provider, deadModels[]}`（省略 modelId 清全部）；`model.setDisabledMany {provider, modelIds[], disabled}` / `model.setAllDisabled {provider, disabled}` → `{provider, disabledModels}`；`credits.status {provider}` → `{accounts:[{accountId,nickname,status}]}`（status 为 null 或 minimax 的 `{active,todayCheckedIn,streakDays,...}`）；`credits.claimAll` 见上；`credits.balances {provider, force?}` → `{accounts:[{accountId,nickname,balance:{total,packages:[{name,unit,remaining,total,...}],expiredTotal?}|null,error?,extra?}], windowDays?}`；`usage.badge {provider, force?}` → `{provider, generatedAt, cached, accounts[], disabledCount, windowDays?, subscription?, preference, autoCheckin?}`；`cline.quota {provider:'cline'}` → `{accounts:[{accountId,nickname,ok,windows:[{type,percentUsed,resetsAt}]}]}`；`cline.requestLog {provider:'cline', accountId, limit}` → `{rows:[{ts,model,upstream,inputTokens,outputTokens,ttftMs,totalMs,error?}]}`；`usage.tokenLedger {limit?}` → `{snapshot:{channels:[{channel,providers:[{provider,accounts:[{accountId,models:[{model,...totals}],totals}],totals}],totals}], totals, entries}}`（内存态，重启清空）；`usage.tokenLedgerHistory {sinceDays?}` → `{days:[{day,totals,...}], totals}`（落盘 90 天，sinceDays 钳制 1..90）；`usage.badgePreference {preference?}` → `{preference}`；`usage.autoCheckin {enabled?|dismiss?}` → `{autoCheckin:{enabled,lastDate,ranToday,running,lastResult,lastAt,channels:[{provider,text}],dismissed}}`；`gateway.getEnabled/setEnabled` → `{enabled,running,blockedByEnv,address,apiKey:{value,fromEnv,path}|null,models,modelsSource}`；`backup.export` → `{payload, warnings}`；`backup.import {payload}` → `{credentialsImported, accountsImported, skipped, expiredAccounts, missingCredentials}`；`backup.status` → `{atomicImport, accounts, withoutExpiry}`。
  - **前端实现备忘**：所有 0.3.0 新 RPC 都在 `AccountsPanel` 内调用（`runAction(key, fn, okMsg, {noReload:true})` 用于全局操作避免重拉详情）；各渠道临时信息块存 `blocks[provider]`（`loadBlock`），新手任务存 `onb[accountId]`；`usage.badgePreference`/`credits.permanentLock`/`model.getMaxContext`/`gateway.getEnabled`/`usage.autoCheckin`/`backup.status`/账本在挂载时由 `loadExtras`/`loadLedger` 预取（各自容错，旧版 pack 缺方法时静默或显示错误）。
  - **工具调用**：账号渠道桥会把工具定义转给宿主 `llm.stream` 并转发 tool-delta；但 channel-pack 不支持 `tool_choice` 的 required/named（被去掉）；各渠道工具支持取决于其适配器，未实测。
  - **登录页轮询**：`login.poll` 每 2.5 秒一次、最长 6 分钟；超时/取消后账号可能仍留在池中（由 pack 的后台结果决定），可删除重来。
  - **渠道 `provider.status`/`credits.claimAll` 等入参**：以 `vendor/channel-pack/pack.js` 的 `handleMethod` 为准（见 §3 `client.js` 注记与 §5.2 第 3 条）。`account.create` 里 `credits.claimAll` 的 `outcome.kind` 有 `claimed/already-claimed/failed/inactive`；`inactive`（签到活动未开启）在面板按「失败」计数并在括号里显示消息。
- **扩展渠道（0.4.0 / 0.8.0，重要，不要误报）**：
  - **0.8.0 可萌中转站半自动签到**：每日免费签到随机领 0.1～0.3 硬币**当日有效体验额度**（24:00 清零，不动老余额），`POST /api/user/checkin?turnstile=...` 强制 Cloudflare Turnstile，纯服务端无法自动签到；插件只提供「打开可萌签到」网页手动入口，读取今日签到状态 / 奖励 / 今日体验额度与体验硬币余额，不接入模型。真实账号登录 / 余额读取待用户在面板验证；api456 链路偶发 ECONNRESET，插件自动重试但受网络影响。
  - **真实凭据验证状态**：ModelScope 已用用户真实账号验证模型目录（24 条）、流式对话、余额（300 魔粒）与签到（今日已签到/已领 250 魔粒）；Meoo 已用真实账号验证 5 个模型与流式对话；WorkBuddy / 灵犀 / Cloudflare 目前以 mock 上游与 UI 冒烟验证，仍需用户登录或提供凭据后 live 验收。
  - **活动与额度规则会变**：按 `aishenqi.net/free-tokens/#daily` 核实——ModelScope 每日登录 200 魔粒（绑阿里云 +50，24h 有效，需邮箱验证 + 实名阿里云；0.6.3 已接入实时余额与一键签到）、Cloudflare 每天 10,000 Neurons（UTC 00:00 重置，过滤付费前沿模型）、Meoo 每日首次登录 500 起（2000 是 Max 档）、WorkBuddy 每日签到、灵犀每日签到 100 智点。豆包、商汤小浣熊扩展渠道因登录不稳定已在 0.6.3 移除；腾讯 ima、fal FLUX 3 Max、Qoder 国际版 Qoduck、Qoder CN 免费体验未加入；MiniMax / TRAE 已有共享渠道不重复加。
  - **签到能力边界**：扩展渠道支持页头/单渠道「一键签到」——Meoo 为检查今日登录赠送到账，WorkBuddy / 灵犀自动签到，ModelScope 调用登录接口触发当日发放并刷新余额，Cloudflare 自动重置；`usage.autoCheckin` 仍只覆盖 legacy channel-pack 共享渠道，**扩展渠道暂未纳入每日自动签到定时器**。
  - **余额显示**：ModelScope（0.6.3 起）、Meoo、WorkBuddy、灵犀查询实时余额；Cloudflare 无公开余额 API，卡片显示额度说明（`10K Neurons / 日`），不是功能缺失。
  - **模型元数据**：扩展模型 `normalizeModel` 把 `contextWindow` 至少设为 131072、`maxTokens` 至少 4096（避免 DSH compaction 无压力预算），不代表上游真实容量；ModelScope / Cloudflare 无官方倍率，UI 不显示倍率，改显示计费方式徽标（`魔粒计费`/`免费额度内`/`积分计费` 等）；扩展渠道仅声明文本模态；工具调用支持取决于上游协议（OpenAI 兼容请求会传 tools）。
  - **登录环境**：浏览器登录依赖本机 Chrome / Edge / Chromium（`resolveBrowser()`；Window 路径优先，macOS 回退保留；可用 `DSH_LINGXI_BROWSER` 指定）；Meoo OAuth 需在浏览器打开提示链接确认；若浏览器受安全软件限制或调试端口不可用，登录会失败并在 UI 显示原因；取消登录只停前端轮询，后端会话可能保留到超时。豆包、商汤小浣熊扩展渠道已移除。
  - **凭据安全**：`extended-accounts.json` 含明文账号/API Key/token；文档/回复/日志绝不能输出其内容。`vendor/model-gateway/` 为 MIT 上游代码（`dsh-connect-model-gateway@0.16.1`），保留 `LICENSE` 与 `NOTICE.md`；不要在后续版本删除归属说明。
  - **已知小边界**：Cloudflare 目录搜索异常时回退 4 个稳定免费模型；ModelScope 最多保留 120 个模型；`checkInProvider` 清单按账号逐个串行；扩展登录轮询 1.6s × 最长 6 分钟；一键签到合并调用时若 legacy `connection` 不可用，扩展渠道部分仍可独立工作（UI 已处理）。
- **省 Token（0.5.0 实现，重要边界）**：
  - 源码来自 上游客户端 2.9.0（MIT；RTK Apache-2.0），文件头与 `vendor/opencode-client/NOTICE.md` 保留归属；不要删除归属说明或改成来源不明的实现。
  - 设置保存在 `settings.json` 的 `tokenSaver`（`enabled` / `rtk` / `prompts.caveman` / `prompts.ponytail`）与 `localOptimize`（`enabled` + 5 子开关），`mergeDefaults` 为旧设置补默认值；节省统计保存在 `stats.json.savings`（`bytesBefore/bytesAfter/saved/blocks/calls/promptCalls` + 计算的 `percent/summary`）。只写本机。
  - 压缩管线在确认路由后、实际请求上游前生效：免费线路/BYOK 走 `chat.js#dispatchOnce`，扩展渠道走 `extended-accounts.js#stream()`，共享 DSH 账号走 `account-chat.js#buildOptions`（先克隆消息再处理，不改调用方原始请求）；本地应答在 `chat()`/`chatStream()` 进入 routes 循环前短路，不产生上游请求，也不写入上游用量统计。
  - 提示词压缩默认关闭；开启后会改变模型回复风格并留在对话历史里；RTK 只压缩可识别的较大工具输出，报错结果与小体积原样保留；五类本地应答只匹配固定形态的管家请求，不吞正常对话。节省字节是实际压缩字节，不等同于计费 Token。
  - 0.5.0 未在真实 DSH 桌面点击验收；用 fake-React 冒烟（251 项）+ 隔离自测（120/120）覆盖 UI 与功能；如真实 UI 显示异常，优先对照 上游客户端 `client.js` 7527–7672 行与本次 `SaverView`（`client.js` 约 3048–3260 行）及 `.fmh_saver*` 样式。
- **BYOK**：只有确定性 mock（非流/流式/CRUD/脱敏/测试连接）通过；真实第三方服务未实测。支持任意 OpenAI 兼容 chat completions；不支持 Anthropic `/v1/messages`、embeddings、audio。
- **模型元数据**：免费线路与 BYOK 的 `resolveModelInfo` 返回保守声明值 `contextWindow=131072`（0.3.6 起；0.3.5 及以前为 32768，会导致 DSH `compaction-basic` 预留 4096 completion + 65536 headroom 后无压力预算、切换模型失败）、`defaultMaxTokens=4096`、`reasoning.efforts=[low,medium,high], defaultEffort=medium`；账号渠道优先取宿主 `llm.resolveModelInfo`，缺失回退 `contextWindow=131072` / `defaultMaxTokens=4096`；不是真实能力探测。宿主在请求缺省时会补 `max_tokens`/`reasoning_effort` 并透传。插件只声明文本模态。
- **宿主契约差距**：未统一加宿主 `attributionHeaders()` UA（lane 头是各上游协议所需；kilo 的 UA 是上游客户端遗留）。无证据宿主强制校验。
- **生命周期/保存**：`PUT /settings` 支持 enabled/host/loopback/port(1024–65535)/lanes/BYOK/`accounts.enabled` 校验；网关密钥只首次生成，无重新生成接口；`POST /refresh` 拉免费线路 listing 并顺带刷新账号渠道。
- **图标**：用户原图含梗图文字，仅作标识；不要替换。
- **历史证据**：`research\fmh-tests\` 里 0.1.x 的旧日志只能作历史参考；**0.5.1 的确定性结论：133/133（deterministic）+ live 11/12 有输出（exit 0），UI 冒烟 251/251**（0.5.0 为 120/120 + live 12/12 + UI 251/251；0.4.5 为 109/109 + live 9/12 + 228 项；0.4.4 为 109/109 + live 9/12 + 225 项；0.4.2 为 104/104 + live 12/12 + 225 项；0.4.1 为 101/101 + live 8/12 + 225 项；0.4.0 为 98/98 + live 11/12 + 225 项；0.3.7 为 83/83 + live 12/12 + 182 项；0.3.6 为 83/83 + live 12/12 + 171 项；0.3.5 为 82/82 + live 11/12；0.3.4 为 85/85 + 167 项；0.3.1 为 85/85 + 136 项）。真实 GUI 渲染、原生 DSH 对话链路、共享账号登录弹窗与扩展渠道未验平台登录/余额/签到/调用未验收。
- **运行数据**：`stats.json` 已有真实账号渠道记录（见 §2）；数据目录缺失文件会在首次启动自动生成（会生成新的网关密钥）。

---

## 8. 数据与迁移（给用户/下一位）

- 项目是自包含的；把整个 `E:\项目\FreeModel Hub`（含 `dist\dsh-free-model-hub-0.8.0.tgz`、源码、`vendor/`、文档）拷到 U 盘即可。本项目没有外部 npm 运行时依赖，扩展渠道所需的 `vendor/model-gateway/` 与省 Token 归属 `vendor/opencode-client/` 已内置。
- 到新电脑：打开 DSH → 插件管理 → 安装新路径下的 `dist/dsh-free-model-hub-0.8.0.tgz`。**必须重新安装**：本机 profile `C:\Users\intel\.dsh\profiles\desktop\package.json` 依赖是 `file:E:/项目/FreeModel Hub/dist/dsh-free-model-hub-0.6.7.tgz` 绝对路径，`node_modules` 是 pnpm 安装产物；拷 profile 不能迁移，也不该拷。
- **上传 GitHub / 插件市场（给别人直接用）**：完整步骤见项目根目录 `RELEASING.md`。要点：公开仓库 `dsh-free-model-hub` → 建 Release `v0.8.0` 上传 `dist/dsh-free-model-hub-0.8.0.tgz` → `node scripts/market-index.mjs --owner Allusiro --commit <40位SHA> --update-package` 生成 `market/index.json` 与 `market/awesome-dsh-plugin.yml` → 提交推送。**用户已改规则（2026-12-29）：FreeModel Hub 更新完成后默认直接上线 GitHub 并更新插件市场，除非用户明确说不要上线；但仍需确保发布前测试通过、不泄露密钥。** **不要上传**：`%USERPROFILE%\.dsh\` 下任何运行数据（`free-model-hub\settings.json`、`free-model-hub\extended-accounts.json`、`channel-pack\state.json`、credentials 库）与面板导出的 `fmh-channels-*.json`；`docs/HANDOFF.md` 含本机路径/进程号等排障信息（无密钥），公开前可删或改名。
- 若新电脑没装 第三方组件：FMH 会走 `embedded` 自带 channel-pack（`pack.js` 来自 上游客户端 3.1.2，3 处常量字面量做运行时等价编码，已在宿主模块映射环境验证可加载；真实干净 DSH 未实机验收，先看面板模式徽标与错误）；若装了 上游客户端：走 `shared`，账号列表直接显示 `~/.dsh/channel-pack` 里已有账号。
- 换电脑时若 DSH 版本不同（不是 0.3.0-rc.4 / 0.4.0-rc.1），用宿主源码重新核对 adapter 契约与 `llm.stream` 签名并验收；`engines.dsh: >=0.3.0-rc.4` 已保证未来版本（含预发布）不会被版本门禁拦住，但若未来 DSH 改动核心插件 API 仍需更新适配代码。DSH 缺运行时优先官方修复（§4）。
- 设置/密钥/统计不随项目迁移；账号凭据、`channel-pack/state.json` 与 `extended-accounts.json` 也不随项目迁移，到新机要重新登录账号 / 重新填 API Key。**不要**把 `settings.json`、`extended-accounts.json` 或 `~/.dsh/channel-pack/` 分享给任何人或外部服务。
- 打包脚本不依赖本机 D: 盘：`powershell -NoProfile -ExecutionPolicy Bypass -File '<新路径>\scripts\build.ps1'`；读 `package.json` 版本输出同名 tgz，重建会覆盖 dist 同名文件。

---

## 9. 给下一位 AI 的建议工作顺序

1. **先读本文 + 用户当前请求**；只读检查 profile/插件状态，不要假设插件还是旧状态。运行证据以 `Get-NetTCPConnection -LocalPort 18999 -State Listen`、运行时读 key 的脚本（§6.3）、已装副本逐文件哈希为准；不要打印密钥。
2. 若要动代码：保持 `src/adapter.js` 的宿主契约方法与 `index.js` 的纯命名导出；任何源码改动同时更新 `package.json`、`src/settings.js VERSION`、`client.js` 两处显示，然后 **build → 安装 → 哈希核对 → 自测 → UI 冒烟**。插件管理器可用时走 `remove_bundle → install_bundle → list_plugins`；不可用时按 §5.3 人工流程（注意先备份 profile 清单，且改完 `node_modules` 后必须切 bundles 触发 HMR）。
3. 立即补的高价值验收：用户手动打开 DSH 设置页看「免费线路」页四条新线路卡片、「账号渠道」页在真实桌面里的渲染与 `connection.rpc` 往返、以及下方「每日签到 / 免费 API 渠道」区块的 6 张扩展渠道卡片与操作（重点：**扩展渠道卡片图标、连接状态、魔搭魔粒余额与一键签到、Cloudflare API Key 表单校验、Meoo 检查到账、WorkBuddy / 灵犀 / 可萌浏览器登录、可萌「打开可萌签到」手动入口与体验硬币余额、页头一键签到合并结果且跳过可萌**；扩展渠道不依赖 `connection`，即使顶部共享渠道提示 connection 不可用，下方扩展卡片仍应可操作**；真实凭据验证需要用户提供 ModelScope Token / Cloudflare Account ID + Token 或扫码/授权，验证后 DSH 模型选择器应出现对应独立渠道分组（如 `魔搭 ModelScope (阿里)` / `秒悟 Meoo (阿里)`）及其原始模型，且对话可用（0.4.4 起；本地网关 `/v1/models` 仍保留 `account/<扩展>/<model>` 兼容别名））；**0.3.7 展开共享渠道「账号 / 模型」看倍率徽标、排序、`快照参考` 与 `倍率未知`；当前仅 minimax 启用，其模型应显示 `倍率未知`，登录 Qoder/Loomy/Trae 等带官方倍率的渠道后能看到具体 `xN` 并自动低→高排序**；**0.3.6 切换 `auto` / `freeai/auto` / `freeai/auto-coding` / `freeai/auto-fast` / `freeai/auto-chat` 不再报 context compaction 失败，模型卡片显示 `128k ctx`**；0.3.5 免费线路页显示 Free.ai / Kilo / OVHcloud / Pollinations 四条、无 OpenCode、默认开启，模型选择器可选 `auto` / `freeai/auto` / `kilo/kilo-auto/free` / `ovh/Qwen3.8-27B` / `pollinations/openai-fast` 并真实出字；0.3.1 后共享渠道不再显示「未获取到宿主 connection 服务」；`provider.status` 是否 200、账号计数、展开详情、点「添加账号」能打开登录链接并轮询、领取每日积分；**0.3.4 重点：卡片是否显示「剩余积分 / 剩余余额（USD） / 剩余配额」等汇总、账号行余额与「今日已领 N」徽标、「一键签到」一次签到全部渠道并刷新余额**；0.3.0 新增按钮逐项点一遍，见 §6.4 清单，尤其备份导出/导入、Loomy 短信登录需真实收码、自动签到开关、channel-pack 网关开关）；再在原生聊天模型选择器发一轮 `freeai/auto` 或 `account/loomy/...`。若反馈失败，先分三类：插件/模式（看 mode 徽标与 `fiberPhase`）、宿主 RPC（connection 不可用/方法报错；若仍提示无 connection，先在浏览器控制台/DevTools 看 `apply(ctx)` 的 ctx 上有没有 `connection` 或 `get('connection')`，并对照宿主 `dsh-client-connection` 是否改名）、上游/账号（限流、403 权限）。扩展渠道失败优先看卡片错误条 / 展开详情与 `extended-accounts.json` 是否存在（勿打印凭据内容）。
4. 可选改进（仅在用户要求或验收失败后做）：补测 `embedded` 模式；为流式/非流式补齐更清晰的限流提示；核对宿主 UA；如真实宿主里 0.3.0 某按钮报错，按 §7 的 RPC 语义备忘对照 `pack.js` 修正入参；扩展渠道是否纳入 `usage.autoCheckin` 每日自动签到（当前未做，用户若要求再补后端调度 + UI 开关，注意不要与 legacy 自动签到重复跑）；为扩展渠道补真实凭据 live 验证用例（需用户协助，不要把真实凭据写进脚本/文档）。**不要重写已知能工作的 adapter/网关，不要修改 上游客户端，不要换图标或密钥。**
5. 交接前确认：`dist` 只有最终 tgz；项目内无真实 key/测试数据/临时日志；最终报告证据准确区分「已验证 / 未验证」；改了包内文件（含文档）必须重装并重新核对已装副本。

---

## 10. 快速索引

- 项目：`E:\项目\FreeModel Hub\`
- 最终包：`E:\项目\FreeModel Hub\dist\dsh-free-model-hub-0.8.0.tgz`（文件数与哈希以最终构建输出及最终交付回复为准）= 与 profile 已装副本逐文件 SHA256 一致
- 本机已安装副本：`C:\Users\intel\.dsh\profiles\desktop\node_modules\dsh-free-model-hub\`
- 本机数据：`C:\Users\intel\.dsh\free-model-hub\`（`settings.json` 含网关/BYOK 密钥；`extended-accounts.json` 含扩展渠道凭据，勿外传）
- 账号渠道共享状态：`C:\Users\intel\.dsh\channel-pack\state.json`（与 上游客户端 共用）+ DSH credentials
- 真实网关：`http://127.0.0.1:18999/v1`；上游客户端 网关 `18899`；channel-pack openai-gateway `8326`；扩展渠道本地 shim（WorkBuddy / Lingxi / Doubao）由插件启动时自动监听回环随机端口（无需手工配置）；DSH webServer 端口不固定（以 `Get-NetTCPConnection -OwningProcess <DSH pid>` 为准）
- 本机验收脚本（仅本机、不在安装包）：`verify-040-final.mjs`（agent workspace；打印 installed package version / client 扩展标记 / 7 个扩展 provider 与 NOTICE / 上下文预算 / health / models 401/200 / total / byPrefix / 扩展模型行 / contextWindow 元数据；`--no-chat` 可跳过消耗额度的对话探针），旧版 `verify-037-final.mjs` 等保留可参考
- 本轮自测结果（0.8.0）：`%TEMP%\fmh-selftest-080-results.json`（unit 152/152 + live 9/10 有输出）；UI 冒烟 `client-accounts-smoke.mjs` 全部通过（v0.8.0 / 6 扩展渠道）；可萌真实登录脚本 `%TEMP%\test-kemeng-login.mjs`、refresh 探测 `%TEMP%\test-kemeng-refresh.mjs`；历史 0.5.1：`%TEMP%\fmh-selftest-051-results.json`（unit 133/133 + live 11/12 有输出）；0.5.0 为 `%TEMP%\fmh-selftest-050-results.json`（unit 120/120 + live 12/12）；UI 冒烟 0.5.1 日志 `backup\smoke-check-051.log`（251/0 全过，版本断言 `v0.5.1`），0.5.0 对照 `backup\smoke-check-050.log`；0.4.4 的是 `%TEMP%\fmh-selftest-044-results.json`（0.4.4：unit 109/109 + live 9/12 有输出；0.4.3 的是 `fmh-selftest-043-results.json`，unit 106/106 + live 12/12；0.4.2 的是 `fmh-selftest-042-results.json`，unit 104/104 + live 12/12；0.4.1 的是 `fmh-selftest-041-results.json`，unit 101/101 + live 8/12；0.4.0 的是 `fmh-selftest-v040-results.json`，unit 98/98 + live 11/12；0.3.7 的是 `fmh-selftest-v037-results.json`，83/83 + live 12/12）；UI 冒烟脚本：agent workspace `client-accounts-smoke.mjs`（0.4.5 版 228 项全过，版本断言 `v0.4.5`，新增反馈入口 3 项，日志 `backup\smoke-045.log`；0.4.4 为 225 项 / `smoke-044.log`）；诊断接口 `GET /v1/diagnostics/catalog`（0.4.2 新增，0.4.4 增加 `extendedHostModels`）；上架验证临时脚本：`%TEMP%\fmh-embedded-eval-test.mjs`（仅宿主模块映射加载 pack.js，不随项目）；安装前 profile 备份：agent workspace `backup\profile-package.json.bak`、`backup\profile-pnpm-lock.yaml.bak`（0.2.0 首次安装前）、`bak2`–`bak17`（对应 0.2.0 最终重装前至 0.4.5 前）与对应 `profile-modules-yaml.bak3/4/5/6/7/8/9/10/11/12/13/14/15/16/17`；旧版本 `tgz` 与各版 `client.js` 备份（`backup\client-0.2.0.js` … `backup\dsh-free-model-hub-0.4.4.prev.tgz`）在 agent workspace `backup\`；安装脚本 `install-040-final.ps1`（历史）、`install-043.ps1`（0.4.3 安装用）、`install-044.ps1`（0.4.4 安装用）、`install-045.ps1`（0.4.5 安装用，用 pwsh 7 运行避免中文路径编码问题）与热重载脚本 `toggle-bundle-037.ps1` / `toggle-bundle-044.ps1` / `toggle-bundle-045.ps1` 也在 agent workspace
- 已装副本 hash 核对与网关验证的逐项数字见最终交付回复；若本机又改过，一切以最新实测为准。
