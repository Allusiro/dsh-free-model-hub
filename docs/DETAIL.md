# FreeModel Hub · 插件详情

> 本地 AI 模型聚合网关 —— 在 DeepSeek Harness（DSH）里一键接入免费线路、账号渠道、每日签到 / 免费 API 扩展渠道与自定义的 OpenAI 兼容模型。
> 版本 **0.8.0** · 适配 DSH 0.3.0-rc.4 及更高版本（`engines.dsh: >=0.3.0-rc.4`） · 纯 JavaScript（ESM），无 npm 运行时依赖，无构建步骤；内置 `vendor/channel-pack/`（来自 第三方组件 3.1.2，MIT；`pack.js` 中 3 处常量字面量做了运行时等价编码）与 `vendor/model-gateway/`（适配自 `dsh-connect-model-gateway` 0.16.1，MIT，见 `NOTICE.md`）；`src/token-saver.js` / `src/local-optimize.js` 与 `vendor/opencode-client/client-core.js`（OpenCode 免费车道请求指纹）基于第三方 MIT 组件（MIT；RTK Apache-2.0，见 `vendor/opencode-client/NOTICE.md`）；许可 MIT。
> 安装/迁移/验证边界见 [交接文档 HANDOFF.md](HANDOFF.md)，发布到 GitHub / 插件市场的步骤见 [RELEASING.md](../RELEASING.md)。本版已真实写入 DSH 并激活，真实本地网关与账号渠道对话已验证；扩展渠道已完成 mock 端到端与 UI 冒烟，ModelScope / Meoo 已用真实账号验证目录与流式对话，其余渠道真实登录 / 余额 / 签到 / 对话待用户登录或提供凭据后 live 验证；DSH 原生桌面界面、无 上游客户端 的干净环境安装与真实第三方 BYOK 尚未人工验收。
> 0.3.0 变更：账号渠道补齐 第三方组件 的全部外围管理能力（排序、重置限流、重测、备份、用量徽标、自动签到、Loomy 永久锁/新手奖励/短信验证码登录、TRAE 超长上下文、失效模型清理、批量模型开关、provider 排序、channel-pack 网关开关、签到状态、积分余额、Cline 订阅额度与请求记录、Token 用量账本、徽标偏好），全部暴露在「账号渠道」面板上。
> 0.3.1 修复：真实 DSH 里「账号渠道」提示「未获取到宿主 connection 服务」、无法添加账号。根因是宿主渲染 `settings.section` 插槽时**不会**给渲染 props 注入插件上下文 `ctx`，0.3.0 从 `props.ctx` 读 `connection` 永远为空；0.3.1 改为与 第三方组件 一致——注册插槽时把 `apply(ctx)` 的插件上下文显式传入面板，并通过 `ctx.connection` / `ctx.get('connection')` 读取，且每 500ms 复查一次（服务晚到或断线重连替换 transport 后自动恢复）。
> 0.3.2 变更（上架准备，无功能行为变化）：移除 `private`，补 MIT `LICENSE`、`author`、`keywords`、`peerDependencies`（按官方要求用显式预发布分支声明 5 个 `@deepseek-ai/*` 宿主包）；新增 `CHANGELOG.md`、`RELEASING.md`、`scripts/market-index.mjs`（生成并校验 DSH「发现」索引 format 1 与 dsh-market 收录条目）与 `.github/workflows/release.yml`（推 `v*` 标签自动打包上传 Release 附件）；locale 插件描述补充账号渠道与控制台。
> 0.3.3 变更（「账号渠道」外观按 第三方组件 重做）：平台 Logo 与上游同源（Qoder / Qoder 中国版 / Cline / Raccoon / ZCode 用内嵌位图，其余平台与 上游客户端 一样显示双字母渐变磁贴）；渠道目录页新增标题区、运行模式 / 已连接 / 账号数胶囊、搜索框、连接状态筛选（全部 / 已连接 / 未连接 / 已关闭）与渠道计数；渠道卡片改为 上游客户端 风格的平台主题色顶边、Logo 磁贴、归属厂商、呼吸状态点、渠道开关、说明与账号/模型计数，主操作与次要工具分组、ZCode 站点选择改分段控件；渠道详情模型区新增「开启免费，关闭收费」一键开关。全部连接服务与 RPC 行为不变。
> 0.3.4 变更（账号积分显示与一键签到，对齐 上游客户端）：打开「账号渠道」页自动查询各渠道 `credits.balances` 与签到状态（`credits.status`），卡片汇总显示「剩余积分 / 剩余 Token / 剩余余额（USD）/ 剩余配额」（含查询中 `…`、无数据 `—`、失败原因与重试、部分账号失败提示、「显示完整余额」切换）；展开后每个账号行显示实时余额徽标（配额按套餐百分比、Cline 美元格式）与「今日已领 N」徽标；页头新增「一键签到」按钮对所有已登录且支持每日领取的渠道依次 `credits.claimAll` 并刷新余额，详情工具行新增「刷新余额」，每卡「领取每日积分」后也会刷新余额；90 秒慢轮询兜底。只改前端 `client.js` 与版本号，RPC/连接逻辑不变。
> 0.3.5 变更（免费线路全面换成实测可用线路）：移除对本机出口 IP 返回 `429 FreeUsageLimitError` 的 OpenCode；新增 **Free.ai**（`https://api.free.ai/v1`，14 个模型，免密、支持流式与工具调用）与 **OVHcloud AI Endpoints**（`https://oai.endpoints.kepler.ai.cloud.ovh.net/v1`，16 个开源聊天模型，每模型约 2 次/分钟/IP）两条免密线路；**Kilo** 改为默认开启（15 个 `isFree` 模型，约 100 次/小时/IP，支持流式与工具调用）；**Pollinations** 修复匿名流式挂起（上游强制 `stream:false`，下游 `streamUpstreamChat` 用整段 JSON 转 SSE）；`auto` 降级顺序改为 Free.ai → Kilo → OVHcloud → Pollinations；`forward.js` / `chat.js` 补齐上游字符串 `reasoning` 字段与 delta 兼容；`fetchLaneModels` 增加 OVH 非聊天模型过滤、各线路首选模型排序与 15s 超时，抓取失败保留静态兜底模型数；设置增加 `lanesRev: 2` 一次性迁移，已有旧 `settings.json` 升级后自动默认开启 4 条新线路（保留自定义 Base URL），之后用户手动开关正常保留。
> 0.3.6 变更（修复切换模型时 DSH 上下文压缩失败）：免费线路 / `auto` / BYOK 暴露的 `contextWindow` 从 32768 提升到 **131072**，并同步账号渠道无上游元数据时的回退值；DSH `compaction-basic` 预留 4096 completion + 65536 headroom 后仍有约 61k 压力预算，`auto`、`freeai/*`、`kilo/*`、`ovh/*`、`pollinations/*` 均可正常切换。`/v1/models` 的 `context_window` 与设置页显示的 `128k ctx` 同步变化。
> 0.3.7 变更（账号渠道模型倍率）：把 channel-pack 拼进模型名的渠道官方计费倍率拆成独立徽标（`倍率 xN` / `倍率 x原价→x现价` / `倍率 x原价→免费` / `免费`；≤ x0.5 绿色、≤ x1 蓝色、> x1 橙色提醒），模型名保持干净；模型分组内按倍率从低到高排序；新增「按官方倍率排序 / 倍率未知不猜测」说明；对齐 上游客户端 3.1.2 的 Qoder 静态快照来源说明、`快照参考` 徽标与「远端目录刷新暂不可用」原文；渠道未下发倍率的模型（如 MiniMax Code、ZCode、Gemini）明确显示 `倍率未知` 并排在最后。仅改 `client.js` 前端模型区与版本号，后端 RPC / 网关行为不变。
> 0.4.0 变更（新增「每日签到 / 免费 API」扩展渠道）：按 `https://aishenqi.net/free-tokens/#daily` 核实后新增 7 个可接入 DSH 且活动仍有效的渠道——**魔搭 ModelScope**（API Key；每日登录 200 魔粒）、**Cloudflare Workers AI**（Account ID + API Token；每日 10,000 Neurons 自动重置）、**秒悟 Meoo**（浏览器 OAuth 或 `meoo_ak_` API Key；每日首次登录积分，检查到账）、**WorkBuddy**（自动导入本机客户端凭据或浏览器登录；每日签到 + 本地 shim）、**WPS 灵犀**（浏览器登录；每日签到 100 智点 + 本地 shim）、**商汤小浣熊**（浏览器登录；每日 300 积分，官网手动领取验证）、**豆包**（浏览器扫码登录；网页登录态经本地 shim 接入 DSH）。扩展渠道由插件自有 `extended-accounts.js` 运行时接管，**不依赖宿主 `connection` 服务与 channel-pack**；新增「每日签到 / 免费 API 渠道」面板区块、7 个内嵌官方图标、余额 / 模型 / 账号详情、API Key 表单与登录盒，页头「一键签到」合并扩展渠道；新增 10 个 `/extended/*` 管理 API；扩展模型沿用 `account/<provider>/<model>` 并支持含 `/` 的上游模型名；网关与 DSH adapter 均可调用（非流式 / 流式 / 工具调用）。
> 0.4.1 变更（修复扩展渠道登录后模型不进入 DSH 模型选择器）：DSH 按 provider 缓存模型目录，只有收到 `llm/models-updated(provider)` 才会重新拉取 `listModels()`；0.4.0 在登录/保存凭据/启停/移除后只更新了插件目录与本地网关，没有通知宿主。0.4.1 `accounts.js` 在账号渠道与扩展渠道模型签名变化时回调 `onModelsUpdated`，`index.js` 发出 `llm/models-updated('free-model-hub')`，DSH 模型选择器自动出现/移除模型，无需重开页面或重载插件。确定性自测 **101/101**（新增 3 项刷新断言），真实 ModelScope 目录（108 个模型）已同步到 `/v1/models`；部分 ModelScope 模型可能受魔粒额度、限流或上游未开 provider 影响返回 400/409/429，以官方实时状态为准。
> 0.4.2 变更（修复扩展渠道模型在 DSH 选择器里认不出 / 搜不到）：真实宿主诊断确认 `ctx.llm.listModels('free-model-hub')` 已返回全部模型且逐个 `resolveModelInfo` 通过，`llm/models-updated` 也能触发客户端刷新；真正的问题是 DSH 模型选择器把同一 provider 的模型平铺展示、只显示模型 `name`，而扩展渠道模型名此前只有 `Qwen3.8-Flash`、`Qwen/Qwen3-...` 这类原始名，没有平台名。0.4.2 给所有账号渠道模型（共享 10 渠道 + 扩展 7 渠道）展示名统一加平台前缀（如 `秒悟 Meoo · Qwen3.8-Flash`、`魔搭 ModelScope · Qwen3-235B-A22B-Instruct`），模型 `description` 同步带平台名；模型 ID 与路由不变。另加固 `scheduleRefresh()`，并新增需网关 Key 的只读诊断接口 `GET /v1/diagnostics/catalog`。确定性自测 **104/104** + live **12/12**，UI 冒烟 **225/225**。
> 0.4.3 变更（修复 Meoo 目录含不可用模型 + 扩展渠道瞬时过载自动重试）：秒悟 Meoo 适配器此前用官网全量富目录覆盖账号网关 `/models` 的真实支持列表，导致 `bigmodel/glm-5.3`、`moonshot/kimi-*`、`MiniMax/*` 等未开通模型暴露给 DSH 并返回 HTTP 400「当前仅支持配置模型…」。0.4.3 改为**以网关 `/models` 为权威**（本机账号实际支持 5 个模型：`qwen3.8-flash`、`qwen4-max`、`qwen3.8-max`、`deepseek-v4.1-flash-1017`、`deepseek-v4-pro-0813`），官网富目录仅按 id 合并展示名/上下文/价格徽标等元数据；扩展状态升级到 v2 并自动迁移，清空旧 Meoo 缓存并在启动时强制重新同步。所有扩展渠道流式请求在尚未输出任何内容前，对 408/425/429/5xx 或 `Throttling.ServiceOverloaded`、`rate limit`、`overloaded`、上游超时/连接失败等瞬时错误自动重试最多 2 次（优先 `Retry-After`，否则 1s、2s 递增；已输出内容后不重放；响应取消立即停止），重试用尽给出带「已自动重试 2 次仍失败」的中文错误；Meoo 命中「当前仅支持配置模型 / MODEL_NOT_SUPPORTED」时自动后台刷新目录并提示重新选择可用模型。确定性自测 **106/106** + live **12/12**，UI 冒烟 **225/225**；本机真实账号同步后 `/v1/models` 为 **168** 条（Meoo 5 条）。

