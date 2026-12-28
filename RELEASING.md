# 发布指南（GitHub / DSH 插件市场 / dsh-market）

本文把「上传到 GitHub 并让其他人在 DSH 里直接安装使用」的每一步写清楚。所有命令在项目根目录执行；只需要 Node ≥ 22（DSH 自带的 node 即可）。Allusiro 换成你的 GitHub 用户名或组织名。

## 0. 先确认包里没有不该上传的东西

- 仓库里**只有**插件源码与文档（`index.js`、`client.js`、`src/`、`vendor/`、`locale/`、`docs/`、`scripts/`、`dist/`、`market/`、`package.json`、`cordis.patch.yml`、`icon.svg`、`README.md`、`CHANGELOG.md`、`LICENSE`、`RELEASING.md`、`.github/`）。
- **不要上传** `%USERPROFILE%\.dsh\` 下任何文件（`free-model-hub\settings.json` 含网关/BYOK 密钥、`free-model-hub\extended-accounts.json` 含扩展渠道登录凭据 / API Key、`channel-pack\state.json` 含账号池、credentials 库含登录凭据），也不要上传面板导出的 `fmh-channels-*.json`。它们本来就在项目目录之外。
- `docs/HANDOFF.md` 是本机开发交接记录（含本机盘符路径、进程号、排障过程，**不含密钥**）；公开仓库可以保留作为开发透明记录，也可以公开前删掉或改名。`README.md` 与 `docs/DETAIL.md` 面向使用者，可直接公开。

## 1. 上传到 GitHub

1. 在 GitHub 新建**公开**仓库，例如 `dsh-free-model-hub`（不要勾选 README/LICENSE，避免冲突）。
2. 把整个 `FreeModel Hub` 文件夹推到仓库默认分支（一般是 `main`）。有 git 时：

   ```powershell
   git init -b main
   git add .
   git commit -m "FreeModel Hub 0.6.3"
   git remote add origin https://github.com/Allusiro/dsh-free-model-hub.git
   git push -u origin main
   ```

   没有 git 也可以用 GitHub Desktop 或网页上传整个文件夹。
3. 打开 `https://github.com/Allusiro/dsh-free-model-hub` 确认 `package.json` 在仓库根目录、`dist/dsh-free-model-hub-0.6.6.tgz` 也在。

> 仓库不是 monorepo：`package.json` 就在根目录，并声明了 `dsh.bundle.patch`（`cordis.patch.yml`）——这是 `dsh plugin add` / 插件市场判定「可安装」的必要条件，已满足。

## 2. 建 GitHub Release（把 tgz 作为附件）

dsh-market 与 awesome-dsh-plugin 的安装链接都指向 Release 附件：

```
https://github.com/Allusiro/dsh-free-model-hub/releases/download/v0.6.6/dsh-free-model-hub-0.6.6.tgz
```

任选一种方式：

- **自动（已带 workflow）**：仓库推送标签 `v0.6.6`，`.github/workflows/release.yml` 会在 `windows-latest` 上运行 `scripts/build.ps1`，创建 Release 并上传 `dist/dsh-free-model-hub-0.6.6.tgz`：

  ```powershell
  git tag v0.6.6
  git push origin v0.6.6
  ```

  workflow 会校验标签与 `package.json` 的 `version` 一致。若仓库设置里 Actions 被禁用，改用下面的手动方式。
- **手动**：GitHub 仓库页 → Releases → Draft a new release → 标签填 `v0.6.6`（新建）→ 标题 `FreeModel Hub v0.6.6` → 正文粘贴 `CHANGELOG.md` 对应段落 → 把 `dist/dsh-free-model-hub-0.6.6.tgz` 拖进附件区 → Publish release。
- 发布后点开附件链接确认能下载。附件 SHA256 应与本地 `Get-FileHash dist\dsh-free-model-hub-0.6.6.tgz` 一致（Windows 上重新打包的字节数可能与其他系统略有不同，以 Release 附件为准即可）。

## 3. 生成并提交「DSH 官方发现页」索引 + dsh-market 条目

拿到要发布的那个 commit 的 40 位 SHA（GitHub 仓库页 → Commits → 复制完整 SHA，或本地 `git rev-parse HEAD`），运行：

```powershell
node scripts/market-index.mjs --owner Allusiro --repo dsh-free-model-hub --branch main --commit <40位SHA> --update-package
```

脚本会：

