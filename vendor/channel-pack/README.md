# vendor/channel-pack

本目录包含 FreeModel Hub 账号渠道运行时（MIT License，Copyright (c) 2026 Jet，见 `LICENSE` 与 `NOTICE.md`）。

- `pack.js`：账号渠道运行时打包文件
- `qoder-auth-wasm.wasm`：Qoder 登录辅助模块

宿主已有其他带账号渠道的插件时共享其通道；否则由 FreeModel Hub 自动加载本目录运行时。
