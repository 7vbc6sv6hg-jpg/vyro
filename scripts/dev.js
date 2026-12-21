// Lokal server: statiske filer fra public/ og /api/* som på Vercel. Kør: npm run dev
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(new URL('..', import.meta.url).pathname);
try { fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n').forEach(l => { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }); } catch {}
const port = Number(process.env.PORT) || 3000;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
http.createServer(async (req, res) => {
  // Omskrivninger som i vercel.json (kun præcise stier)
  const rw = (JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).rewrites || []).find(r => r.source == new URL(req.url, 'http://x').pathname);
  if (rw) { const u0 = new URL(req.url, 'http://x'), d = new URL(rw.destination, 'http://x'); u0.searchParams.forEach((v, k) => d.searchParams.set(k, v)); req.url = d.pathname + d.search; }
  const p = new URL(req.url, 'http://x').pathname;
  try {
    if (p.startsWith('/api/')) {
      const f = path.join(root, p.replace(/\/$/, '') + '.js');
      if (!f.startsWith(path.join(root, 'api')) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
      return (await import(f)).default(req, res);
    }
    let f = path.join(root, 'public', p == '/' ? 'index.html' : p);
    if (!path.extname(f) && fs.existsSync(f + '.html')) f += '.html'; // som cleanUrls på Vercel
    if (!f.startsWith(path.join(root, 'public')) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
    res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); res.statusCode = 500; res.end('Serverfejl'); }
}).listen(port, () => console.log('VeloFeed kører på http://localhost:' + port));
