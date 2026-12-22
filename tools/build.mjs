// Builds the site into the repository root (what GitHub Pages serves). node tools/build.mjs [outdir]
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; import * as esbuild from 'esbuild';
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2] || root), rd = f => fs.readFileSync(path.join(root, f)), hash = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 10), put = (f, b) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); };
const js = (await esbuild.build({ entryPoints: [path.join(root, 'src/app/app.js')], bundle: true, minify: true, format: 'iife', target: 'es2021', write: false, legalComments: 'none', logLevel: 'warning' })).outputFiles[0].contents;
const css = (await esbuild.transform(rd('src/shell/app.css').toString(), { loader: 'css', minify: true })).code, A = ['coach.bin', 'clips.bin', 'thumbs.webp', 'skin.webp', 'hair.webp', 'brows.webp', 'lashes.webp', 'eyes.webp', 'shoes.webp', 'cloth_n.webp'];
const ver = '?v=' + hash(Buffer.concat(A.map(f => rd('assets/' + f)))), app = 'app.' + hash(js) + '.js';
for (const f of fs.readdirSync(out)) if (/^app\.[0-9a-f]{10}\.js$/.test(f) && f !== app) fs.rmSync(path.join(out, f));
if (out !== root) for (const f of A) put('assets/' + f, rd('assets/' + f)); put(app, js);
put('index.html', rd('src/shell/index.html').toString().replace('/*CSS*/', () => css).replace('/*VER*/', ver).replace('/*APP*/', app));
const V = ['pdf.min.js', 'pdf.worker.min.js', 'mammoth.browser.min.js'], files = ['./', 'index.html', app, 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', ...A.map(f => 'assets/' + f + ver), ...V.map(f => 'vendor/' + f)];
if (out !== root) for (const d of ['vendor', 'icons']) fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true }); if (out !== root) put('manifest.webmanifest', rd('manifest.webmanifest'));
put('sw.js', rd('src/shell/sw.js').toString().replace('/*FILES*/', files.map(f => JSON.stringify(f)).join(', ')).replace('/*VERSION*/', hash(Buffer.from(files.join() + css + rd('src/shell/index.html')))));
console.log(app, Math.round(js.length / 1024) + ' KB,  assets', Math.round(A.reduce((a, f) => a + rd('assets/' + f).length, 0) / 1024) + ' KB');
