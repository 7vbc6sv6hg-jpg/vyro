// Slår et produkt op ud fra stregkoden i Open Food Facts (åben fødevaredatabase, ingen AI).
// Kræver ikke login: der slås kun åbne data op, og intet om brugeren læses eller gemmes.
// GET /api/food?code=5701234567890 → { found, name, type, serving, carbs, sodium, caffeine, ml, missing }
import { createHash } from 'node:crypto';
import { json, query } from './_lib.js';
import { redis, storeReady } from './_store.js';

const OFF = process.env.OFF_BASE || 'https://world.openfoodfacts.org';
const FIELDS = 'product_name,product_name_da,product_name_en,brands,categories_tags,serving_size,serving_quantity,product_quantity,quantity,nutriments';
const num = v => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : null; };
const r1 = v => v == null ? null : Math.round(v * 10) / 10;
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);

// Omregner Open Food Facts' felter til VeloFeeds produkt (værdier pr. portion).
export function mapProduct(p) {
  const n = p.nutriments || {};
  const brand = str(String(p.brands || '').split(',')[0], 40);
  let title = str(p.product_name_da || p.product_name || p.product_name_en, 60);
  if (brand && title.toLowerCase().startsWith(brand.toLowerCase())) title = title.slice(brand.length).trim();
  const name = [brand, title].filter(Boolean).join(' ') || 'Produkt';
  const txt = ((p.categories_tags || []).join(' ') + ' ' + name).toLowerCase();
  const type = /gel/.test(txt) ? 'gel'
    : /tablet|tabs|salt-?cap|electrolyte-tab/.test(txt) ? 'salt'
    : /chew|bloks|gumm|jelly|jelli|beans/.test(txt) ? 'chew'
    : /\bbar\b|bars|barre|riegel/.test(txt) ? 'bar'
    : /drink|beverage|drik|isotonic|powder|pulver|mix|electrolyte/.test(txt) ? 'drink' : 'gel';
  let sq = num(p.serving_quantity);
  if (!sq && ['gel', 'bar', 'chew'].includes(type)) sq = num(p.product_quantity); // én gel/bar = hele pakken
  const per = (v100, vs) => num(vs) ?? (num(v100) != null && sq ? num(v100) * sq / 100 : null);
  const carbs = r1(per(n.carbohydrates_100g, n.carbohydrates_serving));
  const sodG = per(n.sodium_100g, n.sodium_serving) ?? (per(n.salt_100g, n.salt_serving) != null ? per(n.salt_100g, n.salt_serving) / 2.5 : null);
  const sodium = sodG == null ? null : Math.round(sodG * 1000);
  const caf = per(n.caffeine_100g, n.caffeine_serving);
  const caffeine = caf == null ? 0 : Math.round(n.caffeine_unit == 'mg' ? caf : caf * 1000);
  const serving = str(p.serving_size, 40) || (sq ? `1 ${({ gel: 'gel', bar: 'bar', chew: 'pose', drink: 'portion', salt: 'tablet' })[type]} (${sq} g)` : '');
  const missing = [carbs == null && 'carbs', sodium == null && 'sodium', !serving && 'serving'].filter(Boolean);
  return { found: true, name, type, serving, carbs, sodium, caffeine, ml: type == 'drink' ? 500 : 0, missing };
}

const hits = new Map();
function tooMany(req) {
  // IP-adressen bruges kun som hash i hukommelsen til at tælle opslag i den aktuelle time
  const ip = String(req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'x');
  const k = new Date().toISOString().slice(0, 13) + '|' + createHash('sha256').update(ip).digest('base64url').slice(0, 16), n = (hits.get(k) || 0) + 1;
  if (hits.size > 5000) hits.clear();
  hits.set(k, n); return n > 120; // højst 120 opslag i timen pr. netværk
}

export default async function handler(req, res) {
  if (req.method != 'GET') return json(res, 405, { code: 'method_not_allowed' });
  const site = req.headers['sec-fetch-site'];
  if (site && site != 'same-origin' && site != 'none') return json(res, 403, { code: 'forbidden' }); // kun VeloFeeds egne sider
  const code = String(query(req).code || '').replace(/\D/g, '');
  if (!/^\d{8,14}$/.test(code)) return json(res, 400, { code: 'bad_code' });
  if (tooMany(req)) return json(res, 429, { code: 'rate_limited' });
  const key = 'food:' + code;
  if (storeReady()) { try { const c = await redis('GET', key); if (c) return json(res, 200, JSON.parse(c)); } catch {} }
  let out;
  try {
    const r = await fetch(`${OFF}/api/v2/product/${code}.json?fields=${FIELDS}`, { headers: { 'User-Agent': 'VeloFeed/1.0 (https://vyro-six-jet.vercel.app)' }, signal: AbortSignal.timeout(8000) });
    if (r.status == 404) out = { found: false };
    else if (!r.ok) return json(res, 502, { code: 'upstream_error' });
    else { const b = await r.json(); out = b && b.status == 1 && b.product ? mapProduct(b.product) : { found: false }; }
  } catch { return json(res, 502, { code: 'upstream_error' }); }
  if (storeReady()) { try { await redis('SET', key, JSON.stringify(out), 'EX', out.found ? 2592000 : 86400); } catch {} }
  json(res, 200, out);
}
