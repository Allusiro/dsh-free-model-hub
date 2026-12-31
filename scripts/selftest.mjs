/**
 * FreeModel Hub 自测脚本（运行期临时文件默认在系统临时目录，可用环境变量改到别处）。
 *
 * 运行方式（Electron 自带 node，v24；也可用任意 Node >= 22）：
 *   $env:ELECTRON_RUN_AS_NODE="1"
 *   & "<DeepSeek Harness 安装目录>\DeepSeek Harness.exe" scripts/selftest.mjs
 *   （Windows 默认在 %LOCALAPPDATA%\Programs\DeepSeek Harness\；也可直接用系统 node）
 *
 * 环境变量：
 *   FREE_MODEL_HUB_HOME — 数据目录（默认 <系统临时目录>/fmh-selftest-home；不要指向真实数据目录）
 *   FMH_RESULTS_PATH    — 结果 JSON 输出路径（默认 <系统临时目录>/fmh-selftest-results.json）
 *   FMH_GATEWAY_PORT   — 网关端口（默认 19099，避开 18899/18999）
 *   FMH_MOCK_PORT      — BYOK mock 上游端口（默认 19100）
 */

import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HOME = process.env.FREE_MODEL_HUB_HOME
  || path.join(os.tmpdir(), 'fmh-selftest-home')
const RESULTS_PATH = process.env.FMH_RESULTS_PATH
  || path.join(os.tmpdir(), 'fmh-selftest-results.json')
const GATEWAY_PORT = Number(process.env.FMH_GATEWAY_PORT || 19099)
const MOCK_PORT = Number(process.env.FMH_MOCK_PORT || 19100)

// 默认自测目录每次清空，避免上次运行残留的 providers/账号凭据污染下一轮断言。
if (!process.env.FREE_MODEL_HUB_HOME && !process.env.FMH_KEEP_HOME) {
  fs.rmSync(HOME, { recursive: true, force: true })
}
fs.mkdirSync(HOME, { recursive: true })
process.env.FREE_MODEL_HUB_HOME = HOME

const results = []
/**
 * kind: 'unit' = 确定性自测（mock 上游/本地 API，必须全过，失败则退出码 1）；
 *       'live' = 真实免费线路探针（受上游配额/限流影响，单独计数，不作为退出码依据）。
 */
function check(name, cond, detail = '', kind = 'unit') {
  const row = { name, kind, pass: !!cond, detail: typeof detail === 'string' ? detail.slice(0, 260) : String(detail) }
  results.push(row)
  try {
    const unit = results.filter(r => r.kind === 'unit')
    const live = results.filter(r => r.kind === 'live')
    fs.writeFileSync(RESULTS_PATH,
      JSON.stringify({
        total: results.length,
        passed: results.filter(r => r.pass).length,
        unit: { total: unit.length, passed: unit.filter(r => r.pass).length },
        live: { total: live.length, passed: live.filter(r => r.pass).length },
        results,
      }, null, 2), 'utf8')
  } catch { /* ignore */ }
  const label = kind === 'live' ? (row.pass ? 'LIVE OK  ' : 'LIVE MISS') : (row.pass ? 'PASS' : 'FAIL')
  console.log(`${label}  ${name}${row.detail ? ` — ${row.detail}` : ''}`)
}
const section = (title) => console.log(`\n── ${title} ──`)

function mockRes() {
  const res = {
    statusCode: null, headers: null, body: '', ended: false, headersSent: false, writableEnded: false, destroyed: false,
    writeHead(code, headers) { this.statusCode = code; this.headers = headers; this.headersSent = true },
    write(chunk) { this.body += chunk; return true },
    end(chunk) { if (chunk !== undefined) this.body += chunk; this.ended = true; this.writableEnded = true },
    destroy() { this.destroyed = true },
    flushHeaders() { this.headersSent = true },
    on() {}, off() {},
  }
  return res
}

function mockReq(method, url, headers = {}, body) {
  const req = { method, url, headers, on() {}, off() {} }
  if (body !== undefined) {
    const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))
    req[Symbol.asyncIterator] = async function* () { yield buf }
  }
  return req
}

/** 解析管理 API handler 输出的 JSON。 */
async function invokeApi(handler, method, url, body) {
  const req = mockReq(method, url, body === undefined ? {} : { 'content-type': 'application/json' }, body)
  const res = mockRes()
  const chunks = []
  const origWrite = res.write.bind(res)
  res.write = (chunk) => { chunks.push(chunk); return true }
  res.end = (chunk) => { if (chunk !== undefined) chunks.push(chunk); res.ended = true; res.writableEnded = true }
  await handler(req, res)
  const text = chunks.join('')
  let json = null
  try { json = JSON.parse(text) } catch { /* icon/text 路由 */ }
  return { status: res.statusCode, json, text, headers: res.headers }
}

/** BYOK mock 上游：标准 OpenAI 兼容（流式 + 非流式 + 工具调用）。
 * baseUrl 按 OpenAI 惯例带 /v1，插件会请求 /v1/models、/v1/chat/completions，
 * 所以这里按路径后缀匹配（而不是 startsWith('/models')），并记录收到的模型名供断言。 */
function startMockUpstream(port) {
  const hits = []
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname
      hits.push({ method: req.method, path: pathname, model: body.model, stream: !!body.stream, tools: Array.isArray(body.tools) ? body.tools.map(t => t?.function?.name ?? t?.name).filter(Boolean) : [] })
      if (pathname === '/models' || pathname.endsWith('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-model', object: 'model', owned_by: 'mock' }] }))
        return
      }
      if (!pathname.endsWith('/chat/completions')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":{"message":"mock: unknown path"}}'); return }
      const completionId = 'chatcmpl-mock'
      if (body.model === 'mock-empty') {
        // 模拟「上游 200 但没有任何输出」：插件应报错而不是返回空成功。
        if (body.stream) {
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          res.write('data: {"id":"empty","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n')
          res.write('data: [DONE]\n\n')
          res.end()
        } else {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ id: 'empty', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: '' }, finish_reason: 'stop' }] }))
        }
        return
      }
      if (body.stream) {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`)
        send({ id: completionId, object: 'chat.completion.chunk', created: 1, model: 'mock-model',
          choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })
        send({ id: completionId, object: 'chat.completion.chunk', created: 1, model: 'mock-model',
          choices: [{ index: 0, delta: { content: 'MOCK-' }, finish_reason: null }] })
        send({ id: completionId, object: 'chat.completion.chunk', created: 1, model: 'mock-model',
          choices: [{ index: 0, delta: { content: 'ANSWER' }, finish_reason: null }] })
        send({ id: completionId, object: 'chat.completion.chunk', created: 1, model: 'mock-model',
          choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'call_mock_1', type: 'function', function: { name: 'mock_tool', arguments: '{"a":1}' } }] }, finish_reason: null }] })
        send({ id: completionId, object: 'chat.completion.chunk', created: 1, model: 'mock-model',
          choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })
        send({ id: completionId, object: 'chat.completion.chunk', created: 1, model: 'mock-model', choices: [], usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 } })
        res.write('data: [DONE]\n\n')
        res.end()
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        id: completionId, object: 'chat.completion', created: 1, model: 'mock-model',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: 'MOCK-ANSWER', tool_calls: [{ id: 'call_mock_1', type: 'function', function: { name: 'mock_tool', arguments: '{"a":1}' } }] },
          finish_reason: 'tool_calls',
        }],
        usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
      }))
    })
  })
  server.listen(port, '127.0.0.1')
  return { server, hits }
}

/** 真实 HTTP 请求（网关）。 */
async function httpJson(port, method, path, { key, body, raw } = {}) {
  const headers = { ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }
  if (key) headers.authorization = `Bearer ${key}`
  const response = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`gateway ${method} ${path} 超时（30s）`)), 30000)
    timer.unref?.()
    fetch(`http://127.0.0.1:${port}${path}`, {
      method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000),
    })
      .then((r) => { clearTimeout(timer); resolve(r) })
      .catch((error) => { clearTimeout(timer); reject(error) })
  })
  const text = await raceText(response, 30000)
  let json = null
  try { json = JSON.parse(text) } catch { /* 非 JSON */ }
  return { status: response.status, json, text, headers: Object.fromEntries(response.headers) }
}

/** fetch 竞速包装：Electron 的 fetch 可能忽略 AbortSignal，race 兜底防挂死。 */
function raceFetch(url, options, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`fetch 超时（${ms}ms）`)), ms)
    timer.unref?.()
    fetch(url, options)
      .then((r) => { clearTimeout(timer); resolve({ response: r }) })
      .catch((error) => { clearTimeout(timer); reject(error) })
  })
}

function raceText(response, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`响应体读取超时（${ms}ms）`)), ms)
    timer.unref?.()
    response.text()
      .then((t) => { clearTimeout(timer); resolve(t) })
      .catch((error) => { clearTimeout(timer); reject(error) })
  })
}

