// Afbryder forbindelsen og sletter kontoen: tilbagekalder adgangen hos Strava, sletter alt gemt (data, samtykke, venner) og cookien.
import { session, clearSession, deauthorize, redirect } from '../_lib.js';
import { storeReady } from '../_store.js';
import { deleteAll } from '../_account.js';
export default async function handler(req, res) {
  // Kaldet sletter kontoen, så et link på et andet website må ikke kunne udløse det (browseren sender Sec-Fetch-Site)
  const from = req.headers['sec-fetch-site'];
  if (from && from != 'same-origin' && from != 'none') return redirect(res, '/#profil');
  let s, revoked = true;
  try {
    s = await session(req, res);
    if (s && s.aid && storeReady()) await deleteAll(s.aid);
    if (s && s.at) revoked = await deauthorize(s);
  } catch { return redirect(res, '/?konto=fejl#profil'); } // stadig logget ind, så man kan prøve igen
  clearSession(req, res);
  redirect(res, s ? '/?konto=' + (revoked ? 'slettet' : 'slettet-strava') + '#profil' : '/#profil');
}
