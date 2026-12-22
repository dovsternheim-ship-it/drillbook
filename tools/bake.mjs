// Solves every movement in the library and writes assets/clips.bin. Run with npm run bake after changing src/lib or src/motion.
import fs from 'fs'; import os from 'os'; import zlib from 'zlib'; import { Worker, isMainThread, parentPort, workerData } from 'worker_threads'; import { fileURLToPath } from 'url';
import { Rig, decodeModel, gunzip } from '../src/motion/rig.js'; import { Motion } from '../src/motion/motion.js'; import { packClips } from '../src/motion/clips.js'; import { LIB, BY } from '../src/lib/index.js';
if (isMainThread) {
  const n = Math.min(4, os.cpus().length), ids = LIB.map(e => e.id), all = {}; const t = Date.now();
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: ids.filter((_, k) => k % n === i) }); w.on('message', m => Object.assign(all, m)); w.on('error', rej); w.on('exit', res); })));
  const map = {}; for (const id of ids) { if (!all[id]) throw new Error('missing ' + id); map[id] = all[id]; } const raw = packClips(map), gz = zlib.gzipSync(raw, { level: 9 }); fs.writeFileSync(new URL('../assets/clips.bin', import.meta.url), gz); console.log(ids.length + ' movements, ' + Math.round(gz.length / 1024) + ' KB, ' + ((Date.now() - t) / 1000).toFixed(0) + ' s');
} else {
  const b = fs.readFileSync(new URL('../assets/coach.bin', import.meta.url)), rig = new Rig(decodeModel(await gunzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)))), M = new Motion(rig), out = {};
  for (const id of workerData) { const R = M.bake({ ...BY[id].mo }, 14); out[id] = { t: R.t, S: R.S.map(S => ({ root: S.root, j: S.j, grip: S.grip })), hold: BY[id].hold ? (R.hold == null ? R.cycle : R.hold) : null }; } parentPort.postMessage(out);
}
