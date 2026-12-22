// node dev/shot.mjs <out.jpg> <ids|all> [cols] [cell] : contact sheet of key positions
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import * as esbuild from 'esbuild';
const require = createRequire(import.meta.url); const root = path.resolve(import.meta.dirname, '..');
export async function browser() {
  await esbuild.build({ entryPoints: [root + '/dev/sheet.src.js'], bundle: true, format: 'esm', outfile: root + '/dev/sheet.js', logLevel: 'error' });
  const srv = http.createServer((q, r) => { const f = root + decodeURIComponent(q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); r.end(d); }); }).listen(0);
  let pw; try { pw = require('playwright'); } catch { pw = createRequire('/usr/lib/node_modules/')('playwright'); } const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); const p = await b.newPage(); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('PAGE', m.text().slice(0, 600)); }); p.on('pageerror', e => console.log('ERR', e.message)); await p.goto(`http://localhost:${srv.address().port}/dev/sheet.html`); await p.evaluate(() => window.boot); return { p, close: async () => { await b.close(); srv.close(); } };
}
export async function sheet(p, cells, out, W, cw, ch) { const d = await p.evaluate(([c, a, b, e]) => window.sheet(c, a, b, e), [cells, W, cw, ch]); fs.writeFileSync(out, Buffer.from(d.split(',')[1], 'base64')); }
