// Afbryder forbindelsen og sletter kontoen: tilbagekalder adgangen hos Strava, sletter alt gemt (data, samtykke, venner) og cookien.
import { session, clearSession, STRAVA, redirect } from '../_lib.js';
import { storeReady } from '../_store.js';
import { deleteAll } from '../account.js';
export default async function handler(req, res) {
  // Kaldet sletter kontoen, så et link på et andet website må ikke kunne udløse det (browseren sender Sec-Fetch-Site)
  const from = req.headers['sec-fetch-site'];
  if (from && from != 'same-origin' && from != 'none') return redirect(res, '/#profil');
  try {
    const s = await session(req, res);
    if (s) {
      if (s.at) await fetch(STRAVA + '/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + s.at } });
      if (s.aid && storeReady()) await deleteAll(s.aid);
    }
  } catch {}
  clearSession(req, res);
  redirect(res, '/#profil');
}
