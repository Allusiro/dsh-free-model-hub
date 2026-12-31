# 更新日志

本文件记录面向使用者的主要变更；每版的完整实现、调试与实测记录见 `docs/HANDOFF.md`。

## 0.8.0 (2026-12-31)

新增「可萌中转站（api456）」半自动签到扩展渠道：

- **渠道能力**：新用户注册赠 5 硬币；每日免费签到随机领 0.1～0.3 硬币**当日有效体验额度**（24:00 清零，不动老余额）。插件通过浏览器登录（打开 `https://api456.me/sign-in`，捕获 `new_api_refresh` / `new_api_has_session` 会话 Cookie 并调 `POST /api/user/auth/refresh` 换取短效 Bearer token）读取 `/api/user/self` 体验硬币余额（50,000 配额 = 1 硬币）与 `GET /api/user/checkin?month=YYYY-MM` 今日签到状态、奖励与今日剩余体验额度。
- **手动签到边界**：可萌 `POST /api/user/checkin?turnstile=<token>` 强制 Cloudflare Turnstile 人机验证，纯服务端无法自动生成 token，API Key 也不能代替登录态；因此卡片提供「打开可萌签到」入口跳转 `https://api456.me/profile` 手动签到，回到面板点刷新读取今日状态 / 余额。全局和单渠道「一键签到」会跳过该手动渠道，不会误报失败或假装已签。
- **稳定性**：api456 的 Cloudflare 链路在部分网络环境下会间歇性 `ECONNRESET`，`src/kemeng.js` 统一对会话刷新、用户信息、签到状态请求做网络层自动重试（最多 9 次尝试、间隔 500ms）；网络失败不会被误判为登录过期（仅 401/403 业务响应标记 AUTH）。可萌渠道只做签到 / 余额，不接入模型调用，不生成模型列表。
- **验证**：确定性自测 **152/152 通过**（新增可萌渠道元数据、凭据刷新 / Cookie 合并、签到状态解析与手动签到入口断言，6 个扩展渠道注册断言），UI fake-React 冒烟全部通过（可萌卡片、手动签到按钮、余额文案、v0.8.0）；真实启动 Edge 打开可萌登录页、登录轮询、关闭并清理临时目录 / 进程实测通过；真实账号登录与余额读取待用户在面板登录验证。在线文档与插件市场同步到 0.8.0。

## 0.7.0 (2026-12-31)

修复 TRAE 再次 4011 与魔搭 ModelScope 不可用模型：

- **TRAE 官方任务通道**：2026-12-29 起 v5 通道也对第三方客户端普遍返回 `4011 access_rejected [U002]`，官方 3.4.46 客户端改用 `POST /api/agent/v3/create_agent_task`（且 `available_tool_list` 少于 10 项会 403 4011）。引入 MIT 许可的 `@magpie-community/opencode-trae-auth` **0.2.115** 的 `agentv3.mjs` / `v5bridge.mjs` / `v5template.json`（许可说明同步更新到 `NOTICE.md`、`THIRD_PARTY_NOTICES.md`），在 `TraeAdapter` 新增 `sendV3Task`：AES-256-GCM 密封请求体、`X-Ide-Version: 3.4.38` / code `20261124`、自动补足 16 个工具占位槽位，再把 `create_agent_task` 的 SSE 任务事件转成 OpenAI 流式事件（正文、思考、工具调用、用量、结束原因、错误）；`sendOnce` 改为 v3 任务通道优先，任务通道 403+4011 时自动回落 v5 通道，再回落旧 `llm_utils_chat`；错误提示更新为「已自动尝试 v3 官方任务通道与 v5 通道仍被拒绝，请改用其他渠道模型」。
- **魔搭 ModelScope 真实模型探测**：`/v1/models` 目录里很多模型只是挂名（无推理提供方），调用报 `has no provider supported`、`model_not_found` 或单模型 401/403（如 `MiniMax/MiniMax-M3`、Step-3.5/3.7/5、InternVL3_5-241B、Intern-S1）。适配器新增 `probeModelScopeChat` / `probeModelScopeModels` / `markModelScopeModelUnavailable`：刷新目录时并发 4 个逐个 `max_tokens=1` 非流式探活，400 `has no provider supported` / 404 / 任何 401/403 判不可用并剔除，429/5xx 等瞬时失败串行复查一次（间隔 350ms），仍失败则保留并标注「暂时繁忙/限流」；结果缓存 12h（可用）/3h（不可用）/10min（瞬时）；调用时撞到不可用错误会立即标记并强制刷新目录，返回中文提示。真实账号目录 112 条 → 探活后 7 个可调用模型。
- **验证**：真实 TRAE 账号经适配器验证 `create_agent_task` 文本回复（`OK` + usage）与工具调用（`test_tool` 参数 `{"x":42}`）均成功；真实魔搭账号 `listModels` 返回 7 个模型（DeepSeek-V4.1-Flash-1017/1214、Qwen3.8-Flash-Next、GLM-4.7-Flash、MiniMax-M1-80k、Intern-S2-Preview、Xing4.1-Preview），MiniMax-M3 / Step / Intern-S1 / InternVL3_5-241B 均被剔除；确定性自测 **146/146 通过**（新增 TRAE v3 请求头/16 工具槽位/事件转换 2 条与 ModelScope 探活过滤断言）；版本号三处 → 0.7.0。
- **发布**：构建 `dist/dsh-free-model-hub-0.7.0.tgz`，安装到本机 DSH profile 并同步 `package.json` / lockfile；推送 GitHub、创建 Release v0.7.0、更新插件市场 PR。

## 0.6.9 (2026-12-29)

修复 TRAE（字节）`4011 access_rejected [U002]`，真实恢复可用：

- **根因**：2026-12-26 起 TRAE CN 的旧 v3 接口（`/api/agent/v3/llm_utils_chat` 与 `/api/agent/v3/create_agent_task`）对第三方客户端普遍返回 `4011 access_rejected [U002]`；官方 3.4.44 客户端改用 `/api/agent/v5/generate`（计费域名 `api5-normal.mchost.guru`），请求体 AES-256-GCM 密封并带 `x-ide-version: 3.4.44` / `x-ide-version-code: 20261222` 等官方头。
- **实现**：引入 MIT 许可的 v5 桥接实现（`vendor/channel-pack/v5bridge.mjs`、`agentv3.mjs`、`v5template.json`，来源与许可写入 `NOTICE.md` / `THIRD_PARTY_NOTICES.md`），在 `TraeAdapter.sendV5` 接入：自动构造密封 v5 请求、跟随官方 agent 循环（ToolSearch → DeferExecuteTool 自动桥接客户端工具）、多轮工具调用/续写、流式思考与正文、错误与空回复重试；v5 返回 404/405 或不可用时自动回落旧 v3 通道；`v5` 函数路由不匹配（`5900000`）时自动尝试 `solo_agent` 等通道；保留现有账号轮换/重试/计费逻辑。
- **错误提示**：v5 与 v3 都被拒绝时才提示「TRAE 上游拒绝了当前请求——已自动尝试 v5 官方通道与旧通道仍被拒绝，请改用其他渠道模型」，不再误报密钥无效，也不再断言「账号绑定有效且积分未用完」。
- **验证**：真实账号经本地网关 `account/trae/deepseek-v4.1-flash` 非流式 200 返回 `PONG`（约 3s）；`account/trae/glm-5.3` 流式 200 输出思考/正文；`account/trae/deepseek-v4.1-flash` 工具调用返回正确 `tool_calls`（`echo_tool`，参数 `{"text":"PONG"}`）；确定性自测 **144/144 通过**（新增 v5 密封往返 + 请求结构 2 条断言）；版本号三处 → 0.6.9；构建、安装并发布 GitHub v0.6.9、更新插件市场 PR。

