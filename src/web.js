// Webversion: oversætter appens dataopkald til VeloFeeds egen server (/api/strava/..., /api/icu) og importerede filer.
// Appen er skrevet til Claude-forbindelser; denne bro giver samme svarformat.
// Kilder: Strava, Intervals.icu (Garmin, Wahoo, COROS, Polar, Suunto …) og .fit/Strava-arkiv importeret på telefonen.
(function () {
  if (window.claude) return; // kører inde i Claude: brug de rigtige forbindelser
  const ep = s => Math.floor(new Date(s).getTime() / 1000);
  let connected = null;
  let prov = { strava: false, icu: false }; // sættes ud fra /api/account
  window.VYRO_NOAI = true; // Strava-data må ikke sendes til AI – slås kun fra, når kontoen er læst og Strava ikke er forbundet
  window.VYRO_WEB = true;
  /* Stravas API-regler: data fra Strava (og tal regnet ud fra dem) må højst gemmes i 7 dage og ikke blandes med andre kilder.
     Her ryddes telefonens mellemlager, før appen læser det. Lister og oversigter får kortere tid, så ture slettet på Strava forsvinder inden 48 timer. */
  const DAY = 864e5, KEEP = { 'vyro.pb': 7, 'vyro.yl': 1, 'vyro.pw': 1, 'vyro.rewind': 1, 'klar.prof': 7, 'vyro.skip': 7 }, STAMP = 'vyro.stAt';
  const rd = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  function expire(all) {
    const at = rd(STAMP) || {}, now = Date.now(), old = (t, d) => !(t > 0) || now - t >= d * DAY || t > now + DAY;
    for (const [k, d] of Object.entries(KEEP)) {
      const v = rd(k); if (v == null) continue;
      if (all) { localStorage.removeItem(k); continue; }
      if (k == 'vyro.pb' || k == 'vyro.yl') { const n = Object.fromEntries(Object.entries(v).filter(([, x]) => x && !old(x.at, d))); if (Object.keys(n).length != Object.keys(v).length) localStorage.setItem(k, JSON.stringify(n)); }
      else if (old(k == 'vyro.pw' || k == 'vyro.rewind' ? v.at : at[k], d)) localStorage.removeItem(k);
    }
  }
  try { expire(); } catch {}
  // Står appen åben længe, hentes alt forfra, når man vender tilbage
  const born = Date.now(); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - born > DAY) location.reload(); });
  // Data hentes først, når brugeren har givet samtykke (se KONTO nederst)
  let openGate; const gate = new Promise(r => { openGate = r; });
  // Kilden: enten Strava eller "egne" data (Intervals.icu og importerede filer) – aldrig begge på én gang
  const hasOwn = () => prov.icu || imp().acts.length > 0;
  const source = () => !prov.strava ? 'own' : !hasOwn() ? 'strava' : rd('vyro.src') || (prov.icu ? 'own' : 'strava');
  const useSt = () => prov.strava && source() == 'strava', useIcu = () => prov.icu && !useSt(), files = () => useSt() ? [] : imp().acts;
  async function get(params, refresh) {
    await gate;
    if (!useSt()) throw { code: 'held_export', message: 'Strava er ikke forbundet' };
    const u = '/api/strava/data?' + new URLSearchParams(Object.assign({}, params, refresh ? { r: Date.now() } : {}));
    const r = await fetch(u, { credentials: 'same-origin' });
    const body = await r.json().catch(() => ({}));
    if (r.status == 401) { connected = false; prov.strava = false; showConnect(); throw { code: 'held_export', message: 'Ikke forbundet' }; }
    if (r.status == 429) throw { code: 'rate_limited', retryable: true, retryAfterMs: 15000 };
    if (!r.ok) throw { code: body.code || 'upstream_error' };
    connected = true; hideConnect();
    return body;
  }
  // Intervals.icu via VeloFeeds server (nøglen ligger krypteret i login-cookien)
  async function icu(params, refresh) {
    await gate;
    if (!useIcu()) throw { code: 'held_export', message: 'Intervals.icu er ikke forbundet' };
    const r = await fetch('/api/icu?' + new URLSearchParams(Object.assign({}, params, refresh ? { r: Date.now() } : {})), { credentials: 'same-origin' });
    const body = await r.json().catch(() => ({}));
    if (r.status == 401) { if (body.code == 'icu_key') throw { code: 'held_export', message: 'Intervals.icu afviste nøglen – forbind igen under Profil' }; prov.icu = false; throw { code: 'held_export', message: 'Intervals.icu er ikke forbundet' }; }
    if (r.status == 429) throw { code: 'rate_limited' };
    if (!r.ok) throw { code: body.code || 'upstream_error' };
    return body;
  }
  function aiNote() {
    const q = document.getElementById('coachNote'); if (!q || !useSt() || document.getElementById('coachSrc')) return;
    const n = document.createElement('p'); n.className = 'note'; n.id = 'coachSrc'; n.style.marginTop = '8px';
    n.innerHTML = 'Stravas regler tillader ikke, at en AI ser dine Strava-ture. Coachen kender din kalender, dine løb og det, du selv skriver.' + (hasOwn() ? ' Vælg dit ur eller dine egne filer som kilde under <a href="#profil" style="color:inherit">Profil</a>, hvis den skal se dine ture.' : ' Vil du have råd ud fra dine ture, så <a href="#profil" style="color:inherit">forbind dit ur via Intervals.icu</a>.');
    q.after(n);
  }
  // Importerede filer (gemmes kun på telefonen)
  const imp = () => { try { return JSON.parse(localStorage.getItem('vyro.imp')) || { acts: [] }; } catch { return { acts: [] }; } };
  const impAct = a => ({ id: a.id, name: a.name, sport_type: a.sport, start_local: a.start, trainer: !!a.trainer, average_watts: a.aw, weighted_average_watts: a.wa, device_watts: Object.keys(a.b || {}).length > 0,
    summary: { moving_time: a.mt, relative_effort: null, distance: a.dist, elevation_gain: a.elev } });
  const srcName = () => (useSt() ? 'Strava' : useIcu() ? 'Intervals.icu' : '') || (imp().acts.length ? 'Dine filer' : 'Strava');
  // Samme tur fra flere kilder tæller én gang (start inden for 10 min og næsten samme varighed). Intervals.icu > filer. (Strava blandes aldrig med andre.)
  const mins = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) / 60e3 : NaN; };
  function merge(lists) {
    const out = [];
    for (const list of lists) for (const a of list) {
      const t = mins(a.start_local), mt = Number(a.summary && a.summary.moving_time) || 0;
      if (out.some(b => Math.abs(mins(b.start_local) - t) <= 10 && Math.abs((Number(b.summary.moving_time) || 0) - mt) <= Math.max(120, mt * .1))) continue;
      out.push(a);
    }
    return out.sort((a, b) => String(b.start_local).localeCompare(String(a.start_local)));
  }
  async function allActivities(input, refresh) {
    const from = input.range_start ? String(input.range_start).slice(0, 10) : '', to = input.range_end ? String(input.range_end).slice(0, 10) : '';
    const lists = [], errs = [];
    if (useSt()) try {
      const st = [];
      for (let page = 1; page <= 8; page++) {
        const pl = await get({ kind: 'activities', page, after: input.range_start ? ep(input.range_start) : '', before: input.range_end ? ep(input.range_end) + 86400 : '' }, refresh);
        st.push(...pl.activities); if (!pl.has_next_page) break;
      }
      lists.push(st);
    } catch (e) { errs.push(e); }
    if (useIcu()) try { lists.push((await icu({ kind: 'activities', oldest: from, newest: to }, refresh)).activities); } catch (e) { errs.push(e); }
    const im = files().filter(a => (!from || a.start.slice(0, 10) >= from) && (!to || a.start.slice(0, 10) <= to)).map(impAct);
    if (files().length) lists.push(im);
    // Strava-ture må ikke nå coachen
    if (!to || to >= new Date().toISOString().slice(0, 10)) window.VYRO_AIACTS = useSt() ? [] : merge(lists);
    if (!lists.length) { showConnect(); throw errs[0] || { code: 'held_export', message: 'Ikke forbundet' }; }
    return merge(lists);
  }
  const mcp = {
    async callTool(server, tool, input, o) {
      const refresh = !!(o && o.cache && o.cache.refresh);
      await gate; // kilderne (prov) kendes først, når kontoen er læst
      window.VYRO_SRC = srcName();
      if (server == 'athletedata') {
        // Søvn, HRV og hvilepuls fra uret via Intervals.icu
        if (tool == 'get_daily_metrics' && useIcu()) return { payload: { rows: (await icu({ kind: 'wellness', days: input.days || 42 }, refresh)).rows, via: 'Intervals.icu' } };
        if (tool == 'get_planned_workouts' && useIcu()) return { payload: { workouts: [] } };
        throw { code: 'held_export', message: tool == 'push_workout_to_watch' ? 'Kommer snart' : 'Forbind Intervals.icu' };
      }
      if (server != 'Strava') throw { code: 'held_export', message: 'Kommer snart' };
      // Profil og zoner fra den valgte kilde
      const either = async (kind, map) => { if (useSt()) return { payload: await get({ kind }, refresh) }; return { payload: map(await icu({ kind: 'profile' }, refresh)) }; };
      if (tool == 'get_athlete_profile') return either('athlete', p => ({ athlete: { first_name: p.first_name, weight: p.weight, ftp: p.ftp } }));
      if (tool == 'get_athlete_zones') return either('zones', p => ({ ftp: p.ftp, heart_rate_zones: p.heart_rate_zones, power_zones: p.power_zones }));
      if (tool == 'list_activities') {
        if (Number(input.after) > 1) return { payload: { activities: [], has_next_page: false } };
        return { payload: { activities: await allActivities(input, refresh), has_next_page: false, via: srcName() } };
      }
      if (tool == 'get_athlete_best_efforts') return { payload: { efforts: await yearBests(Number(input.years[0]), refresh, input.top_n, input.best_effort_types) } };
      throw { code: 'tool_error' };
    }
  };

  /* ---------- Kraftkurve ud fra wattdata ----------
     VeloFeed analyserer turene én ad gangen (Strava tillader ca. 100 kald pr. 15 min) og husker resultatet i højst 7 dage.
     For at spare på kaldene ses kun på de 40 vigtigste ture pr. år: de to hårdeste i hver måned og ellers årets hårdeste. */
  const DUR = { GreatestPower5s: 5, GreatestPower30s: 30, GreatestPower1min: 60, GreatestPower5min: 300, GreatestPower10min: 600, GreatestPower20min: 1200, GreatestPower30min: 1800, GreatestPower1hr: 3600 };
  const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const BUDGET = 40, PERYEAR = 40; // analyser pr. besøg og ture pr. år
  function pick(list) {
    const m = {}, top = [], rest = [];
    list.slice().sort((a, b) => b.wa - a.wa || b.mt - a.mt).forEach(a => { const k = a.d.slice(0, 7); m[k] = (m[k] || 0) + 1; (m[k] <= 2 ? top : rest).push(a); });
    return top.concat(rest).slice(0, PERYEAR);
  }
  let job = null;
  async function yearList(yy, refresh) {
    const all = LS.get('vyro.yl', {}), c = all[yy], cy = new Date().getFullYear();
    const maxAge = yy == cy ? 6 * 3600e3 : DAY;
    if (c && !refresh && Date.now() - c.at < maxAge) return c.list;
    if (!useSt()) return [];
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
      for (const y of yrs) lists[y] = pick(await yearList(y, refresh && y == cy));
      const pb = LS.get('vyro.pb', {}), ids = new Set(yrs.flatMap(y => lists[y].map(a => a.id)));
      Object.keys(pb).forEach(id => { if (!ids.has(id)) delete pb[id]; }); // slettet på Strava eller ikke længere valgt
      // Skiftevis fra hvert år (hårdeste ture først), så alle tre år kommer med fra første besøg
      const q = yrs.map(y => lists[y].filter(a => !pb[a.id]).sort((a, b) => b.wa - a.wa || b.mt - a.mt)), todo = [];
      for (let k = 0; todo.length < BUDGET && q.some(x => x.length); k++) { const x = q[k % q.length]; if (x.length) todo.push(x.shift()); }
      let i = 0, stop = false;
      const worker = async () => { while (!stop && i < todo.length) { const a = todo[i++];
        try { const r = await get({ kind: 'power', id: a.id }); pb[a.id] = { d: a.d, b: r.b || {}, at: Date.now() }; }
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
    const n = Math.min(10, Math.max(1, Number(topN) || 1)), all = {}, errs = [];
    const add = (b, dOf) => { for (const [k, d] of Object.entries(DUR)) { if (types && !types.includes(k)) continue; const v = b[d]; if (v > 0) (all[k] = all[k] || []).push({ v, d: dOf(d) }); } };
    let any = false;
    if (useSt()) try { const { lists, pb } = await runJob(refresh); any = true; (lists[yy] || []).forEach(a => { const r = pb[a.id]; if (r) add(r.b, () => r.d); }); } catch (e) { errs.push(e); }
    // Intervals.icu: bedste watt pr. måned (med dato)
    if (useIcu()) try { (await icu({ kind: 'curves', year: yy }, refresh)).months.forEach(m => add(m.b, d => m.d[d])); any = true; } catch (e) { errs.push(e); }
    // Importerede .fit-filer
    const im = files().filter(a => a.start.slice(0, 4) == String(yy) && /Ride/.test(a.sport));
    if (files().length) { any = true; im.forEach(a => add(a.b || {}, () => a.start.slice(0, 10))); }
    if (!any) throw errs[0] || { code: 'held_export', message: 'Ikke forbundet' };
    // Samme præstation fra flere kilder tæller én gang
    for (const k of Object.keys(all)) { const seen = new Set(); all[k] = all[k].filter(x => { const key = x.d + '|' + x.v; return !seen.has(key) && seen.add(key); }); }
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
    p.textContent = `VeloFeed har analyseret ${done} af de ${tot} vigtigste ture med watt fra de sidste 3 år. ` + (paused ? 'Strava beder os vente lidt – resten hentes, næste gang du åbner appen.' : `Resten hentes automatisk, mens appen er åben (ca. ${min} min).`);
  }

  /* ---------- AI: coach, løbssøgning og scanning via VeloFeeds server ---------- */
  async function post(url, body) {
    await gate;
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
    if (r.status == 401) { showConnect(); throw { code: 'not_connected', text: 'Forbind Strava først – så kan coachen se din træning.' }; }
    if (r.status == 403) {
      // Mangler samtykke: appen viser teksten med en knap til "Konto og samtykke" (data-consent, se KONTO nederst)
      const b = await r.json().catch(() => ({}));
      if (b.code == 'ai_consent' || b.code == 'consent_required') throw { code: 'ai_consent', text: b.code == 'ai_consent' ? 'AI-funktionerne er slået fra, fordi du ikke har sagt ja til dem.' : 'VeloFeed mangler dit samtykke.' };
    }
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
    const image = o.images && o.images.length ? await b64(o.images[0]) : undefined;
    let text = '';
    for (let turn = 0; turn < 5; turn++) {
      const r = await post('/api/ai/coach', { context, messages, image });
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
        const valid = t && Object.entries(t.inputSchema.properties).every(([k, d]) => d.type == 'number' ? typeof inp[k] == 'number' && Number.isFinite(inp[k]) : typeof inp[k] == 'string' && inp[k].length < 500);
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

  /* ---------- Venner (VeloFeeds egen server) ---------- */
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

  /* ---------- Stregkoder (Open Food Facts via VeloFeeds server) ---------- */
  const food = {
    lookup: async code => {
      await gate;
      const r = await fetch('/api/food?code=' + encodeURIComponent(code), { credentials: 'same-origin' });
      if (r.status == 401) { showConnect(); throw { code: 'not_connected' }; }
      if (r.status == 429) throw { code: 'rate_limited' };
      if (!r.ok) throw { code: 'upstream_error' };
      return r.json();
    },
    // Telefonens egen stregkodelæser, hvis den findes (Android/Chrome) – ellers VeloFeeds egen (iPhone/Safari).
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
    b.setAttribute('aria-label', 'Forbind din træning');
    b.innerHTML = '<div><b>Forbind din træning</b><span>Så passer fuelplanen og træningen til dig – intet at udfylde.</span></div><div class="stc"><a href="/api/strava/login">Forbind med Strava</a><a href="#profil" class="alt" id="stAlt">Garmin, Wahoo m.fl.</a></div>';
    if (icuOauth) b.querySelector('#stAlt').href = '/api/icu/login';
    b.querySelector('#stAlt').addEventListener('click', () => icuOauth || setTimeout(() => { const c = document.querySelector('[data-jconn]'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80));
    const st = document.createElement('style');
    st.textContent = '#stConnect{position:sticky;top:0;z-index:60;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:#1a232b;border-bottom:1px solid #26313b;padding:12px 16px;color:#eee8dd;font:15px/1.4 Inter,system-ui,sans-serif}#stConnect span{display:block;color:#939ca1;font-size:13px}#stConnect a{background:#fc5200;color:#fff;font-weight:700;text-decoration:none;border-radius:10px;padding:10px 16px;min-height:24px;white-space:nowrap}#stConnect .stc{display:flex;gap:8px;flex-wrap:wrap}#stConnect a.alt{background:transparent;border:1px solid #3a4651;color:#eee8dd}';
    document.head.appendChild(st);
    document.body.prepend(b);
    return b;
  }
  function showConnect() { if (prov.icu || imp().acts.length) return; if (document.body) bar().hidden = false; else addEventListener('DOMContentLoaded', showConnect); }
  function hideConnect() { const b = document.getElementById('stConnect'); if (b) b.hidden = true; }

  // Besked efter login-forsøg
  const q = new URLSearchParams(location.search).get('strava');
  if (q) {
    const msg = { afvist: 'Du afviste adgang til Strava.', fejl: 'Forbindelsen til Strava mislykkedes – prøv igen.', 'fejl-state': 'Forbindelsen til Strava mislykkedes (login udløb eller startede på en anden adresse) – prøv igen fra samme side.', 'fejl-noegle': 'Forbindelsen til Strava mislykkedes: Strava afviste VeloFeeds nøgle. Fejlen er hos os – prøv igen senere.', 'fejl-session': 'Forbindelsen til Strava mislykkedes på grund af en fejl hos VeloFeed – prøv igen senere.', 'mangler-adgang': 'VeloFeed skal have adgang til dine aktiviteter – sæt flueben ved aktiviteter, når Strava spørger.' }[q];
    addEventListener('DOMContentLoaded', () => { if (msg) { const b = bar(); b.querySelector('span').textContent = msg; } history.replaceState(null, '', location.pathname + location.hash); });
  }
  const qi = new URLSearchParams(location.search).get('icu');
  if (qi) {
    const msg = { afvist: 'Du afviste adgang hos Intervals.icu.', fejl: 'Forbindelsen til Intervals.icu mislykkedes – prøv igen.', 'anden-konto': 'Du er logget ind med en anden Intervals.icu-konto. Log ud under "Konto og samtykke" først.', 'ikke-klar': 'Forbindelsen til Garmin, Wahoo m.fl. er ikke slået til endnu.' }[qi];
    addEventListener('DOMContentLoaded', () => { if (msg) { const b = bar(); b.hidden = false; b.querySelector('span').textContent = msg; } history.replaceState(null, '', location.pathname + location.hash); });
  }
  /* ---------- KONTO: samtykke (GDPR art. 9) og synkronisering ---------- */
  const SYNC = ['vyro.races', 'klar.prods', 'vyro.mem', 'vyro.cmax', 'vyro.share', 'vyro.racesOpen', 'vyro.ftpPer', 'vyro.calMov', 'vyro.onb', 'vyro.kg', 'vyro.avail', 'vyro.short'];
  const rawGet = k => Storage.prototype.getItem.call(localStorage, k);
  const rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
  let meta = LS.get('vyro.syncMeta', {}), synced = false, dirty = new Set(), pushT = 0, consent = null;
  const saveMeta = () => rawSet.call(localStorage, 'vyro.syncMeta', JSON.stringify(meta));
  function touch(k, before) {
    if (rawGet(k) === before) return;
    if (!synced) { if (!meta[k]) meta[k] = 1; saveMeta(); return; } // ændringer under opstart må ikke overskrive nyere data fra en anden telefon
    meta[k] = Date.now(); saveMeta(); dirty.add(k); clearTimeout(pushT); pushT = setTimeout(push, 1500);
  }
  Storage.prototype.setItem = function (k, v) { const b = this === localStorage && SYNC.includes(k) ? rawGet(k) : undefined; rawSet.call(this, k, v); if (b !== undefined) touch(k, b); if (this === localStorage && (k == 'klar.prof' || k == 'vyro.skip')) rawSet.call(this, STAMP, JSON.stringify({ ...rd(STAMP), [k]: Date.now() })); };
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

  const CSS = '.vco{position:fixed;inset:0;z-index:95;background:rgba(5,8,11,.9);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:max(20px,env(safe-area-inset-top)) 14px 20px;font:15px/1.5 Inter,system-ui,sans-serif;color:#eee8dd}'
    + '.vcb{width:100%;max-width:460px;background:#131a20;border:1px solid #26313b;border-radius:22px;padding:22px}.vcb h2{font:800 28px/1.1 "Barlow Condensed",sans-serif;margin:0 0 8px}.vcb p{color:#939ca1;margin:0 0 14px;font-size:14px}'
    + '.vcb label{display:grid;grid-template-columns:26px 1fr;gap:10px;align-items:start;padding:12px 0;border-top:1px solid #26313b;cursor:pointer;font-size:14px}.vcb label small{display:block;color:#939ca1;margin-top:3px}'
    + '.vcb input{width:22px;height:22px;margin:1px 0 0;accent-color:#c27a48}.vcb a{color:#eee8dd}.vcb .req{color:#d4a373;font-size:12px;font-weight:600}'
    + '.vcb button{width:100%;min-height:50px;border-radius:14px;border:0;font:700 16px Inter,sans-serif;cursor:pointer;margin-top:12px;background:#eee8dd;color:#0e1012}.vcb button:disabled{opacity:.4;cursor:default}'
    + '.vcb .sec{background:transparent;color:#939ca1;border:1px solid #26313b;font-weight:600}.vcb .dng{background:transparent;color:#c98a8a;border:1px solid #4a2329;font-weight:600}.vcb .msg{color:#d4a373;font-size:13px;min-height:1em;margin:8px 0 0}';
  // Fjerner brugerens data fra denne telefon (ved log ud / slet), så en anden bruger ikke ser dem
  const wipe = () => SYNC.concat(['vyro.skip', 'klar.trip', STAMP, 'vyro.src', 'vyro.srcWas', 'vyro.syncMeta', 'vyro.pb', 'vyro.yl', 'vyro.pw', 'klar.prof', 'vyro.chat', 'vyro.rewind', 'vyro.fb', 'vyro.imp', 'vyro.wx', 'vyro.wxc']).forEach(k => rawDel.call(localStorage, k));
  function modal(manage) {
    if (document.getElementById('vco')) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const w = document.createElement('div'); w.className = 'vco'; w.id = 'vco'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'vcH');
    w.innerHTML = '<div class="vcb"><h2 id="vcH">' + (manage ? 'Konto og samtykke' : 'Før vi går i gang') + '</h2>'
      + '<p>VeloFeed bruger din træning til at lave dagens pas og din fuelplan. Dine løb, produkter og indstillinger gemmes under din konto (Upstash, Frankfurt), så de følger med til en ny telefon. Data fra Strava og Intervals.icu gemmes ikke på serveren, og importerede filer bliver på din telefon.</p>'
      + '<p>VeloFeed læser dine ture, watt, puls, vægt og zoner direkte fra Strava eller Intervals.icu, når du bruger appen. Du kan trække samtykket tilbage og få alt slettet her eller ved at skrive til <a href="mailto:velofeedapp@gmail.com">velofeedapp@gmail.com</a>. Du får en skriftlig bekræftelse, når det er slettet.</p>'
      + (manage ? '' : '<label><input type="checkbox" id="vcT"><span>Jeg er mindst 15 år og accepterer <a href="/vilkaar" target="_blank" rel="noopener">vilkårene</a> og <a href="/privatliv" target="_blank" rel="noopener">privatlivspolitikken</a>. <span class="req">Påkrævet</span></span></label>'
      + '<label><input type="checkbox" id="vcH2"><span>Jeg giver udtrykkeligt samtykke til, at VeloFeed behandler mine helbredsoplysninger – vægt, puls og pulszoner, watt og (når dit ur er forbundet via Intervals.icu) søvn, HRV og hvilepuls – for at lave træning og fuelplan. <span class="req">Påkrævet</span><small>GDPR art. 9, stk. 2, litra a. Du kan til enhver tid trække det tilbage ved at slette kontoen under Profil → Konto og samtykke.</small></span></label>')
      + '<label><input type="checkbox" id="vcA"' + (consent && consent.ai ? ' checked' : '') + '><span>AI-coach, løbssøgning og billedscanning <small>Dine beskeder, billeder og et kort resumé af din træning (aldrig data fra Strava) sendes til Anthropic (Claude, USA) – uden navn og e-mail – og bruges ikke til at træne AI. Valgfrit: uden dette virker resten af VeloFeed stadig.</small></span></label>'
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
        if (!r.ok) throw 0; consent = (await r.json()).consent; close(); linkUpd();
        if (consent && consent.ai) document.querySelectorAll('[data-consent]').forEach(x => x.replaceWith('AI er slået til nu – prøv igen.'));
        if (!manage) { openGate(); startSync(); }
      } catch { $('vcMsg').textContent = 'Kunne ikke gemme – prøv igen.'; $('vcOk').disabled = false; }
    });
    if (manage) {
      $('vcX').addEventListener('click', close);
      $('vcOut').addEventListener('click', async () => { await push(); await fetch('/api/account', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) }).catch(() => {}); wipe(); location.href = '/#profil'; location.reload(); });
      $('vcDel').addEventListener('click', async () => {
        if (!confirm('Slet din VeloFeed-konto? Dine løb, produkter, venner og samtykke slettes på serveren, forbindelserne afbrydes, og importerede filer fjernes fra telefonen. Det kan ikke fortrydes.')) return;
        $('vcDel').disabled = true; $('vcMsg').textContent = 'Sletter …';
        synced = false; clearTimeout(pushT); // intet må gemmes igen undervejs
        const r = await fetch('/api/account', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete' }) }).then(x => x.ok ? x.json() : null).catch(() => null);
        if (!r) { synced = true; $('vcDel').disabled = false; $('vcMsg').textContent = 'Kontoen blev ikke slettet. Prøv igen, eller skriv til velofeedapp@gmail.com.'; return; }
        sessionStorage.setItem('vyro.del', '1'); wipe();
        location.href = '/?konto=' + (r.revoked === false ? 'slettet-strava' : 'slettet') + '#profil';
      });
    } else $('vcNo').addEventListener('click', () => { sessionStorage.setItem('vyro.del', '1'); location.href = '/api/strava/logout'; });
    setTimeout(() => (manage ? $('vcA') : $('vcT')).focus(), 50);
  }
  // Skriftlig bekræftelse på sletning (Stravas regel 2.5) – vises, når siden åbner igen uden login
  const kq = new URLSearchParams(location.search).get('konto');
  if (kq) addEventListener('DOMContentLoaded', () => {
    if (!['fejl', 'slettet', 'slettet-strava'].includes(kq)) return;
    const okk = kq != 'fejl';
    fetch('/api/account', { credentials: 'same-origin' }).then(r => r.status == 401, () => false).then(out => {
      history.replaceState(null, '', location.pathname + location.hash);
      const mine = sessionStorage.getItem('vyro.del'); sessionStorage.removeItem('vyro.del');
      if (okk && (!out || !mine)) return; // linket er ikke fra en sletning startet her på telefonen
      if (okk) wipe();
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const w = document.createElement('div'); w.className = 'vco'; w.id = 'vcoDel'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'vdH');
      w.innerHTML = '<div class="vcb"><h2 id="vdH">' + (okk ? 'Din konto er slettet' : 'Kontoen blev ikke slettet') + '</h2><p>' + (okk
        ? 'Bekræftelse, ' + new Date().toLocaleString('da-DK', { dateStyle: 'long', timeStyle: 'short' }) + ': Alt, VeloFeed havde gemt om dig, er slettet på serveren og på denne telefon – dine løb, indstillinger, samtykke og venneprofil.</p><p>' + (kq == 'slettet-strava' ? 'Strava bekræftede ikke, at adgangen er fjernet. Fjern selv VeloFeed på <a href="https://www.strava.com/settings/apps" target="_blank" rel="noopener">strava.com/settings/apps</a>.' : 'VeloFeed har ikke længere adgang til din træning.') + ' Tag et skærmbillede, hvis du vil gemme bekræftelsen.'
        : 'Noget gik galt, og intet er bekræftet slettet. Prøv igen, eller skriv til <a href="mailto:velofeedapp@gmail.com">velofeedapp@gmail.com</a>.') + '</p><button type="button" id="vdOk">Luk</button></div>';
      document.body.appendChild(w); document.getElementById('vdOk').addEventListener('click', () => okk ? location.reload() : w.remove()); document.getElementById('vdOk').focus();
    });
  });
  /* ---------- FORBINDELSER: Intervals.icu og import af filer (Profil) ---------- */
  const CCSS = '[data-jconn]{scroll-margin-top:190px}.vcx{display:grid;gap:10px;margin-top:8px;background:var(--p2);border-radius:14px;padding:14px}.vcx p{font-size:13px;color:var(--mute);margin:0}.vcx a{color:var(--ink)}'
    + '.vcx input[type=text],.vcx input[type=password]{min-height:46px;border-radius:12px;border:1px solid var(--line);background:#0d1217;color:var(--ink);font:16px Inter,sans-serif;padding:0 12px;width:100%;box-sizing:border-box}'
    + '.vcx label{display:grid;gap:4px;font-size:13px;color:var(--mute)}.vcx .row{display:flex;gap:8px;flex-wrap:wrap}.vcx button{background:var(--ink);color:#0e1012}.vcx button.ghost{background:transparent;color:var(--mute)}'
    + '.vcx .msg{color:var(--easy);min-height:1em}.vcx .msg.ok{color:var(--go)}.vcx summary{cursor:pointer;font-weight:600;min-height:32px;display:flex;align-items:center}.vcfile{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:var(--ink);color:#0e1012;border-radius:14px;min-height:46px;padding:0 18px;font-weight:600;cursor:pointer}'
    + '.vcgo{display:flex;align-items:center;justify-content:center;min-height:50px;border-radius:14px;background:var(--go);color:#0e1012!important;font-weight:700;text-decoration:none;text-align:center;padding:0 16px}.vcx details summary{font-weight:500;color:var(--mute);font-size:14px}'
    + '.vcfile input{position:absolute;inset:0;opacity:0;cursor:pointer}.vcfile:focus-within{outline:2px solid var(--go);outline-offset:2px}';
  const ICON = { icu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M3 17l4-6 4 3 4-8 6 9"/></svg>',
    file: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>' };
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const jpost = (url, b) => fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  let icuOauth = false;
  const icuCfg = fetch('/api/icu?kind=config').then(r => r.json()).then(c => { icuOauth = !!c.oauth; }).catch(() => {});
  async function connUi() {
    if (document.readyState == 'loading') { addEventListener('DOMContentLoaded', connUi, { once: true }); return; }
    await icuCfg;
    const alt = document.getElementById('stAlt'); if (alt && icuOauth) alt.href = '/api/icu/login';
    const card = document.querySelector('[data-jconn] .list'); if (!card) return;
    if (!document.getElementById('vcxCss')) { const st = document.createElement('style'); st.id = 'vcxCss'; st.textContent = CCSS; document.head.appendChild(st); }
    const g = document.querySelector('#cnGa'); if (g) { const t = g.parentElement.querySelector('p'); if (t) t.textContent = 'Søvn, HRV og hvilepuls via Intervals.icu'; }
    const z = document.querySelector('#cnZw'); if (z) { const t = z.parentElement.querySelector('p'); if (t) t.textContent = 'Ture via Strava eller Intervals.icu · dagens pas som .zwo-fil'; }
    let box = document.getElementById('vcx');
    if (!box) { box = document.createElement('div'); box.id = 'vcx'; card.after(box); }
    const n = imp().acts.length, last = n ? imp().acts[0].start.slice(0, 10) : '';
    box.innerHTML = (prov.strava && hasOwn() ? '<div class="vcx" id="srcBox"><p><b>Kilde til dine ture.</b> Stravas regler tillader ikke, at deres data blandes med andre, så vælg én.' + (useSt() ? ' Coachen kan ikke se Strava-ture.' : '') + '</p><div class="seg srcs" role="group" aria-label="Kilde"><button type="button" data-src="strava" aria-pressed="' + useSt() + '">Strava</button><button type="button" data-src="own" aria-pressed="' + !useSt() + '">' + (prov.icu ? 'Dit ur' + (n ? ' + filer' : '') : 'Dine filer') + '</button></div><style>#srcBox .srcs button{margin:0;background:transparent;color:#939ca1;border:1px solid #2a3136}#srcBox .srcs button[aria-pressed=true]{background:#eee8dd;color:#0e1012;border-color:#eee8dd}</style></div>' : '')
      + (prov.strava ? '<p class="note" style="margin-top:8px"><a href="https://www.strava.com/athlete/training" target="_blank" rel="noopener" style="color:inherit">Åbn din Strava-konto</a> · <a href="https://www.strava.com/settings/apps" target="_blank" rel="noopener" style="color:inherit">Styr adgangen hos Strava</a></p>' : '')
      + '<div class="list" style="margin-top:8px">'
      + '<div class="cn"><div class="ic" style="background:#e8eef3">' + ICON.icu + '</div><div><strong>Intervals.icu</strong><p>Garmin, Wahoo, COROS, Polar, Suunto: ture, watt, søvn og HRV</p></div><span class="badge' + (prov.icu ? ' ok' : '') + '" id="cnIc">' + (prov.icu ? 'Forbundet' : 'Ikke forbundet') + '</span></div>'
      + '<div class="cn"><div class="ic" style="background:#c9d4dd">' + ICON.file + '</div><div><strong>Importér filer</strong><p>.fit-filer eller hele dit Strava-arkiv (.zip)</p></div><span class="badge' + (n ? ' ok' : '') + '" id="cnImp">' + (n ? n + ' ture' : 'Ingen') + '</span></div></div>'
      + (prov.icu
        ? '<div class="vcx"><p>VeloFeed henter dine ture, watt, FTP, zoner, søvn, HRV og hvilepuls fra Intervals.icu. Nøglen ligger krypteret i din login-cookie og gemmes ikke i databasen.</p><div class="row"><button type="button" class="ghost" id="icuOff">Afbryd Intervals.icu</button></div><p class="msg" id="icuMsg" aria-live="polite"></p></div>'
        : '<div class="vcx" id="icuBox">' + (icuOauth
            ? '<a class="vcgo" id="icuGoO" href="/api/icu/login">Forbind Garmin, Wahoo, COROS m.fl.</a><p>Ét tryk: du logger ind hos Intervals.icu (gratis) og trykker "Tillad". Har du ikke en konto, opretter du den undervejs og forbinder dit ur dér.</p>'
            : '<p><b>Garmin, Wahoo, COROS, Polar og Suunto</b> kommer med ét tryk snart. Indtil da kan du forbinde via Intervals.icu nedenfor.</p>')
          + '<details' + (icuOauth ? '' : ' open') + ' id="icuAdv"><summary>' + (icuOauth ? 'Avanceret: brug API-nøgle' : 'Forbind med Intervals.icu-nøgle') + '</summary>'
          + '<p>1. Opret en gratis konto på <a href="https://intervals.icu" target="_blank" rel="noopener">intervals.icu</a> og forbind dit ur dér.<br>2. Gå til <a href="https://intervals.icu/settings" target="_blank" rel="noopener">intervals.icu/settings</a> → <b>Developer Settings</b> og kopiér din <b>API Key</b>.<br>3. Indsæt den her.</p>'
          + '<form id="icuF" class="vcx" style="padding:0;background:none"><label>API-nøgle<input type="password" id="icuKey" autocomplete="off" spellcheck="false" required minlength="8" maxlength="80"></label>'
          + '<label>Atlet-id (valgfrit, fx i123456)<input type="text" id="icuId" autocomplete="off" spellcheck="false" maxlength="13" inputmode="text"></label>'
          + '<div class="row"><button type="submit" id="icuGo">Forbind</button></div><p class="msg" id="icuMsg" aria-live="polite"></p></form></details></div>')
      + '<details class="vcx" id="impBox"><summary>Importér træningsfiler</summary>'
      + '<p>Vælg .fit-filer fra dit ur eller cykelcomputer – eller hele dit Strava-arkiv: strava.com → Indstillinger → Min konto → <b>Download eller slet din konto</b> → Anmod om arkiv. Filerne læses på din telefon og sendes ikke til VeloFeed.</p>'
      + '<div class="row"><label class="vcfile">Vælg filer<input type="file" id="impIn" multiple accept=".fit,.gz,.zip,.csv,application/zip,application/gzip"></label>'
      + (n ? '<button type="button" class="ghost" id="impDel">Fjern importerede</button>' : '') + '</div>'
      + '<p class="msg' + (n ? ' ok' : '') + '" id="impMsg" aria-live="polite">' + (n ? esc(n + ' ture importeret · nyeste ' + last) : '') + '</p></details>';
    const $ = id => document.getElementById(id);
    box.querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => { if (b.dataset.src == source()) return; LS.set('vyro.src', b.dataset.src); location.reload(); }));
    if ($('icuF')) $('icuF').addEventListener('submit', async e => {
      e.preventDefault(); $('icuGo').disabled = true; $('icuMsg').className = 'msg'; $('icuMsg').textContent = 'Forbinder …';
      try {
        const r = await jpost('/api/icu', { action: 'connect', key: $('icuKey').value.trim(), id: $('icuId').value.trim() });
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw b.code;
        $('icuMsg').className = 'msg ok'; $('icuMsg').textContent = 'Forbundet' + (b.name ? ' som ' + b.name : '') + ' – henter dine data …';
        setTimeout(() => { location.hash = '#i-dag'; location.reload(); }, 600);
      } catch (c) {
        $('icuMsg').textContent = c == 'bad_key' ? 'Intervals.icu afviste nøglen. Tjek at du har kopieret hele API-nøglen – og prøv at udfylde dit atlet-id.' : c == 'other_account' ? 'Du er logget ind med en anden Intervals.icu-konto. Log ud under "Konto og samtykke" først.' : 'Kunne ikke forbinde lige nu – prøv igen.';
        $('icuGo').disabled = false;
      }
    });
    if ($('icuOff')) $('icuOff').addEventListener('click', async () => {
      if (!confirm('Afbryd Intervals.icu? VeloFeed henter så ikke længere data derfra.' + (prov.strava ? '' : ' Du bliver logget ud – dine løb og indstillinger bliver gemt på kontoen, til du forbinder igen.'))) return;
      const r = await jpost('/api/icu', { action: 'disconnect' }).catch(() => null), b = r && (await r.json().catch(() => ({})));
      if (b && b.signedOut) { await push(); wipe(); }
      location.reload();
    });
    $('impIn').addEventListener('change', async e => {
      const files = [...e.target.files]; if (!files.length) return;
      const msg = $('impMsg'); msg.className = 'msg'; msg.textContent = 'Læser filer …';
      try {
        const m = await import('/vendor/fitimport.js');
        const r = await m.importFiles(files, p => { msg.textContent = `Læser … ${p.fits} træningsfiler fundet`; });
        if (!r.acts.length) { msg.textContent = 'Fandt ingen træning i filerne. Vælg .fit-filer eller Strava-arkivets .zip.'; return; }
        const old = imp().acts, byId = new Map(old.map(a => [a.start.slice(0, 16), a])); // samme startminut = samme tur
        r.acts.forEach(a => byId.set(a.start.slice(0, 16), a));
        const acts = [...byId.values()].sort((a, b) => b.start.localeCompare(a.start)).slice(0, 6000);
        const save = list => { localStorage.setItem('vyro.imp', JSON.stringify({ at: Date.now(), acts: list })); };
        try { save(acts); } catch { save(acts.filter(a => a.start >= String(new Date().getFullYear() - 3))); }
        const w = r.acts.filter(a => Object.keys(a.b || {}).length).length;
        await connUi(); const m2 = $('impMsg'); m2.className = 'msg ok';
        m2.textContent = `${r.acts.length} ture importeret${w ? `, ${w} med watt` : ''}${r.stat.bad ? ` · ${r.stat.bad} filer kunne ikke læses` : ''}.`;
        $('impBox').open = true; hideConnect();
        const rf = document.getElementById('refresh'); if (rf) rf.click();
      } catch (err) { console.error(err); msg.textContent = 'Kunne ikke læse filerne. Er det et Strava-arkiv eller .fit-filer?'; }
      e.target.value = '';
    });
    if ($('impDel')) $('impDel').addEventListener('click', () => { if (!confirm('Fjern alle importerede ture fra denne telefon?')) return; localStorage.removeItem('vyro.imp'); connUi(); const rf = document.getElementById('refresh'); if (rf) rf.click(); });
  }
  (async () => {
    try {
      const r = await fetch('/api/account', { credentials: 'same-origin' });
      if (r.status == 401 && rd('vyro.srcWas')) { const st = rd('vyro.srcWas') == 'strava'; rawDel.call(localStorage, 'vyro.srcWas'); if (st) { expire(true); location.reload(); return; } } // adgangen er væk: Strava-data ryddes
      if (r.status == 401 || !r.ok) { openGate(); connUi(); return; } // ikke logget ind: appen viser "Forbind din træning"

      const a = await r.json(); consent = a.consent; linkUpd(); prov = Object.assign({ strava: false, icu: false }, a.providers || { strava: true }); window.VYRO_NOAI = useSt(); window.VYRO_STIDLE = prov.strava && !useSt(); aiNote();
      // Skiftes der kilde, må gamle tal ikke hænge ved: ryd og start forfra
      const was = rd('vyro.srcWas'), now = source();
      if (was != now) { LS.set('vyro.srcWas', now); if ((was || (now == 'own' && prov.strava)) && rd('vyro.srcWas') == now) { expire(true); location.reload(); return; } }
      connUi();
      if (consent) { openGate(); startSync(); }
      else if (document.body) modal(false); else addEventListener('DOMContentLoaded', () => modal(false));
    } catch { openGate(); connUi(); }
  })();
  // Knappen "Konto og samtykke" i beskeder om manglende samtykke
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-consent]')) modal(!!consent); });
  // Konto-link i Profil (kun når man er logget ind og har givet samtykke)
  function linkUpd() { const a = document.getElementById('vcLink'); if (a) a.hidden = !consent; }
  addEventListener('DOMContentLoaded', () => {
    const cn = document.getElementById('cnNote');
    if (cn) { const a = document.createElement('a'); a.href = '#profil'; a.id = 'vcLink'; a.textContent = 'Konto og samtykke'; a.style.cssText = 'display:inline-block;margin-top:10px;color:#939ca1'; a.addEventListener('click', e => { e.preventDefault(); if (consent) modal(true); }); cn.after(a); linkUpd(); }
  });
})();
