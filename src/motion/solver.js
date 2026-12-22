// Whole-body solver: finds the joint angles that best satisfy everything that must be true at once -
// hands and feet where they belong, weight resting on the floor or bench, balance, joint ranges, nothing passing through anything.
// Damped Gauss-Newton on ~50 degrees of freedom with exact derivatives.
import { add, sub, mul, dot, cross, len, norm, qm, qi, qv, qexp, qlog, qn, clamp, mad, swingTwist, D2R, ID } from './math.js';
import { SIDES } from './rig.js';

export class Solver {
  constructor(rig) { this.rig = rig; this.n = rig.ND; this.A = new Float64Array(this.n * this.n); this.g = new Float64Array(this.n); this.row = new Float64Array(this.n); }
  // residual r (scalar) with derivative this.row
  _push(r, w) {
    const { A, g, row, n } = this, w2 = w * w; const nz = this._nz; let c = 0;
    for (let i = 0; i < n; i++) if (row[i]) nz[c++] = i;
    for (let a = 0; a < c; a++) { const i = nz[a], v = row[i] * w2; g[i] += v * r; for (let b = 0; b <= a; b++) A[i * n + nz[b]] += v * row[nz[b]]; }
    for (let a = 0; a < c; a++) row[nz[a]] = 0; this.cost += w2 * r * r;
  }
  // add k * d(dir . p)/dq for world point p fixed to bone i
  _pt(S, i, p, dir, k) {
    const row = this.row, J = this.rig.J; row[0] += dir[0] * k; row[1] += dir[1] * k; row[2] += dir[2] * k;
    for (const [ji, b, f] of this.rig.chain[i]) {
      const r = sub(p, S.X[b]), c = cross(r, dir), j = J[ji], q = k * f; // dir.(a x r) = a.(r x dir)
      if (j.type === 'ball') { row[j.at] += c[0] * q; row[j.at + 1] += c[1] * q; row[j.at + 2] += c[2] * q; } else row[j.at] += dot(this.ax[ji], c) * q;
    }
  }
  _dir(i, v, dir, k) { // d(dir . v)/dq for world direction v fixed to bone i
    const row = this.row, J = this.rig.J, c = cross(v, dir);
    for (const [ji, , f] of this.rig.chain[i]) { const j = J[ji], q = k * f; if (j.type === 'ball') { row[j.at] += c[0] * q; row[j.at + 1] += c[1] * q; row[j.at + 2] += c[2] * q; } else row[j.at] += dot(this.ax[ji], c) * q; }
  }

