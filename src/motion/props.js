// Equipment: simple, solid, recognisable shapes. Held items follow the hands; the rest stand where the exercise puts them.
import * as T from 'three';
import { add, sub, mul, qv, qm, qi, norm, cross, dot, len, qa, frame, qcols, ortho, D2R } from './math.js';
import { BENCH_H } from './motion.js';

const M = {};
function mats() {
  if (M.steel) return M; const m = (c, r, k = 0, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: k }, o));
  M.steel = m(0xb9c0c8, 0.32, 0.85); M.dark = m(0x2b3036, 0.55, 0.3); M.rubber = m(0x23272c, 0.8); M.pad = m(0x2f3740, 0.62); M.leg = m(0x8d969f, 0.4, 0.6); M.mat = m(0x5fb7ac, 0.95); M.wood = m(0xd6ab78, 0.7); M.wall = m(0xe6ebef, 0.95); M.ball = m(0x5f8fd9, 0.5); M.foam = m(0x3f4a57, 0.9); M.band = m(0xf2a33a, 0.7); M.strap = m(0x7a5cc9, 0.8); M.blue = m(0x2f6fd0, 0.6); return M;
}
const mesh = (g, m, p, r) => { const o = new T.Mesh(g, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = true; o.receiveShadow = true; return o; };
const bar2 = (m, r, a, b) => { const o = mesh(new T.CylinderGeometry(r, r, 1, 14), m); stretch(o, a, b); return o; };
const stretch = (o, a, b) => { const d = sub(b, a), l = len(d); o.visible = l > 0.004; o.position.set(...mul(add(a, b), 0.5)); o.scale.set(1, l, 1); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...mul(d, 1 / (l || 1)))); };
const group = (...a) => { const g = new T.Group(); a.forEach(x => g.add(x)); return g; };
const cyl = (r, h, m, p, rot, n = 24) => mesh(new T.CylinderGeometry(r, r, h, n), m, p, rot);
const box = (w, h, d, m, p, r) => mesh(rounded(w, h, d), m, p, r);
function rounded(w, h, d) { const r = Math.min(w, h, d) * 0.18, s = new T.Shape(), x = w / 2 - r, y = h / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, 1.5 * Math.PI); s.absarc(x, -y, r, 1.5 * Math.PI, 2 * Math.PI); const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelSize: r * 0.6, bevelThickness: r, bevelSegments: 3, curveSegments: 5, steps: 1 }); g.translate(0, 0, -(d - 2 * r) / 2); return g; }
const Z = [0, 0, Math.PI / 2], X = [Math.PI / 2, 0, 0];