## 0.6.8 (2026-12-29)

免费线路模型精简（只保留 ≥100B 或未标注参数量的聊天模型）：

- 新增 `src/free-model-filter.js`：统一解析模型 id / 名称 / canonical_id / 描述里的参数量（如 `34B total`、`39.8B`、`120B-a12b`、`Qwen4 35B`、`qwen7b`），去掉小于 100B 的小模型；非聊天模型（`decision`、tool-call-only 等）也一并过滤；未标注参数量的前沿模型与 router（`auto`、`kilo-auto/free`、`openrouter/free`）保留。
- 四条免费线路目录实时过滤：
  - **OpenCode**：10 → 7（去掉 `nemotron-3.5-lightning-free` 30B、`flint-v1.1-free` 39.8B、非聊天 `jev-1.13-free`；保留 `deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free` 120B、`hy4-flash-free`、`muse-ember-1.1-free`）。
  - **Kilo**：14 → 7（去掉 `upstage/solar-mini-4-5-free` 34B、`recursive/flint-v1.1:free` 39.8B、`~recursive/flint-latest:free`、`liquid/lfm-3-1.7b:free` 1.7B、`nvidia/nemotron-3.5-lightning:free` 30B、`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` 30B、`scaledown/toolcall:free` 非聊天；保留 `kilo-auto/free`、`prime-intellect/intellect-4:free` 284B、`particle-ai/particle-1:free`、`nvidia/nemotron-3.5-super-vl:free` 120B、`openrouter/free`、`reflection/beam-contributor`、`stealth/glyph-cluster`）。
  - **Free.ai**：14 → 0（上游全部为 Qwen4 35B / Qwen4 35B Thinking，<100B，整条线路不再展示模型）。
  - **Pollinations**：5 → 0（上游仅 Nemotron 3.5 Lightning 30B 的别名，整条线路不再展示模型）。
  - 当前免费线路模型从 **44 个 + auto = 45** 精简为 **14 个 + auto = 15**；`auto` 降级链自动跳过空线路，实际为 Kilo → OpenCode 免费。
- 缓存与兜底：`src/catalog.js` 的 `normalizeCatalog`、`autoChain`、`visibleModelRows` 都会再次过滤旧 `catalog.json` 缓存里的已知小模型；静态兜底列表与 `opencode-lane.js` 动态抓取也走同一过滤规则，升级后首次启动刷新即可看到干净列表；`LANE_META` 与设置页线路说明同步更新。
- 自测新增 2 条确定性过滤断言（共 **142/142 通过**）；live 探针改为 Kilo / OpenCode / auto（**8/10** 有输出，2 个 live miss 为上游波动）；文档、版本号三处 → 0.6.8；构建安装并发布 GitHub v0.6.8、更新插件市场。

## 0.6.7 (2026-12-29)

多账号体验升级：

- **渠道总积分合并计算**：同一渠道登录多个账号时，各账号的余额仍独立查询、独立显示、独立扣除，但渠道卡片与顶部汇总显示所有可用账号的合计值（如「总积分 / 总魔粒 / 总智点」），并标注「共 N 个账号合计」；单个账号时保持原样。已停用/过期/已退出的账号不会计入总积分。
- **优先使用第一个账号**：登录多个账号时默认把第一个登录的账号作为首选（可手动「设为首选」），请求优先走首选账号；新增账号不会抢走首选。
- **失败自动切换下一个账号**：首选账号遇到限流（429 / 上游过载 / 额度不足）、鉴权失效、5xx/超时、空响应或模型不支持等异常，且尚未向客户端输出任何内容时，自动切到下一个可用账号并把异常账号暂时冷却；冷却中的账号会在卡片上标记「冷却中」，后续请求自动跳过，冷却结束后恢复参与。新一轮成功请求会清除该账号冷却。
- **已输出后不重放**：如果已经向界面吐出文字/思考/工具调用，后续断流或报错按原样透传，不会重复回答。
- UI 同步：多账号渠道卡片显示「总积分 / 总魔粒 / 总智点」，账号行显示「优先」「冷却中」与「设为首选」。
- 自测新增多账号总积分汇总、首选账号 429 自动换号、后续请求跳过冷却账号 3 条用例，确定性自测 **140/140 通过**。

## 0.6.6 (2026-12-28)

适配 DeepSeek Harness 0.4.0-rc.1：

- **放宽宿主版本范围**：`engines.dsh` 从 `^0.3.0-rc.4` 改为 `>=0.3.0-rc.4`，同时兼容旧版 DSH 0.3.0-rc.4 与新版 0.4.0-rc.1，并且后续 0.5/0.6/1.x 等版本（含预发布版）不会再被版本门禁拦住；修复 DSH 更新到 0.4.0-rc.1 后提示「新版本要求宿主 ^0.3.0-rc.4，当前运行 0.4.0-rc.1」导致插件被拒绝加载、网关与管理面板不可用的问题。
- **新版 DSH 实测**：在 DSH 0.4.0-rc.1 上安装热重载成功，网关 `/health` 200、`/v1/models` 191 条、宿主诊断 `hostModels=45`、扩展渠道 `modelscope=24 / cloudflare=24 / meoo=5 / workbuddy=37 / lingxi=16`、`resolvedErrors=[]`；新增对 `0.4.0-rc.1` 插件市场 `engines.dsh` 元数据的支持。
- 自测确定性 **137/137 通过**；包含 0.6.5 秒悟 Meoo「一键签到」功能。
- **长期兼容**：DSH 的插件兼容校验在检测到 `engines.dsh` 后会忽略 peerDependencies 并启用 `includePrerelease`，因此 `>=0.3.0-rc.4` 会放行以后所有正式版与预发布版；但若未来 DSH 改动插件核心 API，仍可能需要同步更新适配代码。

## 0.6.5 (2026-12-28)

