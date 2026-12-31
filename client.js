// FreeModel Hub — browser half (pure JS, no build step).
//
// Contributes one thing to the web shell: a `settings.section` (id
// `free-model-hub`) holding a Chinese control console for the local AI model
// aggregation gateway — gateway status/key, free-lane switches, BYOK custom
// model management, model roster and usage statistics.
//
// Data is read over the plugin's own same-origin `/api/free-model-hub/*`
// routes (Cookie auth). All colour comes from DSH theme variables so the page
// survives a light/dark switch. Only `react` is required; everything else is
// plain DOM via React.createElement.
window.__ModuleLoader__.load({
  id: 'dsh-free-model-hub',
  factory: require => {
    const React = require('react')
    const { createElement: h, Fragment, useState, useEffect, useRef, useMemo, useCallback } = React

    // ── API base (same-origin, relative to the page base so a reverse-proxy
    //    sub-path prefix is preserved) ───────────────────────────────────────
    const API_BASE = (() => {
      try { return new URL('api/free-model-hub', document.baseURI).pathname } catch { return '/api/free-model-hub' }
    })()

    const FEEDBACK_EMAIL = '592926391@qq.com'
    const FEEDBACK_MAILTO = 'mailto:' + FEEDBACK_EMAIL + '?subject=' + encodeURIComponent('FreeModel Hub 反馈')

    async function api(path, options) {
      const { timeout = 15000, ...fetchOptions } = options ?? {}
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), timeout)
      try {
        const response = await fetch(`${API_BASE}${path}`, {
          credentials: 'same-origin',
          redirect: 'error',
          ...fetchOptions,
          signal: ctrl.signal,
        })
        const text = await response.text()
        let payload
        try { payload = text === '' ? {} : JSON.parse(text) } catch { payload = { error: text.slice(0, 200) } }
        if (!response.ok) throw new Error(payload?.error ?? `HTTP ${response.status}`)
        return payload
      } finally {
        clearTimeout(timer)
      }
    }
    const get = (path, timeout) => api(path, { timeout })
    const post = (path, body, timeout) => api(path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      ...body === undefined ? {} : { body: JSON.stringify(body) }, ...timeout === undefined ? {} : { timeout },
    })
    const put = (path, body, timeout) => api(path, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      ...body === undefined ? {} : { body: JSON.stringify(body) }, ...timeout === undefined ? {} : { timeout },
    })
    const del = (path, timeout) => api(path, { method: 'DELETE', timeout })

    // ── formatting helpers ───────────────────────────────────────────────────
    function fmtNum(n) {
      const v = Number(n)
      if (!Number.isFinite(v)) return '—'
      return v.toLocaleString('en-US')
    }
    function fmtTokens(n) {
      const v = Math.round(Number(n) || 0)
      if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`
      if (v >= 1000) return `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}K`
      return String(v)
    }
    function fmtTime(ts) {
      const d = new Date(Number(ts) * 1)
      if (isNaN(d.getTime())) return '—'
      const p = x => String(x).padStart(2, '0')
      return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    }
    function fmtDate(dateStr) {
      return String(dateStr || '')
    }
    function todayKey() {
      const d = new Date()
      const p = x => String(x).padStart(2, '0')
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    }

    // ── CSS (scoped, fmh- prefix, theme variables with fallbacks) ───────────
    const CSS = `
