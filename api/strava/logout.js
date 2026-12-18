// Afbryder forbindelsen: tilbagekalder adgangen hos Strava, sletter venneprofil/venneliste og cookien.
import { session, clearSession, STRAVA, redirect } from '../_lib.js';
import { redis, pipeline, storeReady } from '../_store.js';
export default async function handler(req, res) {
  try {
    const s = await session(req, res);
    if (s) {
      await fetch(STRAVA + '/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + s.at } });
      if (s.aid && storeReady()) {
        const p = JSON.parse(await redis('GET', 'p:' + s.aid) || 'null');
        await pipeline([['DEL', 'p:' + s.aid], ['DEL', 'f:' + s.aid], ...(p && p.code ? [['DEL', 'c:' + p.code]] : [])]);
      }
    }
  } catch {}
  clearSession(req, res);
  redirect(res, '/#profil');
}
