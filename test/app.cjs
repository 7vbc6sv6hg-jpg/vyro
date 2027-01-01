// VeloFeed testpakke. Kør: node test/run.js   (kræver Playwright + Chromium)
// 1) Beregninger mod facit  2) Scenarier (fuld data, kun løb, ingen FTP/vægt, ingen Garmin, ingen Claude)
// 3) Layout: ingen vandret scroll på 360/390/768 px  4) Ingen JavaScript-fejl
const { chromium } = require('playwright');
const path = require('path');
const mock = require('./mock.cjs');
const URL = 'http://localhost:3101/index.html?test';
const VIEWS = ['i-dag', 'udvikling', 'fuel', 'coach', 'profil', 'abonnement'];
let pass = 0, fail = 0;
const ok = (cond, name, info = '') => { if (cond) pass++; else { fail++; console.log('  ✗ ' + name + (info ? '  → ' + info : '')); } };

// Er dagens tur kørt, viser kortet "Klaret ✓"; her åbnes selve passet igen
const vis = async p => { if (await p.$('[data-woshow="1"]')) await p.click('[data-woshow="1"]'); };
async function open(b, sc, width = 390, hash = 'i-dag', at = null) {
  const p = await b.newPage({ viewport: { width, height: 844 } });
  if (at) await p.clock.setFixedTime(new Date(at + 'T09:00:00')); // fast dato
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() == 'error' && !/status of 401/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(mock, sc);
  await p.goto(URL + '#' + hash);
  await p.waitForTimeout(900);
  return { p, errs };
}

