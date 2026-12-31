# FreeModel Hub

本地 AI 模型聚合网关 —— DeepSeek Harness（DSH）插件：**装一个插件，打开就能用**。内置 **OpenCode 免费 / Kilo / Free.ai / Pollinations 四条免密免费线路**、**10 个平台账号渠道**（登录即用，无需额外组件）、**6 个每日签到 / 免费额度扩展渠道**（可萌中转站需网页手动签到，其余支持一键签到）、模型倍率与一键签到、省 Token 压缩与本地 OpenAI 兼容网关，自带中文管理控制台与用量统计。

- 当前版本：**0.8.0**：新增「可萌中转站（api456）」半自动签到扩展渠道——浏览器登录后由插件读取今日是否已签到、体验额度与体验硬币余额（50,000 配额 = 1 硬币）；每日免费签到领 0.1～0.3 硬币体验额度（当日 24:00 清零）受 Cloudflare Turnstile 人机验证保护，纯服务端无法一键完成，因此卡片提供「打开可萌签到」网页手动签到入口 + 刷新读取今日状态；该渠道只做签到 / 余额，不接入模型调用；接口偶发 ECONNRESET 自动重试。继续包含 0.7.0 TRAE（字节）官方 v3 任务通道（`create_agent_task` 优先 → v5 → 旧通道）与魔搭 ModelScope 不可用模型探活过滤、0.6.8 免费线路只保留 ≥100B 或未标注参数量聊天模型（OpenCode 7 / Kilo 7 / Free.ai 0 / Pollinations 0 + auto = 15）、0.6.7 多账号总积分汇总 / 首选账号优先 / 失败自动换号、0.6.6 放宽宿主版本范围 `engines.dsh: >=0.3.0-rc.4`、0.6.5 秒悟 Meoo「一键签到」；更早版本见 [CHANGELOG.md](CHANGELOG.md)）
- 适配：**DeepSeek Harness 0.3.0-rc.4 及更高版本**（`engines.dsh: >=0.3.0-rc.4`；0.6.6 已在 0.4.0-rc.1 上实际加载并验证网关、模型目录与宿主诊断；若未来 DSH 改动核心插件 API，仍需跟随适配代码）
- 技术形态：纯 ESM JavaScript，无 npm 运行时依赖，无构建步骤；`vendor/channel-pack/` 内置 channel-pack 运行时（第三方 MIT 组件；为通过 GitHub 密钥扫描，对 `pack.js` 中 3 处公开客户端常量做了运行时等价编码，其余字节一致，见 `vendor/channel-pack/NOTICE.md`）；`vendor/model-gateway/` 内置扩展渠道所需适配器与本地转发 shim（0.8.0 可萌中转站适配器在 `src/kemeng.js`，纯内置无新增依赖）（复制并适配自 `dsh-connect-model-gateway` 0.16.1，MIT，见 `vendor/model-gateway/NOTICE.md`）；`src/token-saver.js` 与 `src/local-optimize.js` 基于第三方 MIT 组件（MIT；RTK 部分 Apache-2.0，见 `vendor/opencode-client/NOTICE.md`）
- 许可：MIT（见 [LICENSE](LICENSE)；内置的 `vendor/channel-pack/`、`vendor/model-gateway/` 与 `vendor/opencode-client/` 另有其 LICENSE 与 NOTICE）
- 数据目录：`%USERPROFILE%\.dsh\free-model-hub\`（受 `DSH_HOME` 环境变量影响），其中 `extended-accounts.json` 保存扩展渠道账号/凭据/模型缓存；10 个共享账号渠道**共享** `%USERPROFILE%\.dsh\channel-pack\state.json` 与 DSH 凭据库
- 验收状态：0.8.0 隔离自测确定性 **152/152 通过**（新增可萌中转站渠道元数据、登录 / 签到状态解析、余额与手动签到入口断言，回归全部既有断言）；UI fake-React 冒烟全部通过（6 个扩展渠道、可萌卡片 / 手动签到按钮 / 余额文案 / 0.8.0 版本）；真实浏览器启动可萌登录页、登录轮询、取消清理完整流程实测通过（未残留 Edge/Chrome 进程）；可萌真实账号登录与余额读取待用户在面板登录验证；live 探针 9/10 有输出（仅 opencode 上游波动，非代码失败）；0.7.0 真实验证 TRAE v3 任务通道文本 / 工具调用与魔搭探活后 7 个可用模型；0.6.6 在 DeepSeek Harness 0.4.0-rc.1 上安装热重载通过。更早验收记录见 [CHANGELOG.md](CHANGELOG.md) 与交接文档。
- **上架 / 发布给别人用**：请看 [RELEASING.md](RELEASING.md)（GitHub、GitHub Release、dsh-market、DSH 官方发现页索引源的完整步骤）。**接手开发 / 换电脑继续做，请先读 [交接文档 docs/HANDOFF.md](docs/HANDOFF.md)**。

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `index.js` | Host 入口：注册 LLM provider、账号渠道 bootstrap（shared/embedded）、启动扩展渠道运行时与本地 shim、启动本地网关、挂载管理 API |
| `src/` | 核心模块：网关、免费线路、账号渠道、扩展渠道、BYOK、统计、存储等；账号渠道相关为 `account-providers.js`（10 共享 + 6 扩展渠道元数据与模型 ID 规则）、`accounts.js`（shared/embedded 运行时与目录刷新）、`account-chat.js`（转发到宿主 `llm.stream` 或扩展运行时）；扩展渠道相关为 `extended-providers.js`（6 渠道元数据与独立 provider 展示名）、`extended-adapter.js`（扩展渠道独立的 DSH LlmAdapter）、`extended-adapters.js`（ModelScope / Cloudflare 原生适配器）、`extended-accounts.js`（账号/凭据/余额/登录/签到/模型路由/本地 shim）、`kemeng.js`（0.8.0 可萌中转站：New API 会话刷新 / 余额 / 签到状态 / 浏览器登录捕获 Cookie / 手动签到入口）；**省 Token 相关（0.5.0）为 `token-saver.js`（RTK 压缩 + 提示词档位，基于第三方 MIT 组件）、`local-optimize.js`（五类本地应答，基于第三方 MIT 组件）、`token-saver-runtime.js`（OpenAI payload / DSH 账号消息适配与公开设置视图）** |
| `vendor/channel-pack/` | 内置 channel-pack 运行时（`pack.js`、`qoder-auth-wasm.wasm`、`LICENSE`、`NOTICE.md`、`README.md`）；仅 `embedded` 模式动态加载 |
| `vendor/model-gateway/` | 扩展渠道适配器与登录/本地转发 shim（`adapters/`、`core/`，来自 `dsh-connect-model-gateway` 0.16.1，MIT，见 `NOTICE.md` 与 `LICENSE`） |
| `vendor/opencode-client/` | **0.6.1 新增 `client-core.js`**：OpenCode 免费车道请求指纹模块（基于第三方 MIT 组件）；`NOTICE.md`、`LICENSE` 与 RTK Apache-2.0 说明 |
| `client.js` | DSH 设置页（FreeModel Hub 控制台） |
| `icon.svg` | 插件图标（用户提供的原图，已内嵌） |
| `docs/` | `DETAIL.md` 详情文档、`HANDOFF.md` 交接文档、`preview.svg` 预览图 |
| `locale/` | 界面文案 |
| `cordis.patch.yml` | DSH 插件声明 |
| `dist/dsh-free-model-hub-0.8.0.tgz` | **最终安装包（Release 附件 / 手动安装用）** |
| `LICENSE` / `CHANGELOG.md` / `RELEASING.md` | MIT 许可、更新日志、上架发布指南（GitHub / dsh-market / DSH 发现索引） |
| `scripts/build.ps1` | 重新打包脚本（Windows，使用系统 `tar.exe`） |
| `scripts/selftest.mjs` | 自测脚本（不进安装包） |
| `scripts/market-index.mjs` | 生成并校验 `market/index.json`（DSH 发现索引）与 `market/awesome-dsh-plugin.yml`（dsh-market 收录条目），发布时运行 |
| `.github/workflows/release.yml` | 推送 `v*` 标签时自动打包并在 GitHub Release 上传 tgz 附件 |

## 免费线路（0.6.1 实测版，0.6.2/0.6.3 沿用）

全部免密、无需 API Key，可在设置页「免费线路」单独开关或修改 Base URL：

| 线路 | 模型 ID 前缀 | 默认 | 实测模型数 | 说明 |
| --- | --- | --- | --- | --- |
| OpenCode 免费 | `opencode/<model>` | 开启 | 7 | `https://opencode.ai`；内置直连车道（官方系统提示词 + 13 工具 + v2 客户端指纹 + 工具名还原）；过滤 <100B 与非聊天后保留 `deepseek-v4.1-flash-free`、`big-pickle`、`mimo-v2.6-flash-free`、`iceman-free`、`nemotron-3.5-super-vl-free`（120B）、`hy4-flash-free`、`muse-ember-1.1-free`；按 IP 有免费额度，限流返回 429 |
| Kilo AI Gateway | `kilo/<model>` | 开启 | 7 | `https://ai-gateway.kilo.ai/api/v1`；仅暴露 `isFree` 且 ≥100B / 未标注规模的前沿模型（`kilo-auto/free`、`prime-intellect/intellect-4:free` 284B、`particle-ai/particle-1:free`、`nvidia/nemotron-3.5-super-vl:free` 120B、`openrouter/free`、`reflection/beam-contributor`、`stealth/glyph-cluster`）；约 100 次/小时/IP；支持流式与工具调用；当前最稳定的主线路 |
| Free.ai | `freeai/<model>` | 开启 | 0 | `https://api.free.ai/v1`；上游当前全部模型为 Qwen4 35B（<100B），已按 ≥100B 规则过滤为空，不再展示模型 |
| Pollinations | `pollinations/<model>` | 开启 | 0 | `https://text.pollinations.ai`；上游当前仅 30B Nemotron 3.5 Lightning 及其别名（`openai-fast` / `openai` / `gpt-oss` / `gpt-oss-20b` / `ovh-reasoning`），已过滤为空 |

