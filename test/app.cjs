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

  console.log('3e. Roligere skærme');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    ok(!/Hej,|Godmorgen,|Godaften,/.test(await p.textContent('#wkg')) && /, Testrytter/.test(await p.textContent('#hi')), 'Kun én hilsen på I dag');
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
      ok(f.svg == 1 && f.dots >= 1 && f.w == 1 && f.n.length < 70, `FTP-graf (${per}): linje med punkter og ét tal`, JSON.stringify(f));
    }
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

  console.log('3b. Start-guide');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    ok(!(await p.$('#onb:not([hidden])')), 'Ingen start-guide i automatiske tests uden ?onb=1');
    await p.goto(URL + '?onb=1#i-dag'); await p.waitForTimeout(1800);
    ok(await p.isVisible('#onb') && /Trin 1 af 3/.test(await p.textContent('#onb')), 'Start-guide vises første gang');
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Scan din første gel/.test(await p.textContent('#onb')) && await p.$$eval('#onb .onbp i.on', x => x.length) == 2, 'Trin 2 med fremdrift');
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Dit første pas/.test(await p.textContent('#onb')), 'Trin 3: dagens pas');
    await p.click('#onb [data-onb="done"]'); await p.waitForTimeout(100);
    ok(await p.isHidden('#onb') && await p.evaluate(() => localStorage.getItem('vyro.onb')) == '1', 'Guiden lukkes og huskes');
    await p.evaluate(() => { location.hash = 'profil'; }); await p.waitForTimeout(200);
    await p.click('#onbRe'); await p.waitForTimeout(100);
    ok(await p.isVisible('#onb'), 'Guiden kan åbnes igen fra Profil');
    await p.keyboard.press('Escape');
    ok(!errs.length, 'Ingen JS-fejl', errs.join(' | '));
    await p.close();
  }

  console.log('3e. Dagens pas følger kalenderen');
  {
    // 2026-09-07 er en mandag i en almindelig uge (ikke let uge, ingen løb)
    for (const [day, name, want] of [['2026-09-07', 'mandag', /^Hviledag$/], ['2026-09-08', 'tirsdag', null], ['2026-09-12', 'lørdag', /^Langtur$/], ['2026-09-13', 'søndag', /^Udholdenhed$/]]) {
      const { p, errs } = await open(b, { acts: 'bike' }, 390, 'i-dag', day);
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
    const { p, errs } = await open(b, { acts: 'bike' }, 390, 'i-dag', '2026-09-08'), at = async d => { await p.clock.setFixedTime(new Date(d + 'T09:00:00')); await p.reload(); await p.waitForTimeout(900); };
    if (avail) await p.evaluate(d => window.__vyro.setAvail(d, 0), avail);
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