const MAKE = {
  db: m => { const g = group(cyl(0.0145, 0.15, m.steel, null, Z)); for (const s of [-1, 1]) g.add(mesh(new T.CylinderGeometry(0.052, 0.052, 0.062, 8), m.rubber, [s * 0.098, 0, 0], [0, 0, Math.PI / 2]), mesh(new T.CylinderGeometry(0.044, 0.052, 0.012, 8), m.rubber, [s * 0.135, 0, 0], [0, 0, -s * Math.PI / 2])); return g; },
  bar: (m, p) => { const w = p.w || 1.7, r = p.r || 0.15, g = group(cyl(0.0135, w, m.steel, null, Z)); for (const s of [-1, 1]) { g.add(cyl(0.024, 0.24, m.steel, [s * (w / 2 - 0.12), 0, 0], Z)); if (p.plates !== 0) { g.add(cyl(r, 0.035, m.rubber, [s * (w / 2 - 0.2), 0, 0], Z, 36), cyl(r * 0.72, 0.028, m.blue, [s * (w / 2 - 0.165), 0, 0], Z, 36)); } } return g; },
  stick: m => group(cyl(0.013, 1.2, m.wood, null, Z)),
  kb: m => { const g = group(mesh(new T.SphereGeometry(0.095, 28, 20), m.rubber, [0, -0.135, 0]), mesh(new T.TorusGeometry(0.058, 0.0145, 12, 28, Math.PI), m.dark, [0, -0.055, 0]), cyl(0.0145, 0.05, m.dark, [-0.058, -0.075, 0]), cyl(0.0145, 0.05, m.dark, [0.058, -0.075, 0]), cyl(0.0145, 0.05, m.dark, [0, 0.003, 0], Z)); return g; },
  plate: m => group(cyl(0.17, 0.04, m.rubber, null, X, 40), cyl(0.05, 0.044, m.steel, null, X, 30)),
  medball: m => group(mesh(new T.SphereGeometry(0.125, 32, 24), m.ball)),
  swissball: (m, p) => group(mesh(new T.SphereGeometry(p.r || 0.32, 40, 28), m.ball)),
  roller: m => group(cyl(0.075, 0.6, m.foam, null, Z, 32)),
  wheel: m => group(cyl(0.09, 0.05, m.rubber, null, Z, 32), cyl(0.014, 0.34, m.steel, null, Z)),
  block: m => group(box(0.23, 0.1, 0.15, m.foam)),
  bench: (m, p) => { const g = group(), H = BENCH_H; const leg = (z, w) => { g.add(box(0.05, H - 0.09, 0.05, m.leg, [0, (H - 0.09) / 2, z]), box(w || 0.42, 0.04, 0.06, m.leg, [0, 0.02, z])); }; if (p.inc) { const a = p.inc * D2R; g.add(box(0.3, 0.08, 0.4, m.pad, [0, H - 0.04, 0.2]), box(0.3, 0.08, 0.86, m.pad, [0, H - 0.04 + Math.sin(a) * 0.42, -0.02 - Math.cos(a) * 0.42], [a, 0, 0])); leg(0.3); leg(-0.35, 0.5); g.add(box(0.05, 0.05, 0.62, m.leg, [0, H - 0.12, 0])); } else { g.add(box(0.3, 0.08, 1.24, m.pad, [0, H - 0.04, 0])); leg(0.45); leg(-0.45); g.add(box(0.05, 0.05, 0.95, m.leg, [0, H - 0.11, 0])); } return g; },
  box: (m, p) => group(box(p.w || 0.6, p.y || 0.4, p.d || 0.42, m.wood, [0, (p.y || 0.4) / 2, 0])),
  chair: m => { const g = group(box(0.42, 0.04, 0.4, m.wood, [0, 0.44, 0]), box(0.42, 0.24, 0.025, m.wood, [0, 0.83, -0.205])); for (const x of [-0.18, 0.18]) { g.add(cyl(0.016, 0.43, m.leg, [x, 0.215, 0.17]), cyl(0.016, 0.93, m.leg, [x, 0.465, -0.195])); } return g; },
  wall: m => { const o = mesh(new T.BoxGeometry(2.2, 2.3, 0.1), m.wall, [0, 1.15, -0.05]); o.castShadow = false; return group(o); },
  mat: (m, p) => { const o = mesh(rounded(0.66, 0.012, 1.86), m.mat, [0, -0.001, 0]); o.castShadow = false; return group(o); },
  pullbar: (m, p) => { const g = group(cyl(0.016, 1.3, m.steel, null, Z)); for (const s of [-1, 1]) g.add(cyl(0.028, p.y || 2.2, m.leg, [s * 0.66, -(p.y || 2.2) / 2, -0.0])); return g; },
  dipbars: (m, p) => { const g = group(), y = p.y || 1.1; for (const s of [-1, 1]) { g.add(cyl(0.018, 0.62, m.steel, [s * (p.w || 0.27), y, 0], X)); for (const z of [-0.28, 0.28]) g.add(cyl(0.02, y, m.leg, [s * (p.w || 0.27), y / 2, z])); } return g; },
  post: (m, p) => group(cyl(0.03, p.y || 2.1, m.leg, [0, (p.y || 2.1) / 2, 0]), box(0.4, 0.04, 0.4, m.leg, [0, 0.02, 0])),
  plateform: m => group(box(0.62, 0.5, 0.05, m.dark)),
  bike: m => { // the pedals follow the feet, see update
    const g = group(box(0.5, 0.05, 0.09, m.leg, [0, 0.025, -0.42]), box(0.5, 0.05, 0.09, m.leg, [0, 0.025, 0.62]), box(0.05, 0.05, 1.02, m.leg, [0, 0.07, 0.1]), bar2(m.leg, 0.03, [0, 0.07, 0.2], [0, 0.84, -0.27]), bar2(m.leg, 0.03, [0, 0.07, 0.42], [0, 1.0, 0.36]), cyl(0.2, 0.05, m.dark, [0, 0.36, 0.52], Z, 36), mesh(rounded(0.2, 0.07, 0.27), m.pad, [0, 0.82, -0.27]), cyl(0.015, 0.5, m.steel, [0, 1.035, 0.42], Z), bar2(m.steel, 0.02, [0, 1.0, 0.36], [0, 1.035, 0.42]));
    g.userData.crank = [1, -1].map(x => { const k = group(box(0.02, 1, 0.03, m.steel, [0, 0.5, 0])); k.position.set(x * 0.045, 0.3, 0.255); g.add(k); const q = box(0.1, 0.022, 0.09, m.dark); g.add(q); return [k, q, x]; }); return g;
  },
  table: m => { const g = group(mesh(rounded(0.62, 0.035, 0.46), m.wood, [0, 0.685, 0])); for (const x of [-0.26, 0.26]) for (const z of [-0.18, 0.18]) g.add(cyl(0.018, 0.69, m.leg, [x, 0.345, z])); return g; },
  rower: m => { const g = group(box(0.07, 0.07, 1.9, m.leg, [0, 0.2, -0.05]), box(0.44, 0.05, 0.07, m.leg, [0, 0.025, -0.95]), box(0.05, 0.18, 0.05, m.leg, [0, 0.1, -0.95]), box(0.5, 0.05, 0.07, m.leg, [0, 0.025, 0.86]), cyl(0.24, 0.12, m.dark, [0, 0.42, 0.98], Z, 36), box(0.12, 0.2, 0.12, m.leg, [0, 0.14, 0.86])), seat = mesh(rounded(0.3, 0.05, 0.24), m.pad, [0, 0.285, 0]); g.add(seat); g.userData.seat = seat; for (const s of [-1, 1]) g.add(mesh(new T.BoxGeometry(0.12, 0.02, 0.3), m.dark, [s * 0.14, 0.18, 0.64], [-0.62, 0, 0])); return g; },
  jumprope: m => { const g = group(); for (let i = 0; i < 28; i++) g.add(mesh(new T.CylinderGeometry(0.004, 0.004, 1, 6), m.dark)); return g; },
  handle: m => group(cyl(0.015, 0.12, m.dark, null, Z)),
  rope: null, band: null, strap: null, cable: null,
};
const LINE = { band: ['band', 0.006], cable: ['dark', 0.003], strap: ['strap', 0.009], rope: ['dark', 0.004] };