- **秒悟 Meoo 新增「一键签到」**：卡片按钮统一显示「一键签到」（不再是「检查到账」）。有 OAuth 登录态时，点一次会先查今日登录赠送；已到账直接提示「今日已签到」；未到账则打开系统默认浏览器访问 meoo.com（复用浏览器已有登录 Cookie 触发每日登录赠送），随后轮询积分约 20 秒，到账后返回「签到成功，到账 500 积分」并刷新余额。仅 API Key 没有 OAuth 登录态时无法触发网页发放，会提示改用浏览器登录。
- 修正 Meoo 每日登录赠送数量显示：按当日实际到账计算，不再把多天累计的 `totalInitialAmount` 误当成单日积分。
- 确定性自测新增 Meoo 一键签到的 mock 用例（首次无赠送 → 触发后轮询到账 500 积分）。

## 0.6.4 (2026-12-28)

修复 TRAE（字节）绑定账号后错误提示「API 密钥无效」的问题：

- **准确区分上游拒绝与登录失效**：真实绑定账号 `GetUserInfo` 返回 200（令牌有效），TRAE 积分接口显示总积分 2750、剩余 1655.15，签到状态已签，因此并非额度用完；但 TRAE 聊天接口返回 HTTP 403 `{"code":4011,"message":"access_rejected [U002]"}`。2026-12-26 起 TRAE CN 对非官方客户端请求返回该拒绝（同时实测 `llm_utils_chat` 与官方客户端同款密封请求 `create_agent_task` 均被拒）。此前适配器把 HTTP 403 统一归类为 `AUTH`，DSH 因此显示成「API 密钥无效」。现在 `access_rejected` 单独归类为 `PERMISSION_DENIED`，返回「TRAE 上游拒绝了来自第三方客户端的请求（code=4011 access_rejected [U002]）——账号绑定有效且积分未用完，这是 TRAE 对非官方接入的限制，请改用其他渠道模型」；普通 4011 仍归类为今日次数上限，4008 归类为积分不足。
- **不再对 403 刷新令牌**：只有 HTTP 401 才刷新 TRAE 登录令牌；403 业务拒绝不再触发 `refresh`，避免无效转动 `refresh_token` 导致 TRAE IDE 掉线。
- **验证**：真实绑定账号请求 `account/trae/deepseek-v4.1-flash-1214` 返回 HTTP 403、错误类型 `api_error` 且文案准确说明 TRAE 限制第三方客户端；`GetUserInfo` 返回 200、积分余额 1655.15；隔离自测确定性 **136/136** 通过。

## 0.6.3 (2026-12-28)

魔搭 ModelScope 余额 / 直接签到，以及移除不可用的豆包、商汤小浣熊扩展渠道：

- **ModelScope 真实余额显示**：接入官方魔粒余额接口 `GET https://www.modelscope.cn/openapi/v1/magicubes/balance`（使用访问令牌作为 `m_session_id` Cookie），账号卡片由「余额 —」变为实时显示可用 / 总魔粒（本机真实账号 300 魔粒）；余额读取失败时显示原因，不影响模型目录。
- **ModelScope 一键签到**：新增直达每日登录发放的签到能力——先查 `/openapi/v1/magicubes/transactions` 今日是否已有 `daily_active` / `aliyun_bindlogin` 魔粒流水；已签则直接返回「今日已签到，今日已领 N 魔粒」；未签则请求 `/api/v1/users/login/info` 触发登录发放，再读流水统计到账魔粒（200 / 250）并刷新余额。卡片和页头「一键签到」均可调用；重复点击不会重复发奖。
- **移除豆包、商汤小浣熊扩展渠道**：两者依赖独立浏览器抓登录态；实测豆包登录窗口会因残留 `DevToolsActivePort` / 重复弹窗导致登录后抓不到账号，商汤小浣熊登录页有服务协议与扫码门槛且无法稳定完成登录。按用户要求从扩展渠道列表、提供方注册、UI 文案中移除；扩展渠道由 7 个精简为 **5 个**（魔搭 ModelScope、Cloudflare Workers AI、秒悟 Meoo、WorkBuddy、WPS 灵犀）；状态版本升到 `v4`，升级时自动清理旧的 `doubao` / `xiaohuanxiong` 状态。
- **迁移**：`extended-accounts.json` 版本 `v3 → v4`，重置 ModelScope 额度缓存并强制重新读取余额；`client.js` 同步移除豆包/小浣熊说明文案。
- **验证**：隔离自测确定性 **136/136 通过**（新增 ModelScope 余额读取、一键签到到账 200、重复签到幂等断言；渠道数量与移除断言更新），live 探针 **10/12** 有输出（Kilo / OpenCode 上游波动，auto 降级成功）；UI fake-React 冒烟 **250/250 全部通过**（版本号 `v0.6.3`）；真实 ModelScope 账号余额 300 魔粒、签到返回今日已签到（今日已领 250 魔粒）；构建安装到本机 DSH profile 并验证。

## 0.6.2 (2026-12-28)

魔搭 ModelScope 模型目录精简与全局提示弹窗居中：

- **删除 `:auto` 重复项**：ModelScope 官方 `/v1/models` 会同时返回基础模型和 `:auto` 路由别名（同一模型出现两次，目录显得杂乱）；ModelScope 适配器在 `probe()` 与 `listModels()` 统一过滤所有 `:auto` 结尾条目。
- **删除 ≤200B 小模型**：过滤名称显式标注参数规模 ≤200B 的模型（如 27B、35B-A3B、122B、29B、32B、21B、0.3B）及 `mini` / `lite` / `tiny` / `small` 小模型，保留未标注参数量的前沿模型（DeepSeek-V4 系列、Kimi-K3.1-Pro、GLM-5.2 等）与 >200B 模型（Qwen3.5-397B-A17B、InternVL3_5-241B-A28B、ERNIE-4.5-300B-A47B-PT）。真实 ModelScope 账号目录由 112 条精简为 **24 条**。
- **旧缓存自动迁移**：`extended-accounts.js` 状态版本升到 `v3`，升级后首次启动清空旧 ModelScope 模型缓存并重新拉取过滤后的目录，旧缓存里的 `:auto` 与小模型不会残留。
- **提示弹窗移到屏幕正中心**：`client.js` 的 `.fmh_toast` 从右上角改为 `position:fixed;inset:0` 居中布局，提示项最大宽度 560px、字号 14px、居中多行换行并新增弹出缩放动画，成功/错误/警告提示都更清晰可读。
- **验证**：隔离自测确定性 **134/134** 通过（更新 ModelScope 用例覆盖 `:auto` / ≤200B / embedding 过滤），live 探针 **11/12** 有输出（OpenCode 当前出口 IP 429，auto 正常降级 Kilo）；UI fake-React 冒烟 **251/251** 通过；真实 ModelScope 账号目录过滤后 24 条、`:auto` 0 条、≤200B 0 条；构建安装到本机 DSH profile 并验证。

## 0.6.1 (2026-12-28)

重做免费线路，解决「免费线路全坏 / 没有 上游客户端 的 DeepSeek V4.1 Flash」问题：

