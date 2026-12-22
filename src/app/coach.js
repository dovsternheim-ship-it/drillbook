// The coach on screen: one 3D view shared by every place that shows a movement.
import { Rig, decodeModel, gunzip } from '../motion/rig.js';
import { CoachView, fit } from '../motion/view.js';
import { framePoints, placeMat } from '../motion/framing.js';
import { Clips, sample, mirror, blend } from '../motion/clips.js';
import { Motion } from '../motion/motion.js';
import { BY, LIB } from '../lib/index.js';
import { match } from './match.js';

const BASE = (typeof window !== 'undefined' && window.DRILLBOOK_ASSETS) || 'assets/', VER = (typeof window !== 'undefined' && window.DRILLBOOK_VER) || '', TEX = ['skin', 'hair', 'brows', 'lashes', 'eyes', 'shoes', 'cloth_n'];
// ids used by routines saved in the first version of the app
const OLD = { breathe: 'bellybreathing', childpose: 'childspose', climber: 'mountainclimbers', flutter: 'flutterkicks', jack: 'jumpingjacks', jog: 'jogging', march: 'marching', neckstretch: 'necktilt', press: 'ohpress', reachup: 'overheadreach', row: 'dbrow', row1arm: 'onearmrow', sideplankknee: 'kneesideplank', singlelegbridge: 'slbridge', skater: 'skaters', sldl: 'sldeadlift', stand: 'mountain', supinetwist: 'lumbarrotation', toetouch: 'forwardfold', torsotwist: 'torsotwists', tricepext: 'ohtriceps', dips: 'benchdip', sidebend: 'sidestretch', neck: 'necktilt', kneeschest: 'kneestochest', hinge: 'rdl', raise: 'lateralraise', knees: 'highknees', walk: 'walking', calf: 'calfraise', fold: 'seatedforwardfold', reach: 'overheadreach', forwardfold: 'seatedforwardfold' };
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Claude's page server does not pass on raw binary files, so there the two .bin files are base64 text (DRILLBOOK_TEXT).
const grabBin = async n => window.DRILLBOOK_TEXT ? Uint8Array.from(atob((await grab(n + '.txt', 'text')).trim()), c => c.charCodeAt(0)).buffer : grab(n + '.bin', 'arrayBuffer');
async function grab(name, how) { // a slow or dropped connection gets two more tries
  let err; for (let i = 0; i < 3; i++) { try { const r = await fetch(BASE + name + VER); if (!r.ok) throw new Error(name + ' ' + r.status); return await r[how](); } catch (e) { err = e; await new Promise(r => setTimeout(r, 400 * (i + 1) ** 2)); } } throw err;
}
const picture = b => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'default' });

