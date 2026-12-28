# Third-party notice — Token Saver、本地应答与 OpenCode 免费车道

本目录及 `src/token-saver.js`、`src/local-optimize.js` 含 MIT 许可的开源组件代码，版权归其原作者所有：

- Copyright (c) 2026 Ebony-Vinyl（MIT License）
- Copyright (c) 2025 models.dev（MIT License）
- Copyright (c) 2025 opencode（MIT License）
- 工具输出压缩过滤器部分改编自 RTK（Apache-2.0，Copyright (c) 2024-2026 decolua and contributors）

完整许可文本见同目录 `LICENSE`。

## 本地修改（FreeModel Hub）

1. `src/token-saver.js` 额外导出内部函数 `compressText`，供账号渠道 DSH 原生消息的工具结果压缩复用。
2. `src/local-optimize.js` 用于本地应答优化。
3. `vendor/opencode-client/client-core.js` 提供 OpenCode 免费车道的客户端请求指纹、规范 session、官方提示词/工具集与工具重命名，供 `src/opencode-lane.js` 使用。
