#!/usr/bin/env node
/**
 * FreeModel Hub — 生成 DSH 插件市场（format 1 索引）与 dsh-market（awesome-dsh-plugin）收录条目。
 *
 * 发布到 GitHub 之后运行一次即可（全部用 Node 内置模块，无 npm 依赖）：
 *
 *   node scripts/market-index.mjs --owner <你的GitHub用户名或组织>
 *        [--repo dsh-free-model-hub] [--branch main]
 *        [--source git|npm] [--commit <40位SHA|auto>]
 *        [--timestamp <Unix秒>] [--update-package]
 *
 * 做三件事：
 *   1. 写 market/index.json —— DSH「插件 → 发现 → 索引源」可直接添加的 format 1 索引
 *      （git 源必须钉死到 40 位 commit SHA；如果已经 npm publish，可用 --source npm）。
 *   2. 写 market/awesome-dsh-plugin.yml —— 提交给 awesome-dsh-plugin（dsh-market 插件市场的
 *      数据源）的一条条目，内容原样保存为 data/plugins/<owner>__<repo>.yml 开 PR 即可。
 *   3. 校验生成的索引：本机装有 DSH 时，直接调用 DSH 自带的 @deepseek-ai/dsh-plugin-market-index
 *      校验器 parseMarketIndex() 做格式校验；找不到时退回内置基础校验。
 *
 * 加 --update-package 时还会把 package.json 的 repository / homepage / bugs 字段补上。
 *
 * 不会上传任何东西、不会读 %USERPROFILE%\.dsh 下的数据。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++ }
    else out[key] = true
  }
  return out
}

function fail(message) {
  console.error('[x] ' + message)
  process.exit(1)
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function quoteYamlSingle(text) {
  return "'" + String(text).replace(/'/g, "''") + "'"
}

function findHostValidator() {
  const candidates = []
  if (process.env.DSH_PLUGIN_MARKET_INDEX_LIB) candidates.push(process.env.DSH_PLUGIN_MARKET_INDEX_LIB)
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
    candidates.push(path.join(local, 'Programs', 'DeepSeek Harness', 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-plugin-market-index', 'lib', 'index.js'))
    candidates.push(path.join(local, 'DeepSeek Harness', 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-plugin-market-index', 'lib', 'index.js'))
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/DeepSeek Harness.app/Contents/Resources/app/dsh/node_modules/@deepseek-ai/dsh-plugin-market-index/lib/index.js')
  } else {
    candidates.push('/opt/DeepSeek Harness/resources/app/dsh/node_modules/@deepseek-ai/dsh-plugin-market-index/lib/index.js')
  }
  for (const file of candidates) {
    try { if (file && fs.existsSync(file)) return file } catch { /* ignore */ }
  }
  return null
}

const args = parseArgs(process.argv.slice(2))
const pkgPath = path.join(ROOT, 'package.json')
const pkg = readJson(pkgPath)

const owner = typeof args.owner === 'string' ? args.owner.trim() : ''
if (!owner || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner)) {
  fail('缺少或非法的 --owner。用法：node scripts/market-index.mjs --owner <你的GitHub用户名或组织> [--repo dsh-free-model-hub] [--commit <40位SHA|auto>]')
}
const repo = typeof args.repo === 'string' ? args.repo.trim() : pkg.name
if (!/^[A-Za-z0-9._-]+$/.test(repo)) fail('非法的 --repo：' + repo)
const branch = typeof args.branch === 'string' ? args.branch.trim() : 'main'
const sourceType = typeof args.source === 'string' ? args.source.trim() : 'git'
if (sourceType !== 'git' && sourceType !== 'npm') fail('--source 只能是 git 或 npm')
const name = pkg.name
const version = pkg.version
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) fail('package.json 的 version 不是合法 SemVer：' + version)

let commit = typeof args.commit === 'string' ? args.commit.trim() : ''
if (sourceType === 'git') {
  if (!commit || commit === 'auto') {
    const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' })
    if (r.status === 0 && r.stdout) commit = r.stdout.trim()
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    fail('git 源索引需要 40 位十六进制 commit SHA（--commit <sha>，或已安装 git 时用 --commit auto）。\n' +
      '    先把仓库推到 GitHub 并拿到要发布版本对应的 commit SHA（例如 GitHub 页面上的 Commits 复制完整 40 位 SHA，或本地 git rev-parse HEAD）。')
  }
}

let timestamp = typeof args.timestamp === 'string' ? Number(args.timestamp) : Math.floor(Date.now() / 1000)
if (!Number.isInteger(timestamp) || timestamp <= 0) fail('--timestamp 需要正整数（Unix 秒）')

const localeEn = readJson(path.join(ROOT, 'locale', 'en.json')).meta || {}
const localeZh = readJson(path.join(ROOT, 'locale', 'zh.json')).meta || {}
const titleEn = String(localeEn.title || 'FreeModel Hub')
const titleZh = String(localeZh.title || titleEn)
const descEn = String(localeEn.description || pkg.description || '').replace(/\s+/g, ' ').trim()
const descZh = String(localeZh.description || pkg.description || '').replace(/\s+/g, ' ').trim()
if (!descEn) fail('locale/en.json 缺少 meta.description')
if (!/[.。]$/.test(descEn)) fail('英文描述需以句点结尾（awesome-dsh-plugin 要求）：' + descEn)