1. 写 `market/index.json`：DSH「插件 → 发现 → 索引源」可直接添加的 format 1 索引，git 源**钉死到该 commit**（`source: { type: "git", url, commit }`）；
2. 写 `market/awesome-dsh-plugin.yml`：dsh-market（awesome-dsh-plugin）收录条目（含指向 Release 附件的 `tarball`）；
3. 用本机 DSH 自带的官方校验器 `parseMarketIndex` 校验生成的索引（找不到 DSH 时退回内置基础校验）；
4. `--update-package` 顺手把 `package.json` 的 `repository` / `homepage` / `bugs` 填好。

然后把这次生成/更新的文件提交并推送：

```powershell
git add package.json market
git commit -m "Release index for v0.6.6"
git push
```

> 之后每次发新版：改三处版本号 → 自测/打包 → 提交并打新标签 `vX.Y.Z` → 用新标签对应的 commit SHA **重新运行** `market-index.mjs` 更新 `market/index.json` 并提交。索引里只有当前版本一个 version，旧版本没有保留条目。

### 3.1 让别人在 DSH「发现」页加你的索引源

把下面地址发给别人（或写进 README Release 说明）：

```
https://raw.githubusercontent.com/Allusiro/dsh-free-model-hub/main/market/index.json
```

DSH 里：插件 → 打开「自定义插件索引」实验开关 → 发现 → 添加索引源 → 粘贴上面的 URL。之后搜 `FreeModel Hub` 即可确认来源（Git 仓库 + commit + 路径）后安装。国内访问 raw.githubusercontent 慢时可用 jsDelivr 镜像：

```
https://cdn.jsdelivr.net/gh/Allusiro/dsh-free-model-hub@main/market/index.json
```

> 索引格式依据：DSH 用户指南「插件索引」（`@deepseek-ai/dsh-plugin-market-index` 的同名校验器）。安装时 DSH 会把它转成 `git+https://github.com/Allusiro/dsh-free-model-hub.git#<commit>` 交给插件安装器。

### 3.2 提交到 dsh-market（你机器上已装的 dshmarket 插件市场）

dsh-market 的插件列表来自精选列表 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)（网站 `awesome-dsh-plugin.com`，本市场与 dshmarket.com 自动同步）。

1. Fork `awesome-dsh-plugin/awesome-dsh-plugin`。
2. 在 `data/plugins/` 下新增一个文件，文件名 `Allusiro__dsh-free-model-hub.yml`（**不要改 README**，README 由脚本生成）。
3. 文件内容 = 第 3 步生成的 `market/awesome-dsh-plugin.yml`，形如：

   ```yaml
   url: https://github.com/Allusiro/dsh-free-model-hub
   name: Allusiro/dsh-free-model-hub
   category: model
   tarball: https://github.com/Allusiro/dsh-free-model-hub/releases/download/v0.6.6/dsh-free-model-hub-0.6.6.tgz
   description:
     en: 'Aggregate free AI models inside DeepSeek Harness: ...'
     zh: '在 DeepSeek Harness 内聚合免费 AI 模型：...'
   ```

   - `category` 用 `model`（模型与账号接入）；`description.en` 单行并以句点结尾（脚本已处理引号与结尾）；文件里**不要写注释**。
   - `icon` 是可选字段，要求 GitHub 图床上的**位图**（png/jpg/webp，不收 SVG）。本项目只有 `icon.svg`，所以不填，市场卡片会显示仓库所有者头像；想自定义可自行放一张 180×180 PNG 并加 `icon:` 一行。
4. 开 PR。CI 会检查：文件名、`url` 形状、`category`、`description.en`、`tarball` 类型，并从你的仓库读取 `package.json` 确认声明了 `dsh.bundle`（已满足）。注意 awesome-dsh-plugin 有**仓库创建满 1 天**的门槛，新仓库当天 PR 会红叉，隔天再提即可。合并后通常一天内同步到 dshmarket / 网站。

合并后，别人在 dshmarket 里搜 `FreeModel Hub` 就能一键安装：dshmarket 会优先使用条目里的 `tarball`（GitHub Release 预构建包）或直接走仓库源码（本项目是纯 JS、无构建步骤、无运行时依赖，源码安装同样可用）。

### 3.3（可选）发布到 npm

不发 npm 也能被 dshmarket 收录和用第三方索引安装；发了 npm 额外得到下载量统计，并且能被 awesome-dsh-plugin 的官方 jsDelivr 目录（`https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`）收录。

