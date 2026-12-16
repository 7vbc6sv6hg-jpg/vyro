// Afbryder forbindelsen: tilbagekalder adgangen hos Strava og sletter cookien.
import { session, clearSession, STRAVA, redirect } from '../_lib.js';
export default async function handler(req, res) {
  try { const s = await session(req, res); if (s) await fetch(STRAVA + '/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + s.at } }); } catch {}
  clearSession(req, res);
  redirect(res, '/#profil');
}