export const Coach = {
  ready: null, rig: null, view: null, clips: null, cur: null, custom: new Map(), failed: null, Motion,
  // the numbers first (light), then the 3D view
  load() {
    if (this.ready) return this.ready;
    this.ready = (async () => { const [m, c] = await Promise.all([grabBin('coach'), grabBin('clips')]); this.rig = new Rig(decodeModel(await gunzip(m))); this.clips = new Clips(await gunzip(c)); })();
    this.ready.catch(() => { this.ready = null; }); return this.ready;
  },
  async open3d() {
    if (this.view) return this.view; if (this._v) return this._v;
    this._v = (async () => { await this.load(); const imgs = await Promise.all(TEX.map(n => grab(n + '.webp', 'blob').then(picture))), tex = {}; TEX.forEach((n, i) => { tex[n] = imgs[i]; }); const v = new CoachView(this.rig, tex, { keep: !!window.DRILLBOOK_KEEP }); v.canvas.setAttribute('aria-hidden', 'true'); this.view = v; return v; })();
    this._v.catch(() => { this._v = null; }); return this._v;
  },
  has: id => !!BY[id],
  fromOld: id => OLD[id] || (BY[id] ? id : null),
  entry: id => BY[id] || null,
  pick(name, text) { return match(name, text); },
  // length of one repetition, and whether one repetition already covers both sides
  cycle(e) { const c = this.clip(e); if (c) return c.cycle; const n = (BY[e.id || e] || {}).mo; return n && n.keys ? Math.max(2, n.keys.reduce((a, k) => a + (k.t || 0) + (k.h || 0), 0)) : 4; },
  clip(e) { const mv = typeof e === 'string' ? { id: e } : e; if (mv.motion) { const k = JSON.stringify(mv.motion); let c = this.custom.get(k); if (!c && this.Motion && this.rig) { try { c = this.build(mv.motion); } catch (x) { console.warn('movement failed', x); c = false; } this.custom.set(k, c); } if (c) return c; } return this.clips && this.clips.get(mv.id); },
  build(motion) { const M = this._m || (this._m = new this.Motion(this.rig)), R = M.bake({ ...motion }, 14); return { t: R.t, S: R.S.map(S => ({ root: S.root, j: S.j, grip: S.grip, W: [], X: [] })), cycle: R.cycle, hold: motion.hold ? (R.hold == null ? R.cycle : R.hold) : null }; },
  def(e) { const mv = typeof e === 'string' ? { id: e } : e; return mv.motion && this.clip(mv) !== this.clips.get(mv.id) ? { mo: mv.motion, per: mv.per } : BY[mv.id] || BY.mountain; },
  fk(S) { return this.rig.fk({ root: S.root, j: S.j, grip: S.grip, W: [], X: [] }); },

  /* Show a movement in a box. e: movement id or { id, motion }. o: side 'L' | 'R' | null, still: only the starting position,
     time(): seconds since the movement began, null for the clock; breathe {in, out}; tap(): a touch that was not a turn of the view */
  mount(box, e, o = {}) {
    const tk = this.cur = { box, e, o, t0: performance.now(), yaw: 0, shown: false, still: !!o.still, stillU: o.still ? 1 : 0 }; box.classList.add('coach'); box.innerHTML = '<div class="coach-wait" role="img" aria-label="' + String(o.label || 'Coach').replace(/"/g, '&quot;') + '"></div>';
    const id = typeof e === 'string' ? e : e.id, wait = box.firstChild;
    if (this.view && this.clips) { this.setup(tk); box.insertBefore(this.view.canvas, wait); this.turnable(tk); this.frame(tk, performance.now(), 0); this.run(); return this.handle(tk); } // already awake: no gap
    if (BY[id]) wait.appendChild(thumb(id));
    this.open3d().then(v => { if (this.cur !== tk || !box.isConnected) return; this.failed = null; this.setup(tk); box.insertBefore(v.canvas, wait); this.turnable(tk); this.run(); }).catch(err => { console.warn(err); this.failed = err; if (this.cur !== tk) return; const n = document.createElement('div'); n.className = 'coach-note'; n.textContent = /webgl/i.test(String(err)) ? 'This browser cannot show the 3D coach.' : 'The coach could not load. Check your connection.'; wait.appendChild(n); });
    return this.handle(tk);
  },
  handle(tk) { return { still: x => { tk.still = x; }, restart: () => { tk.t0 = performance.now(); }, stop: () => { if (this.cur === tk) this.cur = null; } }; },
  setup(tk) {
    const d = this.def(tk.e), c = tk.clip = this.clip(tk.e); tk.def = d; const { mo } = d, flip = !!(mo.flip || d.flip); tk.mir = tk.o.side ? (tk.o.side === 'R' ? !flip : flip) : false;
    const n = c.S.length, pick = [...new Set(Array.from({ length: Math.min(n, 14) }, (_, i) => Math.round(i * (n - 1) / Math.max(1, Math.min(n, 14) - 1))))], fr = pick.map(i => this.fk(c.S[i])); tk.props = placeMat(this.rig, fr, mo.props); tk.pts = fr.flatMap(S => framePoints(this.rig, S, mo.props));
    // a one-sided movement that starts evenly is shown on both sides in turn
    const a = c.S[0], b = mirror(a); let diff = Math.hypot(a.root[0] - b.root[0], a.root[1] - b.root[1], a.root[2] - b.root[2]) * 3; for (const k in a.j) { const x = a.j[k], y = b.j[k]; diff = Math.max(diff, Array.isArray(x) ? 1 - Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3]) : Math.abs(x - y)); } tk.even = !!d.per && !tk.o.side && c.hold == null && diff < 0.06 && !(mo.props || []).some(p => p.h === 'L' || p.h === 'R' || (p.at && p.at[0]) || p.pts);
    tk.size = null; this.view.setProps(tk.props);
  },
  turnable(tk) {
    const el = tk.box; let id = null, x0 = 0, y0 = 0, from = 0, moved = false; if (el._turn) el._turn.abort(); const ac = el._turn = new AbortController(), on = (n, f) => el.addEventListener(n, f, { signal: ac.signal });
    on('pointerdown', e => { id = e.pointerId; x0 = e.clientX; y0 = e.clientY; from = tk.yaw; moved = false; }); on('pointermove', e => { if (id !== e.pointerId) return; const dx = e.clientX - x0; if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - y0)) { moved = true; try { el.setPointerCapture(id); } catch (x) {} } if (moved) { tk.yaw = from - dx * 0.55; tk.size = null; } });
    const end = () => { id = null; }; on('pointerup', end); on('pointercancel', end); el.addEventListener('click', e => { if (moved) { e.stopPropagation(); moved = false; } }, { signal: ac.signal, capture: true });
  },
  run() { if (this.on) return; this.on = true; let last = 0, slow = 0, n = 0, warm = 40; const step = now => { if (!this.cur || !this.cur.clip || !this.cur.box.isConnected) { this.on = false; return; } requestAnimationFrame(step); if (document.hidden) { last = 0; return; }
    const dt = last ? now - last : 16; last = now; try { this.frame(this.cur, now, Math.min(0.1, dt / 1000)); } catch (e) { if (!this._warned) { this._warned = 1; console.error(e); } }
    // a slow phone gets fewer pixels, then no shadows, rather than a stutter; the first frames, while things load, don't count
    if (warm > 0) warm--; else if (dt < 200 && !window.DRILLBOOK_KEEP) { slow += dt; if (++n === 45) { const avg = slow / n; if (avg > 27 && this.pr > 1.4) { this.pr = Math.max(1.4, this.pr - 0.4); this.cur.size = null; } else if (avg > 36 && this.view.quality > 0) this.view.setQuality(0); else if (avg > 36 && this.pr > 1) { this.pr = 1; this.cur.size = null; } n = slow = 0; } } }; requestAnimationFrame(step); },
  pr: 2.6,
  // the body at a moment of the movement
  at(tk, t) {
    const c = tk.clip; let m = tk.mir; if (c.hold == null && tk.even && Math.floor(t / c.cycle) % 2 === 1) m = !m;
    if (c.hold != null && !tk.o.steady) { const T = c.cycle + 5; t = t % (T + 0.7); if (t > T) { const A = c.S[c.S.length - 1], S = blend(A, c.S[0], (t - T) / 0.7); return { S: m ? mirror(S) : S, m, t }; } }
    const S = sample(c, t); if (c.hold == null) S.ph = (t % c.cycle) / c.cycle; const R = m ? mirror(S) : S; R.ph = S.ph; return { S: R, m, t };
  },
  frame(tk, now, dt) {
    const v = this.view, w = tk.box.clientWidth, h = tk.box.clientHeight; if (!w || !h) return; const pr = Math.min(window.devicePixelRatio || 1, this.pr), key = w + 'x' + h + '@' + pr;
    let t = tk.o.time ? tk.o.time(now) : (now - tk.t0) / 1000; if (t == null || !(t >= 0)) t = 0; if (reduced() && !tk.o.time) t *= 0.6; const a = this.at(tk, t); let S = a.S;
    // ease into and out of the starting position
    const goal = tk.still ? 1 : 0; if (tk.stillU !== goal) { const s = dt / 0.7; tk.stillU = goal > tk.stillU ? Math.min(1, tk.stillU + s) : Math.max(0, tk.stillU - s); } if (tk.stillU > 0) { const z = tk.mir ? mirror(tk.clip.S[0]) : tk.clip.S[0], u = tk.stillU * tk.stillU * (3 - 2 * tk.stillU); S = blend(S, z, u); }
    if (tk.size !== key) { tk.size = key; v.resize(w, h, pr); const cam = tk.def.mo.cam || [40, 10], yaw = (tk.mir ? -cam[0] : cam[0]) + tk.yaw; tk.fit = fit(tk.mir ? tk.pts.map(p => [-p[0], p[1], p[2]]) : tk.pts, { yaw, pitch: cam[1] }, w / h, tk.o.round); }
    if (tk.m !== a.m) { tk.m = a.m; v.setProps(tk.props); }
    const b = tk.o.breathe, s = now / 1000; let br = 0.5 - 0.5 * Math.cos(s * 2 * Math.PI / 3.8); if (b && tk.o.time) { const c = b.in + b.out, u = t % c; br = u < b.in ? (1 - Math.cos(Math.PI * u / b.in)) / 2 : (1 + Math.cos(Math.PI * (u - b.in) / b.out)) / 2; }
    const bl = s % 3.7, blink = bl < 0.16 ? Math.sin(Math.PI * bl / 0.16) : 0, ph = S.ph; S = this.fk(S); S.ph = ph; if (v.draw({ S, mirror: a.m, view: tk.fit, breath: br * (tk.def.mo.breathe ? 1 : 0.55), blink }) && !tk.shown) { tk.shown = true; tk.box.classList.add('live'); }
  },
};
// small still pictures, cut from one sheet
export const THUMB = { cols: 18, ids: LIB.map(e => e.id) };
export function thumb(id) { const s = document.createElement('span'); s.className = 'tn'; const i = THUMB.ids.indexOf(id), rows = Math.ceil(THUMB.ids.length / THUMB.cols); if (i < 0) return s; s.style.backgroundImage = 'url("' + BASE + 'thumbs.webp' + VER + '")'; s.style.backgroundSize = THUMB.cols * 100 + '% ' + rows * 100 + '%'; s.style.backgroundPosition = (i % THUMB.cols) / (THUMB.cols - 1) * 100 + '% ' + Math.floor(i / THUMB.cols) / (rows - 1) * 100 + '%'; return s; }