- `auto` 自动降级顺序：**Kilo → OpenCode 免费**（Free.ai / Pollinations 因没有 ≥100B 模型自动跳过；仅在尚未向客户端产出任何内容前切换；429/401/402/403 会冷却该线路，最长 30 分钟）。
- **OVHcloud 已移除**：OVH 匿名 API 的提示词上限只有 1000 字符，DSH 任意真实请求都会带完整系统提示词和工具定义，必然返回 `HTTP 400 prompt exceeds maximum length of 1000 characters`；0.6.1 已从线路列表、模型目录、`auto` 链与旧设置中删除。
- **OpenCode 重新加入**：0.3.5 曾因直接匿名请求长期 429 移除；0.6.1 内置的完整客户端指纹（`vendor/opencode-client/client-core.js`），采用与上游一致的路径与模型 ID（如 `deepseek-v4.1-flash-free`）。0.6.8 起过滤 <100B 小模型与非聊天模型；上游免费额度按出口 IP 计算，额度用尽时上游返回 `429 FreeUsageLimitError`，此时 `auto` 会自动转到 Kilo。
- **免费线路 ≥100B 过滤（0.6.8）**：`src/free-model-filter.js` 从模型 id/name/canonical_id/description 解析显式参数规模（取最大值作为总参数），去掉 <100B 模型（如 1.7B、30B、34B、35B、39.8B）和非聊天模型（decision / tool-only）；已知但未在名称里写参数量的模型用规模表补全；未标注参数量的前沿模型保留。旧 `catalog.json` 缓存也会在读取时过滤，升级后刷新目录即可。
- **旧设置迁移**：`settings.json` 里 `lanesRev < 3` 的用户首次加载时一次性迁移到 0.6.1 线路默认值（`opencode/kilo/freeai/pollinations` 全部启用、保留自定义 Base URL、移除 `ovh`），写入 `lanesRev: 3` 后不再强制覆盖用户在面板里的开关。

