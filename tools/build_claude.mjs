// Builds the copy that runs inside Claude (an artifact): node tools/build_claude.mjs <outdir>
// It differs from the site in four ways: no service worker or install icons, libraries for PDF and Word come from the CDN, and photos are read by Claude,
// and the two binary files are sent as base64 text.
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
const out = path.resolve(process.argv[2] || 'dist-claude'), here = import.meta.dirname; if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(out + ' is not empty');
fs.mkdirSync(out, { recursive: true });
execFileSync(process.execPath, [path.join(here, 'build.mjs'), out], { stdio: 'inherit' });
for (const f of ['vendor', 'icons', 'manifest.webmanifest', 'sw.js']) fs.rmSync(path.join(out, f), { recursive: true });
const app = fs.readdirSync(out).find(f => /^app\..*\.js$/.test(f)); fs.renameSync(path.join(out, app), path.join(out, 'app.js'));
for (const f of ['coach', 'clips']) { const p = path.join(out, 'assets', f); fs.writeFileSync(p + '.txt', fs.readFileSync(p + '.bin').toString('base64')); fs.rmSync(p + '.bin'); }
const about = 'A workout app. A person uploads a workout plan as a PDF, Word file, text or photo, and it becomes a guided session with the exact sets, reps, timers and rest. A 3D person in a blue shirt and coral shorts shows how to do each exercise on a bright blue player screen. It also has a searchable library of over 300 animated exercises and stretches. Also called a workout player, interval timer or exercise guide.';
let h = fs.readFileSync(path.join(out, 'index.html'), 'utf8'); const cut = (a, b) => { if (h.search(a) < 0) throw new Error('missing ' + a); h = h.replace(a, () => b); };
cut('<title>Drillbook</title>', '<title>Drillbook</title>\n<meta name="claude:search" content="' + about + '">'); cut(/<link rel="manifest"[^\n]*\n/, ''); cut(/<link rel="icon"[^\n]*\n/, ''); cut(/<link rel="apple-touch-icon"[^\n]*\n/, ''); cut(/window\.DRILLBOOK_VENDOR = 'vendor\/'; /, ''); cut(/window\.DRILLBOOK_VER = '[^']*';/, 'window.DRILLBOOK_TEXT = true;'); cut(new RegExp(app), 'app.js'); cut(/<script>if \('serviceWorker'[^\n]*\n/, '');
fs.writeFileSync(path.join(out, 'index.html'), h);
