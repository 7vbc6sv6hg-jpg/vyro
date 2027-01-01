// Ende-til-ende-test af Strava-login med en falsk Strava-server (rigtige strava.com bruges ikke).
// Kør: npm test
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

let pass = 0, fail = 0;
const ok = (c, n, i = '') => { if (c) pass++; else { fail++; console.log('  ✗ ' + n + (i !== '' ? '  → ' + i : '')); } };
// Samtykke-vinduet ved første login: sæt flueben og fortsæt
async function consent(pg, ai = true) {
  await pg.waitForSelector('#vco', { timeout: 4000 });
  await pg.check('#vcT'); await pg.check('#vcH2'); if (ai) await pg.check('#vcA');
  await pg.click('#vcOk'); await pg.waitForSelector('#vco', { state: 'detached', timeout: 4000 }); await pg.waitForTimeout(1500);
}
const log = { token: [], api: [] };
let tokenN = 0, expired = false, athlete = 42;

const pad = n => String(n).padStart(2, '0');
const day = n => { const x = new Date(); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const ACTS = [];
for (let i = 0; i < 1000; i++) { if (i % 3 == 2) continue; const m = [60, 120, 45, 90, 180][i % 5];
  ACTS.push({ id: 9000 + i, name: i % 2 ? 'Zwift - Watopia' : 'Morgentur', sport_type: i % 2 ? 'VirtualRide' : 'Ride', type: 'Ride', start_date_local: day(i) + 'T07:30:00Z',
    moving_time: m * 60, suffer_score: Math.round(m * 0.9), distance: m * 520, total_elevation_gain: m * 4, kudos_count: 2, pr_count: 0, kilojoules: m * 700, trainer: i % 2 == 1, device_watts: true, average_watts: 180, weighted_average_watts: 200 + (i % 50) }); }

const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname == '/oauth/authorize') {
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.search = new URLSearchParams({ code: 'kode123', state: u.searchParams.get('state'), scope: u.searchParams.get('scope') });
    log.authorize = Object.fromEntries(u.searchParams);
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname == '/oauth/token') {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      const j = JSON.parse(b); log.token.push(j); tokenN++;
      if (j.client_secret != 'hemmelig') { res.writeHead(401); return res.end('{}'); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'at' + tokenN, refresh_token: 'rt' + tokenN, expires_at: Math.floor(Date.now() / 1000) + (expired ? -10 : 21600), athlete: { id: athlete } }));
    }); return;
  }
  if (u.pathname == '/oauth/deauthorize') { log.deauth = req.headers.authorization; res.writeHead(200); return res.end('{}'); }
  if (u.pathname.startsWith('/api/v3/push_subscriptions')) { // Strava-beskeder: tilmelding tjekker adressen
    if (req.method == 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(log.hooks || [])); }
    if (req.method == 'DELETE') { (log.hookDel ||= []).push(u.pathname); res.writeHead(204); return res.end(); }
    let b = ''; req.on('data', c => b += c); return req.on('end', async () => { const f = new URLSearchParams(b), cb = new URL(f.get('callback_url')); log.hookCb = cb.href;
      cb.searchParams.set('hub.mode', 'subscribe'); cb.searchParams.set('hub.challenge', 'abc123'); cb.searchParams.set('hub.verify_token', f.get('verify_token'));
      const r = await fetch(cb), j = await r.json(); log.hookOk = j['hub.challenge'] == 'abc123'; res.writeHead(log.hookOk ? 201 : 400, { 'Content-Type': 'application/json' }); res.end('{"id":1}'); }); }
  if (u.pathname.startsWith('/api/v3/')) {
    log.api.push(u.pathname + u.search + ' ' + req.headers.authorization);
    if (!/^Bearer at\d+$/.test(req.headers.authorization || '')) { res.writeHead(401); return res.end('{}'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (u.pathname == '/api/v3/athlete') return res.end(JSON.stringify({ id: 42, firstname: 'Testrytter', weight: 98, ftp: 295 }));
    if (u.pathname == '/api/v3/athlete/zones') return res.end(JSON.stringify({ heart_rate: { zones: [{ min: 0, max: 126 }, { min: 127, max: 157 }, { min: 158, max: 173 }, { min: 174, max: 188 }, { min: 189, max: -1 }] }, power: { zones: [{ min: 0, max: 162 }, { min: 163, max: 221 }, { min: 222, max: 266 }, { min: 267, max: 310 }, { min: 311, max: 354 }, { min: 355, max: 443 }, { min: 444, max: -1 }] } }));
    const sm = u.pathname.match(/^\/api\/v3\/activities\/(\d+)\/streams$/);
    if (sm) { log.streams = (log.streams || 0) + 1; const i = Number(sm[1]) - 9000, a = ACTS.find(x => x.id == Number(sm[1])), n = a.moving_time, P = 250 + (i % 60);
      const time = [], watts = []; for (let t = 0; t < n; t++) { time.push(t); watts.push(t >= 60 && t < 1260 ? P : t >= 1300 && t < 1305 ? 900 : 150); }
      return res.end(JSON.stringify({ time: { data: time }, watts: { data: watts } })); }
    if (u.pathname == '/api/v3/athlete/activities') {
      const after = Number(u.searchParams.get('after')) || 0, before = Number(u.searchParams.get('before')) || 9e12, page = Number(u.searchParams.get('page')) || 1, per = Number(u.searchParams.get('per_page')) || 30;
      const f = ACTS.filter(a => { const t = new Date(a.start_date_local).getTime() / 1000; return t > after && t < before; });
      return res.end(JSON.stringify(f.slice((page - 1) * per, page * per)));
    }
  }
  res.writeHead(404); res.end();
});