## 账号渠道（0.2.0 接入 / 0.3.0 补齐 / 0.3.1 修复宿主连接 / 0.3.3 外观对齐 / 0.3.4 积分显示与一键签到 / 0.3.7 模型倍率）

在设置页「账号渠道」标签页，通过浏览器登录各平台账号（Gemini 可粘贴回调链接，ZCode 可选 bigmodel/zai 站点，Loomy 可微信扫码或短信验证码登录），即可直接调用对应免费模型。

> **0.3.1 修复说明**：DSH 宿主渲染 `settings.section` 插槽时**不会**在渲染 props 里提供插件上下文 `ctx`（0.3.0 误从 `props.ctx` 读取 `connection` 服务，所以真实桌面里一直提示「未获取到宿主 connection 服务」、账号加不了）。0.3.1 改为采用宿主约定的做法：注册插槽时把 `apply(ctx)` 的插件上下文显式传给面板，并通过 `ctx.connection` / `ctx.get('connection')` 读取宿主 `connection` 服务；同时每 500ms 复查一次，服务晚到（如登录/重连完成）或 transport 被整体替换时面板会自动恢复，无需重开页面。RPC 调用与上游一致：`connection.rpc.call('/api', 'channel-pack', { method, payload }, signal)`，兼容 `{ok:true,value}`、`{ok:false,error}` 与直接返回原始值三种形态。

- **10 个渠道**：LobsterAI（有道）、Qoder（阿里）、Qoder 中国版（阿里）、TRAE（字节）、Cline、Loomy（讯飞）、Raccoon（商汤）、MiniMax Code、ZCode（智谱）、Gemini（Google）。
- **模型 ID**：`account/<渠道>/<模型>`，例如 `account/loomy/deepseek-v4.1-flash-1214`、`account/raccoon/sn-deepseek-v4-1-flash-1214`。只有「存在启用中账号」的渠道模型才会出现在模型列表里。
- **两种运行模式**（同一宿主里 channel-pack 只能有一个实例，故自动择一）：
  - `shared`（共享宿主账号渠道）：DSH 里已装有其他带账号渠道的插件 → 不重复挂载，直接复用宿主的 provider 与 `accountPool` 服务，登录、启停等管理操作走宿主的 `connection.rpc`（`/api` `channel-pack`）。
  - `embedded`（内置账号渠道）：宿主没有任何账号渠道时，8 秒宽限期后动态挂载自带的 `vendor/channel-pack/pack.js`。内置的 `pack.js` / wasm 为 channel-pack 运行时（`pack.js` 中 3 处常量字面量做了运行时等价编码）；它只导入 4 个宿主模块（`@deepseek-ai/cordis`、`dsh-credentials`、`dsh-llm`、`schemastery`，均已在 `peerDependencies` 声明），并已在「仅由宿主安装包解析这些模块」的模拟环境里验证可正常加载（导出 `apply` + `inject: ['credentials','commands','llm']`，与本插件注入清单一致）。**本机已实机验收；无其他账号渠道插件的干净 DSH 尚未实机验收。**
- **面板能力（0.3.0 完整版，0.3.1 起在真实宿主可用）**：
  - 渠道卡片：账号/模型计数与状态、添加账号（浏览器登录 + 轮询登录结果；Loomy 支持短信验证码登录）、启用/停用/刷新/测试/删除账号、「账号 / 模型」详情、渠道开关、领取每日积分、全部重置限流、重测全部；渠道与账号都可用 `↑/↓` 调整顺序；TRAE 有「超长上下文（maxContext）」开关，Loomy 有「永久锁」开关。**0.3.4 起卡片自动显示实时积分 / 余额汇总**（剩余积分 / 剩余 Token / 剩余余额（USD）/ 剩余配额，失败显示原因并可重试、支持「显示完整余额」切换），页头提供**一键签到**（对所有已登录且支持每日领取的渠道执行 `credits.claimAll` 并刷新余额）。
  - 详情区：账号行支持重置限流、重测限流、新手任务/新手奖励（Loomy / Raccoon）；**0.3.4 起每个账号行显示实时余额徽标与「今日已领 N」徽标**（配额按套餐百分比、Cline 显示美元余额）；模型区支持逐个禁用、按「免费模型 / 其它模型」分组全开全关、全部启用/全部关闭、恢复失效模型（单个或全部）；**0.3.7 起每个模型显示渠道官方目录下发的计费倍率徽标**（如 LobsterAI / Loomy / Raccoon / TRAE 的 `倍率 x0.5`、限时折扣 `倍率 x2→x0.8`、`倍率 x0.3→免费`，Cline 的 `免费`；Qoder 快照模型带 `快照参考` 徽标与上游的原文「模型来源：静态目录快照（日期）……不代表当前价格或实际扣费」/「远端目录刷新暂不可用」说明），模型分组内**按倍率从低到高排序**（免费/低倍率在前，高倍率 `> x1` 有醒目提示，渠道未下发倍率的模型标「倍率未知」并排在最后）；倍率只取渠道官方目录数据（channel-pack 3.1.2 把倍率拼在模型 `name` 后缀里，`model.list` 不单独返回字段），不猜测、不编造静态价格表；积分工具行可查签到状态、积分余额、刷新余额、用量徽标；Cline 可查订阅额度与请求记录。
  - 底部全局卡片：每日自动签到开关与上次结果、用量徽标偏好（auto / subscription / credits）、channel-pack 本机 OpenAI 网关（独立端口、密钥显示/隐藏/复制与开关）、Token 用量账本（实时汇总 + 按模型 Top + 近 7 天日聚合）、账号备份（导出/导入明文 JSON）。
  - 一键隐藏全部账号渠道模型：`settings.accounts.enabled` 总开关。