- **根因排查**：
  - OVHcloud 匿名 API 对单次请求提示词上限只有 **1000 字符**；DSH 任意真实对话都带完整系统提示词 + 工具定义（实测 2439 字符以上），请求必然返回 `HTTP 400 prompt exceeds maximum length of 1000 characters`。已从线路列表、模型目录、`auto` 链与设置迁移中彻底删除 OVH。
  - Free.ai 免密额度会耗尽并返回 `Daily limit reached`；旧实现把它放在 `auto` 首位且只冷却 60 秒，用户连续对话时首条失败观感像「全坏」。
  - 上游客户端 能用的 `DeepSeek V4.1 Flash` 免费线路实际是 **OpenCode 匿名免费池**，但需要实现 的 v2 客户端指纹（官方系统提示词 + 官方工具集 + 规范 session 头 + 工具名映射）；旧版只发裸请求长期 429，因此 0.3.5 被移除。
- **新增 OpenCode 免费车道（`opencode/`）**：移植 `reference-impl` 2.9.0 的 `src/client-core.js`（MIT，原样放在 `vendor/opencode-client/client-core.js`）与本项目 `src/opencode-lane.js`，请求上游 `https://opencode.ai/inference/openai/v1/chat/completions`；动态抓取 `/inference/v1/models` 并只暴露免费模型（10 个，含 `deepseek-v4.1-flash-free` / `glm-5.3-flash-free` / `big-pickle` 等）；带工具名重命名与响应还原（流式/非流式），支持 DSH 工具调用。不包含 上游客户端 的 EAC 密封凭据或任何 上游客户端 账号密钥。
- **调整 `auto` 降级顺序**：`Kilo → OpenCode 免费 → Free.ai → Pollinations`；Kilo 作为当前最稳定主线路；OpenCode 额度用尽（429）时自动继续降级；Free.ai `Daily limit reached` 冷却 30 分钟；其余 429/401/402/403 冷却最长 30 分钟。
- **设置迁移**：`LANES_REV` 升级到 `3`；`lanesRev < 3` 的旧设置一次性迁移为 `opencode/kilo/freeai/pollinations` 默认开启并丢弃 `ovh`，写入 `lanesRev: 3` 后保留用户在面板里的开关选择；前端线路页文案/自动降级顺序同步更新。
- **修复自测隔离**：`scripts/selftest.mjs` 默认目录 `%TEMP%\fmh-selftest-home` 每轮开跑前清空，避免上一轮 providers / 扩展渠道凭据残留导致后续断言误报；UI 冒烟断言同步到 `v0.6.1` 与新线路。
- **验证**：隔离自测确定性 **134/134** 通过；live 探针 **11/12** 有输出（OpenCode 当前出口 IP 返回与上游同源 `429 FreeUsageLimitError`，`auto` 正常降级到 Kilo 输出 `OK`）；UI fake-React 冒烟 **251/251** 通过；版本号三处同步到 0.6.1。

## 0.5.1 (2026-12-26)

全面检查 0.5.0 的 bug 与边界问题并修复（不改变功能范围，只提升正确性与稳定性）：

- **修复本地网关 / BYOK 丢掉工具定义**：OpenAI 兼容客户端经本地网关传 `tools`（`{type:'function', function:{...}}`）时，旧实现只识别 DSH 扁平的 ToolSchema，导致工具被静默丢弃；现在两种格式都保留（`src/forward.js#toOpenAiTools`）。
- **修复上游空响应显示「已完成」但无内容**：流式 `/ auto` 单线路、非流式、共享账号渠道与 7 个扩展渠道在上游返回 200 但没有任何文本/思考/工具调用时，改为给出明确的「上游返回空响应 / 上游静默结束」错误（流式给出 error 帧），不再返回空成功；自动降级链仍会在无输出时继续尝试下一候选。
- **修复请求体为 JSON `null` 时请求挂起**：管理 API 与本地网关的请求体读取改用专用哨兵，不再把合法 `null` 当成「已响应」；非法 JSON、非对象请求体统一返回 400 `ok:false`。
- **修复跨天首条请求统计丢失 / 日统计缺 reasoningTokens**：`recordUsage` 先重置 `today` 再累加，并补齐 `days[].reasoningTokens`；`statsView` 对旧/缺字段 `stats.json` 做兜底。
- **修复省 Token 在 `auto` 重试时重复压缩同一份消息**：每次路由尝试从原始消息的独立副本出发，不再原地改写共享的 `messages` 或累计膨胀统计。
- **修复网关流式细节**：`finish_reason` 在产生工具调用时返回 `tool_calls`；移除自建 8KB 缓冲（此前会让流式响应看起来卡住且可能丢尾包）；客户端中途断开改为监听响应 `close`（不再误用 Node 24 中请求体读完即触发的 `req.close`）。
- **修复旧 `settings.json` 与内存设置结构不一致**：`loadSettings` 在合并补全/迁移改变结构时自动落盘 `tokenSaver` / `localOptimize` / `accounts` 默认值（已完整的最新文件不会重复写盘）。
- **其他**：`localhost` 可作为回环网关地址（设置层允许但启动层此前拒绝）；扩展渠道本地应答先于凭据解析（缺凭据时也能回答五类本地请求）；省 Token 页面快速连点保存加同步锁；SSE 解码结束时冲刷 UTF-8 残留字节。
- **验证**：隔离自测确定性 **133/133** 通过（新增 13 项回归断言：工具双格式、JSON null / 非法 JSON / 数组请求体 400、跨天统计与 reasoningTokens、设置默认值回填、localhost 回环、空上游响应转错误、流式 `finish_reason=tool_calls`），live 探针 **11/12** 有输出（OVHcloud 本轮瞬时为空，非单元失败）；UI 冒烟 **251/251** 通过。三处版本号同步到 0.5.1。

## 0.5.0 (2026-12-26)

完整内置 2.9.0的「省 Token」功能（外观与功能对齐），在设置页新增 **省 Token** 标签页：

- **总开关「启用 Token 压缩」**：关闭后所有压缩与提示词注入立即停止，请求按原样发出，下面的设置保留；页面头部显示「已启用 / 已停用」状态胶囊。
- **节省统计**：按字节统计本机实际发生的压缩——压缩前 / 压缩后 / 节省字节 / 压缩块数 / 统计调用 / 提示词注入次数，带节省比例进度条与统计口径说明；统计持久化在 `stats.json` 的 `savings` 字段，只写本机。
- **提示词压缩**：Caveman（轻 / 全 / 极 / 文言·轻 / 文言 / 文言·极）与 Ponytail（轻 / 全 / 极）两族分段档位选择器，默认关闭；通过系统提示中的 `<!-- fmh-token-saver -->` 注入写作指令，重复应用不重复注入。
- **RTK 工具输出压缩**：对超大工具输出（git diff / status / log、grep、find、ls / tree、构建日志、带行号文件转储、重复日志行）在本机重编码为更小文本；报错结果原样保留、小体积不碰、只在新文本更小且非空时替换。实现来自 第三方组件（含 RTK，Apache-2.0，归属见 `vendor/opencode-client/NOTICE.md`）。
- **五类本地应答**：额度探测、命令前缀、会话标题、建议模式、文件路径提取——这五类请求直接在本机返回固定/解析结果，不消耗上游额度、不发出上游请求；总开关与 5 个子开关均可单独启停。
- **覆盖全部调用路径**：免费线路 / `auto` / 自定义 BYOK（进程内 adapter 与本地 18999 网关）、7 个扩展账号渠道、DSH 原生共享账号渠道（消息克隆后压缩/注入，不改调用方原始请求）。新增管理 API `GET/POST /api/free-model-hub/token-saver` 与 `GET/POST /api/free-model-hub/local-optimize`（非法档位返回 400）。
- **验证**：隔离自测确定性 **120/120** 通过（新增 11 项省 Token 断言）+ live 探针 **12/12** 有输出；UI 冒烟 **251/251** 通过（新增 23 项省 Token 页面断言，含外观文案、统计数值、8 个开关、7/4 档位选择器、保存 POST 与本地应答开关）；三处版本号同步到 0.5.0。其余功能与 0.4.5 一致。

