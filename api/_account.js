// Konto = Strava-atlet-id, eller "icu:<id>" for brugere, der kun logger ind med Intervals.icu. Samtykke gemmes i login-cookien og (som dokumentation) i Upstash.
import { redis, pipeline, storeReady } from './_store.js';
import { json } from './_lib.js';

export const CONSENT_V = 2; // 2: teksten fortæller også, hvordan data hentes, og at sletning bekræftes
// Nøgler fra browseren, der gemmes under kontoen. Kun det, brugeren selv har lavet i VeloFeed – aldrig data hentet fra Strava eller Intervals.icu.
// Dagens pas er regnet ud fra ture og må derfor ikke ligge på serveren (heller ikke et flyttet pas eller en valgt tur).
export const SYNC_KEYS = ['vyro.races', 'klar.prods', 'vyro.mem', 'vyro.cmax', 'vyro.share', 'vyro.racesOpen', 'vyro.ftpPer', 'vyro.calMov', 'vyro.onb', 'vyro.kg', 'vyro.avail', 'vyro.short'];

// Databasen er facit: trækkes samtykket tilbage, eller slettes kontoen på én telefon, gælder det med det samme på de andre.
// Kopien i login-cookien bruges kun, hvis databasen ikke er sat op eller ikke svarer.
export async function consentOf(s) {
  if (s.aid && storeReady()) {
    try {
      const c = JSON.parse(await redis('GET', 'cs:' + s.aid) || 'null');
      s.cs = c && c.v == CONSENT_V ? { v: c.v, health: !!c.health, ai: !!c.ai, at: c.at } : null;
      return s.cs;
    } catch {}
  }
  return s.cs && s.cs.v == CONSENT_V ? s.cs : null;
}

// Svarer 403 og returnerer false, hvis brugeren ikke har givet det nødvendige samtykke.
export async function needConsent(res, s, kind) {
  const c = await consentOf(s);
  if (!c || !c.health) { json(res, 403, { code: 'consent_required' }); return false; }
  if (kind == 'ai' && !c.ai) { json(res, 403, { code: 'ai_consent' }); return false; }
  return true;
}

export const accountKeys = aid => ['u:' + aid, 'cs:' + aid];
export const OLD_KEYS = ['vyro.skip', 'klar.trip']; // blev gemt før; fjernes ved næste synkronisering

// Sletter alt, VeloFeed har gemt om brugeren: synkroniserede data, samtykke, venneprofil og venneliste.
export async function deleteAll(aid) {
  const p = JSON.parse(await redis('GET', 'p:' + aid) || 'null');
  await pipeline([...accountKeys(aid).map(k => ['DEL', k]), ['DEL', 'p:' + aid], ['DEL', 'f:' + aid], ...(p && p.code ? [['DEL', 'c:' + p.code]] : [])]);
}