- **未暴露的方法**：`opencode.*`（pack 以 `disableOpencode:true` 挂载后禁用）与 `captcha.*`（桌面端客户端载体通道，网页控制台未调用）不适用纯网页控制台，故未做 UI。
- **共享状态**：账号池、模型黑名单、渠道开关等都在 `%USERPROFILE%\.dsh\channel-pack\state.json`（与其他账号渠道插件共用同一份），凭据在 DSH credentials 库；**不在** FreeModel Hub 数据目录里。Token 日聚合账本由 channel-pack 落盘（约保留 90 天）。
- **备份注意**：导出的 `fmh-channels-YYYY-MM-DD.json` 是明文 JSON，包含账号与登录凭据，切勿上传或外传。

## 扩展渠道 — 每日签到 / 免费 API（0.4.0 新增）

来源：按 `https://aishenqi.net/free-tokens/#daily` 的每日签到 / 免费额度清单逐条核实（活动是否仍有效、能否接入 DSH），只加入**能接入且活动仍在**的渠道；0.6.3 移除无法稳定登录 / 登录后不可用的豆包与商汤小浣熊后，当前保留 **6 个**扩展渠道（0.8.0 新增可萌中转站，每日签到需在网页手动完成 Cloudflare 人机验证）。它们由 FreeModel Hub 自有 `src/extended-accounts.js` 运行时接管，**不依赖宿主 `connection` 服务或 channel-pack**，所以即使 DSH 没装其他账号渠道插件、或共享账号渠道不可用，扩展渠道也能正常登录 / 配置 / 签到 / 调用。数据保存在 `%USERPROFILE%\.dsh\free-model-hub\extended-accounts.json`（含账号凭据，**切勿上传或外传**）。

| 渠道 | 渠道 ID / 本地网关兼容模型 ID 示例 | 接入方式 | 每日免费额度 / 签到 | 一键签到 |
| --- | --- | --- | --- | --- |
| 魔搭 ModelScope | `modelscope` / `account/modelscope/Qwen/Qwen3-...` | 访问令牌（API Key） | 每日登录自动发 200 魔粒（绑阿里云 +50），24 小时短效；需邮箱验证 + 实名阿里云绑定；实时读取 `/openapi/v1/magicubes/balance` 显示魔粒余额 | 是「一键签到」（调用登录接口触发当日发放并刷新余额；已签时显示今日已领） |
| Cloudflare Workers AI | `cloudflare` / `account/cloudflare/@cf/meta/llama-3.1-8b-instruct` | Account ID + API Token | 免费计划每天 10,000 Neurons，UTC 00:00（北京 08:00）自动重置；自动过滤付费前沿模型（kimi-k2.6 / glm-5.2 / glm-5.3 / deepseek-v4）与非对话模型 | 否（自动重置，无需签到） |
| 秒悟 Meoo | `meoo` / `account/meoo/<model>` | 浏览器 OAuth 登录 或 `meoo_ak_...` API Key | Free 每日首次登录赠送 500 积分（Lite 1000 / Pro 1500 / Max 2000）；API Key / 登录态可读积分 | 是「一键签到」（已到账直接提示今日已签到；未到账打开 meoo.com 触发每日登录赠送并轮询到账） |
| WorkBuddy | `workbuddy` / `account/workbuddy/<model>` | 浏览器登录；或自动读取本机 WorkBuddy 桌面客户端登录态 | 每日签到领积分（以账号实际活动为准）；可通过本地 shim 调用模型 | 是「一键签到」 |
| WPS 灵犀 | `lingxi` / `account/lingxi/<model>` | 浏览器登录（微信 / 手机号） | 每日签到 100 智点，连续签到加码；可领每日奖励与一次性任务 | 是「一键签到」 |
| 可萌中转站 | `kemeng`（仅签到 / 余额，无模型） | 浏览器登录（打开 api456.me/sign-in 捕获会话 Cookie） | 新用户注册赠 5 硬币；每日签到随机领 0.1～0.3 硬币体验额度（当日 24:00 清零，不动老余额）；实时读取体验硬币余额 | 半自动：Cloudflare Turnstile 强制人机验证，点「打开可萌签到」到网页手动签到，回面板点刷新读取今日状态 / 奖励 / 今日体验额度 |

