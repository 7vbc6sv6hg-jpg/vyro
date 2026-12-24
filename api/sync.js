// Gemmer brugerens egne VeloFeed-data under kontoen, så intet går tabt ved ny telefon eller hjemmeskærm.
// GET → { items: { nøgle: { v, t } } }   POST { items: { nøgle: { v, t } } } → gemmer de nøgler, der er nyere end serverens.
import { session, json, notJson } from './_lib.js';
import { redis, storeReady } from './_store.js';
import { SYNC_KEYS, OLD_KEYS, needConsent } from './_account.js';

const MAX_ITEM = 100_000, MAX_BODY = 400_000;
async function body(req) {
  if (req.body && typeof req.body == 'object') return req.body;
  let b = ''; for await (const c of req) { b += c; if (b.length > MAX_BODY) throw Object.assign(new Error(), { code: 'too_large' }); }
  return JSON.parse(b || '{}') || {};
}

export default async function handler(req, res) {
  let s;
  try { s = await session(req, res); } catch { return json(res, 502, { code: 'upstream_error' }); }
  if (!s || !s.aid) return json(res, 401, { code: 'not_connected' });
  if (!storeReady()) return json(res, 503, { code: 'not_configured' });
  if (!(await needConsent(res, s))) return;
  const key = 'u:' + s.aid;
  try {
    if (req.method == 'GET') {
      const flat = await redis('HGETALL', key) || [];
      const items = {};
      for (let i = 0; i + 1 < flat.length; i += 2) if (SYNC_KEYS.includes(flat[i])) { try { items[flat[i]] = JSON.parse(flat[i + 1]); } catch {} }
      if (flat.some((k, i) => i % 2 == 0 && OLD_KEYS.includes(k))) await redis('HDEL', key, ...OLD_KEYS);
      return json(res, 200, { items });
    }
    if (req.method != 'POST') return json(res, 405, { code: 'method_not_allowed' });
    if (notJson(req, res)) return;
    let b; try { b = await body(req); } catch (e) { return json(res, e.code == 'too_large' ? 413 : 400, { code: e.code || 'bad_json' }); }
    const inc = Object.entries(b.items || {}).filter(([k, x]) => SYNC_KEYS.includes(k) && x && Number.isFinite(x.t) && x.t > 0 && x.t <= Date.now() + 60_000);
    if (!inc.length) return json(res, 200, { saved: [] });
    const cur = await redis('HMGET', key, ...inc.map(([k]) => k)) || [];
    const save = [];
    inc.forEach(([k, x], i) => {
      let old = null; try { old = JSON.parse(cur[i] || 'null'); } catch {}
      const raw = JSON.stringify({ v: x.v, t: x.t });
      if (raw.length <= MAX_ITEM && (!old || x.t >= old.t)) save.push(k, raw);
    });
    if (save.length) await redis('HSET', key, ...save);
    json(res, 200, { saved: save.filter((_, i) => i % 2 == 0) });
  } catch { json(res, 502, { code: 'store_error' }); }
}