```powershell
npm login
npm publish
# 发布成功后，用 npm 源重新生成索引（不需要 commit SHA）：
node scripts/market-index.mjs --owner Allusiro --source npm --update-package
git add package.json market && git commit -m "Switch index to npm source" && git push
```

- 包已移除 `private`、带 `LICENSE`、`files` 清单已列全，`npm pack --dry-run` 可先预览内容。
- 新包名首次发布后 `dist-tags.latest` 与 tarball 可能延迟几分钟才可安装（npm 11 的已知现象）；确认 `https://registry.npmjs.org/dsh-free-model-hub` 的 `latest` 等于你的版本且 `dist.tarball` 能下载后再提交收录。

## 4. 别人怎么安装（可写进 Release 说明）

> **零额外安装**：只需要装下面任意一种方式对应的这一个插件包；不需要安装 Node.js、pnpm、第三方组件、channel-pack、`dsh-connect-model-gateway` 或任何第三方依赖。四条免费线路免 Key 即用；账号渠道所需的 channel-pack / wasm 已打进 tgz，宿主没有 上游客户端 时会自动以内置（embedded）模式挂载；7 个扩展渠道所需的适配器、浏览器登录与本地 shim 也已打进 `vendor/model-gateway/`；省 Token 所需的压缩与本地应答实现已打进 `src/` 与 `vendor/opencode-client/`。`peerDependencies` 仅声明 DSH 宿主自带的 `@deepseek-ai/*` 内置包，由宿主解析，不会额外下载。

1. **dsh-market 一键装**（收录后）：插件市场里搜 FreeModel Hub → 安装。
2. **插件管理器手动装**：下载 Release 附件 `dsh-free-model-hub-0.6.6.tgz` → DSH 插件管理 → 安装本地包；或命令行（如果装了 `dsh` CLI）：`dsh plugin --profile <profile> add https://github.com/Allusiro/dsh-free-model-hub/releases/download/v0.6.6/dsh-free-model-hub-0.6.6.tgz`。
3. **DSH 官方「发现」索引源**：添加 `https://raw.githubusercontent.com/Allusiro/dsh-free-model-hub/main/market/index.json`。
4. **直接 GitHub 源码**：`dsh plugin --profile <profile> add github:Allusiro/dsh-free-model-hub`（纯 JS，无需构建）。

安装后在 DSH 设置页打开 **FreeModel Hub** 即可使用；账号渠道在宿主没有 第三方组件 等插件时会自动以内置（embedded）方式挂载自带的 channel-pack，无需额外安装。

## 5. 发布前自检清单

- [ ] `node --check client.js`、`node --check index.js` 通过；三处版本号一致（`package.json`、`src/settings.js` 的 `VERSION`、`client.js` 两处显示）。
- [ ] 自测：`node scripts/selftest.mjs`（设 `FREE_MODEL_HUB_HOME`、`FMH_RESULTS_PATH` 指到临时目录，别指向真实数据目录）全过。
- [ ] 打包：`powershell -ExecutionPolicy Bypass -File .\scripts\build.ps1` 生成 `dist/dsh-free-model-hub-<version>.tgz`，解包检查含 `package.json`、`index.js`、`client.js`、`cordis.patch.yml`、`icon.svg`、`src/`、`vendor/channel-pack/`、`vendor/model-gateway/`、`vendor/opencode-client/`（含 `LICENSE`、`NOTICE.md`）、`locale/`、`LICENSE`、`CHANGELOG.md`、`README.md`、`docs/`。
- [ ] `market-index.mjs` 显示「DSH 官方校验器 parseMarketIndex 通过」。
- [ ] GitHub Release 附件 URL 能下载，文件名与 `dsh-free-model-hub-<version>.tgz` 一致。
- [ ] 在另一台（或干净 profile 的）DSH 上从 Release tgz / 索引源实际装一次：设置页出现 FreeModel Hub；账号渠道页顶部没有红色 connection 提示；点「添加账号」弹出登录链接；「每日签到 / 免费 API 渠道」区块显示 7 张带图标的扩展渠道卡片（不依赖宿主 connection 服务）；「省 Token」标签页能打开，总开关/档位/子开关保存后刷新仍保留，节省统计显示真实压缩字节。
- [ ] 仓库里搜一遍确认没有本机密钥、`settings.json`、`state.json`、`fmh-channels-*.json`。