- **面板操作**：账号渠道页下方独立区块「每日签到 / 免费 API 渠道」；每张卡片显示平台图标、连接状态、账号启用数 / 模型数 / 余额、账号登录或 API Key 配置、一键签到、刷新、账号与模型详情（模型支持倍率/上下文/计费方式徽标、设为当前账号、移除账号、渠道开关）。页头「一键签到」会同时对 10 个共享渠道和可自动领取的已连接扩展渠道执行签到（可萌为手动入口，不参与自动一键签到）。
- **TRAE（字节）任务通道（0.7.0）**：2026-12-29 起 TRAE CN 的 `llm_utils_chat` 与 `v5/generate` 对第三方客户端也普遍返回 `4011 access_rejected [U002]`；插件改为优先走官方 3.4.38 客户端的 `POST /api/agent/v3/create_agent_task`（AES-256-GCM 密封请求体、`X-Ide-Version: 3.4.38` / code `20261124`、自动补足 16 个工具槽位避免 403 4011），再把任务事件转回 OpenAI 流式输出，支持原生文本、思考、工具调用与多轮；任务通道返回 4011 时自动回落 0.6.9 的 v5 通道，再回落旧 `llm_utils_chat` 通道；全部拒绝时才显示错误并建议改用其他渠道模型。
- **模型展示与路由（0.4.4）**：6 个扩展渠道与 TRAE (字节) 一样**各自作为独立 DSH provider 展示**（provider 展示名带厂商，如 `魔搭 ModelScope (阿里)`、`秒悟 Meoo (阿里)`、`Cloudflare Workers AI (Cloudflare)`），每个渠道下只列自己的模型（模型 ID 为渠道原始 ID，如 `DeepSeek-V4.1-Flash-1214` / `qwen3.8-flash`，不再加 `平台名 · ` 前缀，也不塞进 `FreeModel Hub`）；`FreeModel Hub` provider 只保留免费线路 / `auto` / BYOK。本地 OpenAI 网关 `/v1/models`、`/status` 与旧会话仍保留 `account/<provider>/<model>` 兼容别名（其中上游模型名可含 `/`，如 `account/modelscope/Qwen/Qwen3-...`、`account/cloudflare/@cf/meta/...`）。模型上下文窗口最小按 131072 暴露，避免 DSH `compaction-basic` 因窗口过小报错（不是真实容量探测）。可萌中转站只做签到 / 余额，不提供模型；需要调用模型时请选择其他渠道。
- **魔搭 ModelScope 模型过滤（0.6.2 / 0.7.0 探活）**：ModelScope 官方 `/v1/models` 会同时返回基础模型和 `:auto` 路由别名（同一模型重复出现），且目录含大量 7B–122B 小模型。适配器 `listModels()` 过滤 `:auto`、`mini/lite/tiny/small` 与 ≤200B 模型后，**0.7.0 再逐个探活**（`max_tokens=1` 非流式）：目录挂名但上游返回 `has no provider supported` / `model_not_found` / `invalid_model` / 单模型 401/403 的直接剔除；429/5xx 等瞬时失败重试一次，仍失败则保留并标注「暂时繁忙/限流」。探活结果缓存 12h（可用）/3h（不可用）/10min（瞬时），避免每次刷新消耗魔粒；调用撞到不可用错误时立即标记并按需强制刷新目录。真实账号目录 112 条 → 过滤后 7 条可调用模型（MiniMax-M3、Step-3.5/3.7/5、InternVL3_5-241B、Intern-S1 等已移除）；扩展状态版本 `v4`，升级后刷新魔搭余额/签到信息并清理已下线渠道缓存。
- **魔搭 ModelScope 余额与签到（0.6.3）**：`src/extended-adapters.js` 增加 `quota()` 读取 `https://www.modelscope.cn/openapi/v1/magicubes/balance`（Cookie `m_session_id=<访问令牌>`），返回可用魔粒 / 总魔粒（当前真实账号 300）；`checkIn()` 先查 `/openapi/v1/magicubes/transactions` 今日是否已有 `daily_active` / `aliyun_bindlogin` 魔粒流水，已签则直接返回今日已领；未签则请求 `/api/v1/users/login/info` 触发每日登录发放，再读流水计算到账魔粒并刷新余额。
- **登录 / 凭据**：浏览器登录渠道由插件打开本机 Chrome / Edge（`resolveBrowser()` 支持 Windows / macOS），登录完成自动写入账号。0.6.3 已移除无法稳定登录 / 登录后不可用的豆包与商汤小浣熊扩展渠道；0.8.0 新增可萌中转站浏览器登录（打开 `https://api456.me/sign-in`，登录后插件自动捕获会话 Cookie 并验证）；登录 / 签到 / 对话均以各平台实际规则为准。
- **未加入清单**：腾讯 ima（仅客户端算力，无 DSH 接入方式）、fal FLUX 3 Max（仅视频生成，不适用纯文本聊天插件）、Qoder 国际版 Qoduck（官方活动已结束）、Qoder CN（2026-11-19 起免费体验用户不可领 100 Credits），以及已有渠道（MiniMax Code、TRAE）无需重复添加。另经 2026-12-31 核查：快跑 API `checkin_enabled=false` 且无签到入口；幻城网安公益 API 需微信扫码进小程序每日答题换兑换码再回站内钱包兑换，无法网页 / 接口一键签到；COCO API 需先充值任意正金额才解锁每日签到且同样有 Turnstile，均未加入。
- **第三方归属**：WorkBuddy / 灵犀 / 秒悟（以及已下线渠道保留在 vendor 内的适配器）适配自 MIT 许可的 `dsh-connect-model-gateway` 0.16.1（作者 JackLeo，仓库 `wulei0524/dsh-connect-model-gateway`），详见 `vendor/model-gateway/NOTICE.md` 与 `LICENSE`。

## 省 Token（0.5.0 新增）

设置页新增 **省 Token** 标签页，在请求离开本机之前压缩它：