> 0.8.0 变更（新增可萌中转站半自动签到渠道）：新增 `src/kemeng.js`，接入为第 6 个扩展渠道 `kemeng`（可萌中转站 (api456)）。浏览器登录 `https://api456.me/sign-in` 捕获会话 Cookie，调 `POST /api/user/auth/refresh` 获取短效 Bearer token，读取 `/api/user/self` 体验硬币余额（`quota_per_unit=500000`、`custom_currency_exchange_rate=10` → 50,000 配额 = 1 硬币）与 `GET /api/user/checkin?month=YYYY-MM` 今日签到状态、奖励硬币、今日剩余体验额度。可萌签到 `POST /api/user/checkin?turnstile=...` 强制 Cloudflare Turnstile，纯服务端无法一键完成，因此该渠道 `claimMode:'manual'`：卡片提供「打开可萌签到」跳转 `https://api456.me/profile` 手动签到，刷新读取状态；全局 / 单渠道一键签到跳过它；该渠道不接入模型调用。
> 0.7.0 变更（修复 TRAE 再次 4011 与魔搭不可用模型）：① TRAE（字节）：2026-12-29 起 v5 通道也对第三方客户端普遍 4011，官方 3.4.46 客户端改走 `POST /api/agent/v3/create_agent_task`，且 `available_tool_list` 少于 10 项会 403 4011。引入 MIT 许可 `@magpie-community/opencode-trae-auth` 0.2.115 的 `agentv3.mjs` / `v5bridge.mjs` / `v5template.json`，`TraeAdapter` 新增 `sendV3Task`：AES-256-GCM 密封请求体、`X-Ide-Version: 3.4.38` / code `20261124`、自动补足 16 个工具占位槽位，SSE 任务事件转 OpenAI 流式事件（正文/思考/工具调用/用量/结束原因/错误）；`sendOnce` 改为 v3 任务通道优先，403+4011 时回落 v5，再回落旧 `llm_utils_chat`；真实账号验证文本 `OK` 与工具调用均成功。② 魔搭 ModelScope：目录中大量挂名模型无推理提供方（`MiniMax-M3`、Step-3.5/3.7/5、InternVL3_5-241B、Intern-S1 等）调用报 400 `has no provider supported` 或 401/403；适配器刷新目录时并发 4 个逐个 `max_tokens=1` 探活，400/404/单模型 401/403 判不可用并剔除，429/5xx 等瞬时失败串行复查一次，仍失败保留并标「暂时繁忙/限流」；结果缓存 12h/3h/10min；调用撞到不可用错误时立即标记并强制刷新目录，返回中文提示；真实账号目录 112 条 → 7 个可调用模型。确定性自测 **146/146** 通过（新增 2 条 TRAE v3 断言与 ModelScope 探活过滤断言）。

> 0.6.9 变更（修复 TRAE 4011 `access_rejected [U002]`）：TRAE CN 旧 v3 接口（`llm_utils_chat` / `create_agent_task`）自 2026-12-26 起普遍拒绝第三方客户端；改为优先走官方 3.4.44 客户端的 v5 通道 `POST https://api5-normal.mchost.guru/api/agent/v5/generate`（AES-256-GCM 密封请求体、`x-request-pin` / `x-requested-at` 头、`x-ide-version: 3.4.44` / code `20261222`），在 `TraeAdapter.sendV5` 中接入 `vendor/channel-pack/v5bridge.mjs`（MIT 桥接，`agentv3.mjs` 提供 flatten/offeredOf，`v5template.json` 为官方 agent-run 信封）。支持流式思考/正文、工具调用（ToolSearch → DeferExecuteTool 自动桥接）、多轮续写、推理强度映射（`max/xhigh → extra_high`、`low/minimal → light`、其余 → high）；函数路由 `5900000` 时自动尝试 `solo_agent` 等通道；v5 404/405 或不可用时回落旧 v3；v5 与 v3 均失败才显示「已自动尝试 v5 官方通道与旧通道仍被拒绝」。真实账号经网关验证：`account/trae/deepseek-v4.1-flash` 非流式 200 `PONG`、`glm-5.3` 流式 200、工具调用 `echo_tool` 返回 `tool_calls`；确定性自测 **144/144** 通过（新增 v5 密封与请求结构 2 条断言）。

> 0.6.8 变更（免费线路只保留 ≥100B 或未标注规模的聊天模型）：新增 `src/free-model-filter.js`，解析模型 id / name / canonical_id / 描述里的参数量（取最大值作为总参数，如 `120B-a12b`、`Qwen4 35B`、`7b`），过滤 <100B 小模型、非聊天模型（`decision`、tool-only 等）；`lanes.js`、`opencode-lane.js` 的动态抓取与静态兜底、`catalog.js` 的 `normalizeCatalog` / `autoChain` / `visibleModelRows`（兼容旧缓存）统一接入。实时目录实测：OpenCode 10 → 7（保留 `deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free` 120B、`hy4-flash-free`、`muse-ember-1.1-free`；去掉 30B/39.8B/非聊天）；Kilo 14 → 7（保留 `kilo-auto/free`、`intellect-4:free` 284B、`particle-1:free`、`nemotron-3.5-super-vl:free` 120B、`openrouter/free`、`beam-contributor`、`glyph-cluster`；去掉 1.7B/30B/34B/39.8B/非聊天）；Free.ai 14 → 0（全部 Qwen4 35B）；Pollinations 5 → 0（仅 30B Nemotron 3.5 Lightning 别名）。免费线路可见模型从 44 + auto = 45 精简为 14 + auto = 15，`auto` 实际为 Kilo → OpenCode；自测确定性 **142/142** 通过（新增 2 条过滤断言）、live 探针 8/10 有输出；版本三处 0.6.8，已构建、安装并发布 GitHub v0.6.8、更新插件市场。

> 0.6.7 变更（多账号总积分汇总 + 首选账号优先 + 失败自动换号）：同一渠道登录多个账号时，各账号的余额仍独立查询与显示，但渠道卡片的总积分改为所有可用账号合计（如「总积分 / 总魔粒 / 总智点」并标注「共 N 个账号合计」），已停用/过期/已退出账号不计入；默认优先使用第一个登录账号（新增账号不抢首选，可手动「设为首选」），首选账号遇到 429/限流/额度不足、401 鉴权失效、403、5xx/超时、空响应、流内 SSE error 或模型不支持且尚未输出内容时，自动切换到下一个可用账号并给异常账号加冷却，卡片标记「冷却中」，后续请求自动跳过，冷却结束后恢复；已输出文字/思考/工具调用后不重放，避免重复回答。单账号维持原有最多 3 次重试。共享账号渠道（TRAE/Qoder 等）维持原有逐账号余额求和与 `account.reorder` 顺序/适配器内 `nextAccount` 换号。隔离自测 **140/140** 通过（新增多账号总积分、429 自动换号、冷却跳过 3 条）；0.6.7 已构建、安装并发布 GitHub v0.6.7，插件市场索引同步更新。
>
> 0.6.6 变更（适配 DSH 0.4.0-rc.1 及后续版本）：`package.json` 的 `engines.dsh` 从 `^0.3.0-rc.4` 扩展为 `>=0.3.0-rc.4`（DSH 校验启用 `includePrerelease`，因此以后 0.5/0.6/1.x 含预发布版也能通过版本门禁），解决 DSH 更新到 0.4.0-rc.1 后插件被以「新版本要求宿主 ^0.3.0-rc.4，当前运行 0.4.0-rc.1」拒绝加载、网关与管理面板不可用的问题；`scripts/market-index.mjs` 同步默认兼容范围。已在 DSH 0.4.0-rc.1 实际安装热重载验证：网关 `/health` 200、`/v1/models` 191 条、宿主诊断 `hostModels=45`、扩展渠道 `modelscope=24 / cloudflare=24 / meoo=5 / workbuddy=37 / lingxi=16`、`resolvedErrors=[]`；隔离自测 **137/137** 通过。注意：版本门禁不会再拦，但若未来 DSH 改动核心插件 API，仍可能需要更新适配代码。
>
> 0.6.5 变更（秒悟 Meoo 一键签到）：`vendor/model-gateway/adapters/meoo.js` 的 `checkIn()` 先查 `/open/v1/cli-compat/account/points`：今日已有 `DAILY_LOGIN` 赠送直接返回「今日已签到」；未到账且有 OAuth 登录态时，打开系统默认浏览器访问 `https://meoo.com/`（网页登录 Cookie 会触发 `/api/mc/entitlement/init` 发放每日 500 积分），随后每 1.5 秒轮询积分最多约 18 秒，到账后按余额差值返回「签到成功，到账 N 积分」。仅 API Key 无 OAuth 时降级提示改用浏览器登录。`dailyLoginGrant()` 修正单日积分按 `totalInitialAmount / grantDetails.length` 计算，避免多天累计 1000 被当成单日；`src/extended-providers.js` 的 Meoo 改为 `claimMode: 'api'`，`client.js` 卡片按钮统一显示「一键签到」并更新提示。隔离自测 **137/137** 通过（新增 Meoo mock 签到到账 500 用例）；真实 Meoo 账号验证返回「今日已签到，登录赠送 500 分 · 2027-01-03 到期」。
>
> 0.6.4 变更（修复 TRAE 绑定后误报「API 密钥无效」）：真实绑定账号 `GetUserInfo` 返回 200（令牌有效），积分接口 `ide_user_ent_usage` 显示总积分 2750 / 剩余 1655.15，签到状态今日已签（50 积分），因此并非额度用完；但聊天接口 `llm_utils_chat` 返回 HTTP 403 `{"code":4011,"message":"access_rejected [U002]"}`。2026-12-26 起 TRAE CN 对非官方客户端请求返回 `access_rejected` 拒绝（同时用官方客户端同款 AES-GCM 密封请求实测 `/api/agent/v3/create_agent_task` 也返回同样 403 `code=4011`）。旧适配器将 HTTP 403 一律映射为 `AUTH`，DSH 因此显示成「API 密钥无效」。0.6.4 在 `vendor/channel-pack/pack.js` 中把 `access_rejected` 单独归类为 `PERMISSION_DENIED`，返回明确中文提示「TRAE 上游拒绝了来自第三方客户端的请求（…）——账号绑定有效且积分未用完，这是 TRAE 对非官方接入的限制，请改用其他渠道模型」；普通 4011 归类为今日次数上限，4008 归类为积分不足；并且仅在 HTTP 401 时刷新 TRAE 令牌。真实网关复验 `account/trae/deepseek-v4.1-flash-1214` 返回 HTTP 403、`type=api_error` 与上述提示；确定性自测 136/136。（**0.6.9 已改为自动走官方 v5 通道并真实恢复可用，见上方 0.6.9 变更。**）
>
> 0.6.3 变更（魔搭余额与一键签到 + 移除豆包 / 商汤小浣熊）：`src/extended-adapters.js` 的 ModelScope 适配器新增真实余额与直接签到——`quota()` 用访问令牌作为 `Cookie: m_session_id=<apiKey>` 请求 `https://www.modelscope.cn/openapi/v1/magicubes/balance`，返回可用 / 总魔粒（本机真实账号 300）；`checkIn()` 先查 `/openapi/v1/magicubes/transactions` 今日是否已有 `daily_active` / `aliyun_bindlogin` 流水，已签则返回今日已领；未签则调用 `https://www.modelscope.cn/api/v1/users/login/info` 触发每日登录发放后重新读流水计算到账（200 / 250 魔粒）并刷新余额，重复签到幂等。`src/extended-providers.js` 将魔搭设为 `claim:true / claimMode:'api'`，并移除无法稳定登录 / 登录后不可用的豆包（`doubao`）与商汤小浣熊（`xiaohuanxiong`）渠道，扩展渠道由 7 个减为 **5 个**（魔搭 ModelScope、Cloudflare Workers AI、秒悟 Meoo、WorkBuddy、WPS 灵犀）。`src/extended-accounts.js` 状态版本 `v3 → v4`，迁移时清空 ModelScope 额度缓存并删除旧渠道状态、不再注册两渠道 adapter；`client.js` 同步 5 渠道与 v0.6.3 文案。确定性自测 **136/136**、UI fake-React 冒烟全部通过，真实 ModelScope 账号余额 300、签到返回「今日已签到（今日已领 250 魔粒）」。
>
> 0.6.2 变更（魔搭模型精简 + 弹窗居中）：`src/extended-adapters.js` 的 ModelScope 适配器在 `probe()` 与 `listModels()` 中统一过滤模型——删除所有 `:auto` 结尾的重复路由别名、删除名称带 `mini` / `lite` / `tiny` / `small` 的小模型、删除名称显式标注参数规模 ≤200B 的模型（例如 27B、35B-A3B、122B、29B、32B、21B、0.3B）；保留未标注参数量的前沿大模型与 >200B 模型（397B/241B/300B 等）。真实账号目录由 112 条精简为 **24 条**。`src/extended-accounts.js` 状态版本升到 `v3`，升级后首次启动清空旧 ModelScope 缓存并重新拉取，避免旧缓存里残留 `:auto` 与小模型。`client.js` 把全局提示弹窗 `.fmh_toast` 从右上角 `top/right` 改为 `position:fixed;inset:0` 居中布局，提示项最大宽度 560px、字号 14px、居中多行换行并附弹出缩放动画，提升可读性。确定性自测更新 ModelScope 断言为「过滤 embedding / `:auto` / ≤200B」；UI 冒烟同步版本号 `v0.6.2`。
>
> 0.6.1 变更（重做免费线路）：实测确认 OVHcloud 匿名 API 单次提示词上限仅 1000 字符，DSH 带完整系统提示词与工具定义的请求必报 `HTTP 400 prompt exceeds maximum length of 1000 characters`，已从线路列表、模型目录、`auto` 链与设置迁移中移除；Free.ai 日额度耗尽返回 `Daily limit reached`，冷却改为 30 分钟并退出 auto 首位。新增 **OpenCode 免费**（`opencode/`，`https://opencode.ai`）：移植 上游客户端 2.9.0 `client-core.js` 的完整 v2 客户端指纹、官方系统提示词、13 个官方工具占位与工具名映射/还原，动态抓取 10 个免费模型（含 `deepseek-v4.1-flash-free`、`glm-5.3-flash-free`、`big-pickle` 等）；`auto` 降级顺序改为 **Kilo → OpenCode 免费 → Free.ai → Pollinations**；`LANES_REV=3` 一次性迁移丢弃 `ovh`、启用四条新线路；`forward.js` / `chat.js` 支持 OpenCode 工具名还原；自测默认隔离目录每轮清空。确定性自测 **134/134** + live **11/12** 有输出（OpenCode 当前出口 IP 与 上游客户端 直连同源 429，auto 自动降级 Kilo 输出 `OK`），UI 冒烟 **251/251**。
>
> 0.5.1 变更（全面审计修复，不扩展功能）：修复本地网关 / BYOK 对 OpenAI 格式 `tools` 静默丢弃（`toOpenAiTools` 同时支持 OpenAI 与 DSH 两种工具格式）；上游 200 但无任何文本/思考/工具调用时改为明确报错（非流式 502、流式 error 帧、扩展渠道同样处理），不再显示空「已完成」；管理 API 与网关的请求体读取不再把 JSON `null` 当成已响应哨兵而挂起，非法 JSON / 非对象 / 数组统一 400；修复跨天第一条请求统计被清零与 `days[].reasoningTokens` 缺失，`statsView` 兼容旧 `stats.json`；`auto` 重试改为从原始消息独立副本出发，避免重复压缩同一份消息与统计膨胀；网关流式产生工具调用时 `finish_reason=tool_calls`，移除自建 8KB 缓冲避免流式响应卡住/丢尾包，断开取消改为监听响应 `close`；`loadSettings` 在补齐新字段或迁移时自动落盘（最新完整设置不重复写盘）；`localhost` 可作为回环网关地址；省 Token 页快速连点保存加同步锁；扩展渠道本地应答先于凭据解析。确定性自测 **133/133** + live **11/12** 有输出（OVHcloud 瞬时为空，非单元失败），UI 冒烟 **251/251**。
>
> 0.5.0 变更（完整内置「省 Token」）：新增设置页 **省 Token** 标签页——总开关「启用 Token 压缩」、节省统计（压缩前/后字节、节省字节、压缩块数、统计调用、提示词注入次数、节省比例进度条与统计口径，持久化到 `stats.json.savings`）、提示词压缩（Caveman 7 档：关闭/轻/全/极/文言·轻/文言/文言·极；Ponytail 4 档：关闭/轻/全/极；默认关闭，系统提示注入 `<!-- fmh-token-saver -->`）、RTK 工具输出压缩（git diff/status/log、grep、find、ls/tree、构建日志、带行号文件转储、重复日志行；报错结果/小体积不碰，只在新文本更小且非空时替换）、五类本地应答（额度探测 / 命令前缀 / 会话标题 / 建议模式 / 文件路径提取，独立总开关 + 5 个子开关，直接本机应答不消耗上游请求）。覆盖免费线路 / `auto` / BYOK（进程内 adapter 与 18999 本地网关）、7 个扩展账号渠道与 DSH 共享账号渠道（克隆消息后处理）。新增 `GET/POST /api/free-model-hub/token-saver` 与 `GET/POST /api/free-model-hub/local-optimize`（非法档位 400，错误文案同 上游客户端）；`src/token-saver.js`、`src/local-optimize.js` 来自 上游客户端 2.9.0 并附 `vendor/opencode-client/` 归属。隔离自测确定性 **120/120** + live **12/12**，UI 冒烟 **251/251**。
> 0.4.5 变更（底部反馈入口）：设置页所有标签页底部新增常驻「遇到问题或有建议？反馈邮箱：592926391@qq.com」入口，邮箱为可点击的 `mailto:` 链接（主题预填「FreeModel Hub 反馈」），点击后调用系统默认邮件客户端打开通用邮箱写信。UI 冒烟新增 3 条断言，合计 **228/228** 通过；其余功能与 0.4.4 一致。
>
> 0.4.4 变更（修复魔搭空回复 + 扩展渠道各自独立展示）：① 魔搭 ModelScope 的 SSE chunk 同时带 `delta`（真正的 reasoning/content 增量）与空的占位 `message`，旧 `jsonToEvents()` 先读 `message` 导致思考和回答全部被丢弃，DSH 表现为「几秒显示已完成但没有任何内容」；现在只要存在 `delta` 就优先按增量解析，非流式完整 `message` 仍正常处理，真实账号实测 `deepseek-ai/DeepSeek-V4.1-Flash-1214` 返回思考内容 + `OK`。② 7 个扩展账号渠道（魔搭 ModelScope、Cloudflare Workers AI、秒悟 Meoo、WorkBuddy、WPS 灵犀、商汤小浣熊、豆包）改为与 TRAE (字节) 一样各自注册为独立 DSH provider（`src/extended-adapter.js`），展示名为 `魔搭 ModelScope (阿里)` / `秒悟 Meoo (阿里)` / `Cloudflare Workers AI (Cloudflare)` / `WorkBuddy (腾讯)` / `WPS 灵犀 (金山办公)` / `商汤小浣熊 (商汤)` / `豆包 (字节)`，每个渠道下只列自己的模型，模型 ID 为渠道原始 ID（如 `deepseek-ai/DeepSeek-V4.1-Flash-1214`、`qwen3.8-flash`），模型名不再带 `平台名 · ` 前缀；`FreeModel Hub` provider 只保留免费线路 / `auto` / BYOK，不再混入 `account/*` 模型。③ 模型目录变化时 `llm/models-updated` 按 `free-model-hub` 与 7 个扩展 provider 分别广播；`/v1/diagnostics/catalog` 增加各扩展 provider 的宿主模型计数 `extendedHostModels`；本地网关 `/v1/models` 与旧会话保留 `account/<provider>/<model>` 兼容别名。确定性自测 **109/109**（live 探针受配额波动本轮 9/12，非单元失败），UI 冒烟 **225/225**。