const repoUrl = `https://github.com/${owner}/${repo}`
const rawBase = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}`
const iconUrl = `${rawBase}/icon.svg`
const releaseAsset = `${repoUrl}/releases/download/v${version}/${name}-${version}.tgz`

const source = sourceType === 'npm'
  ? { type: 'npm' }
  : { type: 'git', url: repoUrl, commit }

const indexObject = {
  format: 1,
  title: { en: `${titleEn} plugins`, zh: `${titleZh} 插件源` },
  description: {
    en: `Plugin index for ${titleEn} (${name}).`,
    zh: `${titleZh}（${name}）的 DSH 插件索引。`,
  },
  plugins: [
    {
      name,
      title: { en: titleEn, zh: titleZh },
      description: { en: descEn, zh: descZh },
      icon: iconUrl,
      author: typeof pkg.author === 'string' && pkg.author ? pkg.author : owner,
      homepage: `${repoUrl}#readme`,
      repository: { url: repoUrl },
      versions: [
        {
          version,
          publishTimestamp: timestamp,
          source,
          engines: { dsh: pkg.engines?.dsh || '>=0.3.0-rc.4' },
        },
      ],
    },
  ],
}

const marketDir = path.join(ROOT, 'market')
fs.mkdirSync(marketDir, { recursive: true })
const indexPath = path.join(marketDir, 'index.json')
fs.writeFileSync(indexPath, JSON.stringify(indexObject, null, 2) + '\n', 'utf8')
console.log('[ok] wrote ' + path.relative(ROOT, indexPath) + '  (' + name + '@' + version + ', ' + sourceType + ')')

// awesome-dsh-plugin / dsh-market 收录条目（PR 文件应为 data/plugins/<owner>__<repo>.yml，文件内容不含注释）
const awesomeYml = [
  `url: ${repoUrl}`,
  `name: ${owner}/${repo}`,
  'category: model',
  `tarball: ${releaseAsset}`,
  'description:',
  `  en: ${quoteYamlSingle(descEn)}`,
  `  zh: ${quoteYamlSingle(descZh)}`,
  '',
].join('\n')
const awesomePath = path.join(marketDir, 'awesome-dsh-plugin.yml')
fs.writeFileSync(awesomePath, awesomeYml, 'utf8')
console.log('[ok] wrote ' + path.relative(ROOT, awesomePath))
console.log('     dsh-market 收录 PR：在 awesome-dsh-plugin 仓库新增 data/plugins/' + owner + '__' + repo + '.yml，内容即上面这个文件。')
console.log('     Release 附件：' + releaseAsset)

if (args['update-package']) {
  pkg.repository = { type: 'git', url: `git+${repoUrl}.git` }
  pkg.homepage = `${repoUrl}#readme`
  pkg.bugs = { url: `${repoUrl}/issues` }
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
  console.log('[ok] updated package.json repository / homepage / bugs')
}

// ── 校验生成的索引 ──────────────────────────────────────────────
const indexUrl = new URL(`${rawBase}/market/index.json`)
let validatedByHost = false
const hostLib = findHostValidator()
if (hostLib) {
  try {
    const mod = await import(pathToFileURL(hostLib).href)
    const parsed = mod.parseMarketIndex(indexObject, indexUrl.href)
    validatedByHost = true
    console.log('[ok] DSH 官方校验器 parseMarketIndex 通过' + (mod.MarketIndexError ? '' : '') + '（' + hostLib + '）')
    for (const p of parsed.plugins) {
      for (const v of p.versions) {
        const target = mod.marketInstallTarget(p.name, v)
        console.log('     安装 spec：' + target.spec + (target.registry ? '  (registry: ' + target.registry + ')' : ''))
      }
    }
  } catch (error) {
    fail('DSH 官方校验器拒绝了生成的索引：' + (error && error.message ? error.message : String(error)))
  }
}
if (!validatedByHost) {
  // 基础校验（未找到宿主校验器时）
  if (indexObject.format !== 1) fail('format 必须为 1')
  if (!Array.isArray(indexObject.plugins) || indexObject.plugins.length === 0) fail('plugins 不能为空')
  for (const p of indexObject.plugins) {
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(p.name)) fail('插件 name 不是合法 npm 包名：' + p.name)
    if (!Array.isArray(p.versions) || p.versions.length === 0) fail('versions 不能为空')
    for (const v of p.versions) {
      if (!v.version || !Number.isInteger(v.publishTimestamp)) fail('版本或 publishTimestamp 非法')
      if (v.source.type === 'git') {
        if (!/^https:\/\//.test(v.source.url)) fail('git source.url 必须是 https')
        if (!/^[0-9a-f]{40}$/.test(v.source.commit)) fail('git source.commit 必须是 40 位小写十六进制')
      } else if (v.source.type !== 'npm') fail('未知 source.type：' + v.source.type)
    }
  }
  console.log('[ok] 内置基础校验通过（本机未找到 DSH 官方校验器；安装 DSH 后可用环境变量 DSH_PLUGIN_MARKET_INDEX_LIB 指定 lib/index.js 复验）')
}

console.log('')
console.log('下一步：把更新后的仓库推到 GitHub，然后：')
console.log('  1) DSH「插件 → 发现 → 添加索引源」，填：' + indexUrl.href)
console.log('     （国内访问 raw.githubusercontent 慢时可用镜像：https://cdn.jsdelivr.net/gh/' + owner + '/' + repo + '@' + branch + '/market/index.json）')
console.log('  2) dsh-market：向 https://github.com/awesome-dsh-plugin/awesome-dsh-plugin 提 PR，新增 data/plugins/' + owner + '__' + repo + '.yml（内容 = market/awesome-dsh-plugin.yml）。')
console.log('  3) 在 GitHub 为该版本建 Release（tag v' + version + '），上传附件 dist/' + name + '-' + version + '.tgz。')