# Third-party notice — model-gateway adapters

The files under `vendor/model-gateway/` are copied and adapted from
**dsh-connect-model-gateway** version **0.16.1** (npm package
`dsh-connect-model-gateway`), licensed under the MIT License:

- Copyright (c) 2026 JackLeo
- Upstream repository: https://github.com/wulei0524/dsh-connect-model-gateway
- Full license text: `vendor/model-gateway/LICENSE`

## What was copied

- `adapters/meoo.js`, `adapters/workbuddy.js`, `adapters/lingxi.js`,
  `adapters/raccoon.js`, `adapters/doubao.js`
- `core/*.js` (login flows, local shims, Doubao auth/catalog/quota/upstream,
  WorkBuddy protocol helpers, OpenAI protocol helpers, Huawei signer)

Only the modules required by FreeModel Hub's extended account channels are
vendored so the plugin has no extra runtime dependency beyond the single
installable package.

## Local modifications (FreeModel Hub)

1. Provider id for 商汤小浣熊 (`raccoon` adapter) is exposed as
   `xiaohuanxiong` in FreeModel Hub to avoid colliding with the existing
   channel-pack `raccoon` (Raccoon Work) account provider.
2. `core/login.js`: Lingxi / Raccoon browser login now resolves the browser via
   `resolveBrowser()` first (supports Windows Edge/Chrome/Chromium paths), with
   the original macOS paths kept as fallback.

No upstream files were modified beyond that compatibility adjustment.
The MIT license and copyright notice remain in `vendor/model-gateway/LICENSE`.