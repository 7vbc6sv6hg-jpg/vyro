// Strava sender brugeren tilbage hertil med en kode, som byttes til tokens.
import { cookies, query, exchangeCode, saveSession, readSession, setCookie, redirect } from '../_lib.js';
import { consentOf } from '../_account.js';
import { ensureHook } from '../_hook.js';
export default async function handler(req, res) {
  const q = query(req), st = cookies(req).vyro_state;
  setCookie(req, res, 'vyro_state', '', 0);
  if (q.error) return redirect(res, '/?strava=afvist#profil');
  if (!q.code || !st || q.state !== st) return redirect(res, '/?strava=fejl-state#profil');
  const sc = String(q.scope || '');
  if (!sc.includes('activity:read')) return redirect(res, '/?strava=mangler-adgang#profil');
  try {
    const t = await exchangeCode(q.code);
    const ns = { at: t.access_token, rt: t.refresh_token, exp: t.expires_at, aid: t.athlete && t.athlete.id, all: sc.includes('activity:read_all') };
    // Allerede logget ind med Intervals.icu på denne telefon: behold kontoen og forbindelsen
    const old = readSession(req);
    if (old && old.icu && !old.rt) { ns.icu = old.icu; ns.aid = old.aid; ns.cs = old.cs; }
    await consentOf(ns); // tidligere samtykke på kontoen følger med til ny telefon
    await ensureHook(req); // så vi får besked, hvis adgangen fjernes inde på Strava
    saveSession(req, res, ns);
    redirect(res, '/#i-dag');
  } catch (e) {
    // Præcis årsag, så fejlen kan findes (ingen hemmeligheder i beskeden)
    const why = e.status == 400 || e.status == 401 ? 'fejl-noegle' : /SESSION_SECRET/.test(e.message) ? 'fejl-session' : 'fejl';
    console.error('Strava-login fejlede:', e.status || '', e.message);
    redirect(res, '/?strava=' + why + '#profil');
  }
}
