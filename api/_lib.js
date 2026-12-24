// Fælles hjælpere: krypteret session-cookie og Strava-tokens.
// Miljøvariabler: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, SESSION_SECRET (lang tilfældig tekst).
import crypto from 'node:crypto';

export const STRAVA = process.env.STRAVA_BASE || 'https://www.strava.com';
// API-adressen kan skiftes uafhængigt af login (OAuth): sæt STRAVA_API_BASE til hele basis-adressen inkl. evt. sti.
export const STRAVA_API = (process.env.STRAVA_API_BASE || STRAVA + '/api/v3').replace(/\/$/, '');
const COOKIE = 'vyro_s', TIMEOUT = 12_000; // giv op på Strava efter 12 s i stedet for at hænge
const key = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET mangler eller er kortere end 32 tegn');
  return crypto.createHash('sha256').update(s).digest();
};

export function seal(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
}
export function unseal(txt) {
  try {
    const b = Buffer.from(txt, 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
  } catch { return null; }
}

export function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) { const v = p.slice(i + 1).trim(); try { out[p.slice(0, i).trim()] = decodeURIComponent(v); } catch { out[p.slice(0, i).trim()] = v; } } }); // ugyldig kodning må ikke vælte kaldet
  return out;
}
const secure = req => (req.headers['x-forwarded-proto'] || '').includes('https') || process.env.VERCEL ? '; Secure' : '';
export function setCookie(req, res, name, val, maxAge) {
  const prev = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...[].concat(prev), `${name}=${encodeURIComponent(val)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure(req)}`]);
}
export const origin = req => (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`).replace(/\/$/, '');
export const query = req => Object.fromEntries(new URL(req.url, 'http://x').searchParams);
export function json(res, code, obj, cache) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.setHeader('Vary', 'Cookie');
  res.end(JSON.stringify(obj));
}
// POST skal være JSON: en formular fra et andet website kan ikke sende det uden CORS-godkendelse (beskytter mod CSRF)
export const notJson = (req, res) => {
  if (/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return false;
  json(res, 415, { code: 'json_required' }); return true;
};
export function redirect(res, to) { res.statusCode = 302; res.setHeader('Location', to); res.end(); }

async function tokenCall(params) {
  const r = await fetch(STRAVA + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: process.env.STRAVA_CLIENT_ID, client_secret: process.env.STRAVA_CLIENT_SECRET, ...params }), signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw Object.assign(new Error('Strava token-fejl ' + r.status), { status: r.status });
  return r.json();
}
export async function exchangeCode(code) { return tokenCall({ code, grant_type: 'authorization_code' }); }

// Giver brugerens session – eller null, hvis ikke logget ind. En session har Strava (rt/at) og/eller Intervals.icu (icu).
// Strava-tokenet fornyes automatisk.
export const readSession = req => unseal(cookies(req)[COOKIE] || '');
export async function session(req, res) {
  const s = readSession(req);
  if (!s || (!s.rt && !s.icu)) return null;
  if (s.rt && (!s.at || s.exp - 120 < Date.now() / 1000)) {
    try {
      const t = await tokenCall({ grant_type: 'refresh_token', refresh_token: s.rt });
      Object.assign(s, { at: t.access_token, rt: t.refresh_token, exp: t.expires_at });
      saveSession(req, res, s);
    } catch (e) {
      if (e.status != 400 && e.status != 401) throw e;
      if (!s.icu) { clearSession(req, res); return null; }
      delete s.rt; delete s.at; delete s.exp; saveSession(req, res, s); // Strava afbrudt, Intervals.icu virker stadig
    }
  }
  return s;
}
export const saveSession = (req, res, s) => setCookie(req, res, COOKIE, seal(s), 180 * 86400);
export const clearSession = (req, res) => setCookie(req, res, COOKIE, '', 0);

export async function strava(s, path, params = {}) {
  if (!s.at) throw Object.assign(new Error('Strava ikke forbundet'), { status: 401 });
  const u = new URL(STRAVA_API + path);
  Object.entries(params).forEach(([k, v]) => v != null && v !== '' && u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + s.at }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw Object.assign(new Error('Strava ' + r.status), { status: r.status, retryAfter: r.headers.get('retry-after') });
  return r.json();
}
// Fjerner VeloFeeds adgang hos Strava. Svarer false, hvis Strava ikke bekræftede det.
export async function deauthorize(s) {
  try { return (await fetch(STRAVA + '/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + s.at }, signal: AbortSignal.timeout(TIMEOUT) })).ok; } catch { return false; }
}
