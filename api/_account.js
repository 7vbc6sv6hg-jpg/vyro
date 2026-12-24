// Konto = Strava-atlet-id, eller "icu:<id>" for brugere, der kun logger ind med Intervals.icu. Samtykke gemmes i login-cookien og (som dokumentation) i Upstash.
import { redis, storeReady } from './_store.js';
import { json } from './_lib.js';

export const CONSENT_V = 1;
// Nøgler fra browseren, der gemmes under kontoen. Kun det, brugeren selv har lavet i VeloFeed – aldrig data hentet fra Strava eller Intervals.icu.
export const SYNC_KEYS = ['vyro.races', 'klar.prods', 'vyro.mem', 'vyro.cmax', 'vyro.share', 'vyro.racesOpen', 'vyro.ftpPer', 'klar.trip', 'vyro.calMov', 'vyro.onb', 'vyro.kg', 'vyro.avail', 'vyro.skip'];

// fresh: læs altid databasen først, så et samtykke, der er trukket tilbage på én telefon, også gælder på de andre.
export async function consentOf(s, fresh) {
  if (!fresh && s.cs && s.cs.v == CONSENT_V) return s.cs;
  if (s.aid && storeReady()) {
    try { const c = JSON.parse(await redis('GET', 'cs:' + s.aid) || 'null'); if (c && c.v == CONSENT_V) { s.cs = { v: c.v, health: !!c.health, ai: !!c.ai, at: c.at }; return s.cs; } } catch {}
  }
  return s.cs && s.cs.v == CONSENT_V ? s.cs : null;
}

// Svarer 403 og returnerer false, hvis brugeren ikke har givet det nødvendige samtykke.
export async function needConsent(res, s, kind) {
  const c = await consentOf(s, kind == 'ai');
  if (!c || !c.health) { json(res, 403, { code: 'consent_required' }); return false; }
  if (kind == 'ai' && !c.ai) { json(res, 403, { code: 'ai_consent' }); return false; }
  return true;
}

export const accountKeys = aid => ['u:' + aid, 'cs:' + aid];
