// Besked fra Strava, når en bruger fjerner VeloFeeds adgang inde på Strava (Stravas API-regler kræver, at vi så sletter alt om brugeren).
// Strava signerer ikke beskederne. Derfor indeholder adressen en hemmelig kode, som kun Strava og VeloFeed kender.
import crypto from 'node:crypto';
import { STRAVA_API, json, query, origin } from './_lib.js';
import { redis, storeReady } from './_store.js';
import { deleteAll } from './_account.js';

const code = () => crypto.createHmac('sha256', String(process.env.SESSION_SECRET || '')).update('strava-webhook').digest('hex').slice(0, 40);
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(b); return x.length == y.length && crypto.timingSafeEqual(x, y); };

export async function webhook(req, res) {
  const q = query(req);
  if (!process.env.SESSION_SECRET || !same(q.k, code())) return json(res, 403, { code: 'forbidden' });
  if (req.method == 'GET') return same(q['hub.verify_token'], code()) ? json(res, 200, { 'hub.challenge': String(q['hub.challenge'] || '').slice(0, 200) }) : json(res, 403, { code: 'forbidden' });
  if (req.method != 'POST') return json(res, 405, { code: 'method_not_allowed' });
  let b = req.body;
  if (!b || typeof b != 'object') { let raw = ''; for await (const c of req) { raw += c; if (raw.length > 10_000) return json(res, 413, { code: 'too_large' }); } try { b = JSON.parse(raw || '{}') || {}; } catch { return json(res, 400, { code: 'bad_json' }); } }
  const off = b.object_type == 'athlete' && b.updates && String(b.updates.authorized) == 'false', id = String(b.owner_id || b.object_id || '');
  // Fejler sletningen, svarer vi 502, så Strava prøver igen
  if (off && /^\d{1,20}$/.test(id) && storeReady()) try { await deleteAll(id); } catch { return json(res, 502, { code: 'store_error' }); }
  json(res, 200, { ok: true });
}

// Tilmelder VeloFeed Stravas beskeder. Kaldes ved login, men gør kun noget, hvis det mangler (højst ét forsøg i timen).
export async function ensureHook(req) {
  if (!storeReady() || (process.env.VERCEL && process.env.VERCEL_ENV != 'production')) return;
  try {
    const cb = origin(req) + '/api/strava/webhook?k=' + code(), mark = crypto.createHash('sha256').update(cb).digest('hex').slice(0, 24);
    if (await redis('GET', 'hook') == mark) return;
    if (!(await redis('SET', 'hook:try', '1', 'NX', 'EX', 3600))) return;
    const auth = { client_id: process.env.STRAVA_CLIENT_ID, client_secret: process.env.STRAVA_CLIENT_SECRET }, U = STRAVA_API + '/push_subscriptions', T = () => AbortSignal.timeout(6_000);
    const r = await fetch(U + '?' + new URLSearchParams(auth), { signal: T() }), list = r.ok ? await r.json() : null;
    if (!Array.isArray(list)) throw new Error('liste ' + r.status);
    if (!list.some(x => x.callback_url == cb)) {
      // Strava tillader kun én tilmelding pr. app: fjern VeloFeeds egen gamle adresse først (aldrig andres)
      for (const x of list.filter(x => String(x.callback_url).includes('/api/strava/webhook?k='))) await fetch(U + '/' + Number(x.id) + '?' + new URLSearchParams(auth), { method: 'DELETE', signal: T() });
      const n = await fetch(U, { method: 'POST', body: new URLSearchParams({ ...auth, callback_url: cb, verify_token: code() }), signal: T() });
      if (!n.ok) throw new Error('tilmelding ' + n.status);
    }
    await redis('SET', 'hook', mark);
  } catch (e) { console.error('Strava-beskeder kunne ikke slås til:', e.message); }
}