## 这是什么

FreeModel Hub 是面向 DeepSeek Harness 的 LLM provider 插件，仿照已安装的 上游客户端（`reference-impl`）实现。0.1.x 把免费线路以及 BYOK 聚合成一个本地网关；**0.2.0 起完整接入了 上游客户端 的「账号渠道」（channel-pack）**：10 个平台账号登录后即可直接调用对应免费模型，并新增设置页「账号渠道」标签页；**0.3.0 起补齐 上游客户端 账号渠道的全部外围管理能力**（渠道/账号排序、重置与重测限流、备份导出/导入、用量徽标、自动签到、Loomy 永久锁与新手奖励、短信验证码登录、TRAE 超长上下文、失效模型清理与批量模型开关、channel-pack 本机网关开关、签到状态、积分余额、Cline 订阅额度与请求记录、Token 用量账本、徽标偏好）；**0.3.1 修复面板获取宿主 `connection` 服务的方式**，使账号登录/启停/添加账号等管理操作在真实 DSH 中可用；**0.3.2 做上架准备**（MIT 许可、`peerDependencies`、市场索引脚本、Release 工作流），无功能行为变化；**0.3.3 按 第三方组件 重做「账号渠道」外观**（平台 Logo、主题色卡片、状态点、搜索与状态筛选、分段站点选择、开启免费关闭收费），功能与连接逻辑不变；**0.3.4 补齐账号积分显示与一键签到**（卡片积分/余额汇总、账号行余额与今日已领徽标、页头一键签到、刷新余额）；**0.6.1 将免费线路替换为 OpenCode 免费 / Kilo / Free.ai / Pollinations**，移除匿名限 1000 字符的 OVHcloud 并移植 上游客户端 的 OpenCode 直连免费车道；**0.3.6 修复 DSH 切换模型时的上下文压缩失败**（暴露的 `contextWindow` 提升到 131072）；**0.3.7 为账号渠道模型增加官方倍率徽标、按倍率排序与静态快照/实时目录来源说明**；**0.4.0 新增 7 个「每日签到 / 免费 API」扩展渠道**（独立于宿主 `connection` 与 channel-pack 的插件自有运行时，支持 API Key / 浏览器登录 / 余额 / 一键签到 / 模型调用，并接入面板与本地网关）；**0.4.4 修复魔搭空回复并让 7 个扩展渠道各自成为独立 DSH provider**；**0.5.0 完整内置 的「省 Token」功能**（RTK 工具输出压缩、Caveman / Ponytail 提示词压缩、五类本地应答、节省统计与总开关，新增面板「省 Token」标签页）；**0.8.0 新增可萌中转站半自动签到扩展渠道**（浏览器登录、体验硬币余额、今日签到状态读取，签到需网页手动完成 Turnstile 验证，不接入模型）。

> 说明：早期文档把「排行榜」列为 上游客户端 功能，经核对 上游客户端 3.1.2 客户端与 `vendor/channel-pack/pack.js` 均**不存在**排行榜/leaderboard 功能，0.3.0 已从差距清单中移除该条。另有两组 pack 方法**不属于可暴露能力**，故未做 UI：`opencode.*`（pack 以 `disableOpencode:true` 挂载，与 上游客户端 相同，这些方法被禁用）；`captcha.demand/carrierUrl/contribute`（上游客户端 桌面端 `dshDesktop.browser` 驱动的验证码供给通道，上游客户端 3.1.2 客户端本身也未调用，纯网页控制台不适用）。

## 功能亮点

