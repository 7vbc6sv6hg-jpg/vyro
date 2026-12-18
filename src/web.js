// Webversion: oversætter appens dataopkald til Vyros egen server (/api/strava/...).
// Appen er skrevet til Claude-forbindelser; denne bro giver samme svarformat.
(function () {
  if (window.claude) return; // kører inde i Claude: brug de rigtige forbindelser
  const ep = s => Math.floor(new Date(s).getTime() / 1000);
  let connected = null;
  // Data hentes først, når brugeren har givet samtykke (se KONTO nederst)
  let openGate; const gate = new Promise(r => { openGate = r; });
  async function get(params, refresh) {
    await gate;
    const u = '/api/strava/data?' + new URLSearchParams(Object.assign({}, params, refresh ? { r: Date.now() } : {}));
    const r = await fetch(u, { credentials: 'same-origin' });
    const body = await r.json().catch(() => ({}));
    if (r.status == 401) { connected = false; showConnect(); throw { code: 'held_export', message: 'Ikke forbundet' }; }
    if (r.status == 429) throw { code: 'rate_limited', retryable: true, retryAfterMs: 15000 };
    if (!r.ok) throw { code: body.code || 'upstream_error' };
    connected = true; hideConnect();
    return body;
  }
  const mcp = {
    async callTool(server, tool, input, o) {
      const refresh = !!(o && o.cache && o.cache.refresh);
      if (server != 'Strava') throw { code: 'held_export', message: 'Kommer snart' };
      if (tool == 'get_athlete_profile') return { payload: await get({ kind: 'athlete' }, refresh) };
      if (tool == 'get_athlete_zones') return { payload: await get({ kind: 'zones' }, refresh) };
      if (tool == 'list_activities') {
        const page = Number(input.after) || 1;
        const pl = await get({ kind: 'activities', page, after: input.range_start ? ep(input.range_start) : '', before: input.range_end ? ep(input.range_end) + 86400 : '' }, refresh);
        return { payload: { activities: pl.activities, has_next_page: pl.has_next_page, end_cursor: String(page + 1) } };
      }
      if (tool == 'get_athlete_best_efforts') return { payload: { efforts: await yearBests(Number(input.years[0]), refresh, input.top_n, input.best_effort_types) } };
      throw { code: 'tool_error' };
    }
  };

  /* ---------- Kraftkurve ud fra wattdata ----------
     Vyro analyserer turene én ad gangen (Strava tillader ca. 100 kald pr. 15 min) og husker resultatet,
     så historikken fyldes op over de første besøg. Ture med højest vægtet watt analyseres først. */
  const DUR = { GreatestPower5s: 5, GreatestPower30s: 30, GreatestPower1min: 60, GreatestPower5min: 300, GreatestPower10min: 600, GreatestPower20min: 1200, GreatestPower30min: 1800, GreatestPower1hr: 3600 };
  const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const BUDGET = 40; // analyser pr. besøg
  let job = null;
  async function yearList(yy, refresh) {
    const all = LS.get('vyro.yl', {}), c = all[yy], cy = new Date().getFullYear();
    const maxAge = yy == cy ? 6 * 3600e3 : 30 * 864e5;
    if (c && !refresh && Date.now() - c.at < maxAge) return c.list;
    const list = [];
    for (let page = 1; page <= 8; page++) {
      const pl = await get({ kind: 'activities', page, after: ep(yy + '-01-01T00:00:00'), before: ep((yy + 1) + '-01-01T00:00:00') });
      pl.activities.forEach(a => { if (/Ride/.test(a.sport_type) && a.device_watts && a.summary.moving_time >= 300)
        list.push({ id: String(a.id), d: String(a.start_local).slice(0, 10), wa: a.weighted_average_watts || a.average_watts || 0, mt: a.summary.moving_time }); });
      if (!pl.has_next_page) break;
    }
    all[yy] = { at: Date.now(), list }; LS.set('vyro.yl', all);
    return list;
  }
  function runJob(refresh) {
    if (job) return job;
    job = (async () => {
      const cy = new Date().getFullYear(), yrs = [cy, cy - 1, cy - 2], lists = {};
      for (const y of yrs) lists[y] = await yearList(y, refresh && y == cy);
      const pb = LS.get('vyro.pb', {});
      // Skiftevis fra hvert år (hårdeste ture først), så alle tre år kommer med fra første besøg
      const q = yrs.map(y => lists[y].filter(a => !pb[a.id]).sort((a, b) => b.wa - a.wa || b.mt - a.mt)), todo = [];
      for (let k = 0; todo.length < BUDGET && q.some(x => x.length); k++) { const x = q[k % q.length]; if (x.length) todo.push(x.shift()); }
      let i = 0, stop = false;
      const worker = async () => { while (!stop && i < todo.length) { const a = todo[i++];
        try { const r = await get({ kind: 'power', id: a.id }); pb[a.id] = { d: a.d, b: r.b || {} }; }
        catch (e) { if (e.code == 'rate_limited') stop = true; } } };
      await Promise.all([worker(), worker(), worker()]);
      LS.set('vyro.pb', pb);
      const tot = yrs.reduce((n, y) => n + lists[y].length, 0), done = yrs.reduce((n, y) => n + lists[y].filter(a => pb[a.id]).length, 0);
      progress(done, tot, stop);
      if (done < tot && !stop) more();
      return { lists, pb };
    })().finally(() => setTimeout(() => { job = null; }, 0));
    return job;
  }
  async function yearBests(yy, refresh, topN, types) {
    const { lists, pb } = await runJob(refresh);
    const n = Math.min(10, Math.max(1, Number(topN) || 1)), all = {};
    (lists[yy] || []).forEach(a => { const r = pb[a.id]; if (!r) return;
      for (const [k, d] of Object.entries(DUR)) { if (types && !types.includes(k)) continue; const v = r.b[d]; if (v > 0) (all[k] = all[k] || []).push({ v, d: r.d }); } });
    return Object.entries(all).flatMap(([k, xs]) => xs.sort((a, b) => b.v - a.v).slice(0, n)
      .map(x => ({ sport: 'Ride', best_effort_type: k, value: x.v, unit: 'watts', year: yy, date: x.d })));
  }
  // Næste portion efter 5 minutter, mens appen er åben (skåner Stravas fælles grænse på 200 kald pr. 15 min)
  let moreT = 0;
  function more() {
    if (moreT) return;
    moreT = setTimeout(function go() {
      if (document.hidden) { document.addEventListener('visibilitychange', go, { once: true }); return; }
      moreT = 0; window.dispatchEvent(new Event('vyro:powermore'));
    }, 5 * 60e3);
  }
  function progress(done, tot, paused) {
    const anchor = document.getElementById('ftpBars'); if (!anchor) return;
    let p = document.getElementById('pwProg');
    if (!p) { p = document.createElement('p'); p.id = 'pwProg'; p.className = 'note'; p.style.marginTop = '10px'; anchor.after(p); }
    p.hidden = done >= tot;
    const min = Math.ceil((tot - done) / BUDGET) * 5;
    p.textContent = `Vyro har analyseret ${done} af ${tot} ture med watt fra de sidste 3 år. ` + (paused ? 'Strava beder os vente lidt – resten hentes, næste gang du åbner appen.' : `Resten hentes automatisk, mens appen er åben (ca. ${min} min).`);
  }

  /* ---------- AI: coach, løbssøgning og scanning via Vyros server ---------- */
  async function post(url, body) {
    await gate;
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    if (r.status == 401) { showConnect(); throw { code: 'not_connected', text: 'Forbind Strava først – så kan coachen se din træning.' }; }
    if (r.status == 429) throw { code: 'rate_limited' };
    if (r.status == 503) throw { code: 'ai_off', text: 'Coachen er ikke slået til på serveren endnu.' };
    if (!r.ok) throw { code: 'upstream_error' };
    return r;
  }
  const MARK_D = 'ATLETENS DATA:\n', MARK_B = '\n\nATLETENS BESKED:\n';
  async function sample(hist, o) {
    const c0 = String(hist[0].content), a = c0.indexOf(MARK_D), b = c0.lastIndexOf(MARK_B);
    const context = a >= 0 && b > a ? c0.slice(a + MARK_D.length, b) : '';
    const messages = hist.map((m, i) => (i == 0 ? { role: 'user', content: b >= 0 ? c0.slice(b + MARK_B.length) : c0 } : { role: m.role, content: m.content }));
    let text = '';
    for (let turn = 0; turn < 5; turn++) {
      const r = await post('/api/ai/coach', { context, messages });
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = '', done = null, sep = text ? '\n\n' : '';
      for (;;) {
        const { value, done: end } = await rd.read();
        if (value) buf += dec.decode(value, { stream: true });
        let n;
        while ((n = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, n); buf = buf.slice(n + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type == 'text') { text += sep + ev.text; sep = ''; o.onText && o.onText({ text }); }
          else if (ev.type == 'done') done = ev;
          else if (ev.type == 'error') throw { code: ev.code };
        }
        if (end) break;
      }
      if (!done) throw { code: 'upstream_error' };
      if (done.stop_reason != 'tool_use') return { text };
      const results = [];
      for (const blk of done.content.filter(x => x.type == 'tool_use')) {
        const t = (o.tools || []).find(x => x.name == blk.name), inp = blk.input || {};
        const valid = t && Object.entries(t.inputSchema.properties).every(([k]) => typeof inp[k] == 'string' && inp[k].length < 500);
        let out, err = false;
        try { out = valid ? String(await t.execute(inp)) : 'ugyldigt input'; err = !valid; } catch { out = 'fejl'; err = true; }
        results.push({ type: 'tool_result', tool_use_id: blk.id, content: out, is_error: err });
      }
      messages.push({ role: 'assistant', content: done.content }, { role: 'user', content: results });
    }
    return { text };
  }
  const b64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
  sample.json = async (prompt, o = {}) => {
    if (o.images && o.images.length) return (await post('/api/ai/scan', { image: await b64(o.images[0]) })).json();
    const q = (String(prompt).match(/"([^"]{1,80})"/) || [])[1] || '';
    return (await post('/api/ai/race', { q })).json();
  };
  sample.limits = async () => ({ images: true, webSearch: true });

  /* ---------- Venner (Vyros egen server) ---------- */
  async function soc(method, body) {
    await gate;
    const r = await fetch('/api/social', { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw { code: out.code || 'server_error' };
    return out;
  }
  const social = {
    load: () => soc('GET'),
    save: card => soc('POST', { action: 'save', card }),
    remove: () => soc('POST', { action: 'delete' }),
    follow: code => soc('POST', { action: 'follow', code }),
    unfollow: id => soc('POST', { action: 'unfollow', id })
  };

  /* ---------- Stregkoder (Open Food Facts via Vyros server) ---------- */
  const food = {
    lookup: async code => {
      await gate;
      const r = await fetch('/api/food?code=' + encodeURIComponent(code), { credentials: 'same-origin' });
      if (r.status == 401) { showConnect(); throw { code: 'not_connected' }; }
      if (r.status == 429) throw { code: 'rate_limited' };
      if (!r.ok) throw { code: 'upstream_error' };
      return r.json();
    },
    // Telefonens egen stregkodelæser, hvis den findes (Android/Chrome) – ellers Vyros egen (iPhone/Safari).
    detector: async () => {
      const F = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
      try { if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('ean_13')) return new window.BarcodeDetector({ formats: F }); } catch {}
      const m = await import('/vendor/barcode.js');
      return new m.BarcodeDetector({ formats: F });
    }
  };
  window.claude = { use: async n => (n == 'mcp' ? mcp : n == 'sample' ? sample : n == 'social' ? social : n == 'food' ? food : null) };

  // "Forbind med Strava"-bjælke, når brugeren ikke er logget ind
  function bar() {
    let b = document.getElementById('stConnect');
    if (b) return b;
    b = document.createElement('div');
    b.id = 'stConnect';
    b.setAttribute('role', 'region');
    b.setAttribute('aria-label', 'Forbind Strava');
    b.innerHTML = '<div><b>Forbind Strava</b><span>Vyro henter dine ture, FTP, vægt og zoner – intet at udfylde.</span></div><a href="/api/strava/login">Forbind med Strava</a>';
    const st = document.createElement('style');
    st.textContent = '#stConnect{position:sticky;top:0;z-index:60;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:#1a232b;border-bottom:1px solid #26313b;padding:12px 16px;color:#eef2f5;font:15px/1.4 Inter,system-ui,sans-serif}#stConnect span{display:block;color:#93a1ad;font-size:13px}#stConnect a{background:#fc5200;color:#fff;font-weight:700;text-decoration:none;border-radius:10px;padding:10px 16px;min-height:24px;white-space:nowrap}';
    document.head.appendChild(st);
    document.body.prepend(b);
    return b;
  }
  function showConnect() { if (document.body) bar().hidden = false; else addEventListener('DOMContentLoaded', showConnect); }
  function hideConnect() { const b = document.getElementById('stConnect'); if (b) b.hidden = true; }

  // Besked efter login-forsøg
  const q = new URLSearchParams(location.search).get('strava');
  if (q) {
    const msg = { afvist: 'Du afviste adgang til Strava.', fejl: 'Forbindelsen til Strava mislykkedes – prøv igen.', 'fejl-state': 'Forbindelsen til Strava mislykkedes (login udløb eller startede på en anden adresse) – prøv igen fra samme side.', 'fejl-noegle': 'Forbindelsen til Strava mislykkedes: Strava afviste Vyros nøgle. Tjek STRAVA_CLIENT_ID og STRAVA_CLIENT_SECRET i Vercel.', 'fejl-session': 'Forbindelsen til Strava mislykkedes: SESSION_SECRET i Vercel mangler eller er for kort (mindst 32 tegn).', 'mangler-adgang': 'Vyro skal have adgang til dine aktiviteter – sæt flueben ved aktiviteter, når Strava spørger.' }[q];
    addEventListener('DOMContentLoaded', () => { if (msg) { const b = bar(); b.querySelector('span').textContent = msg; } history.replaceState(null, '', location.pathname + location.hash); });
  }
  /* ---------- KONTO: samtykke (GDPR art. 9) og synkronisering ---------- */
  const SYNC = ['vyro.races', 'klar.prods', 'vyro.mem', 'vyro.cmax', 'vyro.share', 'vyro.racesOpen', 'vyro.ftpPer', 'klar.trip'];
  const rawGet = k => Storage.prototype.getItem.call(localStorage, k);
  const rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
  let meta = LS.get('vyro.syncMeta', {}), synced = false, dirty = new Set(), pushT = 0, consent = null;
  const saveMeta = () => rawSet.call(localStorage, 'vyro.syncMeta', JSON.stringify(meta));
  function touch(k, before) {
    if (rawGet(k) === before) return;
    if (!synced) { if (!meta[k]) meta[k] = 1; saveMeta(); return; } // ændringer under opstart må ikke overskrive nyere data fra en anden telefon
    meta[k] = Date.now(); saveMeta(); dirty.add(k); clearTimeout(pushT); pushT = setTimeout(push, 1500);
  }
  Storage.prototype.setItem = function (k, v) { const b = this === localStorage && SYNC.includes(k) ? rawGet(k) : undefined; rawSet.call(this, k, v); if (b !== undefined) touch(k, b); };
  Storage.prototype.removeItem = function (k) { const b = this === localStorage && SYNC.includes(k) ? rawGet(k) : undefined; rawDel.call(this, k); if (b !== undefined) touch(k, b); };
  async function push(keep) {
    if (!synced || !dirty.size) return;
    const items = {}; dirty.forEach(k => { items[k] = { v: rawGet(k), t: meta[k] || 1 }; }); dirty.clear();
    try { const r = await fetch('/api/sync', { method: 'POST', credentials: 'same-origin', keepalive: !!keep, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) }); if (!r.ok) throw 0; }
    catch { Object.keys(items).forEach(k => dirty.add(k)); }
  }
  addEventListener('pagehide', () => push(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) push(true); });
  async function startSync() {
    SYNC.forEach(k => { if (rawGet(k) != null && !meta[k]) meta[k] = 1; });
    let items;
    try { const r = await fetch('/api/sync', { credentials: 'same-origin' }); if (!r.ok) return; items = (await r.json()).items || {}; } catch { return; }
    let applied = false;
    for (const k of SYNC) {
      const sv = items[k], lt = meta[k] || 0;
      if (sv && sv.t > lt) { if (sv.v == null) rawDel.call(localStorage, k); else rawSet.call(localStorage, k, sv.v); meta[k] = sv.t; applied = true; }
      else if (lt && (!sv || lt > sv.t)) dirty.add(k);
    }
    saveMeta(); synced = true; push();
    // Nye data fra en anden telefon: genindlæs én gang, så appen viser dem
    if (applied && !sessionStorage.getItem('vyro.syncReload')) { sessionStorage.setItem('vyro.syncReload', '1'); location.reload(); }
  }

  const CSS = '.vco{position:fixed;inset:0;z-index:95;background:rgba(5,8,11,.9);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:max(20px,env(safe-area-inset-top)) 14px 20px;font:15px/1.5 Inter,system-ui,sans-serif;color:#eef2f5}'
    + '.vcb{width:100%;max-width:460px;background:#131a20;border:1px solid #26313b;border-radius:22px;padding:22px}.vcb h2{font:800 28px/1.1 "Barlow Condensed",sans-serif;margin:0 0 8px}.vcb p{color:#93a1ad;margin:0 0 14px;font-size:14px}'
    + '.vcb label{display:grid;grid-template-columns:26px 1fr;gap:10px;align-items:start;padding:12px 0;border-top:1px solid #26313b;cursor:pointer;font-size:14px}.vcb label small{display:block;color:#93a1ad;margin-top:3px}'
    + '.vcb input{width:22px;height:22px;margin:1px 0 0;accent-color:#3ddc97}.vcb a{color:#eef2f5}.vcb .req{color:#ffc542;font-size:12px;font-weight:600}'
    + '.vcb button{width:100%;min-height:50px;border-radius:14px;border:0;font:700 16px Inter,sans-serif;cursor:pointer;margin-top:12px;background:#eef2f5;color:#0b0f13}.vcb button:disabled{opacity:.4;cursor:default}'
    + '.vcb .sec{background:transparent;color:#93a1ad;border:1px solid #26313b;font-weight:600}.vcb .dng{background:transparent;color:#ff5d6c;border:1px solid #4a2329;font-weight:600}.vcb .msg{color:#ffc542;font-size:13px;min-height:1em;margin:8px 0 0}';
  // Fjerner brugerens data fra denne telefon (ved log ud / slet), så en anden bruger ikke ser dem
  const wipe = () => SYNC.concat(['vyro.syncMeta', 'vyro.pb', 'vyro.yl', 'vyro.pw', 'klar.prof', 'vyro.chat', 'vyro.rewind', 'vyro.fb']).forEach(k => rawDel.call(localStorage, k));
  function modal(manage) {
    if (document.getElementById('vco')) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const w = document.createElement('div'); w.className = 'vco'; w.id = 'vco'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'vcH');
    w.innerHTML = '<div class="vcb"><h2 id="vcH">' + (manage ? 'Konto og samtykke' : 'Før vi går i gang') + '</h2>'
      + '<p>Vyro bruger din træning til at lave dagens pas og din fuelplan. Dine løb, produkter og indstillinger gemmes under din konto (Upstash, Frankfurt), så de følger med til en ny telefon. Strava-data gemmes ikke på serveren.</p>'
      + (manage ? '' : '<label><input type="checkbox" id="vcT"><span>Jeg er mindst 15 år og accepterer <a href="/vilkaar" target="_blank" rel="noopener">vilkårene</a> og <a href="/privatliv" target="_blank" rel="noopener">privatlivspolitikken</a>. <span class="req">Påkrævet</span></span></label>'
      + '<label><input type="checkbox" id="vcH2"><span>Jeg giver udtrykkeligt samtykke til, at Vyro behandler mine helbredsoplysninger – vægt, puls og pulszoner, watt og (når Garmin er forbundet) søvn, HRV og hvilepuls – for at lave træning og fuelplan. <span class="req">Påkrævet</span><small>GDPR art. 9, stk. 2, litra a. Du kan til enhver tid trække det tilbage ved at slette kontoen.</small></span></label>')
      + '<label><input type="checkbox" id="vcA"' + (consent && consent.ai ? ' checked' : '') + '><span>AI-coach, løbssøgning og billedscanning <small>Dine beskeder, billeder og et kort resumé af din træning sendes til Anthropic (Claude, USA) – uden navn og e-mail – og bruges ikke til at træne AI. Valgfrit: uden dette virker resten af Vyro stadig.</small></span></label>'
      + '<button type="button" id="vcOk"' + (manage ? '' : ' disabled') + '>' + (manage ? 'Gem' : 'Fortsæt') + '</button><p class="msg" id="vcMsg" aria-live="polite"></p>'
      + (manage ? '<button type="button" class="sec" id="vcOut">Log ud</button><button type="button" class="dng" id="vcDel">Slet konto og alle data</button><button type="button" class="sec" id="vcX">Luk</button>'
        : '<button type="button" class="sec" id="vcNo">Nej tak – afbryd forbindelsen</button>') + '</div>';
    document.body.appendChild(w); document.body.style.overflow = 'hidden';
    const $ = id => document.getElementById(id), close = () => { w.remove(); st.remove(); document.body.style.overflow = ''; };
    const upd = () => { if (!manage) $('vcOk').disabled = !($('vcT').checked && $('vcH2').checked); };
    if (!manage) { $('vcT').addEventListener('change', upd); $('vcH2').addEventListener('change', upd); }
    $('vcOk').addEventListener('click', async () => {
      $('vcOk').disabled = true; $('vcMsg').textContent = '';
      try {
        const r = await fetch('/api/account', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'consent', terms: true, health: true, ai: $('vcA').checked }) });
        if (!r.ok) throw 0; consent = (await r.json()).consent; close();
        if (!manage) { openGate(); startSync(); }
      } catch { $('vcMsg').textContent = 'Kunne ikke gemme – prøv igen.'; $('vcOk').disabled = false; }
    });
    if (manage) {
      $('vcX').addEventListener('click', close);
      $('vcOut').addEventListener('click', async () => { await push(); await fetch('/api/account', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) }).catch(() => {}); wipe(); location.href = '/#profil'; location.reload(); });
      $('vcDel').addEventListener('click', async () => {
        if (!confirm('Slet din Vyro-konto? Dine løb, produkter, venner og samtykke slettes på serveren, og Strava-forbindelsen afbrydes. Det kan ikke fortrydes.')) return;
        await fetch('/api/account', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete' }) }).catch(() => {});
        wipe();
        location.href = '/#profil'; location.reload();
      });
    } else $('vcNo').addEventListener('click', () => { location.href = '/api/strava/logout'; });
    setTimeout(() => (manage ? $('vcA') : $('vcT')).focus(), 50);
  }
  (async () => {
    try {
      const r = await fetch('/api/account', { credentials: 'same-origin' });
      if (r.status == 401) { openGate(); return; } // ikke logget ind: appen viser "Forbind Strava"
      if (!r.ok) { openGate(); return; }
      consent = (await r.json()).consent;
      if (consent) { openGate(); startSync(); }
      else if (document.body) modal(false); else addEventListener('DOMContentLoaded', () => modal(false));
    } catch { openGate(); }
  })();
  // Konto-link i Profil
  addEventListener('DOMContentLoaded', () => {
    const cn = document.getElementById('cnNote');
    if (cn) { const a = document.createElement('a'); a.href = '#profil'; a.id = 'vcLink'; a.textContent = 'Konto og samtykke'; a.style.cssText = 'display:inline-block;margin-top:10px;color:#93a1ad'; a.addEventListener('click', e => { e.preventDefault(); if (consent) modal(true); }); cn.after(a); }
  });
})();
