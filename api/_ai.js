// Fælles for AI-endpoints: Claude-klient, login-krav, dagligt loft og body-læsning.
// Miljøvariabel: ANTHROPIC_API_KEY.
import Anthropic from '@anthropic-ai/sdk';
import { session, json, notJson } from './_lib.js';
import { needConsent } from './_account.js';

export const MODEL = 'claude-opus-5-5';
// Ved et sikkerhedsafslag kører API'et samme forespørgsel på en passende reservemodel.
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
export const client = new Anthropic();

// Dagligt loft pr. atlet og funktion. Ligger i hukommelsen på serveren (nulstilles ved genstart);
// flyt til databasen, når der kommer mange brugere.
const LIMITS = { coach: 60, scan: 20, race: 15 };
const used = new Map();
function overQuota(aid, kind) {
  const k = `${new Date().toISOString().slice(0, 10)}|${aid}|${kind}`;
  const n = (used.get(k) || 0) + 1;
  used.set(k, n);
  if (used.size > 5000) for (const key of used.keys()) if (!key.startsWith(k.slice(0, 10))) used.delete(key);
  return n > LIMITS[kind];
}

// Kræver Strava-login og et POST-kald; returnerer { s, body } eller null (svar er sendt).
export async function guard(req, res, kind, maxBytes = 200_000) {
  if (req.method != 'POST') { json(res, 405, { code: 'method_not_allowed' }); return null; }
  if (notJson(req, res)) return null;
  let s;
  try { s = await session(req, res); } catch { json(res, 502, { code: 'upstream_error' }); return null; }
  if (!s) { json(res, 401, { code: 'not_connected' }); return null; }
  if (!(await needConsent(res, s, 'ai'))) return null;
  if (!process.env.ANTHROPIC_API_KEY) { json(res, 503, { code: 'ai_not_configured' }); return null; }
  let body;
  try { body = await readJson(req, maxBytes); } catch (e) { json(res, e.status || 400, { code: e.code || 'bad_request' }); return null; }
  if (overQuota(s.aid || 'x', kind)) { json(res, 429, { code: 'rate_limited' }); return null; }
  return { s, body };
}

async function readJson(req, max) {
  if (req.body && typeof req.body == 'object' && !Buffer.isBuffer(req.body)) {
    if (JSON.stringify(req.body).length > max) throw { status: 413, code: 'too_large' };
    return req.body;
  }
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw { status: 413, code: 'too_large' }; chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') || {}; } catch { throw { status: 400, code: 'bad_json' }; }
}

// Første JSON-objekt i en tekst (til svar fra websøgning, hvor struktureret output ikke bruges).
export function firstJson(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

export const textOf = msg => msg.content.filter(b => b.type == 'text').map(b => b.text).join('');

export function aiError(res, e) {
  if (e instanceof Anthropic.RateLimitError) return json(res, 429, { code: 'rate_limited' });
  if (e instanceof Anthropic.AuthenticationError) return json(res, 503, { code: 'ai_not_configured' });
  if (e instanceof Anthropic.BadRequestError) { console.error('AI 400:', e.message); return json(res, 400, { code: 'bad_request' }); }
  if (e instanceof Anthropic.APIError) { console.error('AI', e.status, e.message); return json(res, 502, { code: 'upstream_error' }); }
  console.error(e); return json(res, 500, { code: 'server_error' });
}