export class Props {
  constructor(scene, rig) { this.scene = scene; this.rig = rig; this.pool = {}; this.live = []; }
  clear() { for (const o of this.live) o.obj.visible = false; this.live = []; }
  set(list) {
    this.clear(); const m = mats(), used = {};
    for (const p of list || []) {
      const line = LINE[p.k], key = p.k + JSON.stringify([p.w, p.r, p.y, p.d, p.inc, p.plates]) + '#' + (used[p.k] = (used[p.k] || 0) + 1);
      let o = this.pool[key]; if (!o) { o = line ? group(mesh(new T.CylinderGeometry(line[1], line[1], 1, 8), m[line[0]]), mesh(new T.CylinderGeometry(line[1], line[1], 1, 8), m[line[0]])) : MAKE[p.k](m, p); this.scene.add(o); this.pool[key] = o; }
      o.visible = true; this.live.push({ obj: o, p, line });
      if (!p.h && !line && !p.f) { o.position.set(...(p.at || [0, 0, 0])); o.rotation.set((p.rx || 0) * D2R, (p.yaw || 0) * D2R, (p.rz || 0) * D2R); }
    }
  }
  update(S, mirror) {
    const { rig } = this, ix = rig.ix, sd = s => mirror ? (s === 'L' ? 'R' : 'L') : s, G = s => { const h = rig.hand[s], i = ix['hand.' + s]; return { p: rig.pt(S, i, h.grip), g: qv(S.W[i], h.g), n: qv(S.W[i], h.n), f: qv(S.W[i], h.f) }; };
    for (const { obj, p, line } of this.live) {
      if (line) { const seg = (m, a, b) => { const d = sub(b, a), l = len(d); m.visible = l > 0.01; m.position.set(...mul(add(a, b), 0.5)); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...mul(d, 1 / (l || 1)))); }; const pts = p.pts.map(q => this.point(S, q, sd, mirror)); seg(obj.children[0], pts[0], pts[1]); obj.children[1].visible = pts.length > 2; if (pts.length > 2) seg(obj.children[1], pts[1], pts[2]); continue; }
      if (p.f) { const a = S.X[ix['foot.L']], b = S.X[ix['foot.R']], W = S.W[ix['foot.L']], m0 = rig.pt(S, ix['foot.L'], rig.foot.L.mid), m1 = rig.pt(S, ix['foot.R'], rig.foot.R.mid), nn = norm(qv(W, [0, -1, 0])); nn[0] = 0; const z = norm(nn), y = ortho([0, 1, 0], z); obj.position.set(...add(mul(add(m0, m1), 0.5), mul(z, 0.03))); obj.quaternion.set(...qcols(cross(y, z), y, z)); continue; }
      if (p.k === 'bike') { for (const [k, q, x] of obj.userData.crank) { const s = x > 0 ? 'L' : 'R', a = rig.pt(S, ix['foot.' + s], rig.foot[s].ballI), dy = a[1] - 0.015 - 0.3, dz = a[2] - 0.255, l = Math.hypot(dy, dz); k.rotation.x = Math.atan2(dz, dy); k.children[0].scale.y = l; k.children[0].position.y = l / 2; q.position.set(x * 0.1, 0.3 + dy, 0.255 + dz); } continue; }
      if (p.k === 'rower') { obj.userData.seat.position.z = S.X[0][2]; continue; }
      if (p.k === 'jumprope') { // swings once per jump, lowest when the feet are highest
        const a = G('L'), b = G('R'), A = add(a.p, mul(a.g, a.g[0] > 0 ? 0.07 : -0.07)), B = add(b.p, mul(b.g, b.g[0] < 0 ? 0.07 : -0.07)), t = ((S.ph || 0) - 0.5) * 2 * Math.PI, my = (A[1] + B[1]) / 2, mz = (A[2] + B[2]) / 2, n = obj.children.length, at = i => { const u = i / n, bow = Math.pow(Math.sin(Math.PI * u), 0.55), R = Math.cos(t) > 0 ? my - 0.012 : my + 0.05, wide = Math.sin(Math.PI * 2 * u) * 0.1; return [A[0] + (B[0] - A[0]) * u + wide, my - Math.cos(t) * R * bow, mz + Math.sin(t) * 0.95 * bow]; };
        obj.children.forEach((o, i) => stretch(o, at(i), at(i + 1))); continue;
      }
      if (!p.h) { if (mirror && p.at) { obj.position.x = -p.at[0]; obj.rotation.y = -(p.yaw || 0) * D2R; } continue; }
      let c, q;
      if (p.h === 'B') {
        const a = G('L'), b = G('R'); c = mul(add(a.p, b.p), 0.5); let d = sub(a.p, b.p);
        if (p.k === 'bar' || p.k === 'stick' || p.k === 'wheel') { if (len(d) < 0.05) d = a.g; q = frame(norm(d), [0, 1, 0]); q = qcols(norm(d), ortho([0, 1, 0.02], norm(d)), cross(norm(d), ortho([0, 1, 0.02], norm(d)))); }
        else if (p.o === 'v') { const up = norm(add(mul(sub(mul(add(S.X[ix['hand.L']], S.X[ix['hand.R']]), 0.5), c), 0), p.up || [0, 1, 0])), W = S.W[ix.spine01], u = p.up ? up : qv(W, [0, 1, 0]); q = qcols(u, ortho([1, 0, 0], u), cross(u, ortho([1, 0, 0], u))); c = add(c, mul(u, p.dy == null ? -0.06 : p.dy)); }
        else if (p.k === 'kb') { const fo = norm(add(sub(a.p, S.X[ix['forearm.L']]), sub(b.p, S.X[ix['forearm.R']]))), y = p.up ? [0, 1, 0] : mul(fo, -1), x = ortho(d, y); q = qcols(x, y, cross(x, y)); }
        else { const x = norm(len(d) > 0.03 ? d : [1, 0, 0]), W = S.W[ix.spine01], y = ortho(qv(W, [0, 1, 0]), x); q = qcols(x, y, cross(x, y)); }
      } else {
        const a = G(sd(p.h)); c = a.p; const x = a.g; let y = mul(a.f, -1);
        if (p.k === 'kb') { y = p.rack ? ortho(mul(a.n, 1), x) : ortho([0, 1, 0], x); if (Math.abs(x[1]) > 0.95) y = ortho(mul(a.f, -1), x); }
        q = qcols(x, ortho(y, x), cross(x, ortho(y, x)));
      }
      obj.position.set(...c); obj.quaternion.set(...q);
    }
  }
  point(S, q, sd, mirror) { // 'handL', 'footR', 'kneeL', or a fixed place
    if (q === 'mid') return mul(add(this.point(S, 'handL', sd), this.point(S, 'handR', sd)), 0.5); if (Array.isArray(q)) return mirror ? [-q[0], q[1], q[2]] : q; const { rig } = this, s = sd(q.slice(-1)), k = q.slice(0, -1);
    if (k === 'hand') return rig.pt(S, rig.ix['hand.' + s], rig.hand[s].grip); if (k === 'foot') return rig.pt(S, rig.ix['foot.' + s], rig.foot[s].ballI); if (k === 'ankle') return add(S.X[rig.ix['foot.' + s]], [0, 0.03, 0]); if (k === 'knee') return S.X[rig.ix['shin.' + s]]; return S.X[0];
  }
}