.fmh_root{--fmh-brand:var(--dsw-alias-brand-primary,var(--dsw-alias-state-business-primary,#4f7cff));--fmh-bg:var(--dsw-alias-bg-base,#fff);--fmh-bg1:var(--dsw-alias-bg-layer-1,#f3f4f6);--fmh-bg2:var(--dsw-alias-bg-layer-2,#eceef1);--fmh-bg3:var(--dsw-alias-bg-layer-3,#e4e7ec);--fmh-border1:var(--dsw-alias-border-l1,#d8dce3);--fmh-border2:var(--dsw-alias-border-l2,#c4c9d3);--fmh-label:var(--dsw-alias-label-primary,#1a1f2b);--fmh-label2:var(--dsw-alias-label-secondary,#4b5363);--fmh-label3:var(--dsw-alias-label-tertiary,#7b8395);--fmh-success:var(--dsw-alias-state-success-primary,#22a06b);--fmh-error:var(--dsw-alias-state-error-primary,#e5484d);--fmh-warn:var(--dsw-alias-state-warn-primary,#f0a441);display:flex;flex-direction:column;gap:16px;max-width:1120px;font-size:13px;line-height:1.55;color:var(--fmh-label);-webkit-font-smoothing:antialiased}
.fmh_root ::-webkit-scrollbar{width:9px;height:9px}
.fmh_root ::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--fmh-label3) 32%,transparent);border-radius:99px;border:2.5px solid transparent;background-clip:padding-box}
.fmh_root ::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--fmh-label3) 52%,transparent);background-clip:padding-box;border:2.5px solid transparent}
.fmh_root ::selection{background:color-mix(in srgb,var(--fmh-brand) 24%,transparent)}
.fmh_root :focus-visible{outline:2px solid color-mix(in srgb,var(--fmh-brand) 78%,transparent);outline-offset:2px;box-shadow:0 0 0 4px color-mix(in srgb,var(--fmh-brand) 13%,transparent)}
.fmh_root *{box-sizing:border-box}
.fmh_hero{position:relative;display:flex;align-items:center;gap:18px;padding:20px 22px;border-radius:16px;border:1px solid color-mix(in srgb,var(--fmh-border2) 80%,transparent);background:linear-gradient(165deg,color-mix(in srgb,var(--fmh-bg3) 86%,transparent),color-mix(in srgb,var(--fmh-bg1) 80%,transparent));overflow:hidden}
.fmh_hero::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 150% at 10% -20%,color-mix(in srgb,var(--fmh-brand) 13%,transparent),transparent 58%),radial-gradient(90% 120% at 90% 130%,color-mix(in srgb,var(--fmh-success) 7%,transparent),transparent 60%)}
.fmh_avatar{width:68px;height:68px;border-radius:18px;flex:none;overflow:hidden;box-shadow:0 8px 22px color-mix(in srgb,var(--fmh-brand) 30%,transparent);position:relative;z-index:1}
.fmh_avatar img{width:100%;height:100%;object-fit:cover;display:block}
.fmh_avatar-fallback{width:100%;height:100%;display:grid;place-items:center;font-weight:800;font-size:22px;color:#fff;letter-spacing:-.5px;background:linear-gradient(150deg,var(--fmh-brand),color-mix(in srgb,var(--fmh-brand) 42%,#101828))}
.fmh_herotext{position:relative;z-index:1;min-width:0;flex:1}
.fmh_herotext h2{margin:0;font-size:22px;font-weight:760;letter-spacing:-.5px;line-height:1.2;background:linear-gradient(120deg,var(--fmh-label) 20%,color-mix(in srgb,var(--fmh-label) 55%,var(--fmh-brand)));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.fmh_herotext .fmh_sub{margin:4px 0 0;font-size:12.5px;color:var(--fmh-label2);max-width:62ch}
.fmh_heroright{position:relative;z-index:1;display:flex;align-items:center;gap:12px;flex:none}
.fmh_ver{font-size:11px;font-weight:600;padding:3px 10px;border-radius:999px;border:1px solid var(--fmh-border1);background:color-mix(in srgb,var(--fmh-bg2) 78%,transparent);color:var(--fmh-label2)}
.fmh_statuspill{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;padding:5px 12px;border-radius:999px;border:1px solid var(--fmh-border1);background:color-mix(in srgb,var(--fmh-bg1) 70%,transparent);color:var(--fmh-label2)}
.fmh_statuspill .dot{width:8px;height:8px;border-radius:50%}
.fmh_statuspill.on{color:var(--fmh-success);border-color:color-mix(in srgb,var(--fmh-success) 45%,transparent);background:color-mix(in srgb,var(--fmh-success) 10%,transparent)}
.fmh_statuspill.on .dot{background:var(--fmh-success);box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-success) 18%,transparent)}
.fmh_statuspill.off{color:var(--fmh-label3)}
.fmh_statuspill.off .dot{background:var(--fmh-label3)}
.fmh_tabs{position:sticky;top:0;z-index:30;display:flex;gap:2px;padding:4px;border-radius:13px;border:1px solid color-mix(in srgb,var(--fmh-border1) 80%,transparent);background:color-mix(in srgb,var(--fmh-bg2) 62%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 7%),0 8px 26px rgb(0 0 0 / 10%);overflow-x:auto}
.fmh_tab{font:inherit;font-size:12.5px;font-weight:600;padding:7px 15px;border-radius:10px;border:0;background:transparent;color:var(--fmh-label2);cursor:pointer;white-space:nowrap;transition:color .18s ease,background .18s ease}
.fmh_tab:hover{color:var(--fmh-label)}
.fmh_tab[data-on="true"]{background:var(--fmh-bg3);color:var(--fmh-label);box-shadow:0 1px 3px rgb(0 0 0 / 12%),inset 0 1px 0 rgb(255 255 255 / 6%)}
.fmh_grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
@media(max-width:760px){.fmh_grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:480px){.fmh_grid{grid-template-columns:1fr}}
.fmh_card{position:relative;display:flex;flex-direction:column;gap:8px;padding:14px 15px;border-radius:13px;border:1px solid var(--fmh-border2);background:color-mix(in srgb,var(--fmh-bg3) 80%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 6%),0 1px 2px color-mix(in srgb,var(--fmh-brand) 7%,transparent),0 3px 10px color-mix(in srgb,var(--fmh-brand) 4%,transparent);transition:transform .2s cubic-bezier(.32,.72,0,1),box-shadow .24s ease,border-color .18s ease}
.fmh_card:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--fmh-brand) 66%,var(--fmh-border2));box-shadow:inset 0 1px 0 rgb(255 255 255 / 9%),0 16px 34px color-mix(in srgb,var(--fmh-brand) 12%,transparent)}
.fmh_card h3{margin:0;font-size:13.5px;font-weight:680;letter-spacing:.1px;color:var(--fmh-label);display:flex;align-items:center;gap:8px}
.fmh_card .fmh_cardsub{font-size:11.5px;color:var(--fmh-label3);margin:0}
.fmh_stat{padding:12px 14px;border-radius:12px;background:color-mix(in srgb,var(--fmh-bg1) 78%,transparent);border:1px solid var(--fmh-border1);box-shadow:inset 0 1px 0 rgb(255 255 255 / 4%)}
.fmh_stat .lbl{font-size:10.5px;font-weight:560;letter-spacing:.4px;text-transform:uppercase;color:var(--fmh-label3)}
.fmh_stat .val{font-size:23px;font-weight:760;letter-spacing:-.6px;line-height:1.15;font-variant-numeric:tabular-nums;margin-top:4px}
.fmh_stat .sub{font-size:11px;color:var(--fmh-label3);font-variant-numeric:tabular-nums}
.fmh_badge{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:600;padding:2px 9px;border-radius:999px;border:1px solid var(--fmh-border1);color:var(--fmh-label2);background:color-mix(in srgb,var(--fmh-bg1) 60%,transparent);white-space:nowrap}
.fmh_badge.ok{color:var(--fmh-success);border-color:color-mix(in srgb,var(--fmh-success) 45%,transparent);background:color-mix(in srgb,var(--fmh-success) 10%,transparent)}
.fmh_badge.warn{color:var(--fmh-warn);border-color:color-mix(in srgb,var(--fmh-warn) 45%,transparent);background:color-mix(in srgb,var(--fmh-warn) 10%,transparent)}
.fmh_badge.err{color:var(--fmh-error);border-color:color-mix(in srgb,var(--fmh-error) 45%,transparent);background:color-mix(in srgb,var(--fmh-error) 10%,transparent)}
.fmh_badge.muted{color:var(--fmh-label3)}
.fmh_badge.brand{color:var(--fmh-brand);border-color:color-mix(in srgb,var(--fmh-brand) 45%,transparent);background:color-mix(in srgb,var(--fmh-brand) 9%,transparent)}
.fmh_id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--fmh-label3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fmh_url{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--fmh-label2);background:var(--fmh-bg1);border:1px solid var(--fmh-border1);border-radius:9px;padding:7px 10px;overflow-wrap:anywhere;word-break:break-all}
.fmh_keybox{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:var(--fmh-label2);background:var(--fmh-bg1);border:1px solid var(--fmh-border1);border-radius:9px;padding:7px 10px;overflow-wrap:anywhere;word-break:break-all;min-height:34px;display:flex;align-items:center}
.fmh_btn{font:inherit;font-size:12px;font-weight:580;padding:6px 14px;border-radius:9px;border:1px solid var(--fmh-border2);background:color-mix(in srgb,var(--fmh-bg3) 84%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 5%),0 1px 2px rgb(0 0 0 / 6%);color:var(--fmh-label);cursor:pointer;transition:transform .18s cubic-bezier(.32,.72,0,1),border-color .2s,background .2s,box-shadow .22s,opacity .16s ease;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.fmh_btn:hover:not(:disabled){border-color:color-mix(in srgb,var(--fmh-brand) 62%,var(--fmh-border2));background:color-mix(in srgb,var(--fmh-brand) 7%,var(--fmh-bg3));transform:translateY(-1px);box-shadow:inset 0 1px 0 rgb(255 255 255 / 7%),0 3px 8px rgb(0 0 0 / 9%)}
.fmh_btn:active:not(:disabled){transform:translateY(0)}
.fmh_btn:disabled{opacity:.55;cursor:not-allowed}
.fmh_btn.primary{background:linear-gradient(180deg,color-mix(in srgb,var(--fmh-brand) 88%,#fff),var(--fmh-brand));border-color:color-mix(in srgb,var(--fmh-brand) 82%,#000);color:#fff;box-shadow:inset 0 1px 0 rgb(255 255 255 / 18%),0 2px 8px color-mix(in srgb,var(--fmh-brand) 32%,transparent)}
.fmh_btn.primary:hover:not(:disabled){background:linear-gradient(180deg,var(--fmh-brand),color-mix(in srgb,var(--fmh-brand) 88%,#000));border-color:var(--fmh-brand);box-shadow:inset 0 1px 0 rgb(255 255 255 / 20%),0 4px 14px color-mix(in srgb,var(--fmh-brand) 42%,transparent)}
.fmh_btn.ghost{background:transparent;box-shadow:none;border-color:transparent;color:var(--fmh-label2)}
.fmh_btn.ghost:hover:not(:disabled){background:color-mix(in srgb,var(--fmh-bg1) 80%,transparent);border-color:var(--fmh-border1);color:var(--fmh-label)}
.fmh_btn.danger{color:var(--fmh-error);border-color:color-mix(in srgb,var(--fmh-error) 40%,var(--fmh-border2))}
.fmh_btn.danger:hover:not(:disabled){background:color-mix(in srgb,var(--fmh-error) 8%,transparent);border-color:var(--fmh-error);color:var(--fmh-error)}
.fmh_btn.mini{font-size:11px;font-weight:540;padding:4px 10px;border-radius:8px}
.fmh_btn[aria-busy="true"]::after{content:"";width:12px;height:12px;border-radius:50%;border:2px solid color-mix(in srgb,currentColor 30%,var(--fmh-label2));border-top-color:var(--fmh-label);animation:fmh-spin .7s linear infinite}
@keyframes fmh-spin{to{transform:rotate(360deg)}}
.fmh_switch{display:inline-flex;align-items:center;gap:8px;cursor:pointer;user-select:none}
.fmh_switch i{width:38px;height:21px;border-radius:999px;background:var(--fmh-bg1);border:1px solid var(--fmh-border2);box-shadow:inset 0 1px 3px rgb(0 0 0 / 8%);position:relative;transition:background .2s ease,border-color .2s ease,box-shadow .2s;flex:none}
.fmh_switch i::after{content:"";position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:var(--fmh-label2);box-shadow:0 1px 3px rgb(0 0 0 / 22%);transition:transform .26s cubic-bezier(.34,1.3,.64,1),background .2s ease}
.fmh_switch[aria-checked="true"] i{background:var(--fmh-brand);border-color:color-mix(in srgb,var(--fmh-brand) 85%,#000);box-shadow:inset 0 1px 3px rgb(0 0 0 / 12%)}
.fmh_switch[aria-checked="true"] i::after{transform:translateX(17px);background:#fff}
.fmh_switch:focus-visible i{box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-brand) 22%,transparent)}
.fmh_switch .lbl{font-size:12px;color:var(--fmh-label2)}
.fmh_switch[aria-checked="true"] .lbl{color:var(--fmh-label)}
.fmh_field{display:flex;flex-direction:column;gap:5px;min-width:0}
.fmh_field>span{font-size:11px;color:var(--fmh-label3)}
.fmh_input{font:inherit;font-size:12px;padding:7px 10px;border-radius:9px;border:1px solid var(--fmh-border2);background:var(--fmh-bg1);box-shadow:inset 0 1px 2px rgb(0 0 0 / 5%);color:var(--fmh-label);min-width:0;width:100%;transition:border-color .16s ease,box-shadow .16s ease}
.fmh_input::placeholder{color:var(--fmh-label3)}
.fmh_input:hover{border-color:color-mix(in srgb,var(--fmh-border2) 60%,var(--fmh-label3))}
.fmh_input:focus{outline:none;border-color:var(--fmh-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-brand) 20%,transparent)}
.fmh_textarea{font:inherit;font-size:12px;padding:7px 10px;border-radius:9px;border:1px solid var(--fmh-border2);background:var(--fmh-bg1);box-shadow:inset 0 1px 2px rgb(0 0 0 / 5%);color:var(--fmh-label);min-width:0;width:100%;resize:vertical;min-height:64px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;line-height:1.5}
.fmh_textarea:focus{outline:none;border-color:var(--fmh-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-brand) 20%,transparent)}
.fmh_chips{display:flex;flex-wrap:wrap;gap:6px}
.fmh_chip{font-size:11px;padding:3px 10px;border-radius:999px;border:1px solid var(--fmh-border1);background:color-mix(in srgb,var(--fmh-bg1) 72%,transparent);color:var(--fmh-label2);overflow-wrap:anywhere;max-width:100%}
.fmh_chip.free{color:var(--fmh-success);border-color:color-mix(in srgb,var(--fmh-success) 45%,transparent);background:color-mix(in srgb,var(--fmh-success) 10%,transparent)}
.fmh_chip.byok{color:var(--fmh-brand);border-color:color-mix(in srgb,var(--fmh-brand) 45%,transparent);background:color-mix(in srgb,var(--fmh-brand) 9%,transparent)}
.fmh_chip.auto{color:#fff;background:var(--fmh-brand);border-color:var(--fmh-brand)}
.fmh_row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.fmh_row.between{justify-content:space-between}
.fmh_note{font-size:11.5px;color:var(--fmh-label3);line-height:1.55;margin:0}
.fmh_callout{display:flex;gap:9px;padding:11px 13px;border-radius:11px;border:1px solid color-mix(in srgb,var(--fmh-warn) 45%,transparent);background:color-mix(in srgb,var(--fmh-warn) 9%,transparent);font-size:11.5px;line-height:1.5;color:var(--fmh-label)}
.fmh_callout.err{border-color:color-mix(in srgb,var(--fmh-error) 45%,transparent);background:color-mix(in srgb,var(--fmh-error) 9%,transparent)}
.fmh_callout.ok{border-color:color-mix(in srgb,var(--fmh-success) 45%,transparent);background:color-mix(in srgb,var(--fmh-success) 9%,transparent)}
.fmh_callout b{display:block;margin-bottom:2px}
.fmh_table{width:100%;border-collapse:collapse;font-size:12px}
.fmh_table th{text-align:left;font-weight:560;font-size:10.5px;letter-spacing:.4px;text-transform:uppercase;color:var(--fmh-label3);padding:0 10px 8px;border-bottom:1px solid var(--fmh-border1);white-space:nowrap}
.fmh_table td{padding:7px 10px;border-bottom:1px solid color-mix(in srgb,var(--fmh-border1) 62%,transparent);font-variant-numeric:tabular-nums;vertical-align:middle}
.fmh_table tbody tr:hover td{background:color-mix(in srgb,var(--fmh-brand) 5%,transparent)}
.fmh_table td.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--fmh-label2)}
.fmh_table tr.fail td{color:var(--fmh-error)}
.fmh_chart{display:flex;align-items:flex-end;gap:3px;height:90px;padding:8px 4px 0;border-bottom:1px solid var(--fmh-border1)}
.fmh_bar{flex:1;min-width:0;border-radius:3px 3px 0 0;background:linear-gradient(180deg,color-mix(in srgb,var(--fmh-brand) 70%,transparent),var(--fmh-brand));min-height:2px;transition:height .3s ease;position:relative}
.fmh_bar.zero{background:color-mix(in srgb,var(--fmh-border1) 70%,transparent);min-height:2px}
.fmh_chartlabels{display:flex;gap:3px;padding:4px 4px 0}
.fmh_chartlabels span{flex:1;min-width:0;text-align:center;font-size:9px;color:var(--fmh-label3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fmh_empty{padding:20px;text-align:center;color:var(--fmh-label3);font-size:12.5px;border:1px dashed var(--fmh-border1);border-radius:12px;background:color-mix(in srgb,var(--fmh-bg1) 50%,transparent)}
.fmh_skel{position:relative;overflow:hidden;border-radius:12px;background:color-mix(in srgb,var(--fmh-bg2) 60%,transparent);border:1px solid color-mix(in srgb,var(--fmh-border1) 60%,transparent);min-height:64px}
.fmh_skel::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 30%,color-mix(in srgb,var(--fmh-bg1) 55%,transparent) 50%,transparent 70%);transform:translateX(-100%);animation:fmh-shine 1.8s ease-in-out infinite}
@keyframes fmh-shine{to{transform:translateX(100%)}}
.fmh_toast{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;pointer-events:none}
.fmh_toast .item{pointer-events:auto;display:flex;align-items:center;justify-content:center;gap:8px;padding:14px 22px;max-width:min(560px,88vw);border-radius:13px;border:1px solid var(--fmh-border2);background:color-mix(in srgb,var(--fmh-bg2) 96%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 8%),0 20px 60px rgb(0 0 0 / 38%);font-size:14px;line-height:1.55;text-align:center;color:var(--fmh-label);animation:fmh-pop .26s cubic-bezier(.16,1,.3,1)}
.fmh_toast .item.ok{border-left:3px solid var(--fmh-success)}
.fmh_toast .item.err{border-left:3px solid var(--fmh-error)}
.fmh_toast .item.warn{border-left:3px solid var(--fmh-warn)}
@keyframes fmh-pop{from{opacity:0;transform:translateY(6px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
.fmh_fold{border-top:1px dashed color-mix(in srgb,var(--fmh-border1) 85%,transparent);padding-top:10px;display:flex;flex-direction:column;gap:8px;margin-top:4px}
.fmh_foldbtn{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:var(--fmh-label2);background:transparent;border:0;cursor:pointer;font-family:inherit;padding:0;transition:color .15s ease}
.fmh_foldbtn:hover{color:var(--fmh-label)}
.fmh_lane{position:relative;display:flex;flex-direction:column;gap:10px;padding:15px 16px;border-radius:14px;border:1px solid var(--fmh-border2);background:color-mix(in srgb,var(--fmh-bg3) 78%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 5%),0 1px 2px rgb(0 0 0 / 5%);overflow:hidden}
.fmh_lane::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,var(--fmh-brand),transparent 80%);opacity:.9}
.fmh_lane[data-state="err"]::before{background:linear-gradient(90deg,var(--fmh-error),transparent 80%)}
.fmh_lane[data-state="warn"]::before{background:linear-gradient(90deg,var(--fmh-warn),transparent 80%)}
.fmh_lane[data-state="off"]::before{background:linear-gradient(90deg,var(--fmh-label3),transparent 80%);opacity:.6}
.fmh_dirhero{display:flex;flex-direction:column;gap:12px;padding:4px 0 16px;border-bottom:1px solid var(--fmh-border2)}
.fmh_pagehead{display:flex;align-items:flex-end;gap:14px;flex-wrap:wrap}
.fmh_pagetitle{display:flex;flex-direction:column;gap:6px;min-width:0}
.fmh_pagetitle h2{margin:0;font-size:22px;font-weight:760;letter-spacing:-.5px;line-height:1.2;background:linear-gradient(120deg,var(--fmh-label) 20%,color-mix(in srgb,var(--fmh-label) 55%,var(--fmh-brand)));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.fmh_pagesub{margin:0;font-size:12.5px;color:var(--fmh-label2);max-width:70ch}
.fmh_pills{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto;align-items:center}
.fmh_pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;border:1px solid var(--fmh-border1);background:color-mix(in srgb,var(--fmh-bg2) 78%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 4%);font-size:11.5px;color:var(--fmh-label2);white-space:nowrap}
.fmh_pill.strong{color:var(--fmh-label);border-color:var(--fmh-border2)}
.fmh_dot{width:6px;height:6px;border-radius:50%;background:var(--fmh-label3);flex:none}
.fmh_dot.ok{background:var(--fmh-success);box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-success) 18%,transparent);animation:fmh-dot-breathe 2.6s ease-in-out infinite}
.fmh_dot.warn{background:var(--fmh-warn);box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-warn) 18%,transparent)}
.fmh_dot.err{background:var(--fmh-error);box-shadow:0 0 0 3px color-mix(in srgb,var(--fmh-error) 18%,transparent)}
@keyframes fmh-dot-breathe{0%,100%{opacity:1}50%{opacity:.45}}
.fmh_dirtools{display:flex;align-items:flex-end;flex-wrap:wrap;gap:10px}
.fmh_dirtools label{display:flex;flex-direction:column;gap:5px;font-size:11px;color:var(--fmh-label2);min-width:0;flex:1 1 140px}
.fmh_dirtools label:first-child{flex:3 1 220px}
.fmh_dirtools .fmh_input{width:100%;min-width:0;box-sizing:border-box}
.fmh_dircount{font-size:11px;color:var(--fmh-label3);font-variant-numeric:tabular-nums}
.fmh_dir{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));align-items:start;gap:10px}
.fmh_chan{position:relative;min-width:0;min-height:0;padding:14px;border:1px solid var(--fmh-border2);border-radius:12px;background:color-mix(in srgb,var(--fmh-bg1) 82%,transparent);display:flex;flex-direction:column;gap:10px;overflow-wrap:anywhere;overflow:hidden;transition:border-color .2s ease,box-shadow .22s ease,transform .22s cubic-bezier(.32,.72,0,1),opacity .2s ease}
.fmh_chan::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,var(--chan-accent,var(--fmh-brand)),transparent 78%);opacity:.9}
.fmh_chan:hover{transform:translateY(-2px);border-color:color-mix(in srgb,var(--chan-accent,var(--fmh-brand)) 52%,var(--fmh-border2));box-shadow:0 14px 32px color-mix(in srgb,var(--chan-accent,var(--fmh-brand)) 14%,transparent)}
.fmh_chan.off{opacity:.62}
.fmh_chan[data-state="connected"]{border-color:color-mix(in srgb,var(--chan-accent,var(--fmh-brand)) 34%,var(--fmh-border2))}
.fmh_chan[data-state="closed"]::before{background:linear-gradient(90deg,var(--fmh-label3),transparent);opacity:.5}
.fmh_chan[data-state="loading"]::before{background:linear-gradient(90deg,var(--fmh-warn),transparent);opacity:.6}
.fmh_chanhead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fmh_chanlogo{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;flex:none;padding:0;overflow:hidden;font-weight:800;font-size:12px;color:#fff;letter-spacing:-.3px;background:linear-gradient(150deg,var(--chan-accent,var(--fmh-brand)),color-mix(in srgb,var(--chan-accent,var(--fmh-brand)) 45%,#101828));box-shadow:0 6px 16px color-mix(in srgb,var(--chan-accent,var(--fmh-brand)) 30%,transparent),inset 0 1px 0 rgb(255 255 255 / 22%);transition:transform .35s cubic-bezier(.34,1.56,.64,1)}
.fmh_chan:hover .fmh_chanlogo{transform:scale(1.06) rotate(-3deg)}
.fmh_chanlogo img{width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block}
.fmh_chanid{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.fmh_chanid b{font-size:14px;font-weight:700;letter-spacing:-.2px;color:var(--fmh-label);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fmh_chanid span{font-size:11px;color:var(--fmh-label3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fmh_chanstate{margin-left:auto;display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--fmh-label2);padding:3px 10px;border-radius:999px;border:1px solid color-mix(in srgb,var(--fmh-border1) 90%,transparent);background:color-mix(in srgb,var(--fmh-bg1) 70%,transparent);white-space:nowrap}
.fmh_chanmeta{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;font-size:11.5px;color:var(--fmh-label3)}
.fmh_chanmeta b{color:var(--fmh-label2);font-weight:650;font-variant-numeric:tabular-nums}
.fmh_chanacts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fmh_chanacts .fmh_btn{margin-left:0;flex:none}
.fmh_chanacts-right{margin-left:auto;display:inline-flex;gap:4px}
.fmh_chansubacts{padding-top:2px}
.fmh_chandetail{display:flex;flex-direction:column;gap:10px;padding-top:12px;border-top:1px solid var(--fmh-border1);min-width:0}
.fmh_chandetail .fmh_divider{display:none}
.fmh_seg{display:inline-flex;padding:3px;border-radius:10px;border:1px solid var(--fmh-border1);background:var(--fmh-bg1);gap:2px;box-shadow:inset 0 1px 2px rgb(0 0 0 / 5%);flex-wrap:wrap}
.fmh_seg button{border:0;background:transparent;color:var(--fmh-label2);font:inherit;font-size:11.5px;font-weight:550;padding:3px 11px;border-radius:8px;cursor:pointer;transition:color .16s ease,background .16s ease,box-shadow .16s ease}
.fmh_seg button:hover:not(:disabled){color:var(--fmh-label)}
.fmh_seg button[aria-pressed="true"]{background:var(--fmh-bg3);color:var(--fmh-label);box-shadow:0 1px 3px rgb(0 0 0 / 12%),inset 0 1px 0 rgb(255 255 255 / 6%)}
.fmh_seg button:disabled{opacity:.5;cursor:not-allowed}
.fmh_meta{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:11.5px;color:var(--fmh-label3)}
.fmh_creditsummary{display:inline-flex;align-items:center;gap:6px 8px;flex-wrap:wrap;min-width:0}
.fmh_credittotal b{color:var(--fmh-success);font-variant-numeric:tabular-nums}
.fmh_minibtn{border:1px solid var(--fmh-border1);background:transparent;color:var(--fmh-label2);font:inherit;font-size:10.5px;line-height:1.4;padding:1px 8px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:border-color .16s ease,color .16s ease}
.fmh_minibtn:hover:not(:disabled){border-color:var(--fmh-border2);color:var(--fmh-label)}
.fmh_minibtn:disabled{opacity:.5;cursor:not-allowed}
.fmh_creditbadge{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:600;padding:2px 9px;border-radius:999px;border:1px solid color-mix(in srgb,var(--fmh-warn) 50%,transparent);background:color-mix(in srgb,var(--fmh-warn) 9%,transparent);color:var(--fmh-warn);white-space:nowrap}
.fmh_creditbadge.strong{max-width:100%;white-space:normal;overflow-wrap:anywhere;color:var(--fmh-success);border-color:color-mix(in srgb,var(--fmh-success) 50%,transparent);background:color-mix(in srgb,var(--fmh-success) 9%,transparent)}
.fmh_balanceerror{flex-basis:100%;overflow-wrap:anywhere;color:var(--fmh-error);font-size:11px}
.fmh_balanceerror.inline{flex-basis:auto;display:inline-flex;align-items:center;gap:6px}
.fmh_meta b{color:var(--fmh-label2);font-weight:650;font-variant-numeric:tabular-nums}
.fmh_modelrow{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:9px;background:color-mix(in srgb,var(--fmh-bg1) 55%,transparent);font-size:11.5px;flex-wrap:wrap}
.fmh_modelrow:hover{background:color-mix(in srgb,var(--fmh-bg1) 85%,transparent)}
.fmh_form{display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:14px;border:1px solid var(--fmh-border2);background:color-mix(in srgb,var(--fmh-bg2) 82%,transparent)}
.fmh_form .row{display:flex;gap:12px;flex-wrap:wrap}
.fmh_form .row>*{flex:1;min-width:140px}
.fmh_check{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--fmh-label2);cursor:pointer}
.fmh_check input{accent-color:var(--fmh-brand);width:15px;height:15px}
.fmh_about{font-size:11.5px;color:var(--fmh-label3);line-height:1.6}
.fmh_footer{display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap;padding:10px 4px 2px;border-top:1px solid var(--fmh-border1);font-size:11.5px;color:var(--fmh-label3)}
.fmh_feedback{color:var(--fmh-brand);text-decoration:none;font-weight:600;cursor:pointer;overflow-wrap:anywhere}
.fmh_feedback:hover{text-decoration:underline}
.fmh_sectionhead{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;padding-bottom:6px;border-bottom:1px solid var(--fmh-border1)}
.fmh_sectionhead h3{margin:0;font-size:14px;font-weight:680;color:var(--fmh-label)}
.fmh_sectionhead .hint{font-size:11.5px;color:var(--fmh-label3);margin-left:auto}
.fmh_divider{border:0;border-top:1px solid var(--fmh-border1);margin:2px 0}
.fmh_skelgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
@media(max-width:760px){.fmh_skelgrid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:480px){.fmh_skelgrid{grid-template-columns:1fr}}
.fmh_accrow{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;background:color-mix(in srgb,var(--fmh-bg1) 62%,transparent);font-size:11.5px;flex-wrap:wrap}
.fmh_accrow:hover{background:color-mix(in srgb,var(--fmh-bg1) 88%,transparent)}
.fmh_accmodels{display:flex;flex-direction:column;gap:4px;max-height:230px;overflow:auto;padding-right:2px}
.fmh_loginbox{display:flex;flex-direction:column;gap:6px;padding:9px 11px;border-radius:10px;border:1px solid color-mix(in srgb,var(--fmh-brand) 40%,transparent);background:color-mix(in srgb,var(--fmh-brand) 7%,transparent);font-size:11.5px}
.fmh_infoblock{display:flex;flex-direction:column;gap:6px;padding:9px 11px;border-radius:10px;border:1px solid var(--fmh-border1);background:color-mix(in srgb,var(--fmh-bg1) 55%,transparent)}
.fmh_accitem{display:flex;flex-direction:column;gap:6px}
/* ── 省 Token（复刻 开源组件 SaverPage 外观）────────────────────── */
.fmh_saver{display:flex;flex-direction:column;gap:18px}
.fmh_saverhero{position:relative;display:flex;flex-direction:column;gap:12px;padding:18px 20px;border-radius:16px;border:1px solid color-mix(in srgb,var(--fmh-border2) 78%,transparent);background:linear-gradient(165deg,color-mix(in srgb,var(--fmh-bg3) 86%,transparent),color-mix(in srgb,var(--fmh-bg1) 78%,transparent));overflow:hidden}
.fmh_saverhero::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 150% at 12% -20%,color-mix(in srgb,var(--fmh-brand) 12%,transparent),transparent 58%),radial-gradient(90% 120% at 88% 130%,color-mix(in srgb,var(--fmh-success) 8%,transparent),transparent 60%)}
.fmh_saverhero>*{position:relative}
.fmh_saver_sec{display:flex;flex-direction:column;gap:10px}
.fmh_saver_sechead{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;padding-bottom:6px;border-bottom:1px solid var(--fmh-border1)}
.fmh_saver_fmh_sec_title,.fmh_saver_sechead h3{margin:0;font-size:14px;font-weight:680;letter-spacing:-.2px;color:var(--fmh-label)}
.fmh_saver_sechead .hint{font-size:11.5px;color:var(--fmh-label3);margin-left:auto}
.fmh_saver_panel{padding:16px;border-radius:16px;border:1px solid var(--fmh-border2);background:color-mix(in srgb,var(--fmh-bg2) 82%,transparent);box-shadow:inset 0 1px 0 rgb(255 255 255 / 5%),0 2px 6px rgb(0 0 0 / 4%);display:flex;flex-direction:column;gap:12px}
.fmh_saver_stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px}
.fmh_saver_stat{padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--fmh-bg1) 78%,transparent);border:1px solid var(--fmh-border1);box-shadow:inset 0 1px 0 rgb(255 255 255 / 4%)}
.fmh_saver_stat b{display:block;font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.3px}
.fmh_saver_stat span{font-size:10.5px;color:var(--fmh-label3)}
.fmh_saver_duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(272px,100%),1fr));gap:12px;align-items:start}
.fmh_saver_duo>*{min-width:0}
.fmh_saver_field{display:flex;flex-direction:column;gap:4px;min-width:120px}
.fmh_saver_field>span{font-size:11px;color:var(--fmh-label3);line-height:1.5}
.fmh_saver_value{font-size:20px;font-weight:760;letter-spacing:-.4px;line-height:1.15;font-variant-numeric:tabular-nums;color:var(--fmh-label)}
.fmh_saver_meter{height:9px;border-radius:99px;background:var(--fmh-bg1);border:1px solid var(--fmh-border1);overflow:hidden}
.fmh_saver_meter i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,color-mix(in srgb,var(--fmh-brand) 62%,transparent),var(--fmh-brand));transition:width .55s cubic-bezier(.22,.61,.36,1)}
.fmh_saver_rise{animation:fmh-saver-rise .22s cubic-bezier(.22,.61,.36,1) backwards}
@keyframes fmh-saver-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
@media(max-width:600px){.fmh_saver_duo{grid-template-columns:1fr}}
`

    // ── tiny UI primitives ───────────────────────────────────────────────────
    function IconAvatar() {
      const [failed, setFailed] = useState(false)
      if (failed) return h('div', { className: 'fmh_avatar-fallback' }, 'FM')
      return h('img', {
        className: 'fmh_avatar',
        src: API_BASE + '/icon',
        alt: 'FreeModel Hub',
        onError: () => setFailed(true),
      })
    }

    function Badge({ tone, title, children }) {
      return h('span', { className: 'fmh_badge ' + (tone || ''), title }, children)
    }

    function Switch({ checked, onChange, disabled, label, noLabel }) {
      return h('button', {
        className: 'fmh_switch',
        role: 'switch',
        'aria-checked': checked ? 'true' : 'false',
        'aria-label': label || (checked ? '开启' : '关闭'),
        disabled: disabled,
        onClick: () => { if (!disabled) onChange(!checked) },
      }, h('i', null), noLabel ? null : h('span', { className: 'lbl' }, label || ''))
    }

    function Btn({ children, onClick, disabled, busy, primary, ghost, danger, mini, title, type }) {
      const cls = ['fmh_btn']
      if (primary) cls.push('primary')
      if (ghost) cls.push('ghost')
      if (danger) cls.push('danger')
      if (mini) cls.push('mini')
      return h('button', {
        className: cls.join(' '),
        onClick: onClick,
        disabled: disabled || busy,
        'aria-busy': busy ? 'true' : undefined,
        title: title,
        type: type || 'button',
      }, busy ? h('span', { style: { display: 'inline-block', width: '12px', height: '12px' } }) : null, children)
    }

    function Field({ label, children, hint }) {
      return h('div', { className: 'fmh_field' },
        h('span', null, label),
        children,
        hint ? h('span', { className: 'fmh_note' }, hint) : null)
    }

    function CopyButton({ text, label }) {
      const [copied, setCopied] = useState(false)
      const onCopy = useCallback(async () => {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text)
          } else {
            const ta = document.createElement('textarea')
            ta.value = text
            ta.style.position = 'fixed'
            ta.style.opacity = '0'
            document.body.appendChild(ta)
            ta.select()
            try { document.execCommand('copy') } catch { /* ignore */ }
            document.body.removeChild(ta)
          }
          setCopied(true)
          setTimeout(() => setCopied(false), 1600)
        } catch { /* ignore */ }
      }, [text])
      return h(Btn, { mini: true, ghost: !copied, onClick: onCopy, title: '复制' },
        copied ? '已复制' : (label || '复制'))
    }

    // ── Hero ─────────────────────────────────────────────────────────────────
    function Hero({ enabled, onToggle }) {
      return h('div', { className: 'fmh_hero' },
        h(IconAvatar),
        h('div', { className: 'fmh_herotext' },
          h('h2', null, 'FreeModel Hub'),
          h('p', { className: 'fmh_sub' }, '本地 AI 模型聚合网关 · 免费线路自动降级 · 账号渠道 · BYOK 自定义模型')),
        h('div', { className: 'fmh_heroright' },
          h('span', { className: 'fmh_ver' }, 'v0.8.0'),
          h('span', { className: 'fmh_statuspill ' + (enabled ? 'on' : 'off') },
            h('span', { className: 'dot' }),
            enabled ? '运行中' : '已停用'),
          h(Switch, { checked: enabled, onChange: onToggle, label: '总开关' })))
    }

    // ── Stat cards ───────────────────────────────────────────────────────────
    function StatCards({ stats }) {
      const t = stats && stats.totals ? stats.totals : {}
      const td = stats && stats.today ? stats.today : {}
      const successRate = (() => {
        const denom = (Number(t.success) || 0) + (Number(t.errors) || 0)
        if (denom <= 0) return null
        return Math.round((Number(t.success) || 0) * 100 / denom)
      })()
      return h('div', { className: 'fmh_grid' },
        h('div', { className: 'fmh_stat' },
          h('div', { className: 'lbl' }, '今日请求'),
          h('div', { className: 'val' }, fmtNum(td.requests)),
          h('div', { className: 'sub' }, `失败 ${fmtNum(td.errors)} 次`)),
        h('div', { className: 'fmh_stat' },
          h('div', { className: 'lbl' }, '今日 Tokens'),
          h('div', { className: 'val' }, fmtTokens(td.tokens)),
          h('div', { className: 'sub' }, `输入 ${fmtTokens(td.inputTokens)} · 输出 ${fmtTokens(td.outputTokens)}`)),
        h('div', { className: 'fmh_stat' },
          h('div', { className: 'lbl' }, '累计 Tokens'),
          h('div', { className: 'val' }, fmtTokens(t.tokens)),
          h('div', { className: 'sub' }, `累计请求 ${fmtNum(t.requests)} 次`)),
        h('div', { className: 'fmh_stat' },
          h('div', { className: 'lbl' }, '成功率'),
          h('div', { className: 'val' }, successRate === null ? '—' : successRate + '%'),
          h('div', { className: 'sub' }, `成功 ${fmtNum(t.success)} · 失败 ${fmtNum(t.errors)}`)))
    }

    // ── Gateway card ─────────────────────────────────────────────────────────
    function GatewayCard({ gw, onToggleGateway }) {
      const [showKey, setShowKey] = useState(false)
      const running = gw && gw.running === true
      const port = gw && Number(gw.port) ? Number(gw.port) : 18999
      const host = (gw && gw.host) || '127.0.0.1'
      const url = gw && gw.url ? gw.url : `http://${host}:${port}/v1`
      const realKey = gw && gw.apiKey ? gw.apiKey : ''
      const preview = (gw && gw.keyPreview) || (realKey ? realKey.slice(0, 4) + '••••' + realKey.slice(-4) : '—')
      const display = showKey && realKey ? realKey : preview
      return h('div', { className: 'fmh_card' },
        h('div', { className: 'fmh_row between' },
          h('h3', null, '网关'),
          running
            ? h(Badge, { tone: 'ok' }, '运行中')
            : h(Badge, { tone: 'err' }, '未启动')),
        gw && gw.error
          ? h('div', { className: 'fmh_callout err' },
              h('b', null, '网关启动失败'),
              h('div', null, String(gw.error)),
              h('div', { className: 'fmh_note', style: { marginTop: '6px' } }, '可在「设置」里修改端口后重试。'))
          : null,
        h('div', null,
          h('div', { className: 'fmh_note', style: { marginBottom: '4px' } }, 'OpenAI 兼容地址'),
          h('div', { className: 'fmh_url' }, url),
          h('div', { className: 'fmh_row', style: { marginTop: '6px' } },
            h(CopyButton, { text: url }))),
        h('div', null,
          h('div', { className: 'fmh_note', style: { marginBottom: '4px' } }, 'API Key'),
          h('div', { className: 'fmh_keybox' }, display || '—'),
          h('div', { className: 'fmh_row', style: { marginTop: '6px' } },
            h(Btn, { mini: true, ghost: true, onClick: () => setShowKey(v => !v) }, showKey ? '隐藏' : '显示'),
            realKey ? h(CopyButton, { text: realKey }) : null)),
        h('details', { className: 'fmh_fold' },
          h('summary', { className: 'fmh_foldbtn' }, '用法示例 ▾'),
          h('div', { className: 'fmh_note' },
            'Base URL 与 API Key 填入任何 OpenAI 兼容客户端（Cherry Studio、Open WebUI、Cline 等）即可使用。',
            h('div', { className: 'fmh_url', style: { marginTop: '6px' } }, `curl ${url}/models -H "Authorization: Bearer ${realKey || '<API_KEY>'}"`))),
        h('hr', { className: 'fmh_divider' }),
        h('div', { className: 'fmh_row between' },
          h('span', { className: 'fmh_note' }, '监听地址'),
          h('span', { className: 'fmh_note' }, `${host}:${port}`),
          h(Switch, { checked: gw && gw.enabled !== false, onChange: onToggleGateway, label: '网关开关' })))
    }

    // ── Lane card ────────────────────────────────────────────────────────────
    const LANE_META = {
      opencode: { note: '免密 OpenCode 免费池（DeepSeek V4.1 Flash / GLM 5.3 Flash 等），仅保留 ≥100B 前沿或未标注规模聊天模型；按 IP 有免费额度，限流时自动降级' },
      kilo: { note: '免密 Kilo AI Gateway，仅保留 ≥100B 或未标注规模的前沿免费模型（Auto Free / INTELLECT-4 / Nemotron Super VL 等），已过滤 <100B 小模型；约 100 次/小时/IP' },
      freeai: { note: '免密 OpenAI 兼容线；上游当前全部为 Qwen4 35B（<100B），已过滤为空，不再展示模型' },
      pollinations: { note: '免密匿名线；上游当前仅 30B Nemotron 3.5 Lightning（openai-fast 等别名），已过滤为空；上游非流式自动转 SSE' },
    }
    function laneTone(status) {
      if (status === 'ready') return 'ok'
      if (status === 'cooldown') return 'warn'
      if (status === 'error') return 'err'
      return 'muted'
    }
    function laneState(status) {
      if (status === 'ready') return 'on'
      if (status === 'cooldown') return 'warn'
      if (status === 'error') return 'err'
      return 'off'
    }
    function LaneCard({ lane, onToggle, onSaveUrl }) {
      const [editingUrl, setEditingUrl] = useState(false)
      const [urlDraft, setUrlDraft] = useState(lane.baseUrl || '')
      const tone = laneTone(lane.status)
      const meta = LANE_META[lane.id] || { note: '' }
      return h('div', { className: 'fmh_lane', 'data-state': laneState(lane.status) },
        h('div', { className: 'fmh_row between' },
          h('h3', { style: { margin: 0 } }, lane.name || lane.id),
          h(Badge, { tone: tone }, lane.status === 'ready' ? '正常' : lane.status === 'cooldown' ? '冷却中' : lane.status === 'error' ? '错误' : lane.status === 'disabled' ? '已停用' : '未探测')),
        h('p', { className: 'fmh_note' }, meta.note || lane.note || ''),
        h('div', { className: 'fmh_meta' },
          h('span', null, h('b', null, fmtNum(lane.modelCount)) + ' 个模型')),
        lane.lastError
          ? h('div', { className: 'fmh_note', style: { color: 'var(--fmh-error)' } }, String(lane.lastError))
          : null,
        h('hr', { className: 'fmh_divider' }),
        h('div', { className: 'fmh_row between' },
          h(Switch, { checked: lane.enabled !== false, onChange: onToggle, label: lane.name + ' 开关' }),
          h(Btn, { mini: true, ghost: true, onClick: () => { setUrlDraft(lane.baseUrl || ''); setEditingUrl(true) } }, '编辑 Base URL')),
        editingUrl
          ? h('div', { className: 'fmh_fold' },
              h(Field, { label: 'Base URL' },
                h('input', {
                  className: 'fmh_input',
                  value: urlDraft,
                  placeholder: 'https://...',
                  onChange: e => setUrlDraft(e.target.value),
                })),
              h('div', { className: 'fmh_row' },
                h(Btn, { mini: true, primary: true, onClick: () => onSaveUrl(lane.id, urlDraft) }, '保存'),
                h(Btn, { mini: true, ghost: true, onClick: () => setEditingUrl(false) }, '取消')))
          : null,
        h('div', { className: 'fmh_note' }, '自动降级顺序：Kilo → OpenCode 免费（Free.ai / Pollinations 当前无 ≥100B 模型，自动跳过）'))
    }

    // ── Provider card ────────────────────────────────────────────────────────
    function ProviderCard({ provider, onToggle, onTest, onEdit, onDelete }) {
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [testResult, setTestResult] = useState(null)
      const [testing, setTesting] = useState(false)
      const models = Array.isArray(provider.models) ? provider.models : []
      const hasKey = provider.hasApiKey === true
      const keyMask = provider.apiKeyMask || '••••'
      const runTest = async () => {
        setTesting(true)
        setTestResult(null)
        try {
          const r = await onTest(provider.id)
          setTestResult(r)
        } catch (e) {
          setTestResult({ ok: false, error: String(e && e.message || e) })
        } finally { setTesting(false) }
      }
      return h('div', { className: 'fmh_provider' },
        h('div', { className: 'fmh_providerhead' },
          h('span', { className: 'name' }, provider.name || provider.id),
          h(Switch, { checked: provider.enabled !== false, onChange: () => onToggle(provider.id, provider.enabled === false), label: '启用' })),
        h('div', { className: 'fmh_url' }, provider.baseUrl || '—'),
        h('div', { className: 'fmh_meta' },
          h('span', null, h('b', null, fmtNum(models.length)) + ' 个模型'),
          h('span', null, 'API Key：' + (hasKey ? keyMask : '未设置'))),
        models.length
          ? h('div', { className: 'fmh_chips' }, models.map(m => h('span', { className: 'fmh_chip', key: m }, m)))
          : h('div', { className: 'fmh_note' }, '模型列表为空，留空将自动探测 /models'),
        h('div', { className: 'fmh_row' },
          h(Btn, { mini: true, onClick: runTest, busy: testing }, testing ? '测试中…' : '测试连接'),
          h(Btn, { mini: true, ghost: true, onClick: () => onEdit(provider) }, '编辑'),
          confirmDelete
            ? h(Btn, { mini: true, danger: true, onClick: () => onDelete(provider.id) }, '确认删除？')
            : h(Btn, { mini: true, ghost: true, onClick: () => setConfirmDelete(true) }, '删除')),
        testResult
          ? h('div', { className: 'fmh_callout ' + (testResult.ok ? 'ok' : 'err') },
              testResult.ok
                ? h('span', null, `连接成功 · ${fmtNum(testResult.latencyMs)} ms` + (testResult.models ? ` · ${testResult.models.length} 个模型` : ''))
                : h('span', null, '连接失败：' + (testResult.error || testResult.models || '未知错误')))
          : null)
    }

    // ── Provider form ────────────────────────────────────────────────────────
    function ProviderForm({ initial, onSubmit, onCancel, submitLabel }) {
      const [name, setName] = useState(initial && initial.name ? initial.name : '')
      const [baseUrl, setBaseUrl] = useState(initial && initial.baseUrl ? initial.baseUrl : '')
      const [apiKey, setApiKey] = useState('')
      const [modelsText, setModelsText] = useState(initial && Array.isArray(initial.models) ? initial.models.join('\n') : '')
      const [clearKey, setClearKey] = useState(false)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const hasKey = initial && initial.hasApiKey === true
      const submit = async () => {
        if (!name.trim() || !baseUrl.trim()) { setError('名称与 Base URL 必填'); return }
        setBusy(true); setError('')
        try {
          const body = {
            name: name.trim(),
            baseUrl: baseUrl.trim(),
            models: modelsText.split(/[\n,]/).map(s => s.trim()).filter(Boolean),
          }
          if (initial && initial.id) {
            body.enabled = initial.enabled !== false
            if (apiKey.trim()) body.apiKey = apiKey.trim()
            if (clearKey) body.clearApiKey = true
          } else {
            if (apiKey.trim()) body.apiKey = apiKey.trim()
            if (initial && initial.enabled === false) body.enabled = false
          }
          await onSubmit(body)
        } catch (e) {
          setError(String((e && e.message) || e))
        } finally { setBusy(false) }
      }
      return h('div', { className: 'fmh_form' },
        h('div', { className: 'row' },
          h(Field, { label: '名称 *' },
            h('input', { className: 'fmh_input', value: name, placeholder: '例如 DeepSeek 官方', onChange: e => setName(e.target.value) })),
          h(Field, { label: 'Base URL *' },
            h('input', { className: 'fmh_input', value: baseUrl, placeholder: 'https://api.deepseek.com/v1', onChange: e => setBaseUrl(e.target.value) }))),
        h(Field, { label: 'API Key（可选）' },
          h('input', {
            className: 'fmh_input', type: 'password', value: apiKey,
            placeholder: hasKey ? '已保存，留空保持不变' : 'sk-...',
            onChange: e => setApiKey(e.target.value),
          })),
        hasKey ? h('label', { className: 'fmh_check' },
          h('input', { type: 'checkbox', checked: clearKey, onChange: e => setClearKey(e.target.checked) }),
          '清除已保存的 Key') : null,
        h(Field, { label: '模型列表（逗号或换行分隔）', hint: '留空将自动探测 /models' },
          h('textarea', { className: 'fmh_textarea', value: modelsText, placeholder: 'deepseek-chat\ndeepseek-reasoner', onChange: e => setModelsText(e.target.value) })),
        error ? h('div', { className: 'fmh_callout err' }, error) : null,
        h('div', { className: 'fmh_row', style: { justifyContent: 'flex-end' } },
          h(Btn, { ghost: true, onClick: onCancel }, '取消'),
          h(Btn, { primary: true, busy: busy, onClick: submit }, submitLabel || '保存')))
    }

    // ── Models list ──────────────────────────────────────────────────────────
    function ModelsList({ models, max }) {
      const [expanded, setExpanded] = useState(false)
      const list = Array.isArray(models) ? models : []
      const shown = expanded ? list : list.slice(0, max || 8)
      return h('div', null,
        list.length === 0
          ? h('div', { className: 'fmh_empty' }, '暂无可用模型。点击「刷新模型目录」获取最新清单。')
          : h('div', { className: 'fmh_card' },
              h('h3', null, '可用模型'),
              h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
                shown.map(m => h('div', { className: 'fmh_modelrow', key: m.id || m.name },
                  h(Badge, { tone: m.lane === 'auto' ? 'brand' : m.lane === 'account' ? 'brand' : m.lane === 'byok' ? 'brand' : m.free ? 'ok' : 'muted' },
                    m.lane === 'auto' ? 'auto' : m.lane === 'account' ? '账号' : m.lane === 'byok' ? 'BYOK' : m.free ? '免费' : '其它'),
                  h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, m.name || m.id),
                  h('span', { className: 'fmh_id' }, m.id || ''),
                  h('span', { className: 'fmh_note', style: { marginLeft: 'auto' } }, m.contextWindow ? (Math.round(m.contextWindow / 1024) + 'k ctx') : ''))),
                list.length > (max || 8) && !expanded
                  ? h(Btn, { mini: true, ghost: true, onClick: () => setExpanded(true) }, `展开全部（${list.length}）`)
                  : null)))
    }

    // ── Stats view ───────────────────────────────────────────────────────────
    function StatsView({ stats }) {
      const data = stats || {}
      const totals = data.totals || {}
      const today = data.today || {}
      const days = Array.isArray(data.days) ? data.days.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))) : []
      const models = Array.isArray(data.models) ? data.models : []
      const recent = Array.isArray(data.recent) ? data.recent.slice(0, 20) : []
      const maxTokens = days.reduce((m, d) => Math.max(m, Number(d.tokens) || 0), 0)
      const todayDay = days.find(d => String(d.date) === todayKey())
      const todayTokens = todayDay ? Number(todayDay.tokens) || 0 : Number(today.tokens) || 0
      const recentMax = days.length ? Math.max(maxTokens, 1) : 1
      return h(Fragment, null,
        h('div', { className: 'fmh_grid' },
          h('div', { className: 'fmh_stat' }, h('div', { className: 'lbl' }, '请求数'), h('div', { className: 'val' }, fmtNum(totals.requests)), h('div', { className: 'sub' }, `今日 ${fmtNum(today.requests)}`)),
          h('div', { className: 'fmh_stat' }, h('div', { className: 'lbl' }, '总 Tokens'), h('div', { className: 'val' }, fmtTokens(totals.tokens)), h('div', { className: 'sub' }, `今日 ${fmtTokens(todayTokens)}`)),
          h('div', { className: 'fmh_stat' }, h('div', { className: 'lbl' }, '输入 / 输出'), h('div', { className: 'val', style: { fontSize: '18px' } }, `${fmtTokens(totals.inputTokens)} / ${fmtTokens(totals.outputTokens)}`), h('div', { className: 'sub' }, `推理 ${fmtTokens(totals.reasoningTokens)}`)),
          h('div', { className: 'fmh_stat' }, h('div', { className: 'lbl' }, '失败'), h('div', { className: 'val' }, fmtNum(totals.errors)), h('div', { className: 'sub' }, `成功 ${fmtNum(totals.success)}`))),
        h('div', { className: 'fmh_card' },
          h('h3', null, '近 30 天 Tokens'),
          days.length === 0
            ? h('div', { className: 'fmh_empty' }, '暂无历史数据')
            : h(Fragment, null,
                h('div', { className: 'fmh_chart' }, days.map(d => {
                  const v = Number(d.tokens) || 0
                  const pct = recentMax > 0 ? Math.max(2, Math.round(v * 100 / recentMax)) : 2
                  return h('div', {
                    className: 'fmh_bar' + (v === 0 ? ' zero' : ''),
                    style: { height: pct + '%' },
                    title: `${d.date} · ${fmtNum(d.tokens)} tokens`,
                  })
                })),
                h('div', { className: 'fmh_chartlabels' }, days.map(d => h('span', { key: d.date }, String(d.date).slice(5)))))),
        h('div', { className: 'fmh_card' },
          h('h3', null, '按模型统计'),
          models.length === 0
            ? h('div', { className: 'fmh_empty' }, '暂无模型统计')
            : h('div', { style: { overflowX: 'auto' } },
                h('table', { className: 'fmh_table' },
                  h('thead', null, h('tr', null,
                    h('th', null, '模型'), h('th', null, '请求'), h('th', null, '输入'), h('th', null, '输出'), h('th', null, '总'), h('th', null, '失败'))),
                  h('tbody', null, models.map(m => h('tr', { key: m.id || m.lane },
                    h('td', { className: 'mono' }, m.id || m.lane),
                    h('td', null, fmtNum(m.requests)),
                    h('td', null, fmtTokens(m.inputTokens)),
                    h('td', null, fmtTokens(m.outputTokens)),
                    h('td', null, fmtTokens(m.tokens)),
                    h('td', null, fmtNum(m.errors)))))))),
        h('div', { className: 'fmh_card' },
          h('h3', null, '最近请求'),
          recent.length === 0
            ? h('div', { className: 'fmh_empty' }, '暂无最近请求')
            : h('div', { style: { overflowX: 'auto' } },
                h('table', { className: 'fmh_table' },
                  h('thead', null, h('tr', null,
                    h('th', null, '时间'), h('th', null, '模型'), h('th', null, '结果'), h('th', null, '耗时'), h('th', null, 'Tokens'), h('th', null, '错误'))),
                  h('tbody', null, recent.map((r, i) => h('tr', { className: r.ok === false ? 'fail' : '', key: i },
                    h('td', { className: 'mono' }, fmtTime(r.ts)),
                    h('td', { className: 'mono' }, r.model || r.lane || '—'),
                    h('td', null, r.ok === false ? h(Badge, { tone: 'err' }, '失败') : h(Badge, { tone: 'ok' }, '成功')),
                    h('td', null, fmtNum(r.latencyMs) + ' ms'),
                    h('td', null, fmtNum(r.totalTokens)),
                    h('td', { className: 'mono', style: { maxWidth: '220px' } }, r.error ? String(r.error).slice(0, 80) : '—'))))))))
    }

    // ── Settings view ────────────────────────────────────────────────────────
    function SettingsView({ status, onToggleGlobal, onToggleGateway, onSavePort, onRefresh, refreshing }) {
      const [portDraft, setPortDraft] = useState('')
      const [portSaving, setPortSaving] = useState(false)
      const gw = status && status.gateway ? status.gateway : {}
      const dataDir = status && status.dataDir ? status.dataDir : '—'
      useEffect(() => { setPortDraft(gw.port ? String(gw.port) : '') }, [gw.port])
      const savePort = async () => {
        const p = Number(portDraft)
        if (!Number.isInteger(p) || p < 1024 || p > 65535) return
        setPortSaving(true)
        try { await onSavePort(p) } finally { setPortSaving(false) }
      }
      return h(Fragment, null,
        h('div', { className: 'fmh_card' },
          h('h3', null, '全局'),
          h('div', { className: 'fmh_row between' },
            h('span', { className: 'fmh_note' }, '启用 FreeModel Hub'),
            h(Switch, { checked: status && status.enabled !== false, onChange: onToggleGlobal, label: '全局启用' }))),
        h('div', { className: 'fmh_card' },
          h('h3', null, '网关'),
          h('div', { className: 'fmh_row between' },
            h('span', { className: 'fmh_note' }, '网关开关'),
            h(Switch, { checked: gw.enabled !== false, onChange: onToggleGateway, label: '网关启用' })),
          h(Field, { label: '端口（1024–65535）' },
            h('div', { className: 'fmh_row' },
              h('input', { className: 'fmh_input', style: { maxWidth: '160px' }, value: portDraft, placeholder: '18999', onChange: e => setPortDraft(e.target.value) }),
              h(Btn, { mini: true, primary: true, busy: portSaving, onClick: savePort }, '保存端口'))),
          gw.error ? h('div', { className: 'fmh_callout err' }, String(gw.error)) : null),
        h('div', { className: 'fmh_card' },
          h('h3', null, '数据目录'),
          h('div', { className: 'fmh_url' }, dataDir),
          h('div', { className: 'fmh_note' }, '数据仅保存在本机，不上传任何远端。')),
        h('div', { className: 'fmh_row' },
          h(Btn, { onClick: onRefresh, busy: refreshing }, refreshing ? '刷新中…' : '刷新模型目录')),
        h('div', { className: 'fmh_card' },
          h('h3', null, '关于'),
          h('div', { className: 'fmh_about' },
            h('div', null, 'FreeModel Hub v0.8.0'),
            h('div', null, '适配 DeepSeek Harness 0.3.0-rc.4 及更高版本'),
            h('div', null, '本地 AI 模型聚合网关 · 免费线路自动降级 · 账号渠道 · BYOK 自定义模型'))))
    }

