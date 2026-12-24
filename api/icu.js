// Intervals.icu: "Log ind med Intervals.icu" (OAuth, ét klik) – eller som reserve brugerens egen API-nøgle.
// Adgangen ligger krypteret i login-cookien – aldrig i databasen. Data hentes direkte og gemmes ikke på serveren.
// Miljøvariabler til OAuth: ICU_CLIENT_ID, ICU_CLIENT_SECRET (fra Intervals.icu, når VeloFeed er godkendt som app).
// GET /api/icu/login → Intervals.icu → /api/icu/callback   GET ?kind=config → { oauth }
// POST { action: 'connect', key, id? } | { action: 'disconnect' }
// GET ?kind=profile | activities&oldest&newest | curves&year | wellness&days
import crypto from 'node:crypto';
import { session, readSession, saveSession, clearSession, json, query, notJson, cookies, setCookie, redirect, origin } from './_lib.js';
import { consentOf, needConsent } from './_account.js';

const ICU = () => (process.env.ICU_BASE || 'https://intervals.icu').replace(/\/$/, '');
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DURS = [5, 30, 60, 300, 600, 1200, 1800, 3600];

async function icu(c, path, params = {}) {
  const u = new URL(ICU() + '/api/v1' + path.replace('{id}', encodeURIComponent(c.id)));
  Object.entries(params).forEach(([k, v]) => v != null && v !== '' && u.searchParams.set(k, v));
  const auth = c.tok ? 'Bearer ' + c.tok : 'Basic ' + Buffer.from('API_KEY:' + c.key).toString('base64');
  const r = await fetch(u, { headers: { Authorization: auth, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw Object.assign(new Error('Intervals.icu ' + r.status), { status: r.status });
  return r.json();
}
async function body(req) {
  if (req.body && typeof req.body == 'object') return req.body;
  let b = ''; for await (const c of req) { b += c; if (b.length > 2000) throw new Error('too_large'); }
  return JSON.parse(b || '{}') || {};
}
const num = v => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
const day = d => { const x = new Date(Date.now() - d * 864e5); return x.toISOString().slice(0, 10); };

// Watt- og pulszoner fra cykel-indstillingerne (power_zones er % af FTP, hr_zones er øvre grænser i bpm)
export function profileOf(a) {
  const ss = (a.sportSettings || []).find(x => (x.types || []).some(t => /Ride/.test(t))) || (a.sportSettings || [])[0] || {};
  const ftp = num(ss.ftp), pz = [], hz = [];
  if (ftp && Array.isArray(ss.power_zones)) ss.power_zones.forEach((p, i, arr) => pz.push({ zone: i + 1, min: i ? Math.round(arr[i - 1] * ftp / 100) + 1 : 0, max: i == arr.length - 1 || p >= 500 ? null : Math.round(p * ftp / 100) }));
  if (Array.isArray(ss.hr_zones)) ss.hr_zones.forEach((h, i, arr) => hz.push({ zone: i + 1, min: i ? arr[i - 1] + 1 : 0, max: i == arr.length - 1 ? null : h }));
  return { first_name: String(a.firstname || (a.name || '').split(' ')[0] || '').slice(0, 40), weight: num(a.icu_weight) || num(a.weight), ftp, power_zones: pz, heart_rate_zones: hz };
}
// Samme form som Strava-aktiviteterne i appen
export function actOf(a) {
  if (!a || !a.start_date_local || !a.moving_time) return null; // aktiviteter fra Strava udleveres ikke af Intervals.icu
  const w = num(a.icu_weighted_avg_watts), aw = num(a.icu_average_watts);
  return { id: 'icu' + String(a.id).replace(/\D/g, ''), name: String(a.name || 'Aktivitet').slice(0, 120), sport_type: String(a.type || ''), start_local: String(a.start_date_local),
    garmin: /garmin/i.test(a.device_name || '') ? String(a.device_name).slice(0, 40) : undefined, trainer: !!a.trainer, average_watts: aw, weighted_average_watts: w, device_watts: !!a.device_watts || !!w,
    summary: { moving_time: num(a.moving_time), relative_effort: num(a.icu_training_load), distance: num(a.distance), elevation_gain: num(a.total_elevation_gain) } };
}
// Bedste watt pr. varighed for hver måned i året – med datoen for præstationen
export function curvesOf(set, months) {
  const list = Array.isArray(set) ? set : (set && set.list) || [], acts = (set && set.activities) || {};
  const dateOf = id => { const a = Array.isArray(acts) ? acts.find(x => String(x.id) == String(id)) : acts[id]; return a && a.start_date_local ? String(a.start_date_local).slice(0, 10) : null; };
  return list.map((c, i) => {
    const b = {}, d = {}, secs = c.secs || [], vals = c.values || c.watts || [];
    DURS.forEach(s => { const k = secs.indexOf(s); if (k >= 0 && vals[k] > 0) { b[s] = Math.round(vals[k]); d[s] = dateOf((c.activity_id || [])[k]) || months[i][1]; } });
    return { m: months[i][0], b, d };
  }).filter(x => Object.keys(x.b).length);
}

const oauthReady = () => !!(process.env.ICU_CLIENT_ID && process.env.ICU_CLIENT_SECRET);
// Gemmer Intervals.icu-adgangen i sessionen; en eksisterende Strava-konto beholdes
async function connectAs(req, res, c) {
  const s = readSession(req) || {}, ns = s.rt || s.icu ? s : {};
  if (ns.icu && ns.icu.id != c.id && !ns.rt) return false; // anden Intervals.icu-konto: log ud først
  ns.icu = c;
  if (!ns.aid) ns.aid = 'icu:' + c.id;
  await consentOf(ns);
  saveSession(req, res, ns);
  return true;
}
async function oauth(req, res, q) {
  if (!oauthReady()) return redirect(res, '/?icu=ikke-klar#profil');
  if (q.kind == 'login') {
    const state = crypto.randomBytes(16).toString('hex');
    setCookie(req, res, 'vyro_istate', state, 600);
    const u = new URL(ICU() + '/oauth/authorize');
    u.search = new URLSearchParams({ client_id: process.env.ICU_CLIENT_ID, redirect_uri: origin(req) + '/api/icu/callback', scope: 'ACTIVITY:READ,WELLNESS:READ,SETTINGS:READ', state }).toString();
    return redirect(res, u.toString());
  }
  const st = cookies(req).vyro_istate;
  setCookie(req, res, 'vyro_istate', '', 0);
  if (q.error) return redirect(res, '/?icu=afvist#profil');
  if (!q.code || !st || q.state !== st) return redirect(res, '/?icu=fejl#profil');
  try {
    const r = await fetch(ICU() + '/api/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ client_id: process.env.ICU_CLIENT_ID, client_secret: process.env.ICU_CLIENT_SECRET, code: q.code, redirect_uri: origin(req) + '/api/icu/callback' }) });
    if (!r.ok) throw Object.assign(new Error('Intervals.icu token ' + r.status), { status: r.status });
    const t = await r.json(), tok = String(t.access_token || '');
    if (!tok) throw new Error('intet token');
    let id = String((t.athlete && t.athlete.id) || '');
    if (!/^i?\d{1,12}$/.test(id)) id = String((await icu({ id: '0', tok }, '/athlete/{id}')).id || '');
    if (!/^i?\d{1,12}$/.test(id) || id == '0') throw new Error('intet atlet-id');
    if (!(await connectAs(req, res, { id, tok }))) return redirect(res, '/?icu=anden-konto#profil');
    redirect(res, '/#i-dag');
  } catch (e) {
    console.error('Intervals.icu-login fejlede:', e.status || '', e.message);
    redirect(res, '/?icu=fejl#profil');
  }
}

export default async function handler(req, res) {
  const q0 = query(req);
  if (req.method == 'GET' && (q0.kind == 'login' || q0.kind == 'callback')) return oauth(req, res, q0);
  if (req.method == 'GET' && q0.kind == 'config') return json(res, 200, { oauth: oauthReady() });
  if (req.method == 'POST') {
    if (notJson(req, res)) return;
    let b; try { b = await body(req); } catch { return json(res, 400, { code: 'bad_json' }); }
    const s = readSession(req) || {};
    if (b.action == 'connect') {
      const key = String(b.key || '').trim(), id = String(b.id || '').trim() || '0';
      if (!/^[A-Za-z0-9_-]{8,80}$/.test(key) || !/^i?\d{1,12}$/.test(id)) return json(res, 400, { code: 'bad_key' });
      let a;
      try { a = await icu({ id, key }, '/athlete/{id}'); } catch (e) { return json(res, e.status == 401 || e.status == 403 || e.status == 404 ? 400 : 502, { code: e.status == 401 || e.status == 403 || e.status == 404 ? 'bad_key' : 'upstream_error' }); }
      const aid = String(a.id || id);
      if (!/^i?\d{1,12}$/.test(aid) || aid == '0') return json(res, 400, { code: 'bad_key' });
      if (!(await connectAs(req, res, { id: aid, key }))) return json(res, 409, { code: 'other_account' });
      return json(res, 200, { ok: true, name: String(a.firstname || '').slice(0, 40) });
    }
    if (b.action == 'disconnect') {
      if (!s.icu) return json(res, 200, { ok: true });
      if (s.rt) { delete s.icu; saveSession(req, res, s); } else clearSession(req, res); // kun Intervals.icu: log ud (kontoen bevares)
      return json(res, 200, { ok: true, signedOut: !s.rt });
    }
    return json(res, 400, { code: 'bad_request' });
  }
  if (req.method != 'GET') return json(res, 405, { code: 'method_not_allowed' });
  let s;
  try { s = await session(req, res); } catch { return json(res, 502, { code: 'upstream_error' }); }
  if (!s || !s.icu) return json(res, 401, { code: 'not_connected' });
  if (!(await needConsent(res, s))) return;
  const q = query(req), c = s.icu, cache = q.r ? 'no-store' : 'private, max-age=300';
  try {
    if (q.kind == 'profile') return json(res, 200, profileOf(await icu(c, '/athlete/{id}')), cache);
    if (q.kind == 'activities') {
      const oldest = DATE.test(q.oldest || '') ? q.oldest : day(150), newest = DATE.test(q.newest || '') ? q.newest : day(-1);
      const list = await icu(c, '/athlete/{id}/activities', { oldest, newest, limit: 2000,
        fields: 'id,start_date_local,type,name,moving_time,distance,total_elevation_gain,icu_training_load,icu_weighted_avg_watts,icu_average_watts,trainer,device_watts' });
      return json(res, 200, { activities: (Array.isArray(list) ? list : []).map(actOf).filter(Boolean) }, cache);
    }
    if (q.kind == 'curves') {
      const y = Number(q.year), cy = new Date().getFullYear();
      if (!(y >= cy - 5 && y <= cy)) return json(res, 400, { code: 'bad_request' });
      const months = [];
      for (let m = 1; m <= 12; m++) { const a = `${y}-${String(m).padStart(2, '0')}-01`; if (a > day(0)) break; const e = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); months.push([m, a, e]); }
      const set = await icu(c, '/athlete/{id}/power-curves.json', { type: 'Ride', curves: months.map(x => `r.${x[1]}.${x[2]}`).join(',') });
      return json(res, 200, { year: y, months: curvesOf(set, months) }, y < cy ? 'private, max-age=86400' : cache);
    }
    if (q.kind == 'wellness') {
      const n = Math.max(1, Math.min(120, Number(q.days) || 42));
      const list = await icu(c, '/athlete/{id}/wellness.json', { oldest: day(n), newest: day(0) });
      return json(res, 200, { rows: (Array.isArray(list) ? list : []).filter(w => DATE.test(String(w.id))).map(w => ({ date: w.id, hrv: num(w.hrv), restingHR: num(w.restingHR), sleepSeconds: num(w.sleepSecs), weight: num(w.weight) })) }, cache);
    }
    json(res, 400, { code: 'bad_request' });
  } catch (e) {
    if (e.status == 401 || e.status == 403) return json(res, 401, { code: 'icu_key' });
    if (e.status == 429) return json(res, 429, { code: 'rate_limited' });
    json(res, 502, { code: 'upstream_error' });
  }
}