(async () => {
  const b = await chromium.launch();

  console.log('1. Beregninger');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    const r = await p.evaluate(() => {
      const V = window.__vyro, F = (mins, intens, o = {}) => V.plan(Object.assign({ sport: 'bike', dh: Math.floor(mins / 60), dm: mins % 60, intens, temp: 15, kg: 98, sweat: 1, caf: false, gel: 25, drink: 0, indoor: false, level: 0, cmax: 0 }, o), []);
      return {
        k40: F(40, 3).carb, k60h: F(60, 2).carb, k60e: F(60, 0).carb,
        m2r: F(120, 3).carb, m4r: F(240, 3).carb, e4r: F(240, 3, { level: 2 }).carb, e4e: F(240, 0, { level: 2 }).carb,
        c120l: F(240, 3, { cmax: 120 }).carb, c120m: F(120, 3, { cmax: 120 }).carb, c120e: F(240, 0, { cmax: 120 }).carb, c60s: F(90, 0, { cmax: 60 }).carb,
        flHot: F(180, 2, { temp: 35, sweat: 2 }).fl, flCold: F(180, 0, { temp: 0, sweat: 0 }).fl, flIn: F(90, 2, { indoor: true, temp: 30, sweat: 2 }).fl,
        cl10: V.clPlan(98, { lo: 10, hi: 12, plan: 10 }).sum, cl7: V.clPlan(70, { lo: 7, hi: 10, plan: 7 }).sum,
      };
    });
    ok(r.k40 == 0, 'Under 45 min: ingen kulhydrat', r.k40);
    ok(r.k60h == 30, '60 min hård: 30 g/t', r.k60h);
    ok(r.k60e == 0, '60 min rolig: 0 g/t', r.k60e);
    ok(r.m2r == 60, 'Motionist 2 t race: 60 g/t (ACSM 30–60)', r.m2r);
    ok(r.m4r == 70, 'Motionist 4 t race: 70 g/t', r.m4r);
    ok(r.e4r == 120, 'Elite 4 t race: 120 g/t', r.e4r);
    ok(r.e4e == 60, 'Elite 4 t rolig: 60 g/t', r.e4e);
    ok(r.c120l == 120, 'Valgt loft 120, 4 t race: 120 g/t', r.c120l);
    ok(r.c120m == 90, 'Valgt loft 120, 2 t race: 90 g/t', r.c120m);
    ok(r.c120e == 60, 'Valgt loft 120, 4 t rolig: 60 g/t', r.c120e);
    ok(r.c60s == 30, 'Valgt loft 60, kort rolig tur: aldrig under 30', r.c60s);
    ok(r.flHot <= 800 && r.flHot >= 600, 'Væske i varme: 600–800 ml/t', r.flHot);
    ok(r.flCold >= 300 && r.flCold <= 450, 'Væske i kulde: 300–450 ml/t', r.flCold);
    ok(r.flIn <= 1000 && r.flIn > 800, 'Væske indendørs: over 800, højst 1000 ml/t', r.flIn);
    ok(r.cl10 >= 930 && r.cl10 <= 1180, 'Carb loading 98 kg: ca. 980–1180 g', r.cl10);
    ok(r.cl7 >= 460 && r.cl7 <= 700, 'Carb loading 70 kg kort løb: ca. 490–700 g', r.cl7);
    const wkg = await p.textContent('#wkg');
    ok(!(await p.isHidden('#wkg')) && /Denne uge/.test(wkg) && /af \d+:\d\d/.test(wkg) && /Din fitness (er|stabil)/.test(wkg) && /\d+ af \d+ pas/.test(wkg), 'Ugemål og morgenbesked vises', wkg.slice(0, 220));
    // Med en tur i dag er passet klaret; uden den vises passet, og det kan flyttes
    const NOTOD = () => { const V = window.__vyro; V.setActs(V.acts().filter(a => a.date != V.today)); };
    ok(/Klaret ✓/.test(await p.textContent('#woTitle')) && await p.isHidden('#woActs') && !(await p.$('#woSkip button')), 'Tur i dag: dagens pas er klaret', await p.textContent('#woTitle'));
    await p.evaluate(NOTOD);
    ok(!/Klaret/.test(await p.textContent('#woTitle')), 'Ingen tur i dag: passet vises', await p.textContent('#woTitle'));
    if (await p.$('#woSkip [data-skip="go"]')) {
      const t0 = await p.textContent('#woTitle');
      await p.click('#woSkip [data-skip="go"]');
      const t1 = await p.textContent('#woTitle'), n1 = await p.textContent('#woSkip'), moved = await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.skip')));
      await p.click('#woSkip [data-skip="undo"]');
      const t2 = await p.textContent('#woTitle');
      ok(/Hviledag/.test(t1) && /(flyttet til|droppet)/.test(n1) && moved && moved.w && t2 == t0 && !(await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.skip')))), '"Der kom noget i vejen" flytter dagens pas og kan fortrydes', [t0, t1, n1, t2].join(' | '));
    } else ok(true, '"Der kom noget i vejen" (ingen træning i dag i testdata)');
    const av = await p.evaluate(() => {
      const V = window.__vyro, def = V.weekRoles().join(',');
      const msg = V.setAvail([1, 3, 5], 5), r = V.weekRoles().join(',');
      const t = V.parseKey(V.today), mon = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 7 - ((t.getDay() + 6) % 7));
      const wk = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); const w = V.calPlan(V.dkey(d)); return { n: w.n, m: V.calInfo(w).mins }; });
      V.setAvail([1, 3, 5], 3); const wk3 = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return V.calInfo(V.calPlan(V.dkey(d))).mins; });
      const four = (V.setAvail([0, 1, 3, 5], 0), V.weekRoles().join(','));
      const two = (V.setAvail([5, 6], 0), V.weekRoles().join(','));
      V.setAvail([], 0);
      return { def, msg, r, wk, wk3, four, two, back: V.weekRoles().join(',') };
    });
    const avMin = av.wk.reduce((a, x) => a + x.m, 0);
    ok(av.r == 'off,go,off,easy,off,long,off' && avMin <= 300 && av.wk3.reduce((a, b) => a + b, 0) <= 185 && av.wk3[5] >= 60 && av.four.split(',').filter(x => x == 'go').length == 2 && av.wk[0].n == 'Hviledag' && av.wk[5].n == 'Langtur' && av.wk[5].m > av.wk[1].m && /3 dage om ugen · maks\. 5 timer/.test(av.msg), 'Træningsdage og timer styrer kalenderen', JSON.stringify(av));
    ok(av.two == 'off,off,off,off,off,long,go' && av.back == av.def && (await p.$$('[data-avd]')).length == 7, 'Weekendrytter + nulstil til standarduge', av.two);
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('2. Scenarier');
  const SC = { 'Fuld data': { acts: 'bike' }, 'Kun løb': { acts: 'run', ftp: false }, 'Ingen FTP og vægt': { acts: 'bike', ftp: false, weight: false },
    'Ingen Garmin': { acts: 'bike', garmin: false }, 'Ny bruger uden ture': { acts: 'none', ftp: false }, 'Uden Claude': { claude: false } };
  for (const [name, sc] of Object.entries(SC)) {
    const { p, errs } = await open(b, sc);
    for (const v of VIEWS) {
      await p.evaluate(h => { location.hash = h; }, v);
      await p.waitForTimeout(250);
      const t = await p.textContent('#v-' + v);
      ok(!/NaN|undefined|Infinity|\[object/.test(t), `${name} · ${v}: ingen NaN/undefined`, (t.match(/.{0,30}(NaN|undefined|Infinity|\[object).{0,30}/) || [''])[0]);
    }
    await p.evaluate(() => { location.hash = 'fuel'; }); await p.waitForTimeout(250);
    const kp = await p.textContent('#kpis');
    ok(kp && kp.length > 10, `${name} · Fuel viser en plan`, kp);
    ok(!errs.length, `${name}: ingen JS-fejl`, errs.join(' | '));
    await p.close();
  }

  console.log('3. Fuel-flow');
  {
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'fuel');
    await p.fill('#raceQ', 'Testløbet'); await p.click('#raceB'); await p.waitForTimeout(300);
    await p.click('[data-rt="1"]'); await p.waitForTimeout(400);
    ok(/Testløbet/.test(await p.textContent('#fTitle')), 'Løb vælges som tur');
    ok(!(await p.isHidden('#racePrep')), 'Løbsforberedelse vises');
    ok(/Carb loading/.test(await p.textContent('#racePrep')), 'Carb loading vises');
    await p.click('[data-cmx="120"]'); await p.waitForTimeout(150);
    ok(/^120g/.test(await p.textContent('#kpis')), 'Loft 120 slår igennem', await p.textContent('#kpis'));
    await p.reload(); await p.waitForTimeout(800);
    ok((await p.getAttribute('[data-cmx="120"]', 'aria-pressed')) == 'true', 'Loft huskes efter genindlæsning');
    await p.click('#fbOpen'); await p.fill('#fbT', 'Test af feedback'); await p.click('#fbS'); await p.waitForTimeout(200);
    ok(/Tak/.test(await p.textContent('#fbMsg')), 'Feedback gemmes');
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.fb') || '[]').some(f => f.view == 'fuel' && f.text == 'Test af feedback')), 'Feedback har side og tekst');
    await p.keyboard.press('Escape');
    ok(!(await p.isHidden('#stkB')), 'Fuel-mærkat-knapper vises');
    await p.evaluate(() => { window.print = () => { window.__printed = document.querySelectorAll('#stk .stkc').length; }; });
    await p.click('#stkPrint'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => window.__printed) == 2 && /Testløbet/.test(await p.textContent('#stk')), 'Mærkat til styret bygges og printes');
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#stkWall')]);
    ok(dl && /^fuelplan-.*\.png$/.test(dl.suggestedFilename()), 'Låseskærm-baggrund hentes som billede', dl && dl.suggestedFilename());
    const sz = await p.evaluate(() => { const c = stkCanvas(); return c.width + 'x' + c.height; });
    ok(sz == '1170x2532', 'Baggrund i telefonformat', sz);
    ok(await p.evaluate(() => { const c = stkSheet(); return c.width + 'x' + c.height; }) == '2480x3508', 'Mærkat-ark i A4 300 dpi');
    const m = await b.newPage({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
    await m.addInitScript(mock, { acts: 'bike' }); await m.goto(URL + '#fuel'); await m.waitForTimeout(900);
    await m.fill('#raceQ', 'Testløbet'); await m.click('#raceB'); await m.waitForTimeout(300); await m.click('[data-rt="1"]'); await m.waitForTimeout(400);
    await m.evaluate(() => { window.print = () => { window.__printed = 1; }; });
    const [d2] = await Promise.all([m.waitForEvent('download', { timeout: 5000 }).catch(() => null), m.click('#stkPrint')]);
    ok(d2 && /^fuelmaerkat-.*\.png$/.test(d2.suggestedFilename()) && !(await m.evaluate(() => window.__printed)), 'På telefon bliver mærkatet et billede (print blokeres der)', d2 && d2.suggestedFilename());
    await m.close();
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3e. Zwift-fil og vejr');
  {
    // Fast pas i dag (flyttet hertil), så testen er uafhængig af ugedag og form
    const start = async (o = {}) => {
      const c = await b.newContext({ viewport: { width: 360, height: 844 }, ...(o.geo ? { geolocation: { latitude: 55.7123, longitude: 9.5361 }, permissions: ['geolocation'] } : {}) });
      const p = await c.newPage(), errs = [], calls = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.route('https://api.open-meteo.com/**', r => { calls.push(r.request().url());
        if (o.fail) return r.fulfill({ status: 500, body: 'nej' });
        const time = [], temp = [], d = new Date(), z = n => String(n).padStart(2, '0');
        for (let i = 0; i < 8; i++) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i); for (let h = 0; h < 24; h++) { time.push(`${x.getFullYear()}-${z(x.getMonth() + 1)}-${z(x.getDate())}T${z(h)}:00`); temp.push(h < 9 ? 2 : 20 + i); } }
        return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ hourly: { time, temperature_2m: temp } }) }); });
      await p.addInitScript(mock, { acts: o.run ? 'run' : 'bike' });
      await p.addInitScript(o => { if (o.web) window.VYRO_WEB = true; if (sessionStorage.getItem('wxT')) return; sessionStorage.setItem('wxT', '1');
        const k = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
        localStorage.setItem('vyro.skip', JSON.stringify({ d: k(-1), to: k(0), w: { n: 'Test & <kadence>', why: 'Roligt "pas"', s: [[10, 50, 62, 'Opvarmning'], { r: 6, w: [2, 60, 70, 'Høj kadence'], p: [3, 55, 65] }, [10, 62, 70, 'Zone 2'], [8, 45, 58, 'Nedkøling']] } }));
        if (o.race) localStorage.setItem('vyro.races', JSON.stringify([{ id: 'w1', name: 'Vejrløbet', date: k(o.race), prio: 'C', sport: 'bike', place: o.place, start: '09:00', route: { label: '60 km', km: 60 } }]));
        if (o.trip) localStorage.setItem('klar.trip', JSON.stringify(o.trip)); }, o);
      await p.goto(URL + '#' + (o.hash || 'fuel')); await p.waitForTimeout(900);
      return { p, c, errs, calls };
    };
    {
      const { p, c, errs, calls } = await start({ web: true, hash: 'i-dag' });
      await vis(p);
      ok(await p.isVisible('#woZwift') && await p.isHidden('#woGarmin'), 'Web: Zwift-knap vises, Garmin-knap skjules');
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#woZwift')]);
      const x = dl ? require('fs').readFileSync(await dl.path(), 'utf8') : '';
      ok(dl && /^velofeed-\d{4}-\d\d-\d\d-test-kadence\.zwo$/.test(dl.suggestedFilename()), 'Dagens pas hentes som .zwo', dl && dl.suggestedFilename());
      const st = await p.evaluate(x => { const d = new DOMParser().parseFromString(x, 'application/xml'); return d.querySelector('parsererror') ? 'ugyldig XML' : d.querySelector('name').textContent + '|' + [...d.querySelector('workout').children].map(e => e.tagName + ':' + [...e.attributes].map(a => a.value).join(',')).join('|'); }, x);
      ok(st == 'Test & <kadence>|Warmup:600,0.50,0.62|IntervalsT:6,120,180,0.65,0.60|SteadyState:600,0.66|Cooldown:480,0.58,0.45', '.zwo har de rigtige trin', st);
      ok(/Dokumenter\/Zwift\/Workouts\/<dit id>/.test(await p.textContent('#woMsg')), 'Vejledning til Zwift-mappen vises');
      ok(!calls.length && !errs.length, 'Intet vejrkald uden valg, ingen JS-fejl', errs.join(' | '));
      await c.close();
    }
    {
      const { p, c } = await start({ web: true, hash: 'i-dag', run: true });
      await vis(p);
      ok(await p.isHidden('#woZwift') && await p.isHidden('#woGarmin') && await p.isVisible('#woFuel'), 'Løbepas: ingen Zwift-fil');
      await c.close();
    }
    {
      const { p, c, errs, calls } = await start({ geo: true });
      ok(/20 °C indendørs/.test(await p.textContent('#cond')) && (await p.getAttribute('[data-wx="in"]', 'aria-pressed')) == 'true', 'Cykling starter som inde, 20 °C', await p.textContent('#cond'));
      await p.click('[data-wx="out"]'); await p.waitForTimeout(150);
      ok(!calls.length && /antaget/.test(await p.textContent('#cond')) && /Vælg et sted/.test(await p.textContent('#wx')), 'Ude uden sted: antagelse, intet kald');
      await p.selectOption('#wx select', 'Aarhus'); await p.waitForTimeout(400);
      ok(/latitude=56\.16&longitude=10\.2&/.test(calls[0]) && /20 °C i dag, Aarhus/.test(await p.textContent('#cond')) && /Open-Meteo/.test(await p.textContent('#wx')), 'By: dagens temperatur bruges', await p.textContent('#cond'));
      await p.click('[data-wx="geo"]'); await p.waitForTimeout(500);
      ok(calls.length == 2 && /latitude=55\.7&longitude=9\.5&/.test(calls[1]) && /din position/.test(await p.textContent('#cond')), 'Position afrundes og bruges', calls[1]);
      await p.reload(); await p.waitForTimeout(900);
      ok(calls.length == 2 && /din position/.test(await p.textContent('#cond')), 'Valg og prognose huskes');
      ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360 && !errs.length, 'Vejrvalg passer på 360 px, ingen JS-fejl', errs.join(' | '));
      await c.close();
    }
    {
      const { p, c, errs, calls } = await start({ fail: true });
      await p.click('[data-wx="out"]'); await p.waitForTimeout(100); await p.selectOption('#wx select', 'Odense'); await p.waitForTimeout(400);
      const exp = [3, 4, 7, 12, 16, 19, 21, 21, 17, 12, 7, 4][new Date().getMonth()];
      ok(new RegExp(`kunne ikke hentes. Planen regner med ${exp} °C`).test(await p.textContent('#wx')) && new RegExp(`${exp} °C antaget`).test(await p.textContent('#cond')), 'Vejr-fejl: tilbage til antagelsen med besked', await p.textContent('#wx'));
      ok(calls.length == 1, 'Fejl giver ikke gentagne kald', calls.length);
      await p.click('[data-wx="retry"]'); await p.waitForTimeout(300);
      ok(calls.length == 2, 'Prøv igen henter igen', calls.length);
      await p.click('#wx [data-wx="geo"]'); await p.waitForTimeout(500);
      ok(/Vælg en by i stedet/.test(await p.textContent('#wx')), 'Nægtet position: vælg by i stedet', await p.textContent('#wx'));
      ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
      await c.close();
    }
    {
      const { p, c, calls } = await start({ race: 3, place: 'Vejle, Danmark', trip: 'r:w1' });
      ok(/latitude=55\.71&longitude=9\.54&/.test(calls[0] || '') && /23 °C prognose, Vejle/.test(await p.textContent('#cond')) && /23 °C/.test(await p.textContent('#racePrep')), 'Løb om 3 dage bruger prognosen', await p.textContent('#cond'));
      await c.close();
      const f = await start({ race: 20, place: 'Vejle', trip: 'r:w1' });
      ok(!f.calls.length && /normal for måneden/.test(await f.p.textContent('#cond')) && await f.p.isHidden('#wx'), 'Løb om 20 dage bruger normalen');
      await f.c.close();
      const u = await start({ race: 2, place: '', trip: 'r:w1' });
      ok(!u.calls.length && /normal for måneden/.test(await u.p.textContent('#cond')), 'Løb uden kendt by: normalen');
      await u.p.selectOption('#wx select', 'Viborg'); await u.p.waitForTimeout(400);
      ok(/22 °C prognose, Viborg/.test(await u.p.textContent('#cond')), 'By kan vælges for løbet', await u.p.textContent('#cond'));
      await u.c.close();
    }
  }

  console.log('3d. Denne uge');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    const t = await p.textContent('#wkK'), n = await p.textContent('#wkNote');
    ok(/Belastning/.test(t) && !/Effort/.test(t), 'Belastning i stedet for Effort', t);
    ok(/point for, hvor hårdt/.test(n) && /normal uge for dig er ca\. \d+/.test(n), 'Belastning forklares med dit eget snit', n.slice(0, 160));
    ok(/^https:\/\/www\.strava\.com\/activities\/\d+$/.test(await p.getAttribute('#stList .vos', 'href') || '') && (await p.textContent('#stList .vos')) == 'View on Strava' && /Powered by Strava/.test(await p.textContent('footer')), 'Stravas brand-krav: View on Strava og Powered by Strava');
    ok(!(await p.isHidden('#ride')) && /Din tur i (dag|går)/.test(await p.textContent('#ride')) && /I morgen:/.test(await p.textContent('#ride')), 'Feedback på seneste tur vises', (await p.textContent('#ride')).slice(0, 120));
    const fb = await p.evaluate(() => { const V = window.__vyro, pr = V.prof(); pr.ftp = 295; pr.weight = 96.5; return V.rideFeedback({ sport: 'Ride', name: 'Lang tur', date: V.today, mins: 120, re: 120, wa: 220, aw: 200, km: 60 }); });
    ok(fb.type == 'Udholdenhed' && fb.tss == 111 && /Hold en rolig dag|let eller normal/.test(fb.tom) && /95–115 g kulhydrat/.test(fb.eat) && /70 g kulhydrat i timen/.test(fb.dur), 'Watt-analyse: type, TSS, restitution og fuel', JSON.stringify(fb));
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3g. Roligere skærme');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    ok(!/Hej,|Godmorgen,|Godaften,/.test(await p.textContent('#wkg')) && /, Testrytter/.test(await p.textContent('#hi')), 'Kun én hilsen på I dag');
    ok(await p.isVisible('#woDone .step') && await p.isHidden('#woMore'), 'Klaret: i morgen vises, tom intervalfold skjules');
    await vis(p);
    if (await p.isVisible('#woActs')) {
      ok((await p.$$('#woStats .k')).length == 2 && !(await p.isVisible('#woSteps')), 'Dagens pas: 2 nøgletal, intervaller foldet sammen');
      await p.click('#woMore summary');
      ok(await p.isVisible('#woSteps .step') && await p.isVisible('#woLeg span') && (await p.$$('#woStats2 .k')).length == 2, 'Intervaller, zoner og resten af tallene kan foldes ud');
    } else ok(await p.isHidden('#woMore'), 'Hviledag: ingen tom intervalfold');
    ok((await p.$$eval('#ride .rdl li', x => x.filter(e => e.checkVisibility()).length)) == 1, 'Seneste tur viser kun første punkt');
    ok(await p.$$eval('#cal .cleg .cmk', x => new Set(x.map(e => e.children.length + e.className)).size) == 5, 'Pas-typer i kalenderen har hver sit mærke');
    await p.evaluate(() => { location.hash = 'udvikling'; }); await p.waitForTimeout(300);
    for (const per of ['m', 'q', 'y']) {
      await p.click(`[data-per="${per}"]`);
      const f = await p.evaluate(() => ({ svg: document.querySelectorAll('#ftpBars svg').length, dots: document.querySelectorAll('#ftpBars circle').length, w: [...document.querySelectorAll('#ftpBars svg text')].filter(e => / W$/.test(e.textContent)).length, n: document.getElementById('ftpPerN').textContent }));
      ok(f.svg == 1 && f.dots >= 1 && f.w == (per == 'y' ? f.dots : 1) && f.n.length < 70, `FTP-graf (${per}): linje med punkter, watt på det seneste (alle år)`, JSON.stringify(f));
    }
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3h. Træningslogik');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    const l = await p.evaluate(() => { const V = window.__vyro, a = (o, i) => ({ id: String(i), name: 'T' + i, sport: 'Ride', date: V.today, mins: 120, km: 60, rel: 90, ...o });
      const run = (acts, o) => { V.setActs(acts, o); return V.acts().map(x => x.re).join(',') + '=' + V.loads()[V.today]; };
      return { tss: run([a({ wa: 220 }, 1)], { ftp: 295 }), noFtp: run([a({ wa: 220 }, 1)], { ftp: null }), rel: run([a({}, 1)], { ftp: 295 }), min: run([a({ rel: null }, 1)], { ftp: 295 }), run: run([a({ sport: 'Run', wa: 220 }, 1)], { ftp: 295 }), sum: run([a({ wa: 220 }, 1), a({}, 2)], { ftp: 295 }) }; });
    ok(l.tss == '111=111' && l.noFtp == '90=90' && l.rel == '90=90' && l.min == '72=72' && l.run == '90=90' && l.sum == '111,90=201', 'Belastning: TSS fra watt, ellers Relative Effort, ellers minutter', JSON.stringify(l));
    const T = await p.evaluate(() => {
      const V = window.__vyro, wdOf = k => (V.parseKey(k).getDay() + 6) % 7, R = {};
      const hist = (days, mins, long, sport) => { const l = []; for (let i = 1; i <= 63; i++) { const d = V.addD(V.today, -i), wd = wdOf(d); if (wd == 5) l.push({ id: 'l' + i, name: 'Lang', sport, date: d, mins: long, km: 50, rel: 80 }); else if (days.includes(wd)) l.push({ id: 'a' + i, name: 'Tur', sport, date: d, mins, km: 20, rel: 50 }); } return l; };
      const min = w => w.s && w.s.length ? V.minOf(w) : 0, mon = V.addD(V.today, -wdOf(V.today));
      // Normale (ikke lette) uger fra næste mandag; let uge kendes på, at målet er lavere
      const weeks = () => Array.from({ length: 7 }, (_, i) => V.addD(mon, 7 * (i + 1))).map(m => ({ m, W: V.weekVol(m).W, L: V.weekVol(m).L, d: Array.from({ length: 7 }, (_, j) => { const w = V.calPlan(V.addD(m, j)); return { n: w.n, m: min(w) }; }) }));
      const pick = () => { const w = weeks(), mx = Math.max(...w.slice(0, 4).map(x => x.W)); return w.filter(x => x.W >= mx * .8); };
      const sum = w => w.d.reduce((a, x) => a + x.m, 0);
      const race = sport => V.setRaces([{ id: 'r', name: 'Målløb', date: V.addD(V.today, 140), prio: 'A', sport, route: { label: '100 km', km: 100 } }]);
      race('bike');
      V.setActs(hist([1, 3], 60, 100, 'Ride')); let w = pick(); R.small = { avg: V.baseline().min, tot: sum(w[0]), long: w.map(x => x.L), n: w[0].d.filter(x => x.m > 0).length };
      V.setActs(hist([1, 2, 3, 6], 110, 240, 'Ride')); w = pick(); R.big = { avg: V.baseline().min, tot: sum(w[0]), long: w[0].L };
      race('run'); V.setActs(hist([0, 1, 2, 3, 6], 70, 170, 'Run')); w = weeks(); R.run = { long: Math.max(...w.map(x => x.L)), n: V.weekRoles().filter(r => r != 'rest').length, bike: (V.setActs(hist([0, 1, 2, 3, 6], 70, 170, 'Ride')), V.weekRoles().filter(r => r != 'rest').length) };
      V.setRaces([]); V.setActs([]);
      const f7 = Array.from({ length: 7 }, (_, i) => V.calPlan(V.addD(V.today, i))); const HARD = /VO2max|Sweet spot|Tærskel|Tempo|Løbsfart/;
      R.ny = { hard: f7.filter(x => HARD.test(x.n)).length, max: Math.max(...f7.map(min)), txt: document.getElementById('wkg').textContent, isNew: V.baseline().isNew };
      const L = V.LIB(); R.fit = [...L.go, ...L.easy].flatMap(x => [30, 45, 60].map(m => ({ n: x.n, m, t: min(V.fitW(x, m)) }))).filter(x => x.t > x.m || x.t < Math.min(25, x.m - 25));
      const f = V.fitW(L.go.find(x => x.n == 'Tærskel 3 × 9 min'), 47); R.name = [f.n, f.o];
      return R;
    });
    ok(T.small.tot >= T.small.avg * .95 && T.small.tot <= T.small.avg * 1.2 && T.small.n == 3, 'Ugens volumen følger dit snit (3 pas)', JSON.stringify(T.small));
    ok(T.small.long.every((x, i, a) => !i || x >= a[i - 1]) && T.small.long.at(-1) > T.small.long[0], 'Langturen vokser uge for uge mod løbet', T.small.long.join(','));
    ok(T.big.tot >= T.big.avg * .9 && T.big.tot <= T.big.avg * 1.2 && T.big.long >= 230, 'Stor volumen skalerer op', JSON.stringify(T.big));
    ok(T.run.long <= 150 && T.run.n < T.run.bike, 'Løbere: langtur højst 2:30 og færre pas', JSON.stringify(T.run));
    ok(T.ny.isNew && T.ny.hard == 0 && T.ny.max <= 60 && !/bagud/.test(T.ny.txt) && /blidt/.test(T.ny.txt), 'Ny bruger: blid første uge uden intervaller og "bagud"', JSON.stringify(T.ny));
    ok(!T.fit.length, 'Alle pas kan forkortes til 30, 45 og 60 min', JSON.stringify(T.fit));
    ok(T.name[0] == 'Tærskel 2 × 9 min' && T.name[1] == 'Tærskel 3 × 9 min', 'Navnet følger det forkortede pas', T.name.join(' | '));

    const C = await p.evaluate(() => { const V = window.__vyro, L = [], was = window.VYRO_NOAI; window.VYRO_NOAI = true;
      const h = (n, m) => Array.from({ length: n }, (_, i) => ({ id: 'q' + i, name: 'Tur', sport: 'Ride', date: V.addD(V.today, -2 * i - 1), mins: m, km: 30, rel: 60, wa: 200 }));
      for (const d of [null, [1, 3, 5]]) { V.setAvail(d || [], 0); for (const a of [h(30, 200), h(8, 40), []]) { V.setActs(a, { ftp: 250 + a.length }); L.push(V.ctx()); } }
      window.VYRO_NOAI = was; V.setAvail([], 0); return L; });
    ok(C[0] == C[1] && C[1] == C[2] && C[3] == C[4] && C[4] == C[5] && /hårdt pas/.test(C[3]) && !/ugemønster/i.test(C[0]), 'AI-coachen får præcis det samme uanset Strava-ture', C[0]);

    // Dagens pas: "Kun X min i dag" og "Klaret ✓" – i dag gøres til langtursdag
    await p.evaluate(() => { const V = window.__vyro, l = [], wd = (V.parseKey(V.today).getDay() + 6) % 7; for (let i = 1; i <= 63; i++) if (i % 2) l.push({ id: String(i), name: 'Tur', sport: 'Ride', date: V.addD(V.today, -i), mins: 150, km: 70, rel: 60 }); V.setAvail([wd], 0); V.setActs(l, { ftp: 250 }); });
    const full = await p.textContent('#woStats');
    await p.click('#woSkip [data-short="45"]');
    const s45 = await p.textContent('#woStats'), pr = await p.getAttribute('#woSkip [data-short="45"]', 'aria-pressed'), sv = await p.evaluate(() => [JSON.parse(localStorage.getItem('vyro.short')), window.__vyro.today]);
    ok(/^0:45/.test(s45) && !/^0:/.test(full) && pr == 'true' && sv[0].m == 45 && sv[0].d == sv[1] && /Forkortet til 45 min/.test(await p.textContent('#woWhy')), 'Kun 45 min i dag forkorter passet og gemmes', [full, s45].join(' | '));
    await p.click('#woSkip [data-short="45"]');
    ok(await p.textContent('#woStats') == full && await p.evaluate(() => localStorage.getItem('vyro.short')) == 'null', 'Tryk igen giver hele passet tilbage');
    await p.click('#woSkip [data-short="30"]'); await p.click('#woSkip [data-skip="go"]');
    ok(await p.evaluate(() => { const V = window.__vyro, s = JSON.parse(localStorage.getItem('vyro.skip')); return V.minOf(s.w) > 60; }), 'Flyttet pas er det fulde pas, ikke det forkortede');
    await p.click('#woSkip [data-skip="undo"]');
    const add = (mins, sport) => p.evaluate(([m, s]) => { const V = window.__vyro; V.setActs([...V.acts().filter(a => a.date != V.today), { id: '999', name: 'I dag', sport: s, date: V.today, mins: m, km: 40, wa: 200 }], { ftp: 250 }); }, [mins, sport]);
    await add(15, 'Ride'); ok(!/Klaret/.test(await p.textContent('#woTitle')), 'En tur på 15 min tæller ikke som klaret');
    await add(60, 'Walk'); ok(!/Klaret/.test(await p.textContent('#woTitle')), 'En gåtur tæller ikke som klaret');
    await add(90, 'Ride');
    const dn = await p.textContent('#wo'), tm = await p.evaluate(() => { const V = window.__vyro; return V.weekPlanDay(V.addD(V.today, 1)).n; });
    ok(/Klaret ✓/.test(dn) && /1:30af \d:\d\d/.test(dn) && /96af \d+/.test(dn) && dn.includes('I morgen' + tm) && !(await p.$('#woSkip button')), 'Klaret ✓: planlagt mod kørt og i morgen', dn.replace(/\s+/g, ' ').slice(0, 260));
    await p.click('[data-woshow="1"]'); ok(!/Klaret/.test(await p.textContent('#woTitle')) && await p.isVisible('#woActs'), 'Dagens pas kan stadig vises');
    await p.click('[data-woshow="0"]'); ok(/Klaret/.test(await p.textContent('#woTitle')), 'Og skjules igen');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3c. Egen vægt');
  {
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'profil');
    const kg0 = await p.inputValue('#kgIn');
    ok(/^\d/.test(kg0) && await p.isHidden('#kgRst'), 'Vægt fra Strava vises i feltet', kg0);
    await p.fill('#kgIn', '96,5'); await p.click('#kgF button[type=submit]'); await p.waitForTimeout(200);
    ok(/96,5/.test(await p.textContent('#pK')) && /96,5 kg/.test(await p.textContent('#kgMsg')), 'Egen vægt gemmes og vises');
    await p.fill('#kgIn', '12'); await p.click('#kgF button[type=submit]'); await p.waitForTimeout(100);
    ok(/mellem 30 og 250/.test(await p.textContent('#kgMsg')) && /96,5/.test(await p.textContent('#pK')), 'Urimelig vægt afvises');
    await p.reload(); await p.waitForTimeout(1500);
    ok(/96,5/.test(await p.textContent('#pK')) && !(await p.isHidden('#kgRst')), 'Egen vægt slår Strava-vægten efter genindlæsning');
    await p.evaluate(() => { location.hash = 'fuel'; }); await p.waitForTimeout(300);
    ok(/97 kg<\/b> din vægt|96,5|97 kg/.test(await p.innerHTML('#cond')) && /din vægt/.test(await p.textContent('#cond')), 'Fuelplanen bruger din vægt', await p.textContent('#cond'));
    await p.evaluate(() => { location.hash = 'profil'; }); await p.waitForTimeout(200);
    await p.click('#kgRst'); await p.waitForTimeout(1500);
    ok(await p.inputValue('#kgIn') == kg0 && await p.isHidden('#kgRst'), 'Tilbage til Strava-vægt', await p.inputValue('#kgIn'));
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3a. Løb og fuel som kerne');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    ok(await p.isVisible('#nxF') && (await p.$eval('#v-i-dag .card', e => e.id)) == 'next', 'Uden løb: forsiden spørger om næste løb først');
    ok(await p.$eval('.tabbar', e => [...e.children].map(a => a.dataset.v).join()) == 'i-dag,fuel,udvikling,coach,profil', 'Løb & fuel er fane nr. 2');
    const G = await p.evaluate(() => { const g = window.__vyro.gutPlan; return [g(90, 60, 0), g(90, 21, 0), g(60, 60, 1), g(90, 6, 1), g(90, null, 0)]; });
    ok(G[0].v.length == 8 && G[0].v[7] == 90 && G[0].ok && G[0].v.every((x, i, a) => !i || x - a[i - 1] <= 10), 'Mavetræning: højst +10 g/t om ugen og i mål til løbet', JSON.stringify(G[0]));
    ok(!G[1].ok && G[1].reach == 70 && G[2].flat && G[3] === null && G[4] === null, 'Mavetræning: siger til, når der er for kort tid', JSON.stringify(G));
    const mk = (d, km) => p.evaluate(([d, km]) => { const V = window.__vyro; V.setRaces([{ id: 'q1', name: 'Senere <løb>', date: V.addD(V.today, d + 50), sport: 'bike', prio: 'B', route: { km: 60 } }, { id: 'q2', name: 'Kerneløbet', date: V.addD(V.today, d), sport: 'bike', prio: 'A', route: { km, elev: 900 } }]); }, [d, km]);
    await mk(60, 150); let t = await p.textContent('#next');
    ok(/Kerneløbet/.test(t) && /60dage/.test(t) && /g kulhydrat i timen på din længste tur/.test(t) && !/NaN|undefined/.test(t), 'Forsiden viser det nærmeste løb med tal og næste skridt', t);
    await p.click('#next [data-rfuel]'); await p.waitForTimeout(300);
    ok(/Kerneløbet/.test(await p.textContent('#fTitle')) && await p.$$eval('#racePrep .gut > span', x => x.length) == 8, 'Knappen åbner løbets fuelplan med mavetræning');
    ok(await p.evaluate(() => document.getElementById('racePrep').closest('.cfw').nextElementSibling.contains(document.getElementById('racec')) && document.getElementById('trips').firstElementChild.dataset.trip == 'r:q2'), 'Planen står før søgefeltet, og løbet er valgt først');
    for (const [d, re] of [[4, /Køb og pak/], [2, /I dag og i morgen: ?Carb loading/], [1, /I dag: ?Carb loading/], [0, /I dag: ?Spis \d+ g kulhydrat/]]) { await mk(d, 150); t = (await p.textContent('#next')).replace(/\s+/g, ' '); ok(re.test(t), 'Næste skridt ' + d + ' dage før', t); }
    await mk(30, 15); t = await p.textContent('#next') + await p.textContent('#racePrep'); ok(!/NaN|undefined|null/.test(t), 'Kort løb uden fejl', t);
    await p.evaluate(() => { window.__vyro.setRaces([]); location.hash = 'i-dag'; }); await p.waitForTimeout(200);
    await p.fill('#nxQ', 'Testløbet'); await p.click('#nxF button'); await p.waitForTimeout(700);
    ok(/fuel/.test(p.url()) && (await p.inputValue('#rmN')) == 'Testløbet' && /Testløbet/.test(await p.textContent('#raceRes')), 'Søgning fra forsiden finder løbet', await p.textContent('#raceMsg'));
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3b. Start-guide');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    ok(!(await p.$('#onb:not([hidden])')), 'Ingen start-guide i automatiske tests uden ?onb=1');
    await p.goto(URL + '?onb=1#i-dag'); await p.waitForTimeout(1800);
    ok(await p.isVisible('#onb') && /Trin 1 af 5/.test(await p.textContent('#onb')), 'Start-guide vises første gang');
    const rd = await p.evaluate(() => window.__vyro.addD(window.__vyro.today, 90));
    await p.fill('#onbRace [name=n]', 'Guideløbet'); await p.fill('#onbRace [name=d]', rd); await p.fill('#onbRace [name=k]', '120'); await p.click('#onbRace button'); await p.waitForTimeout(150);
    const or = await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.races')));
    ok(or.length == 1 && or[0].name == 'Guideløbet' && or[0].date == rd && or[0].route.km == 120 && or[0].prio == 'A' && /Mod Guideløbet/.test(await p.textContent('#plan')), 'Trin 1: næste løb gemmes og styrer planen', JSON.stringify(or));
    ok(/Forbind din træning/.test(await p.textContent('#onb')), 'Trin 2: forbind');
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Hvornår kan du træne/.test(await p.textContent('#onb')) && await p.$$eval('#onb .onbp i.on', x => x.length) == 3, 'Trin 3: træningsdage, med fremdrift');
    const on0 = await p.$$eval('#onb [data-avd][aria-pressed="true"]', x => x.map(e => +e.dataset.avd));
    await p.click(`#onb [data-avd="${on0[0]}"]`); await p.selectOption('#onbH2', '5');
    const oa = await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.avail')));
    ok(oa && oa.h == 5 && oa.d.join() == on0.slice(1).join() && await p.inputValue('#avH') == '5', 'Dage og timer gemmes og vises også i Profil', JSON.stringify([on0, oa]));
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Scan din første gel/.test(await p.textContent('#onb')), 'Trin 4: scan');
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Dit første pas/.test(await p.textContent('#onb')), 'Trin 5: dagens pas');
    await p.click('#onb [data-onb="done"]'); await p.waitForTimeout(100);
    ok(await p.isHidden('#onb') && await p.evaluate(() => localStorage.getItem('vyro.onb')) == '1', 'Guiden lukkes og huskes');
    await p.evaluate(() => { location.hash = 'profil'; }); await p.waitForTimeout(200);
    await p.click('#onbRe'); await p.waitForTimeout(100);
    ok(await p.isVisible('#onb'), 'Guiden kan åbnes igen fra Profil');
    await p.keyboard.press('Escape');
    await p.evaluate(() => sessionStorage.setItem('vyro.onbI', '2')); await p.goto(URL + '?&onb=1#i-dag'); await p.waitForTimeout(1800);
    ok(/Trin 3 af 5/.test(await p.textContent('#onb')), 'Efter login fortsætter guiden ved trin 3');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3e. Dagens pas følger kalenderen');
  {
    // 2026-09-07 er en mandag i en almindelig uge (ikke let uge, ingen løb)
    for (const [day, name, want] of [['2026-09-07', 'mandag', /^Hviledag$/], ['2026-09-08', 'tirsdag', null], ['2026-09-12', 'lørdag', /^Langtur$/], ['2026-09-13', 'søndag', /^Udholdenhed$/]]) {
      const { p, errs } = await open(b, { acts: 'bike' }, 390, 'i-dag', day);
      await p.evaluate(() => { const V = window.__vyro; V.setActs(V.acts().filter(a => a.date != V.today)); }); // ingen tur i dag endnu
      const r = await p.evaluate(() => { const V = window.__vyro, h = w => w.s.some(x => !Array.isArray(x) && x.w[1] >= 80), v = V.readiness(V.today, V.pmc()).v;
        return { today: V.today, cal: V.calPlan(V.today).n, go: V.woFor('go').n, easy: V.woFor('easy').n, hard: ['go', 'easy', 'rest'].map(x => h(V.woFor(x))).join(), calHard: h(V.calPlan(V.today)), rest: V.woFor('rest').n, shown: V.woFor(v).n, title: document.getElementById('woTitle').textContent }; });
      ok(r.today == day && r.go == r.cal && (!want || want.test(r.go)), `${name}: dagens pas er kalenderens pas`, JSON.stringify(r));
      ok(r.title == r.shown && r.hard == `${r.calHard},false,false`, `${name}: formen gør kun passet lettere`, JSON.stringify(r));
      if (name == 'tirsdag') ok(r.calHard, 'tirsdag: intervaller i standardugen', r.cal);
      if (name == 'lørdag') ok(r.easy == 'Langtur' && r.rest == 'Restitution', 'lørdag: træt giver kortere langtur, helt nede giver restitution', JSON.stringify(r));
      ok(!errs.length, `${name}: ingen JS-fejl`, errs.join(' | '));
      await p.close();
    }
  }

  console.log('3f. "Der kom noget i vejen" holder til måldagen');
  // Standarduge: måldagen er dagen efter. Tirsdag/fredag/lørdag: måldagen er tre dage senere.
  for (const [avail, target] of [[null, '2026-09-09'], [[1, 4, 5], '2026-09-11']]) {
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'i-dag', '2026-09-08'), at = async d => { await p.clock.setFixedTime(new Date(d + 'T09:00:00')); await p.reload(); await p.waitForTimeout(900); await vis(p); };
    if (avail) await p.evaluate(d => window.__vyro.setAvail(d, 0), avail);
    await vis(p);
    const n0 = await p.textContent('#woTitle');
    await p.click('#woSkip [data-skip="go"]');
    const sk = await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.skip')));
    ok(sk && sk.to == target && sk.w.n == n0, `Passet flyttes til ${target}`, JSON.stringify(sk));
    await at('2026-09-09');
    ok((await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.skip')) || {})).to == target, 'Flytningen huskes efter genindlæsning dagen efter');
    if (target != '2026-09-09') { ok(await p.textContent('#woTitle') != n0, 'Passet vises ikke før måldagen'); await at(target); }
    const r = await p.evaluate(() => ({ n: window.__vyro.woFor('go').n, why: window.__vyro.woFor('go').why, title: document.getElementById('woTitle').textContent, shown: window.__vyro.woFor(window.__vyro.readiness(window.__vyro.today, window.__vyro.pmc()).v).n }));
    ok(r.n == n0 && /^Flyttet hertil fra tirsdag/.test(r.why) && r.title == r.shown, 'Det flyttede pas vises på måldagen', JSON.stringify([n0, r]));
    await at('2026-09-12');
    ok(await p.evaluate(() => window.__vyro.woFor('go').n) == 'Langtur', 'Efter måldagen følger dagens pas kalenderen igen');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3g. Fjern løb spørger først');
  {
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'fuel');
    await p.fill('#raceQ', 'Testløbet'); await p.click('#raceB'); await p.waitForTimeout(300); await p.click('[data-rt="1"]'); await p.waitForTimeout(400);
    const n = () => p.evaluate(() => JSON.parse(localStorage.getItem('vyro.races')).length);
    let q = ''; p.once('dialog', d => { q = d.message(); d.dismiss(); });
    await p.click('#raceDel'); await p.waitForTimeout(150);
    ok(/Fjern Testløbet/.test(q) && await n() == 1, '"Fjern løbet" spørger, og nej beholder løbet', q);
    p.once('dialog', d => d.accept()); await p.click('#raceDel'); await p.waitForTimeout(150);
    ok(await n() == 0, 'Ja fjerner løbet');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3h. Fart og depoter');
  {
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'fuel');
    const add = r => p.evaluate(r => { localStorage.setItem('vyro.races', JSON.stringify([r])); localStorage.setItem('klar.trip', JSON.stringify('r:' + r.id)); }, r);
    const load = async () => { await p.reload(); await p.waitForTimeout(700); };
    const date = await p.evaluate(() => window.__vyro.addD(window.__vyro.today, 60)), get = () => p.evaluate(() => JSON.parse(localStorage.getItem('vyro.races'))[0]);
    const set = (id, v, ch) => p.evaluate(([id, v, ch]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); if (ch) e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v, ch]);
    const txt = q => p.textContent(q);
    await add({ id: 'dp', name: 'Depotløbet', date, prio: 'A', sport: 'bike', route: { label: '110 km', km: 110, elev: 500 } }); await load();
    ok(await p.isVisible('#tune') && await p.isHidden('#legs') && await p.isVisible('#steps') && /bud ud fra dine ture/.test(await txt('#tnN')) && await p.isHidden('#tnR'), 'Uden depoter: skøn på fart og minutplan', await txt('#tnN'));
    const auto = await txt('#tnO');
    await set('tnV', '27.5', true);
    ok((await get()).v == 27.5 && /4:00/.test(await txt('#tnN')) && /4:00/.test(await txt('#fSub')) && /27,5 km\/t/.test(await txt('#tnO')) && /4:00/.test(await txt('#next')), '110 km ved 27,5 km/t giver 4:00 alle steder', await txt('#fSub'));
    await set('tnF', '75, 35, 35, 110, 200', true);
    const L = await p.$$eval('#legs li', x => x.map(e => e.innerText.replace(/\s+/g, ' ')));
    ok(L.length == 4 && /^0:00 km 0/.test(L[0]) && /1:16 km 35 Depot 1/.test(L[1]) && /2:44 km 75 Depot 2/.test(L[2]) && /4:00 km 110 Mål/.test(L[3]), 'Depoter sorteres, dubletter og depoter efter mål tæller ikke', L.join(' | '));
    ok(/efter mål/.test(await txt('#tnM')) && await p.isHidden('#steps'), 'Besked om depot efter mål, og minutplanen foldes sammen', await txt('#tnM'));
    // Summen af stykkerne er hele planen, også ved høj og lav fart
    for (const v of ['12', '20', '27.5', '45']) {
      await set('tnV', v);
      const q = await p.evaluate(() => { const n = s => (s.match(/(\d+)× Gel/) || (/\bGel\b/.test(s) ? [0, 1] : [0, 0]))[1] * 1, T = q => [...document.querySelectorAll(q)].map(e => e.textContent);
        return { legs: T('#legs p b').reduce((a, s) => a + n(s), 0), steps: T('#steps strong').reduce((a, s) => a + n(s), 0), l: T('#legs strong').reduce((a, s) => a + (s.match(/([\d,]+) liter/) ? +s.match(/([\d,]+) liter/)[1].replace(',', '.') : 0), 0), tot: +(document.getElementById('pack').textContent.match(/([\d,]+) l væske/) || [0, '0'])[1].replace(',', '.'), bad: /NaN|undefined|Infinity/.test(document.getElementById('v-fuel').innerText) }; });
      ok(q.legs == q.steps && q.steps > 0 && Math.abs(q.l - q.tot) <= .15 && !q.bad, `${v} km/t: gels og væske i stykkerne passer med planen`, JSON.stringify(q));
    }
    await set('tnV', '27.5', true); await load();
    ok(/27,5/.test(await txt('#tnO')) && await p.inputValue('#tnF') == '35, 75' && await p.$$eval('#legs li', x => x.length) == 4, 'Fart og depoter huskes');
    await p.click('#mbm summary'); ok(await p.isVisible('#steps'), 'Minut for minut kan foldes ud');
    await set('tnV', '28', true); ok(await p.isVisible('#steps'), 'Den bliver åben, når farten ændres');
    await p.click('#tnR'); ok(!('v' in await get()) && await txt('#tnO') == auto && await p.isHidden('#tnR'), 'VeloFeeds bud kan hentes igen', auto);
    await p.fill('#tnF', '40,'); ok(await p.inputValue('#tnF') == '40,', 'Komma forsvinder ikke, mens man skriver');
    await p.fill('#tnF', ''); await p.keyboard.press('Tab'); ok(await p.isHidden('#legs') && await p.isVisible('#steps'), 'Tomt felt giver minutplanen igen');
    await add({ id: 'lb', name: 'Halvløbet', date, prio: 'A', sport: 'run', v: 12, route: { label: '21 km', km: 21, feeds: [5, 10, 15] } }); await load();
    ok(/5:00 min\/km/.test(await txt('#tnO')) && /1:45/.test(await txt('#tnN')) && await p.$$eval('#legs li', x => x.length) == 5, 'Løb: tempo i min/km', await txt('#tnO'));
    await p.click('#trips [data-trip^="p:"]'); ok(await p.isHidden('#tune') && await p.isHidden('#legs') && await p.isVisible('#steps'), 'Skabeloner har ingen fart eller depoter');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3i. Scan og billeder i Claude-udgaven');
  {
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'fuel');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), pic = { name: 'a.png', mimeType: 'image/png', buffer: png };
    const shoot = async () => { await p.setInputFiles('#scanIn', pic); await p.waitForFunction(() => !/^(Læser|Fandt)/.test(document.getElementById('bcMsg').textContent), null, { timeout: 8000 }); await p.waitForTimeout(100); }, msg = () => p.textContent('#bcMsg');
    await p.click('#trips [data-trip="p:long"]'); await p.click('#bcBtn');
    ok(await p.isHidden('#bcV') && /Tag et billede af stregkoden/.test(await msg()), 'Uden kamera bedes om et billede', await msg());
    await p.evaluate(() => { window.__scan = { code: '5711111111114', name: null, carbs: null }; }); await shoot();
    ok(await p.inputValue('#bcIn') == '5711111111114' && await p.inputValue('#bcSave [name=carbs]') == '25' && /Fundet ved søgning/.test(await p.textContent('#bcRes')) && await p.evaluate(() => /5711111111114/.test(window.__js.at(-1))), 'Stregkode på billede slås op ved søgning', await msg());
    await p.click('#bcSave .primary'); await p.waitForTimeout(150);
    ok(await p.isHidden('#bcOv') && await p.evaluate(() => JSON.parse(localStorage.getItem('klar.prods'))[0].code) == '5711111111114' && /Maurten/.test(await p.textContent('#pack')), 'Produktet kommer i depotet og i planen');
    await p.click('#bcBtn'); await p.evaluate(() => { window.__scan = { code: '5711111111115', name: null, carbs: null }; }); await shoot();
    ok(!(await p.$('#bcSave')) && /ikke læses sikkert/.test(await msg()), 'Forkert kontrolciffer bruges ikke', await msg());
    await p.evaluate(() => { window.__scan = { code: '5711111111114', name: null, carbs: null }; window.__code = { found: false }; }); await shoot();
    ok(/findes ikke/.test(await msg()) && await p.isVisible('#bcSave'), 'Ukendt vare: tag billede af tallene eller skriv selv', await msg());
    await p.evaluate(() => { window.__scan = { code: null, name: 'Ny <b>gel</b>', type: 'gel', serving: '1 gel', carbs: 30, sodium: null }; }); await shoot();
    ok(await p.inputValue('#bcSave [name=name]') == 'Ny <b>gel</b>' && await p.inputValue('#bcSave [name=carbs]') == '30' && await p.$$eval('#bcSave .miss', x => x.length) == 1, 'Billede af tallene udfylder resten, og det manglende markeres');
    await p.click('#bcSave .primary'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('klar.prods')); return l.length == 1 && l[0].carbs == 30 && l[0].code == '5711111111114'; }), 'Stregkoden følger med, så varen ikke bliver en dublet');
    await p.click('#bcBtn'); await p.click('#bcMan'); ok(await p.isVisible('#bcSave'), 'Tallene kan skrives uden billede');
    await p.evaluate(() => { window.__scan = { code: null, name: 'Sen gel', carbs: 1 }; }); await p.setInputFiles('#scanIn', pic); await p.click('#bcX'); await p.waitForTimeout(500);
    ok(await p.isHidden('#bcOv'), 'Lukkes vinduet midt i scanningen, sker der ikke mere');
    // Coach
    await p.evaluate(() => { location.hash = 'coach'; }); await p.waitForTimeout(200);
    const ask = async q => { await p.fill('#q', q); await p.click('#askB'); await p.waitForTimeout(250); return p.evaluate(() => window.__sam.at(-1)); };
    await p.setInputFiles('#qImg', pic); await p.waitForSelector('#qPrev:not([hidden])'); await p.click('#qX');
    ok(await p.isHidden('#qPrev') && (await ask('Uden billede')).images == 0, 'Billedet kan fjernes før afsendelse');
    await p.setInputFiles('#qImg', pic); await p.waitForSelector('#qPrev:not([hidden])');
    const s1 = await ask('');
    ok(s1.images == 1 && /Hvad siger du til det her billede/.test(s1.input.at(-1).content) && await p.isVisible('#chat .mi'), 'Billede kan sendes uden tekst');
    const n = [(await ask('Og mere?')).images, (await ask('Mere endnu?')).images, (await ask('Noget helt andet')).images];
    ok(n.join() == '1,1,0', 'Billedet følger med de næste to spørgsmål', n.join());
    await p.reload(); await p.waitForTimeout(700); ok(await p.isVisible('#chat .mi'), 'Billedet står stadig i samtalen efter genindlæsning');
    await p.setInputFiles('#qImg', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('ikke et billede') }); await p.waitForTimeout(300);
    ok(/kunne ikke åbnes/.test(await p.textContent('#coachNote')) && await p.isHidden('#qPrev'), 'Ødelagt fil giver en forklaring');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3j. FTP for tidligere år');
  {
    const { p, errs } = await open(b, { acts: 'bike', taet: true }, 390, 'udvikling');
    const p0 = p, y = new Date().getFullYear(), t = await p.textContent('#ftpYrs');
    ok(new RegExp(`^${y - 1}\\d{3}W${y - 2}\\d{3}W$`).test(t), 'De to foregående år står under årets FTP', t);
    const up = await open(b, { acts: 'bike', taet: 'op' }, 360, 'udvikling');
    for (const [p, k, n] of [[p0, 'm', 12], [p0, 'q', 8], [up.p, 'm', 12], [up.p, 'q', 8], [up.p, 'y', 3], [p0, 'y', 3]]) { await p.click(`#ftpPer [data-per=${k}]`);
      const r = await p.evaluate(() => { const W = document.querySelector('#ftpBars svg').getBoundingClientRect(), T = [...document.querySelectorAll('#ftpBars .fv, #ftpBars .fl')].map(x => x.getBoundingClientRect());
        return { n: T.length - 1, out: T.some(b => b.left < W.left - 1 || b.right > W.right + 1), hit: T.some((a, i) => T.slice(i + 1).some(b => a.left < b.right && b.left < a.right && a.top < b.bottom - 3 && b.top < a.bottom - 3)) }; });
      ok(r.n == n - 1 && !r.out && !r.hit, 'Tal på alle punkter uden overlap: ' + k, JSON.stringify(r)); }
    errs.push(...up.errs); await up.p.close();
    ok(await p.$$eval('#ftpBars svg text', x => x.filter(e => /^\d{3} W$/.test(e.textContent)).length) == 3, 'År-visningen har tal for alle tre år');
    const o = await open(b, { acts: 'bike', nytaar: true }, 390, 'udvikling');
    ok(/\d{3}/.test(await o.p.textContent('#ftpBig')) && new RegExp('Fra ' + (y - 1)).test(await o.p.textContent('#ftpWkg')) && (await o.p.textContent('#ftpYrs')).startsWith(String(y - 2)), 'Intet tal i år endnu: sidste års FTP vises', await o.p.textContent('#ftpWkg'));
    errs.push(...o.errs); await o.p.close();
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | ')); await p.close();
  }

  console.log('3k. Forenklet visning');
  {
    const { p, errs } = await open(b, { acts: 'bike', enkel: true }, 390, 'i-dag');
    const vis = () => p.$$eval('.view.on .card', x => x.filter(e => e.checkVisibility()).length), bar = k => `.cfw[data-cf=${k}] > .cfb`, go = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(250); };
    ok(await vis() <= 3 && await p.isVisible('#next') && await p.isHidden('#cal'), 'I dag: højst tre åbne kort', await vis());
    ok(await p.evaluate(() => document.documentElement.scrollHeight) < 2200, 'I dag er under halvt så lang');
    await p.click(bar('cal')); ok(await p.isVisible('#cal .cleg') && await p.getAttribute(bar('cal'), 'aria-expanded') == 'true', 'Kalenderen åbner med ét tryk');
    await p.click(bar('uge')); ok(await p.isVisible('#wkK'), 'Ugens tal åbner'); await p.click(bar('uge')); ok(await p.isHidden('#wkK'), 'og lukker igen');
    await p.reload(); await p.waitForTimeout(800); ok(await p.isVisible('#cal') && await p.isHidden('#races'), 'Valget huskes');
    // Uden løb er søgefeltet åbent; med et løb er det en linje, som "+ Tilføj løb" åbner
    await go('fuel'); ok(await p.isVisible('#raceQ'), 'Uden løb: søgefeltet er åbent');
    await p.evaluate(() => { const V = window.__vyro; V.setRaces([{ id: 'e1', name: 'Enkelløbet', date: V.addD(V.today, 40), prio: 'A', sport: 'bike', route: { label: '90 km', km: 90, feeds: [45] } }]); }); await p.waitForTimeout(200);
    ok(await p.isHidden('#raceQ') && await p.isHidden('#tnF') && await p.isVisible('#tnV') && await p.isVisible('#legs') && await p.isVisible('#bcBtn'), 'Med løb: plan, fart og scan er synlige, resten er foldet');
    ok(await p.$$eval('#kpis > *', x => x.filter(e => e.checkVisibility()).length) == 2, 'Kun kulhydrat og væske først');
    await p.click('#cdD > summary'); ok(await p.$$eval('#kpis > *', x => x.filter(e => e.checkVisibility()).length) == 4 && await p.isVisible('#cond'), 'Flere tal viser resten');
    await p.click('#tnD > summary'); ok(await p.isVisible('#tnF') && /45/.test(await p.textContent('#tnS')), 'Depoter kan åbnes og ændres');
    await go('i-dag'); await p.click(bar('races')); await p.click('#raceAdd'); await p.waitForTimeout(300);
    ok(await p.isVisible('#raceQ') && await p.evaluate(() => document.activeElement.id) == 'raceQ', 'Tilføj løb åbner søgefeltet');
    await go('udvikling'); await p.click(bar('pcc')); await p.waitForTimeout(200);
    ok(await p.evaluate(() => { const s = document.getElementById('pcSvg'); return s.querySelectorAll('circle').length > 3 && Math.abs(+s.getAttribute('viewBox').split(' ')[2] - s.clientWidth) < 2; }), 'Kraftkurven tegnes i rigtig bredde, når den åbnes');
    await p.click('.view.on .jt'); await p.click('.view.on .jl button:has-text("Rekorder")'); ok(await p.isVisible('#prK'), 'Genveje åbner kortet');
    await go('profil'); await p.check('#altI'); ok(await p.isVisible('#pz') && await p.isHidden(bar('pz')), 'Vis alle detaljer åbner alt');
    await p.uncheck('#altI'); ok(await p.isHidden('#pz') && await p.isVisible('[data-jconn]'), 'og kan slås fra igen');
    for (const w of [360, 768, 1200]) { await p.setViewportSize({ width: w, height: 800 }); for (const v of VIEWS) { await go(v); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) ok(false, `Ingen vandret scroll ${v} ${w}`, o); } }
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | ')); await p.close();
  }

  console.log('4. Layout');
  for (const w of [360, 390, 768]) {
    const { p, errs } = await open(b, { acts: 'bike' }, w);
    for (const v of VIEWS) {
      await p.evaluate(h => { location.hash = h; }, v); await p.waitForTimeout(250);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      ok(sw <= w, `${w}px · ${v}: ingen vandret scroll`, sw);
    }
    ok(!errs.length, `${w}px: ingen JS-fejl`, errs.join(' | '));
    await p.close();
  }

  await b.close();
  console.log(`\n${pass} bestået, ${fail} fejlet`);
  process.exit(fail ? 1 : 0);
})();
