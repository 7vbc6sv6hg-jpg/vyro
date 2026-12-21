// Samler VeloFeed til public/index.html og kopierer web-broen.
import fs from 'node:fs';
const r = f => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
let html = r('a.html');
const i = html.lastIndexOf('<script>');
html = html.slice(0, i) + '<script src="/web.js"></script>\n' + html.slice(i);
// Hjemmeskærm: ikon, navn og fuldskærm (kun webudgaven)
const APP = '<link rel="manifest" href="/manifest.webmanifest">\n<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">\n<meta name="theme-color" content="#0b0f13">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="VeloFeed">\n<meta name="apple-mobile-web-app-status-bar-style" content="black">\n';
html = html.replace('<title>VeloFeed</title>\n', '<title>VeloFeed</title>\n' + APP);
html = html.replace('<script src="/web.js"></script>', '<script src="/web.js"></script>\n<script>if(\'serviceWorker\' in navigator)addEventListener(\'load\',()=>navigator.serviceWorker.register(\'/sw.js\').catch(()=>{}))</script>');
html += ['b.js', 'plan.js', 'c.js', 'd.js', 's.js', 'e.js'].map(r).join('');
fs.mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../public/index.html', import.meta.url), html);
fs.writeFileSync(new URL('../public/web.js', import.meta.url), r('web.js'));
// Stregkodelæser til telefoner uden indbygget og import af .fit-filer (se src/vendor)
fs.mkdirSync(new URL('../public/vendor/', import.meta.url), { recursive: true });
for (const f of ['barcode.js', 'zxing_reader.wasm', 'fitimport.js']) fs.copyFileSync(new URL('../src/vendor/' + f, import.meta.url), new URL('../public/vendor/' + f, import.meta.url));
fs.mkdirSync(new URL('../public/icons/', import.meta.url), { recursive: true });
for (const f of fs.readdirSync(new URL('../src/icons/', import.meta.url))) fs.copyFileSync(new URL('../src/icons/' + f, import.meta.url), new URL('../public/icons/' + f, import.meta.url));
for (const f of ['manifest.webmanifest', 'sw.js']) fs.copyFileSync(new URL('../src/' + f, import.meta.url), new URL('../public/' + f, import.meta.url));
// Privatlivspolitik og vilkår (served som /privatliv og /vilkaar)
const css = r('sider/_style.css');
for (const p of ['privatliv', 'vilkaar']) fs.writeFileSync(new URL('../public/' + p + '.html', import.meta.url), r('sider/' + p + '.html').replace('/*STYLE*/', css));
console.log('Bygget: public/index.html (' + Math.round(html.length / 1024) + ' kB)');
