// Turns an exercise written as a few key positions into a full movement.
// Each key position is solved as a whole body (contacts, gravity, balance, joint ranges, collisions); the frames between
// follow minimum-jerk timing - how people actually move - and are solved again, so planted hands and feet never slip.
import { add, sub, mul, dot, cross, len, norm, qm, qi, qv, qa, qn, slerp, mix, clamp, ortho, frame, mad, smooth, D2R, ID, qexp, qlog } from './math.js';
import { SIDES } from './rig.js';
import { Solver, hull, nearest, inset } from './solver.js';

const sgn = s => s === 'L' ? 1 : -1;
// direction from side-view angle (0 down, 90 forward, 180 up, -90 back) and degrees away from the midline
export const dir = (a, s) => { const g = a[0] * D2R, l = (a[1] || 0) * D2R; return [sgn(s) * Math.sin(l), -Math.cos(g) * Math.cos(l), Math.sin(g) * Math.cos(l)]; };
const NAMED = { down: [0, -1, 0], up: [0, 1, 0], fwd: [0, 0, 1], back: [0, 0, -1], in: [-1, 0, 0], out: [1, 0, 0] };
export const vec = (v, s) => { if (typeof v === 'string') v = NAMED[v]; return norm([v[0] * sgn(s), v[1], v[2]]); };
const rx = d => qa([1, 0, 0], d * D2R), ry = d => qa([0, 1, 0], d * D2R), rz = d => qa([0, 0, 1], d * D2R);
export const torso = t => qm(qm(qm(ry(t[2] || 0), rz(-(t[1] || 0))), rx(t[0] || 0)), ry(t[3] || 0));
const mj = t => t * t * t * (10 - 15 * t + 6 * t * t);
const EASE = { mj, lin: t => t, sine: t => 0.5 - 0.5 * Math.cos(Math.PI * t), fast: t => mj(1 - Math.pow(1 - t, 1.4)), drop: t => Math.pow(t, 1.8) };

const HIPOFF = [0, 0.001, 0.053];  // from the root bone to the middle of the hip joints
const pelToRoot = (p, q) => sub(p, qv(q, HIPOFF));

export class Motion {
  constructor(rig) { this.rig = rig; this.solver = new Solver(rig); }