- **账号渠道（0.2.0 接入 / 0.3.0 补齐 / 0.3.1 修复宿主连接 / 0.3.3 外观提供 3.1.2 / 0.3.4 积分显示与一键签到 / 0.3.7 模型倍率）**：10 个渠道——LobsterAI（有道）、Qoder、Qoder 中国版（阿里）、TRAE（字节）、Cline、Loomy（讯飞，微信扫码或**短信验证码登录**）、Raccoon（商汤）、MiniMax Code、ZCode（智谱，可选 bigmodel/zai 站点）、Gemini（Google，可粘贴回调链接）。浏览器登录后模型以 `account/<渠道>/<模型>` 出现在 DSH 模型选择器与本地网关，例如 `account/loomy/deepseek-v4.1-flash-1214`。支持账号增删启停/刷新/测试/排序/重置限流/重测限流、模型逐个或批量禁用、失效模型清理、渠道开关与排序、领取每日积分、**卡片实时积分/余额汇总与账号行余额/今日已领徽标**、**一键签到（全部已登录渠道）**、签到状态、积分余额、用量徽标、自动签到、新手奖励、Loomy 永久锁、TRAE 超长上下文、Cline 订阅额度与请求记录、账号备份导出/导入、channel-pack 本机网关开关、Token 用量账本；**0.3.7 起模型行显示渠道官方目录倍率徽标（`倍率 xN` / 折扣 `倍率 x原价→x现价` / `倍率 x原价→免费` / `免费`），按倍率从低到高排序，未下发倍率的模型显示 `倍率未知`，Qoder 静态快照带 `快照参考` 徽标与 上游客户端 原文来源/刷新不可用说明**。**0.7.0 起 TRAE（字节）优先走官方 3.4.38 `create_agent_task` 任务通道（密封请求体 + 16 个工具槽位），支持文本、流式、推理与工具调用；任务通道 4011 时自动回落 v5 通道，再回落旧 `llm_utils_chat`，解决 `4011 access_rejected [U002]`。** 详见下文「账号渠道说明」。
- **扩展渠道（0.4.0 新增，0.6.3 精简为 5 个，0.8.0 增至 6 个，每日签到 / 免费 API）**：当前 6 个渠道——魔搭 ModelScope（API Key；实时魔粒余额 + 一键签到）、Cloudflare Workers AI（Account ID + API Token）、秒悟 Meoo（OAuth / `meoo_ak_` Key）、WorkBuddy（客户端凭据或浏览器登录）、WPS 灵犀（浏览器登录）、可萌中转站（浏览器登录；只读今日签到状态与体验硬币余额，签到需到 `api456.me/profile` 手动完成 Cloudflare 人机验证，不接入模型）。0.6.3 已移除无法稳定登录 / 登录后不可用的豆包与商汤小浣熊。每个渠道卡片有官方图标、连接状态、账号 / 模型计数、余额 / 额度说明、渠道开关、登录盒或 API Key 表单、检查到账 / 一键签到、官网入口、账号与模型详情；账号行可看余额、设为当前、移除；模型列表带上下文 / 计费方式徽标并按倍率排序。一键签到合并扩展渠道；扩展渠道不依赖宿主 `connection` 服务，共享渠道不可用时仍可工作。详见下文「扩展渠道说明」。
- **免费线路聚合（0.6.8 实测版，全部免密）**：模型可选 `auto`（Kilo → OpenCode 免费，Free.ai / Pollinations 当前无 ≥100B 模型自动跳过，首字节前失败才切换）；也可固定选 `opencode/<model>`、`kilo/<model>`。免费线路当前可见 14 个模型（OpenCode 7 / Kilo 7 / Free.ai 0 / Pollinations 0）+ `auto` = 15（过滤前为 44 + auto = 45）；所有免费线路均按「≥100B 或未标注参数量聊天模型」规则过滤，<100B 小模型与非聊天模型不展示，旧缓存也会在读取时过滤。上游限流时如实失败并自动降级。0.3.6 起本插件所有免费/BYOK/扩展账号模型对外声明 `contextWindow` 至少 131072，避免 DSH compaction 预留 4096+65536 后无压力预算。
- **本地 OpenAI 兼容网关**：默认 `http://127.0.0.1:18999/v1`，仅本机回环监听；支持 `GET /v1/models` 与 `POST /v1/chat/completions`（流式 SSE / 非流式），Bearer API Key 自动生成。`GET /health` 免鉴权，但只返回运行状态/地址/端口，**不包含任何密钥或密钥片段**；含网关密钥、用于面板复制的完整状态仅由 DSH Cookie 鉴权的管理 API 返回。
- **BYOK 自定义模型（按源码设计，真实 UI 与第三方服务尚未验收）**：用于接入 OpenAI 兼容服务（如 DeepSeek / OpenAI / OpenRouter / 硅基流动 / Ollama 等），设计支持测试连接、启用/禁用、编辑与删除；Key 仅存本机，界面打码、不经 API 回传。
- **省 Token（0.5.0 内置）**：设置页「省 Token」页提供总开关、节省统计（压缩前/后/节省字节、块数、统计调用、提示词注入、比例进度条与口径说明）、提示词压缩（Caveman 7 档 / Ponytail 4 档，默认关闭）、RTK 工具输出压缩、五类本地应答（额度探测 / 命令前缀 / 会话标题 / 建议模式 / 文件路径提取）；在请求离开本机前生效，覆盖免费线路、BYOK、扩展渠道与共享账号渠道，统计只写本机 `stats.json`。详见下文「省 Token」。
- **中文管理控制台**：DSH 设置页内置「FreeModel Hub」分区——概览、免费线路、账号渠道、省 Token、自定义模型、用量统计、设置。
- **用量统计**：按天 / 按模型 / 最近请求记录请求数、input/output/total/reasoning tokens、耗时与成功率（TTFT 由适配器固定写 0，非真实首字延迟），存 `stats.json`；目录缓存 `catalog.json`。账号渠道请求的统计线路名是 `account:<渠道>`（如 `account:loomy`）。
- **隐私与安全**：统计只存本机、不上传第三方；网关默认开启且仅回环；上游请求会把对话内容发往所选上游（详见下文）。

## 工作原理

1. 模型选择器里选定 `provider=free-model-hub` 与模型 ID（如 `auto`、`account/loomy/deepseek-v4.1-flash-1214`）。
2. Host 入口的 adapter 把请求交给内置路由层（与本地网关共用同一套路由/降级/统计），按模型 ID 路由：
   - `auto`：先走 Kilo，遇 429/超时/故障自动冷却并依次降级到 OpenCode 免费（Free.ai / Pollinations 当前模型数为 0 自动跳过；仅在尚未向客户端产出任何内容前切换；已开始的回答不中断重发）；
   - `opencode/*` / `kilo/*`：固定走对应免费线路（`freeai/*` 与 `pollinations/*` 当前被 ≥100B 过滤为空，不展示模型）；
   - `byok/*`：走你在面板配置的自定义服务；
   - `account/<渠道>/<model>`：交给账号渠道桥（`src/account-chat.js`）。10 个共享渠道把消息/工具/推理强度等转成 DSH GenerateOptions 后调用宿主 `llm.stream`（由 channel-pack 注册的渠道 provider 选号、续期、限流换号并转发）；5 个扩展渠道（`extended.hasProvider`）直接委托 `extended-accounts.js`：用账号凭据直连 OpenAI 兼容上游（ModelScope / Cloudflare），或经插件自带的本地 shim（WorkBuddy / Lingxi / Meoo）转发；两条路径都把结果转回 FreeModel Hub 事件（text / reasoning / tool-delta / usage / done / error）。
3. 对外暴露的模型 ID 带线路前缀或 provider 前缀；真正发往上游时使用上游真实模型名（如 `auto`、`deepseek-v4.1-flash-free`、`kilo-auto/free`、`deepseek-v4.1-flash-1214`、`Qwen/Qwen3-...`、`@cf/meta/llama-3.1-8b-instruct`），不会把 `opencode/deepseek-v4.1-flash-free`、`kilo/kilo-auto/free`、`account/loomy/...`、`account/modelscope/...`、`account/cloudflare/...` 这类前缀 ID 原样发给上游。
4. 本地网关 `127.0.0.1:18999/v1` 是另一入口（给 curl/脚本/其它 OpenAI 兼容工具用）：Bearer Key 校验后走同一套路由。DSH 会话不经过这个 HTTP 网关，而是进程内直接调用 adapter；共享账号渠道再经宿主 `llm.stream` 回到 channel-pack provider，扩展渠道则由插件运行时直连上游或本地 shim。
5. 省 Token（0.5.0）：确认路由后、发出上游请求前，先尝试五类本地应答（命中则直接本机返回，不上游）；再按设置对消息做 RTK 工具输出压缩与系统提示注入（Caveman / Ponytail），并把实际压缩字节写入 `stats.json.savings`。共享账号渠道是克隆 DSH 消息后再处理，不修改调用方原始请求。

## 快速开始

1. 安装插件：任选一种——dsh-market 搜索 `FreeModel Hub` 一键安装；或下载 GitHub Release 的 `dist/dsh-free-model-hub-0.8.0.tgz` 用 DSH 插件管理器安装本地包；或在 DSH「插件 → 发现 → 索引源」添加作者发布的索引 URL（见 [RELEASING.md](../RELEASING.md) 与 README）。管理器应返回 `application: applied`，条目 `fiberPhase: active`；通常无需重启 DSH（以管理器的实际响应为准；设置页未出现时刷新页面）。
2. 在「概览」页复制自动生成的网关 API Key（仅首次启动生成一次；界面可显示/隐藏、复制，当前版本不提供重新生成接口）。
3. （可选）进入「账号渠道」页登录平台账号：点某渠道的「添加账号」→ 在新窗口完成浏览器登录（Gemini 需把回调链接粘回面板，Loomy 为微信扫码或改用短信验证码登录，ZCode 先选站点）；登录成功后账号自动出现在卡片里并展开。
4. （可选）在「账号渠道」页下方「每日签到 / 免费 API 渠道」区块配置 6 个扩展渠道：ModelScope 填写访问令牌；Cloudflare 填写 Account ID + API Token；Meoo 填 `meoo_ak_` Key 或浏览器登录；WorkBuddy / 灵犀 / 可萌点击「登录账号」在打开的浏览器完成登录/扫码；随后可查看余额、模型列表、执行「检查到账」或「一键签到」（魔搭可实时显示魔粒余额并一键签到；可萌点「打开可萌签到」手动签到后刷新读取状态与体验硬币余额）。
5. 在模型选择器里把 provider 切到 **FreeModel Hub**，模型选：

   | 模型 ID | 说明 |
   | --- | --- |
   | `auto` | 自动免费降级：Kilo → OpenCode 免费（Free.ai / Pollinations 当前无 ≥100B 模型自动跳过）；都限流/失败时如实汇总报错 |
   | `opencode/<model>` | OpenCode 免密免费池（≥100B 或未标注规模聊天模型，共 7 个：`deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free`（120B）、`hy4-flash-free`、`muse-ember-1.1-free`；实现 客户端指纹） |
   | `kilo/<model>` | Kilo 免密免费模型池（≥100B 或未标注规模聊天模型，共 7 个：`kilo-auto/free`、`prime-intellect/intellect-4:free`（284B）、`particle-ai/particle-1:free`、`nvidia/nemotron-3.5-super-vl:free`（120B）、`openrouter/free`、`reflection/beam-contributor`、`stealth/glyph-cluster`） |
   | `freeai/<model>` | Free.ai 当前上游全部为 Qwen4 35B（<100B），按规则过滤为空，不展示模型 |
   | `pollinations/<model>` | Pollinations 当前上游仅 30B Nemotron 3.5 Lightning 及别名，按规则过滤为空，不展示模型 |
   | `byok/<providerId>/<model>` | 你在「自定义模型」里配置的服务 |
   | `account/<渠道>/<model>` | 共享账号渠道（如 `account/loomy/deepseek-v4.1-flash-1214`）或扩展渠道（如 `account/modelscope/Qwen/Qwen3-...`、`account/cloudflare/@cf/meta/llama-3.1-8b-instruct`）；需先登录账号 / 保存凭据且渠道未关闭 |

6. 想用其它客户端（curl / 脚本 / 其它 OpenAI 兼容工具）直连网关：

   ```bash
   curl http://127.0.0.1:18999/v1/chat/completions \
     -H "Authorization: Bearer <你的密钥>" \
     -H "Content-Type: application/json" \
     -d '{"model":"account/loomy/deepseek-v4.1-flash-1214","messages":[{"role":"user","content":"你好"}]}'
   ```

   `<你的密钥>` 请替换为你复制的网关 Key；健康检查 `GET /health` 无需鉴权，也不会回传密钥或密钥片段。

## 模型 ID 规则

- 免费线路：`<线路名>/<模型名>`，线路名固定为 `opencode`、`kilo`、`freeai`、`pollinations`（0.6.1 移除 OVHcloud）。
- BYOK：`byok/<providerId>/<模型名>`，`providerId` 取自定义服务名称（小写、空格与下划线转为连字符）。
- 账号渠道：`account/<渠道 id>/<模型名>`。共享渠道 id 固定为 10 个：`lobsterai`、`qoder`、`qodercn`、`trae`、`cline`、`loomy`、`raccoon`、`minimax`、`zcode`、`gemini`；扩展渠道 id 当前为 6 个：`modelscope`、`cloudflare`、`meoo`、`workbuddy`、`lingxi`、`kemeng`（0.6.3 起移除 `xiaohuanxiong`、`doubao`；0.8.0 新增 `kemeng`，仅签到 / 余额，不提供模型）。扩展模型名可包含 `/`（如 `account/modelscope/Qwen/Qwen3-...`、`account/cloudflare/@cf/meta/llama-3.1-8b-instruct`），路由层会保留完整上游模型名。只有「有账号且配置可用」的渠道模型才会进目录；`settings.accounts.enabled=false` 时全部隐藏且请求报错。
- `auto` 是保留的特殊模型：自动选路并降级，不接受附加模型名；`auto` 链不包含账号渠道与扩展渠道，需显式选择对应 `account/...` 模型。

## 账号渠道说明

- **两种模式**（宿主里 channel-pack 只能有一个实例：provider 注册、RPC 路径 `/api/channel-pack`、网关端口 8326、状态文件 `~/.dsh/channel-pack/state.json` 都不能重复占用）：
  - `shared`：启动后最多等 8 秒，若宿主已有账号渠道 provider（如 上游客户端 已注册）或已存在 `accountPool` 服务 → 不挂载 pack，复用宿主 provider 与账号池。账号的登录/启停/测试等管理操作走宿主 `connection.rpc` 的 `/api` `channel-pack` 方法（与 上游客户端 完全同一条通道）。
  - `embedded`：宽限期后仍没有任何账号渠道 → 动态 `import('../vendor/channel-pack/pack.js')` 并 `pack.apply(scoped, { disableOpencode: true })`（与 上游客户端 相同挂载方式）。内置 `pack.js` / `qoder-auth-wasm.wasm` / `LICENSE` / `NOTICE.md` 来自 第三方组件 3.1.2（`pack.js` 中 3 处常量字面量做了运行时等价编码）；它只导入 4 个宿主模块（`@deepseek-ai/cordis`、`dsh-credentials`、`dsh-llm`、`schemastery`，均已写入本包 `peerDependencies`），按 DSH 的 profile 模块解析（`@deepseek-ai/dsh-app-boot` 的 profile-resolution 会把插件对 `@deepseek-ai/*` 的导入路由到宿主安装包）可正常加载：已用「仅映射宿主安装包」的 Node 加载器实测 `pack.js` 成功求值并导出 `apply` 与 `inject: ['credentials','commands','llm']`（与本插件注入清单一致）。本机装有 上游客户端 必走 shared，**无 上游客户端 的干净 DSH 里尚未实机验收**。
  - 其它状态：`pending`（启动中）、`failed`（挂载失败，附错误信息）、`unavailable`（宿主缺 llm 服务）。
