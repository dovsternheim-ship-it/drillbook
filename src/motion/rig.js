// The coach's skeleton: decoding the model, forward kinematics, and what the solver needs to know about the body
// (joint list, skin points, collision volumes, mass). Every bone's world rotation is the identity in the bind pose.
import { add, sub, mul, dot, cross, len, norm, qm, qi, qv, qa, qpow, slerp, swingTwist, ortho, mad, ID } from './math.js';

export async function gunzip(buf) {
  if (new Uint8Array(buf, 0, 2)[0] !== 0x1f) return buf;
  return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const TYPES = { pos: Uint16Array, nor: Int8Array, uv: Uint16Array, idx: Uint16Array, si: Uint8Array, sw: Uint8Array, ao: Uint8Array, cut: Int16Array };
const WIDTH = { pos: 3, nor: 4, uv: 2, si: 4, sw: 4, ao: 1, cut: 1 };
export function decodeModel(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x32425244) throw new Error('coach model is damaged');
  const hl = dv.getUint32(4, true), m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), base = 8 + hl;
  for (const p of m.parts) {
    for (const k in WIDTH) if (k in p) p[k] = new TYPES[k](buf, base + p[k], p.n * WIDTH[k]);
    p.idx = new Uint16Array(buf, base + p.idx, p.t * 3);
    const q = p.pos; p.P = new Float32Array(p.n * 3); for (let i = 0; i < p.n * 3; i++) p.P[i] = m.lo[i % 3] + q[i] / 65535 * (m.hi[i % 3] - m.lo[i % 3]);
    for (const k of ['blink', 'breath']) if (p[k]) { const [n, a, b] = p[k]; p[k] = { ids: new Uint16Array(buf, base + a, n), d: new Int16Array(buf, base + b, n * 3) }; }
  }
  return m;
}