// ── 账号渠道（channel-pack）───────────────────────────────────────────────
    // 数据分工：
    //   · 渠道/模型清单与账号计数：来自 FreeModel Hub 自己的 /status（status.accounts），随 5s 轮询刷新；
    //   · 登录、启停、删除、测试、每日积分、模型禁用、重置限流、重测、排序、短信登录、新手奖励、永久锁、
    //     TRAE 上下文、备份、用量徽标、自动签到、token 账本、channel-pack 网关：走宿主 DSH 的
    //     connection.rpc → `/api` `channel-pack`（与 开源组件 完全同一条通道；channel-pack 在宿主里只运行一个实例）。
    const ACCOUNT_RPC_TARGET = 'channel-pack'
    const CHECKIN_STATUS_PROVIDERS = ['lobsterai', 'trae', 'cline', 'loomy', 'minimax']
    const ONBOARDING_PROVIDERS = ['loomy', 'raccoon']
    const CREDITS_BALANCE_PROVIDERS = ['lobsterai', 'qoder', 'qodercn', 'trae', 'minimax', 'gemini', 'cline', 'loomy', 'raccoon', 'zcode']
    // 平台展示资料与 开源组件 客户端的 CHANNEL_PROVIDERS 保持一致：名称 / 归属 / 主题色 / 一句说明。
    const CHANNEL_UI = {
      lobsterai: { name: 'LobsterAI', org: '有道', accent: '#FF6A00', note: '龙虾 · 每日签到积分' },
      qoder: { name: 'Qoder', org: '阿里系', accent: '#615CED', note: '每日 100 Credits，加密推理端点' },
      qodercn: { name: 'Qoder 中国版', org: '阿里系', accent: '#7A6CF0', note: '中国版端点与模型池' },
      trae: { name: 'TRAE', org: '字节', accent: '#00BFA6', note: '手机号登录' },
      cline: { name: 'Cline', org: 'Cline', accent: '#5B5BD6', note: 'Cline 账号免费额度' },
      loomy: { name: 'Loomy', org: '讯飞', accent: '#2F6BFF', note: '微信扫码，或短信验证码备用' },
      raccoon: { name: 'Raccoon', org: '商汤', accent: '#00A6A6', note: '手机号登录' },
      minimax: { name: 'MiniMax Code', org: 'MiniMax', accent: '#E4007F', note: '设备码 + PKCE，每日签到' },
      zcode: { name: 'ZCode', org: '智谱', accent: '#3B6EF6', note: '浏览器登录（需本机可开浏览器）' },
      gemini: { name: 'Gemini', org: 'Google Code Assist', accent: '#4285F4', note: '本地回调 OAuth 免费线' },
    }
    // 平台 Logo：与 开源组件 客户端 CHANNEL_ICONS 相同的内嵌位图（来自上游 Channel Pack 客户端，见 vendor/channel-pack/NOTICE.md），
    // 不联网拉取；没有内置 Logo 的平台与 参考实现 一样回退为双字母渐变方块。
    const CHANNEL_ICONS = {
      'qodercn': 'data:image/png;base64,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',
      'qoder': 'data:image/png;base64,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',
      'cline': 'data:image/png;base64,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',
      'raccoon': 'data:image/png;base64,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',
      'zcode': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAgklEQVR42u3XsRGAIAyF4UxgYe0g7j+FpZtgRwN36stLAhruqP+v4ICIdNaybsViy92yCj+CeMW7CO94gwgFRMUrIgFTAPbzgPe/Aa5nAInTAGicAtDE1QBtXAVgxGEAeuIpAFYYArDj81xEoQDLd+A1ID8k3wTkXDDEaDbEcBo1nl/XXoK4yMqvMgAAAABJRU5ErkJggg==',
    }

    // 0.4.0：扩展渠道（每日签到 / 免费 API）平台 Logo，内嵌自各平台官网 favicon / 官方图标，离线可用。
    const EXTENDED_ICONS = {
      'modelscope': 'data:image/png;base64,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',
      'cloudflare': 'data:image/png;base64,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',
      'meoo': 'data:image/png;base64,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',
      'workbuddy': 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGcgY2xpcC1wYXRoPSJ1cmwoI2NsaXAwXzU0Ml8zMzcwKSI+CjxyZWN0IHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgcng9IjIwIiBmaWxsPSJ1cmwoI3BhaW50MF9saW5lYXJfNTQyXzMzNzApIi8+CjxnIGZpbHRlcj0idXJsKCNmaWx0ZXIwX2ZfNTQyXzMzNzApIj4KPGNpcmNsZSBjeD0iMzEuMzQxMSIgY3k9IjQzLjYxODMiIHI9IjEyLjg3MDQiIGZpbGw9IiNGRkUzNTUiIGZpbGwtb3BhY2l0eT0iMC40OSIgc3R5bGU9ImZpbGw6I0ZGRTM1NTtmaWxsOmNvbG9yKGRpc3BsYXktcDMgMS4wMDAwIDAuODg5MSAwLjMzNDgpO2ZpbGwtb3BhY2l0eTowLjQ5OyIvPgo8L2c+CjxwYXRoIGQ9Ik0yOC41OTMxIDMuMTI3NjJDMjguOTg1MyAyLjc3NTg1IDI5LjAwOTEgMi43NjIyNiAyOS4yOTY4IDIuNzQ0OTlDMjkuNzYyOCAyLjcxMDk2IDMwLjE4OTQgMi45MzQ4OCAzMC45MTYgMy41OTYzNEMzMi42MTMyIDUuMTM4NzUgMzQuOTc2OSA4LjMwOTA0IDM2LjQ0NjIgMTEuMDE2OEwzNy4wMTM4IDEyLjA2ODJMMzcuODE1NiAxMi40NjY4QzM4LjU4OTYgMTIuODU3OSAzOS44NTkzIDEzLjY1OTMgNDAuMzg5OCAxNC4wODk1QzQwLjYyOTcgMTQuMjg3OCA0MC42NjM4IDE0LjI5MjUgNDAuOTEzMyAxNC4xOTU0QzQyLjAzODggMTMuNzU3MiA0My42NTA2IDE0LjMzODIgNDUuMDcyNyAxNS43MDI0QzQ2LjM1MjkgMTYuOTI5NCA0Ny41Nzk0IDE5LjAyNiA0OC4wNDkxIDIwLjc3NTdDNDguMTE3NyAyMS4wNTc0IDQ4LjIwODcgMjEuNjYyOCA0OC4yNDE5IDIyLjExMzRDNDguMzQ5IDIzLjY5NjQgNDcuODQxNCAyNC45NjA4IDQ2Ljg2MzcgMjUuNTMzMUM0Ni42NjQgMjUuNjQ4NCA0Ni42NTA1IDI1LjY3OTUgNDYuNjU2MSAyNi4xNzc0QzQ2LjcwMTEgMjguNTQ4MSA0Ni4wNjIxIDMwLjkxNDQgNDQuNzc4NSAzMy4yMjIxQzQzLjMyOTMgMzUuODEzMyA0MC43NDg5IDM4LjQ5NDUgMzcuMjU2NiA0MS4wMTk5QzM1LjM4MTMgNDIuMzg0NiAzMC45NDQ1IDQ0Ljk3MDEgMjguOTM4MiA0NS44Nzc4QzI0LjEzMjQgNDguMDQxNCAyMC4yNzk0IDQ4Ljg3MDkgMTYuOTMyOSA0OC40NjA5QzE0LjkzNjggNDguMjE5IDEyLjY3NjkgNDcuNDQgMTEuMzQgNDYuNTM1NUMxMC45ODg1IDQ2LjI5MjUgMTAuOTMyNSA0Ni4yNzc0IDEwLjY2MzcgNDYuMzU0M0M5LjIzMjcgNDYuNzY1MSA3LjM1ODY3IDQ1LjkyMDcgNS43NjY1OSA0NC4xNTM1QzUuMTMxNjUgNDMuNDQ3MSA0LjEwNjUgNDEuNzEyNyAzLjc3NDA0IDQwLjc4NDNDMy4wMDU0IDM4LjYxMTggMy4xNTg1MiAzNi42NTA2IDQuMTgyMzYgMzUuNDc5OUM0LjQ0NjcxIDM1LjE3ODUgNC40NTUxMSAzNS4xNjU4IDQuMzk3MzUgMzQuNjU4OUM0LjMwMTk1IDMzLjgyODkgNC4yNTgzNyAzMi42MDA4IDQuMzAxOTIgMzEuODA4TDQuMzM2NjYgMzEuMDY3NEwzLjIyNTAyIDI5LjEwMUMxLjUwMzMgMjYuMDM3NSAwLjQwOTMyNSAyMy40NjQ1IC0wLjAxMjU2MyAyMS40OTkyQy0wLjIzNTIxOSAyMC40MjE4IC0wLjIyMTE5MyAxOS45NDM2IDAuMDUyMjE4NiAxOS41ODk5QzAuMjE4NzEgMTkuMzc2MyAwLjc2NDkyOCAxOS4xNTQ1IDEuNDIzMjIgMTkuMDMyOUMzLjA4MDQxIDE4Ljc0MiA2LjY5NDY2IDE5LjAwNTYgMTAuNzE1NSAxOS43MTU1TDExLjEzMjkgMTkuNzg4TDEyLjA1MTEgMTguOTc2QzEzLjU3NDcgMTcuNjI2NCAxNC41ODcgMTYuODY5NiAxNi40NTMxIDE1LjcwNkMxOC4zOTgxIDE0LjQ4OTEgMjAuNTkyOSAxMy40ODc3IDIzLjA2NDggMTIuNjk1TDIzLjg1NzcgMTIuNDQxNEwyNC4yOTM5IDExLjI5NjRDMjUuODU0NyA3LjE3NjE1IDI3LjQ1MzMgNC4xMzg0NCAyOC41OTMxIDMuMTI3NjJaTTE1LjUxODIgMjQuMjQzQzEzLjc1NDIgMjUuMjYxNSAxMi44NzE4IDI1Ljc3MDYgMTIuMjIzNiAyNi4zNDEzQzkuNTk4OTMgMjguNjUyNiA4LjYxODExIDMyLjMxMzQgOS43MzU0NSAzNS42Mjc0QzEwLjAxMTQgMzYuNDQ1NyAxMC41MjAxIDM3LjMyODMgMTEuNTM4NiAzOS4wOTIzQzEyLjU1NzEgNDAuODU2NCAxMy4wNjcxIDQxLjczODMgMTMuNjM3OCA0Mi4zODY0QzE1Ljk0OTEgNDUuMDExMiAxOS42MTAzIDQ1Ljk5MjkgMjIuOTI0MyA0NC44NzU1QzIzLjc0MjYgNDQuNTk5NSAyNC42MjQ5IDQ0LjA4OTkgMjYuMzg4OCA0My4wNzE0TDM2LjUzNzUgMzcuMjEyMUMzOC4zMDE2IDM2LjE5MzYgMzkuMTg0IDM1LjY4NDUgMzkuODMyMSAzNS4xMTM3QzQyLjQ1NjggMzIuODAyNCA0My40MzczIDI5LjE0MDkgNDIuMzE5OCAyNS44MjY5QzQyLjA0MzggMjUuMDA4NiA0MS41MzQyIDI0LjEyNjQgNDAuNTE1OCAyMi4zNjI0QzM5LjQ5NzMgMjAuNTk4MyAzOC45ODgyIDE5LjcxNTkgMzguNDE3NSAxOS4wNjc4QzM2LjEwNjIgMTYuNDQzMiAzMi40NDU0IDE1LjQ2MjIgMjkuMTMxNCAxNi41Nzk2QzI4LjMxMzEgMTYuODU1NiAyNy40MzEgMTcuMzY1MSAyNS42NjY5IDE4LjM4MzZMMTUuNTE4MiAyNC4yNDNaIiBmaWxsPSJ1cmwoI3BhaW50MV9saW5lYXJfNTQyXzMzNzApIi8+CjxyZWN0IHg9IjE2LjQ5NjEiIHk9IjMxLjMzNDQiIHdpZHRoPSI0LjAwOTA0IiBoZWlnaHQ9IjguMzI2NDYiIHJ4PSIyLjAwNDUyIiB0cmFuc2Zvcm09InJvdGF0ZSgtMzAgMTYuNDk2MSAzMS4zMzQ0KSIgZmlsbD0id2hpdGUiIHN0eWxlPSJmaWxsOndoaXRlO2ZpbGwtb3BhY2l0eToxOyIvPgo8cmVjdCB4PSIyNy4zMTI1IiB5PSIyNS4wODk0IiB3aWR0aD0iNC4wMDkwNCIgaGVpZ2h0PSI4LjMyNjQ2IiByeD0iMi4wMDQ1MiIgdHJhbnNmb3JtPSJyb3RhdGUoLTMwIDI3LjMxMjUgMjUuMDg5NCkiIGZpbGw9IndoaXRlIiBzdHlsZT0iZmlsbDp3aGl0ZTtmaWxsLW9wYWNpdHk6MTsiLz4KPC9nPgo8ZGVmcz4KPGZpbHRlciBpZD0iZmlsdGVyMF9mXzU0Ml8zMzcwIiB4PSI3LjQ3MDMzIiB5PSIxOS43NDc1IiB3aWR0aD0iNDcuNzQyIiBoZWlnaHQ9IjQ3Ljc0MTYiIGZpbHRlclVuaXRzPSJ1c2VyU3BhY2VPblVzZSIgY29sb3ItaW50ZXJwb2xhdGlvbi1maWx0ZXJzPSJzUkdCIj4KPGZlRmxvb2QgZmxvb2Qtb3BhY2l0eT0iMCIgcmVzdWx0PSJCYWNrZ3JvdW5kSW1hZ2VGaXgiLz4KPGZlQmxlbmQgbW9kZT0ibm9ybWFsIiBpbj0iU291cmNlR3JhcGhpYyIgaW4yPSJCYWNrZ3JvdW5kSW1hZ2VGaXgiIHJlc3VsdD0ic2hhcGUiLz4KPGZlR2F1c3NpYW5CbHVyIHN0ZERldmlhdGlvbj0iNS41MDAxOSIgcmVzdWx0PSJlZmZlY3QxX2ZvcmVncm91bmRCbHVyXzU0Ml8zMzcwIi8+CjwvZmlsdGVyPgo8bGluZWFyR3JhZGllbnQgaWQ9InBhaW50MF9saW5lYXJfNTQyXzMzNzAiIHgxPSIyMCIgeTE9IjAiIHgyPSIyMCIgeTI9IjQwIiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+CjxzdG9wIHN0b3AtY29sb3I9IiMwRUM4QTkiIHN0eWxlPSJzdG9wLWNvbG9yOiMwRUM4QTk7c3RvcC1jb2xvcjpjb2xvcihkaXNwbGF5LXAzIDAuMDU2NSAwLjc4MzcgMC42NjI1KTtzdG9wLW9wYWNpdHk6MTsiLz4KPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMDFDODg2IiBzdHlsZT0ic3RvcC1jb2xvcjojMDFDODg2O3N0b3AtY29sb3I6Y29sb3IoZGlzcGxheS1wMyAwLjAwMjEgMC43ODU4IDAuNTI0Nik7c3RvcC1vcGFjaXR5OjE7Ii8+CjwvbGluZWFyR3JhZGllbnQ+CjxsaW5lYXJHcmFkaWVudCBpZD0icGFpbnQxX2xpbmVhcl81NDJfMzM3MCIgeDE9IjE0LjY2NDIiIHkxPSIxMS4wNzgzIiB4Mj0iMzMuMzc2MiIgeTI9IjQzLjQ4ODUiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj4KPHN0b3Agc3RvcC1jb2xvcj0id2hpdGUiIHN0b3Atb3BhY2l0eT0iMC44IiBzdHlsZT0ic3RvcC1jb2xvcjp3aGl0ZTtzdG9wLW9wYWNpdHk6MC44OyIvPgo8c3RvcCBvZmZzZXQ9IjAuNDM3Njg5IiBzdG9wLWNvbG9yPSJ3aGl0ZSIgc3R5bGU9InN0b3AtY29sb3I6d2hpdGU7c3RvcC1vcGFjaXR5OjE7Ii8+CjwvbGluZWFyR3JhZGllbnQ+CjxjbGlwUGF0aCBpZD0iY2xpcDBfNTQyXzMzNzAiPgo8cmVjdCB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHJ4PSIyMCIgZmlsbD0id2hpdGUiIHN0eWxlPSJmaWxsOndoaXRlO2ZpbGwtb3BhY2l0eToxOyIvPgo8L2NsaXBQYXRoPgo8L2RlZnM+Cjwvc3ZnPgo=',
      'kemeng': 'data:image/png;base64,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',
      'lingxi': 'data:image/png;base64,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',
      'xiaohuanxiong': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAACxIAAAsSAdLdfvwAAAQLSURBVGhD7ZhtbI1nGMd9kkh8EN8whGTDhEi8r5OhphqLZAT1NhqZLbqMiPfNKB+8LGUVLeItQUMTW5t4txD2YfhE2ox6Ky1VZJnpQmm1f/nfXMd9rvs553nO0XY+PL/kn5xz3/d1Xf+r536e+3naqlVISEhISIgHAAYDOA/glodKAawG0FrHJQpzAFjzJqeuQ10AMETH+QKgDP7k6bhEAZCvk3pQpuN8AfCEkVXVjzArawUmZS40mvHNcpT8dV0SPwfQXccGhbFvcuByaZnJLXUys1bgwcO/pU6NjvUFQAkjT535Ex16jozS4RPnJDGp9fjZg4qxhqIjp506p89dlOlS7c8XAMWMvHq9PCrpxvy9krTJ2bLjQFStm+WVMlWs/fkCIIeRz2qfo2OvVMd8Q0MjLpWU4eCvx7Gv8HBEhUUnceVaeWSdwDHO2WsZyxzMJUgTnT5OxYsXdTKco/35AiBLovsNmxhl/m7VA4yb+r3zk9v6dsEa1Pz31Iif9bwt5mJOgU0MGJER+U4v2p8vANIl+vezvJu+pvJeNQalTnVMeKlvygQjPe4l5mRur5oAxmh/vgD4yM5A7t1/iMGjgplPRvyr36m8r8uSD7U/XwC0tzM0t3lRjCbaa3++AFgv0RV3qzFw5BSnGBta9NNG9Bg4zpmjPk2faaTHKcYw1ms7shZrWqzT/uICYJWfear0yg2z5sChY84cL/rGxkYjftbzvAMRHop6jkq6iaDmqaOn/jDr1m7aGTW+eXuBXdiQu60gas2G3D1mnIeizitKuIlEzFMf9B7lXBde5gXdBGOZQ+e1FbgJANmygvdkbSyINuXvswt5kr+r0InzU//hk3G7ospOE90EgJUy0xTm+QzDw8iW9VzTVE38IObTZIQ/FW9jOthP9rb55/GTyKOHLY49/rcmsk5vpyCiN2s7NQBIYQM7ZISPsTrIT157fll2rrOOY5pkmsiYvdhOsY0NFMm3IZ9PcwLiycu8kLfzILr2TTPi51j8vHmPkzeeho6ebof/xgaWybfd+4ucgFiKZ154+qzWKBZ80Psi4zsndzztLjBP+cIiNtAOQOQVy+vQ0fpl6347SVJo85+NzXTqaOXkRb2LXAXQRi7kzgBuyky8JlLGfGVO13dBm58zPxt19fX4JG2GUy+G+TsAuulbaaAm+HjMl5xk8TJf//KlydknZbxTL5B5QTfBi08no6bNWWq/LQWG18OX0+dH8nw9b5X5y9fV1Zt/HOg6CZkXmquJFjEvNHUTZttMfrttmtW8oJvg8d+9X7pTaObcH42RWMTa84xhrM7HGurcqEjYvKCb+B9I3rwAoIt9TrQgfFvqqv0kBYC2AGYDWNJCYq222kdISEhISEjI+8YrnpSNMbQgHUsAAAAASUVORK5CYII=',
      'doubao': 'data:image/png;base64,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',
    }

    function channelDisplay(p) {
      const ui = (p && CHANNEL_UI[p.id]) || {}
      return {
        name: ui.name || (p && p.name) || (p && p.id) || '',
        org: ui.org || (p && p.org) || '',
        accent: ui.accent || '',
        note: ui.note || (p && p.hint) || '',
      }
    }

    // 与 开源组件 客户端 CHANNEL_CREDITS 相同：各渠道的积分 / 余额能力与单位（claim=可每日领取，status=返回签到状态，unit/quota=余额如何显示）。
    const CHANNEL_CREDITS = {
      lobsterai: { claim: true, status: true },
      qoder: { claim: true },
      qodercn: { claim: true },
      trae: { claim: true, status: true },
      cline: { unit: 'dollars', status: true },
      loomy: { claim: true, status: true },
      raccoon: {},
      minimax: { claim: true, status: true },
      zcode: { claim: true, unit: 'tokens' },
      gemini: { unit: 'quota', quota: true },
    }
    function creditLabelOf(pid) {
      const cap = CHANNEL_CREDITS[pid] || {}
      if (cap.quota) return '剩余配额'
      if (cap.unit === 'dollars') return '剩余余额（USD）'
      if (cap.unit === 'tokens') return '剩余 Token'
      return '剩余积分'
    }
    // 参考实现 的余额格式化：积分 / Token 用 K/M 缩写（勾选「显示完整余额」显示精确值），美元按金额格式，配额显示各套餐百分比。
    function creditKilo(value) {
      const n = Math.round(Number(value) || 0)
      if (n >= 1000000) return `${(n / 1000000).toFixed(n >= 10000000 ? 0 : 1)}M`
      if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`
      return String(n)
    }
    function creditMoney(value) {
      const n = Number(value)
      if (!Number.isFinite(n)) return '—'
      const digits = Math.abs(n) >= 100 ? 0 : 2
      try { return n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits }) } catch { return n.toFixed(digits) }
    }
    function creditBalanceText(value, cap, full) {
      if (cap && cap.unit === 'dollars') return creditMoney(value)
      if (full) {
        const n = Number(value)
        if (!Number.isFinite(n)) return '—'
        try { return n.toLocaleString('zh-CN', { maximumFractionDigits: 6 }) } catch { return String(n) }
      }
      return creditKilo(value)
    }
    function creditBalanceReading(row, cap, full) {
      const bal = row && row.balance
      if (!bal || typeof bal !== 'object') return ''
      if (cap && cap.quota) {
        const packs = Array.isArray(bal.packages) ? bal.packages : []
        return packs.map(pk => `${(pk && (pk.name || pk.title)) || '配额'} ${pk && pk.remaining !== undefined ? pk.remaining : '—'}%`).join(' · ') || '—'
      }
      return creditBalanceText(bal.total, cap, full)
    }
    function creditRowsTotal(rows) {
      let sum = 0
      for (const row of Array.isArray(rows) ? rows : []) {
        const n = row && row.balance && Number(row.balance.total)
        if (Number.isFinite(n)) sum += n
      }
      return sum
    }
    function creditPackagesTitle(bal) {
      const packs = bal && Array.isArray(bal.packages) ? bal.packages : []
      return packs.map(pk => `${(pk && (pk.name || pk.title)) || '积分包'} ${pk && pk.remaining !== undefined ? pk.remaining : '—'}/${pk && pk.total !== undefined ? pk.total : '—'}${pk && pk.unit ? ' ' + pk.unit : ''}${pk && pk.expiredTime ? ' · 到期 ' + pk.expiredTime : ''}`).join('\n')
    }

    // ── 账号渠道模型倍率（对齐 开源组件 / channel-pack 3.1.2 的官方目录规则）──
    // channel-pack 把渠道官方目录的计费倍率拼进模型 name（model.list 不单独返回倍率字段）：
    //   LobsterAI / Loomy / Raccoon：`模型 · x0.8`
    //   TRAE / Raccoon 折扣：`模型 · x0.8→x0.5` 或 `模型 · x0.8→免费`
    //   Qoder 静态快照：`模型 · 快照 x0.8（2026-09-27，仅供参考）`
    //   Cline / Raccoon 免费：`模型 · 免费`
    // 这里只解析并展示官方给出的倍率；渠道未下发时明确标「倍率未知」，不猜测、不补静态价格表。
    function multiplierNumber(value) {
      const n = Number(value)
      return Number.isFinite(n) && n >= 0 ? n : null
    }
    function multiplierNumberText(value) {
      const n = multiplierNumber(value)
      if (n === null) return ''
      return String(Number(n.toFixed(4)))
    }
    function parseModelPricing(model) {
      const raw = model && typeof model === 'object' ? String(model.name || model.id || '').trim() : String(model || '').trim()
      const result = {
        rawName: raw,
        baseName: raw,
        hasMultiplier: false,
        effectiveMultiplier: null,
        originalMultiplier: null,
        isFree: false,
        snapshot: false,
        snapshotDate: '',
        snapshotNote: '',
        text: '',
      }
      if (!raw) return result
      // Qoder 静态快照：`模型 · 快照 x0.8（2026-09-27，仅供参考）`
      let m = raw.match(/^(.*)\s*·\s*快照(?:\s*x\s*([0-9]+(?:\.[0-9]+)?))?\s*[（(]([^（）()]*)[）)]\s*$/i)
      if (m) {
        result.baseName = m[1].trim() || raw
        result.snapshot = true
        result.snapshotNote = String(m[3] || '').trim()
        const date = result.snapshotNote.match(/\d{4}-\d{2}-\d{2}/)
        result.snapshotDate = date ? date[0] : ''
        if (m[2] !== undefined) {
          const effective = multiplierNumber(m[2])
          if (effective !== null) {
            result.hasMultiplier = true
            result.effectiveMultiplier = effective
            result.isFree = effective === 0
            result.text = result.isFree ? '免费' : ('x' + multiplierNumberText(effective))
          }
        }
        return result
      }
      // 普通倍率 / 折扣箭头 / 免费：`模型 · x0.8`、`模型 · x0.8→x0.5`、`模型 · x0.8→免费`、`模型 · 免费`
      m = raw.match(/^(.*)\s*·\s*(?:x\s*([0-9]+(?:\.[0-9]+)?)\s*→\s*)?(x\s*[0-9]+(?:\.[0-9]+)?|免费)\s*$/i)
      if (m) {
        result.baseName = m[1].trim() || raw
        const original = m[2] !== undefined ? multiplierNumber(m[2]) : null
        const tail = String(m[3] || '')
        const effective = /^免费$/i.test(tail) ? 0 : multiplierNumber(tail.replace(/^x\s*/i, ''))
        if (effective !== null) {
          result.hasMultiplier = true
          result.originalMultiplier = original !== null && original !== effective ? original : null
          result.effectiveMultiplier = effective
          result.isFree = effective === 0
          if (result.originalMultiplier !== null) {
            result.text = `x${multiplierNumberText(result.originalMultiplier)}→${effective === 0 ? '免费' : 'x' + multiplierNumberText(effective)}`
          } else {
            result.text = effective === 0 ? '免费' : `x${multiplierNumberText(effective)}`
          }
        }
        return result
      }
      // 兼容未来若 model.list 单独返回倍率字段的情况（当前 channel-pack 3.1.2 只写进 name）。
      const fields = model && typeof model === 'object' ? model : {}
      const effective = multiplierNumber(fields.costMultiplier ?? fields.priceFactor ?? fields.effectiveMultiplier ?? fields.creditsRate)
      if (effective !== null) {
        const original = multiplierNumber(fields.originalPriceFactor ?? fields.beforePromotionPriceFactor ?? fields.baseMultiplier ?? fields.originalCreditsRate)
        result.hasMultiplier = true
        result.originalMultiplier = original !== null && original !== effective ? original : null
        result.effectiveMultiplier = effective
        result.isFree = effective === 0 || fields.isFree === true
        if (result.originalMultiplier !== null) {
          result.text = `x${multiplierNumberText(result.originalMultiplier)}→${effective === 0 ? '免费' : 'x' + multiplierNumberText(effective)}`
        } else {
          result.text = effective === 0 ? '免费' : `x${multiplierNumberText(effective)}`
        }
      }
      return result
    }
    function modelPricingTone(pr) {
      if (!pr || !pr.hasMultiplier) return 'muted'
      if (pr.isFree || pr.effectiveMultiplier <= 0.5) return 'ok'
      if (pr.effectiveMultiplier <= 1) return 'brand'
      return 'warn'
    }
    function modelPricingBadgeLabel(pr) {
      if (!pr || !pr.hasMultiplier) return ''
      if (pr.isFree && pr.originalMultiplier === null) return '免费'
      return '倍率 ' + pr.text
    }
    function modelPricingTitle(pr, catalogSnapshotDate) {
      const snapshotDate = (pr && pr.snapshotDate) || catalogSnapshotDate || ''
      const snapshot = !!(pr && pr.snapshot) || !!snapshotDate
      const scope = snapshot
        ? `渠道官方静态快照${snapshotDate ? '（' + snapshotDate + '）' : ''}的参考倍率，仅供参考，不代表当前价格或实际扣费`
        : '渠道官方目录下发的计费倍率（x1 为基准，xN 越小越便宜），仅供参考，实际以渠道官方扣费为准'
      if (pr && pr.hasMultiplier && pr.originalMultiplier !== null) {
        return `原价 x${multiplierNumberText(pr.originalMultiplier)} → 当前 ${pr.isFree ? '免费' : 'x' + multiplierNumberText(pr.effectiveMultiplier)}；${scope}`
      }
      if (pr && pr.hasMultiplier) {
        return `${pr.isFree ? '官方标记免费（倍率 x0）' : '倍率 ' + pr.text}；${scope}`
      }
      return '该渠道的模型目录未下发此模型的计费倍率，无法判断贵贱；请在渠道官方客户端查看。'
    }
    function modelPricingSortKey(m, pr) {
      if (pr && pr.hasMultiplier) return pr.effectiveMultiplier
      if (m && m.isFree === true) return 0
      return null
    }
    function sortModelsByMultiplier(items) {
      return items.map((m, index) => {
        const pr = parseModelPricing(m)
        return { m, index, key: modelPricingSortKey(m, pr) }
      })
        .sort((a, b) => {
          if (a.key !== null && b.key === null) return -1
          if (a.key === null && b.key !== null) return 1
          if (a.key !== null && b.key !== null && a.key !== b.key) return a.key - b.key
          return a.index - b.index
        })
        .map(item => item.m)
    }

    function readCreditsFullPref() {
      try { return typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('fmh.credits.full') === 'true' } catch { return false }
    }
    const BADGE_PREFS = [
      { id: 'auto', label: '自动（推荐）' },
      { id: 'subscription', label: '订阅额度' },
      { id: 'credits', label: '积分余额' },
    ]
    const BADGE_PREF_LABELS = { auto: '自动', subscription: '订阅额度', credits: '积分余额' }

    // 宿主 connection 服务：DSH 客户端通过 ctx.provide('connection', ...) 提供，可能晚于插件 apply 出现，
    // 重连/切换宿主时也可能整体替换。做法与 开源组件 保持一致：
    // 通过插件自身的 ctx 读取（ctx.connection 或 ctx.get('connection')），并每 500ms 复查一次，
    // 拿到（或更换）可用的 rpc transport 时触发重渲染，而不是只在首帧判断一次。
    function channelTransportOf(connection) {
      try {
        const call = connection && connection.rpc && connection.rpc.call
        if (typeof call === 'function') return { connection, call }
      } catch { /* service not provided yet */ }
      return null
    }

    function sameChannelTransport(left, right) {
      return left === right || (left !== null && right !== null
        && typeof left === 'object' && typeof right === 'object'
        && left.connection === right.connection && left.call === right.call)
    }

    function useChannelRpc(ctx) {
      const ctxRef = useRef(ctx)
      ctxRef.current = ctx
      const readTransport = useCallback(() => {
        const current = ctxRef.current
        if (!current) return null
        let connection = null
        try { connection = current.connection } catch { /* service not provided yet */ }
        if (connection === undefined || connection === null) {
          try {
            if (typeof current.get === 'function') connection = current.get('connection')
          } catch { /* service not provided yet */ }
        }
        return channelTransportOf(connection)
      }, [])
      const [transport, setTransport] = useState(() => readTransport())
      useEffect(() => {
        let alive = true
        const check = () => {
          if (!alive) return
          const next = readTransport()
          setTransport(previous => sameChannelTransport(previous, next) ? previous : next)
        }
        check()
        const timer = setInterval(check, 500)
        return () => { alive = false; clearInterval(timer) }
      }, [readTransport])
      const call = useCallback((method, payload, timeoutMs) => {
        const latest = readTransport()
        if (latest === null) {
          const e = new Error('宿主尚未提供 connection 服务（DSH 可能仍在连接），请稍后重试')
          e.code = 'NO_CONNECTION'
          return Promise.reject(e)
        }
        const controller = new AbortController()
        const ms = (timeoutMs && timeoutMs > 0) ? timeoutMs : 60000
        const timer = setTimeout(() => controller.abort(), ms)
        return Promise.resolve()
          .then(() => latest.call.call(latest.connection.rpc, '/api', ACCOUNT_RPC_TARGET, { method, payload: payload || {} }, controller.signal))
          .then(res => {
            if (res && res.ok === true) return res.value === undefined ? {} : res.value
            if (res && res.ok === false) {
              const err = res.error || {}
              const e = new Error(String(err.message || err.code || 'channel-pack 调用失败'))
              e.code = err.code
              throw e
            }
            // 部分宿主版本直接返回原始结果（没有 { ok, value } 包装）
            return res === undefined ? {} : res
          })
          .catch(err => {
            if (err && err.name === 'AbortError') {
              const e = new Error('channel-pack 调用超时')
              e.code = 'TIMEOUT'
              throw e
            }
            throw err
          })
          .finally(() => { clearTimeout(timer) })
      }, [readTransport])
      return { available: transport !== null, call }
    }

    // channel-pack 的 outcome.kind：【claimed / already-claimed / failed】（也兼容 success/error 之类写法）
    function summarizeClaim(r) {
      const results = Array.isArray(r && r.results) ? r.results : []
      if (!results.length) return '已发起每日积分领取'
      let claimed = 0
      let checked = 0
      let failed = 0
      let gained = 0
      let extra = ''
      for (const item of results) {
        const outcome = (item && item.outcome) || {}
        const kind = String(outcome.kind || '')
        const msg = String(outcome.message || '')
        const credit = Number(outcome.credit)
        if (/already/i.test(kind)) { checked += 1; if (!extra && msg) extra = msg }
        else if (/^claimed$|^success|^ok$|^done$/i.test(kind)) {
          claimed += 1
          if (Number.isFinite(credit) && credit > 0) gained += credit
          if (!extra && msg) extra = msg
        } else { failed += 1; if (!extra && msg) extra = msg }
      }
      return `每日积分：成功 ${claimed} 个` + (gained > 0 ? `（+${gained} 积分）` : '') + (checked ? ` · 已领过 ${checked} 个` : '') + (failed ? ` · 失败 ${failed} 个` : '') + (extra ? `（${extra.slice(0, 60)}）` : '')
    }

    // account.retest / account.retestAll 的返回：{ accounts:[{accountId,tested,cleared,stillLimited[],error?}], clearedCount }
    function summarizeRetest(value) {
      const list = Array.isArray(value && value.accounts) ? value.accounts : []
      let tested = 0
      let still = 0
      for (const item of list) {
        tested += Number(item && item.tested) || 0
        still += Array.isArray(item && item.stillLimited) ? item.stillLimited.length : 0
      }
      const cleared = Number(value && value.clearedCount) || 0
      return `限流重测：测试 ${tested} 项，清除 ${cleared} 项` + (still > 0 ? `，仍受限 ${still} 项` : '')
    }

    // credits.status 单账号状态：null（该渠道不返回）或 { active, todayCheckedIn, streakDays, dailyCredit?, todayCredit? }
    function checkinStatusText(st) {
      if (st === null || st === undefined) return '未返回签到状态'
      if (typeof st !== 'object') return String(st)
      if (st.active === false) return '签到活动未开启'
      const streak = Number(st.streakDays)
      const tail = Number.isFinite(streak) && streak > 0 ? `（连续 ${streak} 天）` : ''
      if (st.todayCheckedIn === true) return '今日已签到' + tail + (st.todayCredit ? ` +${st.todayCredit}` : '')
      if (st.todayCheckedIn === false) return '今日未签到' + tail
      return '已返回签到状态'
    }

    // usage.autoCheckin 状态对象 → 一句话说明
    function autoCheckinSummary(auto) {
      if (!auto || auto.error) return auto && auto.error ? '读取失败：' + auto.error : '正在读取自动签到状态…'
      if (!auto.enabled) return '已关闭（开启后每日首次启动/首次调用时自动领取）'
      if (auto.running) return '正在执行今日签到…'
      if (auto.ranToday) return `今日已运行（${auto.lastResult || '完成'}）`
      return '今日尚未运行（将在首次启动或首次调用时自动执行）'
    }

    function gatewayAddressText(address) {
      if (!address) return ''
      if (typeof address === 'string') return address
      if (typeof address === 'object') return address.url || address.address || (address.host && address.port ? `${address.host}:${address.port}` : '')
      return String(address)
    }

    // 时间戳（毫秒/秒/ISO 串）→ 本地 HH:MM:SS；解析失败原样返回
    function fmtRowTs(ts) {
      if (ts === null || ts === undefined || ts === '') return '—'
      let v = ts
      if (typeof v === 'string') {
        const parsed = Date.parse(v)
        if (Number.isNaN(parsed)) return v
        v = parsed
      }
      const n = Number(v)
      if (!Number.isFinite(n) || n <= 0) return '—'
      const ms = n > 1e12 ? n : n > 1e9 ? n * 1000 : n
      const d = new Date(ms)
      if (isNaN(d.getTime())) return String(ts)
      const p = x => String(x).padStart(2, '0')
      return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    }

    function ledgerTotalsText(t) {
      const o = t || {}
      return `请求 ${fmtNum(o.requests)} · 输入 ${fmtTokens(o.inputTokens)} · 输出 ${fmtTokens(o.outputTokens)}` +
        (Number(o.reasoningTokens) ? ` · 推理 ${fmtTokens(o.reasoningTokens)}` : '') +
        (Number(o.cacheReadTokens) ? ` · 缓存读 ${fmtTokens(o.cacheReadTokens)}` : '') +
        ` · 错误 ${fmtNum(o.errors)}` +
        (Number.isFinite(Number(o.avgTtftMs)) ? ` · 平均首字 ${Math.round(Number(o.avgTtftMs))}ms` : '') +
        (Number.isFinite(Number(o.avgTps)) ? ` · 平均 ${Number(o.avgTps).toFixed(1)} tok/s` : '')
    }

    // 导出明文 JSON 备份并触发浏览器下载（成功返回 true）
    function downloadJsonFile(filename, obj) {
      try {
        if (typeof document === 'undefined' || typeof Blob !== 'function') return false
        const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })
        const url = (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') ? URL.createObjectURL(blob) : ''
        if (!url) return false
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        a.style.display = 'none'
        if (document.body && typeof document.body.appendChild === 'function') document.body.appendChild(a)
        a.click()
        if (document.body && typeof document.body.removeChild === 'function') document.body.removeChild(a)
        setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* ignore */ } }, 30000)
        return true
      } catch { return false }
    }

    function AccountsPanel({ ctx, status, showToast, busySettings, onToggleAccounts }) {
      const rpcApi = useChannelRpc(ctx)
      const rpc = rpcApi.call
      const available = rpcApi.available
      const info = (status && status.accounts) ? status.accounts : null
      const mode = (info && info.mode) || 'pending'
      const providers = (info && Array.isArray(info.providers)) ? info.providers : []
      const updatedAt = info && info.updatedAt ? info.updatedAt : 0

      const [ps, setPs] = useState(null)
      const [psError, setPsError] = useState('')
      const [openId, setOpenId] = useState('')
      const [details, setDetails] = useState({})
      const [busyKey, setBusyKey] = useState('')
      const [loginBusy, setLoginBusy] = useState('')
      const [login, setLogin] = useState(null)
      const [zcodeChoice, setZcodeChoice] = useState('bigmodel')
      const [manualUrl, setManualUrl] = useState('')
      const loginRun = useRef(0)
      const popupRef = useRef(null)
      const openIdRef = useRef('')
      openIdRef.current = openId
      // ── 0.3.0 新增状态 ──
      const [order, setOrder] = useState([])               // provider.getOrder / setOrder
      const [blocks, setBlocks] = useState({})             // 按 provider 的临时信息块：status / balances / badge / quota / reqLog
      const [onb, setOnb] = useState({})                   // 按 accountId 的新手任务：{loading,error,data,claiming}
      const [lockState, setLockState] = useState(null)     // Loomy 永久锁 {locked} | {error}
      const [maxCtxState, setMaxCtxState] = useState(null) // TRAE 超长上下文 {on,overriddenByEnv} | {error}
      const [gwState, setGwState] = useState(null)         // channel-pack 网关 gateway.getEnabled
      const [badgePref, setBadgePref] = useState('')       // usage.badgePreference
      // 0.3.4：账号实时积分/余额（credits.balances）与签到状态（credits.status），卡片汇总 + 账号行逐条显示（对齐 参考实现）
      const [balances, setBalances] = useState({})        // pid → { loading, error, rows:[{accountId,balance:{total,packages}}] }
      const [creditStatus, setCreditStatus] = useState({}) // pid → [{accountId,status:{todayCheckedIn,todayCredit,...}}]
      const [showFullBalances, setShowFullBalances] = useState(readCreditsFullPref)
      const balancesPending = useRef({})
      const [autoState, setAutoState] = useState(null)     // usage.autoCheckin.autoCheckin
      const [backupStatus, setBackupStatus] = useState(null)
      const [ledger, setLedger] = useState(null)           // {loading,error,snapshot,history}
      const [cpKeyShown, setCpKeyShown] = useState(false)
      // 渠道目录的搜索与连接状态筛选（与 开源组件 的「账号渠道」目录页一致）
      const [query, setQuery] = useState('')
      const [statusFilter, setStatusFilter] = useState('')
      // Loomy 短信验证码登录（复用 account.create 生成的 pending 账号）
      const [smsMode, setSmsMode] = useState(false)
      const [smsPhone, setSmsPhone] = useState('')
      const [smsCode, setSmsCode] = useState('')
      const [smsSent, setSmsSent] = useState(false)
      const [smsBusy, setSmsBusy] = useState('')
      const fileRef = useRef(null)
      // ── 0.4.0：扩展渠道（每日签到 / 免费 API，独立于 channel-pack，不依赖宿主 connection 服务）──
      const [extState, setExtState] = useState(null)
      const [extError, setExtError] = useState('')
      const [extOpen, setExtOpen] = useState('')
      const [extLogin, setExtLogin] = useState(null)
      const [extLoginBusy, setExtLoginBusy] = useState('')
      const [extFormOpen, setExtFormOpen] = useState('')
      const [extForms, setExtForms] = useState({})
      const [extResults, setExtResults] = useState({})
      const extLoginRun = useRef(0)

      // channel-pack 的 provider.status 必填 payload.providers（字符串数组）；用 status.accounts.providers 的 10 个 id。
      const providerKey = providers.map(p => (p && p.id) || '').filter(Boolean).join(',')

      // provider.getOrder 决定展示顺序；未返回时保持 status 里的顺序
      const orderedProviders = useMemo(() => {
        if (!order || !order.length) return providers
        const idx = new Map(order.map((id, i) => [id, i]))
        return providers.slice().sort((a, b) => {
          const ia = idx.has(a.id) ? idx.get(a.id) : 1e6
          const ib = idx.has(b.id) ? idx.get(b.id) : 1e6
          return ia - ib
        })
      }, [providers, order])

      // 与 开源组件 同义：closed → 已关闭；启用账号数 > 0 → 已连接；否则未连接；状态还没读到时显示「读取中」。
      const providerStateOf = (p) => {
        const st = ps && ps[p.id]
        if (!st) return 'loading'
        if (st.closed === true) return 'closed'
        const enabled = Math.max((st.accounts && Number(st.accounts.enabled)) || 0, Number(p.enabledAccounts) || 0)
        return enabled > 0 ? 'connected' : 'disconnected'
      }
      const visibleProviders = useMemo(() => {
        const needle = query.trim().toLowerCase()
        return orderedProviders.filter(p => {
          if (statusFilter && providerStateOf(p) !== statusFilter) return false
          if (!needle) return true
          const disp = channelDisplay(p)
          return `${p.id} ${disp.name} ${disp.org} ${disp.note}`.toLowerCase().includes(needle)
        })
      }, [orderedProviders, ps, query, statusFilter])
      const connectedCount = orderedProviders.filter(p => providerStateOf(p) === 'connected').length

      // 0.4.0：扩展渠道（独立于 channel-pack；状态映射到同一套筛选：已连接 / 未连接 / 已关闭）
      const extProviders = useMemo(() => (extState && Array.isArray(extState.providers)) ? extState.providers : [], [extState])
      const extStateKind = (p) => p.state === 'ready' || p.state === 'error' ? 'connected' : p.state === 'disabled' ? 'closed' : 'disconnected'
      const visibleExtProviders = useMemo(() => {
        const needle = query.trim().toLowerCase()
        return extProviders.filter(p => {
          if (statusFilter && extStateKind(p) !== statusFilter) return false
          if (!needle) return true
          return `${p.id} ${p.name || ''} ${p.org || ''} ${(p.note || '')} ${(p.dailyNote || '')}`.toLowerCase().includes(needle)
        })
      }, [extProviders, query, statusFilter])
      const extConnectedCount = extProviders.filter(p => p.state === 'ready' || p.state === 'error').length
      const extAccountsTotal = extProviders.reduce((n, p) => n + (Array.isArray(p.accounts) ? p.accounts.length : 0), 0)
      const enabledAccountsTotal = orderedProviders.reduce((sum, p) => {
        const st = ps && ps[p.id]
        return sum + Math.max((st && st.accounts && Number(st.accounts.enabled)) || 0, Number(p.enabledAccounts) || 0)
      }, 0)

      const loadPs = useCallback(async () => {
        if (!available) return
        const ids = providerKey ? providerKey.split(',') : []
        if (!ids.length) { setPs({}); setPsError(''); return }
        try {
          const r = await rpc('provider.status', { providers: ids }, 15000)
          let statuses = (r && r.statuses && typeof r.statuses === 'object') ? { ...r.statuses } : null
          const list = Array.isArray(r && r.providers) ? r.providers : null
          if (list) {
            statuses = statuses || {}
            for (const item of list) {
              if (item && item.id) statuses[item.id] = item
              else if (item && item.provider) statuses[item.provider] = item
            }
          }
          setPs(statuses || {})
          setPsError('')
        } catch (e) {
          setPsError(String((e && e.message) || e))
        }
      }, [available, rpc, providerKey])

      // 0.4.0：扩展渠道状态（由插件自有运行时提供，不经过 channel-pack / 宿主 connection 服务）
      const loadExtState = useCallback(async (force) => {
        try {
          const r = force ? await post('/extended/refresh', {}, 120000) : await get('/extended/state', 30000)
          if (r && r.state) setExtState(r.state)
          setExtError('')
        } catch (e) {
          setExtError(String((e && e.message) || e))
        }
      }, [])

      const loadDetails = useCallback(async (provider) => {
        if (!available || !provider) return
        setDetails(prev => ({ ...prev, [provider]: { ...(prev[provider] || {}), loading: true, error: '' } }))
        try {
          const [listRes, modelRes] = await Promise.all([
            rpc('account.list', { provider }, 20000),
            rpc('model.list', { provider }, 20000),
          ])
          setDetails(prev => ({
            ...prev,
            [provider]: {
              loading: false,
              error: '',
              accounts: Array.isArray(listRes && listRes.accounts) ? listRes.accounts : [],
              models: Array.isArray(modelRes && modelRes.models) ? modelRes.models : [],
              catalog: (modelRes && modelRes.catalog) || null,
            },
          }))
        } catch (e) {
          setDetails(prev => ({ ...prev, [provider]: { ...(prev[provider] || {}), loading: false, error: String((e && e.message) || e) } }))
        }
      }, [available, rpc])

      const loadOrder = useCallback(async () => {
        if (!available) return
        try {
          const r = await rpc('provider.getOrder', {}, 15000)
          if (r && Array.isArray(r.order)) setOrder(r.order)
        } catch { /* 旧版 channel-pack 未提供 getOrder 时静默忽略，按默认顺序展示 */ }
      }, [available, rpc])

      // 渠道全局配置：Loomy 永久锁、TRAE 超长上下文、channel-pack 网关、徽标偏好、自动签到、备份状态
      const loadExtras = useCallback(async () => {
        if (!available) return
        const safe = (method, payload, timeout) => rpc(method, payload, timeout).then(v => ({ ok: true, value: v }), e => ({ ok: false, error: String((e && e.message) || e) }))
        const [lock, maxCtx, gwRes, pref, auto, bstat] = await Promise.all([
          safe('credits.permanentLock', { provider: 'loomy' }, 15000),
          safe('model.getMaxContext', { provider: 'trae' }, 15000),
          safe('gateway.getEnabled', {}, 20000),
          safe('usage.badgePreference', {}, 15000),
          safe('usage.autoCheckin', {}, 30000),
          safe('backup.status', {}, 15000),
        ])
        setLockState(lock.ok ? { locked: !!(lock.value && lock.value.locked) } : { error: lock.error })
        setMaxCtxState(maxCtx.ok ? { on: !!(maxCtx.value && maxCtx.value.on), overriddenByEnv: !!(maxCtx.value && maxCtx.value.overriddenByEnv) } : { error: maxCtx.error })
        setGwState(gwRes.ok ? (gwRes.value || {}) : { error: gwRes.error })
        if (pref.ok) setBadgePref(String((pref.value && pref.value.preference) || 'auto'))
        setAutoState(auto.ok ? ((auto.value && auto.value.autoCheckin) || null) : null)
        setBackupStatus(bstat.ok ? (bstat.value || null) : null)
      }, [available, rpc])

      const loadLedger = useCallback(async () => {
        if (!available) return
        setLedger(prev => ({ ...(prev || {}), loading: true, error: '' }))
        try {
          const [snap, hist] = await Promise.all([
            rpc('usage.tokenLedger', { limit: 200 }, 20000),
            rpc('usage.tokenLedgerHistory', { sinceDays: 7 }, 20000),
          ])
          setLedger({
            loading: false,
            error: '',
            snapshot: (snap && snap.snapshot) || { channels: [], totals: {}, entries: [] },
            history: hist || { days: [], totals: {} },
          })
        } catch (e) {
          setLedger(prev => ({ ...(prev || {}), loading: false, error: String((e && e.message) || e) }))
        }
      }, [available, rpc])

      // 读取某个渠道的临时信息块（签到状态 / 余额 / 徽标 / Cline 额度 / Cline 请求记录）
      const loadBlock = useCallback(async (pid, key, method, payload, timeout, meta) => {
        setBlocks(prev => ({ ...prev, [pid]: { ...(prev[pid] || {}), [key]: { ...(meta || {}), loading: true, error: '' } } }))
        try {
          const r = await rpc(method, payload, timeout)
          setBlocks(prev => ({ ...prev, [pid]: { ...(prev[pid] || {}), [key]: { ...(meta || {}), loading: false, error: '', data: r } } }))
          return r
        } catch (e) {
          setBlocks(prev => ({ ...prev, [pid]: { ...(prev[pid] || {}), [key]: { ...(meta || {}), loading: false, error: String((e && e.message) || e) } } }))
          return undefined
        }
      }, [rpc])

      // 0.3.4：渠道实时积分 / 余额与签到状态（对齐 参考实现：打开页面即查、领积分后强制刷新、90 秒慢轮询兜底）
      const loadBalances = useCallback((pid, force) => {
        if (!available || !CHANNEL_CREDITS[pid]) return Promise.resolve(undefined)
        if (balancesPending.current[pid]) return balancesPending.current[pid]
        setBalances(prev => ({ ...prev, [pid]: { ...(prev[pid] || {}), loading: true, error: '' } }))
        const task = rpc('credits.balances', force ? { provider: pid, force: true } : { provider: pid }, 90000).then(r => {
          const rows = Array.isArray(r && r.accounts) ? r.accounts : []
          setBalances(prev => ({ ...prev, [pid]: { loading: false, error: '', rows } }))
          return r
        }, e => {
          setBalances(prev => ({ ...prev, [pid]: { loading: false, error: String((e && e.message) || e), rows: [] } }))
          return undefined
        }).then(v => { delete balancesPending.current[pid]; return v })
        balancesPending.current[pid] = task
        return task
      }, [available, rpc])

      const loadCreditStatus = useCallback(async (pid) => {
        if (!available || !CHANNEL_CREDITS[pid] || !CHANNEL_CREDITS[pid].status) return
        try {
          const r = await rpc('credits.status', { provider: pid }, 30000)
          setCreditStatus(prev => ({ ...prev, [pid]: Array.isArray(r && r.accounts) ? r.accounts : [] }))
        } catch { /* 签到状态读取失败不影响余额显示 */ }
      }, [available, rpc])

      const toggleFullBalances = () => {
        setShowFullBalances(prev => {
          const next = !prev
          try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem('fmh.credits.full', String(next)) } catch { /* 仅本次会话生效 */ }
          return next
        })
      }

      // 打开面板 / 拿到渠道状态后自动查询各渠道积分余额；90 秒慢轮询兜底（与 参考实现 卡片一致）
      const creditProviderIds = useMemo(() => providers.map(p => (p && p.id) || '').filter(id => id && CHANNEL_CREDITS[id]), [providers])
      const creditProviderKey = creditProviderIds.join(',')
      const psLoaded = !!ps
      useEffect(() => {
        if (!available || !creditProviderKey) return
        for (const pid of creditProviderKey.split(',')) { void loadBalances(pid, false); void loadCreditStatus(pid) }
      }, [available, creditProviderKey, psLoaded, loadBalances, loadCreditStatus])
      useEffect(() => {
        if (!available || !creditProviderKey) return undefined
        const timer = setInterval(() => {
          for (const pid of creditProviderKey.split(',')) void loadBalances(pid, false)
        }, 90000)
        return () => clearInterval(timer)
      }, [available, creditProviderKey, loadBalances])

      // 新手奖励（Loomy / Raccoon）：onboarding.status / onboarding.claim
      const loadOnb = useCallback(async (provider, accountId) => {
        setOnb(prev => ({ ...prev, [accountId]: { loading: true, error: '' } }))
        try {
          const r = await rpc('onboarding.status', { provider, accountId }, 30000)
          setOnb(prev => ({ ...prev, [accountId]: { loading: false, error: '', data: r || {} } }))
        } catch (e) {
          setOnb(prev => ({ ...prev, [accountId]: { loading: false, error: String((e && e.message) || e) } }))
        }
      }, [rpc])

      const claimOnb = useCallback(async (provider, accountId, nick) => {
        setOnb(prev => ({ ...prev, [accountId]: { ...(prev[accountId] || {}), claiming: true } }))
        try {
          const r = await rpc('onboarding.claim', { provider, accountId }, 60000)
          const claimed = Array.isArray(r && r.claimed) ? r.claimed : []
          const skipped = Array.isArray(r && r.skipped) ? r.skipped : []
          const gained = claimed.reduce((s, it) => s + (Number(it && it.points) || 0), 0)
          showToast(`「${nick}」新手奖励：领取 ${claimed.length} 项` + (gained ? `（+${gained} 积分）` : '') + (skipped.length ? ` · 已领过 ${skipped.length} 项` : ''), 'ok')
          try {
            const st = await rpc('onboarding.status', { provider, accountId }, 30000)
            setOnb(prev => ({ ...prev, [accountId]: { loading: false, error: '', data: st || {} } }))
          } catch {
            setOnb(prev => ({ ...prev, [accountId]: { ...(prev[accountId] || {}), claiming: false } }))
          }
        } catch (e) {
          showToast('领取新手奖励失败：' + String((e && e.message) || e).slice(0, 140), 'err')
          setOnb(prev => ({ ...prev, [accountId]: { ...(prev[accountId] || {}), claiming: false } }))
        }
      }, [rpc, showToast])

      useEffect(() => {
        if (available) void loadPs()
      }, [available, loadPs, updatedAt])

      useEffect(() => {
        if (!available) return
        void loadOrder()
        void loadExtras()
        void loadLedger()
      }, [available, loadOrder, loadExtras, loadLedger])

      useEffect(() => {
        void loadExtState(false)
        const timer = setInterval(() => { void loadExtState(false) }, 120000)
        return () => clearInterval(timer)
      }, [loadExtState])

      useEffect(() => () => {
        loginRun.current += 1
        extLoginRun.current += 1
        try { if (popupRef.current && !popupRef.current.closed) popupRef.current.close() } catch { /* ignore */ }
      }, [])

      const toggleOpen = useCallback((id) => {
        const next = openId === id ? '' : id
        setOpenId(next)
        if (next) void loadDetails(next)
      }, [openId, loadDetails])

      const runAction = useCallback(async (key, fn, okMessage, opts) => {
        if (busyKey) return undefined
        setBusyKey(key)
        try {
          const result = await fn()
          if (okMessage) showToast(typeof okMessage === 'function' ? okMessage(result) : okMessage, 'ok')
          if (!opts || !opts.noReload) {
            await loadPs()
            const open = openIdRef.current
            if (open) await loadDetails(open)
          }
          return result
        } catch (e) {
          showToast(String((e && e.message) || e).slice(0, 200), 'err')
          return undefined
        } finally { setBusyKey('') }
      }, [busyKey, showToast, loadPs, loadDetails])

      // ── 0.4.0：扩展渠道操作（刷新 / 启停 / 保存密钥 / 登录 / 签到 / 账号管理）──
      const extRefreshAll = useCallback(() => {
        void runAction('ext-refresh-all', async () => {
          const r = await post('/extended/refresh', {}, 120000)
          if (r && r.state) setExtState(r.state)
          return r
        }, '扩展渠道已刷新', { noReload: true })
      }, [runAction])

      const extRefreshProvider = useCallback((p) => {
        const name = p.name || p.id
        void runAction('ext-refresh:' + p.id, async () => {
          const r = await post('/extended/refresh', { provider: p.id }, 120000)
          if (r && r.state) setExtState(r.state)
          return r
        }, `${name} 已刷新`, { noReload: true })
      }, [runAction])

      const extToggleProvider = useCallback((p, enabled) => {
        const name = p.name || p.id
        void runAction('ext-prov:' + p.id, async () => {
          const r = await post('/extended/provider', { provider: p.id, enabled: !!enabled }, 30000)
          if (r && r.state) setExtState(r.state)
          return r
        }, enabled ? `${name} 已启用` : `${name} 已停用`, { noReload: true })
      }, [runAction])

      const extSubmitCred = useCallback(async (p) => {
        const pid = p.id
        const meta = p || {}
        const values = extForms[pid] || {}
        const fields = Array.isArray(meta.configFields) ? meta.configFields : []
        if (fields.length > 0 && fields.every(f => !String(values[f.key] || '').trim())) {
          showToast('请填写 API Key / 凭据，或改用登录账号', 'err')
          return
        }
        for (const f of fields) {
          const v = String(values[f.key] || '').trim()
          if (f.required !== false && !v) { showToast(`请填写「${f.label || f.key}」`, 'err'); return }
        }
        const name = meta.name || pid
        const result = await runAction('ext-cred:' + pid, async () => {
          const r = await post('/extended/credentials', { provider: pid, values }, 120000)
          if (r && r.state) setExtState(r.state)
          return r || {}
        }, null, { noReload: true })
        if (result) {
          setExtFormOpen('')
          setExtForms(prev => ({ ...prev, [pid]: {} }))
          setExtOpen(pid)
          showToast(`${name} 已连接`, 'ok')
        }
      }, [extForms, runAction, showToast])

      const extStartLogin = useCallback(async (pid, name) => {
        const runId = ++extLoginRun.current
        setExtLoginBusy(pid)
        setExtLogin({ provider: pid, phase: 'creating', loginId: '', url: '', error: '' })
        let loginId = ''
        let url = ''
        try {
          const r = await post('/extended/login/start', { provider: pid }, 60000)
          const lg = (r && r.login) || null
          if (!lg || !lg.loginId) throw new Error('未返回登录会话，请稍后重试')
          if (runId !== extLoginRun.current) return
          loginId = lg.loginId
          url = lg.verificationUri || ''
          setExtLogin({ provider: pid, phase: 'waiting', loginId, url, error: '' })
          const deadline = Date.now() + 6 * 60 * 1000
          while (Date.now() < deadline && runId === extLoginRun.current) {
            await new Promise(res => setTimeout(res, 1600))
            if (runId !== extLoginRun.current) return
            let pr
            try { pr = await post('/extended/login/poll', { loginId }, 30000) } catch { continue }
            if (!pr || pr.done !== true) continue
            if (runId !== extLoginRun.current) return
            if (pr.error) {
              setExtLogin({ provider: pid, phase: 'error', loginId, url, error: String(pr.error) })
              showToast(`${name || pid} 登录失败：${String(pr.error).slice(0, 120)}`, 'err')
              return
            }
            if (pr.state) setExtState(pr.state)
            else await loadExtState(false)
            setExtLogin(null)
            setExtOpen(pid)
            showToast(`${name || pid} 登录成功，已添加账号`, 'ok')
            return
          }
          if (runId === extLoginRun.current) {
            setExtLogin({ provider: pid, phase: 'error', loginId, url, error: '登录超时，请重新发起' })
          }
        } catch (e) {
          if (runId !== extLoginRun.current) return
          setExtLogin({ provider: pid, phase: 'error', loginId: '', url: '', error: String((e && e.message) || e) })
          showToast(`${name || pid} 登录失败：${String((e && e.message) || e).slice(0, 120)}`, 'err')
        } finally {
          if (runId === extLoginRun.current) setExtLoginBusy('')
        }
      }, [showToast, loadExtState])

      const extCancelLogin = () => {
        extLoginRun.current += 1
        setExtLoginBusy('')
        setExtLogin(null)
      }

      const extClaim = useCallback((p) => {
        const pid = p.id
        const name = p.name || pid
        void runAction('ext-claim:' + pid, async () => {
          const r = await post('/extended/checkin', { provider: pid }, 120000)
          if (r && r.state) setExtState(r.state)
          if (r && r.result) setExtResults(prev => ({ ...prev, [pid]: r.result }))
          return r || {}
        }, (r) => {
          const c = (r && r.result) || {}
          if (!c.supported) return c.detail || `${name}：当前渠道不支持自动领取`
          if (c.unavailable) return String(c.detail || `${name}：当前没有可领取的每日额度`).slice(0, 180)
          const s = c
          let msg = `${name}：今日已领 ${Number(s.claimed) || 0} 个账号`
          if (s.already) msg += ` · 已签/不可领 ${s.already}`
          if (s.failed) msg += ` · 失败 ${s.failed}`
          if (Number(s.credit) > 0) msg += `（+${s.credit} ${c.quotaUnit || p.quotaUnit || '积分'}）`
          if (c.needsSite) msg += ' · 需打开官网完成验证/登录'
          return msg
        }, { noReload: true })
      }, [runAction])

      const extSetActive = useCallback((p, acc) => {
        const aid = acc.id || acc.accountId
        void runAction(`ext-active:${p.id}:${aid}`, async () => {
          const r = await post('/extended/account/setActive', { provider: p.id, accountId: aid }, 30000)
          if (r && r.state) setExtState(r.state)
          return r
        }, '已切换当前账号', { noReload: true })
      }, [runAction])

      const extRemove = useCallback((p, acc) => {
        const aid = acc.id || acc.accountId
        const name = p.name || p.id
        const label = acc.label || acc.id || aid
        if (typeof window !== 'undefined' && window.confirm && !window.confirm(`确认移除 ${name} 的账号「${label}」？`)) return
        void runAction(`ext-remove:${p.id}:${aid}`, async () => {
          const r = await post('/extended/account/remove', { provider: p.id, accountId: aid }, 30000)
          if (r && r.state) setExtState(r.state)
          return r
        }, '已移除账号', { noReload: true })
      }, [runAction])

      const pollLogin = useCallback(async (accountId, runId) => {
        const deadline = Date.now() + 6 * 60 * 1000
        let outcome = { done: false }
        while (Date.now() < deadline && runId === loginRun.current) {
          await new Promise(r => setTimeout(r, 2500))
          if (runId !== loginRun.current) break
          try { outcome = await rpc('login.poll', { accountId }, 20000) } catch { continue }
          if (outcome && outcome.done === true) break
        }
        return outcome
      }, [rpc])

      const settleLogin = useCallback(async (provider, accountId, outcome, runId) => {
        if (runId !== loginRun.current) return
        if (outcome && outcome.done === true && outcome.success === true) {
          try { if (popupRef.current && !popupRef.current.closed) popupRef.current.close() } catch { /* ignore */ }
          popupRef.current = null
          setLogin(null)
          setLoginBusy('')
          setManualUrl('')
          setSmsMode(false)
          setSmsPhone('')
          setSmsCode('')
          setSmsSent(false)
          setSmsBusy('')
          const pname = (providers.find(x => x.id === provider) || {}).name || provider
          showToast(`「${pname}」账号登录成功`, 'ok')
          await loadPs()
          if (openIdRef.current !== provider) setOpenId(provider)
          await loadDetails(provider)
        } else {
          const message = (outcome && outcome.error) ? String(outcome.error) : '等待登录超时或已取消，请重试'
          setLogin(prev => (prev && prev.accountId === accountId) ? { ...prev, phase: 'error', error: message } : prev)
          setLoginBusy('')
          showToast('登录未完成：' + message.slice(0, 140), 'err')
        }
      }, [providers, showToast, loadPs, loadDetails])

      const cancelLogin = useCallback(() => {
        loginRun.current += 1
        try { if (popupRef.current && !popupRef.current.closed) popupRef.current.close() } catch { /* ignore */ }
        popupRef.current = null
        setLogin(null)
        setLoginBusy('')
        setManualUrl('')
        setSmsMode(false)
        setSmsPhone('')
        setSmsCode('')
        setSmsSent(false)
        setSmsBusy('')
      }, [])

      const beginLogin = useCallback(async (provider) => {
        if (!available) { showToast('宿主未提供 connection 服务，账号渠道管理暂时不可用', 'err'); return }
        if (loginBusy) return
        const runId = ++loginRun.current
        let popup = null
        try { popup = window.open('about:blank', '_blank', 'width=560,height=780') } catch { popup = null }
        popupRef.current = popup
        setLoginBusy(provider)
        setManualUrl('')
        setSmsMode(false)
        setSmsPhone('')
        setSmsCode('')
        setSmsSent(false)
        setSmsBusy('')
        setLogin({ provider, phase: 'creating', accountId: '', url: '', popupBlocked: false, error: '' })
        try {
          const payload = { provider }
          if (provider === 'zcode') payload.zcodeProvider = zcodeChoice === 'zai' ? 'zai' : 'bigmodel'
          const created = await rpc('account.create', payload, 90000)
          if (runId !== loginRun.current) {
            try { if (popup && !popup.closed) popup.close() } catch { /* ignore */ }
            return
          }
          const accountId = created && created.accountId
          const loginUrl = created && created.loginUrl
          if (!accountId || !loginUrl) throw new Error('宿主未返回登录地址（请确认 channel-pack 已就绪）')
          let popupBlocked = false
          if (popup && !popup.closed) {
            try { popup.location.href = loginUrl } catch { popupBlocked = true }
          } else popupBlocked = true
          setLogin({ provider, phase: 'waiting', accountId, url: loginUrl, popupBlocked, error: '' })
          const outcome = await pollLogin(accountId, runId)
          await settleLogin(provider, accountId, outcome, runId)
        } catch (e) {
          if (runId !== loginRun.current) return
          const message = String((e && e.message) || e)
          setLogin({ provider, phase: 'error', accountId: '', url: '', popupBlocked: false, error: message })
          setLoginBusy('')
          try { if (popup && !popup.closed) popup.close() } catch { /* ignore */ }
          showToast('添加账号失败：' + message.slice(0, 150), 'err')
        }
      }, [available, loginBusy, rpc, zcodeChoice, pollLogin, settleLogin, showToast])

      const submitManualLogin = useCallback(async () => {
        if (!login || !login.accountId) return
        const url = manualUrl.trim()
        if (!/^https?:\/\//i.test(url)) { showToast('请粘贴以 https:// 开头的完整回调链接', 'err'); return }
        const runId = ++loginRun.current
        setLogin(prev => (prev ? { ...prev, phase: 'waiting', error: '' } : prev))
        try {
          await rpc('account.completeLogin', { accountId: login.accountId, url }, 30000)
          setManualUrl('')
          const outcome = await pollLogin(login.accountId, runId)
          await settleLogin(login.provider, login.accountId, outcome, runId)
        } catch (e) {
          const message = String((e && e.message) || e)
          setLogin(prev => (prev ? { ...prev, error: '回调链接提交失败：' + message } : prev))
          showToast('回调链接提交失败：' + message.slice(0, 140), 'err')
        }
      }, [login, manualUrl, rpc, pollLogin, settleLogin, showToast])

      // ── Loomy 短信验证码登录（login.sendSms / login.submitSms，复用 account.create 建好的 pending 账号）──
      const sendSmsCode = useCallback(async () => {
        if (!login || !login.accountId) return
        if (!available) { showToast('宿主未提供 connection 服务，账号渠道管理暂时不可用', 'err'); return }
        const phone = String(smsPhone || '').trim()
        if (!/^1[3-9]\d{9}$/.test(phone)) { showToast('请输入 11 位有效手机号', 'err'); return }
        setSmsBusy('send')
        try {
          const r = await rpc('login.sendSms', { provider: 'loomy', accountId: login.accountId, phone }, 60000)
          setSmsSent(true)
          showToast('短信验证码已发送' + (r && r.msgid ? '（msgid ' + String(r.msgid).slice(0, 16) + '）' : ''), 'ok')
        } catch (e) {
          showToast('发送验证码失败：' + String((e && e.message) || e).slice(0, 140), 'err')
        } finally { setSmsBusy('') }
      }, [login, smsPhone, available, rpc, showToast])

      const submitSmsCode = useCallback(async () => {
        if (!login || !login.accountId) return
        if (!available) { showToast('宿主未提供 connection 服务，账号渠道管理暂时不可用', 'err'); return }
        const code = String(smsCode || '').trim()
        if (!code) { showToast('请输入短信验证码', 'err'); return }
        setSmsBusy('submit')
        try {
          const r = await rpc('login.submitSms', { provider: 'loomy', accountId: login.accountId, code }, 60000)
          if (r && r.done === true) {
            const runId = ++loginRun.current
            await settleLogin('loomy', login.accountId, { done: true, success: true }, runId)
          } else {
            showToast('短信登录未完成：' + String((r && r.error) || '未知原因').slice(0, 140), 'err')
          }
        } catch (e) {
          showToast('提交验证码失败：' + String((e && e.message) || e).slice(0, 140), 'err')
        } finally { setSmsBusy('') }
      }, [login, smsCode, available, rpc, settleLogin, showToast])

      // ── 排序：provider.setOrder / account.reorder ──
      const moveProvider = (idx, dir) => {
        const ids = orderedProviders.map(p => (p && p.id) || '').filter(Boolean)
        const j = idx + dir
        if (j < 0 || j >= ids.length) return
        const next = ids.slice()
        const tmp = next[idx]; next[idx] = next[j]; next[j] = tmp
        void runAction('porder', async () => {
          await rpc('provider.setOrder', { order: next }, 15000)
          setOrder(next)
          return { order: next }
        }, '已调整渠道顺序')
      }

      const moveAccount = (pid, accounts, idx, dir) => {
        const ids = accounts.map(a => (a && (a.id || a.accountId)) || '')
        const j = idx + dir
        if (j < 0 || j >= ids.length) return
        const next = ids.slice()
        const tmp = next[idx]; next[idx] = next[j]; next[j] = tmp
        void runAction('aorder:' + pid, () => rpc('account.reorder', { provider: pid, orderedIds: next }, 15000), '已调整账号顺序')
      }

      // ── 备份：backup.export / backup.import ──
      const exportBackup = () => {
        void runAction('backup:export', async () => {
          const r = await rpc('backup.export', {}, 60000)
          const payload = r && r.payload
          if (!payload || typeof payload !== 'object') throw new Error('宿主未返回备份内容')
          const filename = `fmh-channels-${todayKey()}.json`
          const downloaded = downloadJsonFile(filename, payload)
          return { warnings: Array.isArray(r && r.warnings) ? r.warnings : [], filename, downloaded }
        }, (r) => `账号备份已${r && r.downloaded ? '导出为 ' + r.filename : '生成（浏览器未允许自动下载）'}` + (r && r.warnings && r.warnings.length ? ` · ${r.warnings.length} 条凭据未能导出` : ''), { noReload: true })
      }

      const importBackup = useCallback(async (file) => {
        if (!file) return
        let payload = null
        try {
          const text = await file.text()
          payload = JSON.parse(String(text))
        } catch (e) {
          showToast('备份文件解析失败：' + String((e && e.message) || e).slice(0, 120), 'err')
          return
        }
        if (!payload || typeof payload !== 'object') { showToast('备份文件内容不是有效的 JSON 对象', 'err'); return }
        const count = backupStatus && Number.isFinite(Number(backupStatus.accounts)) ? `当前 ${backupStatus.accounts} 个账号` : '当前账号池'
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`导入账号备份将覆盖${count}与对应凭据，确认继续？`)) return
        void runAction('backup:import', async () => {
          const r = await rpc('backup.import', { payload }, 180000)
          return r || {}
        }, (r) => `备份导入完成：账号 ${Number(r && r.accountsImported) || 0} 个 · 凭据 ${Number(r && r.credentialsImported) || 0} 条` +
          (Number(r && r.expiredAccounts) ? ` · 过期 ${Number(r.expiredAccounts)}` : '') +
          (Number(r && r.missingCredentials) ? ` · 缺凭据 ${Number(r.missingCredentials)}` : '') +
          (Number(r && r.skipped) ? ` · 跳过 ${Number(r.skipped)}` : ''))
      }, [backupStatus, rpc, showToast, runAction])

      // ── 渲染：信息块（余额 / 签到状态 / 徽标）──
      const renderInfoBlock = (pid, key, title) => {
        const b = blocks[pid] && blocks[pid][key]
        if (!b) return null
        const data = (b && typeof b.data === 'object' && b.data) ? b.data : {}
        const rows = Array.isArray(data.accounts) ? data.accounts : []
        const sub = data.subscription && typeof data.subscription === 'object' ? data.subscription : null
        const subRows = sub && Array.isArray(sub.accounts) ? sub.accounts : []
        const metaBits = []
        if (data.windowDays) metaBits.push(`统计窗口 ${data.windowDays} 天`)
        if (data.disabledCount) metaBits.push(`未含停用账号 ${data.disabledCount} 个`)
        if (data.cached) metaBits.push('缓存结果')
        if (b.loading) metaBits.push('读取中…')
        return h('div', { className: 'fmh_infoblock' },
          h('div', { className: 'fmh_row between' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, title || key),
            metaBits.length ? h('span', { className: 'fmh_note' }, metaBits.join(' · ')) : null),
          b.error ? h('div', { className: 'fmh_callout err' }, '读取失败：' + b.error) : null,
          !b.error && !b.loading && rows.length === 0 ? h('div', { className: 'fmh_note' }, '暂无数据。') : null,
          rows.map((row, i) => {
            const rid = (row && (row.accountId || row.id)) || ('row' + i)
            const nick = (row && (row.nickname || row.name)) || rid
            if (key === 'status') {
              return h('div', { className: 'fmh_accrow', key: rid },
                h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, nick),
                h(Badge, { tone: row && row.status && row.status.todayCheckedIn ? 'ok' : 'muted' }, checkinStatusText(row && row.status)))
            }
            const bal = row && row.balance && typeof row.balance === 'object' ? row.balance : null
            const packs = bal && Array.isArray(bal.packages) ? bal.packages : []
            const total = bal && Number.isFinite(Number(bal.total)) ? Number(bal.total) : null
            const tier = row && row.extra && row.extra.accountTier
            return h('div', { className: 'fmh_accrow', key: rid },
              h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, nick),
              row && row.error ? h(Badge, { tone: 'warn' }, String(row.error).slice(0, 60)) : null,
              total !== null ? h(Badge, { tone: 'brand' }, '合计 ' + fmtNum(total)) : null,
              bal && Number(bal.expiredTotal) > 0 ? h(Badge, { tone: 'warn' }, '即将过期 ' + fmtNum(bal.expiredTotal)) : null,
              tier ? h(Badge, { tone: 'muted' }, String(tier.label || tier.title || '')) : null,
              packs.length ? h('div', { className: 'fmh_chips', style: { width: '100%' } },
                packs.map((pk, k) => h('span', { className: 'fmh_chip', key: k },
                  `${(pk && (pk.name || pk.title)) || '积分包'} ${pk && pk.remaining !== undefined ? fmtNum(pk.remaining) : '—'}/${pk && pk.total !== undefined ? fmtNum(pk.total) : '—'}${pk && pk.unit ? ' ' + pk.unit : ''}${pk && pk.expiredTime ? ' · 到期 ' + pk.expiredTime : ''}`))) : null)
          }),
          subRows.length
            ? h('div', { className: 'fmh_note' }, `另含订阅额度账号 ${subRows.length} 个` + (sub && sub.kind ? `（类型 ${sub.kind}）` : ''))
            : null)
      }

      const renderQuotaBlock = (pid) => {
        const b = blocks[pid] && blocks[pid].quota
        if (!b) return null
        const data = (b && typeof b.data === 'object' && b.data) ? b.data : {}
        const rows = Array.isArray(data.accounts) ? data.accounts : []
        return h('div', { className: 'fmh_infoblock' },
          h('div', { className: 'fmh_row between' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, 'Cline 订阅额度'),
            b.loading ? h('span', { className: 'fmh_note' }, '读取中…') : null),
          b.error ? h('div', { className: 'fmh_callout err' }, '读取失败：' + b.error) : null,
          !b.error && !b.loading && rows.length === 0 ? h('div', { className: 'fmh_note' }, '暂无数据。') : null,
          rows.map((row, i) => {
            const rid = (row && row.accountId) || ('q' + i)
            const wins = Array.isArray(row && row.windows) ? row.windows : []
            return h('div', { className: 'fmh_accrow', key: rid },
              h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, (row && (row.nickname || row.accountId)) || rid),
              row && row.ok ? h(Badge, { tone: 'ok' }, '可查询') : h(Badge, { tone: 'err' }, String((row && row.error) || '读取失败').slice(0, 60)),
              wins.map((w, k) => h('span', { className: 'fmh_chip', key: k },
                `${(w && w.type) || '窗口'} 已用 ${Number(w && w.percentUsed) || 0}%` + (w && w.resetsAt ? ` · 重置 ${fmtRowTs(w.resetsAt)}` : ''))))
          }))
      }

      const renderReqLogBlock = (pid) => {
        const b = blocks[pid] && blocks[pid].reqLog
        if (!b) return null
        const data = (b && typeof b.data === 'object' && b.data) ? b.data : {}
        const rows = Array.isArray(data.rows) ? data.rows : []
        return h('div', { className: 'fmh_infoblock' },
          h('div', { className: 'fmh_row between' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, 'Cline 请求记录' + (b.accountId ? `（${b.accountId}）` : '')),
            b.loading ? h('span', { className: 'fmh_note' }, '读取中…') : null),
          b.error ? h('div', { className: 'fmh_callout err' }, '读取失败：' + b.error) : null,
          !b.error && !b.loading && rows.length === 0 ? h('div', { className: 'fmh_note' }, '暂无请求记录。') : null,
          rows.length ? h('div', { style: { overflowX: 'auto' } },
            h('table', { className: 'fmh_table' },
              h('thead', null, h('tr', null, ['时间', '模型', '上游', '输入', '输出', '耗时', '首字 / 错误'].map(k => h('th', { key: k }, k)))),
              h('tbody', null, rows.map((r, i) => {
                const first = r && (r.ttftMs !== undefined && r.ttftMs !== null ? r.ttftMs : r.ttfcMs)
                return h('tr', { key: i, className: r && r.error ? 'fail' : undefined },
                  h('td', { className: 'mono' }, fmtRowTs(r && r.ts)),
                  h('td', { className: 'mono' }, (r && r.model) || '—'),
                  h('td', null, (r && r.upstream) || '—'),
                  h('td', null, fmtTokens(r && r.inputTokens)),
                  h('td', null, fmtTokens(r && r.outputTokens)),
                  h('td', null, r && r.totalMs !== undefined && r.totalMs !== null ? Math.round(Number(r.totalMs)) + 'ms' : '—'),
                  h('td', null, r && r.error ? String(r.error).slice(0, 40) : (first !== undefined && first !== null && Number.isFinite(Number(first)) ? Math.round(Number(first)) + 'ms' : '—')))
              })))) : null)
      }

      // 新手任务块（Loomy / Raccoon）
      const renderOnbBlock = (p, accountId, nick) => {
        const st = onb[accountId]
        if (!st) return null
        if (st.loading && !st.data) return h('div', { className: 'fmh_infoblock' }, h('span', { className: 'fmh_note' }, '正在读取新手任务…'))
        if (st.error) return h('div', { className: 'fmh_callout err' }, '新手任务读取失败：' + st.error)
        const d = st.data || {}
        const tasks = (d.tasks && typeof d.tasks === 'object') ? d.tasks : {}
        const keys = Object.keys(tasks)
        const earned = Number(d.earned) || 0
        const total = Number(d.total) || 0
        return h('div', { className: 'fmh_infoblock' },
          h('div', { className: 'fmh_row between' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, `新手奖励任务（${nick}）`),
            h('span', { className: 'fmh_note' }, `已得 ${earned}${total ? ' / ' + total : ''} 积分`)),
          keys.length
            ? h('div', { className: 'fmh_chips' }, keys.map(k => {
                const done = tasks[k] === true
                const title = (d.titles && d.titles[k]) || k
                const pts = d.points && d.points[k] !== undefined ? ` +${d.points[k]}` : ''
                return h('span', { className: 'fmh_chip' + (done ? ' free' : ''), key: k }, `${title}${pts}${done ? ' ✓' : ''}`)
              }))
            : h('div', { className: 'fmh_note' }, '宿主未返回任务列表。'),
          h('div', { className: 'fmh_row' },
            h(Btn, { mini: true, primary: true, disabled: !available || !!st.claiming, busy: !!st.claiming, onClick: () => { void claimOnb(p.id, accountId, nick) } }, '领取新手奖励'),
            h(Btn, { mini: true, ghost: true, onClick: () => { void loadOnb(p.id, accountId) } }, '刷新任务')))
      }

      // Token 用量账本
      const renderLedger = (ld) => {
        const snap = (ld && ld.snapshot) || { channels: [], totals: {}, entries: [] }
        const hist = (ld && ld.history) || { days: [], totals: {} }
        const agg = new Map()
        for (const ch of Array.isArray(snap.channels) ? snap.channels : []) {
          for (const pv of (ch && Array.isArray(ch.providers)) ? ch.providers : []) {
            for (const ac of (pv && Array.isArray(pv.accounts)) ? pv.accounts : []) {
              for (const mm of (ac && Array.isArray(ac.models)) ? ac.models : []) {
                if (!mm) continue
                const key = `${(pv && pv.provider) || ''}/${mm.model || mm.id || ''}`
                const cur = agg.get(key) || { key, input: 0, output: 0, reasoning: 0, cache: 0, req: 0 }
                cur.input += Number(mm.inputTokens) || 0
                cur.output += Number(mm.outputTokens) || 0
                cur.reasoning += Number(mm.reasoningTokens) || 0
                cur.cache += Number(mm.cacheReadTokens) || 0
                cur.req += Number(mm.requests) || 0
                agg.set(key, cur)
              }
            }
          }
        }
        const top = Array.from(agg.values()).sort((a, b) => (b.input + b.output + b.reasoning + b.cache) - (a.input + a.output + a.reasoning + a.cache)).slice(0, 8)
        const days = Array.isArray(hist.days) ? hist.days.slice(-7) : []
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('div', { className: 'fmh_note' }, '实时汇总：' + ledgerTotalsText(snap.totals || {})),
          h('div', { className: 'fmh_infoblock' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, '按模型（本次运行）'),
            top.length
              ? top.map(it => h('div', { className: 'fmh_accrow', key: it.key },
                  h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, it.key),
                  h('span', { className: 'fmh_id' }, `请求 ${fmtNum(it.req)} · 输入 ${fmtTokens(it.input)} · 输出 ${fmtTokens(it.output)}` +
                    (it.reasoning ? ` · 推理 ${fmtTokens(it.reasoning)}` : '') + (it.cache ? ` · 缓存读 ${fmtTokens(it.cache)}` : ''))))
              : h('div', { className: 'fmh_note' }, '本次运行暂无模型用量记录。')),
          h('div', { className: 'fmh_infoblock' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, '按天（最近 7 天）'),
            days.length
              ? days.map((d, i) => {
                  const t = (d && d.totals) || {}
                  return h('div', { className: 'fmh_accrow', key: (d && d.day) || i },
                    h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, (d && d.day) || '—'),
                    h('span', { className: 'fmh_id' }, `请求 ${fmtNum(t.requests)} · 输入 ${fmtTokens(t.inputTokens)} · 输出 ${fmtTokens(t.outputTokens)} · 错误 ${fmtNum(t.errors)}`))
                })
              : h('div', { className: 'fmh_note' }, '暂无历史聚合。')))
      }

      const renderDetail = (p, detail, modelsTotal) => {
        if (!detail || (detail.loading && !detail.accounts)) {
          return h('div', { className: 'fmh_note', style: { padding: '6px 0' } }, '正在读取账号与模型清单…')
        }
        if (detail.error && !detail.accounts) return h('div', { className: 'fmh_callout err' }, '读取失败：' + detail.error)
        const accounts = Array.isArray(detail.accounts) ? detail.accounts : []
        const models = Array.isArray(detail.models) ? detail.models : []
        const pb = blocks[p.id] || {}
        const pname = channelDisplay(p).name
        const supportsCheckinStatus = CHECKIN_STATUS_PROVIDERS.indexOf(p.id) >= 0
        const supportsBalances = CREDITS_BALANCE_PROVIDERS.indexOf(p.id) >= 0
        const supportsQuota = p.id === 'cline'
        const supportsOnb = ONBOARDING_PROVIDERS.indexOf(p.id) >= 0
        // 0.3.4：账号行积分徽标 / 今日签到徽标（对齐 参考实现 账号行 .fmh_creditbadge）
        const creditCap = CHANNEL_CREDITS[p.id] || null
        const balState = balances[p.id] || null
        const balRows = balState && Array.isArray(balState.rows) ? balState.rows : []
        const balLoading = !!(balState && balState.loading)
        const statusRows = Array.isArray(creditStatus[p.id]) ? creditStatus[p.id] : []

        // 0.3.7：模型目录来源（对齐 参考实现 3.1.2）：Qoder 静态快照 / 官方实时目录的说明与「快照参考」标记。
        const catalog = detail.catalog && typeof detail.catalog === 'object' ? detail.catalog : null
        const catalogIsLive = !!(catalog && catalog.source === 'live')
        const qoderSnapshotFallback = ({ qoder: '2026-09-21', qodercn: '2026-09-27' })[p.id] || ''
        const catalogSnapshotDate = catalogIsLive
          ? ''
          : String((catalog && catalog.snapshotDate) || qoderSnapshotFallback || '')
        const catalogLiveTime = catalogIsLive && catalog.refreshedAt
          ? (() => { try { return new Date(catalog.refreshedAt).toLocaleString('zh-CN') } catch { return String(catalog.refreshedAt) } })()
          : ''
        const isQoderFamily = p.id === 'qoder' || p.id === 'qodercn'

        const renderModelRow = (m) => {
          const mid = m.id || m.modelId || ''
          const disabled = m.disabled === true
          const dead = m.dead === true
          const pr = parseModelPricing(m)
          const badgeLabel = modelPricingBadgeLabel(pr)
          const badgeTitle = modelPricingTitle(pr, catalogSnapshotDate)
          return h('div', { className: 'fmh_accrow', key: mid },
            h('span', {
              style: { fontWeight: 600, color: dead ? 'var(--fmh-label3)' : 'var(--fmh-label)', textDecoration: dead ? 'line-through' : undefined },
              title: pr.rawName && pr.rawName !== pr.baseName ? pr.rawName : mid,
            }, pr.baseName || mid),
            pr.hasMultiplier
              ? h(Badge, { tone: modelPricingTone(pr), title: badgeTitle }, badgeLabel)
              : (m.isFree === true
                  ? h(Badge, { tone: 'ok', title: badgeTitle }, '免费')
                  : h(Badge, { tone: 'muted', title: badgeTitle }, '倍率未知')),
            pr.snapshot
              ? h(Badge, { tone: 'muted', title: pr.snapshotNote ? `渠道静态快照：${pr.snapshotNote}` : '渠道静态目录快照，仅供参考' }, '快照参考')
              : null,
            dead ? h(Badge, { tone: 'muted' }, '已失效') : null,
            m.isFree === true && pr.hasMultiplier && !pr.isFree ? h(Badge, { tone: 'ok' }, '免费') : null,
            h('span', { className: 'fmh_id', style: { marginLeft: 'auto' } }, 'account/' + p.id + '/' + mid),
            dead
              ? h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === 'unde:' + p.id + ':' + mid, busy: busyKey === 'unde:' + p.id + ':' + mid, onClick: () => { void runAction('unde:' + p.id + ':' + mid, () => rpc('model.clearDead', { provider: p.id, modelId: mid }, 30000), `已恢复显示模型 ${mid}`) } }, '恢复显示')
              : h(Switch, {
                  checked: !disabled, disabled: !available,
                  onChange: (v) => { void runAction('model:' + p.id + ':' + mid, () => rpc('model.setDisabled', { provider: p.id, modelId: mid, disabled: !v }), v ? `已启用模型 ${mid}` : `已禁用模型 ${mid}`) },
                  label: mid + ' 开关',
                }))
        }

        const groups = [
          { key: 'free', label: '免费模型', items: models.filter(m => m && m.isFree === true) },
          { key: 'other', label: '其它模型', items: models.filter(m => !(m && m.isFree === true)) },
        ]

        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
          h('hr', { className: 'fmh_divider' }),
          h('div', { className: 'fmh_row between' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, `账号（${accounts.length}）`),
            detail.loading ? h('span', { className: 'fmh_note' }, '刷新中…') : null),
          accounts.length === 0
            ? h('div', { className: 'fmh_note' }, '还没有账号。点击「添加账号」，在弹出的浏览器窗口完成登录即可。')
            : accounts.map((acc, idx) => {
                const id = acc.id || acc.accountId || ''
                const nick = acc.nickname || acc.name || (id ? id.slice(0, 10) : '未命名账号')
                const on = acc.enabled !== false
                const exp = acc.expiresAt ? Number(acc.expiresAt) : 0
                const expPast = exp > 0 && exp <= Date.now()
                const expSoon = exp > Date.now() && exp - Date.now() < 24 * 3600 * 1000
                const onbSt = onb[id]
                const onbOpen = !!(onbSt && (onbSt.data || onbSt.loading || onbSt.error))
                const statusRow = statusRows.find(row => row && row.accountId === id)
                const todayInfo = statusRow && statusRow.status
                const todayCredit = todayInfo && todayInfo.todayCheckedIn === true && Number.isFinite(Number(todayInfo.todayCredit)) ? Number(todayInfo.todayCredit) : null
                const balRow = balRows.find(row => row && row.accountId === id)
                const balObj = balRow && balRow.balance && typeof balRow.balance === 'object' ? balRow.balance : null
                const balFinite = !!(balObj && Number.isFinite(Number(balObj.total)))
                const balErrorText = balState && balState.error ? '余额查询失败：' + balState.error : (balRow && balRow.error ? String(balRow.error) : '未返回余额数据')
                return h('div', { className: 'fmh_accitem', key: id || nick },
                  h('div', { className: 'fmh_accrow' },
                    accounts.length > 1 ? h(Btn, { mini: true, ghost: true, title: '上移账号', disabled: !available || busyKey === 'aorder:' + p.id || idx === 0, onClick: () => moveAccount(p.id, accounts, idx, -1) }, '↑') : null,
                    accounts.length > 1 ? h(Btn, { mini: true, ghost: true, title: '下移账号', disabled: !available || busyKey === 'aorder:' + p.id || idx === accounts.length - 1, onClick: () => moveAccount(p.id, accounts, idx, 1) }, '↓') : null,
                    h('span', { style: { fontWeight: 600, color: 'var(--fmh-label)' } }, nick),
                    h('span', { className: 'fmh_id' }, id),
                    h(Badge, { tone: on ? 'ok' : 'muted' }, on ? '启用' : '已停用'),
                    acc.refreshable ? h(Badge, { tone: 'muted' }, '可续期') : null,
                    expPast ? h(Badge, { tone: 'err' }, '已过期') : expSoon ? h(Badge, { tone: 'warn' }, '即将过期') : null,
                    todayCredit !== null ? h('span', { className: 'fmh_creditbadge today', title: '今日签到奖励' }, `今日已领 ${todayCredit}`) : null,
                    creditCap
                      ? (balLoading && !balRow
                          ? h('span', { className: 'fmh_note' }, '余额查询中…')
                          : balFinite || (balObj && creditCap.quota)
                            ? h('span', { className: 'fmh_creditbadge strong', title: creditPackagesTitle(balObj) || '点击「刷新余额」可重新查询' }, `${creditLabelOf(p.id)} ${creditBalanceReading(balRow, creditCap, showFullBalances)}`)
                            : (balState && balState.error) || balRow
                              ? h('span', { className: 'fmh_balanceerror inline' }, balErrorText)
                              : h('span', { className: 'fmh_note' }, '余额查询中…'))
                      : null,
                    h('span', { style: { marginLeft: 'auto' } },
                      h(Switch, {
                        checked: on,
                        disabled: !available || busyKey === 'acct:' + id,
                        onChange: (v) => { void runAction('acct:' + id, () => rpc('account.update', { accountId: id, patch: { enabled: v } }), v ? `已启用「${nick}」` : `已停用「${nick}」`) },
                        label: '账号启停',
                      })),
                    h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === 'ref:' + id, busy: busyKey === 'ref:' + id, onClick: () => { void runAction('ref:' + id, () => rpc('account.refresh', { accountId: id }, 60000), `已刷新「${nick}」`) } }, '刷新'),
                    h(Btn, {
                      mini: true, ghost: true, disabled: !available || busyKey === 'test:' + id, busy: busyKey === 'test:' + id,
                      onClick: () => {
                        void runAction('test:' + id, async () => {
                          const r = await rpc('account.test', { accountId: id }, 90000)
                          const ok = !r || r.ok !== false
                          const detailMsg = ok ? `「${nick}」测试通过` + (r && r.modelId ? `（${r.modelId}）` : '') : `「${nick}」测试失败：${(r && (r.error || r.message)) || '未知错误'}`
                          showToast(detailMsg.slice(0, 180), ok ? 'ok' : 'err')
                          return r
                        }, null)
                      },
                    }, '测试'),
                    h(Btn, {
                      mini: true, ghost: true, disabled: !available || busyKey === 'reset:' + id, busy: busyKey === 'reset:' + id,
                      title: '清除该账号的限流标记',
                      onClick: () => { void runAction('reset:' + id, () => rpc('account.reset', { accountId: id }, 60000), (r) => `已重置「${nick}」限流标记 ${Number(r && r.clearedCount) || 0} 项`) },
                    }, '重置限流'),
                    h(Btn, {
                      mini: true, ghost: true, disabled: !available || busyKey === 'retest:' + id, busy: busyKey === 'retest:' + id,
                      title: '重新测试该账号下仍受限的模型并清除恢复正常的限流标记',
                      onClick: () => {
                        void runAction('retest:' + id, () => rpc('account.retest', { accountId: id }, 180000), (r) => {
                          const first = r && Array.isArray(r.accounts) ? r.accounts[0] : null
                          const still = first && Array.isArray(first.stillLimited) ? first.stillLimited.length : 0
                          const cleared = Number(r && r.clearedCount) || 0
                          return `「${nick}」重测完成：清除 ${cleared} 项` + (still > 0 ? `，仍受限 ${still} 项` : '')
                        })
                      },
                    }, '重测限流'),
                    supportsOnb ? h(Btn, {
                      mini: true, ghost: true, disabled: !available || (!onbSt && false),
                      onClick: () => {
                        if (onbOpen) setOnb(prev => { const next = { ...prev }; delete next[id]; return next })
                        else void loadOnb(p.id, id)
                      },
                    }, onbOpen ? '收起新手任务' : '新手任务') : null,
                    supportsQuota ? h(Btn, {
                      mini: true, ghost: true, disabled: !available || !!(pb.reqLog && pb.reqLog.loading),
                      onClick: () => { void loadBlock(p.id, 'reqLog', 'cline.requestLog', { provider: 'cline', accountId: id, limit: 20 }, 30000, { accountId: id }) },
                    }, '请求记录') : null,
                    h(Btn, {
                      mini: true, ghost: true, disabled: !available || busyKey === 'del:' + id,
                      onClick: () => {
                        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(`确认删除账号「${nick}」？该账号的登录凭据会一并移除。`)) return
                        void runAction('del:' + id, () => rpc('account.delete', { accountId: id }), `已删除「${nick}」`)
                      },
                    }, '删除')),
                  onbOpen ? renderOnbBlock(p, id, nick) : null)
              }),
          // 签到 / 余额 / 徽标 / Cline 额度 工具行
          h('div', { className: 'fmh_row' },
            supportsCheckinStatus ? h(Btn, {
              mini: true, ghost: true, disabled: !available || !!(pb.status && pb.status.loading), busy: !!(pb.status && pb.status.loading),
              onClick: () => { void loadBlock(p.id, 'status', 'credits.status', { provider: p.id }, 30000) },
            }, '签到状态') : null,
            supportsBalances ? h(Btn, {
              mini: true, ghost: true, disabled: !available || !!(pb.balances && pb.balances.loading), busy: !!(pb.balances && pb.balances.loading),
              onClick: () => { void loadBlock(p.id, 'balances', 'credits.balances', { provider: p.id, force: true }, 60000) },
            }, '查询积分余额') : null,
            creditCap ? h(Btn, {
              mini: true, ghost: true, disabled: !available || balLoading, busy: balLoading,
              title: '重新查询该渠道各账号的实时积分 / 余额（credits.balances）',
              onClick: () => { const t = loadBalances(p.id, true); void loadCreditStatus(p.id); void t },
            }, '刷新余额') : null,
            supportsBalances ? h(Btn, {
              mini: true, ghost: true, disabled: !available || !!(pb.badge && pb.badge.loading), busy: !!(pb.badge && pb.badge.loading),
              onClick: () => { void loadBlock(p.id, 'badge', 'usage.badge', { provider: p.id, force: true }, 60000) },
            }, '用量徽标') : null,
            supportsQuota ? h(Btn, {
              mini: true, ghost: true, disabled: !available || !!(pb.quota && pb.quota.loading), busy: !!(pb.quota && pb.quota.loading),
              onClick: () => { void loadBlock(p.id, 'quota', 'cline.quota', { provider: 'cline' }, 60000) },
            }, 'Cline 订阅额度') : null),
          renderInfoBlock(p.id, 'status', `${pname} 签到状态`),
          renderInfoBlock(p.id, 'balances', `${pname} 积分余额`),
          renderInfoBlock(p.id, 'badge', `${pname} 用量徽标`),
          supportsQuota ? renderQuotaBlock(p.id) : null,
          supportsQuota ? renderReqLogBlock(p.id) : null,
          h('hr', { className: 'fmh_divider' }),
          h('div', { className: 'fmh_row between' },
            h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, `模型（${models.length || modelsTotal}）`),
            catalogIsLive ? h('span', { className: 'fmh_note' }, '实时目录') : catalogSnapshotDate ? h('span', { className: 'fmh_note' }, `目录快照 ${catalogSnapshotDate}`) : null),
          models.length === 0
            ? h('div', { className: 'fmh_note' }, '宿主暂未返回模型清单。')
            : h(Fragment, null,
                catalogSnapshotDate ? h('p', { className: 'fmh_note', role: 'status', 'data-model-catalog': 'static-snapshot', style: { margin: 0 } },
                  `模型来源：静态目录快照（${catalogSnapshotDate}）。模型、倍率及免费状态可能已过期，仅供参考，不代表当前价格或实际扣费。`) : null,
                catalogIsLive ? h('p', { className: 'fmh_note', role: 'status', 'data-model-catalog': 'live', style: { margin: 0 } },
                  `模型来源：官方实时目录（${catalogLiveTime} 拉取）。模型与倍率仅代表该次目录下发时刻，仅供参考，不代表当前价格或实际扣费。`) : null,
                isQoderFamily && catalogSnapshotDate ? h('p', { className: 'fmh_note', role: 'status', style: { margin: 0 } },
                  '远端目录刷新暂不可用：尚无已验证且获授权的目录请求契约。刷新账号、余额或签到不会更新此快照。请在 Qoder 官方客户端核对当前模型和价格。') : null,
                isQoderFamily && catalogIsLive ? h('p', { className: 'fmh_note', role: 'status', 'data-model-catalog': 'live', style: { margin: 0 } },
                  '目录已通过官方 models.list 实时接口刷新；重新打开模型页会按需更新。') : null,
                h('p', { className: 'fmh_note', style: { margin: 0 }, 'data-model-pricing': 'official' },
                  '模型列表按官方倍率从低到高排列（x1 为基准，xN 越小越便宜）；「倍率未知」表示该渠道未下发该模型的倍率，可在渠道官方客户端核对。'),
                h('div', { className: 'fmh_row' },
                  h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === 'mallon:' + p.id, busy: busyKey === 'mallon:' + p.id, title: '启用该渠道全部模型（清空禁用黑名单）', onClick: () => { void runAction('mallon:' + p.id, () => rpc('model.setAllDisabled', { provider: p.id, disabled: false }, 30000), `已启用「${pname}」全部模型`) } }, '全部启用'),
                  h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === 'malloff:' + p.id, busy: busyKey === 'malloff:' + p.id, title: '关闭该渠道当前目录中的全部模型', onClick: () => { void runAction('malloff:' + p.id, () => rpc('model.setAllDisabled', { provider: p.id, disabled: true }, 30000), `已关闭「${pname}」全部模型`) } }, '全部关闭'),
                  (() => {
                    const freeIds = models.filter(m => m && m.isFree === true && m.dead !== true).map(m => m.id || m.modelId || '').filter(Boolean)
                    const paidIds = models.filter(m => m && m.isFree === false && m.dead !== true).map(m => m.id || m.modelId || '').filter(Boolean)
                    if (!freeIds.length && !paidIds.length) return null
                    return h(Btn, {
                      mini: true, ghost: true, disabled: !available || busyKey === 'freeonly:' + p.id, busy: busyKey === 'freeonly:' + p.id,
                      title: '开启免费模型，关闭收费模型（只保留免费额度模型可见）',
                      onClick: () => {
                        void runAction('freeonly:' + p.id, async () => {
                          if (paidIds.length) await rpc('model.setDisabledMany', { provider: p.id, modelIds: paidIds, disabled: true }, 30000)
                          if (freeIds.length) await rpc('model.setDisabledMany', { provider: p.id, modelIds: freeIds, disabled: false }, 30000)
                          return { free: freeIds.length, paid: paidIds.length }
                        }, (r) => `已开启 ${Number(r && r.free) || 0} 个免费模型，关闭 ${Number(r && r.paid) || 0} 个收费模型`)
                      },
                    }, '开启免费，关闭收费')
                  })(),
                  h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === 'clear:' + p.id, busy: busyKey === 'clear:' + p.id, title: '清空该渠道的失效模型记录', onClick: () => { void runAction('clear:' + p.id, () => rpc('model.clearDead', { provider: p.id }, 30000), (r) => `已恢复失效模型（剩余失效 ${Array.isArray(r && r.deadModels) ? r.deadModels.length : 0} 个）`) } }, '恢复全部失效')),
                h('div', { className: 'fmh_accmodels' },
                  groups.map(g => {
                    if (!g.items.length) return null
                    const aliveIds = g.items.filter(m => !(m && m.dead === true)).map(m => (m.id || m.modelId || '')).filter(Boolean)
                    const offCount = g.items.filter(m => m && m.disabled === true && m.dead !== true).length
                    const ordered = sortModelsByMultiplier(g.items)
                    return h(Fragment, { key: g.key },
                      h('div', { className: 'fmh_row', style: { padding: '2px 2px 0' } },
                        h('span', { className: 'fmh_note', style: { fontWeight: 600 } }, `${g.label}（${g.items.length}）` + (offCount ? ` · 已关 ${offCount}` : '')),
                        aliveIds.length ? h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === `grp:${p.id}:${g.key}:on`, busy: busyKey === `grp:${p.id}:${g.key}:on`, onClick: () => { void runAction(`grp:${p.id}:${g.key}:on`, () => rpc('model.setDisabledMany', { provider: p.id, modelIds: aliveIds, disabled: false }, 30000), `已启用 ${aliveIds.length} 个${g.label}`) } }, '全开') : null,
                        aliveIds.length ? h(Btn, { mini: true, ghost: true, disabled: !available || busyKey === `grp:${p.id}:${g.key}:off`, busy: busyKey === `grp:${p.id}:${g.key}:off`, onClick: () => { void runAction(`grp:${p.id}:${g.key}:off`, () => rpc('model.setDisabledMany', { provider: p.id, modelIds: aliveIds, disabled: true }, 30000), `已关闭 ${aliveIds.length} 个${g.label}`) } }, '全关') : null),
                      ordered.map(m => renderModelRow(m)))
                  }))))
      }

      const renderProvider = (p, idx) => {
        const st = (ps && ps[p.id]) ? ps[p.id] : null
        const meta = channelDisplay(p)
        const accent = meta.accent || 'var(--fmh-brand)'
        const total = Math.max((st && st.accounts && Number(st.accounts.total)) || 0, Number(p.accounts) || 0)
        const enabledAccounts = Math.max((st && st.accounts && Number(st.accounts.enabled)) || 0, Number(p.enabledAccounts) || 0)
        const pendingAcc = (st && st.accounts && Number(st.accounts.pending)) || 0
        const closed = !!(st && st.closed)
        const modelsTotal = (st && st.models && Number(st.models.total)) || Number(p.models) || 0
        const modelsDisabled = (st && st.models && Number(st.models.disabled)) || 0
        const hasAccounts = total > 0
        const open = openId === p.id
        const detail = details[p.id] || null
        const myLogin = (login && login.provider === p.id) ? login : null
        const adding = loginBusy === p.id
        const pname = meta.name
        const chanState = providerStateOf(p)
        const stateText = chanState === 'loading' ? '读取中' : chanState === 'closed' ? '已关闭' : chanState === 'connected' ? '已连接' : '未连接'
        const logo = CHANNEL_ICONS[p.id]
        // 0.3.4：卡片积分汇总（对齐 参考实现 卡片 .fmh_creditsummary）+ 余额查询状态
        const creditCap = CHANNEL_CREDITS[p.id] || null
        const balState = balances[p.id] || null
        const balRows = balState && Array.isArray(balState.rows) ? balState.rows : null
        const balKnownRows = balRows ? balRows.filter(row => {
          if (!row || !row.balance || typeof row.balance !== 'object') return false
          return creditCap && creditCap.quota ? Array.isArray(row.balance.packages) && row.balance.packages.length > 0 : Number.isFinite(Number(row.balance.total))
        }) : []
        const balFailures = balRows ? balRows.length - balKnownRows.length : 0
        const balTotal = creditRowsTotal(balRows || [])
        const balLoadingCard = !!(balState && balState.loading)
        const balSummary = !creditCap
          ? ''
          : creditCap.quota
            ? (balRows ? (balKnownRows.length ? `已查询 ${balKnownRows.length} 个账号` : '—') : '…')
            : (balRows ? (balKnownRows.length ? creditBalanceText(balTotal, creditCap, showFullBalances) : '—') : '…')
        return h('article', {
          className: 'fmh_chan' + (closed ? ' off' : '') + (open ? ' open' : ''),
          key: p.id,
          'data-state': chanState,
          'data-channel': p.id,
          style: { '--chan-accent': accent },
        },
          h('div', { className: 'fmh_chanhead' },
            h('span', { className: 'fmh_chanlogo', 'aria-hidden': 'true' },
              logo !== undefined && logo !== null ? h('img', { src: logo, alt: '' }) : pname.slice(0, 2).toUpperCase()),
            h('span', { className: 'fmh_chanid' },
              h('b', null, pname),
              meta.org ? h('span', null, meta.org) : null),
            h('span', { className: 'fmh_chanstate' },
              h('span', { className: 'fmh_dot' + (chanState === 'connected' ? ' ok' : chanState === 'closed' ? ' err' : chanState === 'loading' ? ' warn' : '') }),
              stateText),
            h(Switch, {
              checked: !closed,
              noLabel: true,
              disabled: !available || busyKey === 'provider:' + p.id,
              onChange: (v) => { void runAction('provider:' + p.id, () => rpc('provider.setEnabled', { provider: p.id, enabled: v }), v ? `已启用「${pname}」` : `已停用「${pname}」`) },
              label: pname + ' 渠道开关',
            })),
          meta.note ? h('p', { className: 'fmh_note' }, meta.note) : null,
          h('div', { className: 'fmh_chanmeta' },
            h('span', null, '账号 ', h('b', null, `${enabledAccounts}/${total}`), ' 启用'),
            h('span', null, '模型 ', h('b', null, modelsTotal === 0 ? '—' : `${modelsTotal - modelsDisabled}/${modelsTotal}`)),
            pendingAcc > 0 ? h('span', null, `待完成登录 ${pendingAcc}`) : null,
            creditCap ? h('span', { className: 'fmh_creditsummary' },
              h('span', { className: 'fmh_credittotal' }, `${creditLabelOf(p.id)} `, h('b', null, balSummary)),
              !creditCap.quota ? h('button', {
                type: 'button', className: 'fmh_minibtn', disabled: !available,
                'aria-pressed': showFullBalances ? 'true' : 'false',
                title: showFullBalances ? '恢复简短显示（K / M 缩写）' : '显示完整余额（精确数字）',
                onClick: toggleFullBalances,
              }, showFullBalances ? '简短显示' : '显示完整余额') : null) : null),
          balState && balState.error
            ? h('div', { className: 'fmh_balanceerror', role: 'alert' },
                h('span', null, '余额查询失败：' + balState.error),
                h(Btn, { mini: true, ghost: true, disabled: !available || balLoadingCard, busy: balLoadingCard, onClick: () => { void loadBalances(p.id, true) } }, '重试'))
            : (balFailures > 0 ? h('div', { className: 'fmh_balanceerror', role: 'status' }, `${balFailures} 个账号未能查询余额，请展开账号查看原因并重试。`) : null),
          myLogin
            ? h('div', { className: 'fmh_loginbox' },
                myLogin.phase === 'creating'
                  ? h('span', null, '正在创建登录会话…')
                  : myLogin.phase === 'waiting'
                    ? h(Fragment, null,
                        h('b', null, '等待浏览器完成登录…'),
                        h('span', { className: 'fmh_note' }, '已在新窗口打开登录页；若没有弹出窗口，请点「打开登录页」或复制链接。登录完成后会自动刷新账号列表。'),
                        h('div', { className: 'fmh_url', style: { wordBreak: 'break-all' } }, myLogin.url),
                        h('div', { className: 'fmh_row' },
                          h(CopyButton, { text: myLogin.url }),
                          h('a', { className: 'fmh_btn mini ghost', href: myLogin.url, target: '_blank', rel: 'noreferrer noopener' }, '打开登录页')),
                        p.id === 'gemini'
                          ? h('div', null,
                              h(Field, { label: '登录完成后浏览器地址栏里的回调链接（含 code）' },
                                h('input', { className: 'fmh_input', value: manualUrl, placeholder: 'https://...code=...', onChange: e => setManualUrl(e.target.value) })),
                              h('div', { className: 'fmh_row' },
                                h(Btn, { mini: true, primary: true, onClick: () => { void submitManualLogin() } }, '提交回调链接')))
                          : null,
                        p.id === 'loomy'
                          ? h('div', { className: 'fmh_infoblock' },
                              h('div', { className: 'fmh_row' },
                                h(Btn, { mini: true, ghost: true, onClick: () => setSmsMode(v => !v) }, smsMode ? '收起短信验证码登录' : '改用短信验证码登录'),
                                smsMode ? h('span', { className: 'fmh_note' }, '用手机短信里的验证码直接完成登录，无需等待浏览器回调') : null),
                              smsMode
                                ? h('div', { className: 'fmh_row' },
                                    h('input', { className: 'fmh_input', style: { maxWidth: '190px' }, placeholder: '手机号（11 位）', value: smsPhone, onChange: e => setSmsPhone(e.target.value) }),
                                    h(Btn, { mini: true, disabled: !available || smsBusy === 'send', busy: smsBusy === 'send', onClick: () => { void sendSmsCode() } }, smsSent ? '重新发送验证码' : '发送验证码'))
                                : null,
                              smsMode && smsSent
                                ? h('div', { className: 'fmh_row' },
                                    h('input', { className: 'fmh_input', style: { maxWidth: '150px' }, placeholder: '短信验证码', value: smsCode, onChange: e => setSmsCode(e.target.value) }),
                                    h(Btn, { mini: true, primary: true, disabled: !available || smsBusy === 'submit', busy: smsBusy === 'submit', onClick: () => { void submitSmsCode() } }, '提交验证码'))
                                : null)
                          : null)
                    : h(Fragment, null,
                        h('b', null, '登录失败'),
                        h('span', { style: { color: 'var(--fmh-error)' } }, myLogin.error || '未知错误')),
                h('div', { className: 'fmh_row' },
                  h(Btn, { mini: true, ghost: true, busy: adding, onClick: () => { void beginLogin(p.id) } }, adding ? '等待登录…' : '重新发起登录'),
                  myLogin.phase !== 'creating' ? h(Btn, { mini: true, ghost: true, onClick: cancelLogin }, '取消登录') : null))
            : null,
          p.id === 'zcode'
            ? h('div', { className: 'fmh_seg', role: 'group', 'aria-label': 'ZCode 登录站点' },
                h('button', { type: 'button', disabled: !available, 'aria-pressed': zcodeChoice === 'bigmodel' ? 'true' : 'false', onClick: () => setZcodeChoice('bigmodel') }, 'bigmodel（智谱开放平台）'),
                h('button', { type: 'button', disabled: !available, 'aria-pressed': zcodeChoice === 'zai' ? 'true' : 'false', onClick: () => setZcodeChoice('zai') }, 'zai（Z.ai 国际版）'))
            : null,
          h('div', { className: 'fmh_chanacts' },
            h(Btn, { mini: true, primary: true, busy: adding, disabled: !available || (!!loginBusy && !adding), onClick: () => { void beginLogin(p.id) } }, adding ? '等待登录…' : '添加账号'),
            h(Btn, { mini: true, onClick: () => toggleOpen(p.id) }, open ? '收起账号 / 模型' : '账号 / 模型'),
            h(Btn, {
              mini: true, ghost: true, disabled: !available || !hasAccounts || busyKey === 'claim:' + p.id, busy: busyKey === 'claim:' + p.id,
              title: '一键领取该渠道每日积分（credits.claimAll），完成后自动刷新余额',
              onClick: () => {
                void runAction('claim:' + p.id, async () => {
                  const r = await rpc('credits.claimAll', { provider: p.id }, 180000)
                  await Promise.all([loadBalances(p.id, true), loadCreditStatus(p.id)])
                  return r
                }, summarizeClaim)
              },
            }, busyKey === 'claim:' + p.id ? '领取中…' : '领取每日积分'),
            orderedProviders.length > 1
              ? h('span', { className: 'fmh_chanacts-right' },
                  h(Btn, { mini: true, ghost: true, title: '上移渠道', disabled: !available || busyKey === 'porder' || idx === 0, onClick: () => moveProvider(idx, -1) }, '↑'),
                  h(Btn, { mini: true, ghost: true, title: '下移渠道', disabled: !available || busyKey === 'porder' || idx === orderedProviders.length - 1, onClick: () => moveProvider(idx, 1) }, '↓'))
              : null),
          h('div', { className: 'fmh_chanacts fmh_chansubacts' },
            h(Btn, {
              mini: true, ghost: true, disabled: !available || !hasAccounts || busyKey === 'resetall:' + p.id, busy: busyKey === 'resetall:' + p.id,
              title: '清除该渠道全部账号的限流标记',
              onClick: () => { void runAction('resetall:' + p.id, () => rpc('account.resetAll', { provider: p.id }, 60000), (r) => `已清除「${pname}」限流标记 ${Number(r && r.clearedCount) || 0} 项（涉及 ${Number(r && r.accountCount) || 0} 个账号）`) },
            }, '全部重置限流'),
            h(Btn, {
              mini: true, ghost: true, disabled: !available || !hasAccounts || busyKey === 'retestall:' + p.id, busy: busyKey === 'retestall:' + p.id,
              title: '重新测试该渠道全部账号（含停用账号）仍受限的模型',
              onClick: () => { void runAction('retestall:' + p.id, () => rpc('account.retestAll', { provider: p.id }, 180000), summarizeRetest) },
            }, '重测全部'),
            p.id === 'trae'
              ? h(Switch, {
                  checked: !!(maxCtxState && maxCtxState.on),
                  disabled: !available || !maxCtxState || !!maxCtxState.error || !!maxCtxState.overriddenByEnv || busyKey === 'maxctx',
                  onChange: (v) => {
                    void runAction('maxctx', async () => {
                      const r = await rpc('model.setMaxContext', { provider: 'trae', on: v }, 15000)
                      setMaxCtxState({ on: !!(r && r.on), overriddenByEnv: !!(r && r.overriddenByEnv) })
                      return r
                    }, v ? '已开启 TRAE 超长上下文' : '已关闭 TRAE 超长上下文', { noReload: true })
                  },
                  label: 'TRAE 超长上下文（maxContext）',
                })
              : null,
            p.id === 'trae' && maxCtxState && maxCtxState.overriddenByEnv ? h('span', { className: 'fmh_note' }, '已被环境变量 DSH_TRAE_MAX_MODE 覆盖（只读）') : null,
            p.id === 'trae' && maxCtxState && maxCtxState.error ? h('span', { className: 'fmh_note', style: { color: 'var(--fmh-error)' } }, 'TRAE 上下文读取失败：' + maxCtxState.error) : null,
            p.id === 'loomy'
              ? h(Switch, {
                  checked: !!(lockState && lockState.locked),
                  disabled: !available || !lockState || !!lockState.error || busyKey === 'plock',
                  onChange: (v) => {
                    void runAction('plock', async () => {
                      const r = await rpc('credits.permanentLock', { provider: 'loomy', locked: v }, 15000)
                      setLockState({ locked: !!(r && r.locked) })
                      return r
                    }, v ? '已开启 Loomy 永久锁' : '已关闭 Loomy 永久锁', { noReload: true })
                  },
                  label: 'Loomy 永久锁',
                })
              : null,
            p.id === 'loomy' && lockState && lockState.error ? h('span', { className: 'fmh_note', style: { color: 'var(--fmh-error)' } }, 'Loomy 永久锁读取失败：' + lockState.error) : null),
          open ? h('div', { className: 'fmh_chandetail' }, renderDetail(p, detail, modelsTotal)) : null)
      }
      const EXT_CHARGE_LABEL = {
        modelscope: '魔粒计费',
        cloudflare: '免费额度内',
        meoo: '积分计费',
        workbuddy: '积分计费',
        lingxi: '智点计费',
        kemeng: '体验额度',
        xiaohuanxiong: '积分计费',
        doubao: '额度计费',
      }

      const extQuotaText = (q, unit, full, daily, allowNote) => {
        if (!q || typeof q !== 'object') return ''
        const u = unit ? ' ' + unit : ''
        const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v)
        const rem = num(q.remaining)
        const tot = num(q.total)
        if (q.unlimited === true) return '不限量'
        if (q.exhausted === true) return '已用尽' + (num(q.remainingPercent) !== null ? `（剩余 ${Math.round(num(q.remainingPercent))}%）` : '')
        if (rem !== null) {
          const remText = full ? String(Math.round(rem * 100) / 100) : creditKilo(rem)
          let text = `${remText}${u}`
          if (num(q.expiringSoon) !== null && Number(q.expiringSoon) > 0) {
            text += ` · ${full ? String(Math.round(Number(q.expiringSoon) * 100) / 100) : creditKilo(q.expiringSoon)} 将到期`
          }
          if (tot !== null && tot > 0 && rem !== tot) text += ` / ${full ? String(tot) : creditKilo(tot)}`
          return text
        }
        const pct = num(q.remainingPercent)
        if (pct !== null) return `剩余 ${Math.round(pct)}%${u}`
        if (tot !== null) return `${full ? String(tot) : creditKilo(tot)}${u}${daily ? ' / 日' : ''}`
        if (allowNote && q.note) return String(q.note)
        return ''
      }

      const renderExtProvider = (p) => {
        const accent = p.accent || 'var(--fmh-brand)'
        const state = p.state || 'unconfigured'
        const chanState = extStateKind(p)
        const accounts = Array.isArray(p.accounts) ? p.accounts : []
        const models = Array.isArray(p.models) ? p.models : []
        const hasAccounts = accounts.length > 0
        const open = extOpen === p.id
        const logo = EXTENDED_ICONS[p.id]
        const quotaText = extQuotaText(p.quota, p.quotaUnit, showFullBalances, p.id === 'cloudflare', false) || '—'
        const lastCheck = p.lastCheckIn && p.lastCheckIn.at ? p.lastCheckIn : null
        const result = extResults[p.id] || null
        const myLogin = extLogin && extLogin.provider === p.id ? extLogin : null
        const adding = extLoginBusy === p.id
        const fields = Array.isArray(p.configFields) ? p.configFields : []
        const formValues = extForms[p.id] || {}
        const formOpen = extFormOpen === p.id
        const refreshBusy = busyKey === 'ext-refresh:' + p.id
        const claimBusy = busyKey === 'ext-claim:' + p.id
        const stateText = state === 'ready' ? '已连接' : state === 'error' ? '连接异常' : state === 'expired' ? '登录过期' : state === 'disabled' ? '已关闭' : state === 'unconfigured' ? '未连接' : '读取中'
        const dotClass = chanState === 'connected' ? (state === 'error' ? ' err' : ' ok') : chanState === 'closed' ? '' : ' warn'
        const enabledAccounts = accounts.filter(a => a && a.enabled !== false).length
        const usableAccounts = accounts.filter(a => a && a.enabled !== false && a.state !== 'expired' && a.state !== 'signed-out')
        const quotaSummaryLabel = usableAccounts.length > 1 ? `总${p.quotaUnit || '余额'}` : '余额'
        const loginPhrase = p.id === 'meoo'
          ? '请点「打开登录页」在浏览器里登录 meoo.com；登录完成后本页会自动检测到账号。'
          : p.id === 'kemeng'
            ? '请在新窗口登录可萌控制台（没弹出就点「打开登录页」）；登录完成后本页会自动检测到账号。'
            : '已尝试在新窗口打开登录页；若没有弹出，请点「打开登录页」或复制链接。登录完成后会自动刷新账号列表。'
        const manualClaim = p.claimMode === 'manual'
        return h('article', {
          className: 'fmh_chan' + (state === 'disabled' ? ' off' : '') + (open ? ' open' : ''),
          key: p.id,
          'data-state': chanState,
          'data-channel': p.id,
          'data-extended': 'true',
          style: { '--chan-accent': accent },
        },
          h('div', { className: 'fmh_chanhead' },
            h('span', { className: 'fmh_chanlogo', 'aria-hidden': 'true' },
              logo ? h('img', { src: logo, alt: '' }) : String(p.name || p.id).slice(0, 2).toUpperCase()),
            h('span', { className: 'fmh_chanid' },
              h('b', null, p.name || p.id),
              p.org ? h('span', null, p.org) : null),
            h('span', { className: 'fmh_chanstate' },
              h('span', { className: 'fmh_dot' + dotClass }),
              stateText),
            h(Switch, {
              checked: p.enabled !== false,
              noLabel: true,
              disabled: busyKey === 'ext-prov:' + p.id,
              onChange: (v) => extToggleProvider(p, v),
              label: (p.name || p.id) + ' 渠道开关',
            })),
          p.note ? h('p', { className: 'fmh_note' }, p.note) : null,
          h('div', { className: 'fmh_chanmeta' },
            h('span', null, '账号 ', h('b', null, `${enabledAccounts}/${accounts.length}`), ' 启用'),
            h('span', null, '模型 ', h('b', null, p.id === 'kemeng' ? '仅签到' : (models.length ? String(models.length) : '—'))),
            h('span', { className: 'fmh_creditsummary' },
              h('span', { className: 'fmh_credittotal' }, quotaSummaryLabel + ' ', h('b', null, quotaText)))),
          p.lastError ? h('div', { className: 'fmh_balanceerror', role: 'alert' },
            h('span', null, '刷新失败：' + String(p.lastError).slice(0, 160)),
            h(Btn, { mini: true, ghost: true, busy: refreshBusy, onClick: () => extRefreshProvider(p) }, '重试')) : null,
          myLogin
            ? h('div', { className: 'fmh_loginbox' },
                myLogin.phase === 'creating'
                  ? h('span', null, '正在创建登录会话…')
                  : myLogin.phase === 'waiting'
                    ? h(Fragment, null,
                        h('b', null, p.id === 'meoo' || p.id === 'kemeng' ? '等待完成网页登录…' : '等待浏览器完成登录…'),
                        h('span', { className: 'fmh_note' }, loginPhrase),
                        myLogin.url ? h('div', { className: 'fmh_url', style: { wordBreak: 'break-all' } }, myLogin.url) : null,
                        h('div', { className: 'fmh_row' },
                          myLogin.url ? h(CopyButton, { text: myLogin.url, label: '复制链接' }) : null,
                          myLogin.url ? h('a', { className: 'fmh_btn mini ghost', href: myLogin.url, target: '_blank', rel: 'noreferrer noopener' }, '打开登录页') : null),
                        h('div', { className: 'fmh_row' },
                          h(Btn, { mini: true, ghost: true, onClick: extCancelLogin }, '取消登录')))
                    : h(Fragment, null,
                        h('b', null, '登录失败'),
                        h('span', { style: { color: 'var(--fmh-error)' } }, myLogin.error || '未知错误'),
                        h('div', { className: 'fmh_row' },
                          h(Btn, { mini: true, ghost: true, busy: adding, onClick: () => { void extStartLogin(p.id, p.name) } }, adding ? '等待登录…' : '重新发起登录'),
                          h(Btn, { mini: true, ghost: true, onClick: extCancelLogin }, '取消登录'))))
            : null,
          formOpen
            ? h('div', { className: 'fmh_loginbox' },
                h('b', null, p.id === 'meoo' ? '使用秒悟 API Key 连接' : '配置 / 更新凭据'),
                fields.map(f => h(Field, { key: f.key, label: f.label, hint: f.required === false ? '可选；已有账号时留空即可，改填新值会覆盖' : '' },
                  h('input', {
                    className: 'fmh_input',
                    type: f.secret ? 'password' : 'text',
                    autoComplete: 'off',
                    spellCheck: false,
                    value: formValues[f.key] || '',
                    placeholder: f.placeholder || '',
                    onChange: e => {
                      const v = (e && e.target && e.target.value) || ''
                      setExtForms(prev => ({ ...prev, [p.id]: { ...(prev[p.id] || {}), [f.key]: v } }))
                    },
                  }))),
                p.helpText ? h('span', { className: 'fmh_note' }, p.helpText) : null,
                p.helpUrl ? h('div', { className: 'fmh_row' },
                  h('a', { className: 'fmh_btn mini ghost', href: p.helpUrl, target: '_blank', rel: 'noreferrer noopener' }, '打开获取页面')) : null,
                h('div', { className: 'fmh_row' },
                  h(Btn, { mini: true, primary: true, busy: busyKey === 'ext-cred:' + p.id, onClick: () => { void extSubmitCred(p) } }, busyKey === 'ext-cred:' + p.id ? '验证中…' : '验证并保存'),
                  h(Btn, { mini: true, ghost: true, onClick: () => setExtFormOpen('') }, '取消')))
            : null,
          h('div', { className: 'fmh_chanacts' },
            p.loginKind ? h(Btn, {
              mini: true, primary: true, disabled: !!extLoginBusy && !adding, busy: adding,
              onClick: () => { void extStartLogin(p.id, p.name) },
            }, adding ? '等待登录…' : (hasAccounts ? '添加账号' : '登录账号')) : null,
            fields.length > 0 ? h(Btn, {
              mini: true, primary: !p.loginKind, ghost: !!p.loginKind,
              onClick: () => setExtFormOpen(prev => prev === p.id ? '' : p.id),
            }, formOpen ? '收起 API Key' : (hasAccounts ? '修改 API Key' : '配置 API Key')) : null,
            p.claim && !manualClaim ? h(Btn, {
              mini: true, ghost: true, disabled: !hasAccounts, busy: claimBusy,
              title: p.id === 'meoo' ? '一键签到：打开 meoo.com 触发每日登录赠送，并自动轮询到账（已到账时直接提示今日已签到）' : (p.claimMode === 'check' ? '检查今天的登录赠送是否到账（不会代替你登录）' : '调用官方每日签到 / 领取接口'),
              onClick: () => extClaim(p),
            }, claimBusy ? '处理中…' : '一键签到') : null,
            manualClaim && p.actionUrl ? h('a', {
              className: 'fmh_btn mini primary',
              href: p.actionUrl, target: '_blank', rel: 'noreferrer noopener',
              title: '打开可萌个人中心手动签到（Cloudflare 人机验证需在网页完成），完成后回本页点「刷新」',
            }, p.actionLabel || '打开网页签到') : null,
            p.actionUrl && !manualClaim ? h('a', {
              className: 'fmh_btn mini ghost',
              href: p.actionUrl, target: '_blank', rel: 'noreferrer noopener',
              title: p.actionLabel || '打开官方页面',
            }, p.claim ? '官网' : (p.actionLabel || '打开官网')) : null,
            h(Btn, { mini: true, ghost: true, busy: refreshBusy, disabled: refreshBusy, onClick: () => extRefreshProvider(p) }, refreshBusy ? '刷新中…' : '刷新'),
            h(Btn, { mini: true, onClick: () => setExtOpen(prev => prev === p.id ? '' : p.id) }, open ? '收起账号 / 模型' : '账号 / 模型')),
          open
            ? h('div', { className: 'fmh_chandetail' },
                h('div', { className: 'fmh_row between' },
                  h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, '账号'),
                  h(Btn, { mini: true, ghost: true, busy: refreshBusy, disabled: refreshBusy, onClick: () => extRefreshProvider(p) }, '刷新余额与账号')),
                p.dailyNote ? h('p', { className: 'fmh_note', style: { margin: 0 } }, p.dailyNote) : null,
                result
                  ? h('div', { className: 'fmh_infoblock' },
                      h('div', { className: 'fmh_row between' },
                        h('b', null, p.claimMode === 'check' ? '本次检查结果' : (p.claimMode === 'manual' ? '签到说明' : '本次领取结果')),
                        h(Btn, { mini: true, ghost: true, onClick: () => setExtResults(prev => { const next = { ...prev }; delete next[p.id]; return next }) }, '收起')),
                      result.unavailable && !(Array.isArray(result.results) && result.results.length)
                        ? h('span', { className: 'fmh_note' }, String(result.detail || '当前暂不可领取')) : null,
                      result.supported !== false && (Array.isArray(result.results) && result.results.length)
                        ? h(Fragment, null,
                            h('span', { className: 'fmh_note' }, `新领 ${Number(result.claimed) || 0} · 已签/不可领 ${Number(result.already) || 0} · 失败 ${Number(result.failed) || 0}` + (Number(result.credit) > 0 ? ` · +${result.credit} ${p.quotaUnit || ''}` : '')),
                            result.results.map((it, i) => h('div', { className: 'fmh_accrow', key: (it && it.accountId) || i },
                              h('span', { style: { fontWeight: 600 } }, (it && (it.label || it.accountId)) || '账号'),
                              h('span', { className: 'fmh_note' }, it && it.error
                                ? '失败：' + String(it.error).slice(0, 200)
                                : (it && it.detail) || (it && it.alreadyCheckedIn ? '今日已签 / 已到账' : it && Number(it.credit) > 0 ? `+${it.credit}${p.quotaUnit ? ' ' + p.quotaUnit : ''}` : (it && it.unavailable ? '暂不可领取' : '完成')) + (it && it.streakDays ? ` · 连续 ${it.streakDays} 天` : '')))))
                        : null,
                      result.needsSite && result.actionUrl
                        ? h('div', { className: 'fmh_row' },
                            h('a', { className: 'fmh_btn mini ghost', href: result.actionUrl, target: '_blank', rel: 'noreferrer noopener' }, result.actionLabel || '打开官网领取'))
                        : null)
                  : (lastCheck
                      ? h('div', { className: 'fmh_note' }, `上次领取：${fmtRowTs(lastCheck.at)} · 新领 ${Number(lastCheck.claimed) || 0} · 已签/不可领 ${Number(lastCheck.already) || 0} · 失败 ${Number(lastCheck.failed) || 0}` + (lastCheck.detail ? ` · ${String(lastCheck.detail).slice(0, 160)}` : ''))
                      : null),
                accounts.length === 0
                  ? h('div', { className: 'fmh_empty', style: { padding: '8px 0' } },
                      '还没有账号。' + (p.loginKind ? '点上方「登录账号」登录后即可使用。' : '点上方「配置 API Key」粘贴你的密钥。'))
                  : accounts.map(acc => {
                      const aid = (acc && (acc.id || acc.accountId)) || ''
                      const accStateText = acc.state === 'signed-in' ? '已登录' : acc.state === 'expiring' ? '即将过期' : acc.state === 'expired' ? '已过期' : acc.state === 'signed-out' ? '已退出' : acc.state === 'pending' ? '待完成' : '状态未知'
                      const tone = acc.state === 'signed-in' ? 'ok' : (acc.state === 'expired' || acc.state === 'signed-out') ? 'err' : acc.state === 'expiring' ? 'warn' : 'muted'
                      const accQuota = extQuotaText(acc.quota, p.quotaUnit, showFullBalances, p.id === 'cloudflare', true)
                      return h('div', { className: 'fmh_accitem', key: aid || JSON.stringify(acc).slice(0, 24) },
                        h('div', { className: 'fmh_accrow', style: { gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
                          h('span', { style: { fontWeight: 600 } }, acc.label || acc.nickname || aid || '账号'),
                          h(Badge, { tone }, accStateText),
                          acc.active ? h(Badge, { tone: 'brand' }, '优先') : null,
                          acc.coolingDown ? h(Badge, {
                            tone: 'warn',
                            title: `该账号暂时不可用，已自动切到下一个账号${acc.cooldownReason ? '：' + String(acc.cooldownReason).slice(0, 140) : ''}`,
                          }, '冷却中') : null,
                          accQuota ? h('span', { className: 'fmh_note' }, `余额 ${accQuota}`) : null,
                          acc.quotaError ? h('span', { className: 'fmh_note', style: { color: 'var(--fmh-error)' } }, '余额读取失败：' + String(acc.quotaError).slice(0, 140)) : null,
                          h('span', { style: { marginLeft: 'auto', display: 'inline-flex', gap: '6px', flexWrap: 'wrap' } },
                            !acc.active && accounts.length > 1 ? h(Btn, {
                              mini: true, ghost: true, busy: busyKey === `ext-active:${p.id}:${aid}`,
                              onClick: () => extSetActive(p, acc),
                            }, '设为首选') : null,
                            h(Btn, {
                              mini: true, ghost: true, danger: true, busy: busyKey === `ext-remove:${p.id}:${aid}`,
                              onClick: () => extRemove(p, acc),
                            }, p.id === 'doubao' ? '退出登录' : '移除'))),
                        acc.error ? h('span', { className: 'fmh_note', style: { color: 'var(--fmh-error)' } }, String(acc.error).slice(0, 220)) : null,
                        acc.stateDetail ? h('span', { className: 'fmh_note' }, String(acc.stateDetail).slice(0, 220)) : null,
                        aid ? h('span', { className: 'fmh_id' }, aid) : null)
                    }),
                h('div', { className: 'fmh_row', style: { gap: '8px', flexWrap: 'wrap' } },
                  h('b', { style: { fontSize: '12px', color: 'var(--fmh-label)' } }, p.id === 'kemeng' ? '模型' : `模型（${models.length}）`),
                  h('span', { className: 'fmh_note' }, p.id === 'kemeng'
                    ? '仅做签到与余额读取，不接入模型调用'
                    : p.id === 'modelscope'
                    ? '按魔粒计费，官方未下发模型倍率'
                    : p.id === 'cloudflare'
                      ? '免费计划内按 Neurons 计费'
                      : '按每日签到积分 / 额度计费，官方未提供模型倍率')),
                models.length === 0
                  ? h('div', { className: 'fmh_empty', style: { padding: '8px 0' } }, p.id === 'kemeng'
                    ? '此渠道只读取今日签到状态和体验硬币余额；在网页完成签到后点「刷新」即可更新。'
                    : (hasAccounts ? '还没有读取到模型，点「刷新」重试。' : '连接账号后自动发现可用模型。'))
                  : h('div', { className: 'fmh_accmodels' },
                      sortModelsByMultiplier(models).map(m => {
                        const mid = m.id || m.modelId || ''
                        const pr = parseModelPricing(m)
                        const badgeLabel = m.badge || modelPricingBadgeLabel(pr) || EXT_CHARGE_LABEL[p.id] || ''
                        const badgeTone = m.badge ? (pr.hasMultiplier ? modelPricingTone(pr) : 'brand') : pr.hasMultiplier ? modelPricingTone(pr) : 'muted'
                        return h('div', { className: 'fmh_accrow', key: mid, title: m.note || '' },
                          h('span', { style: { fontWeight: 600 } }, pr.baseName || m.name || mid),
                          Number(m.contextWindow) > 0 ? h(Badge, { tone: 'muted', title: '上下文窗口' }, `ctx ${fmtTokens(m.contextWindow)}`) : null,
                          m.vision ? h(Badge, { tone: 'muted' }, '视觉') : null,
                          badgeLabel ? h(Badge, { tone: badgeTone, title: m.note || (pr.hasMultiplier ? modelPricingTitle(pr) : '该渠道未提供逐模型倍率，实际以官方计费规则为准') }, badgeLabel) : null,
                          h('span', { className: 'fmh_id', style: { marginLeft: 'auto' } }, 'account/' + p.id + '/' + mid))
                      })))
            : null,
        )
      }

      const modeBadge = mode === 'shared' ? h(Badge, { tone: 'ok' }, '共享宿主账号渠道')
        : mode === 'embedded' ? h(Badge, { tone: 'ok' }, '内置账号渠道')
          : mode === 'pending' ? h(Badge, { tone: 'warn' }, '启动中…')
            : mode === 'failed' ? h(Badge, { tone: 'err' }, '启动失败')
              : h(Badge, { tone: 'muted' }, '未就绪')

      // 0.3.4：一键签到（全部渠道）——对所有已登录且支持每日领取的渠道依次领取，汇总结果后刷新余额与签到状态
      // 0.4.0：同时纳入扩展渠道（秒悟检查到账 / WorkBuddy / WPS 灵犀），不依赖 channel-pack
      const oneClickCheckin = () => {
        const targets = available ? orderedProviders.filter(p => {
          const cap = CHANNEL_CREDITS[p && p.id]
          if (!cap || !cap.claim) return false
          const st = ps && ps[p.id]
          const total = Math.max((st && st.accounts && Number(st.accounts.total)) || 0, Number(p.accounts) || 0)
          return total > 0
        }) : []
        const extTargets = extProviders.filter(p => p && p.claim && p.claimMode !== 'manual' && p.enabled !== false && Array.isArray(p.accounts) && p.accounts.length > 0)
        if (!targets.length && !extTargets.length) {
          showToast('暂无可一键签到的渠道：请先连接支持每日签到的渠道（LobsterAI / Qoder / Qoder CN / TRAE / Loomy / MiniMax / ZCode / 秒悟 / WorkBuddy / WPS 灵犀）；可萌中转站需在卡片上点「打开可萌签到」手动完成', 'err')
          return
        }
        void runAction('claimall', async () => {
          let done = 0, claimed = 0, already = 0, failed = 0, gained = 0, accountsTouched = 0
          const failedNames = []
          for (const p of targets) {
            const name = channelDisplay(p).name
            try {
              const r = await rpc('credits.claimAll', { provider: p.id }, 180000)
              done += 1
              const results = Array.isArray(r && r.results) ? r.results : []
              for (const item of results) {
                const outcome = (item && item.outcome) || null
                if (!outcome) continue
                accountsTouched += 1
                const kind = String(outcome.kind || '')
                const credit = Number(outcome.credit)
                if (/already/i.test(kind)) already += 1
                else if (/^(claimed|success|ok|done)$/i.test(kind)) { claimed += 1; if (Number.isFinite(credit) && credit > 0) gained += credit }
                else failed += 1
              }
            } catch (e) {
              failed += 1
              failedNames.push(`${name}（${String((e && e.message) || e).slice(0, 40)}）`)
            }
          }
          for (const p of extTargets) {
            const name = p.name || p.id
            try {
              const res = await post('/extended/checkin', { provider: p.id }, 120000)
              if (res && res.state) setExtState(res.state)
              if (res && res.result) setExtResults(prev => ({ ...prev, [p.id]: res.result }))
              done += 1
              const c = (res && res.result) || {}
              accountsTouched += Array.isArray(c.results) ? c.results.length : 0
              claimed += Number(c.claimed) || 0
              already += Number(c.already) || 0
              failed += Number(c.failed) || 0
              if (Number.isFinite(Number(c.credit)) && Number(c.credit) > 0) gained += Number(c.credit)
              if (Array.isArray(c.results)) {
                for (const item of c.results) {
                  if (item && item.error) failedNames.push(`${name}（${String(item.error).slice(0, 40)}）`)
                }
              }
            } catch (e) {
              failed += 1
              failedNames.push(`${name}（${String((e && e.message) || e).slice(0, 40)}）`)
            }
          }
          await Promise.all(targets.map(p => loadBalances(p.id, true)))
          await Promise.all(targets.map(p => loadCreditStatus(p.id)))
          void loadExtras()
          return { done, total: targets.length + extTargets.length, claimed, already, failed, gained, accountsTouched, failedNames }
        }, (r) => {
          if (!r) return '一键签到完成'
          const parts = [`成功领取 ${r.claimed} 个` + (r.gained > 0 ? `（+${r.gained} 积分）` : '')]
          if (r.already) parts.push(`今日已领 ${r.already} 个`)
          if (r.failed) parts.push(`失败 ${r.failed} 个`)
          if (!r.accountsTouched && !r.failed) parts.push('所选渠道暂无账号')
          return `一键签到完成（${r.done}/${r.total} 个渠道）：` + parts.join('，') + (r.failedNames.length ? ` · ${r.failedNames.join('、').slice(0, 80)}` : '')
        })
      }

      const refreshAll = () => {
        void loadPs()
        if (openId) void loadDetails(openId)
        void loadOrder()
        void loadExtras()
        void loadLedger()
        void loadExtState(true)
        for (const pid of creditProviderIds) { void loadBalances(pid, true); void loadCreditStatus(pid) }
      }

      return h(Fragment, null,
        h('header', { className: 'fmh_dirhero' },
          h('div', { className: 'fmh_pagehead' },
            h('div', { className: 'fmh_pagetitle' },
              h('h2', null, '账号渠道'),
              h('p', { className: 'fmh_pagesub' }, '浏览器登录各平台账号，即可直接调用对应免费模型')),
            h('div', { className: 'fmh_pills' },
              modeBadge,
              h('span', { className: 'fmh_pill strong' }, `${connectedCount}/${orderedProviders.length} 已连接`),
              h('span', { className: 'fmh_pill' }, `扩展 ${extConnectedCount}/${extProviders.length || 7} 已连接`),
              h('span', { className: 'fmh_pill' }, `账号 ${enabledAccountsTotal + extAccountsTotal}`))),
          h('div', { className: 'fmh_row between' },
            h('div', { className: 'fmh_row', style: { gap: '8px' } },
              h('span', { className: 'fmh_note' }, '账号渠道模型总开关'),
              h(Switch, {
                checked: (status && status.accountsEnabled) !== false,
                disabled: busySettings,
                onChange: onToggleAccounts,
                label: '账号渠道模型总开关',
              }),
              info && Number.isFinite(Number(info.modelCount)) ? h('span', { className: 'fmh_note' }, `已发现 ${fmtNum(info.modelCount)} 个账号渠道模型`) : null),
            h('div', { className: 'fmh_row', style: { gap: '8px' } },
              h(Btn, {
                mini: true, primary: true, disabled: (!available && extProviders.length === 0) || busyKey === 'claimall', busy: busyKey === 'claimall',
                title: '一键签到：对全部已连接、支持每日签到的账号渠道（含扩展渠道）依次领取今日积分，并刷新余额显示',
                onClick: oneClickCheckin,
              }, busyKey === 'claimall' ? '签到中…' : '一键签到'),
              h(Btn, { mini: true, ghost: true, onClick: refreshAll }, '刷新账号状态'))),
          h('p', { className: 'fmh_note' }, '账号渠道（channel-pack）在宿主里只能运行一个实例：若 DSH 已安装 开源组件 等带账号渠道的插件，FreeModel Hub 会自动共享它的通道与登录凭据（~/.dsh/channel-pack），不会重复启动；否则由 FreeModel Hub 自带的 channel-pack 提供。下方另有内置 6 个「每日签到 / 免费 API」扩展渠道（魔搭 ModelScope、Cloudflare Workers AI、秒悟 Meoo、WorkBuddy、WPS 灵犀、可萌中转站），由插件自有运行时直接接管，不依赖 channel-pack，也不需要宿主 connection 服务。可萌中转站只做签到状态与体验硬币余额读取（签到需打开网页手动过 Cloudflare 人机验证），不接入模型调用；其余渠道的模型在模型选择器中以 account/<渠道>/<模型> 出现，右侧开关可一键隐藏全部账号渠道模型。'),
          info && info.error ? h('div', { className: 'fmh_callout err' }, String(info.error)) : null,
          !available ? h('div', { className: 'fmh_callout err' }, '共享账号渠道（channel-pack）暂不可用：未获取到宿主 connection 服务，上方共享渠道的登录/启停暂时不可用（模型调用不受影响）。下方「每日签到 / 免费 API 渠道」由插件自有运行时提供，不受影响，可正常登录和使用。面板每 0.5 秒会自动重试获取；若长时间如此，请确认 DSH 已正常登录，或重新打开本设置页。') : null,
          psError ? h('div', { className: 'fmh_note', style: { color: 'var(--fmh-error)' } }, 'provider.status 读取失败：' + psError) : null),
        providers.length > 0
          ? h(Fragment, null,
              h('div', { className: 'fmh_dirtools' },
                h('label', null, '搜索渠道、厂商或 ID',
                  h('input', {
                    className: 'fmh_input', type: 'search', value: query, placeholder: '搜索渠道、厂商或 ID',
                    onChange: e => setQuery((e && e.target && e.target.value) || ''),
                  })),
                h('label', null, '连接状态',
                  h('select', {
                    className: 'fmh_input', 'aria-label': '连接状态', value: statusFilter,
                    onChange: e => setStatusFilter((e && e.target && e.target.value) || ''),
                  },
                    h('option', { value: '' }, '全部'),
                    h('option', { value: 'connected' }, '已连接'),
                    h('option', { value: 'disconnected' }, '未连接'),
                    h('option', { value: 'closed' }, '已关闭')))),
              h('div', { className: 'fmh_dircount', role: 'status' }, `${visibleProviders.length} / ${orderedProviders.length} 个共享渠道 · ${visibleExtProviders.length} / ${extProviders.length} 个扩展渠道`),
              visibleProviders.length === 0
                ? h('div', { className: 'fmh_empty' }, '没有符合筛选条件的共享渠道。')
                : h('div', { className: 'fmh_dir' }, visibleProviders.map(p => renderProvider(p, orderedProviders.indexOf(p)))))
          : h('div', { className: 'fmh_empty' }, mode === 'pending' ? '共享账号渠道正在启动，请稍候…（下方扩展渠道不受影响）' : '暂无共享账号渠道信息（下方扩展渠道不受影响）'),
        // ── 0.4.0：每日签到 / 免费 API 扩展渠道（由插件自有运行时接管）──
        h('section', { className: 'fmh_card', 'data-extended-section': 'true' },
          h('div', { className: 'fmh_row between' },
            h('div', null,
              h('h3', { style: { margin: 0 } }, '每日签到 / 免费 API 渠道'),
              h('p', { className: 'fmh_note', style: { margin: '4px 0 0' } }, '来自 aishenqi 每日免费清单中可接入 DSH 的平台；由插件自有运行时直接接管，不依赖 channel-pack 与宿主 connection 服务。')),
            h('div', { className: 'fmh_row', style: { gap: '8px' } },
              h('span', { className: 'fmh_pill' }, `${extConnectedCount}/${extProviders.length || 7} 已连接`),
              h(Btn, { mini: true, ghost: true, busy: busyKey === 'ext-refresh-all', disabled: busyKey === 'ext-refresh-all', onClick: extRefreshAll }, busyKey === 'ext-refresh-all' ? '刷新中…' : '刷新全部'))),
          extError
            ? h('div', { className: 'fmh_callout err', role: 'alert' },
                h('span', null, '扩展渠道读取失败：' + extError),
                h(Btn, { mini: true, ghost: true, onClick: () => { void loadExtState(false) } }, '重试'))
            : null,
          !extState && !extError
            ? h('div', { className: 'fmh_empty' }, '正在读取扩展渠道…')
            : visibleExtProviders.length === 0
              ? h('div', { className: 'fmh_empty' }, extProviders.length === 0 ? '暂无扩展渠道信息' : '没有符合筛选条件的扩展渠道。')
              : h('div', { className: 'fmh_dir' }, visibleExtProviders.map(p => renderExtProvider(p))),
          h('p', { className: 'fmh_note', style: { margin: '8px 0 0' } }, '扩展渠道模型在模型选择器中以 account/<渠道>/<模型> 出现。魔搭、Cloudflare 只需粘贴 API Key；秒悟、WorkBuddy、WPS 灵犀支持网页登录。每日奖励规则以各平台官方当前活动为准；每日奖励状态与余额以账号实际返回为准。')),
        // ── 全局：积分自动化与用量徽标 ──
        h('div', { className: 'fmh_card' },
          h('div', { className: 'fmh_row between' },
            h('h3', null, '积分自动化与用量徽标'),
            h(Btn, { mini: true, ghost: true, onClick: () => { void loadExtras() } }, '刷新状态')),
          h('div', { className: 'fmh_row between' },
            h('span', { className: 'fmh_note' }, '每日自动签到：' + autoCheckinSummary(autoState)),
            h(Switch, {
              checked: !!(autoState && autoState.enabled),
              disabled: !available || !autoState || busyKey === 'autock',
              onChange: (v) => {
                void runAction('autock', async () => {
                  const r = await rpc('usage.autoCheckin', { enabled: v }, 60000)
                  setAutoState((r && r.autoCheckin) || null)
                  return r
                }, v ? '已开启每日自动签到' : '已关闭每日自动签到', { noReload: true })
              },
              label: '每日自动签到',
            })),
          autoState && Array.isArray(autoState.channels) && autoState.channels.length
            ? h('div', { className: 'fmh_chips' }, autoState.channels.map((c, i) => h('span', { className: 'fmh_chip', key: i }, `${(c && c.provider) || ''}: ${(c && c.text) || ''}`)))
            : null,
          autoState && Number(autoState.lastAt) > 0
            ? h('div', { className: 'fmh_row' },
                h('span', { className: 'fmh_note' }, `上次运行：${fmtRowTs(autoState.lastAt)} ${autoState.lastResult || ''}`.trim()),
                autoState.dismissed
                  ? h('span', { className: 'fmh_note' }, '（已忽略提示）')
                  : h(Btn, {
                      mini: true, ghost: true, disabled: !available || busyKey === 'autodismiss', busy: busyKey === 'autodismiss',
                      onClick: () => { void runAction('autodismiss', async () => { const r = await rpc('usage.autoCheckin', { dismiss: true }, 30000); setAutoState((r && r.autoCheckin) || null); return r }, '已忽略本次自动签到提示', { noReload: true }) },
                    }, '忽略提示'))
            : null,
          h('div', { className: 'fmh_row' },
            h('span', { className: 'fmh_note' }, '用量徽标偏好'),
            h('select', {
              className: 'fmh_input', style: { maxWidth: '190px' },
              value: badgePref || 'auto',
              disabled: !available || busyKey === 'badgepref' || !badgePref,
              onChange: (e) => {
                const pref = String((e && e.target && e.target.value) || 'auto')
                void runAction('badgepref', async () => {
                  const r = await rpc('usage.badgePreference', { preference: pref }, 15000)
                  setBadgePref(String((r && r.preference) || pref))
                  return r
                }, '徽标偏好已保存：' + (BADGE_PREF_LABELS[pref] || pref), { noReload: true })
              },
            }, BADGE_PREFS.map(o => h('option', { key: o.id, value: o.id }, o.label))),
            h('span', { className: 'fmh_note' }, 'auto 自动选择 · subscription 优先订阅额度 · credits 优先积分余额')),
          h('div', { className: 'fmh_note' }, '积分自动化与徽标由宿主 channel-pack 统一调度；徽标按其渠道汇总签到与余额。')),
        // ── 全局：channel-pack 本机 OpenAI 网关 ──
        h('div', { className: 'fmh_card' },
          h('h3', null, 'channel-pack 本机 OpenAI 网关（独立端口）'),
          gwState === null
            ? h('div', { className: 'fmh_note' }, '正在读取通道网关状态…')
            : gwState.error
              ? h('div', { className: 'fmh_callout err' }, '读取失败：' + gwState.error)
              : h(Fragment, null,
                  h('div', { className: 'fmh_row between' },
                    h('div', { className: 'fmh_row', style: { gap: '8px' } },
                      h(Badge, { tone: gwState.running ? 'ok' : (gwState.enabled ? (gwState.blockedByEnv ? 'warn' : 'muted') : 'muted') },
                        gwState.running ? '运行中' : (gwState.enabled ? (gwState.blockedByEnv ? '被环境变量禁用' : '已开启（未监听）') : '已关闭')),
                      gatewayAddressText(gwState.address) ? h('span', { className: 'fmh_url', style: { padding: '4px 8px' } }, gatewayAddressText(gwState.address)) : null,
                      Array.isArray(gwState.models) && gwState.models.length ? h('span', { className: 'fmh_note' }, `已挂出 ${gwState.models.length} 个模型（来源 ${gwState.modelsSource || 'unknown'}）`) : null),
                    h(Switch, {
                      checked: !!gwState.enabled,
                      disabled: !available || !!gwState.blockedByEnv || busyKey === 'cpgw',
                      onChange: (v) => {
                        void runAction('cpgw', async () => {
                          const r = await rpc('gateway.setEnabled', { enabled: v }, 40000)
                          setGwState(r || {})
                          return r
                        }, v ? 'channel-pack 网关已开启' : 'channel-pack 网关已关闭', { noReload: true })
                      },
                      label: 'channel-pack 网关开关',
                    })),
                  gwState.blockedByEnv ? h('div', { className: 'fmh_note' }, '宿主环境变量 DSH_OPENAI_GATEWAY_ENABLED 已禁用该网关，此处开关不可用。') : null,
                  gwState.apiKey && gwState.apiKey.value
                    ? h('div', { className: 'fmh_row' },
                        h('span', { className: 'fmh_note' }, 'API Key'),
                        h('span', { className: 'fmh_keybox', style: { flex: '1', minWidth: '140px' } }, cpKeyShown ? gwState.apiKey.value : '••••••••••••' + String(gwState.apiKey.value).slice(-4)),
                        h(Btn, { mini: true, ghost: true, onClick: () => setCpKeyShown(v => !v) }, cpKeyShown ? '隐藏' : '显示'),
                        h(CopyButton, { text: gwState.apiKey.value, label: '复制密钥' }),
                        gwState.apiKey.fromEnv ? h(Badge, { tone: 'muted' }, '来自环境变量') : null)
                    : h('div', { className: 'fmh_note' }, '尚未生成 API Key（开启网关后自动生成）。'),
                  h('div', { className: 'fmh_note' }, '这是 channel-pack 自带、与 开源组件 同通道的本机 OpenAI 兼容网关，与 FreeModel Hub 自己的聚合网关（设置页里的端口）相互独立。'))),
        // ── 全局：Token 用量账本 ──
        h('div', { className: 'fmh_card' },
          h('div', { className: 'fmh_row between' },
            h('h3', null, 'Token 用量账本（channel-pack）'),
            h(Btn, { mini: true, ghost: true, busy: !!(ledger && ledger.loading), disabled: !available || !!(ledger && ledger.loading), onClick: () => { void loadLedger() } }, '刷新账本')),
          !ledger
            ? h('div', { className: 'fmh_note' }, '点击「刷新账本」读取实时与近 7 天用量。')
            : ledger.error
              ? h('div', { className: 'fmh_callout err' }, '读取失败：' + ledger.error)
              : renderLedger(ledger),
          h('div', { className: 'fmh_note' }, '实时账本保存在内存中（宿主重启后清空）；日聚合账本由 channel-pack 落盘保存（保留约 90 天，这里显示最近 7 天）。')),
        // ── 全局：账号备份 ──
        h('div', { className: 'fmh_card' },
          h('h3', null, '账号备份（导出 / 导入）'),
          h('div', { className: 'fmh_row' },
            h(Btn, { mini: true, primary: true, disabled: !available || busyKey === 'backup:export', busy: busyKey === 'backup:export', onClick: () => { exportBackup() } }, '导出账号备份'),
            h(Btn, {
              mini: true, disabled: !available || busyKey === 'backup:import', busy: busyKey === 'backup:import',
              onClick: () => { try { if (fileRef.current && typeof fileRef.current.click === 'function') fileRef.current.click() } catch { /* ignore */ } },
            }, '导入账号备份'),
            h('input', {
              type: 'file', accept: '.json,application/json', ref: fileRef, style: { display: 'none' },
              onChange: (e) => {
                const input = e && e.target
                const file = input && input.files && input.files[0]
                if (input) { try { input.value = '' } catch { /* ignore */ } }
                if (file) void importBackup(file)
              },
            }),
            backupStatus && Number.isFinite(Number(backupStatus.accounts))
              ? h('span', { className: 'fmh_note' }, `当前 ${backupStatus.accounts} 个账号` + (Number(backupStatus.withoutExpiry) ? `（${backupStatus.withoutExpiry} 个无有效期）` : '') + (backupStatus.atomicImport ? ' · 支持原子导入' : ''))
              : null),
          h('div', { className: 'fmh_note' }, '导出文件为明文 JSON（包含各渠道账号与登录凭据）；导入会覆盖当前账号池与对应凭据，请妥善保管备份文件。')))
    }

    // ── 省 Token（完整复刻 开源组件 SaverPage：三个压缩器 + 五类本地应答 + 节省统计）
    const SAVER_LEVEL_LABELS = {
      off: '关闭', lite: '轻', full: '全', ultra: '极',
      'wenyan-lite': '文言·轻', wenyan: '文言', 'wenyan-ultra': '文言·极',
    }

    function SaverSection({ title, hint, children }) {
      return h('section', { className: 'fmh_saver_sec' },
        h('div', { className: 'fmh_saver_sechead' },
          h('h3', null, title),
          hint === undefined ? null : h('span', { className: 'hint' }, hint)),
        children)
    }

    function SaverLevelPicker({ levels, value, disabled, onChange }) {
      return h('div', { className: 'fmh_seg', role: 'group' },
        (levels || []).map(level => h('button', {
          key: level, type: 'button', disabled,
          'aria-pressed': level === value ? 'true' : 'false',
          onClick: () => { if (!disabled && level !== value) onChange(level) },
        }, SAVER_LEVEL_LABELS[level] || level)))
    }

    function SaverMeter({ percent }) {
      const [live, setLive] = useState(0)
      useEffect(() => {
        const timer = setTimeout(() => setLive(Math.max(0, Math.min(100, Number(percent) || 0))), 60)
        return () => clearTimeout(timer)
      }, [percent])
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 } },
        h('div', { className: 'fmh_row' },
          h('span', { className: 'fmh_note' }, '节省比例'),
          h('b', { className: 'fmh_saver_value' }, `${Number(percent) || 0}%`)),
        h('div', {
          className: 'fmh_saver_meter', role: 'progressbar',
          'aria-valuenow': Number(percent) || 0, 'aria-valuemin': 0, 'aria-valuemax': 100,
          'aria-label': '节省比例',
        }, h('i', { style: { width: `${live}%` } })))
    }

    function SaverView({ showToast }) {
      const [state, setState] = useState({ status: 'loading', data: undefined, error: '' })
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const aliveRef = useRef(true)
      const busyRef = useRef('')

      const load = useCallback(async () => {
        setState(current => ({ status: current.data === undefined ? 'loading' : 'ready', data: current.data, error: '' }))
        try {
          const [saver, local] = await Promise.all([get('/token-saver'), get('/local-optimize')])
          if (aliveRef.current) setState({ status: 'ready', data: { saver, local }, error: '' })
        } catch (e) {
          if (aliveRef.current) setState(current => current.data === undefined
            ? { status: 'error', data: undefined, error: String((e && e.message) || e) }
            : { status: 'ready', data: current.data, error: String((e && e.message) || e) })
        }
      }, [])

      useEffect(() => {
        aliveRef.current = true
        void load()
        return () => { aliveRef.current = false }
      }, [load])

      const saver = state.data && state.data.saver
      const local = state.data && state.data.local
      const savings = saver && saver.savings ? saver.savings : null

      const patchData = useCallback((updater) => {
        setState(current => current.data === undefined ? current : { ...current, data: updater(current.data) })
      }, [])

      const write = useCallback(async (kind, action) => {
        // state 更新是异步的：快速连点会拿到旧闭包里的 busy === ''，用 ref 同步加锁。
        if (busyRef.current) return
        busyRef.current = kind
        setBusy(kind)
        setError('')
        try { await action() } catch (e) {
          const message = String((e && e.message) || e)
          setError(message)
          showToast('保存失败：' + message.slice(0, 140), 'err')
        } finally { busyRef.current = ''; setBusy('') }
      }, [showToast])

      const saveSaver = useCallback((patch) => write('saver', async () => {
        const answer = await post('/token-saver', patch)
        patchData(current => ({
          ...current,
          saver: { ...answer.tokenSaver, savings: current.saver ? current.saver.savings : undefined },
        }))
        showToast('Token 压缩设置已保存。', 'ok')
      }), [patchData, showToast, write])

      const saveLocal = useCallback((patch) => write('local', async () => {
        const answer = await post('/local-optimize', patch)
        patchData(current => ({ ...current, local: answer.localOptimize }))
        showToast('Token 压缩设置已保存。', 'ok')
      }), [patchData, showToast, write])

      const fmtInt = (value) => Number.isFinite(Number(value)) ? Number(value).toLocaleString() : '—'
      const stat = (value, label) => h('div', { className: 'fmh_saver_stat' }, h('b', null, value), h('span', null, label))

      if (state.status === 'loading') {
        return h('div', { className: 'fmh_saver' },
          h('div', { className: 'fmh_skelgrid' }, h('div', { className: 'fmh_skel' }), h('div', { className: 'fmh_skel' }), h('div', { className: 'fmh_skel' })))
      }
      if (state.status === 'error') {
        return h('div', { className: 'fmh_saver' },
          h('div', { className: 'fmh_callout err fmh_saver_rise' },
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('b', null, '无法读取 Token 压缩设置'),
              h('div', null, state.error)),
            h(Btn, { ghost: true, onClick: () => { void load() } }, '重试')))
      }
      if (!saver || !local) return null

      const masterHint = '关掉后所有压缩立即停止，请求按原样发出；下面的设置保留。'
      return h('div', { className: 'fmh_saver' },
        h('header', { className: 'fmh_saverhero' },
          h('div', { className: 'fmh_pagehead' },
            h('div', { className: 'fmh_pagetitle' },
              h('h2', null, '省 Token'),
              h('p', { className: 'fmh_pagesub' }, '在请求离开本机之前压缩它：工具输出重编码、提示词瘦身，以及五个不占用上游请求的本地应答。')),
            h('div', { className: 'fmh_pills' },
              h('span', { className: 'fmh_pill strong' },
                h('span', { className: 'fmh_dot ' + (saver.enabled === false ? 'warn' : 'ok') }),
                saver.enabled === false ? '已停用' : '已启用')))),
        error === '' ? null : h('div', { className: 'fmh_callout err fmh_saver_rise' }, h('div', null, error)),
        h('div', { className: 'fmh_saver_panel fmh_saver_rise' },
          h('div', { className: 'fmh_row' },
            h(Switch, {
              checked: saver.enabled !== false, label: '启用 Token 压缩', disabled: busy !== '',
              onChange: () => { if (busyRef.current === '') saveSaver({ enabled: saver.enabled === false }) },
            }),
            h('span', { className: 'fmh_note' }, masterHint))),
        h(SaverSection, { title: '节省统计', hint: '按字节统计本机实际发生的压缩，只写入本机。' },
          savings === null
            ? h('p', { className: 'fmh_note' }, '还没有可统计的请求。发起一次对话后，这里显示的是真实压缩字节数，不是估算。')
            : h('div', { className: 'fmh_saver_panel fmh_saver_rise' },
                h('div', { className: 'fmh_saver_stats' },
                  stat(`${fmtInt(savings.bytesBefore)} B`, '压缩前'),
                  stat(`${fmtInt(savings.bytesAfter)} B`, '压缩后'),
                  stat(`${fmtInt(savings.saved)} B`, '节省字节'),
                  stat(String(savings.blocks ?? 0), '压缩块数'),
                  stat(String(savings.calls ?? 0), '统计调用'),
                  stat(String(savings.promptCalls ?? 0), '提示词注入')),
                savings.bytesBefore > 0
                  ? h(SaverMeter, { percent: savings.percent })
                  : h('p', { className: 'fmh_note' }, '还没有可统计的请求。发起一次对话后，这里显示的是真实压缩字节数，不是估算。'),
                savings.summary === undefined || savings.summary === ''
                  ? null
                  : h('p', { className: 'fmh_note' }, '统计口径 · ' + savings.summary))),
        h(SaverSection, { title: '提示词压缩', hint: '在系统提示里追加一条写作指令。这是唯一能减少输出 Token 的压缩，因为它改变的是模型怎么写。' },
          h('div', { className: 'fmh_saver_panel fmh_saver_rise' },
            h('div', { className: 'fmh_saver_duo' },
              h('div', { className: 'fmh_saver_field' },
                h('span', null, 'Caveman'),
                h(SaverLevelPicker, {
                  levels: saver.cavemanLevels || [], value: saver.prompts && saver.prompts.caveman, disabled: busy !== '',
                  onChange: level => saveSaver({ prompts: { caveman: level } }),
                }),
                h('span', null, '电报体回复：去掉客套与重复解释，只留结论与代码。')),
              h('div', { className: 'fmh_saver_field' },
                h('span', null, 'Ponytail'),
                h(SaverLevelPicker, {
                  levels: saver.ponytailLevels || [], value: saver.prompts && saver.prompts.ponytail, disabled: busy !== '',
                  onChange: level => saveSaver({ prompts: { ponytail: level } }),
                }),
                h('span', null, 'YAGNI 最小实现：只写被要求的那一件事，不主动加抽象、配置与兜底。'))),
            h('p', { className: 'fmh_note' }, '注意：这两族会改变助手的说话方式，并且会留在你的对话记录里。默认关闭。'))),
        h(SaverSection, { title: 'RTK 工具输出压缩', hint: '压缩的是工具结果：git diff / status / log、grep、find、ls / tree、构建日志、带行号的文件转储，以及重复的日志行。' },
          h('div', { className: 'fmh_saver_panel fmh_saver_rise' },
            h('div', { className: 'fmh_row' },
              h(Switch, {
                checked: saver.rtk === true, label: 'RTK 工具输出压缩', disabled: busy !== '',
                onChange: () => { if (busyRef.current === '') saveSaver({ rtk: saver.rtk !== true }) },
              })),
            h('p', { className: 'fmh_note' }, '安全边界：报错的工具结果原样保留，小体积内容不碰，替换只在新文本更小且非空时发生——压缩结果永远不会比原文更大。'))),
        h(SaverSection, { title: '本地应答', hint: '这五类请求的答案就在请求体里，转发出去只是白花一次上游额度与一个来回。' },
          h('div', { className: 'fmh_saver_panel fmh_saver_rise' },
            h('div', { className: 'fmh_row' },
              h(Switch, {
                checked: local.enabled !== false, label: '启用本地应答', disabled: busy !== '',
                onChange: () => { if (busyRef.current === '') saveLocal({ enabled: local.enabled === false }) },
              })),
            h('div', { className: 'fmh_saver_duo' },
              h('div', { className: 'fmh_saver_field' },
                h(Switch, {
                  checked: local.quota !== false, label: '额度探测', disabled: busy !== '',
                  onChange: () => { if (busyRef.current === '') saveLocal({ quota: local.quota === false }) },
                }),
                h('span', null, '回答「额度检查」这类探针，返回一句固定答复。')),
              h('div', { className: 'fmh_saver_field' },
                h(Switch, {
                  checked: local.prefix !== false, label: '命令前缀', disabled: busy !== '',
                  onChange: () => { if (busyRef.current === '') saveLocal({ prefix: local.prefix === false }) },
                }),
                h('span', null, '回答权限提示要的命令前缀，从 shell 命令里解析。')),
              h('div', { className: 'fmh_saver_field' },
                h(Switch, {
                  checked: local.title !== false, label: '会话标题', disabled: busy !== '',
                  onChange: () => { if (busyRef.current === '') saveLocal({ title: local.title === false }) },
                }),
                h('span', null, '回答标题生成请求，返回固定标题。')),
              h('div', { className: 'fmh_saver_field' },
                h(Switch, {
                  checked: local.suggestion !== false, label: '建议模式', disabled: busy !== '',
                  onChange: () => { if (busyRef.current === '') saveLocal({ suggestion: local.suggestion === false }) },
                }),
                h('span', null, '回答建议模式的空转回合，不产生上游请求。')),
              h('div', { className: 'fmh_saver_field' },
                h(Switch, {
                  checked: local.filepath !== false, label: '文件路径提取', disabled: busy !== '',
                  onChange: () => { if (busyRef.current === '') saveLocal({ filepath: local.filepath === false }) },
                }),
                h('span', null, '从命令与输出里解析出文件路径，返回结构化结果。'))))))
    }

    // ── Main panel ────────────────────────────────────────────────────────────
    const TABS = [
      { id: 'overview', label: '概览' },
      { id: 'lanes', label: '免费线路' },
      { id: 'accounts', label: '账号渠道' },
      { id: 'saver', label: '省 Token' },
      { id: 'byok', label: '自定义模型' },
      { id: 'stats', label: '用量统计' },
      { id: 'settings', label: '设置' },
    ]

    function FreeModelHubPanel(props) {
      const ctx = props && props.ctx
      const [status, setStatus] = useState(undefined)
      const [stats, setStats] = useState(undefined)
      const [statsLoading, setStatsLoading] = useState(true)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [refreshing, setRefreshing] = useState(false)
      const [tab, setTab] = useState('overview')
      const [toast, setToast] = useState(null)
      const [editingProvider, setEditingProvider] = useState(null)
      const toastTimer = useRef(null)

      const showToast = useCallback((message, tone) => {
        setToast({ message, tone: tone || 'ok' })
        if (toastTimer.current) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(() => setToast(null), 3500)
      }, [])

      const loadStatus = useCallback(async () => {
        try {
          const s = await get('/status')
          setStatus(s)
          setError('')
        } catch (e) {
          setError(String((e && e.message) || e))
        }
      }, [])

      const loadStats = useCallback(async () => {
        setStatsLoading(true)
        try {
          const s = await get('/stats')
          setStats(s)
        } catch { /* stats optional */ }
        finally { setStatsLoading(false) }
      }, [])

      useEffect(() => {
        let alive = true
        const load = async () => {
          await loadStatus()
          if (alive) await loadStats()
        }
        void load()
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') {
            void loadStatus().then(() => { if (alive) void loadStats() })
          }
        }, 5000)
        return () => { alive = false; clearInterval(timer); if (toastTimer.current) clearTimeout(toastTimer.current) }
      }, [loadStatus, loadStats])

      const patchSettings = useCallback(async (patch) => {
        setBusy(true)
        try {
          const r = await put('/settings', patch)
          if (r && r.status) setStatus(r.status)
          await loadStatus()
          showToast('设置已保存', 'ok')
        } catch (e) {
          showToast('保存失败：' + String((e && e.message) || e), 'err')
        } finally { setBusy(false) }
      }, [loadStatus, showToast])

      const toggleGlobal = useCallback(async (v) => {
        await patchSettings({ enabled: v })
      }, [patchSettings])

      const toggleGateway = useCallback(async (v) => {
        await patchSettings({ gateway: { enabled: v } })
      }, [patchSettings])

      const savePort = useCallback(async (port) => {
        await patchSettings({ gateway: { port } })
      }, [patchSettings])

      const toggleLane = useCallback(async (laneId, v) => {
        await patchSettings({ lanes: { [laneId]: { enabled: v } } })
      }, [patchSettings])

      const toggleAccounts = useCallback(async (v) => {
        await patchSettings({ accounts: { enabled: v } })
      }, [patchSettings])

      const saveLaneUrl = useCallback(async (laneId, baseUrl) => {
        await patchSettings({ lanes: { [laneId]: { baseUrl } } })
      }, [patchSettings])

      const refreshCatalog = useCallback(async () => {
        setRefreshing(true)
        try {
          const r = await post('/refresh', {}, 30000)
          if (r && r.status) setStatus(r.status)
          await loadStatus()
          showToast('模型目录已刷新', 'ok')
        } catch (e) {
          showToast('刷新失败：' + String((e && e.message) || e), 'err')
        } finally { setRefreshing(false) }
      }, [loadStatus, showToast])

      const submitProvider = useCallback(async (body) => {
        try {
          let saved
          if (editingProvider) {
            saved = await put('/providers/' + encodeURIComponent(editingProvider.id), body)
          } else {
            saved = await post('/providers', body)
          }
          if (saved && saved.provider) showToast('已保存', 'ok')
          await loadStatus()
          setEditingProvider(null)
        } catch (e) {
          showToast('保存失败：' + String((e && e.message) || e), 'err')
        }
      }, [editingProvider, loadStatus, showToast])

      const toggleProvider = useCallback(async (id, v) => {
        try {
          await put('/providers/' + encodeURIComponent(id), { enabled: v })
          showToast('已更新', 'ok')
          await loadStatus()
        } catch (e) {
          showToast('更新失败：' + String((e && e.message) || e), 'err')
        }
      }, [loadStatus, showToast])

      const deleteProvider = useCallback(async (id) => {
        try {
          await del('/providers/' + encodeURIComponent(id))
          showToast('已删除', 'ok')
          await loadStatus()
        } catch (e) {
          showToast('删除失败：' + String((e && e.message) || e), 'err')
        }
      }, [loadStatus, showToast])

      const testProvider = useCallback(async (id) => {
        return await post('/providers/' + encodeURIComponent(id) + '/test', {}, 20000)
      }, [])

      const lanes = (status && Array.isArray(status.lanes)) ? status.lanes : []
      const providers = (status && Array.isArray(status.providers)) ? status.providers : []

      if (error && !status) {
        return h('div', { className: 'fmh_root' },
          h('style', null, CSS),
          h('div', { className: 'fmh_callout err' },
            h('b', null, '无法连接插件后端'),
            h('div', null, error),
            h('div', { className: 'fmh_note', style: { marginTop: '6px' } }, '可能是插件未激活，或需要刷新页面。')),
          h(Btn, { primary: true, onClick: () => { setError(''); void loadStatus().then(() => { void loadStats() }) } }, '重试'))
      }

      return h('div', { className: 'fmh_root' },
        h('style', null, CSS),
        toast ? h('div', { className: 'fmh_toast' },
          h('div', { className: 'item ' + toast.tone }, toast.message)) : null,
        h(Hero, { enabled: status && status.enabled !== false, onToggle: toggleGlobal }),
        h('div', { className: 'fmh_tabs' },
          TABS.map(t => h('button', {
            className: 'fmh_tab',
            'data-on': tab === t.id ? 'true' : undefined,
            onClick: () => setTab(t.id),
          }, t.label))),
        tab === 'overview' ? h(Fragment, null,
          h(StatCards, { stats }),
          h(GatewayCard, { gw: status && status.gateway, onToggleGateway: toggleGateway }),
          h(ModelsList, { models: status && status.models, max: 8 }),
          h('div', { className: 'fmh_row' },
            h(Btn, { onClick: refreshCatalog, busy: refreshing }, refreshing ? '刷新中…' : '刷新模型目录'))) : null,
        tab === 'lanes' ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
          lanes.length === 0
            ? h('div', { className: 'fmh_empty' }, '暂无免费线路数据')
            : lanes.map(lane => h(LaneCard, {
                key: lane.id, lane,
                onToggle: v => toggleLane(lane.id, v),
                onSaveUrl: (id, url) => saveLaneUrl(id, url),
              }))) : null,
        tab === 'accounts' ? h(AccountsPanel, {
          ctx, status, showToast,
          busySettings: busy,
          onToggleAccounts: toggleAccounts,
        }) : null,
        tab === 'saver' ? h(SaverView, { showToast }) : null,
        tab === 'byok' ? h(Fragment, null,
          h('div', { className: 'fmh_sectionhead' },
            h('h3', null, '自定义模型（BYOK）'),
            h('span', { className: 'hint' }, '接入任意 OpenAI 兼容服务（DeepSeek、OpenAI、OpenRouter、硅基流动、Ollama 等）')),
          editingProvider
            ? h(ProviderForm, {
                initial: editingProvider,
                submitLabel: '保存修改',
                onSubmit: submitProvider,
                onCancel: () => setEditingProvider(null),
              })
            : h('div', { className: 'fmh_row' },
                h(Btn, { primary: true, onClick: () => setEditingProvider({}) }, '添加自定义模型')),
          providers.length === 0 && !editingProvider
            ? h('div', { className: 'fmh_empty' }, '还没有自定义模型。点击「添加自定义模型」开始接入。')
            : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
                providers.map(p => h(ProviderCard, {
                  key: p.id, provider: p,
                  onToggle: toggleProvider,
                  onTest: testProvider,
                  onEdit: setEditingProvider,
                  onDelete: deleteProvider,
                })))) : null,
        tab === 'stats' ? h(Fragment, null,
          statsLoading ? h('div', { className: 'fmh_skelgrid' }, h('div', { className: 'fmh_skel' }), h('div', { className: 'fmh_skel' }), h('div', { className: 'fmh_skel' }), h('div', { className: 'fmh_skel' }))
            : h(StatsView, { stats })) : null,
        tab === 'settings' ? h(SettingsView, {
          status, onToggleGlobal: toggleGlobal, onToggleGateway: toggleGateway,
          onSavePort: savePort, onRefresh: refreshCatalog, refreshing,
        }) : null,
        h('div', { className: 'fmh_footer' },
          h('span', null, '遇到问题或有建议？'),
          h('a', {
            className: 'fmh_feedback',
            href: FEEDBACK_MAILTO,
            title: '点击打开系统默认邮箱发送反馈邮件',
          }, '反馈邮箱：' + FEEDBACK_EMAIL)))
    }

    // ── registration ─────────────────────────────────────────────────────────
    // 注意：slot 渲染函数收到的 props 里没有插件上下文 ctx（宿主不会注入），
    // 必须把 apply(ctx) 的插件 ctx 显式传给面板，面板才能拿到 connection 服务。
    function apply(ctx) {
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'free-model-hub',
        order: 55,
        label: () => 'FreeModel Hub',
      }, props => h(FreeModelHubPanel, { ...props, ctx })))
    }

    return { apply, inject: ['slots'] }
  },
})