## 0.4.5 (2026-12-26)

在 FreeModel Hub 设置页面底部增加常驻「反馈」入口：

- 所有标签页底部都会显示「遇到问题或有建议？反馈邮箱：592926391@qq.com」，邮箱为可点击链接，点击后调用系统默认邮件客户端（`mailto:592926391@qq.com`，主题预填「FreeModel Hub 反馈」）打开通用邮箱写邮件。
- 新增 3 条 UI 冒烟断言（反馈链接唯一渲染、`mailto` 地址与主题正确、邮箱文案可见），UI 冒烟 **228/228** 通过；其余功能与 0.4.4 一致。
- 版本号同步到 0.4.5（`package.json`、`src/settings.js`、`client.js` 两处）。

## 0.4.4 (2026-12-26)

修复魔搭 ModelScope「发送后几秒显示已完成、但没有输出也没有思考」，并把扩展账号渠道改成和 TRAE (字节) 一样的独立渠道：

- 修复魔搭流式响应被丢掉的问题：ModelScope 的 SSE chunk 同时带有 `delta`（真正的推理/回答增量）和一个空的占位 `message` 字段，旧解析优先读空 `message`，导致所有文字和思考内容被跳过、只剩结束信号。现在只要存在 `delta` 就优先按增量解析，非流式完整 `message` 仍正常处理。真实魔搭账号实测 `deepseek-ai/DeepSeek-V4.1-Flash-1214` 已返回思考内容 + `OK`。
- 7 个扩展渠道（魔搭 ModelScope、Cloudflare Workers AI、秒悟 Meoo、WorkBuddy、WPS 灵犀、商汤小浣熊、豆包）现在各自注册为独立的 DSH provider，例如模型选择器里会单独列出 **魔搭 ModelScope (阿里)**、**秒悟 Meoo (阿里)**、**Cloudflare Workers AI (Cloudflare)**、**WorkBuddy (腾讯)**、**WPS 灵犀 (金山办公)**、**商汤小浣熊 (商汤)**、**豆包 (字节)**，每个渠道下只列自己的模型，模型名不再带 `平台名 · ` 前缀，也不再平铺在 `FreeModel Hub` 下。
- `FreeModel Hub` provider 本身只保留免费线路 / `auto` / 自定义 BYOK 模型；扩展渠道模型增删后，`llm/models-updated` 会按各自 provider 分别通知 DSH，登录、启停、移除账号后对应渠道的模型目录会自动刷新。
- 验证：隔离自测确定性 **109/109** 通过（新增魔搭 `delta` + 空 `message` 回归断言、7 个独立 provider 注册与模型清单断言、独立适配器流式输出思考 + 回答断言、逐 provider 刷新事件断言；live 探针受上游配额波动本轮 9/12 有输出，不是单元失败）；UI 冒烟 **225/225** 通过；真实魔搭账号流式验证返回思考内容 + 文本。
- 版本号同步到 0.4.4（`package.json`、`src/settings.js`、`client.js` 两处）；其余功能与 0.4.3 一致。

## 0.4.3 (2026-12-26)

修复秒悟 Meoo 与魔搭 ModelScope 扩展账号渠道「列表里有模型但实际调用报错」：

- 秒悟 Meoo 模型目录改为以当前账号/项目网关 `GET /meoo-ai/compatible-mode/v1/models` 实际返回的可调用模型为权威（当前为 5 个：`qwen3.8-flash`、`qwen4-max`、`qwen3.8-max`、`deepseek-v4.1-flash-1017`、`deepseek-v4-pro-0813`）；官网富目录只用于给这 5 个模型补充展示名、上下文窗口、价格徽标等元数据，不再把平台全量模型（`bigmodel/glm-5.3`、`moonshot/kimi-*`、`MiniMax/*` 等当前套餐未开通的 6 个）暴露给 DSH 和网关，避免调用返回 HTTP 400「当前仅支持配置模型…」。
- 已有安装升级后自动迁移扩展状态版本（`extended-accounts.json` v1 → v2），清空旧的 Meoo 目录缓存并在启动时强制重新从网关拉取，旧缓存里的不支持模型会自动从模型选择器、`/v1/models` 与网关路由中消失。
- 所有扩展渠道的流式请求增加「首字节前瞬时错误自动重试」：上游在尚未输出任何内容时返回 429/408/425/5xx，或报 `Throttling.ServiceOverloaded`、`rate limit`、`overloaded`、上游超时/连接失败时，最多自动尝试 3 次（优先按上游 `Retry-After` 等待，否则 1 秒、2 秒递增，期间响应取消会立即停止）；已经输出内容后不重放，避免重复回答。重试用尽会返回带「已自动重试 2 次仍失败」的清晰中文提示。魔搭 ModelScope 偶发 429 过载现在会自动重试，而不是直接报错。
- 如果秒悟 Meoo 仍返回「当前仅支持配置模型 / MODEL_NOT_SUPPORTED」，会自动在后台刷新该渠道模型目录并提示重新选择当前可用模型，不再只抛原始英文错误码。
- 验证：隔离自测确定性 **106/106** 通过（新增 Meoo 网关权威目录过滤 + 富目录元数据合并断言、ModelScope 429 自动重试成功断言；live 探针 **12/12** 全部有输出）；UI 冒烟 **225/225** 通过；本机真实账号同步后 Meoo 目录从 11 个降为 5 个，网关 `/v1/models` 从 174 条降为 168 条，宿主诊断 `hostModels=168`、`resolvedErrors=[]`。
- 版本号同步到 0.4.3（`package.json`、`src/settings.js`、`client.js` 两处）；其余功能与 0.4.2 一致。

## 0.4.2 (2026-12-26)

修复「登录了扩展渠道但在 DSH 模型选择器里找不到秒悟 Meoo / 魔搭 ModelScope 模型」：