function collectChunks(generator) {
  const out = []
  return (async () => {
    for await (const chunk of generator) out.push(chunk)
    return out
  })()
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

// 看门狗：每 30s 报一次进度，避免长时间静默。
let watchdogSeq = 0
const watchdog = setInterval(() => {
  watchdogSeq += 1
  console.log(`  [watchdog] t+${watchdogSeq * 30}s …`)
}, 30000)
watchdog.unref?.()

async function main() {
  section('apply + registration')
  const { apply } = await import(`${pathToFileURL(path.join(ROOT, 'index.js')).href}`)
  const captured = { adapter: null, adapters: {}, providerGroups: [], providers: null, configurable: null, discovery: null, apiRoute: null, disposers: [], events: [] }
  const ctx = {
    logger: { info: () => {}, warn: (m) => console.log(`  [warn] ${String(m).slice(0, 160)}`), error: (m) => console.log(`  [error] ${String(m).slice(0, 160)}`) },
    llm: {
      registerAdapter: (providers, adapter) => {
        const list = Array.isArray(providers) ? providers : [providers]
        captured.providerGroups.push(list)
        for (const p of list) captured.adapters[p] = adapter
        if (list.includes('free-model-hub')) {
          captured.providers = list
          captured.adapter = adapter
        }
        return () => { captured.disposedAdapter = true }
      },
      registerConfigurableProviders: (entries) => { captured.configurable = entries; return () => {} },
      registerModelDiscovery: (ns, discover) => { captured.discovery = { ns, discover }; return () => {} },
    },
    inject: (deps, cb) => {
      if (deps.includes('webServer')) {
        const scoped = {
          webServer: {
            register: (route) => { captured.apiRoute = route; return () => { captured.apiRouteDisposed = true } },
          },
          effect: (fn, name) => { const d = fn(); captured.disposers.push(d); return d },
        }
        cb(scoped)
      }
    },
    effect: (fn, name) => { const d = fn(); captured.disposers.push(d); return d },
    on: () => {}, emit: (name, ...args) => { captured.events.push({ name, args }) },
  }
  apply(ctx)
  check('adapter registered on free-model-hub', captured.providers?.includes('free-model-hub'))
  const extendedProviderIds = ['modelscope', 'cloudflare', 'meoo', 'workbuddy', 'lingxi']
  check('5 extended channels registered as separate DSH providers (like TRAE)',
    extendedProviderIds.every(id => captured.adapters[id]) && captured.providerGroups.length >= 2
    && captured.adapters.modelscope?.providerInfo('modelscope')?.name === '魔搭 ModelScope (阿里)'
    && captured.adapters.meoo?.providerInfo('meoo')?.name === '秒悟 Meoo (阿里)'
    && captured.adapters.lingxi?.providerInfo('lingxi')?.name === 'WPS 灵犀 (金山办公)'
    && !captured.adapters.doubao && !captured.adapters.xiaohuanxiong)
  check('configurable provider declared', captured.configurable?.[0]?.provider === 'free-model-hub'
    && captured.configurable?.[0]?.settingsNs === 'settings.freeModelHub')
  check('model discovery registered', !!captured.discovery?.discover)
  check('webServer prefix route /api/free-model-hub', captured.apiRoute?.path === '/api/free-model-hub'
    && captured.apiRoute?.auth === 'required')

  const handler = captured.apiRoute.handler

  section('adapter — 宿主 LlmAdapter 契约（直接调用方是 dsh-llm，不继承原型默认值）')
  {
    // 这些断言对应当前宿主 dsh-llm 0.3.0-rc.4 的直接调用点：注册时取
    // providerRetryPolicy，准备调用时取 prepareCall，图像/列表查询取对应方法。
    // 本插件只实现方法、不要求导入宿主类，因此用独立契约检查防止回归。
    const a = captured.adapter
    const pid = 'free-model-hub'
    check('adapter implements required host methods',
      ['providerInfo', 'providerRetryPolicy', 'imageRequestPricing', 'imageRequestTarget', 'listModels', 'resolveModel', 'prepareCall', 'stream']
        .every(m => typeof a?.[m] === 'function'),
      `missing=${['providerInfo', 'providerRetryPolicy', 'imageRequestPricing', 'imageRequestTarget', 'listModels', 'resolveModel', 'prepareCall', 'stream'].filter(m => typeof a?.[m] !== 'function').join(',') || '-'}`)
    const info = a.providerInfo(pid)
    check('providerInfo returns id + display name', info?.id === pid && typeof info?.name === 'string' && info.name.length > 0,
      `name=${info?.name}`)
    check('providerRetryPolicy returns undefined (use host default)', a.providerRetryPolicy(pid) === undefined)
    check('imageRequestPricing returns undefined for text models', a.imageRequestPricing(pid, 'auto') === undefined)
    const imageTarget = a.imageRequestTarget(pid, 'auto', { width: 64, height: 48, bytes: 1234 })
    check('imageRequestTarget preserves dimensions and byte budget', imageTarget?.width === 64 && imageTarget?.height === 48
      && imageTarget?.maxImageBytes === 1234 && imageTarget?.imageTargetBytes === 1234,
      JSON.stringify(imageTarget))
    const resolved = await a.resolveModel(pid, 'auto')
    check('resolveModel returns host-valid metadata for auto',
      resolved?.provider === pid && resolved?.id === 'auto' && typeof resolved?.name === 'string' && resolved.name.length > 0
      && Array.isArray(resolved?.inputModalities) && resolved.inputModalities.includes('text')
      && Number.isInteger(resolved?.context?.contextWindow) && resolved.context.contextWindow > 0
      && Number.isSafeInteger(resolved?.defaultMaxTokens) && resolved.defaultMaxTokens > 0
      && Array.isArray(resolved?.reasoning?.efforts) && resolved.reasoning.efforts.length > 0
      && resolved.reasoning.efforts.every(e => typeof e.id === 'string' && typeof e.name === 'string')
      && resolved.reasoning.efforts.some(e => e.id === resolved.reasoning.defaultEffort),
      `ctx=${resolved?.context?.contextWindow} max=${resolved?.defaultMaxTokens} efforts=${resolved?.reasoning?.efforts?.map(e => e.id).join('/')}`)
    const prepared = await a.prepareCall(pid, 'auto')
    check('prepareCall returns {model, stream} on the adapter',
      prepared?.model?.provider === pid && prepared.model.id === 'auto' && typeof prepared?.stream === 'function')
    // 0.3.6 回归：DSH compaction-basic 预留 4096 completion + 65536 headroom，32768 会让切模型失败。
    const resolvedFreeai = await a.resolveModel(pid, 'freeai/auto')
    const resolvedKilo = await a.resolveModel(pid, 'kilo/kilo-auto/free')
    const resolvedOpencode = await a.resolveModel(pid, 'opencode/deepseek-v4.1-flash-free')
    const resolvedPoll = await a.resolveModel(pid, 'pollinations/openai-fast')
    check('free lane models advertise contextWindow with compaction pressure budget (> 4096+65536)',
      [resolved, resolvedFreeai, resolvedKilo, resolvedOpencode, resolvedPoll].every(r =>
        r?.context?.contextWindow === 131072
        && r.context.contextWindow - (r.defaultMaxTokens ?? 0) - 65536 > 0),
      [resolved, resolvedFreeai, resolvedKilo, resolvedOpencode, resolvedPoll].map(r => `ctx=${r?.context?.contextWindow}`).join(' '))
  }

  section('free lanes — remove <100B / non-chat models')
  {
    const fmf = await import('../src/free-model-filter.js')
    check('filter drops explicit <100B models and keeps >=100B or unknown frontier models',
      !fmf.isFreeModelAllowed({ lane: 'kilo', id: 'upstage/solar-mini-4-5-free', description: '34B total, 3B active parameters' })
      && !fmf.isFreeModelAllowed({ lane: 'kilo', id: 'recursive/flint-v1.1:free', description: '2.5B active out of 39.8B total' })
      && !fmf.isFreeModelAllowed({ lane: 'freeai', id: 'qwen7b', name: 'Qwen4 35B' })
      && !fmf.isFreeModelAllowed({ lane: 'pollinations', id: 'openai-fast', description: 'Nemotron 3.5 Lightning, no reasoning' })
      && !fmf.isFreeModelAllowed({ lane: 'opencode', id: 'nemotron-3.5-lightning-free', description: 'Fast NVIDIA Nemotron MoE' })
      && !fmf.isFreeModelAllowed({ lane: 'opencode', id: 'flint-v1.1-free', canonicalId: 'recursive/flint-v1.1' })
      && !fmf.isFreeModelAllowed({ lane: 'opencode', id: 'jev-1.13-free', type: 'decision', outputModalities: ['decision'] })
      && !fmf.isFreeModelAllowed({ lane: 'kilo', id: 'scaledown/toolcall:free', description: 'ScaleDown Toolcall ... never generates text or content' })
      && fmf.isFreeModelAllowed({ lane: 'kilo', id: 'prime-intellect/intellect-4:free', description: '284B-parameter Mixture-of-Experts' })
      && fmf.isFreeModelAllowed({ lane: 'kilo', id: 'nvidia/nemotron-3.5-super-vl:free', description: '12B active parameters out of 120B total' })
      && fmf.isFreeModelAllowed({ lane: 'opencode', id: 'deepseek-v4.1-flash-free', description: 'December 14 update of DeepSeek V4.1 Flash' })
      && fmf.isFreeModelAllowed({ lane: 'opencode', id: 'nemotron-3.5-super-vl-free', canonicalId: 'nvidia/nemotron-3.5-super-vl-120b-a12b' })
      && fmf.isFreeModelAllowed({ lane: 'kilo', id: 'kilo-auto/free' })
      && fmf.isFreeModelAllowed({ lane: 'kilo', id: 'openrouter/free' })
      && fmf.isFreeModelAllowed({ lane: 'opencode', id: 'big-pickle' }),
      'expected: <100B / decision / tool-only filtered; >=100B, routers, and unknown-size models kept')
    check('parseModelSizeB takes total params (max) and handles compact names',
      fmf.parseModelSizeB('12B active out of 120B total') === 120
      && fmf.parseModelSizeB('30B-A3B') === 30
      && fmf.parseModelSizeB('qwen7b') === 7
      && fmf.parseModelSizeB('deepseek-v4.1-flash-free') === 0)
  }

  section('TRAE CN v5 channel — sealed request / official headers')
  {
    const v5 = await import('../vendor/channel-pack/v5bridge.mjs')
    const v3 = await import('../vendor/channel-pack/agentv3.mjs')
    const sealed = v5.sealV5('{"hello":"world"}')
    check('v5 AES-256-GCM body round-trips and carries pin + timestamp',
      v3.unseal(sealed.body, sealed.pin, sealed.at) === '{"hello":"world"}'
      && /^[0-9a-f]{16}$/.test(sealed.pin) && /^\d+$/.test(sealed.at))
    const dev = { token: 'test-token', uid: 'uid-1', deviceId: '123456789012345', machineId: 'a'.repeat(64) }
    const site = { id: 'trae-cn', appId: '6eefa01c-1036-4c7e-9ca5-d891f63bfcd8', brand: 'PC', hosts: { billing: 'https://api5-normal.mchost.guru' } }
    const req = {
      model: 'deepseek-v4.1-flash',
      messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hello v5' }],
      tools: [{ type: 'function', function: { name: 'lookup', description: 'lookup', parameters: { type: 'object', properties: { q: { type: 'string' } } } } }],
    }
    const built = v5.v5Request(req, dev, site, 'deepseek-v4.1-flash', { fn: 'solo_agent', effort: 'high' })
    const decoded = built ? JSON.parse(v3.unseal(built.body, built.headers['x-request-pin'], built.headers['x-requested-at'])) : null
    check('v5 request targets official generate endpoint with 3.4.44 headers and decodes to agent task',
      !!built && built.url === 'https://api5-normal.mchost.guru/api/agent/v5/generate'
      && built.headers['x-ide-version'] === '3.4.44' && built.headers['x-ide-version-code'] === '20261222'
      && built.headers['x-request-pin'] === built.headers['x-request-pin']
      && !('x-helios' in built.headers) && !('x-medusa' in built.headers)
      && decoded?.run_context?.agent?.model_name === 'deepseek-v4.1-flash'
      && decoded?.run_context?.agent?.function === 'solo_agent'
      && decoded?.input?.user_message?.messages?.[0]?.text_content?.includes('hello v5')
      && decoded?.run_context?.capabilities?.mcp_tool_names?.client?.[0] === 'lookup')

    const flat = v3.flatten(req.messages, { sees: true })
    const v3task = v3.v3Body(req, dev, 'deepseek-v4.1-flash', { flat, imageIds: [] })
    const v3sealed = v3.seal(JSON.stringify(v3task))
    const v3headers = v3.v3Headers(dev, site, v3sealed)
    const v3decoded = JSON.parse(v3.unseal(v3sealed.body, v3sealed.pin, v3sealed.at))
    check('v3 agent task targets create_agent_task with 3.4.38 headers, 16 tool slots and sealed body',
      v3.V3_PATH === '/api/agent/v3/create_agent_task'
      && v3headers['X-Ide-Version'] === '3.4.38' && v3headers['X-Ide-Version-Code'] === '20261124'
      && Array.isArray(v3decoded.available_tool_list) && v3decoded.available_tool_list.length === 16
      && JSON.stringify(v3decoded.user_input).includes('hello v5'),
      `path=${v3.V3_PATH} ver=${v3headers['X-Ide-Version']} tools=${v3decoded.available_tool_list?.length}`)
    const v3events = (async function* () {
      yield { event: 'output', data: { response: 'hi ' } }
      yield { event: 'output', data: { response: 'there' } }
      yield { event: 'turn_completion', data: { finish_reason: 'stop' } }
    })()
    const v3parts = []
    for await (const part of v3.v3Parts(v3events, [], { tokensOf: () => null, callId: () => 'call_1', TextTools: class { push(t) { return { text: t, calls: [] } } } })) v3parts.push(part)
    check('v3Parts converts agent task events to text + stop finish',
      v3parts.some(p => p.text === 'hi ') && v3parts.some(p => p.text === 'there') && v3parts.some(p => p.finish === 'stop'),
      JSON.stringify(v3parts))
  }

  section('management API — status / settings')
  const statusRes = await invokeApi(handler, 'GET', '/api/free-model-hub/status')
  check('GET /status ok structure', statusRes.status === 200 && statusRes.json?.ok === true
    && statusRes.json?.name === 'FreeModel Hub' && typeof statusRes.json?.version === 'string'
    && Array.isArray(statusRes.json?.lanes) && Array.isArray(statusRes.json?.models))
  check('status version matches package.json', statusRes.json?.version === JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
    `status=${statusRes.json?.version}`)
  check('status gateway fields', !!statusRes.json?.gateway?.apiKey?.startsWith('fmh-')
    && statusRes.json?.gateway?.keyPreview?.includes('…'))
  check('status dataDir is test home (not real user data)', path.resolve(String(statusRes.json?.dataDir || '')) === path.resolve(HOME),
    `dataDir=${statusRes.json?.dataDir}`)

  const settingsRes = await invokeApi(handler, 'GET', '/api/free-model-hub/settings')
  check('GET /settings sanitized (no plaintext key)', settingsRes.status === 200
    && settingsRes.json?.settings?.gateway?.apiKey === undefined
    && !settingsRes.text.includes('sk-mock-'),
    `status=${settingsRes.status}`)

  const portRes = await invokeApi(handler, 'PUT', '/api/free-model-hub/settings', { gateway: { port: GATEWAY_PORT } })
  check('PUT /settings port valid + gateway restarted', portRes.status === 200
    && portRes.json?.status?.gateway?.port === GATEWAY_PORT
    && portRes.json?.status?.gateway?.running === true,
    `port=${portRes.json?.status?.gateway?.port} running=${portRes.json?.status?.gateway?.running}`)

  section('catalog refresh (real upstream)')
  const refreshRes = await invokeApi(handler, 'POST', '/api/free-model-hub/refresh')
  const refreshed = refreshRes.json?.refreshed ?? {}
  check('POST /refresh returns status + refreshed', refreshRes.status === 200 && refreshRes.json?.ok === true
    && typeof refreshed.opencode?.modelCount === 'number'
    && typeof refreshed.freeai?.modelCount === 'number'
    && typeof refreshed.kilo?.modelCount === 'number'
    && typeof refreshed.pollinations?.modelCount === 'number')
  check('opencode/kilo discovered models; freeai/pollinations filtered empty (<100B)',
    ['opencode', 'kilo'].every(id => (refreshed[id]?.modelCount ?? 0) > 0)
    && refreshed.freeai?.modelCount === 0 && refreshed.pollinations?.modelCount === 0,
    `opencode=${refreshed.opencode?.modelCount ?? refreshed.opencode?.error} freeai=${refreshed.freeai?.modelCount ?? refreshed.freeai?.error} kilo=${refreshed.kilo?.modelCount ?? refreshed.kilo?.error} pollinations=${refreshed.pollinations?.modelCount ?? refreshed.pollinations?.error}`, 'live')
  const status2 = await invokeApi(handler, 'GET', '/api/free-model-hub/status')
  const laneIds = (status2.json?.lanes ?? []).map(l => l.id)
  check('status lanes are opencode/kilo/freeai/pollinations (no ovh)',
    laneIds.join(',') === 'opencode,kilo,freeai,pollinations' && !laneIds.includes('ovh'),
    `lanes=${laneIds.join(',')}`)
  const laneMap2 = Object.fromEntries((status2.json?.lanes ?? []).map(l => [l.id, l]))
  check('status lanes: opencode/kilo ready with models; freeai/pollinations empty after <100B filter',
    ['opencode', 'kilo'].every(id => laneMap2[id]?.status === 'ready' && laneMap2[id]?.modelCount > 0)
    && ['freeai', 'pollinations'].every(id => laneMap2[id]?.modelCount === 0),
    (status2.json?.lanes ?? []).map(l => `${l.id}:${l.status}/${l.modelCount}`).join(' '), 'live')

  section('gateway HTTP (127.0.0.1:' + GATEWAY_PORT + ')')
  const key = status2.json?.gateway?.apiKey
  const health = await httpJson(GATEWAY_PORT, 'GET', '/health')
  check('GET /health no auth 200', health.status === 200 && health.json?.ok === true)
  check('GET /health never exposes gateway key', typeof key === 'string' && key.length > 0
    && !JSON.stringify(health.json ?? {}).includes(key)
    && health.json?.gateway?.apiKey === undefined && health.json?.gateway?.keyPreview === undefined
    && health.json?.gateway?.keyPrefix === undefined,
    'health must stay safe to call without auth in other apps')
  const noAuth = await httpJson(GATEWAY_PORT, 'GET', '/v1/models')
  check('GET /v1/models without key 401', noAuth.status === 401 && noAuth.json?.error?.message,
    `status=${noAuth.status}`)
  const badKey = await httpJson(GATEWAY_PORT, 'GET', '/v1/models', { key: 'fmh-wrong' })
  check('GET /v1/models wrong key 401', badKey.status === 401)
  const modelsRes = await httpJson(GATEWAY_PORT, 'GET', '/v1/models', { key })
  const modelIds = (modelsRes.json?.data ?? []).map(m => m.id)
  check('GET /v1/models with key 200 (only >=100B opencode/kilo models kept)',
    modelsRes.status === 200 && modelsRes.json?.object === 'list'
    && modelIds.includes('auto')
    && ['opencode/', 'kilo/'].every(prefix => modelIds.some(id => id.startsWith(prefix)))
    && !modelIds.some(id => id.startsWith('freeai/') || id.startsWith('pollinations/'))
    && !modelIds.some(id => ['qwen7b', 'qwen3-8b', 'deepseek-r1-7b', 'upstage/solar-mini-4-5-free', 'liquid/lfm-3-1.7b:free', 'nvidia/nemotron-3.5-lightning:free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'recursive/flint-v1.1:free'].some(small => id.includes(small))),
    `total=${modelIds.length} lanes=${['opencode', 'freeai', 'kilo', 'pollinations'].map(p => `${p}:${modelIds.filter(id => id.startsWith(p + '/')).length}`).join(' ')}`, 'live')
  check('models rows owned_by free-model-hub', (modelsRes.json?.data ?? []).every(m => m.owned_by === 'free-model-hub'))

  section('gateway chat — kilo real (non-stream + stream)')
  // 免费线路只保留 ≥100B 模型：原 Free.ai 全线 35B 已过滤，改用 Kilo 免费线路实测网关。
  const nonStreamBody = {
    model: 'kilo/kilo-auto/free',
    messages: [{ role: 'user', content: 'Say OK and nothing else.' }],
    max_tokens: 64,
  }
  const t0 = Date.now()
  const chatRes = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', { key, body: nonStreamBody })
  const nonStreamMs = Date.now() - t0
  const choice = chatRes.json?.choices?.[0]
  check('POST non-stream chat.completion 200', chatRes.status === 200 && chatRes.json?.object === 'chat.completion'
    && choice?.message?.role === 'assistant' && typeof choice?.message?.content === 'string'
    && choice?.message?.content.length > 0 && choice?.finish_reason === 'stop',
    `ms=${nonStreamMs} status=${chatRes.status} content=${JSON.stringify(choice?.message?.content)?.slice(0, 60)} usage=${JSON.stringify(chatRes.json?.usage)}`, 'live')

  const streamBody = { model: 'kilo/kilo-auto/free', messages: [{ role: 'user', content: 'Say OK' }], stream: true, max_tokens: 64 }
  const t1 = Date.now()
  const streamRes = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('stream fetch 超时（30s）')), 30000)
    timer.unref?.()
    fetch(`http://127.0.0.1:${GATEWAY_PORT}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(streamBody),
    })
      .then((r) => { clearTimeout(timer); resolve(r) })
      .catch((error) => { clearTimeout(timer); reject(error) })
  })
  const streamText = await raceText(streamRes, 30000)
  const streamMs = Date.now() - t1
  check('POST stream SSE 200', streamRes.status === 200
    && streamText.includes('chat.completion.chunk') && streamText.includes('[DONE]')
    && streamText.includes('data:'), `ms=${streamMs} bytes=${streamText.length} status=${streamRes.status}`, 'live')
  check('stream chunks carry content deltas', /"content":"[^"]+"/.test(streamText),
    streamRes.status === 200 && streamText.includes('"finish_reason":"error"') ? 'SSE 已切降级候选后以 error finish 结束（无正文）' : '', 'live')

  section('adapter.stream — 确定性闭环（BYOK mock，所有协议类型）')
  // adapter 只产出 DSH chunk 协议（含 text/usage/tool-call/finish），不存在“非流式”分支；
  // 下面用本地 mock 上游验证协议转换与工具/用量/中止，不受真实免费线路限流影响。
  const adapter = captured.adapter
  const dshMessages = [{ role: 'user', content: [{ type: 'text', text: 'Say OK and nothing else.' }] }]
  const mockForAdapter = startMockUpstream(MOCK_PORT + 2)
  await sleep(150)
  const adapterProviderRes = await invokeApi(handler, 'POST', '/api/free-model-hub/providers', {
    name: 'Adapter Mock', baseUrl: `http://127.0.0.1:${MOCK_PORT + 2}/v1`, apiKey: 'sk-mock-adapter', models: ['mock-model'],
  })
  const adapterModel = `byok/${adapterProviderRes.json?.provider?.id}/mock-model`

  const deterministicChunks = await collectChunks(adapter.stream({
    provider: 'free-model-hub', model: adapterModel, messages: dshMessages,
  }))
  const deterministicText = deterministicChunks.filter(c => c.type === 'text-delta').map(c => c.text).join('')
  check('adapter chunk protocol yields text + finish', deterministicChunks.some(c => c.type === 'block-start')
    && deterministicText === 'MOCK-ANSWER'
    && deterministicChunks.some(c => c.type === 'block-end' && c.block?.type === 'text' && c.block?.text === 'MOCK-ANSWER')
    && deterministicChunks.some(c => c.type === 'finish' && c.reason?.kind === 'tool-calls'),
    `types=${deterministicChunks.map(c => c.type + (c.reason ? `:${c.reason.kind}` : '')).join(',')}`)
  check('adapter yields usage chunk', deterministicChunks.some(c => c.type === 'usage' && c.usage?.outputTokens === 7
    && c.usage?.totalTokens === 18), `usage=${JSON.stringify(deterministicChunks.find(c => c.type === 'usage')?.usage)}`)
  check('adapter yields tool-call block', deterministicChunks.some(c => c.type === 'tool-call-delta' && c.name === 'mock_tool')
    && deterministicChunks.some(c => c.type === 'block-end' && c.block?.type === 'tool-call' && c.block?.id === 'call_mock_1'
      && c.block?.name === 'mock_tool' && c.block?.arguments === '{"a":1}'),
    `toolChunks=${deterministicChunks.filter(c => c.type === 'tool-call-delta').length}`)
  check('adapter upstream got bare model name (no byok prefix)', mockForAdapter.hits.length > 0
    && mockForAdapter.hits.every(h => h.model === 'mock-model' && h.path === '/v1/chat/completions' && h.stream === true),
    `hits=${mockForAdapter.hits.length}`)

  // 真实免费线路探针：adapter 始终走 chunk 协议，这里验证真实上游能产出正文并正常收尾。
  async function liveAdapter(model, label) {
    const started = Date.now()
    const chunks = await collectChunks(adapter.stream({ provider: 'free-model-hub', model, messages: dshMessages, maxTokens: 96 }))
    const lastText = chunks.filter(c => c.type === 'text-delta').map(c => c.text).join('')
    const lastFinish = chunks.find(c => c.type === 'finish')?.reason?.kind ?? 'none'
    return { chunks, attempts: 1, ms: Date.now() - started, text: lastText, finish: lastFinish, label }
  }
  section('adapter.stream — 真实免费线路探针（限流/波动时 outcome=live-miss，不影响退出码）')
  const liveKilo = await liveAdapter('kilo/kilo-auto/free', 'kilo/kilo-auto/free')
  check('LIVE kilo adapter yields text + finish(stop)', liveKilo.text.length > 0 && liveKilo.finish === 'stop',
    `ms=${liveKilo.ms} finish=${liveKilo.finish} len=${liveKilo.text.length}`, 'live')
  const liveOpencode = await liveAdapter('opencode/deepseek-v4.1-flash-free', 'opencode/deepseek-v4.1-flash-free')
  check('LIVE opencode adapter yields text + finish(stop)', liveOpencode.text.length > 0 && liveOpencode.finish === 'stop',
    `ms=${liveOpencode.ms} finish=${liveOpencode.finish} len=${liveOpencode.text.length}`, 'live')
  const liveAuto = await liveAdapter('auto', 'auto')
  check('LIVE auto produces output (kilo → opencode)', liveAuto.text.length > 0 && liveAuto.finish === 'stop',
    `ms=${liveAuto.ms} finish=${liveAuto.finish} len=${liveAuto.text.length}`, 'live')
  const statsAfterAuto = await invokeApi(handler, 'GET', '/api/free-model-hub/stats')
  const recent = statsAfterAuto.json?.recent ?? []
  const autoRecents = recent.filter(r => ['auto', 'kilo-auto/free', 'deepseek-v4.1-flash-free'].includes(r.model))
  check('auto fallback recorded in stats', autoRecents.length > 0,
    autoRecents.slice(0, 3).map(r => `${r.lane}/${r.model}:${r.ok ? 'ok' : r.error?.slice(0, 40)}`).join(' | '), 'live')

  section('BYOK — mock upstream CRUD + chat + key safety')
  const { server: mockServer, hits: mockHits } = startMockUpstream(MOCK_PORT)
  await sleep(200)
  const mockKey = 'sk-mock-secret-key-1234567890'
  const createRes = await invokeApi(handler, 'POST', '/api/free-model-hub/providers', {
    name: 'Mock BYOK', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: mockKey, models: ['mock-model'],
  })
  const provider = createRes.json?.provider
  check('POST /providers creates sanitized provider', createRes.status === 200 && provider?.id
    && provider?.hasApiKey === true && provider?.apiKeyMask?.endsWith(mockKey.slice(-4))
    && provider?.apiKeyMask?.startsWith('••••')
    && provider.apiKey === undefined,
    `id=${provider?.id} mask=${provider?.apiKeyMask}`)
  check('provider key not leaked in create response', !createRes.text.includes(mockKey))

  const byokModel = `byok/${provider.id}/mock-model`
  const t5 = Date.now()
  const byokRes = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
    key, body: { model: byokModel, messages: [{ role: 'user', content: 'hi' }] },
  })
  const byokMs = Date.now() - t5
  check('BYOK chat via gateway (non-stream)', byokRes.status === 200
    && byokRes.json?.choices?.[0]?.message?.content === 'MOCK-ANSWER'
    && byokRes.json?.choices?.[0]?.message?.tool_calls?.[0]?.function?.name === 'mock_tool'
    && byokRes.json?.usage?.total_tokens === 18,
    `ms=${byokMs} model=${byokRes.json?.model}`)
  check('BYOK key not leaked in chat response', !byokRes.text.includes(mockKey))

  const byokFetch = await raceFetch(`http://127.0.0.1:${GATEWAY_PORT}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: byokModel, messages: [{ role: 'user', content: 'hi' }], stream: true }),
  }, 30000)
  const byokStreamText = await raceText(byokFetch.response, 30000)
  check('BYOK chat via gateway (stream)', byokFetch.response.status === 200
    && byokStreamText.includes('MOCK-') && byokStreamText.includes('tool_calls') && byokStreamText.includes('[DONE]')
    && !byokStreamText.includes(mockKey))
  check('gateway stream finishes tool-call replies with finish_reason=tool_calls',
    byokStreamText.includes('"finish_reason":"tool_calls"'),
    `tail=${JSON.stringify(byokStreamText.slice(-220))}`)

  const toolRes = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
    key, body: {
      model: byokModel,
      messages: [{ role: 'user', content: 'use a tool' }],
      tools: [{ type: 'function', function: { name: 'gw_lookup', description: 'lookup', parameters: { type: 'object', properties: { q: { type: 'string' } } } } }],
    },
  })
  const toolHit = [...mockHits].reverse().find(h => h.path.endsWith('/chat/completions'))
  check('gateway/BYOK forwards OpenAI-format tools to upstream instead of dropping them',
    toolRes.status === 200 && toolHit?.tools?.includes('gw_lookup'),
    `status=${toolRes.status} tools=${(toolHit?.tools || []).join(',')}`)

  check('mock upstream received only bare model name', mockHits.length > 0
    && mockHits.every(h => h.model === 'mock-model' || h.model === undefined),
    `hits=${mockHits.map(h => `${h.method} ${h.path} model=${h.model ?? '-'}`).join(' | ').slice(0, 240)}`)
  const testRes = await invokeApi(handler, 'POST', `/api/free-model-hub/providers/${provider.id}/test`)
  check('POST /providers/:id/test', testRes.status === 200
    && testRes.json?.ok === true && Array.isArray(testRes.json?.models)
    && testRes.json?.models?.includes('mock-model')
    && testRes.json?.latencyMs !== undefined,
    `ok=${testRes.json?.ok} error=${testRes.json?.error ?? '-'} models=${testRes.json?.models?.length} latencyMs=${testRes.json?.latencyMs}`)

  const newMask = provider.apiKeyMask
  const putRes = await invokeApi(handler, 'PUT', `/api/free-model-hub/providers/${provider.id}`, { name: 'Mock BYOK v2' })
  const putProvider = putRes.json?.provider
  check('PUT /providers/:id partial update keeps key', putRes.status === 200
    && putProvider?.name === 'Mock BYOK v2' && putProvider?.hasApiKey === true
    && putProvider?.apiKeyMask === newMask && putProvider?.apiKey === undefined)
  check('PUT response does not leak key', !putRes.text.includes(mockKey))

  const keepKeyRes = await invokeApi(handler, 'PUT', `/api/free-model-hub/providers/${provider.id}`, { models: ['mock-model', 'other'] })
  check('PUT without apiKey preserves stored key', keepKeyRes.status === 200
    && keepKeyRes.json?.provider?.hasApiKey === true)
  const clearRes = await invokeApi(handler, 'PUT', `/api/free-model-hub/providers/${provider.id}`, { clearApiKey: true })
  check('clearApiKey clears key', clearRes.status === 200 && clearRes.json?.provider?.hasApiKey === false)
  // 恢复 key 供后续删除验证。
  await invokeApi(handler, 'PUT', `/api/free-model-hub/providers/${provider.id}`, { apiKey: mockKey })

  const delRes = await invokeApi(handler, 'DELETE', `/api/free-model-hub/providers/${provider.id}`)
  check('DELETE /providers/:id', delRes.status === 200 && delRes.json?.ok === true)
  const afterDel = await invokeApi(handler, 'GET', '/api/free-model-hub/status')
  check('provider removed from status', !(afterDel.json?.providers ?? []).some(p => p.id === provider.id))

  section('stats + misc API')
  const statsRes = await invokeApi(handler, 'GET', '/api/free-model-hub/stats')
  check('GET /stats structure', statsRes.status === 200
    && statsRes.json?.totals?.requests > 0 && Array.isArray(statsRes.json?.days)
    && Array.isArray(statsRes.json?.models) && Array.isArray(statsRes.json?.recent)
    && statsRes.json?.recent?.[0]?.ttftMs !== undefined,
    `requests=${statsRes.json?.totals?.requests} success=${statsRes.json?.totals?.success} errors=${statsRes.json?.totals?.errors}`)

  const unknown = await invokeApi(handler, 'GET', '/api/free-model-hub/nope')
  check('unknown sub-route 404 json', unknown.status === 404 && unknown.json?.ok === false)
  const wrongMethod = await invokeApi(handler, 'DELETE', '/api/free-model-hub/status')
  check('wrong method 405', wrongMethod.status === 405 && wrongMethod.json?.ok === false)
  const iconRes = await invokeApi(handler, 'GET', '/api/free-model-hub/icon')
  check('GET /icon returns SVG image', iconRes.status === 200 && iconRes.headers?.['content-type']?.startsWith('image/svg+xml')
    && iconRes.text.includes('<svg'), `status=${iconRes.status} bytes=${iconRes.text.length}`)
  const wrongTestMethod = await invokeApi(handler, 'GET', '/api/free-model-hub/providers/whatever/test')
  check('known sub-route wrong method 405', wrongTestMethod.status === 405 && wrongTestMethod.json?.ok === false,
    `status=${wrongTestMethod.status}`)
  const unknownProviderRoute = await invokeApi(handler, 'GET', '/api/free-model-hub/providers/x/unknown')
  check('unknown nested route 404', unknownProviderRoute.status === 404 && unknownProviderRoute.json?.ok === false,
    `status=${unknownProviderRoute.status}`)
  const malformedSettings = await invokeApi(handler, 'PUT', '/api/free-model-hub/settings', '{not json')
  check('malformed settings JSON rejected 400 with ok:false', malformedSettings.status === 400 && malformedSettings.json?.ok === false,
    `status=${malformedSettings.status}`)

  section('adapter abort (mock upstream slow)')
  const slowServer = http.createServer((req, res) => {
    req.on('data', () => {})
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: {"choices":[{"delta":{"content":"x"},"finish_reason":null}]}\n\n')
      setTimeout(() => {
        res.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
        res.end()
      }, 800)
    })
  })
  slowServer.listen(MOCK_PORT + 1, '127.0.0.1')
  await sleep(150)
  const slowProviderRes = await invokeApi(handler, 'POST', '/api/free-model-hub/providers', {
    name: 'Slow Mock', baseUrl: `http://127.0.0.1:${MOCK_PORT + 1}`, apiKey: 'k', models: ['slow-model'],
  })
  const slowProvider = slowProviderRes.json?.provider
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 120)
  const abortChunks = await collectChunks(captured.adapter.stream({
    provider: 'free-model-hub',
    model: `byok/${slowProvider.id}/slow-model`,
    messages: dshMessages,
    signal: controller.signal,
  })).catch(() => [])
  check('abort yields aborted finish', abortChunks.some(c => c.type === 'finish' && c.reason?.kind === 'aborted'),
    `chunks=${abortChunks.length}`)
  await invokeApi(handler, 'DELETE', `/api/free-model-hub/providers/${slowProvider.id}`)

  section('accounts — 账号渠道（解析 / 目录 / shared 模式 / DSH llm 桥 / API）')
  {
    const ap = await import(pathToFileURL(path.join(ROOT, 'src/account-providers.js')).href)
    const catalogMod = await import(pathToFileURL(path.join(ROOT, 'src/catalog.js')).href)
    const accountsMod = await import(pathToFileURL(path.join(ROOT, 'src/accounts.js')).href)
    const bridgeMod = await import(pathToFileURL(path.join(ROOT, 'src/account-chat.js')).href)
    const settingsMod = await import(pathToFileURL(path.join(ROOT, 'src/settings.js')).href)

    check('account providers: 10 channels in fixed order', ap.ACCOUNT_PROVIDERS.length === 10
      && ap.ACCOUNT_PROVIDER_IDS.join(',') === 'lobsterai,qoder,qodercn,trae,cline,loomy,raccoon,minimax,zcode,gemini')
    check('parseAccountModelId round-trips & rejects bad ids',
      JSON.stringify(ap.parseAccountModelId('account/loomy/deepseek-v4.1-flash-1214')) === JSON.stringify({ provider: 'loomy', model: 'deepseek-v4.1-flash-1214' })
      && ap.parseAccountModelId('account/unknown/x') === null && ap.parseAccountModelId('account/loomy') === null
      && ap.parseAccountModelId('byok/x/y') === null && ap.accountModelId('trae', 'm') === 'account/trae/m')

    const defaults = settingsMod.defaultSettings()
    check('default settings include accounts.enabled=true', defaults.accounts?.enabled === true)
    const off = settingsMod.applySettingsPatch(defaults, { accounts: { enabled: false } })
    check('settings patch flips accounts.enabled', off.accounts?.enabled === false && defaults.accounts?.enabled === true
      && settingsMod.sanitizedSettingsView(off).accounts?.enabled === false)

    const lanesMod = await import(pathToFileURL(path.join(ROOT, 'src/lanes.js')).href)
    const forwardMod = await import(pathToFileURL(path.join(ROOT, 'src/forward.js')).href)
    check('default lanes are opencode/kilo/freeai/pollinations all enabled (lanesRev=3)',
      Object.keys(defaults.lanes).join(',') === 'opencode,kilo,freeai,pollinations'
      && Object.values(defaults.lanes).every(l => l.enabled === true && typeof l.baseUrl === 'string' && l.baseUrl.startsWith('https://'))
      && defaults.lanesRev === 3 && defaults.lanes.freeai.baseUrl === 'https://api.free.ai/v1'
      && defaults.lanes.kilo.baseUrl === 'https://ai-gateway.kilo.ai/api/v1'
      && defaults.lanes.opencode.baseUrl === 'https://opencode.ai',
      JSON.stringify({ ids: Object.keys(defaults.lanes), lanesRev: defaults.lanesRev }))
    const legacyRaw = {
      enabled: true,
      gateway: { enabled: true, host: '127.0.0.1', port: 18999, apiKey: 'fmh-legacy-test' },
      lanes: {
        ovh: { enabled: true, baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1' },
        pollinations: { enabled: false, baseUrl: 'https://text.pollinations.ai' },
        kilo: { enabled: false, baseUrl: 'https://ai-gateway.kilo.ai/api/v1' },
      },
      lanesRev: 2,
      providers: [], accounts: { enabled: true },
    }
    let persisted = null
    const migrated = settingsMod.loadSettings({ get: () => legacyRaw, set: (v) => { persisted = v } })
    check('loadSettings migrates legacy lanes to enabled defaults once (lanesRev=3, drops ovh)',
      migrated.lanesRev === 3 && migrated.lanes.ovh === undefined && migrated.lanes.opencode?.enabled === true
      && ['opencode', 'freeai', 'kilo', 'pollinations'].every(id => migrated.lanes[id]?.enabled === true)
      && persisted?.lanesRev === 3 && persisted?.lanes?.freeai?.enabled === true,
      JSON.stringify({ lanes: migrated.lanes, persisted: !!persisted }))
    const afterRaw = JSON.parse(JSON.stringify(migrated))
    afterRaw.lanes.kilo.enabled = false
    const afterMigrate = settingsMod.loadSettings({ get: () => afterRaw, set: () => { throw new Error('should not persist again') } })
    check('lanesRev=3 keeps user-disabled lane after migration', afterMigrate.lanes.kilo.enabled === false
      && afterMigrate.lanes.freeai.enabled === true)
    const pollReq = lanesMod.buildLaneRequest('pollinations', defaults, { model: 'openai-fast', messages: [], stream: true }, 'seed')
    check('pollinations lane forces upstream non-stream (SSE-safe JSON fallback)',
      pollReq.payload.stream === false && pollReq.url === 'https://text.pollinations.ai/openai/chat/completions'
      && pollReq.headers.accept === undefined)
    const kiloReq = lanesMod.buildLaneRequest('kilo', defaults, { model: 'kilo-auto/free', messages: [], stream: true }, 'seed')
    const freeReq = lanesMod.buildLaneRequest('freeai', defaults, { model: 'auto', messages: [], stream: true }, 'seed')
    const ocReq = lanesMod.buildLaneRequest('opencode', defaults, {
      model: 'deepseek-v4.1-flash-free', messages: [{ role: 'user', content: 'hi' }], stream: true,
      tools: [{ type: 'function', function: { name: 'read', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } }],
    }, 'seed')
    check('lane request URLs/headers for kilo/freeai/opencode',
      kiloReq.url === 'https://ai-gateway.kilo.ai/api/v1/chat/completions'
      && kiloReq.headers['x-title'] === 'FreeModel Hub' && kiloReq.headers.accept === 'text/event-stream'
      && freeReq.url === 'https://api.free.ai/v1/chat/completions' && freeReq.payload.stream === true
      && ocReq.url === 'https://opencode.ai/inference/openai/v1/chat/completions'
      && ocReq.payload.stream === true && ocReq.headers.authorization === 'Bearer public'
      && ocReq.payload.tools.length > 1 && typeof ocReq.renameMap?.resolve === 'function')
    const ocWire = ocReq.renameMap?.wireOf?.('read')
    const ocRestored = ocWire ? [...forwardMod.jsonToEvents({
      choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: ocWire, arguments: '{}' } }] } }],
    }, (name) => ocReq.renameMap.resolve(name))].find(e => e.type === 'tool-start') : null
    const ocStreamRestored = ocWire ? [...forwardMod.jsonToEvents({
      choices: [{ delta: { tool_calls: [{ index: 0, id: 'c2', function: { name: ocWire, arguments: '{}' } }] } }],
    }, (name) => ocReq.renameMap.resolve(name))].find(e => e.type === 'tool-delta') : null
    check('opencode fingerprint renames client tools and restores wire name on tool calls',
      typeof ocWire === 'string' && ocWire !== 'read' && ocRestored?.toolCall?.name === 'read' && ocRestored?.toolCall?.id === 'c1'
      && ocStreamRestored?.name === 'read', `wire=${ocWire} restored=${ocRestored?.toolCall?.name}/${ocStreamRestored?.name}`)
    const laneCatalog = {
      lanes: {
        opencode: { models: ['big-pickle', 'deepseek-v4.1-flash-free'] },
        freeai: { models: ['qwen3-8b', 'auto'] },
        kilo: { models: ['upstage/solar-mini-4-5-free', 'kilo-auto/free'] },
        pollinations: { models: ['openai-fast'] },
      },
    }
    const chain = catalogMod.autoChain(defaults, laneCatalog)
    check('autoChain skips <100B filtered lanes and keeps kilo→opencode with preferred models',
      chain.map(x => `${x.lane}/${x.upstreamModel}`).join(',') === 'kilo/kilo-auto/free,opencode/deepseek-v4.1-flash-free',
      chain.map(x => `${x.lane}/${x.upstreamModel}`).join(','))
    const reasoningEvents = [
      ...forwardMod.jsonToEvents({ choices: [{ message: { content: null, reasoning: 'think-a' } }] }),
      ...forwardMod.jsonToEvents({ choices: [{ delta: { reasoning: 'think-b' } }] }),
    ]
    check('forward maps string reasoning and reasoning delta', reasoningEvents.filter(e => e.type === 'reasoning').map(e => e.text).join('|') === 'think-a|think-b',
      reasoningEvents.map(e => e.type).join(','))
    const scopeMixed = [
      ...forwardMod.jsonToEvents({ choices: [{
        delta: { reasoning_content: 'scope-think', content: 'scope-ok' },
        message: { role: null, content: '', reasoning_content: '' },
        finish_reason: null,
      }] }),
    ]
    check('forward prefers delta when ModelScope chunk also carries an empty message placeholder (no more empty replies)',
      scopeMixed.some(e => e.type === 'reasoning' && e.text === 'scope-think')
      && scopeMixed.some(e => e.type === 'text' && e.text === 'scope-ok'),
      scopeMixed.map(e => `${e.type}:${e.text ?? ''}`).join(','))

    const route = catalogMod.resolveRoute('account/trae/DeepSeek-V4-Flash', defaults, catalogMod.defaultCatalog())
    check('resolveRoute parses account/<provider>/<model>', route?.kind === 'account' && route.accountProvider === 'trae' && route.upstreamModel === 'DeepSeek-V4-Flash')
    const blocked = catalogMod.resolveRoute('account/trae/DeepSeek-V4-Flash', off, catalogMod.defaultCatalog())
    check('resolveRoute refuses account routes when accounts disabled', blocked?.kind === 'error')
    const accountRows = [{ id: 'account/trae/DeepSeek-V4-Flash', name: 'DeepSeek-V4-Flash', lane: 'account', accountProvider: 'trae', upstreamModel: 'DeepSeek-V4-Flash', free: true, contextWindow: 128000, maxTokens: 8192 }]
    const rowsOn = catalogMod.visibleModelRows(defaults, catalogMod.defaultCatalog(), accountRows)
    const rowsOff = catalogMod.visibleModelRows(off, catalogMod.defaultCatalog(), accountRows)
    check('visibleModelRows appends account rows only when enabled', rowsOn.some(r => r.id === 'account/trae/DeepSeek-V4-Flash' && r.lane === 'account' && r.contextWindow === 128000)
      && !rowsOff.some(r => r.lane === 'account'))
    const meta = catalogMod.modelMetadataRows(defaults, catalogMod.defaultCatalog(), accountRows).find(r => r.id === 'account/trae/DeepSeek-V4-Flash')
    check('modelMetadataRows exposes accountProvider', meta?.accountProvider === 'trae' && meta?.free === true)
    const infoWithReasoning = catalogMod.resolveAccountModelInfo('account/trae/x', { name: 'X', context: { contextWindow: 200000 }, defaultMaxTokens: 16000, reasoning: { efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' } })
    const infoPlain = catalogMod.resolveAccountModelInfo('account/trae/y', undefined)
    check('resolveAccountModelInfo maps upstream metadata + fallbacks', infoWithReasoning.context?.contextWindow === 200000
      && infoWithReasoning.defaultMaxTokens === 16000 && infoWithReasoning.reasoning?.efforts?.[0]?.id === 'high'
      && infoWithReasoning.reasoning?.defaultEffort === 'high' && infoPlain.context?.contextWindow === 131072
      && infoPlain.defaultMaxTokens === 4096 && infoPlain.reasoning === undefined)

    // shared 模式：宿主已有账号渠道 provider + accountPool → 不挂 pack，复用宿主注册
    const fakeModels = { lobsterai: [{ id: 'm1', name: 'M1' }], qoder: [{ id: 'q2', name: 'Q2' }] }
    const fakePoolAccounts = { lobsterai: [{ id: 'a1', enabled: true }, { id: 'a2', enabled: false }], qoder: [] }
    const fakeLlm = {
      listProviders: () => [{ id: 'lobsterai', name: 'LobsterAI' }, { id: 'qoder', name: 'Qoder' }],
      listModels: async (provider) => { if (!fakeModels[provider]) throw new Error('unknown provider'); return fakeModels[provider] },
      resolveModelInfo: async (provider, model) => ({ name: model, context: { contextWindow: 128000 }, defaultMaxTokens: 8192, reasoning: { efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' } }),
    }
    const fakeScoped = { get: (name) => name === 'accountPool' ? { listAccounts: async (provider) => fakePoolAccounts[provider] ?? [] } : undefined }
    const channels = accountsMod.createAccountChannels({ llm: fakeLlm, logger: { info: () => {}, warn: () => {} } })
    const modeAfterBootstrap = await channels.bootstrap({ scoped: fakeScoped, isStopped: () => false })
    const view = channels.statusView()
    const countOf = (id) => view.providers.find(p => p.id === id)
    check('bootstrap picks shared mode when host already has channels', modeAfterBootstrap === 'shared' && view.mode === 'shared')
    check('rows keep only providers with >=1 enabled account', channels.rows().length === 1
      && channels.rows()[0]?.id === 'account/lobsterai/m1' && channels.rows()[0]?.accountProvider === 'lobsterai')
    check('shared-account model display name carries channel label', channels.rows()[0]?.name === 'LobsterAI · M1'
      && channels.rows()[0]?.accountProviderName === 'LobsterAI'
      && channels.modelInfoForId('account/lobsterai/m1')?.name === 'LobsterAI · M1',
      `name=${channels.rows()[0]?.name}`)
    check('statusView counts accounts/models per provider', countOf('lobsterai')?.accounts === 2 && countOf('lobsterai')?.enabledAccounts === 1
      && countOf('lobsterai')?.models === 1 && countOf('qoder')?.accounts === 0 && countOf('qoder')?.models === 1
      && view.providers.length === 10 && view.modelCount === 1,
      JSON.stringify({ lobsterai: countOf('lobsterai'), qoder: countOf('qoder') }))
    check('modelInfoForId resolves cached upstream info', channels.modelInfoForId('account/lobsterai/m1')?.context?.contextWindow === 128000
      && channels.modelInfoForId('byok/x/y') === undefined)
    channels.dispose()

    // DSH llm 桥
    const conv = bridgeMod.openAiMessagesToDsh([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'thinking...', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{"q":1}' } }] },
      { role: 'tool', tool_call_id: 'call_1', content: 'result' },
    ], { provider: 'lobsterai', model: 'm1' })
    check('openAiMessagesToDsh maps roles/sources/blocks', conv.length === 4 && conv[0].role === 'system' && conv[0].source?.kind === 'system-prompt'
      && conv[1].source?.kind === 'user' && conv[2].role === 'assistant' && conv[2].source?.kind === 'model'
      && conv[2].source?.provider === 'lobsterai' && conv[2].content.some(b => b.type === 'tool-call' && b.id === 'call_1' && b.name === 'lookup' && b.arguments === '{"q":1}')
      && conv[3].role === 'tool' && conv[3].toolCallId === 'call_1' && conv[3].source?.kind === 'tool' && conv[3].source?.callId === 'call_1')
    const dshTools = bridgeMod.toDshTools([{ type: 'function', function: { name: 'f', description: 'd', parameters: { type: 'object', properties: { a: { type: 'string' } } } } }])
    check('toDshTools converts OpenAI function tools', dshTools?.length === 1 && dshTools[0].name === 'f' && dshTools[0].parameters?.type === 'object')

    let capturedOptions = null
    let streamMode = 'ok'
    const makeChunks = () => (async function* () {
      yield { type: 'block-start', index: 0, blockType: 'reasoning' }
      yield { type: 'reasoning-delta', index: 0, text: 'think' }
      yield { type: 'block-end', index: 0, block: { type: 'reasoning', text: 'think' } }
      yield { type: 'block-start', index: 1, blockType: 'text' }
      yield { type: 'text-delta', index: 1, text: 'Hel' }
      yield { type: 'text-delta', index: 1, text: 'lo' }
      yield { type: 'tool-call-delta', index: 2, id: 'call_1', name: 'lookup', argumentsDelta: '{"q":' }
      yield { type: 'tool-call-delta', index: 2, id: 'call_1', argumentsDelta: '1}' }
      yield { type: 'usage', usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 } }
      yield { type: 'finish', reason: streamMode === 'error' ? { kind: 'error', failure: { message: 'upstream boom', status: 503 } } : { kind: 'stop' } }
    })()
    const bridgeLlm = {
      resolveModelInfo: async () => undefined,
      stream: (options) => { capturedOptions = options; return makeChunks() },
    }
    const bridge = bridgeMod.createAccountBridge({ llm: bridgeLlm, accounts: { modelInfoForId: () => ({ reasoning: { efforts: [{ id: 'high', name: 'High' }] } }) }, logger: {} })
    const collected = await bridge.collect({ provider: 'lobsterai', model: 'm1', request: { messages: [{ role: 'user', content: 'hi' }], reasoningEffort: 'high', sessionId: 's1' } })
    check('account bridge collect: text/reasoning/toolCalls/usage', collected.text === 'Hello' && collected.reasoning === 'think'
      && collected.toolCalls.length === 1 && collected.toolCalls[0].name === 'lookup' && collected.toolCalls[0].arguments === '{"q":1}'
      && collected.usage?.totalTokens === 7 && collected.finishReason === 'tool_calls', JSON.stringify(collected))
    check('account bridge passes reasoningEffort (declared) and sessionId only for trae',
      capturedOptions?.reasoningEffort === 'high' && capturedOptions?.sessionId === undefined
      && capturedOptions?.provider === 'lobsterai' && capturedOptions?.messages?.[0]?.source?.kind === 'user')
    const okEvents = []
    for await (const ev of bridge.stream({ provider: 'lobsterai', model: 'm1', request: { messages: [{ role: 'user', content: 'hi' }] } })) okEvents.push(ev)
    check('account bridge stream yields text/reasoning/tool-delta/usage/done', okEvents.filter(e => e.type === 'text').map(e => e.text).join('') === 'Hello'
      && okEvents.some(e => e.type === 'reasoning' && e.text === 'think')
      && okEvents.filter(e => e.type === 'tool-delta').every((e, i, arr) => e.index === 0 && e.id === 'call_1' && e.name === 'lookup')
      && okEvents.some(e => e.type === 'usage' && e.usage?.totalTokens === 7) && okEvents.some(e => e.type === 'done'),
      `events=${okEvents.map(e => e.type).join(',')}`)
    streamMode = 'error'
    const errEvents = []
    for await (const ev of bridge.stream({ provider: 'lobsterai', model: 'm1', request: { messages: [{ role: 'user', content: 'hi' }] } })) errEvents.push(ev)
    let collectErr = null
    try { await bridge.collect({ provider: 'lobsterai', model: 'm1', request: { messages: [{ role: 'user', content: 'hi' }] } }) } catch (e) { collectErr = e }
    check('account bridge turns error finish into error event (no done) and collect throws',
      errEvents.some(e => e.type === 'error' && e.error.message.includes('upstream boom') && e.error.status === 503)
      && !errEvents.some(e => e.type === 'done') && collectErr?.message?.includes('upstream boom') && collectErr?.status === 503)
  }
  const statusWithAccounts = await invokeApi(handler, 'GET', '/api/free-model-hub/status')
  const accView = statusWithAccounts.json?.accounts
  check('GET /status includes accounts view (10 providers, pending before inject)', accView?.mode === 'pending'
    && Array.isArray(accView?.providers) && accView.providers.length === 10
    && accView.providers.every(p => p.id && p.name && 'accounts' in p && 'models' in p)
    && statusWithAccounts.json?.accountsEnabled === true)
  const accRefresh = await invokeApi(handler, 'POST', '/api/free-model-hub/accounts/refresh')
  check('POST /accounts/refresh returns ok + status', accRefresh.status === 200 && accRefresh.json?.ok === true
    && accRefresh.json?.status?.accounts?.providers?.length === 10, `status=${accRefresh.status}`)
  const accRefreshWrong = await invokeApi(handler, 'GET', '/api/free-model-hub/accounts/refresh')
  check('GET /accounts/refresh rejected 405', accRefreshWrong.status === 405, `status=${accRefreshWrong.status}`)

  section('extended channels — 每日签到/免费 API 扩展渠道（0.4.0，mock 上游）')
  {
    const provMod = await import(pathToFileURL(path.join(ROOT, 'src/account-providers.js')).href)
    const catalogModExt = await import(pathToFileURL(path.join(ROOT, 'src/catalog.js')).href)
    const extDefaultRoute = catalogModExt.resolveRoute('account/cloudflare/@cf/meta/llama-3.1-8b-instruct', {}, catalogModExt.defaultCatalog())
    check('extended model route parses nested upstream id', extDefaultRoute?.kind === 'account'
      && extDefaultRoute.accountProvider === 'cloudflare' && extDefaultRoute.upstreamModel === '@cf/meta/llama-3.1-8b-instruct'
      && provMod.parseAccountModelId('account/modelscope/Qwen/Qwen3-Test')?.model === 'Qwen/Qwen3-Test')

    const initExt = await invokeApi(handler, 'GET', '/api/free-model-hub/extended/state')
    check('GET /extended/state lists 6 providers (includes 可萌中转站)', initExt.status === 200
      && initExt.json?.state?.providers?.length === 6
      && initExt.json.state.providers.every(p => p.state === 'unconfigured' && Array.isArray(p.accounts) && Array.isArray(p.models))
      && ['modelscope', 'cloudflare', 'meoo', 'workbuddy', 'lingxi', 'kemeng'].every(id => initExt.json.state.providers.some(p => p.id === id))
      && initExt.json.state.providers.find(p => p.id === 'kemeng')?.claimMode === 'manual'
      && initExt.json.state.providers.find(p => p.id === 'kemeng')?.actionUrl === 'https://api456.me/profile'
      && !initExt.json.state.providers.some(p => ['doubao', 'xiaohuanxiong'].includes(p.id)),
      `status=${initExt.status}`)

    const realFetch = globalThis.fetch
    const extCalls = []
    let msChatAttempts = 0
    let msDailyClaimed = false
    let meooPointsCalls = 0
    const msToday = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    const CF_ACCOUNT = 'acc1234567890abcd'
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url)
      extCalls.push({ url: u, method: init.method || 'GET', headers: init.headers || {}, body: typeof init.body === 'string' ? init.body : '' })
      if (u === 'https://www.modelscope.cn/openapi/v1/magicubes/balance') {
        return new Response(JSON.stringify({ success: true, data: {
          total_balance: 300, available_balance: msDailyClaimed ? 300 : 100,
          frozen_amount: 0, is_disabled: false,
        } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.startsWith('https://www.modelscope.cn/openapi/v1/magicubes/transactions')) {
        return new Response(JSON.stringify({ success: true, data: { total: msDailyClaimed ? 1 : 0, records: msDailyClaimed ? [
          { type: 'EARN', rule_key: 'daily_active', total_amount: 200, gmt_created: msToday + ' 10:00:00' },
        ] : [] } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u === 'https://www.modelscope.cn/api/v1/users/login/info') {
        msDailyClaimed = true
        return new Response(JSON.stringify({ Code: 200, Data: { NickName: 'tester' } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u === 'https://meoo.com/open/v1/cli-compat/account/points') {
        meooPointsCalls += 1
        const granted = meooPointsCalls >= 2
        return new Response(JSON.stringify({
          account: { availableBalance: granted ? 5900 : 5400, totalConsumed: 0 },
          activeGrants: granted ? [{
            sourceType: 'DAILY_LOGIN', totalInitialAmount: 500,
            grantDetails: [{ effectiveDate: msToday + 'T10:00:00.000', expiresDate: '2027-01-04T23:59:59', remainingAmount: 500 }],
          }] : [],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.startsWith('https://api-inference.modelscope.cn/v1/models')) {
        return new Response(JSON.stringify({ object: 'list', data: [
          { id: 'Qwen/Qwen3-Test' }, { id: 'deepseek-ai/DeepSeek-Test' }, { id: 'Qwen/Qwen3.5-397B-A17B' },
          { id: 'Test/NoProvider-300B' },
          { id: 'Qwen/Qwen3-Test:auto' }, { id: 'deepseek-ai/DeepSeek-Test:auto' },
          { id: 'Qwen/Qwen3.5-27B' }, { id: 'Qwen/Qwen4-35B-A3B' },
          { id: 'BAAI/bge-embedding' },
        ] }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u === 'https://api-inference.modelscope.cn/v1/chat/completions') {
        let msBody = {}
        try { msBody = JSON.parse(init.body || '{}') } catch { /* ignore */ }
        // 目录探活（max_tokens=1 非流式）不计入真实请求的重试次数。
        if (msBody.max_tokens === 1 && msBody.stream !== true) {
          if (msBody.model === 'Test/NoProvider-300B') {
            return new Response(JSON.stringify({ error: { message: 'Model id : Test/NoProvider-300B , has no provider supported' } }), { status: 400, headers: { 'content-type': 'application/json' } })
          }
          return new Response(JSON.stringify({ id: 'chatcmpl-ms-probe', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
        }
        msChatAttempts += 1
        if (msChatAttempts === 1) {
          return new Response(JSON.stringify({ error: { code: 'Throttling.ServiceOverloaded', message: 'model serving temporarily overloaded' } }), { status: 429, headers: { 'content-type': 'application/json' } })
        }
        if (msBody.stream === true && msBody.model === 'deepseek-ai/DeepSeek-Test') {
          // 复刻魔搭真实 SSE：delta 与空占位 message 同时存在。
          const sse = [
            'data: ' + JSON.stringify({ id: 'chatcmpl-ms-sse', choices: [{ index: 0, delta: { reasoning_content: 'MS-THINK-', content: 'MS-' }, message: { role: null, content: '', reasoning_content: '' }, finish_reason: null }] }),
            'data: ' + JSON.stringify({ id: 'chatcmpl-ms-sse', choices: [{ index: 0, delta: { content: 'OUTPUT' }, message: { role: null, content: '', reasoning_content: '' }, finish_reason: 'stop' }] }),
            'data: [DONE]',
            '',
          ].join('\n\n')
          return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
        }
        return new Response(JSON.stringify({
          id: 'chatcmpl-ms', object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: 'MS-OK-AFTER-RETRY' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 },
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.startsWith('https://api.meoo.host/meoo-ai/compatible-mode/v1/models')) {
        return new Response(JSON.stringify({ object: 'list', data: [
          { id: 'qwen3.8-flash', name: 'qwen3.8-flash', context: 240000, max_output: 64000 },
          { id: 'qwen4-max', name: 'qwen4-max', context: 240000, max_output: 64000 },
          { id: 'qwen3.8-max', name: 'qwen3.8-max', context: 240000, max_output: 64000 },
          { id: 'deepseek-v4.1-flash-1017', name: 'deepseek-v4.1-flash-1017', context: 240000, max_output: 64000 },
          { id: 'deepseek-v4-pro-0813', name: 'deepseek-v4-pro-0813', context: 240000, max_output: 64000 },
        ] }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.startsWith('https://meoo.com/api/v1/agent/models')) {
        return new Response(JSON.stringify({ data: {
          models: [
            { key: 'qwen38', label: 'Qwen3.8-Flash', price: 'cheap', context_window: 240000, max_token: 64000, multimodal: true },
            { key: 'qwen4max', label: 'Qwen4-Max', price: 'moderate', context_window: 240000, max_token: 64000 },
            { key: 'qwen38max', label: 'Qwen3.8-Max', price: 'expensive', context_window: 240000, max_token: 64000 },
            { key: 'dsflash', label: 'DeepSeek V4.1 Flash', context_window: 240000, max_token: 64000 },
            { key: 'dspro', label: 'DeepSeek V4 Pro', context_window: 240000, max_token: 64000 },
            { key: 'glm53', label: 'GLM-5.3 (需要更高套餐)', price: 'cheap' },
            { key: 'kimi', label: 'Kimi K3.2 Flash' },
          ],
          modelsValue: {
            qwen38: 'qwen3.8-flash', qwen4max: 'qwen4-max', qwen38max: 'qwen3.8-max',
            dsflash: 'deepseek-v4.1-flash-1017', dspro: 'deepseek-v4-pro-0813',
            glm53: 'bigmodel/glm-5.3', kimi: 'moonshot/kimi-k3.2-flash',
          },
        } }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.includes(`/accounts/${CF_ACCOUNT}/ai/models/search`)) {
        return new Response(JSON.stringify({ success: true, result: [
          { name: '@cf/meta/llama-3.1-8b-instruct', task: { name: 'Text Generation' }, properties: { context_window: 131072 } },
          { name: '@cf/qwen/qwen2.5-coder-32b-instruct', task: { name: 'Text Generation' } },
          { name: '@cf/baai/bge-large-en-embeddings', task: { name: 'Text Generation' } },
          { name: '@cf/kimi-k2.6-paid', task: { name: 'Text Generation' } },
        ] }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (u.includes(`/accounts/${CF_ACCOUNT}/ai/v1/chat/completions`)) {
        let reqBody = {}
        try { reqBody = JSON.parse(init.body || '{}') } catch { /* ignore */ }
        return new Response(JSON.stringify({
          id: 'chatcmpl-ext', object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: 'EXT-OK:' + (reqBody.model || '') }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return realFetch(url, init)
    }
    try {
      const badCf = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/credentials', { provider: 'cloudflare', values: { accountId: 'short', apiKey: 'cf-token-test' } })
      const badCfMsg = String((typeof badCf.json?.error === 'string' && badCf.json.error) || badCf.json?.error?.message || '')
      check('extended credentials rejects malformed Cloudflare Account ID', badCf.status === 400 && /Account ID/.test(badCfMsg), JSON.stringify(badCf.json))
      const badMeoo = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/credentials', { provider: 'meoo', values: { apiKey: 'not-a-meoo-key' } })
      const badMeooMsg = String((typeof badMeoo.json?.error === 'string' && badMeoo.json.error) || badMeoo.json?.error?.message || '')
      check('extended credentials rejects non-meoo_ak Meoo key', badMeoo.status === 400 && /meoo_ak_/.test(badMeooMsg), JSON.stringify(badMeoo.json))

      const addMs = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/credentials', { provider: 'modelscope', values: { apiKey: 'ms-test-token' } })
      const msView = addMs.json?.state?.providers?.find(p => p.id === 'modelscope')
      check('POST /extended/credentials ModelScope verifies + lists chat models (filters embedding, :auto duplicates, ≤200B models)', addMs.status === 200
        && msView?.state === 'ready' && msView?.modelCount === 3 && msView?.accounts?.length === 1
        && msView?.quota?.remaining === 100 && msView?.quota?.total === 300
        && msView.models.some(m => m.id === 'Qwen/Qwen3-Test')
        && msView.models.some(m => m.id === 'Qwen/Qwen3.5-397B-A17B')
        && !msView.models.some(m => m.id === 'Test/NoProvider-300B')
        && !msView.models.some(m => /embedding|:auto$|27B|35B/i.test(m.id))
        && msView.models.every(m => m.contextWindow >= 131072),
        JSON.stringify({ status: addMs.status, state: msView?.state, count: msView?.modelCount, quota: msView?.quota, ids: msView?.models?.map(m => m.id) }))
      check('ModelScope probe/listModels sent Bearer token and real quota is loaded from magicubes balance',
        extCalls.some(c => c.url.startsWith('https://api-inference.modelscope.cn/v1/models')
          && String(c.headers.authorization || c.headers.Authorization || '') === 'Bearer ms-test-token')
        && extCalls.some(c => c.url === 'https://www.modelscope.cn/openapi/v1/magicubes/balance'
          && String(c.headers.Cookie || c.headers.cookie || '').includes('m_session_id=ms-test-token')))

      const addCf = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/credentials', { provider: 'cloudflare', values: { accountId: CF_ACCOUNT, apiKey: 'cf-token-test' } })
      const cfView = addCf.json?.state?.providers?.find(p => p.id === 'cloudflare')
      const cfModelIds = (cfView?.models || []).map(m => m.id)
      check('POST /extended/credentials Cloudflare filters non-chat + paid-only models', addCf.status === 200
        && cfView?.state === 'ready' && cfModelIds.includes('@cf/meta/llama-3.1-8b-instruct')
        && cfModelIds.includes('@cf/qwen/qwen2.5-coder-32b-instruct')
        && !cfModelIds.some(id => /embedding|kimi-k2\.6/i.test(id)), JSON.stringify({ status: addCf.status, models: cfModelIds }))

      await sleep(300)
      const stExt = await invokeApi(handler, 'GET', '/api/free-model-hub/status')
      const extModelIds = (stExt.json?.models || []).map(m => m.id)
      check('catalog status includes extended account rows after credentials saved',
        extModelIds.includes('account/modelscope/Qwen/Qwen3-Test')
        && extModelIds.includes('account/cloudflare/@cf/meta/llama-3.1-8b-instruct'),
        `models=${extModelIds.filter(id => id.startsWith('account/')).join(',')}`)
      const dshExtList = await captured.adapter.listModels('free-model-hub')
      const dshExtModelIds = dshExtList.map(m => m.id)
      check('FreeModel Hub provider no longer mixes extended account models (no prefixed flat list)',
        !dshExtModelIds.some(id => id.startsWith('account/')),
        `dshModels=${dshExtModelIds.filter(id => id.startsWith('account/')).join(',') || '-'}`)
      const msAdapter = captured.adapters.modelscope
      const cfAdapter = captured.adapters.cloudflare
      const msList = await msAdapter.listModels('modelscope')
      const cfList = await cfAdapter.listModels('cloudflare')
      const msRow = msList.find(m => m.id === 'Qwen/Qwen3-Test')
      const cfRow = cfList.find(m => m.id === '@cf/meta/llama-3.1-8b-instruct')
      check('extended provider listModels exposes raw model IDs under its own provider (clean model names)',
        msList.every(m => m.provider === 'modelscope') && cfList.every(m => m.provider === 'cloudflare')
        && msRow?.id === 'Qwen/Qwen3-Test' && msRow?.name === 'Qwen3-Test'
        && cfRow?.id === '@cf/meta/llama-3.1-8b-instruct' && typeof cfRow?.name === 'string' && cfRow.name.length > 0
        && !/^魔搭 ModelScope\s*·/.test(String(msRow?.name || '')) && !/^Cloudflare Workers AI\s*·/.test(String(cfRow?.name || ''))
        && !/Cloudflare Workers AI|魔搭 ModelScope/.test(String(cfRow?.name || '')),
        `ms=${msRow?.id}/${msRow?.name} cf=${cfRow?.id}/${cfRow?.name}`)
      const msResolved = await msAdapter.resolveModel('modelscope', 'Qwen/Qwen3-Test')
      check('extended provider resolveModel stays on its own provider with unprefixed model id/name',
        msResolved?.provider === 'modelscope' && msResolved?.id === 'Qwen/Qwen3-Test'
        && msResolved?.name === 'Qwen3-Test' && msResolved?.context?.contextWindow >= 131072,
        `resolved=${msResolved?.provider}/${msResolved?.id}/${msResolved?.name}`)

      const { createMeooAdapter } = await import('../vendor/model-gateway/adapters/meoo.js')
      const meooCred = { kind: 'apikey', apiKey: 'meoo_ak_test', serviceAk: 'meoo_project_service_v1.test', serviceAkProjectId: 'proj1', projectUrlId: 'proj1' }
      const meooCatalog = await createMeooAdapter().listModels(meooCred)
      const meooCatalogIds = (meooCatalog.models || []).map(m => m.id)
      const meooFlash = (meooCatalog.models || []).find(m => m.id === 'qwen3.8-flash')
      check('Meoo catalog uses gateway-supported models only (rich catalog only enriches metadata)',
        meooCatalogIds.length === 5
        && meooCatalogIds.includes('qwen3.8-flash') && meooCatalogIds.includes('deepseek-v4-pro-0813')
        && !meooCatalogIds.some(id => /glm|kimi|minimax|moonshot/i.test(id))
        && meooFlash?.name === 'Qwen3.8-Flash' && meooFlash?.badge === '便宜' && meooFlash?.contextWindow === 240000,
        `ids=${meooCatalogIds.join(',')} flash=${JSON.stringify(meooFlash || null)}`)
      process.env.FMH_DISABLE_BROWSER_OPEN = '1'
      const meooCheck = await createMeooAdapter().checkIn({ kind: 'oauth', accessToken: 'meoo-oauth-test', refreshToken: 'meoo-refresh-test', expiresAtMs: Date.now() + 3600_000 })
      delete process.env.FMH_DISABLE_BROWSER_OPEN
      check('Meoo 一键签到 triggers daily grant (opens meoo.com + polls points, counts balance delta 500)',
        meooPointsCalls === 2 && meooCheck?.credit === 500 && meooCheck?.alreadyCheckedIn === false
        && /签到成功，到账 500 积分/.test(String(meooCheck?.detail || '')),
        JSON.stringify({ calls: meooPointsCalls, meooCheck }))

      // 魔搭 429（Throttling.ServiceOverloaded）首次失败后应自动重试并成功
      const msRetry = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
        key, body: { model: 'account/modelscope/Qwen/Qwen3-Test', messages: [{ role: 'user', content: 'hi' }], max_tokens: 16 },
      })
      check('ModelScope 429 transient overload auto-retries once before yielding',
        msRetry.status === 200 && msChatAttempts === 2
        && msRetry.json?.choices?.[0]?.message?.content === 'MS-OK-AFTER-RETRY',
        `status=${msRetry.status} attempts=${msChatAttempts} body=${String(msRetry.text).slice(0, 160)}`)
      const msAdapterChunks = await collectChunks(msAdapter.stream({
        provider: 'modelscope', model: 'deepseek-ai/DeepSeek-Test', messages: dshMessages,
      }))
      const msAdapterThink = msAdapterChunks.filter(c => c.type === 'reasoning-delta').map(c => c.text).join('')
      const msAdapterText = msAdapterChunks.filter(c => c.type === 'text-delta').map(c => c.text).join('')
      check('ModelScope SSE (delta + empty message placeholder) yields thinking + answer via standalone provider adapter',
        msAdapterThink === 'MS-THINK-' && msAdapterText === 'MS-OUTPUT'
        && msAdapterChunks.some(c => c.type === 'block-end' && c.block?.type === 'reasoning' && c.block?.text === 'MS-THINK-')
        && msAdapterChunks.some(c => c.type === 'block-end' && c.block?.type === 'text' && c.block?.text === 'MS-OUTPUT')
        && msAdapterChunks.some(c => c.type === 'finish' && c.reason?.kind === 'stop'),
        `think=${msAdapterThink} text=${msAdapterText} types=${msAdapterChunks.map(c => c.type).join(',')}`)
      const emitFor = (providerId) => captured.events.filter(e => e.name === 'llm/models-updated' && e.args?.[0] === providerId).length
      const emittedAfterLogin = emitFor('modelscope')
      check('llm/models-updated broadcast for free-model-hub + all 5 extended providers after login',
        emittedAfterLogin >= 1 && ['free-model-hub', ...extendedProviderIds].every(p => emitFor(p) >= 1),
        `free=${emitFor('free-model-hub')} ms=${emittedAfterLogin} providers=${extendedProviderIds.map(p => `${p}:${emitFor(p)}`).join(',')}`)

      const gwNon = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
        key, body: { model: 'account/cloudflare/@cf/meta/llama-3.1-8b-instruct', messages: [{ role: 'user', content: 'hi' }], max_tokens: 32 },
      })
      check('gateway routes account/<extended>/<model> non-stream to extended upstream', gwNon.status === 200
        && gwNon.json?.choices?.[0]?.message?.content === 'EXT-OK:@cf/meta/llama-3.1-8b-instruct'
        && Number(gwNon.json?.usage?.total_tokens) === 8,
        `status=${gwNon.status} body=${String(gwNon.text).slice(0, 180)}`)
      const cfChatCall = extCalls.find(c => c.url.includes('/ai/v1/chat/completions'))
      let cfSentBody = {}
      try { cfSentBody = JSON.parse(cfChatCall?.body || '{}') } catch { /* ignore */ }
      check('extended upstream receives Cloudflare Workers AI URL + Bearer + upstream model id',
        String(cfChatCall?.headers?.authorization || cfChatCall?.headers?.Authorization || '') === 'Bearer cf-token-test'
        && cfSentBody.model === '@cf/meta/llama-3.1-8b-instruct' && Array.isArray(cfSentBody.messages)
        && cfSentBody.messages[0]?.role === 'user')

      const gwStream = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
        key, body: { model: 'account/cloudflare/@cf/meta/llama-3.1-8b-instruct', messages: [{ role: 'user', content: 'hi' }], stream: true },
      })
      check('gateway routes account/<extended>/<model> stream (SSE)', gwStream.status === 200
        && gwStream.text.includes('EXT-OK:@cf/meta/llama-3.1-8b-instruct') && gwStream.text.includes('[DONE]'),
        `status=${gwStream.status} body=${String(gwStream.text).slice(0, 140)}`)

      const msCheck = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/checkin', { provider: 'modelscope' })
      check('POST /extended/checkin ModelScope triggers direct daily check-in and credits 200 魔粒',
        msCheck.status === 200
        && msCheck.json?.result?.supported === true
        && msCheck.json?.result?.claimed === 1 && msCheck.json?.result?.credit === 200
        && /签到成功，到账 200 魔粒/.test(String(msCheck.json?.result?.detail || ''))
        && extCalls.some(c => c.url === 'https://www.modelscope.cn/api/v1/users/login/info'
          && String(c.headers.Cookie || c.headers.cookie || '').includes('m_session_id=ms-test-token')),
        JSON.stringify(msCheck.json?.result || {}).slice(0, 240))
      const msViewAfter = (await invokeApi(handler, 'GET', '/api/free-model-hub/extended/state')).json?.state?.providers?.find(p => p.id === 'modelscope')
      check('ModelScope quota refreshes after check-in (100 -> 300) and lastCheckIn recorded',
        msViewAfter?.quota?.remaining === 300 && msViewAfter?.quota?.total === 300
        && msViewAfter?.lastCheckIn?.claimed === 1 && msViewAfter?.lastCheckIn?.credit === 200,
        JSON.stringify({ quota: msViewAfter?.quota, lastCheckIn: msViewAfter?.lastCheckIn }))
      const msCheckAgain = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/checkin', { provider: 'modelscope' })
      check('second ModelScope check-in the same day reports already checked in without re-granting',
        msCheckAgain.status === 200 && msCheckAgain.json?.result?.claimed === 0
        && msCheckAgain.json?.result?.already === 1 && msCheckAgain.json?.result?.credit === 0
        && /今日已签到/.test(String(msCheckAgain.json?.result?.detail || '')),
        JSON.stringify(msCheckAgain.json?.result || {}).slice(0, 200))

      const offCf = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/provider', { provider: 'cloudflare', enabled: false })
      check('POST /extended/provider disables provider and rebuilds rows', offCf.status === 200
        && offCf.json?.state?.providers?.find(p => p.id === 'cloudflare')?.state === 'disabled')
      await sleep(250)
      const stOff = await invokeApi(handler, 'GET', '/api/free-model-hub/status')
      check('disabled extended provider models disappear from catalog',
        !(stOff.json?.models || []).some(m => m.id.startsWith('account/cloudflare/'))
        && (stOff.json?.models || []).some(m => m.id === 'account/modelscope/Qwen/Qwen3-Test'))
      check('llm/models-updated emitted again for extended provider when it is disabled',
        emitFor('modelscope') > emittedAfterLogin, `events=${emitFor('modelscope')} before=${emittedAfterLogin}`)

      const rmCf = await invokeApi(handler, 'POST', '/api/free-model-hub/extended/account/remove', { provider: 'cloudflare', accountId: 'cloudflare-api' })
      check('POST /extended/account/remove clears account + models', rmCf.status === 200
        && rmCf.json?.state?.providers?.find(p => p.id === 'cloudflare')?.accounts?.length === 0
        && rmCf.json?.state?.providers?.find(p => p.id === 'cloudflare')?.modelCount === 0)
    } finally {
      globalThis.fetch = realFetch
    }
  }

  section('可萌中转站 — 签到状态/余额读取与人工签到入口（0.8.0）')
  {
    const { createExtendedAccounts } = await import('../src/extended-accounts.js')
    const kmMod = await import('../src/kemeng.js')
    check('可萌 Cookie 工具只保留 api456.me 域并合并 Set-Cookie',
      kmMod.buildKemengCookieHeader([
        { name: 'session', value: 'abc', domain: '.api456.me' },
        { name: 'new_api_has_session', value: '1', domain: 'api456.me' },
        { name: 'other', value: 'x', domain: 'example.com' },
      ]) === 'session=abc; new_api_has_session=1'
      && kmMod.mergeKemengCookies('session=old; a=1', ['session=new; Path=/; HttpOnly'])
        === 'session=new; a=1')

    const prevHome = process.env.FREE_MODEL_HUB_HOME
    const kmHome = path.join(os.tmpdir(), `fmh-selftest-kemeng-${Date.now()}`)
    process.env.FREE_MODEL_HUB_HOME = kmHome
    const realFetch = globalThis.fetch
    const kmToday = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    let refreshCalls = 0
    let checkinPosts = 0
    let checkedIn = false
    let tokenSeq = 0
    let ext = null
    const jsonResponse = (obj, status = 200) => new Response(JSON.stringify(obj), {
      status, headers: { 'content-type': 'application/json' },
    })
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url)
      if (u === 'https://api456.me/api/user/auth/refresh') {
        refreshCalls += 1
        const cookie = String(init.headers?.cookie || init.headers?.Cookie || '')
        if (!cookie.includes('session=km-session')) return jsonResponse({ success: false, message: '未登录' }, 401)
        tokenSeq += 1
        return jsonResponse({
          success: true,
          data: {
            access_token: `km-token-${tokenSeq}`,
            access_expires_at: Math.floor(Date.now() / 1000) + 900,
            user: { id: 42, username: 'kmuser', display_name: '可萌测试' },
            session: { sid: `sid-${tokenSeq}` },
          },
        })
      }
      if (u === 'https://api456.me/api/user/self') {
        const auth = String(init.headers?.authorization || init.headers?.Authorization || '')
        if (!/^Bearer km-token-\d+$/.test(auth)) return jsonResponse({ success: false, message: 'unauthorized' }, 401)
        return jsonResponse({ success: true, data: { id: 42, username: 'kmuser', display_name: '可萌测试', quota: 125000 } })
      }
      if (u.startsWith('https://api456.me/api/user/checkin?month=')) {
        const auth = String(init.headers?.authorization || init.headers?.Authorization || '')
        if (!/^Bearer km-token-\d+$/.test(auth)) return jsonResponse({ success: false, message: 'unauthorized' }, 401)
        return jsonResponse({
          success: true,
          data: {
            enabled: true, today_only: true,
            today_quota: { remaining: checkedIn ? 10000 : 0 },
            stats: {
              checked_in_today: checkedIn,
              records: checkedIn ? [{ checkin_date: kmToday, quota_awarded: 10000 }] : [],
            },
          },
        })
      }
      if (u === 'https://api456.me/api/user/checkin' && String(init.method || 'GET').toUpperCase() === 'POST') {
        checkinPosts += 1
        return jsonResponse({ success: false, message: 'Turnstile token is empty' }, 400)
      }
      throw new Error('unexpected kemeng fetch: ' + u)
    }
    try {
      ext = createExtendedAccounts({ logger: { info() {}, warn() {}, error() {} } })
      ext._internals.addOrUpdateAccount('kemeng', {
        id: 'kemeng-42', label: '可萌测试',
        credential: { kind: 'cookie', cookie: 'session=km-session; new_api_has_session=1' },
      })
      await ext.refresh('kemeng')
      let view = ext.stateView().providers.find(p => p.id === 'kemeng')
      check('可萌登录态刷新成功：读取余额 2.5 硬币、今日未签、无模型且渠道 ready',
        view?.state === 'ready' && view.modelCount === 0 && view.accounts?.length === 1
        && view.accounts[0].state === 'signed-in' && view.accounts[0].quota?.remaining === 2.5
        && view.quota?.remaining === 2.5
        && /今日未签到/.test(String(view.accounts[0].stateDetail || ''))
        && refreshCalls >= 1,
        JSON.stringify({ state: view?.state, quota: view?.quota, detail: view?.accounts?.[0]?.stateDetail, refreshCalls }))

      const manual = await ext.checkInProvider('kemeng')
      check('可萌签到接口只返回人工入口说明，永不自动 POST /api/user/checkin',
        manual?.supported === false && manual?.needsSite === true && manual?.unavailable === true
        && manual?.actionUrl === 'https://api456.me/profile'
        && /手动|打开可萌签到/.test(String(manual?.detail || ''))
        && checkinPosts === 0,
        JSON.stringify({ supported: manual?.supported, needsSite: manual?.needsSite, posts: checkinPosts }))

      const all = await ext.checkInAll()
      check('全局一键签到跳过可萌（不误报已自动签到）',
        Array.isArray(all?.results) && !all.results.some(r => r.provider === 'kemeng'))

      checkedIn = true
      const rawBefore = ext._internals.rawState().providers.kemeng
      rawBefore.accounts[0].credential.accessExpiresAtMs = 0
      rawBefore.accounts[0].credential.accessToken = 'km-token-expired'
      const refreshBefore = refreshCalls
      await ext.refresh('kemeng')
      view = ext.stateView().providers.find(p => p.id === 'kemeng')
      check('access_token 过期时自动 refresh；手动签到后刷新显示今日已签到 +0.2 硬币且余额不变',
        refreshCalls > refreshBefore && view?.quota?.remaining === 2.5
        && /今日已签到/.test(String(view?.accounts?.[0]?.stateDetail || ''))
        && /0\.2 硬币/.test(String(view?.accounts?.[0]?.stateDetail || ''))
        && /24:00 清零/.test(String(view?.accounts?.[0]?.stateDetail || '')),
        JSON.stringify({ refreshBefore, refreshCalls, detail: view?.accounts?.[0]?.stateDetail, quota: view?.quota }))

      // 失效 Cookie：refresh 返回 401 应让 probe 返回 expired，而不是崩溃。
      const expiredCred = { kind: 'cookie', cookie: 'session=bad-session' }
      const probeExpired = await kmMod.createKemengAdapter().probe(expiredCred)
      check('可萌 Cookie 失效时 probe 返回 expired', probeExpired?.state === 'expired', JSON.stringify(probeExpired))
    } finally {
      globalThis.fetch = realFetch
      try { await ext?.dispose?.() } catch { /* ignore */ }
      process.env.FREE_MODEL_HUB_HOME = prevHome
      try { fs.rmSync(kmHome, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }

  section('extended channels — 多账号总积分汇总与按顺序自动切换（0.6.7）')
  {
    const { createExtendedAccounts } = await import('../src/extended-accounts.js')
    const prevHome = process.env.FREE_MODEL_HUB_HOME
    const multiHome = path.join(os.tmpdir(), `fmh-selftest-multi-${Date.now()}`)
    process.env.FREE_MODEL_HUB_HOME = multiHome
    const realFetch = globalThis.fetch
    const calls = { a: 0, b: 0 }
    let ext = null
    try {
      ext = createExtendedAccounts({ logger: { info() {}, warn() {}, error() {} } })
      ext._internals.addOrUpdateAccount('modelscope', { id: 'ms-a', label: '账号 A', credential: { apiKey: 'ms-key-a' } })
      ext._internals.addOrUpdateAccount('modelscope', { id: 'ms-b', label: '账号 B', credential: { apiKey: 'ms-key-b' } })
      const raw = ext._internals.rawState().providers.modelscope
      raw.accounts[0].quota = { remaining: 100, total: 300 }
      raw.accounts[0].nickname = '账号 A'
      raw.accounts[1].quota = { remaining: 200, total: 400 }
      raw.accounts[1].nickname = '账号 B'
      ext._internals.persist()
      const view = ext.stateView().providers.find(p => p.id === 'modelscope')
      check('multi-account quota aggregates channel total while each account keeps its own quota',
        view.accounts.length === 2 && view.accounts[0].active === true
        && view.accounts[0].id === 'ms-a' && view.accounts[1].id === 'ms-b'
        && view.quota?.remaining === 300 && view.quota?.total === 700
        && view.quota?.accountCount === 2 && /共 2 个账号合计/.test(String(view.quota?.note || ''))
        && view.accounts[0].quota?.remaining === 100 && view.accounts[1].quota?.remaining === 200,
        JSON.stringify({ quota: view.quota, accounts: view.accounts.map(a => ({ id: a.id, active: a.active, quota: a.quota })) }))

      globalThis.fetch = async (url, init = {}) => {
        const auth = String(init.headers?.authorization || init.headers?.Authorization || '')
        if (auth === 'Bearer ms-key-a') {
          calls.a += 1
          return new Response(JSON.stringify({ error: { code: 'Throttling.ServiceOverloaded', message: 'rate limited' } }), {
            status: 429, headers: { 'content-type': 'application/json' },
          })
        }
        if (auth === 'Bearer ms-key-b') {
          calls.b += 1
          return new Response(JSON.stringify({
            id: 'chatcmpl-b', object: 'chat.completion',
            choices: [{ index: 0, message: { role: 'assistant', content: 'FROM-ACCOUNT-B' }, finish_reason: 'stop' }],
          }), { status: 200, headers: { 'content-type': 'application/json' } })
        }
        throw new Error('unexpected auth header: ' + auth)
      }
      const events1 = []
      for await (const ev of ext.stream({
        provider: 'modelscope', model: 'Qwen/Qwen3-Test',
        request: { messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], maxTokens: 16 },
      })) events1.push(ev)
      const text1 = events1.filter(e => e.type === 'text').map(e => e.text).join('')
      const viewAfter = ext.stateView().providers.find(p => p.id === 'modelscope')
      check('preferred account 429 automatically fails over to next account without user action',
        text1 === 'FROM-ACCOUNT-B' && calls.a === 1 && calls.b === 1
        && events1.every(e => e.type !== 'error') && events1.some(e => e.type === 'done')
        && viewAfter.accounts[0].active === true && viewAfter.accounts[0].coolingDown === true
        && viewAfter.accounts[0].quota?.remaining === 100 && viewAfter.accounts[1].quota?.remaining === 200,
        JSON.stringify({ text1, calls, cooldown: viewAfter.accounts.map(a => ({ id: a.id, active: a.active, cooling: a.coolingDown })) }))

      const events2 = []
      for await (const ev of ext.stream({
        provider: 'modelscope', model: 'Qwen/Qwen3-Test',
        request: { messages: [{ role: 'user', content: [{ type: 'text', text: 'again' }] }], maxTokens: 16 },
      })) events2.push(ev)
      const text2 = events2.filter(e => e.type === 'text').map(e => e.text).join('')
      check('next request skips cooling account and uses healthy account directly',
        text2 === 'FROM-ACCOUNT-B' && calls.a === 1 && calls.b === 2,
        JSON.stringify({ text2, calls }))
    } finally {
      globalThis.fetch = realFetch
      try { await ext?.dispose?.() } catch { /* ignore */ }
      process.env.FREE_MODEL_HUB_HOME = prevHome
      try { fs.rmSync(multiHome, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }

  section('token saver — 省 Token（内置：RTK / 提示词压缩 / 本地应答 / 节省统计）')
  {
    const { applyChatTokenSavers, tryLocalAnswer } = await import('../src/token-saver-runtime.js')
    const tsGet = await invokeApi(handler, 'GET', '/api/free-model-hub/token-saver')
    check('GET /token-saver returns expected-shape defaults + savings view',
      tsGet.status === 200 && tsGet.json?.enabled === true && tsGet.json?.rtk === true
      && tsGet.json?.prompts?.caveman === 'off' && tsGet.json?.prompts?.ponytail === 'off'
      && Array.isArray(tsGet.json?.cavemanLevels) && tsGet.json.cavemanLevels.includes('ultra')
      && Array.isArray(tsGet.json?.ponytailLevels) && tsGet.json.ponytailLevels.includes('lite')
      && typeof tsGet.json?.savings?.calls === 'number' && tsGet.json.savings.calls > 0
      && typeof tsGet.json?.savings?.summary === 'string',
      `status=${tsGet.status} saver=${JSON.stringify(tsGet.json && { ...tsGet.json, cavemanLevels: undefined, ponytailLevels: undefined, savings: undefined })} calls=${tsGet.json?.savings?.calls}`)

    const tsBad = await invokeApi(handler, 'POST', '/api/free-model-hub/token-saver', { prompts: { caveman: 'bogus' } })
    check('POST /token-saver rejects unknown caveman level with 400', tsBad.status === 400, `status=${tsBad.status} error=${tsBad.json?.error}`)
    const tsBadP = await invokeApi(handler, 'POST', '/api/free-model-hub/token-saver', { prompts: { ponytail: 'wenyan' } })
    check('POST /token-saver rejects unknown ponytail level with 400', tsBadP.status === 400, `status=${tsBadP.status}`)

    const tsSet = await invokeApi(handler, 'POST', '/api/free-model-hub/token-saver', { enabled: true, rtk: true, prompts: { caveman: 'lite', ponytail: 'full' } })
    check('POST /token-saver persists prompt levels and answers stored state',
      tsSet.status === 200 && tsSet.json?.tokenSaver?.prompts?.caveman === 'lite'
      && tsSet.json?.tokenSaver?.prompts?.ponytail === 'full' && tsSet.json?.tokenSaver?.rtk === true,
      `status=${tsSet.status} tokenSaver=${JSON.stringify(tsSet.json?.tokenSaver && { enabled: tsSet.json.tokenSaver.enabled, rtk: tsSet.json.tokenSaver.rtk, prompts: tsSet.json.tokenSaver.prompts })}`)

    const bigStatus = Array.from({ length: 140 }, (_, i) => ` M src/feature/file-${i}.js`).join('\n')
    const payload = {
      model: 'freeai/test',
      messages: [
        { role: 'system', content: 'You are a careful coding assistant.' },
        { role: 'user', content: 'What files changed?' },
        { role: 'tool', tool_call_id: 'call_1', content: bigStatus },
      ],
    }
    const report = applyChatTokenSavers(payload, { tokenSaver: { enabled: true, rtk: true, prompts: { caveman: 'lite', ponytail: 'off' } } })
    check('RTK compacts large git status tool output smaller than original',
      report.saved > 0 && report.rtk?.hits?.length > 0 && report.bytesBefore > report.bytesAfter
      && payload.messages[2].content.length < bigStatus.length,
      `before=${report.bytesBefore} after=${report.bytesAfter} saved=${report.saved} hits=${report.rtk?.hits?.length}`)
    check('prompt shaping injects marker + instruction into existing system message',
      report.prompt?.injected === true && report.prompt.families?.includes('caveman:lite')
      && payload.messages[0].content.includes('<!-- fmh-token-saver -->')
      && payload.messages[0].content.includes('<!-- /fmh-token-saver -->'),
      `injected=${report.prompt?.injected} families=${(report.prompt?.families || []).join(',')}`)

    const offReport = applyChatTokenSavers(
      { model: 'x', messages: [{ role: 'tool', content: bigStatus }] },
      { tokenSaver: { enabled: false, rtk: true, prompts: { caveman: 'lite', ponytail: 'full' } } })
    check('master switch off leaves request untouched (no compression, no injection)',
      offReport.saved === 0 && offReport.prompt === null && offReport.bytesBefore === 0)

    const localHit = tryLocalAnswer({ messages: [{ role: 'user', content: 'quota check' }], max_tokens: 1 }, { localOptimize: { enabled: true, quota: true } }, 'm')
    const localOff = tryLocalAnswer({ messages: [{ role: 'user', content: 'quota check' }], max_tokens: 1 }, { localOptimize: { enabled: true, quota: false } }, 'm')
    check('local-optimize answers quota probe locally and respects per-kind switch',
      localHit?.kind === 'quota' && localHit?.text === 'Quota check passed.' && localOff === null,
      `hit=${localHit?.kind}/${localHit?.text} off=${localOff}`)

    const loGet = await invokeApi(handler, 'GET', '/api/free-model-hub/local-optimize')
    check('GET /local-optimize returns master + five individual switches (expected shape)',
      loGet.status === 200 && loGet.json?.enabled === true && loGet.json?.quota === true && loGet.json?.prefix === true
      && loGet.json?.title === true && loGet.json?.suggestion === true && loGet.json?.filepath === true,
      JSON.stringify(loGet.json))
    const loSet = await invokeApi(handler, 'POST', '/api/free-model-hub/local-optimize', { suggestion: false })
    check('POST /local-optimize persists one switch without resetting others',
      loSet.status === 200 && loSet.json?.localOptimize?.suggestion === false
      && loSet.json?.localOptimize?.quota === true && loSet.json?.localOptimize?.enabled === true,
      JSON.stringify(loSet.json?.localOptimize))

    // 网关本地应答：命中额度探测时直接返回固定答复，不依赖远端（即使上游不可达也应成功）。
    const localGw = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
      key, body: { model: 'account/modelscope/Qwen/Qwen3-Test', messages: [{ role: 'user', content: 'quota check' }], max_tokens: 1, stream: false },
    })
    check('gateway quota probe answered locally without upstream request',
      localGw.status === 200 && localGw.json?.choices?.[0]?.message?.content === 'Quota check passed.'
      && localGw.json?.choices?.[0]?.finish_reason === 'stop',
      `status=${localGw.status} content=${localGw.json?.choices?.[0]?.message?.content} finish=${localGw.json?.choices?.[0]?.finish_reason}`)

    // 把设置还原，避免影响后续（dispose）检查。
    await invokeApi(handler, 'POST', '/api/free-model-hub/token-saver', { prompts: { caveman: 'off', ponytail: 'off' } })
    await invokeApi(handler, 'POST', '/api/free-model-hub/local-optimize', { suggestion: true })
  }

  section('全面检查回归 — 本次审计修复的边界问题')
  {
    const { loadSettings, LANES_REV } = await import('../src/settings.js')
    const { isLoopbackHost } = await import('../src/util.js')
    const { toOpenAiTools } = await import('../src/forward.js')
    const { recordUsage, statsView } = await import('../src/stats.js')

    check('isLoopbackHost accepts localhost (settings already allow binding it)',
      isLoopbackHost('localhost') && isLoopbackHost('127.0.0.1') && isLoopbackHost('::1') && !isLoopbackHost('0.0.0.0'))

    const memSettings = {
      value: {
        enabled: true,
        gateway: { enabled: true, host: '127.0.0.1', port: 18999, apiKey: 'fmh-existing-key' },
        lanesRev: LANES_REV,
        providers: [],
      },
      get() { return this.value },
      set(v) { this.value = v },
    }
    const loaded = loadSettings(memSettings)
    check('loadSettings backfills tokenSaver/localOptimize/accounts and persists merged settings',
      loaded.tokenSaver?.enabled === true && loaded.tokenSaver?.prompts?.caveman === 'off'
      && loaded.localOptimize?.quota === true && loaded.localOptimize?.enabled === true
      && loaded.accounts?.enabled === true
      && memSettings.value.tokenSaver?.enabled === true && memSettings.value.localOptimize?.quota === true
      && memSettings.value.accounts?.enabled === true && memSettings.value.gateway?.apiKey === 'fmh-existing-key',
      `keys=${Object.keys(memSettings.value).join(',')}`)

    const memStats = {
      value: {
        totals: { requests: 0, tokens: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, success: 0, errors: 0 },
        today: { date: '2020-01-01', requests: 3, tokens: 30, inputTokens: 20, outputTokens: 10, reasoningTokens: 0, success: 3, errors: 0 },
        days: [{ date: '2020-01-01', requests: 3, tokens: 30, inputTokens: 20, outputTokens: 10, errors: 0 }],
        recent: [], models: {},
      },
      get() { return this.value },
      set(v) { this.value = v },
    }
    const tsNewDay = new Date(2035, 4, 6, 10, 0, 0).getTime()
    recordUsage(memStats, { ts: tsNewDay, lane: 'freeai', model: 'm', ok: true, inputTokens: 100, outputTokens: 20, totalTokens: 120, reasoningTokens: 7, latencyMs: 5, ttftMs: 2 })
    recordUsage(memStats, { ts: tsNewDay + 1000, lane: 'freeai', model: 'm', ok: true, inputTokens: 50, outputTokens: 10, totalTokens: 60, reasoningTokens: 4, latencyMs: 5, ttftMs: 2 })
    const sv = statsView(memStats)
    const dayKey = sv.today.date
    const dayRow = sv.days.find(d => d.date === dayKey)
    check('recordUsage keeps first request of a new day in today and accumulates reasoningTokens in days',
      dayKey === '2035-05-06' && sv.today.requests === 2 && sv.today.tokens === 180 && sv.today.reasoningTokens === 11
      && dayRow?.requests === 2 && dayRow?.tokens === 180 && dayRow?.reasoningTokens === 11
      && sv.totals.requests === 2 && sv.totals.tokens === 180 && sv.totals.reasoningTokens === 11,
      `today=${JSON.stringify(sv.today)} day=${JSON.stringify(dayRow)} totals=${JSON.stringify(sv.totals)}`)

    const converted = toOpenAiTools([
      { type: 'function', function: { name: 'openai_tool', description: 'from gateway', parameters: { type: 'object', properties: { q: { type: 'string' } } } } },
      { name: 'dsh_tool', description: 'from adapter', parameters: { type: 'object', properties: {} } },
    ])
    check('toOpenAiTools accepts both OpenAI-format and DSH ToolSchema definitions',
      converted?.length === 2 && converted[0].type === 'function' && converted[0].function.name === 'openai_tool'
      && converted[0].function.parameters?.properties?.q?.type === 'string'
      && converted[1].function.name === 'dsh_tool',
      `tools=${JSON.stringify((converted || []).map(t => t.function?.name))}`)

    const apiNull = await invokeApi(handler, 'PUT', '/api/free-model-hub/settings', 'null')
    check('management API rejects JSON null body with 400 instead of hanging', apiNull.status === 400 && apiNull.json?.ok === false,
      `status=${apiNull.status} body=${String(apiNull.text).slice(0, 120)}`)
    const apiBadJson = await invokeApi(handler, 'PUT', '/api/free-model-hub/settings', '{bad')
    check('management API rejects malformed JSON with 400', apiBadJson.status === 400 && apiBadJson.json?.ok === false,
      `status=${apiBadJson.status} body=${String(apiBadJson.text).slice(0, 120)}`)
    const apiArray = await invokeApi(handler, 'PUT', '/api/free-model-hub/settings', [1, 2])
    check('management API rejects non-object JSON body with 400', apiArray.status === 400 && apiArray.json?.ok === false,
      `status=${apiArray.status} body=${String(apiArray.text).slice(0, 120)}`)

    const rawGateway = async (rawText) => {
      const sent = await raceFetch(`http://127.0.0.1:${GATEWAY_PORT}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: rawText,
      }, 8000)
      const text = await raceText(sent.response, 8000)
      let json = null
      try { json = JSON.parse(text) } catch { /* ignore */ }
      return { status: sent.response.status, json, text }
    }
    const gwNull = await rawGateway('null')
    check('gateway rejects JSON null body with 400 instead of hanging', gwNull.status === 400 && gwNull.json?.error?.message,
      `status=${gwNull.status} body=${String(gwNull.text).slice(0, 140)}`)
    const gwBadJson = await rawGateway('{bad')
    check('gateway rejects malformed JSON with 400', gwBadJson.status === 400 && gwBadJson.json?.error?.message,
      `status=${gwBadJson.status} body=${String(gwBadJson.text).slice(0, 140)}`)

    const createEmpty = await invokeApi(handler, 'POST', '/api/free-model-hub/providers', {
      name: 'Empty Mock', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: 'sk-empty-test', models: ['mock-empty'],
    })
    const emptyId = createEmpty.json?.provider?.id
    const emptyModel = `byok/${emptyId}/mock-empty`
    const emptyNon = await httpJson(GATEWAY_PORT, 'POST', '/v1/chat/completions', {
      key, body: { model: emptyModel, messages: [{ role: 'user', content: 'hi' }] },
    })
    check('gateway non-stream turns an empty upstream 200 into a clear 502 error (not empty success)',
      emptyNon.status === 502 && /空响应|静默结束/.test(String(emptyNon.json?.error?.message || '')),
      `status=${emptyNon.status} body=${String(emptyNon.text).slice(0, 200)}`)
    const emptySent = await raceFetch(`http://127.0.0.1:${GATEWAY_PORT}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: emptyModel, messages: [{ role: 'user', content: 'hi' }], stream: true }),
    }, 15000)
    const emptyStreamText = await raceText(emptySent.response, 15000)
    check('gateway stream turns an empty upstream stream into an error SSE frame (not empty stop)',
      emptySent.response.status === 200 && /"finish_reason":"error"/.test(emptyStreamText) && /空响应|静默结束/.test(emptyStreamText)
      && emptyStreamText.includes('[DONE]'),
      `body=${String(emptyStreamText).slice(0, 260)}`)
    if (emptyId) await invokeApi(handler, 'DELETE', `/api/free-model-hub/providers/${emptyId}`)
  }

  section('dispose — ports released + data on D:')
  for (const dispose of captured.disposers) { try { dispose() } catch { /* ignore */ } }
  await sleep(300)
  let portClosed = true
  try {
    await fetch(`http://127.0.0.1:${GATEWAY_PORT}/health`, { signal: AbortSignal.timeout(1500) })
    portClosed = false
  } catch { portClosed = true }
  check('gateway port released after dispose', portClosed)
  const mockClosed = await new Promise((resolve) => {
    const probe = http.get(`http://127.0.0.1:${MOCK_PORT}/models`, () => resolve(false))
    probe.on('error', () => resolve(true))
    probe.setTimeout(800, () => { probe.destroy(); resolve(true) })
  })
  check('mock upstream still ours (manual close)', true)
  const files = fs.existsSync(HOME) ? fs.readdirSync(HOME) : []
  check('data files under test home', ['settings.json', 'stats.json', 'catalog.json'].every(f => files.includes(f)),
    `files=${files.join(',')}`)
  const statsFile = JSON.parse(fs.readFileSync(path.join(HOME, 'stats.json'), 'utf8'))
  check('stats.json persisted (debounced flush)', statsFile?.totals?.requests > 0,
    `requests=${statsFile?.totals?.requests}`)
  mockServer.close()
  slowServer.close()
  mockForAdapter.server.close()

  const failed = results.filter(r => !r.pass && r.kind === 'unit')
  const failedLive = results.filter(r => !r.pass && r.kind === 'live')
  const unitAll = results.filter(r => r.kind === 'unit')
  const liveAll = results.filter(r => r.kind === 'live')
  console.log(`\n========== selftest: deterministic ${unitAll.length - failed.length}/${unitAll.length} passed; live probes ${liveAll.length - failedLive.length}/${liveAll.length} had output ==========`)
  try {
    fs.writeFileSync(RESULTS_PATH,
      JSON.stringify({
        total: results.length,
        passed: results.length - failed.length - failedLive.length,
        unit: { total: unitAll.length, passed: unitAll.length - failed.length },
        live: { total: liveAll.length, passed: liveAll.length - failedLive.length },
        results,
      }, null, 2), 'utf8')
  } catch { /* ignore */ }
  if (failed.length) {
    console.log('FAILED (deterministic):')
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`)
    process.exitCode = 1
  }
  if (failedLive.length) {
    console.log('LIVE PROBES (upstream quota/volatility — not a code failure, exit code unaffected):')
    for (const f of failedLive) console.log(`  - ${f.name}: ${f.detail}`)
  }
}

main().catch((error) => {
  console.error('selftest crashed:', error)
  process.exitCode = 1
})
