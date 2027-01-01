// Testdata til VeloFeed: erstatter window.claude (Strava, athletedata, sample) med faste svar.
// Kører i browseren via page.addInitScript(mock, scenario).
module.exports = function mock(sc) {
  if (!sessionStorage.getItem('vyroTest') && performance.getEntriesByType('navigation')[0]?.type != 'reload') { localStorage.clear(); sessionStorage.setItem('vyroTest', '1'); }
  if (!sc.enkel && localStorage.getItem('vyro.alt') == null) localStorage.setItem('vyro.alt', '1'); // indholdstest: alle kort åbne (den foldede visning testes for sig)
  if (sc.claude === false) return; // ingen Claude: appen skal stadig virke uden fejl
  const pad = n => String(n).padStart(2, '0');
  const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
  const acts = [];
  if (sc.acts !== 'none') for (let i = 0; i < 340; i++) {
    if (i % 7 == 6 || i % 5 == 3) continue;
    const re = [40, 90, 30, 60, 150, 20][i % 6] + (i % 11), run = sc.acts == 'run';
    acts.push({ id: String(i), name: run ? 'Løbetur ' + i : i % 3 ? 'Zwift - Tur ' + i : 'Søndagstur ' + i,
      sport_type: run ? 'Run' : i % 3 ? 'VirtualRide' : 'Ride', start_local: d(i) + 'T08:00:00',
      summary: { moving_time: re * 45, relative_effort: re, distance: run ? re * 0.15 : re * 0.6, elevation_gain: re * 3, total_calories: re * 9, kudos_count: 3, pr_count: i % 9 == 0 ? 2 : 0 } });
  }
  const rows = [];
  for (let i = 0; i < 14; i++) rows.push({ date: d(i), hrv: 60 + ((i * 7) % 11), restingHr: 50 + (i % 3), sleepMinutes: 420 + (i % 4) * 15 });
  const PZ = [{ zone: 1, min: 0, max: 162 }, { zone: 2, min: 163, max: 221 }, { zone: 3, min: 222, max: 266 }, { zone: 4, min: 267, max: 310 }, { zone: 5, min: 311, max: 354 }, { zone: 6, min: 355, max: 443 }, { zone: 7, min: 444 }];
  const HZ = [{ zone: 1, min: 0, max: 126 }, { zone: 2, min: 127, max: 157 }, { zone: 3, min: 158, max: 173 }, { zone: 4, min: 174, max: 188 }, { zone: 5, min: 189 }];
  const mcp = { async callTool(s, t, inp) {
    await new Promise(r => setTimeout(r, 10));
    if (t == 'get_athlete_profile') return { payload: { athlete: { first_name: 'Testrytter', weight: sc.weight === false ? null : 98 } } };
    if (t == 'get_athlete_zones') return { payload: sc.ftp === false ? { heart_rate_zones: HZ } : { ftp: 295, heart_rate_zones: HZ, power_zones: PZ } };
    if (t == 'get_athlete_best_efforts') {
      if (sc.acts == 'run' || sc.acts == 'none') return { payload: { efforts: [] } };
      const yy = inp.years[0], base = { 2024: 0.9, 2025: 0.95, 2026: 1 }[yy] || 1;
      if (sc.nytaar && yy == new Date().getFullYear()) return { payload: { efforts: [] } };
      // tæt: én indsats i hver måned, så graferne er fyldt ud
      if (sc.taet && inp.top_n) return { payload: { efforts: Array.from({ length: 12 }, (_, m) => ({ sport: 'Ride', best_effort_type: 'GreatestPower20min', value: sc.taet == 'op' ? 250 + m + (yy - 2024) * 12 : 250 + (m * 37 + yy) % 60, unit: 'watts', year: yy, date: `${yy}-${String(m + 1).padStart(2, '0')}-01` })) } };
      const V = { GreatestPower5s: 1003, GreatestPower1min: 554, GreatestPower5min: 379, GreatestPower20min: 311, GreatestPower1hr: 276 };
      return { payload: { efforts: Object.entries(V).map(([k, v]) => ({ sport: 'Ride', best_effort_type: k, value: Math.round(v * base), unit: 'watts', year: yy, date: yy + '-08-06' })) } };
    }
    if (s == 'Strava') {
      const from = inp.range_start.slice(0, 10), to = (inp.range_end || '9999').slice(0, 10);
      const f = acts.filter(a => a.start_local.slice(0, 10) >= from && a.start_local.slice(0, 10) <= to), st = inp.after ? Number(inp.after) : 0;
      return { payload: { activities: f.slice(st, st + 100), has_next_page: st + 100 < f.length, end_cursor: String(st + 100) } };
    }
    if (t == 'get_daily_metrics') { if (sc.garmin === false) throw { code: 'subscription_required' }; return { payload: { rows } }; }
    return { payload: { sessions: [] } };
  } };
  const sample = async (input, o) => { (window.__sam = window.__sam || []).push({ input, images: (o.images || []).length }); const t = '**Godt mål!** Hold dagens pas roligt.'; o.onText && o.onText({ text: t }); return { text: t }; };
  sample.limits = async () => ({ images: true, webSearch: true });
  const gel = { found: true, name: 'Maurten Gel 100', type: 'gel', serving: '1 gel (40 g)', carbs: 25, sodium: 34, caffeine: 0, ml: 0, url: 'https://example.org/gel' };
  sample.json = async (q, o = {}) => { const m = window.__scan; (window.__js = window.__js || []).push(q);
    return o.images ? (m || { ...gel, code: null }) : /stregkoden/.test(q) ? (window.__code || gel) : race; };
  const race = ({ found: true, name: 'Testløbet', date: '2027-06-12', place: 'Vejle', sport: 'bike', start_time: '08:00',
    routes: [{ label: '100 km', km: 100, elevation_m: 1300, feed_zones_km: [35, 70] }, { label: '160 km', km: 160, elevation_m: 2000, feed_zones_km: [40, 80, 120] }],
    notes: 'Kuperet rute.', sources: [{ url: 'https://example.org/', title: 'Testløbet' }] });
  window.claude = { use: async n => n == 'mcp' ? mcp : n == 'sample' ? sample : null };
};