- 根因排查（真实宿主实测）：DSH 宿主 `ctx.llm.listModels('free-model-hub')` 实际已返回全部 174 个模型（51 免费/BYOK + 4 `account/minimax/*` + 108 `account/modelscope/*` + 11 `account/meoo/*`），逐个 `resolveModelInfo` 也全部通过；`llm/models-updated('free-model-hub')` 事件也确实能触发 DSH 客户端重新拉取目录。问题是 DSH 模型选择器把同一 provider 下的模型**平铺展示、只显示模型 `name`**：扩展渠道模型名此前只有原始的 `Qwen3.8-Flash`、`Qwen/Qwen3-...`，没有平台名，按「秒悟 / Meoo / 魔搭 / ModelScope」搜索或扫一眼列表都认不出属于哪个渠道，看起来像“没出现”。
- 修复：所有账号渠道模型（10 个共享渠道 + 7 个扩展渠道）的 DSH 展示名统一加平台前缀，例如 `秒悟 Meoo · Qwen3.8-Flash`、`魔搭 ModelScope · Qwen3-235B-A22B-Instruct`、`MiniMax Code · ...`；模型 `description` 也写入完整平台名，DSH 选择器可直接按中英文平台名搜索。模型 ID（`account/<provider>/<model>`）与网关/对话路由保持完全不变。
- 刷新链路加固：`accounts.js` 的 `scheduleRefresh()` 若触发时已有目录刷新正在进行，会等它结束后再核对一次扩展渠道清单并发布；只要模型增删就一定会发出 `llm/models-updated('free-model-hub')`，不会再因刷新竞争漏通知。
- 新增诊断接口 `GET /v1/diagnostics/catalog`（需网关 API Key，只返回计数/错误文本，不含密钥或账号数据）：可查看宿主 `listModels`/`resolveModelInfo` 结果、模型事件监听数与事件发送错误，便于以后排查 DSH 模型目录问题。
- 验证：隔离自测确定性 **104/104** 通过（新增平台前缀展示名断言；live 探针本轮 **12/12** 全部有输出）；UI 冒烟 **225/225** 通过。真实宿主诊断：`hostModels=174`、`resolvedErrors=[]`、`emitError=null`，发事件后客户端立刻重新拉取目录（`listModelsCalls`/`resolveCalls` 相应增加）。
- 版本号同步到 0.4.2（`package.json`、`src/settings.js`、`client.js` 两处）；其余功能与 0.4.1 一致。

## 0.4.1 (2026-12-26)

修复扩展渠道登录后模型不进入 DSH 模型选择器：

- 根因：DSH 会按 provider 缓存模型目录，只有收到 `llm/models-updated(provider)` 事件才会让模型选择器重新拉取 `listModels()`；0.4.0 在扩展渠道登录/保存凭据、启停或移除后只刷新了插件内部目录和本地网关，没有向宿主发送该事件，所以模型只出现在面板与 `/v1/models`，不在 DSH 可选模型里。
- 修复：`accounts.js` 在账号渠道 / 扩展渠道模型目录签名变化时触发 `onModelsUpdated`，`index.js` 以 `ctx.emit('llm/models-updated', 'free-model-hub')` 通知宿主；登录、保存 API Key、账号移除、渠道启停、刷新目录后 DSH 选择器会自动更新，无需重开页面或重载插件。
- 自测新增 3 项确定性断言：DSH `adapter.listModels` 登录后返回扩展模型、登录后发出 `llm/models-updated(free-model-hub)`、停用扩展渠道后再次发出事件；确定性 **101/101** 通过。真实 ModelScope 账号目录（108 个模型）已在本机同步到网关 `/v1/models`；上游模型受魔粒额度/限流与模型可用性影响（例如部分模型返回无 provider 支持或 429），以官方实时状态为准。
- 版本号同步到 0.4.1（`package.json`、`src/settings.js`、`client.js` 两处）；其余功能与 0.4.0 一致。

## 0.4.0 (2026-12-26)

新增「每日签到 / 免费 API」扩展渠道（按 `https://aishenqi.net/free-tokens/#daily` 逐条核实活动仍有效且能接入 DSH）：

- 7 个扩展渠道独立于宿主 `connection` 服务与 channel-pack 运行，装上本插件即可使用：**魔搭 ModelScope**（访问令牌；每日登录 200 魔粒，过滤非对话模型）、**Cloudflare Workers AI**（Account ID + API Token；每天 10,000 Neurons 自动重置，自动过滤付费前沿模型与非对话模型）、**秒悟 Meoo**（浏览器 OAuth 或 `meoo_ak_` API Key；每日首次登录积分，可检查到账）、**WorkBuddy**（自动读取本机客户端登录态或浏览器登录；每日签到 + 本地 shim 调用模型）、**WPS 灵犀**（浏览器登录；每日签到 100 智点 + 本地 shim 调用模型）、**商汤小浣熊**（浏览器登录；每日 300 积分，官网手动验证领取，插件查余额与调用模型）、**豆包**（浏览器扫码登录；豆包网页登录态经本地 shim 调用模型，电脑版每日签到 200 额度需到客户端）；未加入腾讯 ima、fal FLUX、Qoder Qoduck（活动已结束）、Qoder CN（免费体验用户不可领）及已有渠道的重复项。
- 面板「账号渠道」页新增独立「每日签到 / 免费 API 渠道」区块：7 个官方平台图标（内嵌，不联网）、渠道卡片（连接状态、账号/模型数、余额、开关、登录盒 / API Key 表单、检查到账 / 一键签到、官网入口、刷新、账号与模型详情）、账号行（余额、当前账号、设为当前、移除、错误信息）、模型列表（上下文/计费方式徽标与排序）；页头「一键签到」合并共享渠道与扩展渠道；搜索与状态筛选同时过滤扩展渠道。
- 新增 10 个管理 API：`GET /extended/state`、`POST /extended/{refresh,credentials,login/start,login/poll,checkin,checkin-all,account/remove,account/setActive,provider}`；扩展模型沿用 `account/<provider>/<model>` 命名（支持 `Qwen/Qwen3-...`、`@cf/meta/...` 这类含 `/` 的上游模型名），进入目录、DSH 模型选择器与本地网关 `/v1/models`、`/v1/chat/completions`（非流式 + 流式）。上下文窗口统一至少 131072，避免 DSH `compaction-basic` 报错。
- 扩展渠道数据保存在 `%USERPROFILE%\.dsh\free-model-hub\extended-accounts.json`（含凭据，不写入 channel-pack 状态）；豆包 cookie 由 `doubao-auth` 管理；登录浏览器优先通过 `resolveBrowser()` 解析 Windows / macOS 的 Chrome / Edge；并加入 `vendor/model-gateway/NOTICE.md` 与 MIT 归属（`dsh-connect-model-gateway` 0.16.1，作者 JackLeo，仅修改小浣熊渠道 id 为 `xiaohuanxiong` 与浏览器路径解析）。
- 已知边界：一键签到只覆盖可自动调用的扩展渠道（Meoo 为检查到账，WorkBuddy / 灵犀可自动领；ModelScope / Cloudflare / 小浣熊 / 豆包为手动或自动重置）；扩展渠道暂未纳入旧版「每日自动签到」定时器；新渠道真实账号的登录 / 余额 / 签到 / 对话尚未用真实凭据做 live 验证（需用户提供 ModelScope Token / Cloudflare Account ID + Token，或在设置页点击登录完成扫码/授权后验证）。
- 版本号同步到 0.4.0（`package.json`、`src/settings.js`、`client.js` 两处）；隔离自测确定性 **98/98** 通过（新增 15 项扩展渠道确定性用例）+ live 探针 **11/12** 有输出（exit 0）；UI 冒烟 **225 项**全部通过。

