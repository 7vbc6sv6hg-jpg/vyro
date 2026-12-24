// Konto (Strava- eller Intervals.icu-login): samtykke (GDPR art. 9 for helbredsoplysninger), log ud og slet konto.
// GET → { consent, store }   POST { action: 'consent', terms, health, ai } | { action: 'signout' } | { action: 'delete' }
import { session, json, saveSession, clearSession, deauthorize, query, notJson } from './_lib.js';
import { redis, storeReady } from './_store.js';
import { CONSENT_V, consentOf, deleteAll } from './_account.js';
import { webhook } from './_hook.js';

async function body(req) {
  if (req.body && typeof req.body == 'object') return req.body;
  let b = ''; for await (const c of req) { b += c; if (b.length > 4000) throw new Error('too_large'); }
  return JSON.parse(b || '{}') || {};
}

export default async function handler(req, res) {
  if (query(req).kind == 'webhook') return webhook(req, res); // /api/strava/webhook
  let s;
  try { s = await session(req, res); } catch { return json(res, 502, { code: 'upstream_error' }); }
  if (!s) return json(res, 401, { code: 'not_connected' });
  if (req.method == 'GET') return json(res, 200, { consent: await consentOf(s), version: CONSENT_V, store: storeReady(), providers: { strava: !!s.rt, icu: !!s.icu } });
  if (req.method != 'POST') return json(res, 405, { code: 'method_not_allowed' });
  if (notJson(req, res)) return;
  let b; try { b = await body(req); } catch { return json(res, 400, { code: 'bad_json' }); }

  if (b.action == 'consent') {
    if (b.terms !== true || b.health !== true) return json(res, 400, { code: 'consent_incomplete' });
    const c = { v: CONSENT_V, health: true, ai: b.ai === true, at: new Date().toISOString() };
    if (storeReady() && s.aid) {
      // Dokumentation af samtykket: hvad, hvilken version og hvornår (ingen IP eller navn)
      try { await redis('SET', 'cs:' + s.aid, JSON.stringify({ ...c, terms: true, text: 'vilkaar+privatliv v' + CONSENT_V })); } catch { return json(res, 502, { code: 'store_error' }); }
    }
    s.cs = c; saveSession(req, res, s);
    return json(res, 200, { consent: c });
  }
  if (b.action == 'signout') { clearSession(req, res); return json(res, 200, { ok: true }); }
  if (b.action == 'delete') {
    // Først databasen: fejler den, er brugeren stadig logget ind og kan prøve igen
    if (s.aid && storeReady()) try { await deleteAll(s.aid); } catch { return json(res, 502, { code: 'store_error' }); }
    const revoked = s.at ? await deauthorize(s) : true;
    clearSession(req, res);
    return json(res, 200, { ok: true, revoked, at: new Date().toISOString() });
  }
  json(res, 400, { code: 'bad_request' });
}