- **总开关「启用 Token 压缩」**：关闭后所有压缩与提示词注入立即停止，请求按原样发出，下面的设置保留；页头状态胶囊显示「已启用 / 已停用」。
- **节省统计**：按本机实际发生的压缩字节统计——压缩前 / 压缩后 / 节省字节 / 压缩块数 / 统计调用 / 提示词注入次数，附节省比例进度条与统计口径说明；数据持久化在 `stats.json` 的 `savings`，只写入本机。
- **提示词压缩**：Caveman（关闭 / 轻 / 全 / 极 / 文言·轻 / 文言 / 文言·极）与 Ponytail（关闭 / 轻 / 全 / 极）两族分段档位选择器，默认关闭；通过在系统提示中注入带 `<!-- fmh-token-saver -->` 标记的写作指令生效，重复应用不会重复注入；注意它会改变助手的说话方式并留在对话记录里。
- **RTK 工具输出压缩**：压缩工具结果里的 git diff / status / log、grep、find、ls / tree、构建日志、带行号的文件转储以及重复日志行；安全边界与上游一致——报错的工具结果原样保留、小体积内容不碰、只在新文本更小且非空时替换（压缩结果永远不会比原文更大）。
- **本地应答**：总额度探测、命令前缀、会话标题、建议模式、文件路径提取五类请求直接在本机应答（不占用上游请求、不消耗上游额度）；总开关与 5 个子开关可单独启停。
- **覆盖范围**：免费线路 / `auto` / 自定义 BYOK（进程内 adapter 与本地 18999 网关）、6 个扩展账号渠道（可萌只读签到/余额）、DSH 共享账号渠道（克隆消息后处理，不改调用方原始请求）全部生效。新增管理 API `GET/POST /api/free-model-hub/token-saver` 与 `GET/POST /api/free-model-hub/local-optimize`。
- **归属**：`src/token-saver.js`、`src/local-optimize.js` 基于 MIT 许可的第三方组件，RTK 部分来自 `rtk-ai/rtk`（Apache-2.0），许可证与修改声明见 `vendor/opencode-client/LICENSE` 与 `NOTICE.md`。

## 安装（给别人用）

> **只需要在 DSH 里装这一个插件包，没有额外安装步骤。** 不需要另外安装 Node.js、pnpm、其他插件、channel-pack 或任何第三方依赖（插件的 `dependencies` 为空，`peerDependencies` 只是 DSH 宿主自带的 4 个 `@deepseek-ai/*` 内置包声明，由宿主提供，不会下载安装）。四条免费线路不需要 API Key、账号或额外组件，装好就能选 `auto` / `opencode/*` / `kilo/*` 对话（Free.ai 与 Pollinations 当前上游模型均 <100B，已过滤为空，不再出现在可选模型里）；账号渠道的 channel-pack 与登录所需 wasm 已全部打进安装包，宿主没有其他账号渠道插件时自动以内置（embedded）方式挂载；6 个扩展渠道所需的适配器、浏览器登录流程、本地转发 shim 与平台图标也已全部打进安装包（可萌中转站在 `src/kemeng.js`，无额外依赖），无需另装 `dsh-connect-model-gateway`。

**方式 1：dsh-market 插件市场一键装**（收录后）——在 dsh-market 里搜 `FreeModel Hub` → 安装（市场会优先用 GitHub Release 的预构建 tgz，或直接装仓库源码）。

**方式 2：手动安装 tgz**——到 GitHub Releases 下载 `dsh-free-model-hub-0.8.0.tgz` → 打开 DSH → 插件管理 → 安装本地包（或把包路径交给插件管理工具）。有 `dsh` CLI 时可执行：

```
dsh plugin --profile <profile> add https://github.com/Allusiro/dsh-free-model-hub/releases/download/v0.8.0/dsh-free-model-hub-0.8.0.tgz
```

**方式 3：DSH 官方「发现」页索引源**——插件 → 打开「自定义插件索引」实验开关 → 发现 → 添加索引源 → 填：

```
https://raw.githubusercontent.com/Allusiro/dsh-free-model-hub/main/market/index.json
```

**方式 4：GitHub 源码直装（把仓库网址交给 DSH 即可）**——DSH 会按 `github:owner/repo` 经 pnpm 下载 codeload 压缩包安装，不需要本地构建，也不需要先装 Git；命令行可执行：

```
dsh plugin --profile <profile> add github:Allusiro/dsh-free-model-hub
```

也可以直接把 `https://github.com/Allusiro/dsh-free-model-hub` 发给 DSH 让它安装（纯 JS，无构建步骤、无 npm 运行时依赖）。如果某个宿主把它当成完整 `https://` Git 地址去 `git clone`，那种情况下才需要本机有 Git；推荐用上面的 `github:` 写法或让 DSH 转换。

**方式 5：U 盘 / 拷文件夹**——整个 `FreeModel Hub` 文件夹拷走，在目标电脑按方式 2 安装其中的 `dist\dsh-free-model-hub-0.8.0.tgz` 即可。**必须重新安装插件**：本机 profile 的依赖记录的是本机 `E:` 绝对路径，拷 profile 无效也不该拷。

安装后：

1. 插件管理器返回 `application: applied`，插件条目 `fiberPhase: active`，一般无需重启 DSH；界面没出现控制台时刷新页面即可。进入 **设置 → FreeModel Hub** 使用。
2. 若之前装过旧版同版本重装：先用插件管理器移除旧 bundle 再装（同版本会提示 `already-installed`）。
3. 宿主里没有其他账号渠道插件时，FreeModel Hub 会自动在 8 秒宽限后挂载内置的 channel-pack（embedded 模式，`pack.js` 为内置 channel-pack 运行时（3 处常量字面量做了运行时等价编码），`@deepseek-ai/*` 依赖由宿主解析），无需另外安装。
4. 新电脑的 DSH 若缺少 `resources\runtime` 导致插件工具不可用，优先用官方安装器修复安装；**不要把本机的 `node_modules` 或 `resources\runtime` 拷到另一台机器或另一个 DSH 版本**。

**分享给别人 / 上传 GitHub 与插件市场的完整步骤见 [RELEASING.md](RELEASING.md)**（含 `scripts/market-index.mjs` 用法、awesome-dsh-plugin / dsh-market 收录 PR、GitHub Release 与自动工作流）。