## 0.3.7 (2026-12-26)

账号渠道模型倍率显示，让你在面板里一眼看出哪个模型贵、哪个便宜：

- channel-pack 3.1.2 会把渠道官方目录的计费倍率拼在模型展示名里（`模型 · x0.8`、`模型 · x2→x0.8`、`模型 · x0.3→免费`、`模型 · 快照 x0.8（日期，仅供参考）`、`模型 · 免费`），此前面板只把整串名字原样显示，没有独立倍率标识、排序或价格说明。现在拆成干净的模型名 + 独立徽标：**「倍率 xN」**（≤ x0.5 绿色、≤ x1 蓝色、> x1 橙色提醒）、折扣 **「倍率 x原价→x现价」**、促销 **「倍率 x原价→免费」**、**「免费」**；悬停徽标可看官方倍率来源提示。
- 模型分组内 **按倍率从低到高排序**（免费/低倍率在前，倍率未知排最后）；列表上方新增说明「模型列表按官方倍率从低到高排列（x1 为基准，xN 越小越便宜）；『倍率未知』表示该渠道未下发该模型的倍率」。
- 提供 3.1.2 的 Qoder 静态快照说明：模型来源为静态目录快照时显示 `模型来源：静态目录快照（日期）。模型、倍率及免费状态可能已过期，仅供参考，不代表当前价格或实际扣费。`，Qoder/Qoder 中国版另显示 上游客户端 原文的「远端目录刷新暂不可用…请在 Qoder 官方客户端核对当前模型和价格。」；实时目录则显示官方实时目录时间戳；快照模型带 **「快照参考」** 徽标（Qoder 无 catalog 时按 上游客户端 回退日期 `qoder: 2026-09-21` / `qodercn: 2026-09-27`）。
- 倍率来源严格限定为渠道官方目录（LobsterAI、Loomy、Raccoon、TRAE、Qoder、Cline 等由 channel-pack 适配器写入的倍率）。MiniMax Code、ZCode、Gemini 等官方目录未下发倍率的模型明确标 **「倍率未知」**，排在已知倍率之后；**不猜测、不补静态价格表**，实际扣费以各渠道官方为准。
- 版本号同步到 0.3.7（`package.json`、`src/settings.js`、`client.js` 两处）；只改 `client.js` 前端模型区与版本号，后端 RPC / 网关行为不变。隔离自测 **83/83 + live 12/12**；UI 冒烟新增 11 项倍率断言，共 **182 项**全部通过。

## 0.3.6 (2026-12-26)

修复切换到本插件任意模型时 DSH 报 `context compaction failed ... leaving no pressure budget`：

- 根因：免费线路 / `auto` / BYOK 暴露的 `contextWindow` 只有 32768，而 DSH `compaction-basic` 会预留 4096 completion tokens + 65536 headroom tokens，压力预算变成负数，导致 `auto`、`freeai/*`、`kilo/*`、`ovh/*`、`pollinations/*` 全部无法切换。
- 修复：`FALLBACK_CONTEXT` 提升到 **131072**（给压缩压力预算留出约 61k），免费线路、`auto` 与 BYOK 的 `resolveModelInfo` / `visibleModelRows` / `/v1/models` 元数据同步生效；账号渠道无上游元数据时的回退 `ACCOUNT_FALLBACK_CONTEXT_WINDOW` 同步为 131072（有上游元数据时仍优先采用上游值）。
- 版本号同步到 0.3.6（`package.json`、`src/settings.js`、`client.js` 两处）；隔离自测新增上下文压力预算回归断言，确定性 **83/83** + live 探针 **12/12** 通过，UI 冒烟 171 项全部通过。

## 0.3.5 (2026-12-26)

免费线路全面换成实测可用的线路：

- 移除 **OpenCode**：本机出口 IP 对免费模型长期返回 `429 FreeUsageLimitError`，不再出现在线路页、模型目录与 `auto` 链中。
- 新增 **Free.ai**（`freeai/`，`https://api.free.ai/v1`）：免密 OpenAI 兼容线，实测 14 个模型（`auto`、`qwen3-coder`、`qwen3-8b`、`mistral`、`deepseek-r1` 等），支持流式与工具调用，作为 `auto` 首选。
- 新增 **OVHcloud AI Endpoints**（`ovh/`，`https://oai.endpoints.kepler.ai.cloud.ovh.net/v1`）：免密开源模型，列表自动过滤 embedding / 语音 / 图像 / 审核等非聊天模型，实测保留 16 个（`Qwen3.8-27B`、`Mistral-Small-3.2-24B-Instruct-2506`、`Meta-Llama-3_3-70B-Instruct`、`gpt-oss-120b/20b`、`DeepSeek-V4.1-Flash-1017`、`Qwen3.5-397B-A17B` 等）；每模型约 2 次/分钟/IP，429 会冷却线路。
- **Kilo** 改为默认启用：仅暴露 listing 中 `isFree === true` 的 15 个免费模型（`kilo-auto/free`、`upstage/solar-mini-4-5-free`、`nvidia/nemotron-3.5-*` 等），约 100 次/小时/IP，支持流式与工具调用；并补充静态兜底列表与首选排序。
- **Pollinations** 修复流式挂起：匿名上游 `stream:true` 会 30s+ 无首字节，改为上游统一 `stream:false`，下游由 `streamUpstreamChat` 的 JSON→SSE 兼容路径正常输出。
- `auto` 降级顺序改为 **Free.ai → Kilo → OVHcloud → Pollinations**；`fetchLaneModels` 支持各线路首选模型排序与 15s 超时，列表失败保留静态兜底模型数；`forward.js` / `chat.js` 补齐上游字符串 `reasoning` 字段与 delta 兼容。
- 设置新增 `lanesRev: 2` 一次性迁移：0.3.4 及更早的 `settings.json` 升级后自动把四条新线路设为默认开启（保留自定义 Base URL），写入 `lanesRev` 后用户后续在面板里的开关选择会被保留。
- 版本号同步到 0.3.5（`package.json`、`src/settings.js`、`client.js` 两处）；隔离自测确定性 82/82 + live 11/12，UI 冒烟 171 项全部通过。

## 0.3.4 (2026-12-26)

