// Lille klient til Upstash Redis (Vercel Marketplace) via deres REST-API – ingen ekstra pakker.
// Miljøvariabler sættes automatisk, når Upstash forbindes til projektet i Vercel:
// UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (eller KV_REST_API_URL + KV_REST_API_TOKEN).
const url = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
export const storeReady = () => !!(url() && token());

async function send(path, body) {
  const r = await fetch(url().replace(/\/$/, '') + path, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(6_000) });
  const out = await r.json().catch(() => null);
  if (!r.ok || !out) throw Object.assign(new Error('Databasefejl ' + r.status), { status: 502 });
  return out;
}
// Én kommando, fx redis('GET', 'p:123')
export async function redis(...cmd) {
  const out = await send('', cmd.map(String));
  if (out.error) throw Object.assign(new Error(out.error), { status: 502 });
  return out.result;
}
// Flere kommandoer i ét kald
export async function pipeline(cmds) {
  if (!cmds.length) return [];
  const out = await send('/pipeline', cmds.map(c => c.map(String)));
  return out.map(x => { if (x.error) throw Object.assign(new Error(x.error), { status: 502 }); return x.result; });
}
