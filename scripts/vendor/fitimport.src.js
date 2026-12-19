// Import af træningsfiler direkte på telefonen: .fit, .fit.gz og hele Strava-arkivet (.zip).
// Intet sendes til serveren. Bygges til src/vendor/fitimport.js med: node scripts/vendor/build.mjs
import { Decoder, Stream } from '@garmin/fitsdk';
import { Unzip, UnzipInflate, gunzipSync, unzipSync } from 'fflate';
import { bests } from '../../api/_power.js';

const FIT_EPOCH = 631065600;
const SPORT = { cycling: 'Ride', running: 'Run', walking: 'Walk', hiking: 'Hike', swimming: 'Swim', training: 'Workout', eBiking: 'EBikeRide' };
const pad = n => String(n).padStart(2, '0');
const localIso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
const tick = () => new Promise(r => setTimeout(r, 0));

// Én FIT-fil → resumé + bedste watt over 5 s … 60 min
export function parseFit(bytes) {
  const st = Stream.fromByteArray(bytes), dec = new Decoder(st);
  if (!dec.isFIT()) return null;
  const { messages } = dec.read({ convertDateTimesToDates: true, includeUnknownData: false, mergeHeartRates: false, expandComponents: false, expandSubFields: false });
  const s = (messages.sessionMesgs || [])[0], recs = messages.recordMesgs || [];
  if (!s || !s.startTime) return null;
  const start = new Date(s.startTime);
  // Lokal tid: activity-beskedens localTimestamp minus timestamp, ellers telefonens tidszone
  let off = -start.getTimezoneOffset() * 60;
  const am = (messages.activityMesgs || [])[0];
  if (am && am.localTimestamp != null && am.timestamp) {
    const lt = am.localTimestamp instanceof Date ? am.localTimestamp.getTime() / 1000 : Number(am.localTimestamp) + FIT_EPOCH;
    const o = Math.round((lt - new Date(am.timestamp).getTime() / 1000) / 900) * 900;
    if (Math.abs(o) <= 14 * 3600) off = o;
  }
  let sport = SPORT[s.sport] || 'Workout';
  if (sport == 'Ride' && /virtual/i.test(s.subSport || '')) sport = 'VirtualRide';
  const t0 = start.getTime() / 1000, time = [], watts = [];
  let hasW = false;
  for (const r of recs) { if (!r.timestamp) continue; const t = Math.round(new Date(r.timestamp).getTime() / 1000 - t0); if (t < 0) continue; time.push(t); const w = Number(r.power); if (w > 0) hasW = true; watts.push(w > 0 ? w : 0); }
  return { start: localIso(new Date((t0 + off) * 1000)), sport, trainer: /indoor|virtual/i.test(s.subSport || ''),
    mt: Math.round(Number(s.totalTimerTime) || 0), dist: Math.round(Number(s.totalDistance) || 0), elev: Math.round(Number(s.totalAscent) || 0),
    aw: Math.round(Number(s.avgPower) || 0) || null, wa: Math.round(Number(s.normalizedPower) || 0) || null, b: hasW ? bests(time, watts) : {} };
}