「账号渠道」页显示已绑定账号的实时积分 / 余额，并新增一键签到：

- 卡片积分汇总：打开页面即自动查询各渠道 `credits.balances`（90 秒兜底刷新、领积分后强制刷新），卡片显示「剩余积分 / 剩余 Token / 剩余余额（USD）」合计，Gemini 配额显示「剩余配额 已查询 N 个账号」；查询中为 `…`，无数据为 `—`，失败显示「余额查询失败：原因」+ 重试，部分账号失败显示「N 个账号未能查询余额…」。非配额渠道提供「显示完整余额 / 简短显示」切换（记住偏好）。
- 账号行余额与今日签到：展开渠道后每个账号行显示实时余额徽标（积分 / Token 按 K/M 缩写或完整数字，Cline 用美元格式，配额按套餐百分比），支持签到状态的渠道（LobsterAI / TRAE / Cline / Loomy / MiniMax）显示「今日已领 N」；失败显示原因或「未返回余额数据」。
- 一键签到：页头新增「一键签到」，对所有已登录且支持每日领取的渠道依次执行 `credits.claimAll`，汇总成功 / 今日已领 / 失败数量并展示结果，随后强制刷新余额与签到状态；渠道详情工具行新增「刷新余额」；各渠道「领取每日积分」完成后也会刷新该渠道余额。
- 版本号同步到 0.3.4（`package.json`、`src/settings.js`、`client.js` 两处）。

## 0.3.3 (2026-12-26)

「账号渠道」页按 第三方组件 重做外观，补齐平台图片：

- 平台 Logo：与 第三方组件 客户端同一套内嵌位图（不联网拉取）——Qoder、Qoder 中国版、Cline、Raccoon、ZCode 显示真实 Logo；其余平台与上游一致，回退为双字母渐变磁贴。
- 渠道目录页：新增标题区（「账号渠道」+ 主题色渐变标题、说明、徽标胶囊：运行模式 / 已连接 x/y / 账号数）、搜索框（渠道、厂商或 ID）与连接状态筛选（全部 / 已连接 / 未连接 / 已关闭）、渠道计数行。
- 渠道卡片按 上游客户端 卡片重做：平台主题色顶边与悬浮光晕、Logo 磁贴（悬浮轻微放大）、名称 / 归属厂商、呼吸状态点（已连接 / 已关闭 / 未连接 / 读取中）、渠道开关、一句说明、账号与模型计数；主操作（添加账号 / 账号·模型 / 领取每日积分）与渠道排序上移下移、次要工具（全部重置限流 / 重测全部 / TRAE 超长上下文 / Loomy 永久锁）分组排布；ZCode 站点选择改为分段控件。
- 渠道详情：模型区新增「开启免费，关闭收费」一键开关（开启免费模型、关闭收费模型）。
- 版本号同步到 0.3.3（`package.json`、`src/settings.js`、`client.js` 两处）。

## 0.3.2 (2026-12-26)

上架准备版（无功能行为变化，便于上传 GitHub 与 DSH 插件市场，让别人直接安装使用）：

- `package.json`：移除 `private`；补充 `license: MIT`、`author`、`keywords`；新增 `peerDependencies`，按官方要求用显式预发布分支声明 `@deepseek-ai/cordis`、`@deepseek-ai/dsh-commands`、`@deepseek-ai/dsh-credentials`、`@deepseek-ai/dsh-llm`、`@deepseek-ai/schemastery`。
- 新增 `LICENSE`（MIT；`vendor/channel-pack` 另见其 `LICENSE` 与 `NOTICE.md`）与 `CHANGELOG.md`，两文件随之打进安装包。
- 新增 `scripts/market-index.mjs`：生成并校验 DSH「发现」索引（format 1，git / npm 源）与 dsh-market（awesome-dsh-plugin）收录条目；本机有 DSH 时直接调用其官方校验器 `parseMarketIndex` 验证。
- 新增 `RELEASING.md`（GitHub / GitHub Release / dsh-market / DSH 官方发现索引 发布步骤）与 `.github/workflows/release.yml`（推送 `v*` 标签时自动打包并在 GitHub Release 上传 tgz 附件）。
- `locale/en.json`、`locale/zh.json` 的插件描述补充 10 个账号渠道、管理控制台与内置网关说明。
- 版本号同步到 0.3.2（`package.json`、`src/settings.js`、`client.js` 两处）。

## 0.3.1 (2026-12-26)

修复：

- 真实 DSH 中「账号渠道」提示「未获取到宿主 connection 服务」，无法添加账号、无法登录/启停。原因是宿主渲染设置页插槽时不会在渲染 props 里提供插件 `ctx`；改为与 第三方组件 一致——注册插槽时把 `apply(ctx)` 的上下文显式传给面板，并从 `ctx.connection` / `ctx.get('connection')` 读取宿主 `connection` 服务。
- 面板每 500ms 复查一次 `connection` 服务：服务晚到（登录/重连完成）或连接被替换后自动恢复并重新加载数据，无需重开设置页。
- RPC 调用兼容宿主直接返回原始值、`{ok:true,value}` 与 `{ok:false,error}` 三种形态；超时（默认 60 秒）会提示「channel-pack 调用超时」。

## 0.3.0 (2026-12-26)

账号渠道面板补齐 第三方组件 的全部外围管理能力：

- 渠道/账号 `↑/↓` 排序、重置限流、重测限流、全部重置、重测全部。
- 模型：逐个禁用/恢复、按「免费模型 / 其它模型」分组全开全关、全部启用/关闭、恢复失效模型（单个/全部）。
- 渠道特有：TRAE 超长上下文（maxContext）、Loomy 永久锁/新手奖励/短信验证码登录、Raccoon 新手奖励、Cline 订阅额度与请求记录。
- 全局卡片：每日自动签到（含忽略提示与徽标偏好）、用量徽标、channel-pack 本机 OpenAI 网关开关与密钥、Token 用量账本（实时汇总 + 按模型 Top + 近 7 天日聚合）、账号备份导出/导入（明文 JSON，导入需确认）。

## 0.2.0 (2026-12-25)

- 新增「账号渠道」：接入 channel-pack 的 10 个平台账号渠道（LobsterAI、Qoder、Qoder CN、TRAE、Cline、Loomy、Raccoon、MiniMax Code、ZCode、Gemini），模型 ID 为 `account/<渠道>/<模型>`。
- `shared` / `embedded` 双模式：宿主已有账号渠道（如 第三方组件）时共享，否则挂载内置的 `vendor/channel-pack`（`pack.js` 与 第三方组件 3.1.2 同源同字节）。
- 账号登录轮询、账号列表/启停/测试/删除、模型列表、每日积分领取、账号渠道总开关。

## 0.1.x

- 初始版本：OpenCode / Pollinations / Kilo 免费线路聚合、BYOK（OpenAI 兼容）接入、本地 OpenAI 兼容网关（默认 `127.0.0.1:18999`）、用量统计、DSH 设置页中文控制台。