- **宿主连接 `connection`（0.3.1 修复）**：DSH 客户端由 `@deepseek-ai/dsh-client-connection` 在插件上下文里 `ctx.provide('connection', handle)` 提供 `connection` 服务（`handle.rpc.call(path, service, payload, signal)`）。宿主渲染 `settings.section` 插槽时**不会**在渲染 props 里放插件 `ctx`，所以插件在 `apply(ctx)` 里把插件上下文显式传给 `FreeModelHubPanel`（`props => h(FreeModelHubPanel, { ...props, ctx })`，与 第三方组件 写法一致）。面板内 `useChannelRpc` 从 `ctx.connection` 或 `ctx.get('connection')` 取 transport，并像 上游客户端 一样每 500ms 复查：服务晚到（登录/重连完成）或 transport 被替换时自动重渲染并重新加载数据。`connection.rpc.call('/api', 'channel-pack', { method, payload }, signal)` 的结果兼容 `{ok:true,value}`（解包 `value`）、`{ok:false,error:{code,message}}`（抛错）与直接返回原始值三种形态；超时默认 60 秒（AbortController，超时报「channel-pack 调用超时」）。
- **目录刷新**：账号/模型/登录变化后 channel-pack 会发 `llm/adapters-updated` 事件，插件防抖 120ms 重读各渠道模型清单与账号数；`/status` 读取前若缓存超过约 1.2 秒会先刷新；也可在面板点「刷新账号状态」或调用 `POST /api/free-model-hub/accounts/refresh`。
- **面板（设置 → FreeModel Hub → 账号渠道；0.3.0 起，0.3.1 起在真实宿主可用）**：
  - 顶部：运行模式徽标（共享宿主账号渠道 / 内置账号渠道 / 启动中 / 启动失败）、已发现模型数、**账号渠道模型总开关**（写 `settings.accounts.enabled`）、**「一键签到」**（对所有已登录且支持每日领取的渠道依次 `credits.claimAll`，汇总成功/今日已领/失败数量并刷新余额与签到状态）与「刷新账号状态」（会同时刷新渠道状态、渠道顺序、全局配置、Token 账本与各渠道积分余额）。
  - 渠道卡片（按 `provider.getOrder` 排序，可用标题栏 `↑`/`↓` 调整，写 `provider.setOrder`）：名称、所属公司、登录方式提示、账号计数徽标（如 `账号 1/1 启用` 或「未登录」「通道已关闭」）、模型数与已关闭模型数、待完成登录数、**积分汇总**（打开页面自动加载，90 秒兜底轮询：`剩余积分 / 剩余 Token / 剩余余额（USD） <合计>`；Gemini 配额显示 `剩余配额 已查询 N 个账号`；查询中 `…`、无数据 `—`；失败显示「余额查询失败：原因」+「重试」；部分账号失败显示「N 个账号未能查询余额，请展开账号查看原因并重试。」；非配额渠道带「显示完整余额 / 简短显示」切换，偏好记在浏览器 `localStorage`）。按钮：「添加账号」「账号 / 模型」「领取每日积分」（完成后强制刷新该渠道余额与签到状态）、渠道开关；第二行是「全部重置限流」（`account.resetAll`）与「重测全部」（`account.retestAll`，含停用账号）；TRAE 卡片另有「TRAE 超长上下文（maxContext）」开关（`model.getMaxContext/setMaxContext`，被环境变量 `DSH_TRAE_MAX_MODE` 覆盖时只读）；Loomy 卡片另有「Loomy 永久锁」（`credits.permanentLock {provider:'loomy', locked}`，仅 Loomy 支持）。
  - 登录盒：显示已打开的登录链接（可复制、可再点「打开登录页」），Gemini 额外提供「粘贴回调链接」输入框并提交；**Loomy 额外提供「改用短信验证码登录」**（在 `account.create` 生成的 pending 账号上调用 `login.sendSms {provider:'loomy', accountId, phone}` 发送验证码，再 `login.submitSms {provider:'loomy', accountId, code}` 提交；`done:true` 即视为登录成功并刷新列表，`done:false` 展示 `error`）；每 2.5 秒轮询一次登录结果，最长 6 分钟，成功自动展开该渠道并刷新列表；可「重新发起登录 / 取消登录」。ZCode 卡片提供 `bigmodel（智谱开放平台）` / `zai（Z.ai 国际版）` 站点选择。
  - 展开区 · 账号行：昵称、id、启用/停用徽标、可续期、已过期/即将过期、**实时余额徽标**（`剩余积分/剩余 Token/剩余余额（USD）/剩余配额 读数`；配额按套餐百分比，积分/Token 默认 K/M 缩写并随「显示完整余额」切换，Cline 显示美元格式，鼠标悬停可看各积分包剩余/总量/到期；失败显示「余额查询失败：原因」或「未返回余额数据」）与**「今日已领 N」徽标**（`credits.status` 返回 `todayCheckedIn=true` 且有 `todayCredit` 时显示）；按钮 `↑`/`↓`（`account.reorder`，多账号时显示）、启用开关、刷新、测试、**重置限流**（`account.reset {accountId}`）与**重测限流**（`account.retest {accountId}`，只重测仍受限的模型并返回清除/仍受限数量）、删除（带确认）；Loomy / Raccoon 额外有「新手任务」按钮（展开后调 `onboarding.status` 显示各任务完成情况与已得/总积分，点「领取新手奖励」调 `onboarding.claim`，一次性写操作）；Cline 额外有「请求记录」按钮（`cline.requestLog {provider:'cline', accountId, limit:20}`，表格展示时间/模型/上游/输入/输出/耗时/首字延迟或错误）。
  - 展开区 · 积分工具行：`签到状态`（`credits.status {provider}`，仅 lobsterai/trae/cline/loomy/minimax 支持，其他渠道会报 bad-request 故按钮不显示）、`查询积分余额`（`credits.balances {provider, force:true}`，展示合计、即将过期、账号等级、各积分包剩余/总量/单位/到期时间）、**`刷新余额`**（强制刷新该渠道实时余额与签到状态，用于卡片/账号行徽标）、`用量徽标`（`usage.badge {provider, force:true}`，按渠道返回启用账号的余额行，另显示统计窗口与未含的停用账号数）、Cline 专属的 `Cline 订阅额度`（`cline.quota {provider:'cline'}`，展示各窗口已用百分比与重置时间）。
  - 展开区 · 模型区：头部有「全部启用 / 全部关闭」（`model.setAllDisabled`）、「恢复全部失效」（`model.clearDead {provider}`）；模型分为「免费模型（isFree）」与「其它模型」两组，每组带「全开 / 全关」（`model.setDisabledMany {provider, modelIds, disabled}`，只对未失效模型生效）；单模型行显示名称、已失效（删除线）、免费徽标、完整模型 ID `account/<渠道>/<模型>`、启用/禁用开关；已失效模型不可切换，改为显示「恢复显示」按钮（`model.clearDead {provider, modelId}`）。
  - 底部全局卡片：
    - **积分自动化与用量徽标**：每日自动签到开关（读写 `usage.autoCheckin {enabled}`，开启后立刻尝试跑一轮）、运行状态摘要（今日是否已运行 / 上次运行时间与结果 / 各渠道结果 chips / 运行中）、「忽略提示」（`usage.autoCheckin {dismiss:true}`）、用量徽标偏好下拉（`auto / subscription / credits`，读写 `usage.badgePreference`）。
    - **channel-pack 本机 OpenAI 网关（独立端口）**：展示运行状态、监听地址、已挂出模型数与来源、明文 API Key（默认打码只露尾 4 位，可显示/隐藏、复制，不进文档/日志），可开关（`gateway.getEnabled / setEnabled`）；被环境变量 `DSH_OPENAI_GATEWAY_ENABLED` 禁用时只读提示。该网关与 FreeModel Hub 自己的 18999 网关相互独立。
    - **Token 用量账本**：`usage.tokenLedger {limit:200}` + `usage.tokenLedgerHistory {sinceDays:7}`，展示实时汇总（请求/输入/输出/推理/缓存读/错误/平均首字/平均 TPS）、按模型 Top 8、最近 7 天日聚合；实时账本存内存（宿主重启清空），日聚合落盘约保留 90 天。
    - **账号备份（导出 / 导入）**：`backup.export` 生成明文 JSON 并触发浏览器下载 `fmh-channels-YYYY-MM-DD.json`（含各渠道账号与登录凭据，无浏览器侧加密）；`backup.import {payload}` 前用 `window.confirm` 二次确认，导入后提示 accountsImported / credentialsImported / expiredAccounts / missingCredentials / skipped；`backup.status` 展示当前账号数与无有效期账号数。**注意：备份文件是明文凭据，切勿上传或外传。**
- **每日积分与一键签到**：每卡「领取每日积分」与页头「一键签到」均调用 `credits.claimAll {provider}`；结果按 channel-pack 的 `outcome.kind` 汇总为「成功 N 个（+X 积分） · 已领过 M 个 · 失败 K 个」的提示。页头「一键签到」按 `CHANNEL_CREDITS` 能力表筛选支持 `claim` 且已登录账号的渠道（LobsterAI / Qoder / Qoder 中国版 / TRAE / Loomy / MiniMax / ZCode）依次领取，汇总「一键签到完成（完成渠道数/总渠道数）：成功领取 N 个（+X 积分），今日已领 M 个，失败 K 个」，随后强制刷新这些渠道的余额与签到状态。积分/余额显示对齐 上游客户端 `CHANNEL_CREDITS`：`claim`（每日领取）、`status`（签到状态）、`unit: 'dollars'`（Cline 美元）、`unit: 'quota'`（Gemini 套餐百分比）。
- **共享数据**：`%USERPROFILE%\.dsh\channel-pack\state.json`（账号元数据、禁用模型、渠道开关、渠道顺序等，与 上游客户端 共用）和 DSH credentials 凭据库（真正凭据，按 `credentialRef` 索引）。**这两处不属于 FreeModel Hub 数据目录，也不随项目迁移。**

## 扩展渠道说明（0.4.0，每日签到 / 免费 API）

扩展渠道来自对 `https://aishenqi.net/free-tokens/#daily` 的逐条核实：仅加入活动仍有效且能接入 DSH 的渠道，0.6.3 移除登录不稳定的豆包与商汤小浣熊后保留 5 个，0.8.0 新增可萌中转站后共 6 个（`modelscope`、`cloudflare`、`meoo`、`workbuddy`、`lingxi`、`kemeng`）。可萌中转站来自用户另行提供的四站核查（2026-12-31）：快跑 API 无签到、幻城网安需小程序答题换兑换码、COCO API 需充值解锁签到，四站中仅可萌有免费每日签到但被 Turnstile 强制校验，故只做半自动入口。运行时由 `src/extended-providers.js`（元数据）、`src/extended-adapters.js`（ModelScope / Cloudflare 原生适配器）、`src/extended-accounts.js`（账号状态、凭据、余额、登录、签到、模型路由、本地 shim）组成；适配器与登录/shim 代码在 `vendor/model-gateway/`。**不依赖宿主 `connection` 服务与 channel-pack**，因此与其他插件无关，也不会出现「未获取到宿主 connection 服务」导致无法添加账号的问题。

| 渠道 | ID | 接入 | 余额 / 每日额度 | 签到能力 | 模型来源 |
| --- | --- | --- | --- | --- | --- |
| 魔搭 ModelScope | `modelscope` | 访问令牌（`/my/myaccesstoken`）；需邮箱验证 + 绑定实名阿里云账号 | 每日登录 200 魔粒（绑阿里云 +50），24 小时有效；读取 `/openapi/v1/magicubes/balance` 实时显示可用 / 总魔粒 | 「一键签到」：查今日魔粒流水，未签则调用登录接口触发发放并刷新余额，已签显示今日已领 | `GET /v1/models`，过滤 `:auto` / `mini|lite|tiny|small` / 显式 ≤200B / embedding，真实目录 24 个 |
| Cloudflare Workers AI | `cloudflare` | Account ID + API Token（Workers AI 权限） | 免费计划每日 10,000 Neurons（UTC 00:00 / 北京 08:00 重置）；显示 `10K Neurons / 日` | 自动重置，无需签到 | `GET /accounts/{id}/ai/models/search?task=Text Generation`，过滤付费前沿模型（kimi-k2.6 / glm-5.2 / glm-5.3 / deepseek-v4）及非对话模型；失败回退 4 个稳定免费模型 |
| 秒悟 Meoo | `meoo` | 浏览器 OAuth 登录 或 `meoo_ak_...` API Key | Free 每日首次登录 500 积分（Lite 1000 / Pro 1500 / Max 2000）；读取积分余额 | 「检查到账」查询今日登录赠送是否到账 | 通过 Meoo 控制接口解析 `serviceAk` 后用 OpenAI 兼容网关端点；模型目录来自账号可用模型 |
| WorkBuddy | `workbuddy` | 浏览器登录，或启动时自动导入本机 WorkBuddy 桌面客户端凭据 | 每日签到领积分（以实际账号为准）；读取积分余额 | 自动签到 | 账号可用模型目录，模型名带积分倍率（如 `x0.11`）；经本地 shim 转发 |
| WPS 灵犀 | `lingxi` | 浏览器登录（微信 / 手机号；自动拉起本机 Chrome/Edge 调试端口读取登录态） | 每日签到 100 智点（连续签到加码）；读取智点余额 | 自动签到 | 账号模型目录（含优惠倍率等元数据）；经本地 shim 转发 |