  // ---- a first guess for the whole body from the written pose ----
  guess(P) {
    const { rig } = this, S = rig.rest(), ix = rig.ix, B = rig.B, H = torso(P.tor || [0]), sp = v3(P.sp), nk = v3(P.nk);
    S.j.hips = H; const bend = (f, l, t) => qm(qm(rx(f), rz(-l)), ry(t)); S.j.lum = bend(sp[0] * 0.42, sp[1] * 0.45, sp[2] * 0.16); S.j.tho = bend(sp[0] * 0.58, sp[1] * 0.55, sp[2] * 0.84); S.j.neck = bend(nk[0], nk[1], nk[2]);
    const feetY = s => { const l = this._leg(P, s); return l.ft ? l.ft[1] : 0; };
    S.root = pelToRoot(P.pel || [0, 0.95, 0], H); rig.fk(S);
    for (const s of SIDES) { this._setLeg(S, s, this._leg(P, s), P); this._setArm(S, s, this._arm(P, s), P); }
    rig.fk(S);
    if (!P.pel) { // stand on whatever the legs reach
      let lo = 1e9; for (const s of SIDES) { const i = ix['foot.' + s]; for (const k of ['heel', 'ballI', 'tip']) lo = Math.min(lo, rig.pt(S, k === 'tip' ? ix['toes.' + s] : i, rig.foot[s][k])[1] - feetY(s)); }
      S.root[1] -= lo; rig.fk(S);
    }
    return S;
  }
  _leg(P, s) { return P['l' + s] || P.legs || { t: [0, 3], s: [0, 3] }; }
  _arm(P, s) { return P['a' + s] || P.arms || { u: [2, 9], f: [14, 5], n: 'in' }; }
  _bone(S, name, W) { const { rig } = this, i = rig.ix[name], p = rig.B[i].p; S.W[i] = W; return qm(qi(S.W[p]), W); }
  _two(a, b, l1, l2, pole) { // two-bone reach: directions of both bones
    const v = sub(b, a), d = clamp(len(v), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.0005), u = norm(v), c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), w = ortho(pole, u), t = add(mul(u, c), mul(w, Math.sqrt(1 - c * c)));
    return [t, norm(sub(mul(u, d), mul(t, l1)))];
  }
  _setLeg(S, s, L, P) {
    const { rig } = this, ix = rig.ix, B = rig.B, tb = B[ix['thigh.' + s]], sb = B[ix['shin.' + s]], Wh = S.j.hips, hip = add(S.root, qv(Wh, tb.off)); let t, k, pole;
    const yaw = (L.ft && L.ft[3] != null ? L.ft[3] : 8) * sgn(s) * D2R, tyaw = (P.tor && P.tor[2] || 0) * D2R, FT = L.ft && footTarget(L.ft, s, P);
    const defPole = L.kd ? vec(L.kd, s) : L.ft ? [Math.sin(yaw + tyaw), 0.15, Math.cos(yaw + tyaw)] : qv(Wh, norm([sgn(s) * Math.tan((L.out == null ? 6 : L.out) * D2R), 0.05, 1]));
    if (FT) { const an = add(FT.p, [0, (L.mode === 'ball' ? 0.17 : 0.089), 0]); [t, k] = this._two(hip, L.mode === 'ball' ? sub(an, mul(FT.f, 0.06)) : an, tb.len, sb.len, defPole); }
    else if (L.kn) { const kp = [L.kn[0] * sgn(s), L.kn[1] + 0.06, L.kn[2]]; t = norm(sub(kp, hip)); k = L.c ? qv(Wh, dir(L.s || [-90, 0], s)) : dir(L.s || [-90, 0], s); }
    else { t = dir(L.t || [0, 3], s); k = dir(L.s || L.t || [0, 3], s); if (L.c) { t = qv(Wh, t); k = qv(Wh, k); } }
    const kr = rig.hinge['kn' + s], bend = Math.acos(clamp(dot(t, k), -1, 1)); let h = bend > 0.12 ? norm(cross(t, k)) : null; const po = (L.out == null ? 6 : L.out) * D2R * sgn(s), ph = FT || L.kd || L.kn ? norm(cross(t, mul(defPole, -1))) : ortho(qv(Wh, [Math.cos(po), 0, -Math.sin(po)]), t); if (!h || (dot(h, ph) < -0.2 && bend < 0.5)) h = ph;
    const Wt = qm(frame(t, h), qi(frame(tb.d, kr.ax))); S.j['hi' + s] = this._bone(S, 'thigh.' + s, Wt); S.j['kn' + s] = clamp(dot(cross(t, k), h) < 0 ? 0 : bend, 0, 2.7);
    const Ws = qm(Wt, qa(kr.ax, S.j['kn' + s] - kr.rest)); S.W[ix['shin.' + s]] = Ws;
    if (FT && L.mode !== 'ball') { S.j['an' + s] = this._bone(S, 'foot.' + s, footWorld(rig, s, FT)); }
    else S.j['an' + s] = qa([1, 0, 0], -((L.an || 0) - 6) * D2R);
    if (L.mode === 'ball' && L.an != null) S.j['an' + s] = qa([1, 0, 0], -(L.an - 6) * D2R);
    S.j['to' + s] = L.toe != null ? -L.toe * D2R : L.mode === 'ball' ? -0.6 : 0;
    if (L.mode === 'ball' && L.an == null) S.j['an' + s] = qa([1, 0, 0], 0.15);
  }
  _setArm(S, s, A, P) {
    const { rig } = this, ix = rig.ix, B = rig.B, x = sgn(s), ub = B[ix['upperarm.' + s]], fb = B[ix['forearm.' + s]], cb = B[ix['clavicle.' + s]]; rig.fk(S);
    const Wc = S.W[ix.spine01]; let u, f, pole; const rel = v => A.c ? qv(Wc, v) : v;
    // shoulder girdle: rises and turns up as the arm goes overhead
    const G = this._handGoal(S, s, A, P); let sh = S.X[ix['upperarm.' + s]];
    pole = A.el ? vec(A.el, s) : qv(Wc, norm([x * 0.55, -0.55, -0.6])); if (A.el && A.c) pole = qv(Wc, pole);
    if (G) { const wr = G.wr || G.p; [u, f] = this._two(sh, wr, ub.len, fb.len, pole); } else { u = rel(dir(A.u || [2, 9], s)); f = rel(dir(A.f || A.u || [14, 5], s)); }
    const cl = A.cl || [0, 0], up = clamp((dot(u, qv(Wc, [0, 1, 0])) + 0.25) / 1.25, 0, 1), fw = clamp(dot(u, qv(Wc, [0, 0, 1])), -1, 1);
    S.j['cl' + s] = qm(rz(x * (up * 20 + cl[0])), ry(-x * (fw * 8 * (1 - up) + cl[1]))); rig.fk(S);
    if (G) { sh = S.X[ix['upperarm.' + s]]; [u, f] = this._two(sh, G.wr || G.p, ub.len, fb.len, pole); }
    const er = rig.hinge['el' + s], bend = Math.acos(clamp(dot(u, f), -1, 1)); let h = bend > 0.1 ? norm(cross(u, f)) : norm(cross(u, mul(pole, -1)));
    const Wu = qm(frame(u, h), qi(frame(ub.d, er.ax))); S.j['sh' + s] = this._bone(S, 'upperarm.' + s, Wu); S.j['el' + s] = bend; S.W[ix['forearm.' + s]] = qm(Wu, qa(er.ax, bend - er.rest));
    let n = G ? G.n : A.n ? rel(vec(A.n, s)) : null; const hf = G && G.f ? G.f : A.hf ? rel(vec(A.hf, s)) : f; const hd = rig.hand[s];
    if (n) { S.j['ha' + s] = this._bone(S, 'hand.' + s, qm(frame(hf, n), qi(frame(hd.f, hd.n)))); } else S.j['ha' + s] = ID.slice();
    const q = require180(rig, s, S.j['ha' + s]); if (q) S.j['ha' + s] = q;
    S.grip[s] = A.gr != null ? A.gr : G && G.flat ? 0.0 : G && G.hold ? 0.9 : 0.25; rig.fk(S);
  }
  // where a hand should go: { p, n (palm faces), f (fingers point), i2 (bone it follows) }
  _handGoal(S, s, A, P) {
    const { rig } = this, hd = rig.hand[s]; if (!A.to && !A.at && !A.on) return null; const G = { n: A.n && vec(A.n, s), f: A.hf && vec(A.hf, s), hold: !A.flat && !!A.to, flat: A.flat || !!A.on, l: A.flat || A.on || A.palm ? hd.palm : hd.grip };
    if (A.to) { const o = P.org || [0, 0, 0]; G.p = add([A.to[0] * sgn(s), A.to[1], A.to[2]], o); }
    else {
      let name = A.on ? A.on[0] : A.at; const own = name.endsWith('.o') ? name.slice(0, -1) + (s === 'L' ? 'R' : 'L') : name.endsWith('.s') ? name.slice(0, -1) + s : name; G.i2 = rig.ix[own]; const W = S.W[G.i2], out = own.endsWith('.L') ? 1 : own.endsWith('.R') ? -1 : sgn(s);
      if (A.on) { const q = rig.surface(S, own, A.on[1] * out, A.on[2]); G.l2 = add(q.local, mul(q.nl, 0.004)); G.n2 = mul(q.nl, -1); G.p = add(q.p, mul(q.n, 0.004)); G.n = mul(q.n, -1); if (A.hf) { G.f2 = vec(A.hf, s); G.f = qv(W, G.f2); } }
      else { G.l2 = [A.p[0] * out, A.p[1], A.p[2]]; G.p = add(S.X[G.i2], qv(W, G.l2)); if (A.n) { G.n2 = vec(A.n, s); G.n = qv(W, G.n2); } if (A.hf) { G.f2 = vec(A.hf, s); G.f = qv(W, G.f2); } G.hold = !!A.hold; }
    }
    const f = G.f || norm(sub(G.p, S.X[rig.ix['upperarm.' + s]])); G.wr = sub(G.p, mul(f, G.flat ? 0.085 : 0.075)); if (G.n) G.wr = add(G.wr, mul(G.n, G.flat ? 0 : -0.03)); return G;
  }

  // ---- everything that must hold for one key position ----
  problem(P, S, ex, w = { }) {
    const { rig } = this, ix = rig.ix, pr = { prior: rig.copy(S), pw: P.pw || 0.2, pts: [], dirs: [], rel: [], rdirs: [], rest: [], root: P.pel ? (P.rw || [1.2, 1.2, 1.2]) : [0.3, 0.02, 0.3], touch: {}, boxes: ex._boxes, jw: P.jw }, poly = [], loads = [];
    for (const s of SIDES) {
      const L = this._leg(P, s), A = this._arm(P, s), wl = w['l' + s] == null ? 1 : w['l' + s], wa = w['a' + s] == null ? 1 : w['a' + s];
      if (L.ft && wl > 0) {
        const F = footTarget(L.ft, s, P), Wf = footWorld(rig, s, F), i = ix['foot.' + s], t = ix['toes.' + s], fo = rig.foot[s], an = add(F.p, qv(F.up ? F.W : ID, [0, 0.0889, 0]));
        const at = l => add(an, qv(Wf, l)), W = [10 * wl, 10 * wl, 10 * wl];
        if (L.mode === 'heel') pr.pts.push({ i, l: fo.heel, to: at(fo.heel), w: W });
        else if (L.mode === 'ball') { for (const k of ['ballI', 'ballO']) pr.pts.push({ i, l: fo[k], to: at(fo[k]), w: W }); const tp = add(at([0, 0, 0]), qv(Wf, add(sub(rig.B[t].h, rig.B[i].h), fo.tip))); pr.pts.push({ i: t, l: fo.tip, to: [tp[0], F.p[1], tp[2]], w: [2 * wl, 8 * wl, 2 * wl] }); }
        else { for (const k of ['heel', 'ballI', 'ballO']) pr.pts.push({ i, l: fo[k], to: at(fo[k]), w: W }); }
        if (F.p[1] < 0.6 && !L.nob) for (const k of L.mode === 'heel' ? ['heel'] : L.mode === 'ball' ? ['ballI', 'ballO'] : ['heel', 'ballI', 'ballO']) { const q = at(fo[k]); if (wl > 0.5) poly.push([q[0], q[2]]); }
        if (L.mode === 'ball' && wl > 0.5) { const q = add(an, qv(Wf, [0, 0, 0.2])); poly.push([q[0], q[2]]); }
      }
      if (L.kn && wl > 0) {
        const o = P.org || [0, 0, 0], k = [L.kn[0] * sgn(s) + o[0], L.kn[1], L.kn[2] + o[2]]; pr.rest.push({ set: rig.regions['knee' + s], y: k[1], w: 9 * wl }); pr.pts.push({ i: ix['shin.' + s], l: [0, 0, 0], to: k, w: [8 * wl, 0, 8 * wl] });
        if (L.mode === 'ball') { pr.rest.push({ set: rig.regions['toes' + s], y: k[1], w: 7 * wl }); } else if (L.mode !== 'free') pr.rest.push({ set: rig.regions['foot' + s], y: k[1], w: 7 * wl });
        if (wl > 0.5) { poly.push([k[0], k[2] + 0.02]); const an = S.X[ix['foot.' + s]]; poly.push([an[0], an[2]]); }
      }
      if (L.on || L.at) { // a foot placed on the other leg
        const nm = (L.on ? L.on[0] : L.at).replace(/\.o$/, '.' + (s === 'L' ? 'R' : 'L')); pr.touch['f' + s] = 1; const i2 = ix[nm], q = L.on ? rig.surface(S, nm, L.on[1] * (nm.endsWith('L') ? 1 : -1), L.on[2]) : null;
        pr.rel.push({ i: ix['foot.' + s], l: L.pt === 'ankle' ? [0, 0, 0] : L.pt === 'sole' ? rig.foot[s].mid : [0, -0.02, 0.0], i2, l2: q ? add(q.local, mul(q.nl, L.gap == null ? 0.045 : L.gap)) : [L.p[0] * (nm.endsWith('L') ? 1 : -1), L.p[1], L.p[2]], w: 7 * wl });
      }
      const G = this._handGoal(S, s, A, P);
      if (G && wa > 0) {
        const i = ix['hand.' + s], hd = rig.hand[s], nw = (A.nw == null ? (G.flat ? 1.6 : 0.8) : A.nw) * wa, k = (A.w || 9) * wa;
        if (G.i2 == null) { pr.pts.push({ i, l: G.l, to: G.p, w: [k, k, k] }); if (G.n) pr.dirs.push({ i, v: hd.n, to: G.n, w: nw }); if (G.f) pr.dirs.push({ i, v: hd.f, to: G.f, w: nw * 0.6 }); if (A.flat && G.n && G.n[1] < -0.8 && !A.nob && wa > 0.5) { poly.push([G.p[0], G.p[2]]); poly.push([G.p[0], G.p[2] + 0.05]); } }
        else { pr.touch['h' + s] = 1; pr.rel.push({ i, l: G.l, i2: G.i2, l2: G.l2, w: k }); if (G.n2) pr.rdirs.push({ i, v: hd.n, i2: G.i2, v2: G.n2, w: nw }); if (G.f2) pr.rdirs.push({ i, v: hd.f, i2: G.i2, v2: G.f2, w: nw * 0.5 }); }
      } else if (A.n && !A.c && wa > 0) pr.dirs.push({ i: ix['hand.' + s], v: rig.hand[s].n, to: vec(A.n, s), w: 0.25 * wa });
      if (A.fore != null && wa > 0) { pr.rest.push({ set: rig.regions['elbow' + s], y: A.fore, w: 8 * wa }, { set: rig.regions['hand' + s], y: A.fore, w: 5 * wa }); if (A.ep) { const o = P.org || [0, 0, 0], e = [A.ep[0] * sgn(s) + o[0], 0, A.ep[1] + o[2]]; pr.pts.push({ i: ix['forearm.' + s], l: [0, 0, 0], to: e, w: [8 * wa, 0, 8 * wa] }); if (wa > 0.5) { poly.push([e[0], e[2]]); const h = S.X[ix['hand.' + s]]; poly.push([h[0], h[2]]); } } }
      const m = (ex.load || {})[s]; if (m) loads.push({ i: ix['hand.' + s], l: 0, c: rig.hand[s].grip, m });
    }
    if (P.hands || ex.hands) { pr.touch.hands = 1; const c = P.hands || ex.hands; if (c.gap) { pr.rel.push({ i: ix['hand.L'], l: rig.hand.L[c.pt || 'grip'], i2: ix['hand.R'], l2: rig.hand.R[c.pt || 'grip'], d: qv(S.W[ix.spine01], c.gap), w: 7 }); } }
    const rest = P.rest || ex.rest || {}; for (const k in rest) { const v = w.rest && w.rest[k] != null ? w.rest[k] : 1; if (v > 0) pr.rest.push({ set: rig.regions[k], y: rest[k], w: 8 * v }); }
    const bal = P.bal != null ? P.bal : ex.bal; if (bal !== false && !Object.keys(rest).length && poly.length > 1) pr.com = { poly: inset(hull(poly), 0.025), w: 5, loads };
    if (ex.hit === false || P.hit === false) pr.hit = false; return pr;
  }
  solveKey(P, ex, from) {
    const { rig } = this; let S = this.guess(P);
    for (let r = 0; r < 3; r++) { const pr = this.problem(P, S, ex); const G = this.guess(P); if (r) { pr.prior = G; } S = this.solver.solve(S, pr, r ? 40 : 60); }
    return S;
  }
  bodyOf(ex) { // solid furniture
    ex._boxes = []; for (const p of ex.props || []) { const o = PROP_BOX[p.k]; if (!o) continue; for (const b of o(p)) { const q = qm(ry(p.yaw || 0), rx(b.rx || 0)); ex._boxes.push({ c: add(p.at || [0, 0, 0], qv(ry(p.yaw || 0), b.c)), h: b.h, q, qi: qi(q), only: b.only }); } } return ex;
  }

  // the foot that stays on the floor while the other one steps must not slide: move the whole key position so it lands where it already stood
  plant(keys, ex) {
    const A = keys.find(k => this._leg(k, 'L').ft && this._leg(k, 'R').ft) || keys[0], a = { L: this._leg(A, 'L').ft, R: this._leg(A, 'R').ft }; if (!a.L || !a.R || ex.walk || ex.spline || (ex.props || []).some(p => p.at && p.k !== 'mat')) return keys;
    return keys.map((B, i) => {
      if (B === A || SIDES.some(s => { const m = this._arm(B, s); return m.to && m.flat; })) return B; const b = { L: this._leg(B, 'L'), R: this._leg(B, 'R') }; if (b.L.kn || b.R.kn) return B; const D = s => b[s].ft ? [(a[s][0] - b[s].ft[0]) * sgn(s), 0, a[s][2] - b[s].ft[2]] : null, dl = D('L'), dr = D('R'), m = d => d ? Math.hypot(d[0], d[2]) : 9;
      const st = m(dl) < m(dr) ? 'L' : 'R', d = st === 'L' ? dl : dr, o = m(st === 'L' ? dr : dl); if (!d || m(d) < 0.004 || m(d) > (ex.hold ? 0.7 : 0.2) || o < m(d) + 0.12 || B.hop || B.jump) return B;
      const mv = (v, s) => [v[0] + d[0] * sgn(s), v[1], v[2] + d[2], ...v.slice(3)], C = { ...B, legs: undefined, arms: undefined }; if (B.pel) C.pel = [B.pel[0] + d[0], B.pel[1], B.pel[2] + d[2]];
      for (const s of SIDES) { const L = { ...b[s] }, H = { ...this._arm(B, s) }; if (L.ft) L.ft = mv(L.ft, s); if (H.to) H.to = mv(H.to, s); C['l' + s] = L; C['a' + s] = H; } return C;
    });
  }

  // ---- the whole movement: { t:[...], S:[...], cycle, marks } ----
  bake(ex, fps = 14) {
    this.bodyOf(ex); const { rig } = this, keys = this.plant(ex.keys.map(k => normKey(k, ex)), ex), n = keys.length; const KS = keys.map(k => this.solveKey(k, ex));
    const T = [], F = []; let t = 0;
    for (let i = 0; i < n; i++) {
      const A = keys[i], B = keys[(i + 1) % n], SA = KS[i], SB = KS[(i + 1) % n]; T.push(t); F.push(SA); if (A.h) { t += A.h; T.push(t); F.push(SA); }
      if (n === 1) { t = Math.max(t, 4); break; } if (ex.hold && i === n - 1) { F.push(SA); T.push(t); return { t: T, S: F, cycle: t, keys: KS, P: keys, hold: t - (A.h || 0) }; }
      const d = B.t || 1.2, m = Math.max(3, Math.min(ex.fps ? Math.round(d * ex.fps) : 18, Math.round(d * fps) + (B.hop ? 4 : 0))), ease = EASE[B.ease || 'mj']; const ca = rig.com(SA), cb = rig.com(SB); let prev = SA;
      for (let k = 1; k < m; k++) {
        const u = k / m, e = ease(u), S = ex.spline ? this.through(KS[(i + n - 1) % n], SA, SB, KS[(i + 2) % n], e) : this.between(SA, SB, e, u); const P = this.blendKey(A, B, e, u, ex, ex.spline && [keys[(i + n - 1) % n], keys[(i + 2) % n]]); if (B.up) S.root[1] += B.up * Math.sin(Math.PI * u); if (B.bow || A.bow) for (const s of SIDES) { const q = P.P['a' + s], b = B.bow || A.bow; if (q && q.to) q.to = q.to.map((x, k) => x + b[k] * Math.sin(Math.PI * u)); } rig.fk(S);
        const pr = this.problem(P.P, S, ex, P.w); pr.prior = rig.copy(S); pr.pw = 0.5; pr.root = [1.5, B.up ? 4 : 0.6, 1.5];
        if (B.hop) this._hop(S, A, B, ca, cb, d, u, pr, P, ex);
        else if (B.jump) { // in the air: the centre of mass follows a true ballistic arc
          pr.pts = []; pr.dirs = []; pr.rest = []; pr.com = null; const y = ca[1] + (cb[1] - ca[1]) * u + 4.905 * d * d * u * (1 - u), c = rig.com(S); S.root[1] += y - c[1]; const q = [ca[0] + (cb[0] - ca[0]) * u, ca[2] + (cb[2] - ca[2]) * u]; S.root[0] += q[0] - c[0]; S.root[2] += q[1] - c[2]; pr.prior = rig.copy(S); pr.root = [6, 6, 6];
        }
        const R = this.solver.solve(S, pr, 14); T.push(t + d * u); F.push(R); prev = R;
      }
      t += d;
    }
    T.push(t); F.push(KS[0]); return { t: T, S: F, cycle: t, keys: KS, P: keys };
  }
  // a small jump: push off with the feet still planted, true free flight, then land and absorb
  _hop(S, A, B, ca, cb, d, u, pr, P, ex) {
    const { rig } = this, g = 9.81, tf = Math.min(Math.sqrt(8 * B.hop / g), d * 0.72), h = g * tf * tf / 8, ta = (d - tf) / 2, t = u * d, yT = Math.max(ca[1], cb[1]) + 0.015, v = g * tf / 2;
    const push = (y0, x) => { const q = x / ta; return y0 * (2 * q ** 3 - 3 * q * q + 1) + yT * (3 * q * q - 2 * q ** 3) + v * ta * (q ** 3 - q * q); }; // starts still, leaves at take-off speed
    const air = t > ta && t < d - ta, y = air ? yT + v * (t - ta) - g / 2 * (t - ta) ** 2 : t <= ta ? push(ca[1], t) : push(cb[1], d - t), K = t <= ta ? A : B, Q = Object.assign({}, P.P), w = { ...P.w };
    for (const s of SIDES) { const L = this._leg(K, s); if (!air && L.ft) { Q['l' + s] = L; w['l' + s] = 1; } else { Q['l' + s] = { t: [0, 0], s: [0, 0] }; } } Q.bal = false; Q.rest = {}; Object.assign(pr, this.problem(Q, S, ex, w));
    const c = rig.com(S), f = air ? (t - ta) / tf : t <= ta ? 0 : 1, q = 0.12 + 0.76 * f, X = t <= ta ? 0.12 * smooth(t / ta) : air ? q : 1 - 0.12 * smooth((d - t) / ta); void h;
    S.root = [S.root[0] + ca[0] + (cb[0] - ca[0]) * X - c[0], S.root[1] + y - c[1], S.root[2] + ca[2] + (cb[2] - ca[2]) * X - c[2]]; pr.prior = rig.copy(S); pr.pw = 0.4; pr.root = [5, 6, 5]; pr.com = null;
  }
  // a smooth closed path through every key position, with no stop at any of them
  through(A, B, C, D, u) {
    const S = this.rig.copy(B); S.root = B.root.map((_, k) => cr(A.root[k], B.root[k], C.root[k], D.root[k], u));
    const Q = (a, b, c, d) => { const x = slerp(a, b, u + 1), y = slerp(b, c, u), z = slerp(c, d, u - 1); return slerp(slerp(x, y, (u + 1) / 2), slerp(y, z, u / 2), u); };
    for (const k in S.j) S.j[k] = Array.isArray(B.j[k]) ? Q(A.j[k], B.j[k], C.j[k], D.j[k]) : cr(A.j[k], B.j[k], C.j[k], D.j[k], u); return S;
  }
  between(A, B, e, u) {
    const S = this.rig.copy(A); S.root = mix(A.root, B.root, e); const l = mj(clamp((u - 0.05) / 0.95, 0, 1));
    for (const k in S.j) { const v = k === 'neck' ? l : e; S.j[k] = Array.isArray(A.j[k]) ? slerp(A.j[k], B.j[k], v) : A.j[k] + (B.j[k] - A.j[k]) * v; } for (const s of SIDES) S.grip[s] = A.grip[s] + (B.grip[s] - A.grip[s]) * e; return S;
  }
  blendKey(A, B, e, u, ex, sp) {
    const P = { bal: A.bal === false || B.bal === false ? false : undefined, org: [0, 0, 0], rest: {} }, w = { rest: {} }, hands = A.hands && B.hands ? A.hands : null; if (hands) P.hands = hands; else if (ex.hands) P.hands = ex.hands;
    const lift = b => B.slide ? 0 : b.lift != null ? b.lift : B.lift != null ? B.lift : 0.06;
    const off = 1 - smooth(u * 3), on = smooth(u * 3 - 2);
    for (const s of SIDES) for (const [q, get] of [['l', '_leg'], ['a', '_arm']]) {
      const a = this[get](A, s), b = this[get](B, s), key = q + s, c = Object.assign({}, a); const kind = x => x.ft ? 'ft' : x.kn ? 'kn' : x.to ? 'to' : x.at ? 'at' + x.at : x.on ? 'on' + x.on[0] : x.fore != null ? 'fore' : '';
      if (kind(a) && kind(a) === kind(b) && (a.mode || '') === (b.mode || '') && !a.flat === !b.flat) {
        for (const f of ['ft', 'kn', 'to', 'p', 'ep']) if (a[f] && b[f]) { const o = sp && sp.map(K => this[get](K, s)[f]); c[f] = a[f].map((x, k) => o && o[0] && o[1] ? cr(o[0][k], x, b[f][k], o[1][k], e) : x + ((b[f][k] == null ? x : b[f][k]) - x) * e); if (!sp && (f === 'ft' || f === 'kn' || (f === 'to' && a.flat)) && Math.hypot(a[f][0] - b[f][0], a[f][2] - b[f][2]) > 0.03) c[f][1] += lift(b) * Math.sin(Math.PI * u); }
        if (a.on && b.on) c.on = [a.on[0], a.on[1] + (b.on[1] - a.on[1]) * e, a.on[2] + (b.on[2] - a.on[2]) * e];
        for (const f of ['n', 'hf']) if (a[f] && b[f]) c[f] = norm(mix(raw(a[f]), raw(b[f]), e));
        if (a.el || b.el) c.el = norm(mix(raw(a.el || b.el), raw(b.el || a.el), e));
      } else if (kind(a) === 'ft' && kind(b) === 'ft') { Object.assign(c, u < 0.5 ? a : b); c.ft = a.ft.map((x, k) => x + (b.ft[k] - x) * e); const mv = Math.hypot(a.ft[0] - b.ft[0], a.ft[2] - b.ft[2]) > 0.03; if (mv) { c.ft[1] += lift(b) * Math.sin(Math.PI * u); w[key] = 1; } else c.mode = 'ball'; if (mv) w[key] = Math.max(off, on, 0.25); }
      else { const uB = u > 0.5; Object.assign(c, uB ? b : a); if (uB) for (const k in c) if (!(k in b)) delete c[k]; w[key] = uB ? on : off; if (B.jump) w[key] = 0; }
      P[key] = c;
    }
    const ra = A.rest || ex.rest || {}, rb = B.rest || ex.rest || {}; for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) { P.rest[k] = k in ra && k in rb ? ra[k] + (rb[k] - ra[k]) * e : k in ra ? ra[k] : rb[k]; w.rest[k] = k in ra && k in rb ? 1 : k in ra ? off : on; } if (!Object.values(w.rest).some(v => v > 0)) P.rest = {};
    P.pel = [0, 0, 0]; P.tor = A.tor && B.tor ? mix(A.tor.concat([0, 0, 0]).slice(0, 4), B.tor.concat([0, 0, 0]).slice(0, 4), e) : A.tor; return { P, w };
  }
}
const cr = (a, b, c, d, u) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
const v3 = v => [(v && v[0]) || 0, (v && v[1]) || 0, (v && v[2]) || 0];
const raw = v => typeof v === 'string' ? NAMED[v] : v;
function normKey(k, ex) { const b = ex.base || {}, r = Object.assign({}, b, k); if (k.legs) { if (!k.lL) delete r.lL; if (!k.lR) delete r.lR; } if (k.arms) { if (!k.aL) delete r.aL; if (!k.aR) delete r.aR; } return r; }
function footTarget(ft, s, P) { const o = P.org || [0, 0, 0], yaw = (ft[3] == null ? 8 : ft[3]) * sgn(s) * D2R; return { p: [ft[0] * sgn(s) + o[0], ft[1], ft[2] + o[2]], yaw, pitch: (ft[4] || 0) * D2R, f: [Math.sin(yaw), 0, Math.cos(yaw)], up: ft[4], W: qm(qa([0, 1, 0], yaw), qa([1, 0, 0], (ft[4] || 0) * D2R)) }; }
function footWorld(rig, s, F) { const f = rig.foot[s].fwd, y0 = Math.atan2(f[0], f[2]); return qm(F.W, qa([0, 1, 0], -y0)); }
// keep the forearm turn inside the human range: beyond it the shoulder has to help, which the solver then does
function require180(rig, s, q) { return null; }

// solid boxes for furniture (shared with the renderer). h = half sizes
export const BENCH_H = 0.44;
export const PROP_BOX = {
  bench: p => p.inc ? [{ c: [0, BENCH_H - 0.04, (p.len ? 0 : 0.0) + 0.2], h: [0.15, 0.04, 0.2] }, { c: [0, BENCH_H - 0.04 + Math.sin(p.inc * D2R) * 0.42, -0.02 - Math.cos(p.inc * D2R) * 0.42], h: [0.15, 0.04, 0.43], rx: p.inc }] : [{ c: [0, BENCH_H - 0.04, 0], h: [0.15, 0.04, 0.62] }],
  box: p => [{ c: [0, (p.y || 0.4) / 2, 0], h: [(p.w || 0.6) / 2, (p.y || 0.4) / 2, (p.d || 0.42) / 2] }],
  table: () => [{ c: [0, 0.7, 0], h: [0.31, 0.02, 0.23] }],
  chair: p => [{ c: [0, 0.44, 0], h: [0.21, 0.02, 0.2] }, { c: [0, 0.7, -0.21], h: [0.21, 0.26, 0.015] }],
  wall: p => [{ c: [0, 1.2, -0.05], h: [1.1, 1.2, 0.05], only: 2 }],
};