const ai = { calls: [] };
const sse = (res, blocks, stop) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const ev = (t, d) => res.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
  ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
  blocks.forEach((b, i) => {
    if (b.type == 'text') { ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }); b.parts.forEach(t => ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: t } })); }
    else { ev('content_block_start', { index: i, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } }); ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }); }
    ev('content_block_stop', { index: i });
  });
  ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } }); ev('message_stop', {}); res.end();
};
const msg = (content, stop, extra = {}) => JSON.stringify({ id: 'msg_x', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 }, ...extra });
const claudeFake = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    const j = JSON.parse(b || '{}'); ai.calls.push({ body: j, beta: req.headers['anthropic-beta'], key: req.headers['x-api-key'] || req.headers.authorization, hdr: Object.keys(req.headers).join(',') });
    const last = j.messages[j.messages.length - 1];
    if (j.stream) {
      if (Array.isArray(last.content) && last.content[0].type == 'tool_result') return sse(res, [{ type: 'text', parts: ['Noteret – ', 'jeg husker dit mål.'] }], 'end_turn');
      if (/vejer/i.test(JSON.stringify(last.content))) return sse(res, [{ type: 'tool_use', id: 'toolu_3', name: 'set_weight', input: { kg: 96.5 } }], 'tool_use');
      if (/flyt/i.test(JSON.stringify(last.content))) { const k = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
        return sse(res, [{ type: 'tool_use', id: 'toolu_2', name: 'move_session', input: { from: k(2), to: k(3) } }], 'tool_use'); }
      if (/husk/i.test(JSON.stringify(last.content))) return sse(res, [{ type: 'text', parts: ['Godt mål! '] }, { type: 'tool_use', id: 'toolu_1', name: 'remember', input: { fact: 'Mål: Grejsdalsløbet juni 2027.' } }], 'tool_use');
      return sse(res, [{ type: 'text', parts: ['Kør roligt i dag ', 'i zone 2.'] }], 'end_turn');
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (j.output_config && j.output_config.format) return res.end(msg([{ type: 'text', text: JSON.stringify({ name: 'Maurten Gel 100', type: 'gel', serving: '1 gel (40 g)', carbs: 25, sodium: 34, caffeine: 0, ml: 0, error: null }) }], 'end_turn'));
    if (j.tools && j.tools[0].type == 'web_search_20260318') {
      if (!j.container) return res.end(msg([{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'Testløbet' } }], 'pause_turn', { container: { id: 'cont_1', expires_at: '2099-01-01T00:00:00Z' } }));
      return res.end(msg([{ type: 'text', text: 'Her er resultatet: ' + JSON.stringify({ found: true, name: 'Testløbet', date: '2027-06-12', place: 'Vejle', sport: 'bike', start_time: '08:00', routes: [{ label: '100 km', km: 100, elevation_m: 1300, feed_zones_km: [35, 70] }], notes: 'Kuperet.', sources: [{ url: 'https://example.org/', title: 'Testløbet' }] }) }], 'end_turn'));
    }
    res.end(msg([{ type: 'text', text: '?' }], 'end_turn'));
  });
});
// Falsk Upstash Redis (REST): de kommandoer VeloFeed bruger
const kv = new Map(), sets = new Map(), hashes = new Map();
const rcmd = ([c, ...a]) => {
  c = c.toUpperCase();
  if (c == 'GET') return kv.has(a[0]) ? kv.get(a[0]) : null;
  if (c == 'SET') { if (a[2] == 'NX' && kv.has(a[0])) return null; kv.set(a[0], a[1]); return 'OK'; }
  if (c == 'DEL') { let n = 0; a.forEach(k => { n += kv.delete(k) | sets.delete(k) | hashes.delete(k); }); return n; }
  if (c == 'HDEL') { const h = hashes.get(a[0]); a.slice(1).forEach(f => h && h.delete(f)); return 1; }
  if (c == 'HSET') { const h = hashes.get(a[0]) || new Map(); for (let i = 1; i + 1 < a.length; i += 2) h.set(a[i], a[i + 1]); hashes.set(a[0], h); return 1; }
  if (c == 'HGETALL') return [...(hashes.get(a[0]) || new Map())].flat();
  if (c == 'HMGET') { const h = hashes.get(a[0]) || new Map(); return a.slice(1).map(f => h.has(f) ? h.get(f) : null); }
  if (c == 'MGET') return a.map(k => kv.has(k) ? kv.get(k) : null);
  if (c == 'SADD') { const st = sets.get(a[0]) || new Set(); a.slice(1).forEach(x => st.add(x)); sets.set(a[0], st); return 1; }
  if (c == 'SREM') { const st = sets.get(a[0]); a.slice(1).forEach(x => st && st.delete(x)); return 1; }
  if (c == 'SMEMBERS') return [...(sets.get(a[0]) || [])];
  if (c == 'SCARD') return (sets.get(a[0]) || new Set()).size;
  return { error: 'ukendt ' + c };
};
let kvDown = false;
const upstash = http.createServer((req, res) => {
  if (kvDown) { res.writeHead(500); return res.end('{}'); }
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    res.writeHead(req.headers.authorization == 'Bearer kv-token' ? 200 : 401, { 'Content-Type': 'application/json' });
    if (req.headers.authorization != 'Bearer kv-token') return res.end('{"error":"auth"}');
    const j = JSON.parse(b), one = c => { const r = rcmd(c); return r && r.error ? r : { result: r }; };
    res.end(JSON.stringify(req.url == '/pipeline' ? j.map(one) : one(j)));
  });
});
// Falsk Open Food Facts
const offLog = [];
const OFFP = {
  '5711111111111': { product_name: 'Maurten Gel 100', brands: 'Maurten', categories_tags: ['en:energy-gels'], serving_quantity: 40, nutriments: { carbohydrates_100g: 62.5, sodium_100g: 0.0425 } },
  '5711111111114': { product_name: 'Maurten Gel 100', brands: 'Maurten', categories_tags: ['en:energy-gels'], serving_quantity: 40, nutriments: { carbohydrates_100g: 62.5, sodium_100g: 0.0425 } },
  '5722222222222': { product_name: 'SiS Beta Fuel', brands: 'SiS', categories_tags: ['en:sports-drinks', 'en:powders'], serving_size: '1 scoop (84 g)', nutriments: { carbohydrates_serving: 80, salt_serving: 0.5 } },
  '5733333333333': { product_name: 'Ukendt gel', brands: '', categories_tags: [], nutriments: {} }
};
const off = http.createServer((req, res) => {
  offLog.push({ url: req.url, ua: req.headers['user-agent'] });
  const m = req.url.match(/\/api\/v2\/product\/(\d+)\.json/), pr = m && OFFP[m[1]];
  res.writeHead(pr ? 200 : 404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(pr ? { status: 1, product: pr } : { status: 0 }));
});
// Falsk Intervals.icu
const icuLog = [];
const ICU_ATH = { id: 'i777', firstname: 'Icurytter', icu_weight: 71, sportSettings: [{ types: ['Run'], ftp: null }, { types: ['Ride', 'VirtualRide'], ftp: 280, power_zones: [55, 75, 90, 105, 120, 150, 999], hr_zones: [130, 150, 165, 175, 190] }] };
const icuSrv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); icuLog.push(u.pathname + u.search);
  const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname == '/oauth/authorize') {
    icuLog.authorize = Object.fromEntries(u.searchParams);
    const back = new URL(u.searchParams.get('redirect_uri')); back.search = new URLSearchParams({ code: 'icukode', state: u.searchParams.get('state') });
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname == '/api/oauth/token') { let bd = ''; req.on('data', c => bd += c); req.on('end', () => { const f = new URLSearchParams(bd); icuLog.token = Object.fromEntries(f);
    if (f.get('client_secret') != 'icu-hemmelig' || f.get('code') != 'icukode') return send(404, { error: 'Client and/or secret not found' });
    send(200, { token_type: 'Bearer', access_token: 'icutok1', scope: 'ACTIVITY:READ', athlete: { id: 'i777', name: 'Icurytter' } }); }); return; }
  if (req.headers.authorization != 'Basic ' + Buffer.from('API_KEY:goodkey12345').toString('base64') && req.headers.authorization != 'Bearer icutok1') return send(401, { error: 'auth' });
  let m;
  if ((m = u.pathname.match(/^\/api\/v1\/athlete\/(0|i777)$/))) return send(200, ICU_ATH);
  if (u.pathname == '/api/v1/athlete/i777/activities') {
    const list = [{ id: '123456', _note: 'STRAVA activities are not available via the API' }];
    for (let i = 0; i < 40; i += 2) list.push({ id: 'i' + (500 + i), start_date_local: day(i) + 'T17:00:00', type: i % 4 ? 'Ride' : 'VirtualRide', name: 'Icu-tur ' + i, moving_time: 3600, distance: 30000, total_elevation_gain: 200, icu_training_load: 70, icu_weighted_avg_watts: 230, icu_average_watts: 200, trainer: false, device_watts: true });
    return send(200, list.filter(a => !a.start_date_local || (a.start_date_local.slice(0, 10) >= u.searchParams.get('oldest') && a.start_date_local.slice(0, 10) <= u.searchParams.get('newest'))));
  }
  if (u.pathname == '/api/v1/athlete/i777/power-curves.json') {
    const curves = (u.searchParams.get('curves') || '').split(',');
    return send(200, { list: curves.map((c, i) => ({ id: c, secs: [5, 30, 60, 300, 600, 1200, 1800, 3600], values: [950, 600, 450, 340, 320, 300 + i, 285, 270], activity_id: Array(8).fill('i9' + i) })),
      activities: Object.fromEntries(curves.map((c, i) => ['i9' + i, { id: 'i9' + i, start_date_local: c.split('.')[1].slice(0, 8) + '15T09:00:00' }])) });
  }
  if (u.pathname == '/api/v1/athlete/i777/wellness.json') { const rows = []; for (let i = 0; i < 30; i++) rows.push({ id: day(i), hrv: 61 + (i % 3), restingHR: 47, sleepSecs: 27000 }); return send(200, rows); }
  send(404, {});
});
await new Promise(r => icuSrv.listen(4500, r));
await new Promise(r => off.listen(4400, r));
await new Promise(r => upstash.listen(4300, r));
await new Promise(r => claudeFake.listen(4200, r));
await new Promise(r => fake.listen(4100, r));
const env = { ...process.env, PORT: '3100', STRAVA_BASE: 'http://localhost:4100', STRAVA_CLIENT_ID: '308443', STRAVA_CLIENT_SECRET: 'hemmelig', SESSION_SECRET: 'x'.repeat(40), ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: 'http://localhost:4200', UPSTASH_REDIS_REST_URL: 'http://localhost:4300', UPSTASH_REDIS_REST_TOKEN: 'kv-token', OFF_BASE: 'http://localhost:4400', ICU_BASE: 'http://localhost:4500', ICU_CLIENT_ID: '99', ICU_CLIENT_SECRET: 'icu-hemmelig' };
const dev = spawn('node', ['scripts/dev.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(r => dev.stdout.once('data', r));

const b = await chromium.launch();
  // Indholdstest: alle kort åbne (den foldede visning testes i app.cjs)
  const nyC = b.newContext.bind(b); b.newContext = async o => { const c = await nyC(o); await c.addInitScript(() => { try { if (localStorage.getItem('vyro.alt') == null) localStorage.setItem('vyro.alt', '1'); } catch {} }); return c; };
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() == 'error' && !/401|Failed to load resource/.test(m.text())) errs.push(m.text()); });

  console.log('1. Ikke logget ind');
  await p.goto('http://localhost:3100/'); await p.waitForTimeout(1200);
  ok(await p.isVisible('#stConnect'), '"Forbind med Strava" vises');
  const r401 = await p.evaluate(() => fetch('/api/strava/data?kind=athlete').then(r => r.status));
  ok(r401 == 401, 'API afviser uden login', r401);
  await p.evaluate(() => { location.hash = 'udvikling'; }); await p.waitForTimeout(400);
  ok(/Forbind din træning/.test(await p.textContent('#ytdK')) && !/Henter/.test(await p.textContent('#ytdN')) && await p.isHidden('#ytdM'), '"Dit år indtil nu" har en tom tilstand uden login', await p.textContent('#ytdN'));
  await p.evaluate(() => { location.hash = 'profil'; }); await p.waitForTimeout(200);
  ok(await p.isHidden('#vcLink'), '"Konto og samtykke" vises først efter login');
  ok(await p.evaluate(() => document.getElementById('woGarmin').hidden), 'Garmin-knappen, der ikke virker på web, er skjult');
  const vis = await p.evaluate(() => ['i-dag', 'udvikling', 'fuel', 'coach', 'profil'].map(v => document.getElementById('v-' + v).textContent).join(' '));
  ok(!/athletedata|i Claude|Vercel|Kommer snart/.test(vis), 'Ingen interne ord i webversionen', (vis.match(/.{0,40}(athletedata|i Claude|Vercel|Kommer snart).{0,20}/) || [''])[0]);
  await p.goto('http://localhost:3100/'); await p.waitForTimeout(800);

  console.log('2. Login');
  await p.click('#stConnect a'); await p.waitForURL('http://localhost:3100/#i-dag'); await p.waitForTimeout(800);
  ok(await p.isVisible('#vco'), 'Samtykke vises ved første login');
  const pre = await p.evaluate(() => fetch('/api/strava/data?kind=athlete').then(r => r.status));
  ok(pre == 403, 'Ingen data før samtykke', pre);
  ok(await p.isDisabled('#vcOk'), 'Fortsæt kræver flueben');
  await p.check('#vcT'); ok(await p.isDisabled('#vcOk'), 'Begge påkrævede flueben skal sættes');
  await consent(p);
  const cs = JSON.parse(kv.get('cs:42') || '{}');
  ok(cs.health === true && cs.ai === true && cs.terms === true && cs.v == 2 && cs.at, 'Samtykke dokumenteres (version, valg og tidspunkt)', JSON.stringify(cs));
  ok(log.authorize && log.authorize.client_id == '308443', 'Client ID sendes til Strava', log.authorize && log.authorize.client_id);
  ok(log.authorize && log.authorize.redirect_uri == 'http://localhost:3100/api/strava/callback', 'Korrekt callback', log.authorize && log.authorize.redirect_uri);
  ok(log.authorize && /activity:read_all/.test(log.authorize.scope), 'Beder om adgang til aktiviteter');
  ok(log.token[0] && log.token[0].grant_type == 'authorization_code' && log.token[0].code == 'kode123', 'Kode byttes til token');
  ok(await p.isHidden('#stConnect'), 'Bjælken forsvinder efter login');
  const ck = (await ctx.cookies()).find(c => c.name == 'vyro_s');
  ok(ck && ck.httpOnly && !/at1|rt1/.test(ck.value), 'Token ligger krypteret i httpOnly-cookie');
  ok(!(await p.content()).includes('hemmelig'), 'Client Secret når aldrig browseren');

  console.log('3. Data i appen');
  await p.goto('http://localhost:3100/#profil'); await p.waitForTimeout(1500);
  ok(/Testrytter/.test(await p.textContent('#pName')), 'Navn fra Strava', await p.textContent('#pName'));
  ok(/295/.test(await p.textContent('#pK')) && /98/.test(await p.textContent('#pK')), 'FTP og vægt fra Strava');
  ok((await p.textContent('#pz')).includes('W'), 'Wattzoner vises');
  ok(/Forbundet/.test(await p.textContent('#cnSt')), 'Strava står som forbundet', await p.textContent('#cnSt'));
  const pages = log.api.filter(x => x.includes('/athlete/activities')).length;
  ok(pages >= 2, 'Henter flere sider ture', pages);
  await p.goto('http://localhost:3100/#fuel'); await p.waitForTimeout(800);
  ok(/Morgentur|Zwift/.test(await p.textContent('#trips')), 'Rigtige ture i Fuel');
  for (const v of ['i-dag', 'udvikling', 'fuel', 'coach', 'profil', 'abonnement']) {
    await p.evaluate(h => { location.hash = h; }, v); await p.waitForTimeout(300);
    const t = await p.textContent('#v-' + v);
    ok(!/NaN|undefined|Infinity|\[object/.test(t), `${v}: ingen NaN/undefined`, (t.match(/.{0,30}(NaN|undefined|Infinity).{0,30}/) || [''])[0]);
  }

  console.log('4. Token fornyes');
  expired = true; await ctx.clearCookies(); log.token = [];
  await p.goto('http://localhost:3100/api/strava/login'); await p.waitForURL('http://localhost:3100/#i-dag'); expired = false;
  const st = await p.evaluate(() => fetch('/api/strava/data?kind=athlete&r=1').then(r => r.status));
  ok(log.token.some(t => t.grant_type == 'refresh_token' && /^rt\d+$/.test(t.refresh_token)), 'Udløbet token fornyes automatisk');
  ok(st == 200, 'Data virker efter fornyelse', st);

  console.log('5. Sikkerhed');
  const n0 = log.token.length;
  const bad = await ctx.request.get('http://localhost:3100/api/strava/callback?code=x&state=forkert&scope=read,activity:read_all', { maxRedirects: 0 });
  ok(bad.headers().location == '/?strava=fejl-state#profil' && log.token.length == n0, 'Forkert state afvises (CSRF)', bad.headers().location);
  const bp = await ctx.newPage(); await bp.goto('http://localhost:3100/?strava=fejl-noegle#profil'); await bp.waitForTimeout(500);
  ok(/afviste VeloFeeds nøgle/.test(await bp.textContent('#stConnect')), 'Præcis fejlbesked vises til brugeren');
  await ctx.addCookies([{ name: 'vyro_s', value: 'snyd', url: 'http://localhost:3100' }]);
  const r2 = await p.evaluate(() => fetch('/api/strava/data?kind=athlete&r=2').then(r => r.status));
  ok(r2 == 401, 'Falsk cookie afvises', r2);
  const trav = await p.evaluate(() => fetch('/api/../package.json').then(r => r.status));
  ok(trav == 404, 'Ingen adgang til filer uden for public', trav);

  const cx = await b.newContext(), bc = await cx.request.get('http://localhost:3100/api/account', { headers: { Cookie: 'x=%E0%A4%A; vyro_s=snyd' } });
  ok(bc.status() == 401, 'Ugyldig cookie-kodning vælter ikke serveren', bc.status()); await cx.close();

  console.log('6. Kraftkurve fra wattdata');
  await p.goto('http://localhost:3100/api/strava/login'); await p.waitForURL('http://localhost:3100/#i-dag'); await p.waitForTimeout(4000);
  await p.evaluate(() => localStorage.removeItem('vyro.pb')); // start forfra: tidligere trin kan have hentet alt
  const s0 = log.streams || 0;
  await p.goto('http://localhost:3100/#udvikling'); await p.reload(); await p.waitForTimeout(4000);
  ok(log.streams - s0 > 0 && log.streams - s0 <= 40, 'Wattdata hentes – højst 40 ture pr. besøg', log.streams - s0);
  ok(/\d{3}/.test(await p.textContent('#ftpBig')), 'FTP vises', await p.textContent('#ftpBig'));
  ok(/analyseret \d+ af de \d+ vigtigste ture/.test(await p.textContent('#pwProg').catch(() => '')), 'Fremdrift vises', await p.textContent('#pwProg').catch(() => 'mangler'));
  const pb = await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('vyro.pb') || '{}')));
  ok(pb.length > 0 && pb.every(x => x.b[1200] >= 250 && x.b[5] == 900), 'Bedste 20 min og 5 s regnes rigtigt', JSON.stringify(pb[0]));
  const yrsDone = await p.evaluate(() => { const pb = JSON.parse(localStorage.getItem('vyro.pb') || '{}'); return [...new Set(Object.values(pb).map(x => x.d.slice(0, 4)))].length; });
  const cap = await p.evaluate(() => { const pb = JSON.parse(localStorage.getItem('vyro.pb')), y = {}; Object.values(pb).forEach(x => { y[x.d.slice(0, 4)] = (y[x.d.slice(0, 4)] || 0) + 1; }); return { max: Math.max(...Object.values(y)), at: Object.values(pb).every(x => Date.now() - x.at < 6e5) }; });
  ok(cap.at && cap.max <= 40, 'Wattdata har dato og højst 40 ture pr. år', JSON.stringify(cap));
  ok(yrsDone == 3, 'Alle tre år analyseres fra første besøg', yrsDone);
  ok(/mens appen er åben/.test(await p.textContent('#pwProg').catch(() => '')), 'Fortsætter mens appen er åben');
  const sm = log.streams; await p.evaluate(() => window.dispatchEvent(new Event('vyro:powermore'))); await p.waitForTimeout(3000);
  ok(log.streams - sm > 0 && log.streams - sm <= 40, 'Næste portion hentes uden at genåbne', log.streams - sm);
  const before = log.streams; await p.reload(); await p.waitForTimeout(4000);
  const pb2 = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('vyro.pb') || '{}')).length);
  ok(pb2 > pb.length && log.streams - before <= 40, 'Næste besøg analyserer nye ture, ikke de samme', `${pb.length} → ${pb2}`);

  await p.evaluate(() => window.dispatchEvent(new Event('vyro:powermore'))); await p.waitForTimeout(2500);
  ok(await p.isHidden('#pwProg'), 'Fremdrift skjules, når de 120 ture er hentet', await p.textContent('#pwProg'));
  console.log('6b. Strava-regler: højst 7 dage og beskeder');
  {
    const r = await p.evaluate(async () => {
      const L = localStorage, g = k => JSON.parse(L.getItem(k) || 'null'), D = 864e5, now = Date.now(), pb = g('vyro.pb'), ids = Object.keys(pb);
      pb[ids[0]].at = now - 7 * D - 1000; pb[ids[1]].at = now - 6 * D; delete pb[ids[2]].at; L.setItem('vyro.pb', JSON.stringify(pb));
      L.setItem('vyro.rewind', JSON.stringify({ at: now - 2 * D })); L.setItem('klar.prof', '{"weight":98,"hr":[],"pz":[]}'); L.setItem('vyro.stAt', JSON.stringify({ 'klar.prof': now - 8 * D }));
      return ids.slice(0, 3);
    });
    // Kun oprydningen måles: Strava-kald blokeres, så intet hentes igen
    await ctx.route('**/api/**', x => x.abort());
    await p.reload(); await p.waitForTimeout(1200);
    const a = await p.evaluate(ids => { const pb = JSON.parse(localStorage.getItem('vyro.pb')); return { pb: ids.map(i => i in pb), rw: localStorage.getItem('vyro.rewind'), kg: (JSON.parse(localStorage.getItem('klar.prof') || '{}')).weight ?? null }; }, r);
    ok(!a.pb[0] && a.pb[1] && !a.pb[2], 'Watt over 7 dage (og uden dato) slettes, nyere beholdes', JSON.stringify(a.pb));
    ok(!a.rw && a.kg == null, 'Rewind og profil slettes, når de er for gamle', JSON.stringify(a));
    await ctx.unroute('**/api/**'); await p.reload(); await p.waitForTimeout(2500);
    const pwid = (await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('vyro.pb')))))[0];
    const hd = await ctx.request.get('http://localhost:3100/api/strava/data?kind=power&id=' + pwid);
    ok(hd.status() == 200 && hd.headers()['cache-control'] == 'no-store', 'Browseren gemmer ikke svaret med wattdata', hd.headers()['cache-control']);
    ok(log.hookOk && /\/api\/strava\/webhook\?k=[0-9a-f]{40}$/.test(log.hookCb || ''), 'Tilmelder sig Stravas beskeder', log.hookCb);
    const W = 'http://localhost:3100/api/strava/webhook', post = (u, o) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }).then(x => x.status);
    kv.set('cs:991', '{}'); kv.set('p:991', '{"code":"ZZZZZZ"}'); kv.set('c:ZZZZZZ', '991'); hashes.set('u:991', new Map([['a', '1']]));
    const off = { object_type: 'athlete', object_id: 991, owner_id: 991, aspect_type: 'update', updates: { authorized: 'false' } };
    ok(await post(W, off) == 403 && await post(W + '?k=' + 'a'.repeat(40), off) == 403 && kv.has('cs:991'), 'Falsk besked uden kode kan ikke slette nogen');
    ok(await post(log.hookCb, { object_type: 'activity', object_id: 5, owner_id: 991, aspect_type: 'delete', updates: {} }) == 200 && kv.has('cs:991'), 'Andre beskeder sletter ikke kontoen');
    ok(await post(log.hookCb, off) == 200 && !kv.has('cs:991') && !kv.has('p:991') && !kv.has('c:ZZZZZZ') && !hashes.has('u:991'), 'Fjernes adgangen på Strava, slettes alt på serveren');
    ok(kv.has('cs:42'), 'Andre brugere påvirkes ikke');
  }

  console.log('7. AI');
  const nAnon = await (await b.newContext()).request.post('http://localhost:3100/api/ai/coach', { data: { context: '', messages: [{ role: 'user', content: 'hej' }] } });
  ok(nAnon.status() == 401, 'Coach kræver Strava-login', nAnon.status());
  const nGet = await ctx.request.get('http://localhost:3100/api/ai/coach');
  ok(nGet.status() == 405, 'Kun POST', nGet.status());
  await p.goto('http://localhost:3100/#coach'); await p.waitForTimeout(1200);
  await p.fill('#q', 'Hvordan skal jeg træne i dag?'); await p.click('#askB'); await p.waitForTimeout(1500);
  ok(/Kør roligt i dag i zone 2/.test(await p.textContent('#chat')), 'Coach svarer (streamet)', (await p.textContent('#chat')).slice(-80));
  const c1 = ai.calls.find(c => c.body.stream);
  ok(c1 && c1.body.model == 'claude-opus-5-5' && /^(Bearer )?test-key$/.test(c1.key), 'Rigtig model og nøgle fra serveren', c1 && (c1.body.model + ' ' + c1.key));
  ok(c1 && /VeloFeed Coach/.test(JSON.stringify(c1.body.system)) && /^ATLETENS DATA:/.test(c1.body.messages[0].content) && /Passene i kalenderen kan du ikke se/.test(c1.body.messages[0].content) && !/Udholdenhed|Langtur|Hviledag/.test(c1.body.messages[0].content.replace(/^Sæsonplan: .*$/m, '')), 'Serveren ejer prompten; pas skaleret efter Strava er ikke med');
  const c1t = c1 ? c1.body.messages[0].content : '';
  ok(c1 && !/295|Fitness \(CTL\)|Readiness i dag|Seneste aktiviteter|FTP \d|Wattzoner|Pulszoner/.test(c1t) && /IKKE tilgængelige/.test(c1t), 'Ingen Strava-data sendes til AI-coachen', c1t.slice(0, 300));
  ok(/Stravas regler/.test(await p.textContent('#coachSrc')) && !(await p.$('#rideAsk')), 'Coachen forklarer, hvorfor den ikke ser Strava-ture');
  ok(c1 && c1.body.fallbacks == 'default' && /server-side-fallback-2026-07-01/.test(c1.beta || ''), 'Reservemodel ved afslag er slået til');
  ok(c1 && c1.body.tools.every(t => t.eager_input_streaming), 'Værktøjer streames');
  await p.fill('#q', 'Husk at jeg kører Grejsdalsløbet i juni 2027'); await p.click('#askB'); await p.waitForTimeout(1800);
  ok(/Noteret/.test(await p.textContent('#chat')), 'Svar efter værktøj', (await p.textContent('#chat')).slice(-80));
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.mem') || '[]').some(m => /Grejsdal/.test(m.t))), 'Coachen husker målet (remember)');
  const tr = ai.calls.filter(c => c.body.stream).pop();
  ok(tr && tr.body.messages.some(m => Array.isArray(m.content) && m.content.some(x => x.type == 'tool_use')), 'Svar med værktøj sendes uændret tilbage');
  await p.fill('#q', 'Kan du flytte mit pas, jeg kan ikke i overmorgen?'); await p.click('#askB'); await p.waitForTimeout(1800);
  ok(/Kalenderen er opdateret/.test(await p.textContent('#chat')) && Object.keys(JSON.parse(await p.evaluate(() => localStorage.getItem('vyro.calMov') || '{}'))).length == 2, 'Coachen flytter et pas i kalenderen', (await p.textContent('#chat')).slice(-80));
  await p.evaluate(() => localStorage.setItem('vyro.calMov', '{}'));
  await p.fill('#q', 'Kan du ændre min vægt. Jeg vejer 96,5 nu'); await p.click('#askB'); await p.waitForTimeout(1800);
  ok(/Vægten er opdateret/.test(await p.textContent('#chat')) && JSON.parse(await p.evaluate(() => localStorage.getItem('vyro.kg'))).kg == 96.5, 'Coachen opdaterer vægten', (await p.textContent('#chat')).slice(-80));
  ok(ai.calls.filter(c => c.body.stream).pop().body.tools.some(t => t.name == 'set_weight'), 'Serveren kender set_weight');
  await p.evaluate(() => localStorage.setItem('vyro.kg', 'null'));
  await p.goto('http://localhost:3100/#fuel'); await p.waitForTimeout(800);
  await p.fill('#raceQ', 'Testløbet'); await p.click('#raceB'); await p.waitForTimeout(1500);
  ok(/Testløbet/.test(await p.textContent('#raceRes')), 'Løbssøgning virker', await p.textContent('#raceMsg'));
  const rc = ai.calls.filter(c => c.body.tools && c.body.tools[0].type == 'web_search_20260318');
  ok(rc.length == 2 && rc[1].body.container == 'cont_1', 'Pause i websøgning genoptages med samme container', rc.length);
  ok(rc[0] && /"Testløbet"/.test(rc[0].body.messages[0].content), 'Serveren bygger søgeprompten');
  ok(rc[0] && rc[0].body.model == 'claude-haiku-5-5' && rc[0].body.tools[0].max_uses == 3 && !rc[0].body.fallbacks, 'Løbssøgning bruger den billige model og højst 3 søgninger', rc[0] && rc[0].body.model);
  const nRace = ai.calls.length;
  const again = await ctx.request.post('http://localhost:3100/api/ai/race', { data: { q: '  testløbet ' } });
  const aj = await again.json();
  ok(aj.cached === true && /Testløbet/.test(aj.name || '') && ai.calls.length == nRace, 'Samme løb igen hentes gratis fra delt cache', JSON.stringify(aj).slice(0, 80));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await p.click('#bcBtn'); await p.waitForTimeout(400);
  await p.setInputFiles('#scanIn', { name: 'gel.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('#bcSave', { timeout: 8000 });
  ok(await p.inputValue('#bcSave [name=carbs]') == '25' && /Aflæst fra dit billede/.test(await p.textContent('#bcRes')), 'Billede af næringsindholdet udfylder tallene til tjek');
  await p.click('#bcSave .primary'); await p.waitForTimeout(300);
  ok(/Maurten Gel 100/.test(await p.textContent('#scanMsg')), 'Scanning virker', await p.textContent('#scanMsg'));
  // Billede til coachen
  await p.goto('http://localhost:3100/#coach'); await p.waitForTimeout(900);
  await p.setInputFiles('#qImg', { name: 'mad.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('#qPrev:not([hidden])');
  await p.fill('#q', 'Husk det her billede'); await p.click('#askB'); await p.waitForTimeout(1800);
  { const cs = ai.calls.filter(c => c.body.stream).slice(-2), imgs = c => c.body.messages.flatMap(m => Array.isArray(m.content) ? m.content.filter(x => x.type == 'image') : []);
    ok(cs.every(c => imgs(c).length == 1 && imgs(c)[0].source.media_type == 'image/jpeg' && imgs(c)[0].source.type == 'base64'), 'Coachen får billedet, også efter et værktøjskald', cs.map(c => imgs(c).length).join());
    ok(await p.$$eval('#chat .mi', x => x.length) == 1 && await p.isHidden('#qPrev'), 'Billedet vises i samtalen, og valget ryddes'); }
  await p.goto('http://localhost:3100/#fuel'); await p.waitForTimeout(500);
  const sc = ai.calls.find(c => c.body.output_config && c.body.output_config.format);
  ok(sc && sc.body.output_config.format.type == 'json_schema' && sc.body.messages[0].content[0].type == 'image', 'Struktureret output med billede');
  const big = await ctx.request.post('http://localhost:3100/api/ai/race', { data: { q: 'x'.repeat(10000) } });
  ok(big.status() == 413, 'For stor forespørgsel afvises', big.status());
  let last; for (let i = 0; i < 16; i++) last = await ctx.request.post('http://localhost:3100/api/ai/race', { data: { q: 'Løb ' + i } });
  ok(last.status() == 429, 'Dagligt loft virker', last.status());

  const img = await ctx.request.post('http://localhost:3100/api/ai/coach', { data: { context: '', messages: [{ role: 'user', content: 'hej' }, { role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'https://example.org/x.png' } }] }] } });
  ok(img.status() == 400, 'Billeder inde i beskeder afvises', img.status());
  for (const [n, image, want] of [['link', 'https://example.org/x.png', 400], ['PNG', png.toString('base64'), 400], ['for stort', '/9j/' + 'A'.repeat(2_500_000), 400]]) {
    const x = await ctx.request.post('http://localhost:3100/api/ai/coach', { data: { context: '', messages: [{ role: 'user', content: 'hej' }], image } });
    ok(x.status() == want, 'Ugyldigt billede afvises: ' + n, x.status()); }
  const nul = await ctx.request.post('http://localhost:3100/api/account', { headers: { 'Content-Type': 'application/json' }, data: Buffer.from('null') });
  ok(nul.status() == 400, 'Tom JSON giver en pæn fejl', nul.status());

  console.log('8. Venner');
  const anon = await (await b.newContext()).request.get('http://localhost:3100/api/social');
  ok(anon.status() == 401, 'Venner kræver login', anon.status());
  await p.goto('http://localhost:3100/#profil'); await p.waitForTimeout(1200);
  await p.fill('#socName', 'José P.'); await p.click('#socNew button'); await p.waitForTimeout(600);
  const codeA = (await p.textContent('#socCode').catch(() => '')).trim();
  ok(/^[A-Z0-9]{6}$/.test(codeA), 'Venneprofil oprettes med kode', codeA);
  const pA = JSON.parse(kv.get('p:42') || '{}');
  ok(pA.name == 'José P.' && Object.keys(pA).every(k => ['name', 'at', 'code', 'races', 'plan', 'today'].includes(k)), 'Kun delte felter gemmes – ingen Strava-data', Object.keys(pA).join(','));
  ok(!pA.today && !(await p.$('[data-share="today"]')), 'Dagens pas deles ikke fra en Strava-konto');
  await ctx.request.post('http://localhost:3100/api/social', { data: { action: 'save', card: { name: 'José P.', today: { day: day(0), n: 'Tærskel' } } } });
  ok(!JSON.parse(kv.get('p:42')).today, 'Serveren afviser også dagens pas fra Strava');
  athlete = 77;
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 } }), q = await ctx2.newPage();
  q.on('pageerror', e => errs.push('B: ' + e.message));
  await q.goto('http://localhost:3100/api/strava/login'); await q.waitForURL('http://localhost:3100/#i-dag'); athlete = 42;
  await consent(q, false);
  const qc = await ctx2.request.post('http://localhost:3100/api/ai/race', { data: { q: 'Grejsdalsløbet' } });
  ok(qc.status() == 403 && (await qc.json()).code == 'ai_consent', 'AI kræver særskilt samtykke', qc.status());
  // Afvist AI-samtykke: klar besked med knap til "Konto og samtykke"
  await q.goto('http://localhost:3100/#coach'); await q.waitForTimeout(1200);
  await q.fill('#q', 'Hvad skal jeg træne?'); await q.click('#askB'); await q.waitForTimeout(700);
  ok(/AI-funktionerne er slået fra/.test(await q.textContent('#chat')) && await q.isVisible('#chat [data-consent]'), 'Coach forklarer manglende AI-samtykke', (await q.textContent('#chat')).slice(-90));
  await q.evaluate(() => { location.hash = 'fuel'; }); await q.waitForTimeout(300);
  await q.fill('#raceQ', 'Grejsdalsløbet'); await q.click('#raceB'); await q.waitForTimeout(600);
  ok(/AI-funktionerne er slået fra/.test(await q.textContent('#raceMsg')) && await q.isVisible('#raceMsg [data-consent]'), 'Løbssøgning forklarer manglende AI-samtykke', await q.textContent('#raceMsg'));
  await q.click('#bcBtn'); await q.waitForTimeout(300); await q.setInputFiles('#scanIn', { name: 'gel.png', mimeType: 'image/png', buffer: png }); await q.waitForTimeout(1800);
  ok(/AI-funktionerne er slået fra/.test(await q.textContent('#scanMsg')), 'Scanning forklarer manglende AI-samtykke', await q.textContent('#scanMsg'));
  await q.click('#raceMsg [data-consent]'); await q.waitForTimeout(200);
  ok(/Konto og samtykke/.test(await q.textContent('#vco')) && !(await q.isChecked('#vcA')), 'Knappen åbner Konto og samtykke');
  await q.check('#vcA'); await q.click('#vcOk'); await q.waitForSelector('#vco', { state: 'detached' });
  ok(/slået til/.test(await q.textContent('#raceMsg')) && JSON.parse(kv.get('cs:77')).ai === true, 'AI kan slås til derfra');
  await q.evaluate(() => { location.hash = 'coach'; }); await q.waitForTimeout(300);
  await q.fill('#q', 'Hvad skal jeg træne?'); await q.click('#askB'); await q.waitForTimeout(1500);
  ok(/Kør roligt i dag i zone 2/.test(await q.textContent('#chat')), 'Coachen virker, når AI er slået til');
  // Samtykket trækkes tilbage på en anden telefon (kun databasen ændres – cookien her siger stadig ja)
  kv.set('cs:77', JSON.stringify({ ...JSON.parse(kv.get('cs:77')), ai: false }));
  const wd = await ctx2.request.post('http://localhost:3100/api/ai/race', { data: { q: 'Grejsdalsløbet' } });
  ok(wd.status() == 403 && (await wd.json()).code == 'ai_consent', 'Tilbagetrukket AI-samtykke gælder på alle telefoner', wd.status());
  await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(1200);
  ok(/opdateret \d\d[.:]\d\d/.test(await q.textContent('#stStat')), 'Tidspunkt vises som "opdateret"', await q.textContent('#stStat'));
  await q.fill('#socName', '<img src=x onerror=alert(1)>Mette'); await q.click('#socNew button'); await q.waitForTimeout(600);
  const codeB = (await q.textContent('#socCode').catch(() => '')).trim();
  ok(/^[A-Z0-9]{6}$/.test(codeB) && codeB != codeA, 'Anden bruger får sin egen kode', codeB);
  await q.fill('#socIn', codeB); await q.click('#socAdd button'); await q.waitForTimeout(400);
  ok(/egen kode/.test(await q.textContent('#socMsg')), 'Kan ikke følge sig selv', await q.textContent('#socMsg'));
  await q.fill('#socIn', 'QQQQQQ'); await q.click('#socAdd button'); await q.waitForTimeout(400);
  ok(/Ingen ven/.test(await q.textContent('#socMsg')), 'Ukendt kode afvises', await q.textContent('#socMsg'));
  await q.fill('#socIn', codeA.toLowerCase()); await q.click('#socAdd button'); await q.waitForTimeout(500);
  ok(/José P\./.test(await q.textContent('.flist')), 'Følger ven via kode (små bogstaver virker)', await q.textContent('#socMsg'));
  await p.fill('#socIn', codeB); await p.click('#socAdd button'); await p.waitForTimeout(500);
  ok(await p.$$eval('.fri img', x => x.length) == 0 && /<img/.test(await p.textContent('.flist')), 'Navne vises som tekst (ingen HTML)');
  const inj = await ctx.request.post('http://localhost:3100/api/social', { data: { action: 'save', card: { name: 'x'.repeat(500), ftp: 400, races: Array(50).fill({ name: 'y'.repeat(300), date: '2027-01-01', prio: 'Z' }) } } });
  const pj = await inj.json();
  ok(pj.name.length == 40 && pj.races.length == 8 && pj.races[0].name.length == 60 && pj.races[0].prio == 'B' && !('ftp' in pj) && pj.code == codeA, 'Serveren renser data og beholder koden');
  await ctx.request.post('http://localhost:3100/api/social', { data: { action: 'save', card: { name: 'José P.' } } });
  q.on('dialog', d => d.accept()); p.on('dialog', d => d.accept());
  await p.click('.fset summary'); await p.click('#socDel'); await p.waitForTimeout(500);
  ok(!kv.has('p:42') && !kv.has('c:' + codeA), 'Venneprofil kan slettes');
  await q.reload(); await q.waitForTimeout(1500);
  ok(/Ikke længere delt/.test(await q.textContent('.flist')), 'Venner ser, at profilen er væk');
  await q.click('[data-unf]'); await q.waitForTimeout(500);
  ok(!(sets.get('f:77') || new Set()).size, 'Stop med at følge');
  let lastF; for (let i = 0; i < 31; i++) lastF = await ctx2.request.post('http://localhost:3100/api/social', { data: { action: 'follow', code: 'AAAAA' + (i % 9) } });
  ok(lastF.status() == 429, 'Gæt på koder begrænses', lastF.status());
  await ctx2.close();

  console.log('8b. Stregkode');
  {
  const fa = await (await ctx.request.get('http://localhost:3100/api/food?code=5711111111111')).json();
  ok(fa.found && fa.name == 'Maurten Gel 100' && fa.type == 'gel' && fa.carbs == 25 && fa.sodium == 17 && fa.serving == '1 gel (40 g)', 'Gel omregnes til pr. portion', JSON.stringify(fa));
  const fb = await (await ctx.request.get('http://localhost:3100/api/food?code=5722222222222')).json();
  ok(fb.type == 'drink' && fb.carbs == 80 && fb.sodium == 200 && fb.ml == 500, 'Drik: salt omregnes til natrium', JSON.stringify(fb));
  ok(/^VeloFeed\/1\.0/.test(offLog[0] && offLog[0].ua || ''), 'Sender VeloFeeds egen User-Agent', offLog[0] && offLog[0].ua);
  const offN = offLog.length; await ctx.request.get('http://localhost:3100/api/food?code=5711111111111');
  ok(offLog.length == offN && kv.has('food:5711111111111'), 'Opslag gemmes i cache');
  const bad = await ctx.request.get('http://localhost:3100/api/food?code=12;DROP');
  ok(bad.status() == 400, 'Ugyldig kode afvises', bad.status());
  { // Uden login: opslaget virker, og et billede ender i felterne i stedet for en blindgyde
    const c0 = await b.newContext({ viewport: { width: 390, height: 844 } }), a = await c0.newPage(); a.on('pageerror', e => errs.push('U: ' + e.message));
    await a.goto('http://localhost:3100/#fuel'); await a.waitForTimeout(900);
    await a.click('#bcBtn'); await a.waitForTimeout(400); await a.fill('#bcIn', '5711111111111'); await a.click('#bcF button'); await a.waitForTimeout(700);
    ok(await a.isVisible('#bcSave') && await a.inputValue('#bcSave [name=carbs]') == '25', 'Stregkode virker uden login', await a.textContent('#bcMsg'));
    await a.click('#bcSave .primary'); await a.waitForTimeout(300);
    ok(await a.evaluate(() => JSON.parse(localStorage.getItem('klar.prods') || '[]').length) == 1, 'Produktet gemmes uden login');
    await a.click('#bcBtn'); await a.waitForTimeout(300); await a.setInputFiles('#scanIn', { name: 'gel.png', mimeType: 'image/png', buffer: png }); await a.waitForTimeout(2000);
    ok(/logget ind/.test(await a.textContent('#bcMsg')) && await a.isVisible('#bcSave'), 'Billede uden login: forklaring og felter', await a.textContent('#bcMsg'));
    const x = await c0.request.get('http://localhost:3100/api/food?code=5711111111111', { headers: { 'Sec-Fetch-Site': 'cross-site' } });
    ok(x.status() == 403, 'Andre sider kan ikke bruge opslaget', x.status());
    await c0.close();
  }
  await p.goto('http://localhost:3100/#fuel'); await p.waitForTimeout(1200);
  ok(await p.isVisible('#bcBtn'), 'Scan-knap vises');
  await p.click('#bcBtn'); await p.waitForTimeout(800);
  ok(await p.isVisible('#bcOv') && /nummer/i.test(await p.textContent('#bcMsg')), 'Uden kamera: beder om nummeret, og man kan prøve igen', await p.textContent('#bcMsg'));
  await p.fill('#bcIn', '5711111111111'); await p.click('#bcF button'); await p.waitForTimeout(700);
  ok(await p.inputValue('#bcSave [name=carbs]') == '25' && await p.inputValue('#bcSave [name=name]') == 'Maurten Gel 100', 'Produktet udfyldes automatisk');
  await p.click('#bcSave .primary'); await p.waitForTimeout(500);
  const pr1 = await p.evaluate(() => JSON.parse(localStorage.getItem('klar.prods') || '[]'));
  ok(pr1.some(x => x.code == '5711111111111' && x.carbs == 25 && x.sel) && await p.isHidden('#bcOv'), 'Tilføjes til depot og vinduet lukker');
  await p.click('#bcBtn'); await p.waitForTimeout(500); await p.fill('#bcIn', '5711111111111'); await p.click('#bcF button'); await p.waitForTimeout(600);
  await p.fill('#bcSave [name=carbs]', '26'); await p.click('#bcSave .primary'); await p.waitForTimeout(400);
  const pr2 = await p.evaluate(() => JSON.parse(localStorage.getItem('klar.prods') || '[]').filter(x => x.code == '5711111111111'));
  ok(pr2.length == 1 && pr2[0].carbs == 26, 'Samme stregkode opdaterer i stedet for dublet', pr2.length);
  await p.click('#bcBtn'); await p.waitForTimeout(500); await p.fill('#bcIn', '5733333333333'); await p.click('#bcF button'); await p.waitForTimeout(600);
  ok(await p.$$eval('#bcSave .miss', x => x.length) >= 2 && /gule felter/.test(await p.textContent('#bcMsg')), 'Manglende tal markeres');
  await p.fill('#bcIn', '5799999999999'); await p.click('#bcF button'); await p.waitForTimeout(600);
  ok(/findes ikke/.test(await p.textContent('#bcMsg')) && await p.isVisible('#bcSave'), 'Ukendt vare: kan udfyldes selv');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  ok(await p.isHidden('#bcOv'), 'Escape lukker');
  // Rigtig stregkode på et billede: læses på telefonen uden AI
  const nAi = ai.calls.length, shot = Buffer.from((await p.evaluate(() => {
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const inv = s => s.replace(/./g, c => 1 - c), d = [...'5711111111114'].map(Number);
    const bits = '101' + d.slice(1, 7).map((x, i) => P[d[0]][i] == 'L' ? L[x] : [...inv(L[x])].reverse().join('')).join('') + '01010' + d.slice(7).map(x => inv(L[x])).join('') + '101';
    const c = document.createElement('canvas'); c.width = 700; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 700, 400); x.fillStyle = '#000';
    [...bits].forEach((b, i) => { if (b == '1') x.fillRect(100 + i * 5, 60, 5, 260); }); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await p.click('#bcBtn'); await p.waitForTimeout(300); await p.setInputFiles('#scanIn', { name: 'kode.png', mimeType: 'image/png', buffer: shot }); await p.waitForSelector('#bcSave', { timeout: 9000 });
  ok(await p.inputValue('#bcIn') == '5711111111114' && await p.inputValue('#bcSave [name=name]') == 'Maurten Gel 100' && ai.calls.length == nAi, 'Billede af stregkode læses på telefonen uden AI', await p.textContent('#bcMsg'));
  await p.click('#bcX');
  { // Livescanning: et kamera, der filmer en rigtig stregkode (samme læser som på iPhone)
    const W = 1280, H = 720, y = Buffer.alloc(W * H, 235), uv = Buffer.alloc(W * H / 2, 128);
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], inv = s => s.replace(/./g, c => 1 - c), d = [...'5711111111114'].map(Number);
    const bits = '101' + d.slice(1, 7).map((x, i) => 'LGGLLG'[i] == 'L' ? L[x] : [...inv(L[x])].reverse().join('')).join('') + '01010' + d.slice(7).map(x => inv(L[x])).join('') + '101';
    [...bits].forEach((c, i) => { if (c == '1') for (let r = 200; r < 520; r++) y.fill(16, r * W + 400 + i * 5, r * W + 405 + i * 5); });
    const f = require('path').join(require('os').tmpdir(), 'velofeed-kamera.y4m'); require('fs').writeFileSync(f, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420mpeg2\nFRAME\n`), y, uv]));
    const cb = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + f] });
    const v = await (await cb.newContext({ viewport: { width: 390, height: 844 } })).newPage(); v.on('pageerror', e => errs.push('K: ' + e.message));
    await v.goto('http://localhost:3100/#fuel'); await v.waitForTimeout(900);
    for (const n of [1, 2]) {
      await v.click(n == 1 ? '#bcBtn' : '#bcGo'); await v.waitForSelector('#bcSave', { timeout: 15000 }).catch(() => {});
      ok(await v.isVisible('#bcSave') && await v.inputValue('#bcIn') == '5711111111114' && await v.inputValue('#bcSave [name=carbs]') == '25', 'Kameraet læser stregkoden live, gang ' + n, await v.textContent('#bcMsg'));
      ok(await v.isVisible('#bcGo') && await v.evaluate(() => !document.getElementById('bcVid').srcObject), 'Kameraet slukkes, og man kan scanne igen, gang ' + n);
    }
    await cb.close(); require('fs').unlinkSync(f);
  }
  const sup = await p.evaluate(async () => { const m = await import('/vendor/barcode.js'); return (await m.BarcodeDetector.getSupportedFormats()).includes('ean_13'); });
  ok(sup, 'Indbygget stregkodelæser (iPhone) indlæses');
  }

  console.log('8c. Kalender');
  {
    await p.goto('http://localhost:3100/#i-dag'); await p.waitForTimeout(1200);
    const td = await p.$eval('#cal .cd.td', e => e.dataset.cal).catch(() => '');
    ok(/^\d{4}-\d{2}-\d{2}$/.test(td) && await p.$$eval('#cal .cw', x => x.length) == 7, 'Kalender med i dag markeret', td);
    const fut = await p.$$eval('#cal .cd[data-cal]', (x, t) => x.map(e => e.dataset.cal).filter(k => k > t), td);
    if (fut.length) { await p.click(`[data-cal="${fut[0]}"]`); await p.waitForTimeout(200);
      ok(/Forslag ud fra din sæsonplan/.test(await p.textContent('#cal .cdet')) && await p.$('#cal .cpl strong') != null, 'Kommende dag viser foreslået pas'); }
    if (td.endsWith('-01')) { await p.click('#cal [aria-label="Forrige måned"]'); await p.waitForTimeout(200); } // den 1. er der ingen tidligere dage i måneden
    const pastDone = await p.$$eval('#cal .cd.pst .ck', x => x.length);
    ok(pastDone > 0, 'Gennemførte ture markeres', pastDone);
    const m0 = await p.textContent('#cal .cnav b'); await p.click('[data-calm="1"]'); await p.waitForTimeout(200);
    ok(await p.textContent('#cal .cnav b') != m0, 'Bladr til næste måned');
    await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 40); const k = d.toISOString().slice(0, 10); localStorage.setItem('vyro.races', JSON.stringify([{ id: 'kt', name: 'Testløbet', date: k, prio: 'A', sport: 'bike', route: { label: '100 km', km: 100, elev: 800 } }])); });
    await p.reload(); await p.waitForTimeout(1200);
    for (let i = 0; i < 3 && !(await p.$('#cal .cd.rc')); i++) { await p.click('[data-calm="1"]'); await p.waitForTimeout(150); }
    ok(await p.$('#cal .cd.rc') != null, 'Løb vises i kalenderen');
    await p.click('#cal .cd.rc'); await p.waitForTimeout(200);
    ok(/Løbsdag: Testløbet/.test(await p.textContent('#cal .cdet')), 'Løbsdag i detaljer');
    ok(/om 5 uger \(40 dage\)/.test(await p.textContent('#races')), 'Nedtælling i uger til løbet', (await p.textContent('#races')).slice(0, 120));
    await p.evaluate(() => localStorage.removeItem('vyro.races'));
    await p.reload(); await p.waitForTimeout(1200);
    const tm = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); });
    while (!(await p.$(`#cal [data-cal="${tm}"]`))) { await p.click('[data-calm="1"]'); await p.waitForTimeout(150); }
    await p.click(`#cal [data-cal="${tm}"]`); await p.waitForTimeout(200);
    const n1 = await p.textContent('#cal .cpl strong');
    await p.click('#cal [data-calmvo]'); await p.waitForTimeout(200);
    const to = await p.$eval('#cal [data-calmv]', e => e.dataset.calmv);
    await p.click('#cal [data-calmv]'); await p.waitForTimeout(200);
    ok(/Flyttet fra/.test(await p.textContent('#cal .cdet')) && await p.textContent('#cal .cpl strong') == n1, 'Flyt pas til en anden dag', to);
    ok(JSON.parse(await p.evaluate(() => localStorage.getItem('vyro.calMov')))[to] == tm, 'Flyttet pas gemmes');
    await p.click('#cal [data-calrst]'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => localStorage.getItem('vyro.calMov')) == '{}', 'Nulstil flyttede pas');
  }

  console.log('8d. Konto og synkronisering');
  {
    await p.goto('http://localhost:3100/#fuel'); await p.waitForTimeout(800);
    await p.evaluate(() => localStorage.setItem('vyro.races', JSON.stringify([{ id: 'sy', name: 'Synkløbet', date: '2027-06-01', prio: 'A', sport: 'bike', route: { label: '90 km', km: 90, elev: 600 } }])));
    await p.waitForTimeout(2500);
    const h = hashes.get('u:42') || new Map();
    ok(/Synkløbet/.test(h.get('vyro.races') || ''), 'Løb gemmes under kontoen', [...h.keys()].join(','));
    ok(![...h.keys()].some(k => /pb|yl|pw|prof|chat|skip|trip/.test(k)), 'Strava-data gemmes ikke på serveren', [...h.keys()].join(','));
    const ctx3 = await b.newContext({ viewport: { width: 390, height: 844 } }), n = await ctx3.newPage();
    n.on('pageerror', e => errs.push('N: ' + e.message));
    await n.goto('http://localhost:3100/api/strava/login'); await n.waitForURL('http://localhost:3100/#i-dag'); await n.waitForTimeout(3000);
    ok(!(await n.$('#vco')), 'Ny telefon: samtykket huskes');
    ok(/Synkløbet/.test(await n.evaluate(() => localStorage.getItem('vyro.races') || '')), 'Ny telefon: løbene hentes fra kontoen');
    await n.goto('http://localhost:3100/#i-dag'); await n.waitForTimeout(1200);
    ok(/Synkløbet/.test(await n.textContent('#races')), 'Ny telefon: løbet vises i appen');
    await n.evaluate(() => localStorage.setItem('vyro.races', '[]')); await n.waitForTimeout(2500);
    await p.reload(); await p.waitForTimeout(3000);
    ok(!/Synkløbet/.test(await p.evaluate(() => localStorage.getItem('vyro.races') || '')), 'Ændring på én telefon når den anden');
    const big = await ctx.request.post('http://localhost:3100/api/sync', { data: { items: { 'vyro.races': { v: 'x'.repeat(200000), t: Date.now() }, 'evil.key': { v: '1', t: Date.now() } } } });
    ok(big.status() == 200 && !(await big.json()).saved.length, 'For store data og ukendte nøgler afvises');
    const so = await ctx3.request.post('http://localhost:3100/api/account', { data: { action: 'signout' } });
    ok(so.status() == 200 && (await ctx3.request.get('http://localhost:3100/api/account')).status() == 401 && hashes.has('u:42'), 'Log ud bevarer kontoen');
    await ctx3.close();
  }

  console.log('9. Privatliv og vilkår');
  for (const pg of ['privatliv', 'vilkaar']) {
    const r = await ctx.request.get('http://localhost:3100/' + pg);
    const t = await r.text();
    ok(r.status() == 200 && /<h1>/.test(t) && !/\/\*STYLE\*\//.test(t) && /Strava/.test(t), '/' + pg + ' vises', r.status());
  }
  ok(/privatliv/.test(await p.innerHTML('footer')), 'Link i bunden af appen');
  {
    const mf = await ctx.request.get('http://localhost:3100/manifest.webmanifest'), mj = await mf.json().catch(() => ({}));
    ok(mf.status() == 200 && mj.display == 'standalone' && mj.icons.length == 3, 'Manifest med fuldskærm og ikoner');
    for (const ic of [...mj.icons.map(x => x.src), '/icons/apple-touch-icon.png']) { const r = await ctx.request.get('http://localhost:3100' + ic); ok(r.status() == 200 && /image\/png/.test(r.headers()['content-type']), 'Ikon ' + ic, r.status()); }
    ok(await p.$eval('link[rel=apple-touch-icon]', x => x.href).catch(() => '') != '' && await p.$('meta[name=apple-mobile-web-app-capable]') != null, 'iPhone-tags');
    const sw = await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r; });
    ok(sw, 'Service worker registreret');
    const cdp = await ctx.newCDPSession(p), inst = await cdp.send('Page.getInstallabilityErrors');
    ok(!inst.installabilityErrors.length, 'Chrome: appen kan installeres', JSON.stringify(inst.installabilityErrors));
  }
  await ctx.request.post('http://localhost:3100/api/social', { data: { action: 'save', card: { name: 'José P.' } } });
  await ctx.request.post('http://localhost:3100/api/social', { data: { action: 'follow', code: codeB } });
  ok(kv.has('p:42') && sets.get('f:42').size == 1, 'Klar til afbryd-test');
  console.log('10. Afbryd');
  await p.goto('http://localhost:3100/api/strava/login'); await p.waitForURL('http://localhost:3100/#i-dag'); await p.waitForTimeout(800);
  await ctx.request.get('http://localhost:3100/api/strava/logout', { headers: { 'Sec-Fetch-Site': 'cross-site' }, maxRedirects: 0 });
  ok(kv.has('p:42') && kv.has('cs:42'), 'Link fra et andet website kan ikke slette kontoen');
  const gammel = (await ctx.cookies()).find(c => c.name == 'vyro_s').value; // en anden telefon, der stadig er logget ind
  await p.evaluate(() => sessionStorage.setItem('vyro.del', '1')); // sættes af knappen
  await p.goto('http://localhost:3100/api/strava/logout'); await p.waitForTimeout(1200);
  ok(/Din konto er slettet/.test(await p.textContent('#vcoDel').catch(() => '')) && !(await p.evaluate(() => localStorage.getItem('vyro.pb'))), 'Skriftlig bekræftelse på sletning, og telefonen ryddes');
  ok(/^Bearer at\d+$/.test(log.deauth || ''), 'Adgang tilbagekaldes hos Strava');
  ok(!(await ctx.cookies()).some(c => c.name == 'vyro_s' && c.value), 'Cookie slettes');
  ok(!kv.has('p:42') && !(sets.get('f:42') || new Set()).size, 'Venneprofil og venneliste slettes ved afbrydelse');
  ok(!hashes.has('u:42') && !kv.has('cs:42'), 'Kontodata og samtykke slettes ved afbrydelse');
  {
    const H = { cookie: 'vyro_s=' + gammel, 'Content-Type': 'application/json' };
    const g = await fetch('http://localhost:3100/api/account', { headers: H }).then(r => r.json()), y = await fetch('http://localhost:3100/api/sync', { headers: H });
    ok(g.consent === null && y.status == 403 && !hashes.has('u:42'), 'Slettet konto: en anden telefon kan hverken læse eller gemme uden nyt samtykke', JSON.stringify([g, y.status]));
  }
  ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 390, 'Ingen vandret scroll', sw);
  await p.screenshot({ path: 'test/sidst.png' });

  console.log('11. Intervals.icu (uden Strava) og import af filer');
  {
    const c5 = await b.newContext({ viewport: { width: 390, height: 844 } }), q = await c5.newPage();
    const e5 = []; q.on('pageerror', e => e5.push(e.message)); q.on('console', m => { if (m.type() == 'error' && !/401|Failed to load resource/.test(m.text())) e5.push(m.text()); });
    q.on('dialog', d => d.accept());
    await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(1200);
    ok(await q.isVisible('#stConnect') && /Garmin/.test(await q.textContent('#stConnect')), 'Bjælken tilbyder også andre ure');
    ok(await q.isVisible('#icuBox') && await q.isVisible('#impBox'), 'Forbindelser: Intervals.icu og import vises');
    const csrf = await q.evaluate(() => fetch('/api/icu', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'connect', key: 'goodkey12345' }) }).then(r => r.status));
    ok(csrf == 415, 'POST uden JSON afvises (CSRF)', csrf);
    ok(await q.isVisible('#icuGoO') && await q.isHidden('#icuKey'), 'Én knap – nøglefeltet er gemt under "Avanceret"');
    ok(await q.getAttribute('#stAlt', 'href') == '/api/icu/login', 'Bjælkens knap går direkte til Intervals.icu-login');
    await q.click('#icuAdv summary'); await q.fill('#icuKey', 'forkertnoegle1'); await q.click('#icuGo'); await q.waitForTimeout(700);
    ok(/afviste nøglen/.test(await q.textContent('#icuMsg')), 'Forkert nøgle afvises med forklaring', await q.textContent('#icuMsg'));
    const badSt = await c5.request.get('http://localhost:3100/api/icu/callback?code=icukode&state=forkert', { maxRedirects: 0 });
    ok(badSt.headers().location == '/?icu=fejl#profil', 'Forkert state afvises (CSRF)', badSt.headers().location);
    await q.click('#icuGoO'); await q.waitForURL('http://localhost:3100/#i-dag');
    ok(icuLog.authorize && icuLog.authorize.client_id == '99' && icuLog.authorize.redirect_uri == 'http://localhost:3100/api/icu/callback' && /WELLNESS:READ/.test(icuLog.authorize.scope), 'Login sendes til Intervals.icu med rigtige oplysninger', JSON.stringify(icuLog.authorize));
    ok(icuLog.token && icuLog.token.code == 'icukode', 'Kode byttes til adgang');
    await q.waitForSelector('#vco', { timeout: 5000 });
    ok(true, 'Samtykke vises efter Intervals.icu-login');
    const ck5 = (await c5.cookies()).find(c => c.name == 'vyro_s');
    ok(ck5 && ck5.httpOnly && !/icutok/.test(decodeURIComponent(ck5.value)), 'Adgangen ligger krypteret i httpOnly-cookie');
    await consent(q, false);
    ok(JSON.parse(kv.get('cs:icu:i777') || '{}').health === true, 'Konto og samtykke på Intervals.icu-id');
    await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(2000);
    ok(/Icurytter/.test(await q.textContent('#pName')), 'Navn fra Intervals.icu', await q.textContent('#pName'));
    ok(/280/.test(await q.textContent('#pK')) && /71/.test(await q.textContent('#pK')), 'FTP og vægt fra Intervals.icu', await q.textContent('#pK'));
    ok((await q.textContent('#pz')).includes('W'), 'Wattzoner fra Intervals.icu');
    ok(/Forbundet/.test(await q.textContent('#cnIc')), 'Intervals.icu står som forbundet');
    ok(/Ikke forbundet/.test(await q.textContent('#cnSt')), 'Strava står som ikke forbundet', await q.textContent('#cnSt'));
    ok(/Via Intervals/.test(await q.textContent('#cnGa')), 'Søvn/HRV via Intervals.icu', await q.textContent('#cnGa'));
    ok(await q.isHidden('#stConnect').catch(() => true), 'Ingen Strava-bjælke, når Intervals.icu er forbundet');
    await q.goto('http://localhost:3100/#i-dag'); await q.waitForTimeout(800);
    ok(/6[123]/.test(await q.textContent('#gaBody')), 'HRV fra uret vises', (await q.textContent('#gaBody')).slice(0, 80));
    await q.goto('http://localhost:3100/#fuel'); await q.waitForTimeout(600);
    ok(/Icu-tur/.test(await q.textContent('#trips')), 'Ture fra Intervals.icu i Fuel');
    await q.goto('http://localhost:3100/#udvikling'); await q.waitForTimeout(2000);
    ok(/28[0-9]|29[0-9]/.test(await q.textContent('#ftpBig')), 'FTP-udvikling fra Intervals.icu-kurver', await q.textContent('#ftpBig'));
    ok(icuLog.some(x => /power-curves\.json\?type=Ride&curves=r\.\d{4}-01-01\.\d{4}-01-31/.test(x)), 'Månedskurver hentes i ét kald');
    ok(!icuLog.some(x => /streams/.test(x)), 'Ingen tunge stream-kald');
    // Filimport
    const before = icuLog.length;
    await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(800);
    await q.click('#impBox summary');
    await q.setInputFiles('#impIn', ['test/fixtures/strava-export.zip', 'test/fixtures/ride.fit']);
    await q.waitForFunction(() => /importeret/.test(document.getElementById('impMsg')?.textContent || ''), null, { timeout: 15000 });
    const im = await q.evaluate(() => JSON.parse(localStorage.getItem('vyro.imp')));
    ok(im && im.acts.length == 3, 'Strava-arkiv + .fit: 3 ture (samme tur kun én gang)', im && im.acts.length);
    ok(im && im.acts.find(a => a.name == 'Bakketur').b[1200] == 330, 'Bedste 20 min læst fra .fit i arkivet', JSON.stringify(im && im.acts.find(a => a.name == 'Bakketur')));
    ok(/3 ture importeret, 2 med watt/.test(await q.textContent('#impMsg')), 'Besked efter import', await q.textContent('#impMsg'));
    ok(/3 ture/.test(await q.textContent('#cnImp')), 'Antal importerede ture vises');
    ok(!hashes.get('u:icu:i777') || ![...hashes.get('u:icu:i777').keys()].includes('vyro.imp'), 'Importerede filer sendes ikke til serveren');
    await q.goto('http://localhost:3100/#udvikling'); await q.waitForTimeout(2000);
    const y2 = String(new Date().getFullYear() - 1);
    ok((await q.textContent('#pcLeg')).includes(y2), 'Kraftkurven har tidligere år', await q.textContent('#pcLeg'));
    ok(icuLog.length >= before, 'Intervals.icu stadig brugt');
    // Afbryd: kun Intervals.icu → log ud, konto bevares
    await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(800);
    await q.click('#icuOff'); await q.waitForTimeout(1200);
    ok(!(await c5.cookies()).some(c => c.name == 'vyro_s' && c.value), 'Afbryd logger ud');
    ok(kv.has('cs:icu:i777'), 'Kontoen bevares ved afbrydelse (kan forbinde igen)');
    ok(await q.evaluate(() => localStorage.getItem('vyro.imp')) == null, 'Telefonens data ryddes ved log ud');
    ok(!e5.length, 'Ingen JS-fejl (Intervals.icu)', e5.join(' | '));
    await c5.close();
  }
  console.log('12. Én kilde ad gangen og sletning');
  {
    const c6 = await b.newContext({ viewport: { width: 390, height: 844 } }), q = await c6.newPage(), e6 = [];
    q.on('pageerror', e => e6.push(e.message)); q.on('dialog', d => d.accept()); athlete = 55;
    await q.goto('http://localhost:3100/api/strava/login'); await q.waitForURL('http://localhost:3100/#i-dag'); await consent(q);
    ok(await q.$('#srcBox') == null, 'Kun Strava: intet valg af kilde');
    await q.goto('http://localhost:3100/api/icu/login'); await q.waitForURL('http://localhost:3100/#i-dag'); await q.waitForTimeout(3500);
    const trips = async () => { await q.goto('http://localhost:3100/#fuel'); await q.waitForTimeout(900); return q.textContent('#trips'); };
    let t = await trips();
    ok(/Icu-tur/.test(t) && !/Morgentur|Watopia/.test(t), 'Ur og Strava forbundet: kun ture fra uret', t.slice(0, 120));
    ok(/ikke valgt/.test(await q.textContent('#cnSt')), 'Strava vises som forbundet, men ikke valgt', await q.textContent('#cnSt'));
    ok(await q.evaluate(() => !window.VYRO_NOAI && !localStorage.getItem('vyro.pb')), 'Coachen ser uret, og Strava-tal er ryddet');
    await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(800);
    await q.screenshot({ path: 'public/_kilde.png', fullPage: true });
    await q.click('#srcBox [data-src=strava]'); await q.waitForTimeout(3500);
    t = await trips();
    ok(!/Icu-tur/.test(t) && /Morgentur|Watopia/.test(t), 'Skift til Strava: kun ture fra Strava', t.slice(0, 120));
    ok(await q.evaluate(() => window.VYRO_NOAI === true), 'Coachen ser ikke Strava-ture');
    ok(!/6[123] ms/.test(await q.textContent('#gaBody')), 'Søvn/HRV blandes ikke med Strava');
    // Sletning: fejler databasen, siges det, og man er stadig logget ind
    await q.goto('http://localhost:3100/#profil'); await q.waitForTimeout(800); await q.click('#vcLink');
    kvDown = true; await q.click('#vcDel'); await q.waitForTimeout(900);
    ok(/blev ikke slettet/.test(await q.textContent('#vcMsg')) && kv.has('cs:55'), 'Fejl ved sletning vises', await q.textContent('#vcMsg'));
    kvDown = false; await q.click('#vcDel'); await q.waitForSelector('#vcoDel', { timeout: 5000 }).catch(() => {});
    const d = await q.textContent('#vcoDel').catch(() => '');
    ok(/Din konto er slettet/.test(d) && /Bekræftelse, .*20\d\d/.test(d) && !kv.has('cs:55'), 'Sletning bekræftes skriftligt med dato', d);
    await q.screenshot({ path: 'public/_slettet.png' });
    await q.evaluate(() => localStorage.setItem('vyro.imp', '{"acts":[]}')); await q.goto('http://localhost:3100/?konto=slettet#profil'); await q.waitForTimeout(800);
    ok(await q.$('#vcoDel') == null && await q.evaluate(() => !!localStorage.getItem('vyro.imp')), 'Et fremmed link kan ikke rydde telefonen');
    ok(!e6.length, 'Ingen JS-fejl (kilder)', e6.join(' | ')); athlete = 42; await c6.close();
  }
  console.log('Strava API-adresse');
  {
    const run = extra => new Promise(r => { let o = ''; const c = spawn('node', ['--input-type=module', '-e', "import { strava } from './api/_lib.js'; globalThis.fetch = async u => { console.log(String(u)); return { ok: true, json: async () => ({}) }; }; await strava({ at: 'x' }, '/athlete');"], { env: { PATH: process.env.PATH, ...extra } }); c.stdout.on('data', d => o += d); c.on('exit', () => r(o.trim())); });
    const u0 = await run({}), u1 = await run({ STRAVA_API_BASE: 'https://api.example.org/' });
    ok(u0 == 'https://www.strava.com/api/v3/athlete', 'Standard er uændret', u0);
    ok(u1 == 'https://api.example.org/athlete', 'STRAVA_API_BASE skifter kun API-adressen', u1);
  }
} finally { await b.close(); dev.kill(); fake.close(); claudeFake.close(); upstash.close(); off.close(); icuSrv.close(); }
console.log(`\n${pass} bestået, ${fail} fejlet`);
process.exit(fail ? 1 : 0);