const clamp01 = x => Math.max(0, Math.min(1, x));
export const SIDES = ['L', 'R'];
export class Rig {
  constructor(model) {
    this.model = model; const B = this.B = model.bones.map(b => ({ ...b })); this.N = B.length; this.ix = {};
    B.forEach((b, i) => { this.ix[b.n] = i; b.off = b.p < 0 ? b.h : sub(b.h, B[b.p].h); b.v = sub(b.t, b.h); b.len = len(b.v); b.d = norm(b.v); });
    const ix = this.ix, H = n => B[ix[n]].h;
    // ---- joints: the numbers the solver may change
    this.J = []; const J = (name, type, bones, o) => { this.J.push(Object.assign({ name, type, bones: bones.map(n => ix[n]) }, o)); };
    J('hips', 'ball', ['hips'], { w: 0.5 }); J('lum', 'ball', ['spine05', 'spine04'], { w: 1.2 }); J('tho', 'ball', ['spine03', 'spine02', 'spine01'], { w: 1.4 });
    J('neck', 'ball', ['neck', 'head'], { w: 0.8 });
    this.hinge = {};
    for (const s of SIDES) {
      const x = s === 'L' ? 1 : -1, ua = B[ix['upperarm.' + s]].d, fa = B[ix['forearm.' + s]].d, th = B[ix['thigh.' + s]].d, sh = B[ix['shin.' + s]].d;
      const hE = norm(cross(ua, fa)), hK = ortho([1, 0, 0], th);
      this.hinge['el' + s] = { ax: hE, rest: Math.acos(Math.min(1, dot(ua, fa))) }; this.hinge['kn' + s] = { ax: hK, rest: Math.atan2(dot(cross(th, sh), hK), dot(th, sh)) };
      const ft = B[ix['foot.' + s]].d; this.hinge['to' + s] = { ax: [1, 0, 0], rest: 0 };
      J('cl' + s, 'ball', ['clavicle.' + s], { w: 1.6, side: x }); J('sh' + s, 'ball', ['upperarm.' + s], { w: 0.35, side: x });
      J('el' + s, 'hinge', ['forearm.' + s], { w: 0.25, lo: 0, hi: 2.62, side: x }); J('ha' + s, 'ball', ['hand.' + s], { w: 0.5, side: x });
      J('hi' + s, 'ball', ['thigh.' + s], { w: 0.35, side: x }); J('kn' + s, 'hinge', ['shin.' + s], { w: 0.25, lo: 0, hi: 2.75, side: x });
      J('an' + s, 'ball', ['foot.' + s], { w: 0.5, side: x }); J('to' + s, 'hinge', ['toes.' + s], { w: 0.3, lo: -1.2, hi: 0.4, side: x });
      // hand frame: f along the fingers, n out of the palm, g across the palm towards the thumb
      const w = H('hand.' + s), i1 = H('finger2-1.' + s), i4 = H('finger5-1.' + s), f = norm(sub(mul(add(i1, i4), 0.5), w));
      let g = ortho(sub(i1, i4), f), n = cross(f, g); if (dot(n, [-x, -0.6, 0]) < 0) n = mul(n, -1);
      const fing = ['finger2-1.', 'finger3-1.', 'finger4-1.', 'finger5-1.'].map(k => H(k + s)), kn = mul(fing.reduce(add), 0.25);
      (this.hand = this.hand || {})[s] = { f, n, g, palm: add(sub(mul(add(w, mul(kn, 1.6)), 1 / 2.6), w), mul(n, 0.022)), grip: add(sub(add(mul(w, 0.22), mul(kn, 0.78)), w), mul(n, 0.042)), knuckle: sub(kn, w) };
      (this.foot = this.foot || {})[s] = { fwd: ortho([ft[0], 0, ft[2]], [0, 1, 0]) };
    }
    this.jix = {}; let k = 3; this.J.forEach((j, i) => { this.jix[j.name] = i; j.at = k; k += j.type === 'ball' ? 3 : 1; }); this.ND = k;
    // which degrees of freedom move each bone, and by how much
    this.chain = B.map((b, i) => { const c = []; for (let q = i; q >= 0; q = B[q].p) this.J.forEach((j, ji) => { const m = j.bones.indexOf(q); if (m >= 0) c.push([ji, q, 1 / j.bones.length]); }); return c; });
    // ---- fingers: g = 0 flat on a surface, 0.25 relaxed, 1 closed round a handle
    this._fing = {};
    for (const s of SIDES) for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) {
      const i = ix['finger' + f + '-' + k + '.' + s], h = this.hand[s], d = B[i].d, R = Math.PI / 180, e = { s, ax: norm(cross(d, h.n)) };
      if (f === 1) { e.ax = norm(cross(d, norm(add(h.n, mul(h.g, -0.7))))); const a = [0, 6, 24, 34][k]; e.curl = g => (g - 0.12) * a * R; if (k === 1) { e.ax2 = mul(h.f, dot(cross(h.f, h.g), h.n) > 0 ? 1 : -1); e.opp = g => clamp01((g - 0.1) / 0.5) * 42 * R; } }
      else { const sp = [0, 0, 0.92, 1, 1.05, 1.12][f], a = [0, 62, 78, 46][k], flat = [0, -14, -12, -6][k]; e.curl = g => (g < 0.25 ? flat * (1 - g / 0.25) + a * 0.12 * (g / 0.25) : a * (0.12 + 0.88 * (g - 0.25) / 0.75)) * sp * R; }
      this._fing[i] = e;
    }
    // ---- mass (Dempster), at segment middles
    const M = { hips: .142, spine05: .07, spine04: .07, spine03: .07, spine02: .072, spine01: .073, neck: .02, head: .061 };
    for (const s of SIDES) Object.assign(M, { ['upperarm.' + s]: .028, ['forearm.' + s]: .016, ['hand.' + s]: .006, ['thigh.' + s]: .1, ['shin.' + s]: .0465, ['foot.' + s]: .0145 });
    this.mass = Object.entries(M).map(([n, m]) => ({ i: ix[n], m, c: mul(B[ix[n]].v, 0.5) }));
    this._skin(); this._volumes();
  }

  // ---- state -------------------------------------------------------------------------------------------------
  rest() { const S = { root: this.B[0].h.slice(), j: {}, grip: { L: 0.25, R: 0.25 }, W: [], X: [] }; for (const j of this.J) S.j[j.name] = j.type === 'ball' ? ID.slice() : (this.hinge[j.name].rest); return S; }
  copy(S) { const R = { root: S.root.slice(), j: {}, grip: { ...S.grip }, W: [], X: [] }; for (const k in S.j) R.j[k] = Array.isArray(S.j[k]) ? S.j[k].slice() : S.j[k]; return R; }
  fk(S) {
    const { B, ix } = this, W = S.W, X = S.X;
    if (!this._loc) { this._loc = new Array(this.N).fill(null); this.J.forEach(j => j.bones.forEach(b => { this._loc[b] = j; })); }
    const cache = {};
    for (let i = 0; i < this.N; i++) {
      const b = B[i], j = this._loc[i]; let q = ID;
      if (j) { const v = S.j[j.name]; q = j.type === 'hinge' ? qa(this.hinge[j.name].ax, v - this.hinge[j.name].rest) : j.bones.length > 1 ? (cache[j.name] || (cache[j.name] = qpow(v, 1 / j.bones.length))) : v; }
      const fg = this._fing && this._fing[i]; if (fg) { const g = S.grip[fg.s]; let c = qa(fg.ax, fg.curl(g)); if (fg.ax2) c = qm(qa(fg.ax2, fg.opp(g)), c); W[i] = qm(W[b.p], c); X[i] = add(X[b.p], qv(W[b.p], b.off)); continue; }
      if (b.p < 0) { W[i] = q; X[i] = S.root; } else { W[i] = j ? qm(W[b.p], q) : W[b.p]; X[i] = add(X[b.p], qv(W[b.p], b.off)); }
    }
    return S;
  }
  pt(S, i, local) { return add(S.X[i], qv(S.W[i], local)); }
  tail(S, n) { const i = typeof n === 'string' ? this.ix[n] : n; return this.pt(S, i, this.B[i].v); }
  com(S, loads) {
    let c = [0, 0, 0], m = 0; for (const k of this.mass) { c = mad(c, this.pt(S, k.i, k.c), k.m); m += k.m; }
    for (const l of loads || []) { c = mad(c, this.pt(S, l.i, l.c), l.m); m += l.m; } return mul(c, 1 / m);
  }

  // ---- skin sample points, grouped into the regions people rest on -------------------------------------------
  _skin() {
    const { B, ix, model } = this, rn = [...B.map((_, i) => [[i, 1]])];
    for (const r of model.render) { const of = r.of, p = B[of].p; rn.push(r.k === 'half' ? [[p, 0.5], [of, 0.5]] : [[of, 1]]); }
    const pts = [], cell = new Map();
    for (const part of model.parts) {
      if (!['skin', 'shirt', 'shorts', 'shoes'].includes(part.name)) continue;
      for (let v = 0; v < part.n; v++) {
        if (part.cut && part.cut[v] / 10000 > part.hem) continue;
        const p = [part.P[v * 3], part.P[v * 3 + 1], part.P[v * 3 + 2]], w = new Map();
        for (let k = 0; k < 4; k++) { const q = part.sw[v * 4 + k] / 255; if (q > 0.01) for (const [b, f] of rn[part.si[v * 4 + k]]) w.set(b, (w.get(b) || 0) + q * f); }
        const e = [...w].sort((a, b) => b[1] - a[1]), name = B[e[0][0]].n; if (name.startsWith('finger') && !/-3/.test(name)) continue;
        const sz = name.startsWith('finger') ? 0.02 : /foot|toes|hand/.test(name) ? 0.03 : 0.055, key = name + [0, 1, 2].map(k => Math.round(p[k] / sz)).join();
        const nn = [part.nor[v * 4] / 127, part.nor[v * 4 + 1] / 127, part.nor[v * 4 + 2] / 127];
        const old = cell.get(key), s = { p, n: nn, b: e.map(x => x[0]), w: e.map(x => x[1]), i: e[0][0], name, part: part.name };
        if (!old) { cell.set(key, s); pts.push(s); }
      }
    }
    const H = n => B[ix[n]].h, hipY = H('thigh.L')[1], sm = this.samples = pts;
    for (const s of sm) { const t = s.w.reduce((a, b) => a + b, 0); s.w = s.w.map(x => x / t); s.l = s.b.map(b => sub(s.p, B[b].h)); }
    const R = this.regions = {}, reg = (n, f) => { R[n] = sm.filter(f); };
    const trunk = s => /^(hips|spine|clav)/.test(s.name), side = (s, x) => (x === 'L' ? s.p[0] > 0 : s.p[0] < 0);
    reg('upback', s => trunk(s) && s.p[1] > H('spine02')[1] - 0.02 && s.p[1] < H('neck')[1] - 0.05 && s.n[2] < -0.3);
    reg('midback', s => trunk(s) && s.p[1] > H('spine04')[1] && s.p[1] <= H('spine02')[1] && s.n[2] < -0.3);
    reg('pelvis', s => (trunk(s) || s.name.startsWith('thigh')) && s.p[1] > hipY - 0.13 && s.p[1] < hipY + 0.12 && s.n[2] < 0.1);
    reg('belly', s => trunk(s) && s.p[1] > hipY - 0.02 && s.p[1] < H('spine03')[1] && s.n[2] > 0.3);
    reg('chest', s => trunk(s) && s.p[1] >= H('spine03')[1] && s.n[2] > 0.3);
    reg('front', s => trunk(s) && s.n[2] > 0.3);
    reg('head', s => s.name === 'head'); reg('headback', s => s.name === 'head' && s.n[2] < 0); reg('face', s => s.name === 'head' && s.n[2] > 0);
    for (const x of SIDES) {
      reg('seat' + x, s => R.pelvis.includes(s) && side(s, x)); reg('hipside' + x, s => (trunk(s) || s.name === 'thigh.' + x) && side(s, x) && Math.abs(s.p[1] - hipY) < 0.12 && Math.abs(s.n[0]) > 0.5);
      reg('shoulder' + x, s => /^(clavicle|upperarm|spine01)/.test(s.name) && side(s, x) && s.p[1] > H('upperarm.L')[1] - 0.1);
      reg('thigh' + x, s => s.name === 'thigh.' + x); reg('knee' + x, s => (s.name === 'shin.' + x || s.name === 'thigh.' + x) && Math.abs(s.p[1] - H('shin.L')[1]) < 0.075 && s.n[2] > 0);
      reg('shin' + x, s => s.name === 'shin.' + x); reg('calf' + x, s => s.name === 'shin.' + x && s.n[2] < 0);
      reg('foot' + x, s => s.name === 'foot.' + x || s.name === 'toes.' + x); reg('toes' + x, s => s.name === 'toes.' + x); reg('heel' + x, s => s.name === 'foot.' + x && s.p[2] < H('foot.' + x)[2] + 0.01 && s.p[1] < 0.07);
      reg('fore' + x, s => s.name === 'forearm.' + x); reg('elbow' + x, s => /^(forearm|upperarm)/.test(s.name) && side(s, x) && len(sub(s.p, H('forearm.' + x))) < 0.075); reg('uarm' + x, s => s.name === 'upperarm.' + x);
      reg('hand' + x, s => s.name.startsWith('hand.' + x) || (s.name.startsWith('finger') && s.name.endsWith(x)));
    }
    // soles: heel, inner ball, outer ball, toe tip (bind pose)
    for (const x of SIDES) {
      const f = R['foot' + x].filter(s => s.p[1] < 0.02), z = f.map(s => s.p[2]), z0 = Math.min(...z), z1 = Math.max(...z), mx = f.reduce((a, s) => a + s.p[0], 0) / f.length, an = H('foot.' + x), to = H('toes.' + x), sg = x === 'L' ? 1 : -1;
      Object.assign(this.foot[x], { heel: sub([mx - sg * 0.006, 0, z0 + 0.03], an), ballI: sub([mx - sg * 0.035, 0, to[2] - 0.005], an), ballO: sub([mx + sg * 0.035, 0, to[2] - 0.015], an), tip: sub([mx, 0, z1 - 0.02], to), mid: sub([mx, 0, (z0 + z1) / 2], an), len: z1 - z0 });
    }
  }
  skinPt(S, s) { let x = 0, y = 0, z = 0; for (let k = 0; k < s.b.length; k++) { const p = this.pt(S, s.b[k], s.l[k]), w = s.w[k]; x += p[0] * w; y += p[1] * w; z += p[2] * w; } return [x, y, z]; }

  // ---- collision volumes: elliptical capsules fitted to the clothed skin --------------------------------------
  _volumes() {
    const { B, ix, samples } = this, pct = (a, q) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(q * (b.length - 1))] : 0; };
    const V = this.vol = {}, H = n => B[ix[n]].h, T = ['hips', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck', 'head'];
    const crotch = H('thigh.L')[1] - 0.05, limbs = s => /^(upperarm|forearm|hand|finger|thigh|shin|foot|toes)/.test(s.name);
    T.forEach((n, k) => {
      const lo = k ? H(n)[1] : crotch, hi = k + 1 < T.length ? H(T[k + 1])[1] : 9, i = ix[n];
      const q = samples.filter(s => !limbs(s) && s.p[1] >= lo - 0.02 && s.p[1] < hi + 0.02), xs = q.map(s => s.p[0]), zs = q.map(s => s.p[2]), x = pct(xs, 0.96), z0 = pct(zs, 0.04), z1 = pct(zs, 0.96);
      const top = n === 'head' ? pct(q.map(s => s.p[1]), 1) - 0.06 : hi, bot = n === 'head' ? lo + 0.05 : lo, zc = (z0 + z1) / 2;
      V[n] = { i, n, torso: true, a: sub([0, bot, zc], B[i].h), v: [0, top - bot, 0], rx: x, rz: (z1 - z0) / 2 };
    });
    V.hips.rx = Math.max(V.hips.rx, V.spine05.rx * 1.02);
    for (const s of SIDES) for (const n of ['upperarm', 'forearm', 'thigh', 'shin', 'hand', 'foot']) {
      const i = ix[n + '.' + s], b = B[i], q = samples.filter(k => k.i === i);
      const r = pct(q.map(k => { const d = sub(k.p, b.h), t = Math.max(0, Math.min(1, dot(d, b.v) / dot(b.v, b.v))); return len(sub(d, mul(b.v, t))); }), n === 'thigh' ? 0.5 : 0.6);
      V[n + '.' + s] = { i, n: n + '.' + s, a: [0, 0, 0], v: b.v, rx: r, rz: r };
    }
  }
  // how deep world point p (radius r) sits in volume V: null or { d, n (push direction, world) }
  inside(S, V, p, r) {
    const q = sub(qv(qi(S.W[V.i]), sub(p, S.X[V.i])), V.a), L2 = dot(V.v, V.v), t = Math.max(0, Math.min(1, dot(q, V.v) / L2)), e = sub(q, mul(V.v, t));
    const rx = V.rx + r, rz = V.rz + r, ry = Math.min(rx, rz), k = Math.hypot(e[0] / rx, e[1] / ry, e[2] / rz); if (k >= 1) return null;
    const g = k < 1e-4 ? [1, 0, 0] : [e[0] / (rx * rx), e[1] / (ry * ry), e[2] / (rz * rz)], gl = len(g), n = mul(g, 1 / gl);
    return { d: k < 1e-4 ? ry : (1 - k) * k / gl, n: qv(S.W[V.i], n) };
  }
  // point on the skin of a bone: u degrees round it (0 front, 90 its left, 180 back), t along it
  surface(S, name, u, t) {
    const V = this.vol[name], a = u * Math.PI / 180, B = S.W[V.i]; let ex, ez;
    if (V.torso) { ex = [1, 0, 0]; ez = [0, 0, 1]; } else { const d = norm(V.v); ez = ortho([0, 0, 1], d); ex = ortho([1, 0, 0], d); }
    const off = add(mul(ex, Math.sin(a) * V.rx), mul(ez, Math.cos(a) * V.rz)), n = norm(add(mul(ex, Math.sin(a) / V.rx), mul(ez, Math.cos(a) / V.rz)));
    const local = add(add(V.a, mul(V.v, t)), off); return { i: V.i, local, nl: n, p: add(S.X[V.i], qv(B, local)), n: qv(B, n) };
  }

  // ---- render bones (twist and half-way bones) ----------------------------------------------------------------
  renderBones(S, out) {
    const { B, model } = this; out = out || [];
    for (let i = 0; i < this.N; i++) { (out[i] = out[i] || {}).q = S.W[i]; out[i].p = S.X[i]; out[i].h = B[i].h; }
    let k = this.N;
    for (const r of model.render) {
      const i = r.of, b = B[i], o = out[k] = out[k] || {}; k++; const pw = S.W[b.p]; let q;
      if (r.k === 'half') q = slerp(pw, S.W[i], 0.5);
      else {
        const s = b.n.slice(-1), fore = b.n.startsWith('forearm'), rel = fore ? qm(qi(S.W[i]), S.W[this.ix['hand.' + s]]) : qm(qi(pw), S.W[i]);
        const [sw, tw] = swingTwist(rel, b.d); q = fore ? S.W[i] : qm(pw, qm(sw, slerp(ID, tw, 0.4))); if (fore) { out[i].q = qm(S.W[i], slerp(ID, tw, 0.65)); q = qm(S.W[i], slerp(ID, tw, 0.18)); }
      }
      o.q = q; o.p = S.X[i]; o.h = b.h;
    }
    return out;
  }
}