  /* problem: {
       prior: state, pw: prior weight, root:[wx,wy,wz] prior weights for the hip position,
       pts:   [{ i, l, to:[x,y,z], w:[wx,wy,wz] }]            a point of bone i must be at `to`
       rel:   [{ i, l, i2, l2, d:[x,y,z] world offset, w }]    point of i = point of i2 + d
       dirs:  [{ i, v, to, w }]                               a direction of bone i must point along `to`
       rdirs: [{ i, v, i2, v2, w }]                           ... along a direction of another bone
       rest:  [{ set, y, w }]                                 the lowest skin of a region must lie on height y
       boxes: [{ c, h, q }]  solid boxes; floor always solid; free: Set of bones allowed through the floor test
       com:   { poly:[[x,z]..], w, loads }                    balance
       hit:   [[probe, volume]...] | true                     body-against-body
     } */
  solve(S, P, iters = 40) {
    const { rig, n, A, g } = this; this._nz = this._nz || new Int32Array(n); let lam = 1e-3; rig.fk(S);
    const step = new Float64Array(n); let prev = Infinity, best = null;
    for (let it = 0; it < iters; it++) {
      A.fill(0); g.fill(0); this.cost = 0; this._assemble(S, P);
      if (this.cost > prev * 1.0001) lam = Math.min(lam * 4, 10); else lam = Math.max(lam * 0.6, 1e-5);
      if (!best || this.cost < best.c) best = { c: this.cost, S: rig.copy(S) };
      if (it > 6 && Math.abs(prev - this.cost) < 1e-7 * (1 + this.cost)) break; prev = this.cost;
      this._chol(lam, step); let mx = 0; for (let i = 3; i < n; i++) mx = Math.max(mx, Math.abs(step[i])); const sc = mx > 0.35 ? 0.35 / mx : 1;
      this._apply(S, step, sc); rig.fk(S);
    }
    if (best && best.c < this.cost) { S.root = best.S.root; S.j = best.S.j; rig.fk(S); }
    S.cost = Math.min(this.cost, best ? best.c : Infinity); return S;
  }
  _axes(S) { const { rig } = this; this.ax = rig.J.map(j => j.type === 'hinge' ? qv(S.W[rig.B[j.bones[0]].p], rig.hinge[j.name].ax) : null); }
  _assemble(S, P) {
    const { rig, row } = this, J = rig.J; this._axes(S); const E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    // stay near the intended pose
    const pw = P.pw == null ? 0.1 : P.pw, pr = P.prior;
    for (const j of J) {
      const w = pw * j.w * ((P.jw && P.jw[j.name]) || 1);
      if (j.type === 'hinge') { row[j.at] = 1; this._push(S.j[j.name] - pr.j[j.name], w); }
      else { const pb = rig.B[j.bones[0]].p, Wp = pb < 0 ? ID : S.W[pb], e = qlog(qm(S.j[j.name], qi(pr.j[j.name]))); const ew = qv(Wp, e); for (let k = 0; k < 3; k++) { row[j.at + k] = 1; this._push(ew[k], w); } }
    }
    const rw = P.root || [0.3, 0.3, 0.3]; for (let k = 0; k < 3; k++) if (rw[k]) { row[k] = 1; this._push(S.root[k] - pr.root[k], rw[k]); }
    for (const t of P.pts || []) { const p = rig.pt(S, t.i, t.l); for (let k = 0; k < 3; k++) if (t.w[k]) { this._pt(S, t.i, p, E[k], 1); this._push(p[k] - t.to[k], t.w[k]); } }
    for (const t of P.rel || []) { const p = rig.pt(S, t.i, t.l), q = rig.pt(S, t.i2, t.l2), d = t.dl ? qv(S.W[t.i2], t.dl) : t.d || [0, 0, 0]; for (let k = 0; k < 3; k++) { this._pt(S, t.i, p, E[k], 1); this._pt(S, t.i2, q, E[k], -1); this._push(p[k] - q[k] - d[k], t.w); } }
    for (const t of P.dirs || []) { const v = qv(S.W[t.i], t.v); for (let k = 0; k < 3; k++) { this._dir(t.i, v, E[k], 1); this._push(v[k] - t.to[k], t.w); } }
    for (const t of P.rdirs || []) { const v = qv(S.W[t.i], t.v), u = qv(S.W[t.i2], t.v2); for (let k = 0; k < 3; k++) { this._dir(t.i, v, E[k], 1); this._dir(t.i2, u, E[k], -1); this._push(v[k] - u[k], t.w); } }
    // solid floor and furniture
    const up = E[1], pos = this._sp || (this._sp = new Map()); pos.clear();
    for (const s of rig.samples) {
      const p = rig.skinPt(S, s); pos.set(s, p); const soft = /^(hand|finger|foot|toes)/.test(s.name) ? 0.004 : 0.012;
      if (p[1] < -soft) { this._pt(S, s.i, p, up, 1); this._push(p[1] + soft, 6); }
      if (P.boxes) for (const b of P.boxes) {
        const d = qv(b.qi, sub(p, b.c)); let m = 1e9, ax = -1, sg = 1; for (let k = 0; k < 3; k++) { const o = b.h[k] - soft - Math.abs(d[k]); if (o <= 0) { m = -1; break; } if (o < m && !(b.only != null && b.only !== k)) { m = o; ax = k; sg = d[k] >= 0 ? 1 : -1; } }
        if (m > 0 && ax >= 0) { const nl = [0, 0, 0]; nl[ax] = sg; const nw = qv(b.q, nl); this._pt(S, s.i, p, nw, 1); this._push(-m, 5); }
      }
    }
    // gravity: the parts that carry weight lie on their surface
    for (const r of P.rest || []) { let lo = null, y = 1e9; for (const s of r.set) { const v = pos.get(s)[1]; if (v < y) { y = v; lo = s; } } if (lo) { this._pt(S, lo.i, pos.get(lo), up, 1); this._push(y - (r.y - 0.006), r.w || 8); } }
    // balance: the centre of mass stays over the base of support
    if (P.com && P.com.poly.length) {
      const c = rig.com(S, P.com.loads), t = P.com.to || nearest(P.com.poly, [c[0], c[2]]);
      let M = 0; for (const m of rig.mass) M += m.m; for (const l of P.com.loads || []) M += l.m;
      for (const [k, e] of [[0, t[0] - c[0]], [2, t[1] - c[2]]]) if (Math.abs(e) > 1e-4) {
        for (const m of rig.mass) this._pt(S, m.i, rig.pt(S, m.i, m.c), E[k], m.m / M); for (const l of P.com.loads || []) this._pt(S, l.i, rig.pt(S, l.i, l.c), E[k], l.m / M);
        this._push(-e, P.com.w || 6);
      }
    }
    if (P.comY != null) { const c = rig.com(S); let M = 0; for (const m of rig.mass) M += m.m; for (const m of rig.mass) this._pt(S, m.i, rig.pt(S, m.i, m.c), up, m.m / M); this._push(c[1] - P.comY, 8); }
    // body against body
    if (P.hit !== false) for (const h of this.contacts(S, P.touch)) {
      if (h.d <= h.ok) continue; const m = add(h.p, mul(h.n, h.d));
      this._pt(S, h.i, h.p, h.n, 1); this._pt(S, h.j, m, h.n, -1); this._push(-(h.d - h.ok), 4);
    }
    // joint ranges
    for (const s of SIDES) this._limits(S, s);
  }
  _limits(S, s) {
    const { rig } = this, x = s === 'L' ? 1 : -1, ix = rig.ix, soft = (i, v, dir, e, w) => { this._dir(i, v, dir, 1); this._push(e, w); };
    // the thigh cannot go far behind the pelvis or across the body
    const Wh = S.W[ix.hips], t = qv(S.W[ix['thigh.' + s]], rig.B[ix['thigh.' + s]].d);
    const back = qv(Wh, [0, 0, -1]), b = dot(t, back), upw = dot(t, qv(Wh, [0, 1, 0])); if (b > 0.42 && upw < 0.5) soft(ix['thigh.' + s], t, back, b - 0.42, 1.2);
    // upper arm: not far behind the back
    const Wc = S.W[ix.spine01], u = qv(S.W[ix['upperarm.' + s]], rig.B[ix['upperarm.' + s]].d), bk = qv(Wc, [0, 0, -1]), a = dot(u, bk); if (a > 0.8) soft(ix['upperarm.' + s], u, bk, a - 0.8, 1.5);
  }
  // list of limb-against-body overlaps { i, j, p, d, n, ok }
  contacts(S, touch) {
    const { rig } = this, ix = rig.ix, V = rig.vol, out = [], T = this._T || (this._T = ['hips', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck', 'head'].map(n => V[n]));
    const test = (i, p, r, vs, ok, tag) => { for (const v of vs) { const h = rig.inside(S, v, p, r); if (h) out.push({ i, j: v.i, p, d: h.d, n: h.n, ok: ok || 0, tag }); } };
    const on = (a, b, t) => add(a, mul(sub(b, a), t));
    for (const s of SIDES) {
      const o = s === 'L' ? 'R' : 'L', fi = ix['forearm.' + s], hi = ix['hand.' + s], el = S.X[fi], wr = S.X[hi], kn = rig.pt(S, hi, rig.hand[s].knuckle), tip = rig.tail(S, 'finger3-3.' + s), r = V['forearm.' + s].rx, tk = touch && touch['h' + s] ? 0.03 : 0.004;
      const legs = [V['thigh.L'], V['thigh.R'], V['shin.L'], V['shin.R']];
      test(fi, on(el, wr, 0.12), r * 0.9, T.slice(0, 6), 0.012, 'elbow' + s); for (const t of [0.4, 0.7, 0.95]) test(fi, on(el, wr, t), r * 0.85, T, 0.01, 'forearm' + s);
      test(hi, on(wr, kn, 0.5), 0.02, T, tk, 'hand' + s); test(hi, kn, 0.014, T, tk, 'hand' + s); test(ix['finger3-3.' + s], tip, 0.006, T, tk, 'fingers' + s);
      for (const t of [0.35, 0.7]) test(fi, on(el, wr, t), r * 0.8, legs, 0.012, 'forearm' + s); test(hi, on(wr, kn, 0.6), 0.016, legs, tk, 'hand' + s);
      if (s === 'L') { const oe = V['forearm.' + o], oh = V['hand.' + o]; for (const t of [0.3, 0.6, 0.95]) test(fi, on(el, wr, t), r * 0.7, [oe], 0.012, 'forearms'); if (!(touch && touch.hands)) test(hi, on(wr, kn, 0.6), 0.012, [oh, oe], 0.012, 'hands'); }
      const sh = ix['shin.' + s], K = S.X[sh], an = S.X[ix['foot.' + s]], rs = V['shin.' + s].rx, lt = touch && touch['f' + s] ? 0.04 : 0.012;
      test(sh, K, 0.05, [V.spine04, V.spine03, V.spine02, V.spine01, V.head], 0.03, 'knee' + s);
      if (s === 'L') { for (const t of [0.05, 0.35, 0.65, 0.9]) test(sh, on(K, an, t), rs * (1 - 0.35 * t), [V['shin.R'], V['thigh.R']], lt + 0.01, 'shins'); for (const t of [0.55, 0.8]) test(ix['thigh.L'], on(S.X[ix['thigh.L']], K, t), V['thigh.L'].rx * 0.8, [V['thigh.R']], 0.03, 'thighs'); test(ix['foot.L'], rig.pt(S, ix['foot.L'], mul(rig.foot.L.mid, 0.7)), 0.03, [V['shin.R'], V['foot.R'], V['thigh.R']], lt, 'feet'); }
      else test(ix['foot.R'], rig.pt(S, ix['foot.R'], mul(rig.foot.R.mid, 0.7)), 0.03, [V['shin.L'], V['thigh.L']], lt, 'feet');
    }
    return out;
  }
  _chol(lam, x) {
    const { A, g, n } = this, L = this._L || (this._L = new Float64Array(n * n));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i * n + j]; if (i === j) s += lam + 1e-4 * s; for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-10)) : s / L[j * n + j];
    }
    for (let i = 0; i < n; i++) { let s = -g[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * x[k]; x[i] = s / L[i * n + i]; }
    for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  }
  _apply(S, d, sc) {
    const { rig } = this; for (let k = 0; k < 3; k++) S.root[k] += clamp(d[k] * sc, -0.12, 0.12);
    for (const j of rig.J) {
      if (j.type === 'hinge') { S.j[j.name] = clamp(S.j[j.name] + d[j.at] * sc, j.lo, j.hi); continue; }
      const pb = rig.B[j.bones[0]].p, r = [d[j.at] * sc, d[j.at + 1] * sc, d[j.at + 2] * sc], loc = pb < 0 ? r : qv(qi(S.W[pb]), r);
      let q = qn(qm(qexp(loc), S.j[j.name])); q = limitBall(rig, j, q); S.j[j.name] = q;
    }
  }
}
// ranges for ball joints, as rotation from neutral split into swing and twist about the bone
const LIM = { lum: [32, 14], tho: [46, 42], neck: [62, 62], cl: [26, 12], ha: [78, 86], an: [58, 22] };
export function limitBall(rig, j, q) {
  const key = j.name.replace(/[LR]$/, ''), L = LIM[key]; if (!L) return q; const b = rig.B[j.bones[0]], s = j.name.slice(-1);
  const ax = key === 'ha' ? rig.B[b.p].d : key === 'an' ? [0, 1, 0] : key === 'cl' ? b.d : [0, 1, 0]; const [sw, tw] = swingTwist(q, ax);
  const cut = (r, m) => { const v = qlog(r), l = len(v); return l > m * D2R ? qexp(mul(v, m * D2R / l)) : r; }; return qn(qm(cut(sw, L[0]), cut(tw, L[1])));
}
// closest point of a convex polygon (given as unordered points) to p; p itself when inside
export function hull(pts) {
  const p = pts.map(a => [a[0], a[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p; const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const h = []; for (const q of p) { while (h.length > 1 && c(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } const u = []; for (const q of p.reverse()) { while (u.length > 1 && c(u[u.length - 2], u[u.length - 1], q) <= 0) u.pop(); u.push(q); }
  h.pop(); u.pop(); return h.concat(u);
}
export function nearest(poly, p) {
  const h = poly; let inside = h.length > 2, best = null, bd = 1e9;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], d = [b[0] - a[0], b[1] - a[1]], q = [p[0] - a[0], p[1] - a[1]]; if (d[0] * q[1] - d[1] * q[0] < 0) inside = false;
    const t = clamp((q[0] * d[0] + q[1] * d[1]) / (d[0] * d[0] + d[1] * d[1] || 1), 0, 1), c = [a[0] + d[0] * t, a[1] + d[1] * t], e = Math.hypot(p[0] - c[0], p[1] - c[1]); if (e < bd) { bd = e; best = c; }
  }
  return inside ? p : best;
}
export const inset = (poly, m) => { const c = poly.reduce((a, b) => [a[0] + b[0] / poly.length, a[1] + b[1] / poly.length], [0, 0]); return poly.map(p => { const d = [p[0] - c[0], p[1] - c[1]], l = Math.hypot(...d); const k = l > 1e-6 ? Math.max(0, 1 - m / l) : 0; return [c[0] + d[0] * k, c[1] + d[1] * k]; }); };