- **状态文件**：`%USERPROFILE%\.dsh\free-model-hub\extended-accounts.json`（可用 `FREE_MODEL_HUB_HOME` 覆盖目录）；当前状态版本 `v4`（0.6.3 迁移清理已移除的豆包 / 商汤小浣熊），包含账号、凭据、模型缓存、余额、最近签到结果；落盘时收紧文件权限。首次启动会尝试导入本机 WorkBuddy 桌面凭据（若存在）。
- **账号 / 模型路由**：每个渠道可保存多个账号并指定「当前账号」；每个渠道有独立开关（关闭后模型从目录与网关隐藏）；扩展 `rows()` 会合并进账号渠道目录缓存，因此 `/v1/models`、`/status` 与本地网关聊天仍能看到 `account/<扩展>/<model>` 兼容别名；`account-chat.js` 检测到扩展渠道时直接委托 `extended.stream/collect`。**0.4.4 起 DSH 里的扩展渠道各自作为独立 provider 出现**（`src/extended-adapter.js`；0.6.3 当前 5 个，0.8.0 增 `可萌中转站 (api456)` 共 6 个：`魔搭 ModelScope (阿里)` / `秒悟 Meoo (阿里)` / `WorkBuddy (腾讯)` / `WPS 灵犀 (金山办公)` / `Cloudflare Workers AI (Cloudflare)`），模型 ID 用渠道原始 ID、模型名不带平台前缀；`free-model-hub` provider 只保留免费线路 / `auto` / BYOK，不再把 `account/*` 模型平铺进来。模型目录变化时 `llm/models-updated` 会分别通知 `free-model-hub` 与各扩展 provider；0.4.3 起 Meoo 目录只保留当前账号网关 `/models` 实际支持的模型，扩展渠道流式请求在首字节前对瞬时过载/限流自动重试最多 2 次。
- **余额读取**：0.6.3 起 ModelScope 读取真实魔粒余额并在卡片显示可用 / 总魔粒（`/openapi/v1/magicubes/balance`，Cookie `m_session_id=<apiKey>`）；Meoo / WorkBuddy / Lingxi 查询实时余额；Cloudflare 无公开余额接口，显示 `10K Neurons / 日` 说明；读取失败的账号显示原因，不阻断模型列表。
- **模型信息**：扩展模型统一设置 `contextWindow >= 131072`、`maxTokens >= 4096`，避免 DSH `compaction-basic` 预留 4096 completion + 65536 headroom 后无压力预算；模型行显示上下文、视觉、计费方式（如 `魔粒计费` / `免费额度内` / `积分计费` 或来源倍率）与完整模型 ID。ModelScope / Cloudflare 没有官方倍率数据，因此不显示倍率。
- **签到与到账**：页头「一键签到」同时调用共享渠道 `credits.claimAll` 与扩展渠道 `/extended/checkin`（Meoo 检查到账、WorkBuddy / 灵犀自动签到、**ModelScope 0.6.3 直接触发每日登录发放并刷新魔粒余额**，Cloudflare 自动重置）。扩展渠道**暂未接入**底部全局卡片的 legacy「每日自动签到」定时器（`usage.autoCheckin` 只覆盖 channel-pack 共享渠道）。
- **登录**：浏览器登录使用本机 Chrome / Edge / Chromium（`resolveBrowser()`，Windows / macOS 均支持；可用环境变量如 `DSH_LINGXI_BROWSER` 指定路径）；前端登录轮询 1.6 秒/次、最长 6 分钟，等待时显示登录链接、复制/打开与取消；登录成功后写入账号并自动刷新模型目录。0.6.3 已移除不支持稳定登录的豆包与商汤小浣熊扩展渠道；Meoo 登录页需用户在浏览器打开并确认（UI 有提示）。
- **未加入**：腾讯 ima（仅客户端算力，无接入方式）、fal FLUX 3 Max（仅视频，不适用文本聊天）、Qoder 国际版 Qoduck（官方活动已结束）、Qoder CN（2026-11-19 起免费体验用户不可领取 100 Credits）以及已有渠道（MiniMax Code、TRAE）不重复添加；豆包、商汤小浣熊因登录/可用性不稳定已在 0.6.3 移除。
- **真实凭据验证状态**：ModelScope 与 Meoo 已用用户真实账号验证模型目录、流式调用；0.6.3 本机真实 ModelScope 账号验证了余额接口（300 魔粒）和签到接口（今日已签到，已领 250 魔粒）；WorkBuddy / 灵犀 / Cloudflare 的登录 / 余额 / 签到 / 对话仍以 mock 上游与 UI 冒烟为主，需用户登录或提供凭据后验收。

## 省 Token（0.5.0，完整内置）

按 第三方组件 2.9.0的 SaverPage 外观与功能复刻，在设置页新增 **省 Token** 标签页，所有项在请求离开本机之前生效：

| 功能 | 说明 |
| --- | --- |
| 总开关「启用 Token 压缩」 | 关闭后所有压缩、提示词注入与本地应答立即停止，请求按原样发出；下面的设置保留。页头胶囊显示「已启用 / 已停用」 |
| 节省统计 | 压缩前 / 压缩后 / 节省字节（B）、压缩块数、统计调用、提示词注入；带节省比例进度条（60ms 入场动画）与「统计口径 · …」摘要；持久化到 `stats.json` 的 `savings`，只写入本机 |
| 提示词压缩 | Caveman 7 档（关闭 / 轻 / 全 / 极 / 文言·轻 / 文言 / 文言·极）与 Ponytail 4 档（关闭 / 轻 / 全 / 极），默认关闭；在系统提示里追加 `<!-- fmh-token-saver -->` 标记包裹的写作指令，重复应用不重复注入；界面带「会改变助手的说话方式且留在对话记录里，默认关闭」警告 |
| RTK 工具输出压缩 | 压缩 git diff / status / log、grep、find、ls / tree、构建日志、带行号的文件转储、重复日志行；报错的工具结果原样保留、小体积不碰、仅当新文本更小且非空才替换（压缩结果永远不会比原文更大） |
| 本地应答 | 额度探测（单条 user 消息含 `quota` 且 `max_tokens=1` → `Quota check passed.`）、命令前缀、会话标题、建议模式、文件路径提取；命中时直接本机返回，不产生上游请求；有总开关与 5 个独立子开关 |

- **管理 API**：`GET /api/free-model-hub/token-saver` 返回 `{enabled,rtk,prompts:{caveman,ponytail},cavemanLevels,ponytailLevels,savings}`；`POST` 返回 `{ok:true,tokenSaver}`（非法档位 400，错误文案同 上游客户端）；`GET /api/free-model-hub/local-optimize` 返回 `{enabled,quota,prefix,title,suggestion,filepath}`；`POST` 返回 `{ok:true,localOptimize}`。
- **生效路径**：免费线路 / `auto` / BYOK 的进程内 adapter 与本地 18999 网关都在 `dispatchOnce` 统一处理；扩展渠道在 `extended-accounts.js#stream()` 构造上游 payload 后处理；DSH 共享账号渠道在 `account-chat.js#buildOptions` 克隆消息后处理。本地应答在进入上游前短路返回。
- **归属**：`src/token-saver.js`、`src/local-optimize.js` 基于第三方 MIT 组件（MIT），RTK 部分来自 `rtk-ai/rtk`（Apache-2.0，文件头保留声明）；见 `vendor/opencode-client/LICENSE` 与 `NOTICE.md`。

## 免费线路说明

四条线路全部免密（无需 API Key），默认全部开启；在设置页「免费线路」可逐条开关、查看状态/模型数、修改 Base URL。所有免费线路均只保留 ≥100B 或未标注参数量的聊天模型（<100B 与非聊天模型过滤，见 `src/free-model-filter.js`）；每轮刷新目录失败时保留已过滤的静态兜底模型（Free.ai / Pollinations 当前兜底为空），状态栏会记录错误信息。

- **OpenCode 免费**（`https://opencode.ai/inference/openai/v1/chat/completions`，模型 ID 前缀 `opencode/`）：免密直连车道（官方系统提示词 + 工具名映射 + v2 客户端指纹）；过滤后保留 7 个 ≥100B 或未标注规模聊天模型（`deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free`、`hy4-flash-free`、`muse-ember-1.1-free`）；按出口 IP 有免费额度，429 `FreeUsageLimitError` 时冷却并降级。
- **Kilo AI Gateway**（`https://ai-gateway.kilo.ai/api/v1`，模型 ID 前缀 `kilo/`）：免密，仅暴露 listing 中 `isFree === true` 且通过 ≥100B / 聊天过滤的 7 个模型（`kilo-auto/free`、`prime-intellect/intellect-4:free` 284B、`particle-ai/particle-1:free`、`nvidia/nemotron-3.5-super-vl:free` 120B、`openrouter/free`、`reflection/beam-contributor`、`stealth/glyph-cluster`）；约 100 次/小时/IP；实测流式与非流式正常、工具调用正常。请求需带 `user-agent: reference-impl`、`http-referer: https://kilo.ai/`、`x-title: FreeModel Hub`。
- **Free.ai**（`https://api.free.ai/v1`，模型 ID 前缀 `freeai/`）：上游当前 14 个条目全部为 `Qwen4 35B` / `Qwen4 35B Thinking`（35B < 100B），按规则过滤后模型数为 0；线路保持开启但不再展示模型，`auto` 自动跳过。
- **Pollinations**（`https://text.pollinations.ai`，模型 ID 前缀 `pollinations/`）：上游当前仅 `openai-fast` 及别名（`openai` / `gpt-oss` / `gpt-oss-20b` / `ovh-reasoning`），描述为 Nemotron 3.5 Lightning 30B，按规则过滤后模型数为 0；上游非流式策略与 JSON→SSE 兼容保留。
- 注：OVHcloud 因匿名提示词上限 1000 字符在 0.6.1 已移除。

## BYOK 配置说明

在设置页「自定义模型」里新增服务（按源码设计，真实 UI 行为尚未人工验收）：填写名称、Base URL（到 `/v1` 级别，如 `https://api.deepseek.com/v1`）、API Key（可选，界面上打码且 API 不回传明文）、模型列表（留空则自动探测 `GET /models`）。保存后可「测试连接」，支持启用/禁用、编辑、删除。模型 ID 形如 `byok/<providerId>/<model>`。真实的第三方 BYOK 服务尚未端到端实测，仅通过隔离 mock 验证。

## 环境要求

