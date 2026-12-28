/**
 * 数据目录与 JSON 文件持久化：临时文件 + rename 原子写，尽量收紧权限。
 * 数据目录：<DSH_HOME 或 ~/.dsh>/free-model-hub，可用 FREE_MODEL_HUB_HOME 覆盖（自测用）。
 * @module src/store.js
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { tightenFilePermissions } from './util.js'

export const FILES = { settings: 'settings.json', stats: 'stats.json', catalog: 'catalog.json' }

/** 解析数据目录（env 覆盖优先，避免自测写真实目录）。 */
export function resolveDataDir() {
  const override = process.env.FREE_MODEL_HUB_HOME
  if (override && String(override).trim()) return path.resolve(String(override).trim())
  const home = process.env.DSH_HOME && String(process.env.DSH_HOME).trim()
    ? String(process.env.DSH_HOME).trim()
    : path.join(os.homedir(), '.dsh')
  return path.join(home, 'free-model-hub')
}

/**
 * 极简 JSON 文件仓库：读一次缓存、写时临时文件 + rename。
 * 并发写由单进程内串行队列保证；跨进程写入可能被 rename 覆盖（本地单用户场景可接受）。
 */
export function createJsonFileStore(fileName, fallback) {
  const file = path.join(resolveDataDir(), fileName)
  let value = fallback
  let loaded = false
  let writeChain = Promise.resolve()

  function ensureDir() {
    fs.mkdirSync(path.dirname(file), { recursive: true })
  }

  function load() {
    if (loaded) return value
    loaded = true
    try {
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, 'utf8')
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') value = { ...fallback, ...parsed }
      }
    } catch { /* 损坏文件退回默认值，不崩 */ }
    return value
  }

  function persist(next) {
    value = next
    writeChain = writeChain.then(async () => {
      ensureDir()
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8')
      try { fs.renameSync(tmp, file) } catch (error) {
        // Windows 上 rename 偶发占用失败：退回复写目标文件。
        try { fs.copyFileSync(tmp, file); fs.unlinkSync(tmp) } catch { /* ignore */ }
      }
      try { await tightenFilePermissions(file) } catch { /* best-effort */ }
    }).catch(() => { /* 写失败不崩：内存值仍有效 */ })
    return writeChain
  }

  return {
    file,
    get: load,
    set: persist,
    /** 同步读（未加载时触发加载）。 */
    read() { return load() },
    /** 等待所有挂起的写入落盘（dispose 时调用）。 */
    async flush() { await writeChain.catch(() => {}) },
    /** 重置内存缓存并重新读盘（测试用）。 */
    reload() { loaded = false; return load() },
  }
}

/** 三个数据文件的统一入口。 */
export function createStores() {
  return {
    dataDir: resolveDataDir(),
    settings: createJsonFileStore(FILES.settings, null),
    stats: createJsonFileStore(FILES.stats, null),
    catalog: createJsonFileStore(FILES.catalog, null),
    async flush() {
      await Promise.all([
        this.settings.flush(), this.stats.flush(), this.catalog.flush(),
      ])
    },
  }
}
