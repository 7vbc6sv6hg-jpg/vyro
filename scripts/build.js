// Samler Vyro til public/index.html og kopierer web-broen.
import fs from 'node:fs';
const r = f => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
let html = r('a.html');
const i = html.lastIndexOf('<script>');
html = html.slice(0, i) + '<script src="/web.js"></script>\n' + html.slice(i);
html += ['b.js', 'plan.js', 'c.js', 'd.js', 's.js', 'e.js'].map(r).join('');
fs.mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../public/index.html', import.meta.url), html);
fs.writeFileSync(new URL('../public/web.js', import.meta.url), r('web.js'));
// Stregkodelæser til telefoner uden indbygget (se src/vendor)
fs.mkdirSync(new URL('../public/vendor/', import.meta.url), { recursive: true });
for (const f of ['barcode.js', 'zxing_reader.wasm']) fs.copyFileSync(new URL('../src/vendor/' + f, import.meta.url), new URL('../public/vendor/' + f, import.meta.url));
// Privatlivspolitik og vilkår (served som /privatliv og /vilkaar)
const css = r('sider/_style.css');
for (const p of ['privatliv', 'vilkaar']) fs.writeFileSync(new URL('../public/' + p + '.html', import.meta.url), r('sider/' + p + '.html').replace('/*STYLE*/', css));
console.log('Bygget: public/index.html (' + Math.round(html.length / 1024) + ' kB)');