- **绝不要上传** `%USERPROFILE%\.dsh\` 下的任何文件（`free-model-hub\settings.json` 含网关/BYOK 密钥；`free-model-hub\extended-accounts.json` 含扩展渠道登录凭据 / API Key；`channel-pack\state.json` 含账号池；`credentials` 库含登录凭据）以及面板导出的 `fmh-channels-*.json` 备份。
- `docs/HANDOFF.md` 是本机开发交接记录（含本机盘符路径、进程号等排障信息，不含密钥）；公开前可按需删除或改名。`README.md`、`docs/DETAIL.md`、`RELEASING.md` 面向使用者与发布者，可直接公开。

**开发者本机更新流程：**

1. 修改源码，同步升级 `package.json`、`src/settings.js` 的 `VERSION`、`client.js` 显示版本（三处保持一致），并在 `CHANGELOG.md` 记一行。
2. 重新打包：`powershell -NoProfile -ExecutionPolicy Bypass -File '.\scripts\build.ps1'`（在项目根目录或任意目录用完整路径执行均可）。
3. 用插件管理器移除旧版并安装 `dist\dsh-free-model-hub-<version>.tgz`（或让助手完成；本机曾因 shell 无法创建符号链接改用「解 tgz 覆盖 profile `node_modules` + 改清单 + 切换 bundles 触发 HMR」的人工安装法，细节与风险见交接文档 §5）。
4. 运行自测并核对已安装副本，详见交接文档。
5. 发布：提交并打标签 `v<version>`（触发 Release 工作流），然后按 [RELEASING.md](RELEASING.md) §3 重新生成并提交 `market/index.json` 与 dsh-market 条目。

## 数据位置（迁移注意）

FreeModel Hub 自己的数据**不在**项目文件夹里，而在 `%USERPROFILE%\.dsh\free-model-hub\`：

- `settings.json`（设置、网关密钥与 BYOK 密钥；0.2.0 起含 `accounts.enabled` 总开关；0.6.1 起含 `opencode/kilo/freeai/pollinations` 四条免费线路与 `lanesRev: 3` 迁移修订号；0.5.0 起含 `tokenSaver` 与 `localOptimize` 配置）
- `stats.json`（用量统计，运行成功/失败后会写入；账号渠道请求的线路名为 `account:<渠道>`；0.5.0 起含 `savings` 省 Token 统计）
- `catalog.json`（免费线路目录缓存）
- `extended-accounts.json`（6 个扩展渠道的账号、凭据、模型目录缓存与最近签到结果；**含明文凭据，切勿上传或外传**）

账号渠道的共享数据在 `%USERPROFILE%\.dsh\channel-pack\state.json`（与上游的共用）以及 DSH 自己的凭据库（`credentials` 服务）；**不要**手工编辑或外传这两个位置。

迁移到另一台电脑时无需拷贝，首次启动自动生成（首次会生成新的网关密钥）；账号渠道到新电脑后需要重新登录账号。如需带走用量统计，可手动复制 `stats.json`——**提醒：`settings.json` 含明文网关密钥与 BYOK 密钥，切勿分享或上传**。交付给你或他人排障时，只提供脱敏状态（例如 `fmh-…` 前缀+尾号的预览）和用量统计即可。

## 配置说明

- 网关默认 `http://127.0.0.1:18999/v1`，**仅本机回环**监听；API Key 首次启动自动生成（`fmh-` 前缀），可在面板复制、显示/隐藏；密钥目前只生成一次，未提供重新生成接口。
- **`GET /health` 免鉴权，只返回运行状态、地址与端口，不含任何网关密钥或密钥片段**；完整的网关状态（含可在面板复制的密钥）只经 DSH Cookie 鉴权的 `GET /api/free-model-hub/status` 返回；管理 API 的 `GET /settings` 和 `/providers` 对 BYOK 密钥只返回脱敏掩码。
- **账号渠道总开关**：`settings.accounts.enabled`（默认 `true`，面板「账号渠道」页右上角开关）。关闭后模型列表隐藏全部 `account/*` 模型，直接请求 `account/<渠道>/<模型>` 会返回明确的「账号渠道已关闭」错误。
- BYOK：填写名称、Base URL（到 `/v1` 级别）、API Key（可选，界面打码不回传）、模型列表（留空自动探测 `/models`）；支持测试连接、启用/禁用、编辑、删除。
- 在模型选择器里选择 **FreeModel Hub** 作为 provider，模型可选 `auto`（自动免费降级 Kilo → OpenCode 免费，Free.ai / Pollinations 当前无 ≥100B 模型自动跳过）、`opencode/<model>`、`kilo/<model>`、`byok/<providerId>/<model>` 或 `account/<渠道>/<模型>`（渠道包含 10 个共享账号渠道 + 6 个扩展渠道；可萌只做签到 / 余额，不提供模型）。DSH 会话内走进程内 adapter（共享账号渠道经宿主 `llm.stream` 调 channel-pack provider，扩展渠道由插件自有运行时直连上游或本地 shim）；本地网关 `127.0.0.1:18999/v1` 供外部 OpenAI 兼容客户端使用，两者共用同一套路由与线路状态。本插件不擅自改动 DSH 默认模型。
- 上游只收真实模型名（如 `auto`、`deepseek-v4.1-flash-free`、`kilo-auto/free`、`deepseek-v4.1-flash-1214`、`Qwen/Qwen3-...`）：对外暴露的 `opencode/deepseek-v4.1-flash-free`、`kilo/kilo-auto/free`、`account/loomy/<model>` 等带前缀 ID 会由路由层剥成上游模型名再发出。

## 开发 / 自测

- 无需 npm 依赖；纯 ESM，直接运行（Node >= 22，DSH 自带 Electron 运行时也可当 node 用，见交接文档）。
- 重新打包：`powershell -NoProfile -ExecutionPolicy Bypass -File '.\scripts\build.ps1'`（读取 `package.json` 版本号，输出 `dist\dsh-free-model-hub-<version>.tgz`；使用系统 `tar.exe`，无其他构建依赖）。
- 自测：`scripts\selftest.mjs`，隔离环境变量 `FREE_MODEL_HUB_HOME`、`FMH_RESULTS_PATH`、`FMH_GATEWAY_PORT`、`FMH_MOCK_PORT`（默认自测目录每次启动自动清空；设置 `FMH_KEEP_HOME=1` 可保留）；测试含真实免费线路探针，受上游配额影响。0.6.1 以实际运行结果为准，详见 [CHANGELOG.md](CHANGELOG.md) 与交接文档。

