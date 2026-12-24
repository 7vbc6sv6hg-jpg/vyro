// Venner: hver bruger (Strava-login) kan have en venneprofil med en kode, som andre kan følge.
// Der gemmes kun det, brugeren selv vælger at dele fra VeloFeed (løb, sæsonfase, dagens pas) – aldrig Strava-data.
// Nøgler: p:<atlet-id> = profil (JSON), c:<kode> = atlet-id, f:<atlet-id> = sæt af koder, man følger.
import crypto from 'node:crypto';
import { session, json, notJson } from './_lib.js';
import { redis, pipeline, storeReady } from './_store.js';
import { needConsent } from './_account.js';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX_FOLLOW = 100, FOLLOW_TRIES = 30;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);

// Holder kun de felter, appen bruger, og begrænser længder.
export function clean(c, name, own = true) {
  c = c && typeof c == 'object' ? c : {};
  const out = { name: str(name, 40), at: Date.now() };
  if (Array.isArray(c.races)) out.races = c.races.slice(0, 8).filter(r => r && DATE.test(r.date))
    .map(r => ({ name: str(r.name, 60), date: r.date, prio: ['A', 'B', 'C'].includes(r.prio) ? r.prio : 'B', label: str(r.label, 30) }));
  if (c.plan && typeof c.plan == 'object') out.plan = { title: str(c.plan.title, 80), phase: str(c.plan.phase, 40), to: DATE.test(c.plan.to) ? c.plan.to : '' };
  // Dagens pas er regnet ud fra ture. Fra en Strava-konto må det ikke vises til andre.
  if (own && c.today && typeof c.today == 'object' && DATE.test(c.today.day)) out.today = { day: c.today.day, n: str(c.today.n, 80), race: !!c.today.race };
  return out;
}

const tries = new Map();
function tooMany(aid) {
  const k = new Date().toISOString().slice(0, 10) + '|' + aid, n = (tries.get(k) || 0) + 1;
  tries.set(k, n);
  if (tries.size > 5000) for (const key of tries.keys()) if (!key.startsWith(k.slice(0, 10))) tries.delete(key);
  return n > FOLLOW_TRIES;
}
const parse = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

async function readBody(req) {
  if (req.body && typeof req.body == 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = '';
  for await (const ch of req) { raw += ch; if (raw.length > 20000) throw { status: 413 }; }
  try { return JSON.parse(raw || '{}') || {}; } catch { throw { status: 400 }; }
}

async function load(aid) {
  const [me, codes] = await pipeline([['GET', 'p:' + aid], ['SMEMBERS', 'f:' + aid]]);
  const list = (codes || []).sort();
  const ids = list.length ? await redis('MGET', ...list.map(c => 'c:' + c)) : [];
  const cards = ids.some(Boolean) ? await redis('MGET', ...ids.map(i => 'p:' + (i || '-'))) : [];
  return { me: parse(me), friends: list.map((code, i) => ({ id: code, code, card: ids[i] ? parse(cards[i]) : null })) };
}

export default async function handler(req, res) {
  let s;
  try { s = await session(req, res); } catch { return json(res, 502, { code: 'upstream_error' }); }
  if (!s || !s.aid) return json(res, 401, { code: 'not_connected' });
  if (!storeReady()) return json(res, 503, { code: 'not_configured' });
  if (!(await needConsent(res, s))) return;
  const aid = String(s.aid);
  try {
    if (req.method == 'GET') return json(res, 200, await load(aid));
    if (req.method != 'POST') return json(res, 405, { code: 'method_not_allowed' });
    if (notJson(req, res)) return;
    const b = await readBody(req);

    if (b.action == 'save') {
      const old = parse(await redis('GET', 'p:' + aid));
      const name = str(b.card && b.card.name, 40) || (old && old.name);
      if (!name) return json(res, 400, { code: 'name_required' });
      let code = old && old.code;
      for (let i = 0; !code && i < 8; i++) {
        const c = Array.from(crypto.randomBytes(6), x => ABC[x % ABC.length]).join('');
        if (await redis('SET', 'c:' + c, aid, 'NX')) code = c;
      }
      if (!code) return json(res, 503, { code: 'no_code' });
      const p = { ...clean(b.card, name, !s.rt || !!s.icu), code };
      await redis('SET', 'p:' + aid, JSON.stringify(p));
      return json(res, 200, p);
    }
    if (b.action == 'delete') {
      const old = parse(await redis('GET', 'p:' + aid));
      await pipeline([['DEL', 'p:' + aid], ...(old && old.code ? [['DEL', 'c:' + old.code]] : [])]);
      return json(res, 200, { ok: true });
    }
    if (b.action == 'follow') {
      const code = str(b.code, 6).toUpperCase();
      if (tooMany(aid)) return json(res, 429, { code: 'rate_limited' });
      if (!/^[A-Z0-9]{6}$/.test(code)) return json(res, 404, { code: 'not_found' });
      const fid = await redis('GET', 'c:' + code);
      if (!fid) return json(res, 404, { code: 'not_found' });
      if (String(fid) == aid) return json(res, 400, { code: 'self' });
      if (await redis('SCARD', 'f:' + aid) >= MAX_FOLLOW) return json(res, 400, { code: 'too_many' });
      await redis('SADD', 'f:' + aid, code);
      return json(res, 200, { id: code, code, card: parse(await redis('GET', 'p:' + fid)) });
    }
    if (b.action == 'unfollow') {
      await redis('SREM', 'f:' + aid, str(b.id, 6).toUpperCase());
      return json(res, 200, { ok: true });
    }
    return json(res, 400, { code: 'bad_request' });
  } catch (e) {
    return json(res, e.status == 413 ? 413 : e.status == 400 ? 400 : 502, { code: 'server_error' });
  }
}