- Windows 版 DeepSeek Harness 0.3.0-rc.4 及更高版本（桌面版；0.4.0-rc.1 实测），已启用 webServer。
- 无额外运行时依赖；数据目录首次启动自动创建于 `%USERPROFILE%\.dsh\free-model-hub\`。
- 账号渠道：`shared` 模式需宿主已安装带 channel-pack 的插件（如 第三方组件 3.x）且客户端能取到宿主 `connection` 服务；`embedded` 模式中 pack 依赖宿主能解析 `@deepseek-ai/*` 模块（与上游同法）。扩展渠道（0.4.0）由插件自有运行时提供，不依赖宿主 `connection` 与 channel-pack；需要本机有 Chrome / Edge / Chromium 才能使用浏览器登录渠道（ModelScope / Cloudflare 使用 API Key 不需要浏览器）。

## 设置页分区

「FreeModel Hub」控制台按标签页组织（按源码设计，见 `client.js`，真实桌面渲染尚未人工验收）：**概览**（统计卡、网关卡片含密钥显示/隐藏/复制与 curl 示例、模型列表、「刷新模型目录」）、**免费线路**（OpenCode 免费 / Kilo / Free.ai / Pollinations 开关、地址、状态与模型数，自动降级顺序 Kilo → OpenCode 免费 → Free.ai → Pollinations）、**账号渠道**（共享账号渠道 + 下方「每日签到 / 免费 API 渠道」扩展区块，见上文）、**省 Token**（0.5.0 新增：Token 压缩总开关、节省统计、提示词压缩 Caveman / Ponytail 档位、RTK 工具输出压缩、五类本地应答开关）、**自定义模型**（BYOK 增删改查与测试）、**用量统计**（汇总、按模型表格、近 30 天柱状图与最近请求）、**设置**（网关总开关、端口、线路与账号渠道相关选项、插件版本与关于）。所有标签页底部常驻反馈入口（`mailto:592926391@qq.com`，0.4.5 起）。

## 管理 API 简表

全部挂载在 DSH webServer 的 `/api/free-model-hub/*`，需 Cookie 鉴权（浏览器同源自动携带）：

| 端点 | 说明 |
| --- | --- |
| `GET /api/free-model-hub/status` | 网关、线路、模型元数据（`models`）与账号渠道视图（`accounts`：mode/error/updatedAt/modelCount/10 个 provider 行；`accountsEnabled`）；读取前会先让账号渠道目录保鲜（≤1.5s） |
| `GET/PUT /api/free-model-hub/settings` | 读取/保存设置（0.2.0 起支持 `accounts.enabled`；0.6.1 起 `lanes` 为 `opencode`/`kilo`/`freeai`/`pollinations` 并含 `lanesRev: 3`） |
| `POST /api/free-model-hub/refresh` | 刷新免费线路目录缓存；末尾会顺带触发账号渠道刷新（失败静默） |
| `POST /api/free-model-hub/accounts/refresh` | 立即刷新账号渠道目录与账号统计，返回最新 `status` |
| `GET /api/free-model-hub/extended/state` | 6 个扩展渠道状态：providers（元数据、账号、余额、模型、开关）、counts |
| `POST /api/free-model-hub/extended/refresh` | 刷新扩展渠道（可传 `provider` 仅刷新单个），返回最新 `state` |
| `POST /api/free-model-hub/extended/credentials` | 保存 API Key / Account ID 凭据（先 probe + listModels 验证，失败返回 400） |
| `POST /api/free-model-hub/extended/login/start` · `login/poll` | 启动浏览器登录会话 / 轮询登录结果（`{done:false}` 或 `{done:true,success,provider,account,state}` / `{done:true,error}`） |
| `POST /api/free-model-hub/extended/checkin` · `checkin-all` | 单个渠道检查到账 / 一键签到；返回 `{result}` 或 `{results}` 与最新 `state` |
| `POST /api/free-model-hub/extended/account/remove` · `account/setActive` | 移除账号 / 设为当前账号，返回最新 `state` |
| `POST /api/free-model-hub/extended/provider` | 开启/关闭扩展渠道（`{provider, enabled}`），返回最新 `state` |
| `GET/POST /api/free-model-hub/token-saver` | 0.5.0：读取/保存省 Token 设置（`enabled`、`rtk`、`prompts.caveman`、`prompts.ponytail`）；GET 附带 `savings` 统计；非法档位返回 400 |
| `GET/POST /api/free-model-hub/local-optimize` | 0.5.0：读取/保存五类本地应答开关（`enabled`、`quota`、`prefix`、`title`、`suggestion`、`filepath`） |
| `GET /api/free-model-hub/stats` | 用量统计 |
| `GET/POST /api/free-model-hub/providers` · `PUT/DELETE .../providers/:id` | BYOK 服务 CRUD |
| `POST /api/free-model-hub/providers/:id/test` | 测试连接 |
| `GET /api/free-model-hub/icon` | 插件图标 |

账号的登录、启停、删除、测试、每日积分、模型禁用等**不经过 FreeModel Hub 的管理 API**，而是由前端经宿主 `connection.rpc` 调 channel-pack 的 `/api/channel-pack` 方法（0.3.1 起从插件上下文读取 `connection`，见上文「宿主连接」）。0.3.0 起面板实际用到的方法：

| 分组 | 方法 |
| --- | --- |
| 渠道 | `provider.status`、`provider.setEnabled`、`provider.getOrder`、`provider.setOrder` |
| 账号与登录 | `account.list`、`account.create`、`login.poll`、`login.sendSms`、`login.submitSms`、`account.completeLogin`、`account.update`、`account.delete`、`account.reorder`、`account.refresh`、`account.test`、`account.reset`、`account.resetAll`、`account.retest`、`account.retestAll` |
| 模型 | `model.list`、`model.setDisabled`、`model.setDisabledMany`、`model.setAllDisabled`、`model.clearDead`、`model.getMaxContext`、`model.setMaxContext` |
| 积分 / 余额 | `credits.claimAll`、`credits.status`、`credits.balances`、`credits.permanentLock`、`usage.badge`、`usage.badgePreference` |
| 自动化 / 账本 | `usage.autoCheckin`、`usage.tokenLedger`、`usage.tokenLedgerHistory` |
| 专属功能 | `onboarding.status`、`onboarding.claim`（loomy / raccoon）、`cline.quota`、`cline.requestLog`（cline）、`gateway.getEnabled`、`gateway.setEnabled` |
| 备份 | `backup.export`、`backup.import`、`backup.status` |

完整方法列表与入参语义见 `vendor/channel-pack/pack.js` 的 `handleMethod`；未暴露的 `opencode.*`（pack 禁用）与 `captcha.*`（上游客户端 桌面端客户端载体通道）见「已知限制」。0.4.0 起扩展渠道的登录、保存凭据、签到、启停、账号管理走上表的 `/api/free-model-hub/extended/*` 直连管理 API，不经过宿主 `connection.rpc`。

## 数据存储位置

FreeModel Hub 自己的数据在 `%USERPROFILE%\.dsh\free-model-hub\`（受 `DSH_HOME` 环境变量影响）：

- `settings.json` —— 设置与 BYOK Key（0.2.0 起含 `accounts.enabled`；0.6.1 起含 4 条免费线路 `opencode/kilo/freeai/pollinations` 与 `lanesRev: 3`；0.5.0 起含 `tokenSaver` 与 `localOptimize`；仅本机，勿外传）
- `stats.json` —— 用量统计（账号渠道线路记为 `account:<渠道>`；0.5.0 起含 `savings` 省 Token 统计）
- `catalog.json` —— 免费线路目录缓存
- `extended-accounts.json` —— 6 个扩展渠道的账号、凭据、模型目录、余额与最近签到结果（**含凭据，仅本机，勿外传**；0.6.3 起状态版本 `v4`）

账号渠道的共享状态：`%USERPROFILE%\.dsh\channel-pack\state.json`（与 上游客户端 共用）及 DSH credentials 凭据库。扩展渠道**不写** channel-pack 状态。

## 常见问题

- **遇到 429 / 免费线路失败**：先核对失败原因——Kilo 429 表示该 IP 约 100 次/小时额度用尽或瞬时繁忙；OpenCode 429 `FreeUsageLimitError` 表示该出口 IP 的匿名免费额度用尽（与上游免费额度同源，无法在本地绕过），插件冷却该线路后自动降级。0.6.8 起免费线路只保留 ≥100B 或未标注参数量聊天模型，Free.ai（全部 35B）与 Pollinations（30B）过滤为空，`auto` 实际只在 Kilo → OpenCode 间降级，两条都限流时如实返回汇总错误；可稍后重试，或在设置里关闭某条线路后固定用另一条。
- **账号渠道里看不到模型**：确认该渠道已登录且「启用账号数 > 0」、渠道开关未被关闭、账号渠道总开关打开；点「刷新账号状态」或重新打开面板。面板显示「未获取到宿主 connection 服务」时，说明宿主当前没有向插件提供 `connection` 服务（例如 DSH 未登录/仍在连接，或宿主版本改动）：0.3.1 起面板每 0.5 秒自动重试，服务就绪后会自动恢复，无需重开页面；若长时间不恢复，先确认 DSH 本身能正常联网/登录，再重新打开设置页（模型调用始终不受影响）。
- **账号渠道请求报 403「当前请求无权访问模型服务」之类**：是上游账号权限/额度问题（本机实测 raccoon 渠道即如此），错误会原样透传，不是插件故障；换渠道或换账号再试。
- **账号渠道报「账号渠道已关闭」/模型列表里没有 `account/*`**：设置里把「账号渠道模型总开关」打开了，或检查 `settings.json` 的 `accounts.enabled` 是否为 `true`。
- **登录没有弹出窗口 / 登录超时**：点登录盒里的「打开登录页」或复制链接到浏览器手动完成；Gemini 必须把浏览器地址栏里的回调链接粘回面板提交；**Loomy 可点「改用短信验证码登录」**，填手机号收验证码后提交即可（仍需先用「添加账号」创建登录会话）；超时后点「重新发起登录」。
- **channel-pack 网关和 FreeModel Hub 网关是同一个吗？** 不是。FreeModel Hub 自己的聚合网关默认 `127.0.0.1:18999/v1`（在「设置」页）；「账号渠道」页底部展示的是 channel-pack 自带的本机 OpenAI 网关（独立端口，与 第三方组件 同一条通道，默认 8326 但以页面显示地址为准），两者互不影响。
- **账号备份文件安全吗？** 不安全级别等同于密码：导出的是**明文 JSON**（包含账号元数据与登录凭据），只用于本机迁移/恢复；导入会覆盖当前账号池并弹窗二次确认。备份文件不要上传网盘或发给他人。
- **18999 端口被占用**：在设置里改网关端口并保存（立即重启监听）；或先结束占用进程。
- **网关 Key 丢了**：面板可从 `settings.json` 所在数据目录重新查看（面板支持显示/隐藏）；当前版本没有「重新生成」按钮/接口。
- **扩展渠道（每日签到 / 免费 API）添加不了 / 刷新失败**：扩展渠道不走宿主 `connection`，直接在「账号渠道」页下方区块操作；ModelScope 需要 `myaccesstoken` 页面生成的访问令牌（非 `sk-` Key 也可）并能访问 `https://api-inference.modelscope.cn/v1`；Cloudflare 需要 16–64 位 Account ID 和带 Workers AI 权限的 API Token；浏览器登录失败时检查本机是否安装 Chrome / Edge，并用环境变量（如 `DSH_LINGXI_BROWSER`）指定浏览器路径；签到/领取活动规则由各平台决定，若官方入口显示活动变化以官方为准；豆包与商汤小浣熊扩展渠道因登录不稳定已在 0.6.3 移除；扩展渠道的 model 未出现在模型选择器时确认已保存账号/完成登录且渠道开关打开，并点「刷新」。
- **扩展渠道为什么有些显示「余额 —」**：Cloudflare 没有公开余额查询接口，卡片显示额度说明（`10K Neurons / 日`）；ModelScope 0.6.3 起读取真实魔粒余额；Meoo / WorkBuddy / 灵犀会读取实时余额，失败时显示原因。
- **模型列表为空**：点「刷新目录」重建 `catalog.json`；BYOK 服务留空模型列表时会自动探测 `/models`；账号渠道模型则点「刷新账号状态」，扩展渠道点「刷新」。
- **省 Token 怎么用 / 为什么没有生效**：打开设置页「省 Token」标签页，确认顶部状态为「已启用」且总开关打开；RTK 压缩只对可识别的较大工具输出生效（报错结果与小内容原样保留），提示词压缩默认关闭、需要自行选档位，本地应答只匹配五类固定形态的管家请求；节省统计按本机实际压缩字节计算，没有发生过压缩时显示 0 并提示「还没有可统计的请求」；关闭总开关后所有压缩和本地应答立即停止，但各子项设置会保留。
- **如何更新**：把目标电脑上能访问到的新 `dist\dsh-free-model-hub-<版本>.tgz` 交给插件管理器；先移除本插件的旧 bundle，再安装新包，刷新页面核对面板版本号。**不同电脑必须重新安装**，不能只拷 profile 目录或 `node_modules`。不要只覆盖 tgz 文件而不重装。
- **换电脑 / 拷 U 盘**：拷走整个 `E:\项目\FreeModel Hub`（或源 U 盘上的等价目录），目标电脑用新的绝对路径重装。数据目录、密钥与账号凭据不放进项目，首次运行自动新建，账号需重新登录。详见 [交接文档 HANDOFF.md](HANDOFF.md)。
- **如何卸载**：插件管理里移除插件即可；本机数据目录可手动删除。账号渠道共享状态（`~/.dsh/channel-pack/`）与 上游客户端 共用，若还装着 上游客户端 或想保留账号勿删。

## 素材说明

图标使用用户提供的图片素材（含梗图文字），仅作插件标识，与插件功能无关。`vendor/channel-pack/` 内置的第三方 MIT 组件 内置的 channel-pack（MIT），许可证与声明见 `vendor/channel-pack/LICENSE`、`NOTICE.md`；`vendor/model-gateway/` 复制并适配自 `dsh-connect-model-gateway` 0.16.1（MIT，作者 JackLeo），许可证与修改说明见 `vendor/model-gateway/LICENSE`、`NOTICE.md`；`vendor/opencode-client/client-core.js`（OpenCode 免费车道请求指纹）同样基于第三方 MIT 组件，归属与修改说明见 `vendor/opencode-client/LICENSE`、`NOTICE.md`。5 个当前扩展渠道的平台图标为各平台官方图标的 48×48 内嵌位图 / WorkBuddy 矢量图，仅用于渠道标识（已下线渠道的图标代码不再展示）。

## 已知限制与验收状态（0.7.0）

- **真实验收范围**：
  - 真实适配器验证（0.7.0）：TRAE 绑定账号经 `TraeAdapter` 走 `POST /api/agent/v3/create_agent_task`（3.4.38 版本头、16 工具占位槽位、密封请求体）文本请求返回 `OK` + usage，工具调用 `test_tool` 返回 `tool-calls` 且参数 `{"x":42}` 完整；ModelScope 真实账号 `listModels` 探活后返回 7 个模型（MiniMax-M3、Step-3.5/3.7/5、InternVL3_5-241B、Intern-S1 等被剔除）。0.6.8 免费线路：过滤后实时目录 OpenCode 7 / Kilo 7 / Free.ai 0 / Pollinations 0 + `auto` = 15 条；旧缓存与 `autoChain` 同样跳过 Free.ai / Pollinations；`/health` 200 且不含密钥；免费/BYOK/扩展模型返回 `context_window >= 131072`。
  - 自测：0.7.0 隔离自测确定性 **146/146** 通过（新增 TRAE v3 请求头/16 工具槽位/事件转换 2 条与 ModelScope 探活过滤断言，回归既有全部断言），live 探针 **9/10** 有输出（仅 opencode 上游无输出，非代码失败；exit 0）。
  - 历史真实验收：0.6.3 本地网关 `/v1/models` 共 157 条（45 免费/BYOK + 4 `account/minimax/*` + 108 扩展账号模型：ModelScope 24、Cloudflare 24、Meoo 5、WorkBuddy 39、Lingxi 16），已不再包含 `account/doubao/*` 与 `account/xiaohuanxiong/*`；ModelScope 真实账号过滤后 24 个模型（无 `:auto`、无显式 ≤200B 模型）；**DSH 侧 `free-model-hub` provider 只暴露免费/BYOK/auto 模型**，5 个扩展渠道各自注册为独立 provider 并各自列出原始模型 ID；界面 fake-React 冒烟 0.6.3 **250/250** 通过。
  - `embedded` 模式：代码路径与上游同法（动态 import + `pack.apply`），内置 pack 来自 上游客户端（`pack.js` 中 3 处常量字面量做了运行时等价编码）且模块加载已验证；0.4.3 本机真实 DSH 宿主诊断显示当前 profile 实际运行于 `embedded`；无 上游客户端 的全新干净环境安装仍未人工验收。宿主版本缺少 `@deepseek-ai/*` 解析钩子时会进入 `failed` 并在面板显示错误。
- **扩展渠道边界（0.4.4 / 0.6.3）**：本机已用用户提供的 ModelScope 账号真实同步目录，0.6.2 过滤后为 24 个模型（过滤前 112 个）、Meoo 账号按网关实际支持列表同步 5 个模型；0.6.3 用同一真实账号验证魔粒余额（可用 300 / 总 300）与签到（识别今日已签到，今日已领 250 魔粒）。ModelScope 目录只来自官方 `/v1/models` 列表，个别模型可能因上游未开 provider/魔粒额度返回 400/409/429，属于上游实时状态；ModelScope `/v1/models` 会同时返回基础模型与 `:auto` 路由别名，0.6.2 已删除 `:auto`、`mini/lite/tiny/small` 及名称显式 ≤200B 的模型；未标注参数量的前沿模型保留。Meoo 目录以当前账号网关 `/models` 为权威，不同账号/套餐的可用模型可能不同，官网富目录只补充元数据；扩展渠道流式请求在尚未输出任何内容前对 429/5xx 与过载/限流错误自动重试最多 2 次（1s、2s 递增，优先 `Retry-After`，响应取消立即停止，已输出后不重放），重试用尽给出带已重试次数的中文错误；Meoo 命中「当前仅支持配置模型」会自动后台刷新目录并提示重新选择。其余 WorkBuddy / 灵犀 / Cloudflare 的登录/余额/签到/对话仍以 mock 上游与 UI 冒烟为主，需用户登录后实测。各平台活动规则可能变化：每日额度以官方为准（如 Meoo 的 2000 积分为 Max 档、Free 为 500；ModelScope 魔粒 24 小时有效且需实名阿里云绑定；Cloudflare 付费前沿模型已从免费目录过滤）。扩展渠道暂未纳入 legacy「每日自动签到」定时器（`usage.autoCheckin` 仍只覆盖 channel-pack 共享渠道），仅支持页头「一键签到 / 检查到账」。0.8.0 可萌中转站：每日签到随机领 0.1～0.3 硬币当日有效体验额度（24:00 清零，不动老余额），`POST /api/user/checkin?turnstile=...` 强制 Cloudflare Turnstile，插件不自动签到，只提供「打开可萌签到」手动入口与今日状态 / 余额读取；api456 链路在部分网络下间歇 ECONNRESET，已做网络层多次重试，仍受本机到 Cloudflare 链路质量影响；真实账号登录 / 余额读取待用户在面板登录验证。Cloudflare 无公开余额接口，显示说明而非剩余数字。扩展模型上下文窗口统一按至少 131072 声明（Meoo 带富目录元数据时按上游 240000），不代表上游真实容量。扩展渠道目前只声明文本模态；工具调用支持取决于上游协议（OpenAI 兼容路径会原样传递 tools）。浏览器登录依赖本机 Chrome / Edge / Chromium；若本机浏览器被安全软件拦截或远程调试端口不可用，登录会失败并提示原因。已下线的豆包 / 商汤小浣熊渠道实现仅保留在 `vendor/model-gateway/` 归属代码中，不再注册或出现在 UI。
- **共享模式边界**：`shared` 模式下模型目录与调用完全可用（依赖宿主的渠道 provider 与 `llm.stream`）；账号的全部管理动作（包括 0.3.0 新增的排序/备份/账本/网关等）依赖宿主 `connection.rpc`（0.3.1 起：`apply(ctx)` 插件上下文 → `ctx.connection` / `ctx.get('connection')` → `rpc.call('/api','channel-pack',…)`，每 500ms 复查），若宿主确实不提供该服务面板会显示提示并禁用按钮，模型调用不受影响。旧版 channel-pack 若缺少个别 0.3.0 方法，对应操作会在 toast 中显示错误信息，不影响其他功能。
- **0.3.0 的 上游客户端 功能覆盖**：上游客户端 3.1.2 账号渠道的管理能力已全部在 FMH 面板落地（见上文「账号渠道说明」与 RPC 表）。**未做的两组**：`opencode.*`（addAccount/addAnonymous/setProxy/testProxy/rotateFingerprint，pack 以 `disableOpencode:true` 挂载后被禁用，与 上游客户端 相同）；`captcha.demand/carrierUrl/contribute`（上游客户端 桌面端 `dshDesktop.browser` 驱动的验证码供给通道，上游客户端 3.1.2 客户端本身也没有调用，纯网页面板不适用）。另：早期文档写的「排行榜」经核对在 上游客户端 与 pack 中都不存在，不属于差距。
- **工具调用**：账号渠道桥会把 OpenAI/DSH 工具定义传给宿主 `llm.stream`，并映射 tool-delta；但 channel-pack 本身不支持 `tool_choice` 的 required/named（会被去掉），复杂工具回合是否可用取决于各渠道上游适配器。
- **免费配额波动**：四条线路均为外部免费服务，不承诺永久稳定——Kilo 约 100 次/小时/IP，`kilo-auto/free` 自动路由到当前可用免费模型；OpenCode 免费道路按出口 IP 计算额度，额度用尽返回 `429 FreeUsageLimitError`（与上游免费额度同源），插件冷却并自动降级；0.6.8 起 <100B 小模型与非聊天模型全部过滤（Free.ai 全部 35B、Pollinations 仅 30B Nemotron 3.5 Lightning 当前均过滤为空，`auto` 自动跳过）。上述是外部服务策略，不是本地代码回归；OVHcloud 因匿名提示词上限 1000 字符已移除。
- **TRAE 上游协议变化**：0.7.0 优先走官方 3.4.38 客户端的 `create_agent_task` 任务通道（密封请求格式、版本头与 16 个工具槽位），任务通道 4011 时自动回落 v5 通道（3.4.44），再回落旧 `llm_utils_chat`。若 TRAE 后续升级客户端版本或再次调整协议，可能再次返回 `4011 access_rejected` 或 `500 5900000`；需要按上游新协议再次适配（可关注 `@magpie-community/opencode-trae-auth` 后续版本）。
- **模型元数据**：免费线路与 BYOK 的 `context.contextWindow=131072`（0.3.6 起；此前为 32768 会触发 DSH `compaction-basic` 无压力预算错误）、`defaultMaxTokens=4096`、`reasoning.efforts=low/medium/high` 是保守声明值；账号渠道模型元数据优先取宿主 `llm.resolveModelInfo`，缺失时回退 `contextWindow=131072` / `defaultMaxTokens=4096`。宿主可能自动带 `max_tokens=4096`、`reasoning_effort=medium` 并透传上游，不同上游是否支持有差异。仅声明文本模态，图片请求由宿主投影成文本。
- **宿主契约**：已按宿主实际源码补齐 adapter 方法；请求未添加宿主 `attributionHeaders()` 的用户代理头。宿主升级后需重新核对。
- **BYOK**：仅实现 OpenAI 兼容 chat completions；不代理 Anthropic `/v1/messages`、embeddings、audio；真实第三方服务未在本机实测。
- **模型倍率**（0.3.7）：channel-pack 3.1.2 并不在 `model.list` 中单独返回倍率字段，而是把渠道官方目录倍率拼进模型 `name`（LobsterAI / Loomy / Raccoon：`模型 · xN`；TRAE / Raccoon 折扣：`模型 · x原价→x现价` 或 `模型 · x原价→免费`；Qoder 静态快照：`模型 · 快照 xN（日期，仅供参考）`；Cline / Raccoon：`模型 · 免费`）。面板解析这些后缀显示为独立徽标并定位到模型名；官方目录未下发倍率的渠道（MiniMax Code、ZCode、Gemini 等）显示 `倍率未知`，不猜测、不补静态价格表；倍率仅供参考，实际扣费以各渠道官方为准。Qoder 静态快照日期来自 `model.list` 的 `catalog.snapshotDate`（缺失时按 上游客户端 回退 `qoder: 2026-09-21` / `qodercn: 2026-09-27`）。
- **安装**：**只需装一个 tgz / 市场一键装，零额外依赖**——`package.json` 无 `dependencies`，不要求用户另装 Node.js、pnpm、第三方组件、channel-pack 或 `dsh-connect-model-gateway`（channel-pack、wasm 与 `vendor/model-gateway` 扩展渠道适配器/本地 shim 均已打进包，无 上游客户端 自动 embedded 模式）；`peerDependencies` 是 DSH 宿主自带的 4 个 `@deepseek-ai/*` 内置包声明，由宿主解析，不会额外下载。插件管理器 `install_bundle` / 插件市场仍是给他人使用的首选路径；本机 0.2.0–0.4.0 因助手 shell 的 pnpm 符号链接失败（EBADF）改用人工安装（解包覆盖 profile `node_modules`、手改 profile `package.json`/`pnpm-lock.yaml`/`.modules.yaml`、切换 `bundles` 触发 HMR），下次在 profile 里跑 `pnpm install` 可能重算 lockfile（无功能影响）。0.3.2 起 `package.json` 含 `peerDependencies`（官方 `@deepseek-ai/*`），与本机已装的 上游客户端 声明方式一致。
- **界面**：`client.js` 中文控制台、账号渠道面板、扩展渠道区块、省 Token 页面与图标完成 fake-React 冒烟（0.6.2：251 项），真实桌面 UI 未完成人工验收；`/icon` 返回内嵌的 850×831 紫发猫耳拿书女孩（含梗图文字），仅为用户指定图标。
- **上架 / 分发**：`market/index.json` 与 `market/awesome-dsh-plugin.yml` 由 `scripts/market-index.mjs` 在发布时生成（仓库不预置带占位 owner 的索引）；`package.json` 的 `repository`/`homepage`/`bugs` 用 `--update-package` 填入。GitHub Actions 工作流 `release.yml` 未在本机实跑过（本机无 git/gh），若失败可按 [RELEASING.md](../RELEASING.md) 手动建 Release 并上传 `dist` 里的 tgz。dshmarket 的 `icon` 字段要求位图，本项目只有 `icon.svg`，故未填 `icon`（卡片回退显示仓库所有者头像）。
- **运行时**：本机 DSH 初始缺失 `resources\runtime`，已用官方签名安装包内容补齐；这属于本机环境修复，不在插件安装包里，详见交接文档。
- **省 Token 边界（0.5.0）**：节省统计是本机实际压缩掉的字节数，不是对上游计费 Token 的估算；提示词压缩（Caveman / Ponytail）会改变助手说话风格并保留在对话历史里，默认关闭；五类本地应答只匹配固定形态的管家请求，不处理正常对话；RTK 仅处理可识别格式的较大工具输出（报错结果与小体积原样保留）；共享账号渠道在克隆的 DSH 消息上压缩/注入，不改调用方原始请求；真实 DSH 桌面里点击「省 Token」页与本地应答实测尚待人工验收（隔离自测与 UI 冒烟已覆盖）。
- 上游请求会把对话内容发往所选上游站点或账号平台，请知悉后再使用；可用性与隐私策略由各上游决定。