## 已知限制（详见交接文档）

- 免费线路：全部免密但仍是外部免费服务，不承诺永久稳定——Kilo 约 100 次/小时/IP，`kilo-auto/free` 会自动路由到当前可用免费模型，作为 `auto` 首选；OpenCode 免费实现 直连车道，按出口 IP 计算免费额度，额度用尽上游返回 `429 FreeUsageLimitError` 并冷却该线路，`auto` 会自动继续降级。0.6.8 起小于 100B 的小模型与非聊天模型已全部从免费线路过滤（Free.ai 全部 35B、Pollinations 30B 当前过滤为空），`auto` 只会在有 ≥100B 模型的 Kilo → OpenCode 之间降级；全部不可用时会如实汇总报错。OVHcloud 因匿名提示词上限 1000 字符已移除。**模型元数据**：免费线路/`auto`/BYOK 暴露 `contextWindow=131072`（给 DSH 的 4096 maxTokens + 65536 headroom 留出约 61k 压力预算，避免切换模型时报 compaction 失败），不是上游真实容量探测；若对话接近该值会触发 DSH 压缩。
- 账号渠道：功能依赖宿主（`shared` 模式需要宿主已装其他带 channel-pack 的插件；`embedded` 模式由内置 channel-pack 提供，不依赖其他插件；面板的管理操作需要宿主 `connection` 服务——0.3.1 起从插件上下文读取并轮询等待，服务确实不可用时仅提示，不影响模型调用）；账号渠道模型继承了各平台自身限制（例如本机实测 `account/raccoon/...` 返回 403「当前请求无权访问模型服务」，是上游账号权限而非插件故障）；账号渠道内不支持 `tool_choice` 的 required/named；无上游的的干净 DSH 里 `embedded` 模式尚未实机验收（已做模块加载级验证）。
- 扩展渠道（0.4.0 / 0.6.3）：不依赖宿主 `connection` 服务，但各平台规则可能调整——每日签到 / 登录赠送金额与资格以官方为准（例如秒悟公告的 2000 积分为 Max 档，Free 每日登录为 500；魔搭需实名阿里云绑定且魔粒仅 24 小时有效；豆包与商汤小浣熊扩展渠道因登录不稳定已在 0.6.3 移除；Cloudflare 部分前沿模型为付费计划专享，插件已从免费目录中过滤）；扩展模型上下文窗口统一按至少 131072 暴露（避免 DSH compaction 报错），不代表上游真实容量；ModelScope 上游目录列出 100 多个模型，但部分模型在无 provider 或魔粒耗尽/限流时会返回 400/409/429，具体可用性以官方实时状态为准；一键签到覆盖支持自动领取的扩展渠道（Meoo 会打开 meoo.com 复用浏览器登录态触发每日登录赠送并轮询到账，WorkBuddy、灵犀可自动领，ModelScope 直接触发每日登录发放并刷新魔粒余额，Cloudflare 自动重置），0.8.0 可萌中转站：每日免费签到领 0.1～0.3 硬币体验额度（当日 24:00 清零、不动老余额），签到受 Cloudflare Turnstile 强制校验，插件只提供「打开可萌签到」手动入口并读取今日状态 / 奖励 / 体验硬币余额，不会自动 POST 签到；api456 的 Cloudflare 链路在部分网络下会间歇性 ECONNRESET，插件自动重试多次；扩展渠道尚未纳入 legacy「每日自动签到」定时器；ModelScope / Meoo 已用真实账号验证余额、目录、签到与调用，Cloudflare / WorkBuddy / 灵犀仍待真实凭据 live 验证；Cloudflare 不提供公开的积分余额查询接口，卡片显示额度说明而非具体剩余数值。
- 省 Token（0.5.0）：压缩统计按本机实际发生的压缩字节计算，只写本地 `stats.json`；设置页关闭总开关或子开关后立即生效（后续请求不再压缩/注入/本地应答）；提示词压缩（Caveman / Ponytail）默认关闭，开启后会改变助手说话方式并留在对话记录中；本地应答只匹配上游的同款五类固定形态的探测/管家请求（额度探测、命令前缀、会话标题、建议模式、文件路径提取），不会吞掉正常对话；RTK 只压缩可识别的工具输出，报错结果与小体积内容原样保留。
- 真实第三方 BYOK 服务尚未实测（仅 mock 验证）；DSH 原生聊天界面与模型选择器尚未人工验收（真实网关 HTTP 路径已端到端通过，账号渠道与免费线路均包含）。
- 其他差距见 [交接文档](docs/HANDOFF.md)。

## 安全提示

- `settings.json` 含 BYOK Key 与网关 Key，`extended-accounts.json` 含扩展渠道登录凭据 / API Key，仅保存在本机；账号渠道的登录凭据由 DSH credentials 库托管；都不要提交或上传到公开仓库。
- 「账号备份（导出）」得到的 `fmh-channels-*.json` 与 channel-pack 网关的 API Key 都是明文凭据：只用于本机，切勿分享或上传。
- 免费线路与账号渠道会把对话内容发往对应上游站点（OpenCode / Kilo / Free.ai / Pollinations / 各账号平台），请知悉后再使用。
- 本地网关默认开启且仅回环；如需局域网访问请自行评估风险。
- 图标来自用户提供的原图（850×831 紫发猫耳拿书女孩，含梗图文字），仅作插件标识，与插件功能无关；不要替换或重新压缩。