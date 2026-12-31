# vendor/channel-pack — 上游免费渠道包的来源与再构建

本目录基于 [Jet（iJetLi）](https://gitee.com/iJetLi) 发布的 MIT 渠道实现
吸收并裁剪的渠道实现，由 `dsh-第三方组件` 的 Host 半身在独立 fiber 上挂载，
提供 LobsterAI、Qoder、Qoder 中国版、TRAE、Cline、Loomy、Raccoon、MiniMax Code、ZCode、Gemini 十个账号渠道的
登录流程、账号池、积分领取、模型黑名单与本地 OpenAI 网关可用。运行时 挂载时关闭上游 OpenCode 账号接入，原有匿名免费车道保持独立。
目录名与内部标识符在本插件的再构建中统一改为 channel-pack；出处与许可证不变。

- 上游作者：Jet（https://gitee.com/iJetLi）
- 吸收的提交：`345f0a07b22713c0ae189ca7d8b97ec4f64626c6`（2026-10-06）
- 许可证：MIT（见 `LICENSE`，与上游一致）

## 目录内容

| 路径 | 说明 |
| --- | --- |
| `src/` | 上游 TypeScript 源码，包含下述 运行时 本地适配（便于审计与再构建） |
| `pack.js` | **插件运行时实际加载的代码**：直接由 `src/` 经 `scripts/build-channel-pack.mjs` 打包成单文件（undici 内联，`@deepseek-ai/*` 保持外部），使发布清单不超文件上限 |
| `qoder-auth-wasm.wasm` | Qoder 加密推理所需的 WASM，必须与 `pack.js` 同目录（`pack.js` 按 `import.meta.url` 定位它） |
| `locale/` | 上游文案 |
| `scripts/`、`tsconfig.json`、`package.json` | 再构建所需的元数据（`lib/` 与 `node_modules/` 不入库，按下面步骤重建） |

宿主提供的依赖（`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-credentials`、
`@deepseek-ai/cordis`、`@deepseek-ai/schemastery`）不在此目录，按 Node 解析规则
从安装它的 profile 的 `node_modules` 取；缺少时渠道包整体降级（`/summary.channels`
报告 `state: "failed"` 与原因），免费车道不受影响。

## TRAE CN 任务通道与 v5 通道（0.7.0）

2026-12-26 起 TRAE CN 的旧 v3 接口（`/api/agent/v3/llm_utils_chat`）对第三方客户端返回
`4011 access_rejected [U002]`，0.6.9 临时改走 v5；2026-12-29 起 v5 也普遍 4011，
官方 3.4.46 客户端改走 `POST /api/agent/v3/create_agent_task`（且 `available_tool_list`
少于 10 项会 403 4011，0.2.112+ 自动补 16 个占位槽位）。
本插件在 `vendor/channel-pack/agentv3.mjs`、`v5bridge.mjs`、`v5template.json`
引入 MIT 许可的 [@magpie-community/opencode-trae-auth](https://www.npmjs.com/package/@magpie-community/opencode-trae-auth)
（**0.2.115**）的任务通道与 v5 桥接实现，并在 `pack.js` 的 `TraeAdapter.sendV3Task` /
`sendV5` 接入：优先 `create_agent_task`（AES-256-GCM 密封请求体、`x-ide-version: 3.4.38` /
code `20261124`、16 个工具槽位，SSE 任务事件转 OpenAI 流式输出，支持文本、推理与工具调用）；
任务通道返回 4011 时回落 v5（AES-256-GCM 密封、`x-ide-version: 3.4.44`），再回落旧
`llm_utils_chat` 通道。

该包为 MIT；其中 `agentv3.mjs` 部分来自 MIT 的
[shuishuipingan/trae2api-hub](https://github.com/shuishuipingan/trae2api-hub)，
`v5bridge.mjs` 的工具协议提示词改写自 Apache-2.0 的
[taylorpelisse/Trae-mouth](https://github.com/taylorpelisse/Trae-mouth)。
完整许可见同目录 `THIRD_PARTY_NOTICES.md` 与 `LICENSES/Apache-2.0.txt`。

## 再构建

直接从受版本管理的 `src/` 打包，不使用未入库的 `lib/`：

```bash
# 从锁文件安装再构建依赖，不执行生命周期脚本
npm ci --ignore-scripts
# esbuild 放在仓库外，不引入插件运行依赖
npm install --prefix /tmp/fmh-channel-build --no-package-lock --ignore-scripts esbuild@0.25.12
FMH_ESBUILD_DIR=/tmp/fmh-channel-build npm run channel-pack
# qoder-auth-wasm.wasm 沿用上游已有文件，须与 pack.js 同目录
```

## 运行时 本地适配

- `src/index.ts`：增加可选 `disableOpencode` 挂载配置；运行时 开启它时跳过重复 OpenCode adapter、默认匿名账号和能力表预热，保留历史账号及凭据。省略时维持上游行为。
- `src/channel-pack-rpc.ts`：追加同一配置，关闭时拒绝 `opencode.*` 与通用 `account.create(provider=opencode)`。
- 打包入口改为 `src/index.ts`；宿主模块仍保持外部，undici 内联。
- 再构建使用 esbuild 0.25.12，undici 8.12.2 使用根目录锁文件，与插件和独立端的运行产物保持一致。
- `src/credential-expiry.ts` 与 `src/credit-expiry-window.ts` 提供渠道间共享的纯函数。积分临时窗口默认 15 天，可通过 `DSH_CREDIT_EXPIRING_WINDOW_DAYS` 显式设置为非负天数。

本目录**不含**上游的浏览器半身（`plugin-src/client`）与其设置页——
界面由 `dsh-第三方组件` 自己的三页界面取代，渠道操作经上游的
`/api/channel-pack` RPC 完成（`connection.rpc.call('/api', 'channel-pack', { method, payload })`）。
