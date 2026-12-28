/**
 * 用量统计：每次 adapter / 网关调用记录一条；日统计保留 30 天，recent 保留 30 条。
 * 写入防抖 1s，dispose 时 flush。
 * @module src/stats.js
 */

import { deepClone } from './util.js'
import { addSavings, describeSavingsTotal, emptySavings, savingsPercent } from './token-saver.js'

const DAY_MS = 86400000
const MAX_DAYS = 30
const MAX_RECENT = 30

export function defaultStats() {
  return {
    totals: { requests: 0, tokens: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, success: 0, errors: 0 },
    today: { date: todayKey(), requests: 0, tokens: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, success: 0, errors: 0 },
    days: [],
    recent: [],
    models: {},
    savings: emptySavings(),
  }
}

/**
 * 记录一次实际发出的请求的 Token Saver 报告（实现：按字节累计本机压缩）。
 * 每次调用都递增 calls（即使本次没有节省字节）。
 */
export function recordSavings(statsStore, report) {
  const stats = statsStore.get() ?? defaultStats()
  const next = deepClone(stats)
  next.savings = addSavings(next.savings ?? emptySavings(), report ?? {})
  statsStore.set(next)
}

/** 节省统计视图（/token-saver 的 savings 字段，含 percent 与 summary）。 */
export function savingsView(statsStore) {
  const stats = statsStore.get() ?? defaultStats()
  const total = { ...emptySavings(), ...(stats.savings ?? {}) }
  return {
    ...total,
    percent: savingsPercent(total),
    summary: describeSavingsTotal(total),
  }
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 记录一次调用。record = {ts, lane, model, ok, inputTokens, outputTokens, totalTokens, reasoningTokens, latencyMs, ttftMs, error}
 */
export function recordUsage(statsStore, record) {
  const base = defaultStats()
  const stats = statsStore.get() ?? base
  const now = Date.now()
  const ts = Number.isFinite(record?.ts) ? record.ts : now
  const lane = String(record?.lane ?? 'unknown').slice(0, 40)
  const model = String(record?.model ?? 'unknown').slice(0, 120)
  const ok = record?.ok !== false
  const input = Math.max(0, Math.trunc(record?.inputTokens ?? 0))
  const output = Math.max(0, Math.trunc(record?.outputTokens ?? 0))
  const total = Math.max(0, Math.trunc(record?.totalTokens ?? (input + output)))
  const reasoning = Math.max(0, Math.trunc(record?.reasoningTokens ?? 0))
  const latency = Math.max(0, Math.trunc(record?.latencyMs ?? 0))
  const ttft = Math.max(0, Math.trunc(record?.ttftMs ?? 0))
  const error = ok ? null : String(record?.error ?? 'error').slice(0, 300)

  const next = deepClone(stats)
  next.totals = { ...base.totals, ...(next.totals ?? {}) }
  next.today = { ...base.today, ...(next.today ?? {}) }
  next.days = Array.isArray(next.days) ? next.days : []
  next.recent = Array.isArray(next.recent) ? next.recent : []
  next.models = next.models && typeof next.models === 'object' ? next.models : {}
  const key = todayKey(new Date(ts))
  // 跨天后先重置 today，再和 totals 一起累加；否则新的一天第一条请求会被清零丢掉。
  if (next.today.date !== key) {
    next.today = { date: key, requests: 0, tokens: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, success: 0, errors: 0 }
  }
  for (const bucket of [next.totals, next.today]) {
    bucket.requests += 1
    bucket.tokens += total
    bucket.inputTokens += input
    bucket.outputTokens += output
    bucket.reasoningTokens = (bucket.reasoningTokens ?? 0) + reasoning
    if (ok) bucket.success += 1
    else bucket.errors += 1
  }
  const dayEntry = next.days.find(d => d.date === key)
  if (dayEntry) {
    dayEntry.requests = (dayEntry.requests ?? 0) + 1
    dayEntry.tokens = (dayEntry.tokens ?? 0) + total
    dayEntry.inputTokens = (dayEntry.inputTokens ?? 0) + input
    dayEntry.outputTokens = (dayEntry.outputTokens ?? 0) + output
    dayEntry.reasoningTokens = (dayEntry.reasoningTokens ?? 0) + reasoning
    dayEntry.errors = (dayEntry.errors ?? 0) + (ok ? 0 : 1)
  } else {
    next.days.unshift({ date: key, requests: 1, tokens: total, inputTokens: input, outputTokens: output, reasoningTokens: reasoning, errors: ok ? 0 : 1 })
    if (next.days.length > MAX_DAYS) next.days.length = MAX_DAYS
  }
  next.recent.unshift({
    ts, lane, model, ok, inputTokens: input, outputTokens: output,
    totalTokens: total, latencyMs: latency, ttftMs: ttft, error,
  })
  if (next.recent.length > MAX_RECENT) next.recent.length = MAX_RECENT
  const agg = next.models[model] ??= {
    id: model, lane, requests: 0, tokens: 0, inputTokens: 0, outputTokens: 0, errors: 0,
  }
  agg.requests += 1
  agg.tokens += total
  agg.inputTokens += input
  agg.outputTokens += output
  if (!ok) agg.errors += 1

  statsStore.set(next)
}

/** 统计视图（管理 API 用）。 */
export function statsView(statsStore) {
  const base = defaultStats()
  const stats = statsStore.get() ?? base
  return {
    totals: { ...base.totals, ...(stats.totals ?? {}) },
    today: { ...base.today, ...(stats.today ?? {}) },
    days: [...(stats.days ?? [])].slice().sort((a, b) => (a.date < b.date ? 1 : -1)),
    models: Object.values(stats.models ?? {}),
    recent: [...(stats.recent ?? [])],
  }
}

/** 防抖 flush 包装：dispose 时调用 flush()。 */
export function createStatsRecorder(statsStore) {
  let timer = null
  function schedule() {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => { timer = null }, 1000)
    timer.unref?.()
  }
  return {
    record(rec) { recordUsage(statsStore, rec); schedule() },
    async flush() {
      if (timer !== null) { clearTimeout(timer); timer = null }
      await statsStore.flush?.()
    },
  }
}