// Simpel CSV-læser (felter i anførselstegn med komma og linjeskift)
export function parseCsv(txt) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c == '"') { if (txt[i + 1] == '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c == '"') q = true;
    else if (c == ',') { row.push(f); f = ''; }
    else if (c == '\n' || c == '\r') { if (c == '\r' && txt[i + 1] == '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, maj: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11 };
// Strava skriver datoer som "Mar 3, 2024, 7:12:33 AM" (UTC) – eller på dansk "3. mar. 2024 07.12.33"
export function csvDate(v) {
  v = String(v || '').trim();
  let m = v.match(/^([A-Za-zæøå]{3})\w*\.? (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)?/i);
  let y, mo, d, h, mi, se;
  if (m) { mo = MON[m[1].toLowerCase()]; d = +m[2]; y = +m[3]; h = +m[4]; mi = +m[5]; se = +m[6]; if (m[7]) { h = h % 12 + (/pm/i.test(m[7]) ? 12 : 0); } }
  else if ((m = v.match(/^(\d{1,2})\. ?([A-Za-zæøå]{3})\w*\.? (\d{4}),? (\d{1,2})[.:](\d{2})[.:](\d{2})/))) { d = +m[1]; mo = MON[m[2].toLowerCase()]; y = +m[3]; h = +m[4]; mi = +m[5]; se = +m[6]; }
  else if ((m = v.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; h = +m[4]; mi = +m[5]; se = +m[6]; }
  else return null;
  if (mo == null || !(y > 1990)) return null;
  const utc = Date.UTC(y, mo, d, h, mi, se), local = new Date(utc - new Date(utc).getTimezoneOffset() * 60e3);
  return localIso(local);
}
export function csvActs(txt) {
  const rows = parseCsv(txt); if (rows.length < 2) return [];
  const H = rows[0].map(x => x.trim());
  const first = n => H.indexOf(n), last = n => H.lastIndexOf(n);
  const ix = { id: first('Activity ID'), date: first('Activity Date'), name: first('Activity Name'), type: first('Activity Type'), file: first('Filename'),
    mt: last('Moving Time'), dist: last('Distance'), elev: first('Elevation Gain'), aw: first('Average Watts'), wa: first('Weighted Average Power') };
  if (ix.date < 0) return [];
  const n = (r, k) => { const v = Number(String(r[ix[k]] ?? '').replace(',', '.')); return ix[k] >= 0 && isFinite(v) ? v : 0; };
  return rows.slice(1).filter(r => r.length > 3).map(r => ({ sid: ix.id >= 0 ? String(r[ix.id]).trim() : '', start: csvDate(r[ix.date]), name: ix.name >= 0 ? String(r[ix.name]).slice(0, 120) : '',
    sport: ix.type >= 0 ? String(r[ix.type]).replace(/\s+/g, '') : '', file: ix.file >= 0 ? String(r[ix.file]).trim() : '',
    mt: Math.round(n(r, 'mt')), dist: Math.round(n(r, 'dist')), elev: Math.round(n(r, 'elev')), aw: Math.round(n(r, 'aw')) || null, wa: Math.round(n(r, 'wa')) || null })).filter(a => a.start);
}

const isFit = n => /\.fit(\.gz)?$/i.test(n);
const fitBytes = (name, b) => (/\.gz$/i.test(name) ? gunzipSync(b) : b);

// Hovedfunktion: liste af File-objekter → aktiviteter. onProgress({ files, fits, acts, note })
export async function importFiles(files, onProgress = () => {}) {
  const fits = new Map(), csv = [], stat = { files: 0, fits: 0, bad: 0 };
  const addFit = (name, bytes) => { try { const a = parseFit(fitBytes(name, bytes)); if (a) { fits.set(name.replace(/^.*\//, ''), a); stat.fits++; } else stat.bad++; } catch { stat.bad++; } };
  for (const file of files) {
    stat.files++;
    if (/\.zip$/i.test(file.name)) await readZip(file, async (name, bytes) => {
      if (/(^|\/)activities\.csv$/i.test(name)) csv.push(...csvActs(new TextDecoder().decode(bytes)));
      else if (isFit(name)) { addFit(name, bytes); if (stat.fits % 10 == 0) { onProgress({ ...stat }); await tick(); } }
    });
    else if (isFit(file.name)) addFit(file.name, new Uint8Array(await file.arrayBuffer()));
    else if (/activities\.csv$/i.test(file.name)) csv.push(...csvActs(await file.text()));
    onProgress({ ...stat }); await tick();
  }
  // Saml: CSV-rækker (navn, id) + FIT-data (watt) via filnavnet
  const out = [], used = new Set();
  for (const c of csv) {
    const f = c.file && fits.get(c.file.replace(/^.*\//, ''));
    if (f) used.add(c.file.replace(/^.*\//, ''));
    out.push({ id: 'imp' + (c.sid || Date.parse(c.start + 'Z') / 1000), name: c.name || 'Aktivitet', sport: f && !c.sport ? f.sport : c.sport || 'Workout', start: f ? f.start : c.start,
      trainer: f ? f.trainer : /Virtual/.test(c.sport), mt: c.mt || (f && f.mt) || 0, dist: c.dist || (f && f.dist) || 0, elev: c.elev || (f && f.elev) || 0,
      aw: c.aw || (f && f.aw) || null, wa: c.wa || (f && f.wa) || null, b: f ? f.b : {} });
  }
  for (const [name, f] of fits) if (!used.has(name)) out.push({ id: 'imp' + Math.round(Date.parse(f.start + 'Z') / 1000), name: f.sport == 'VirtualRide' ? 'Virtuel tur' : f.sport == 'Run' ? 'Løbetur' : 'Cykeltur', ...f });
  // Samme tur fra arkivet og som løs .fit-fil tæller én gang (samme id eller samme startminut)
  const seen = new Set(), key = a => a.start.slice(0, 16);
  return { acts: out.filter(a => a.mt > 0 && !seen.has(a.id) && !seen.has(key(a)) && seen.add(a.id) && seen.add(key(a))).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 6000), stat };
}

// Læser en zip i bidder, så selv et stort Strava-arkiv (med billeder) ikke fylder telefonens hukommelse.
async function readZip(file, onFile) {
  const want = n => /(^|\/)activities\.csv$/i.test(n) || isFit(n);
  if (file.size < 64 * 1024 * 1024) { // små arkiver: hurtigst at læse på én gang
    const all = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => want(f.name) });
    for (const [n, b] of Object.entries(all)) await onFile(n, b);
    return;
  }
  const ready = [];
  const uz = new Unzip(f => {
    if (!want(f.name)) return;
    const parts = [];
    f.ondata = (err, chunk, final) => {
      if (err) return;
      parts.push(chunk);
      if (final) { const len = parts.reduce((n, p) => n + p.length, 0), b = new Uint8Array(len); let o = 0; parts.forEach(p => { b.set(p, o); o += p.length; }); ready.push([f.name, b]); }
    };
    f.start();
  });
  uz.register(UnzipInflate);
  const rd = file.stream().getReader();
  for (;;) {
    const { value, done } = await rd.read();
    uz.push(value || new Uint8Array(0), !!done);
    while (ready.length) { const [n, b] = ready.shift(); await onFile(n, b); }
    if (done) break;
  }
}
