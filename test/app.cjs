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

async function open(b, sc, width = 390, hash = 'i-dag') {
  const p = await b.newPage({ viewport: { width, height: 844 } });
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

  console.log('3e. Træningslogik');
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

  console.log('3b. Start-guide');
  {
    const { p, errs } = await open(b, { acts: 'bike' });
    ok(!(await p.$('#onb:not([hidden])')), 'Ingen start-guide i automatiske tests uden ?onb=1');
    await p.goto(URL + '?onb=1#i-dag'); await p.waitForTimeout(1800);
    ok(await p.isVisible('#onb') && /Trin 1 af 5/.test(await p.textContent('#onb')), 'Start-guide vises første gang');
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Hvornår kan du træne/.test(await p.textContent('#onb')) && await p.$$eval('#onb .onbp i.on', x => x.length) == 2, 'Trin 2: træningsdage, med fremdrift');
    const on0 = await p.$$eval('#onb [data-avd][aria-pressed="true"]', x => x.map(e => +e.dataset.avd));
    await p.click(`#onb [data-avd="${on0[0]}"]`); await p.selectOption('#onbH2', '5');
    const oa = await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.avail')));
    ok(oa && oa.h == 5 && oa.d.join() == on0.slice(1).join() && await p.inputValue('#avH') == '5', 'Dage og timer gemmes og vises også i Profil', JSON.stringify([on0, oa]));
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    const rd = await p.evaluate(() => window.__vyro.addD(window.__vyro.today, 90));
    await p.fill('#onbRace [name=n]', 'Guideløbet'); await p.fill('#onbRace [name=d]', rd); await p.fill('#onbRace [name=k]', '120'); await p.click('#onbRace button'); await p.waitForTimeout(150);
    const or = await p.evaluate(() => JSON.parse(localStorage.getItem('vyro.races')));
    ok(or.length == 1 && or[0].name == 'Guideløbet' && or[0].date == rd && or[0].route.km == 120 && or[0].prio == 'A' && /Mod Guideløbet/.test(await p.textContent('#plan')), 'Trin 3: næste løb gemmes og styrer planen', JSON.stringify(or));
    ok(/Scan din første gel/.test(await p.textContent('#onb')), 'Trin 4: scan');
    await p.click('#onb [data-onb="next"]'); await p.waitForTimeout(100);
    ok(/Dit første pas/.test(await p.textContent('#onb')), 'Trin 5: dagens pas');
    await p.click('#onb [data-onb="done"]'); await p.waitForTimeout(100);
    ok(await p.isHidden('#onb') && await p.evaluate(() => localStorage.getItem('vyro.onb')) == '1', 'Guiden lukkes og huskes');
    await p.evaluate(() => { location.hash = 'profil'; }); await p.waitForTimeout(200);
    await p.click('#onbRe'); await p.waitForTimeout(100);
    ok(await p.isVisible('#onb'), 'Guiden kan åbnes igen fra Profil');
    await p.keyboard.press('Escape');
    await p.evaluate(() => sessionStorage.setItem('vyro.onbI', '1')); await p.goto(URL + '?&onb=1#i-dag'); await p.waitForTimeout(1800);
    ok(/Trin 2 af 5/.test(await p.textContent('#onb')), 'Efter login fortsætter guiden ved trin 2');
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
