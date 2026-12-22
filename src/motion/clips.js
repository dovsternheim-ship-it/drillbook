// Finished movements in a compact form: every frame solved ahead of time, played back smoothly.
import { slerp, qn, mirQ, mirV } from './math.js';
export const BALL = ['hips', 'lum', 'tho', 'neck', 'clL', 'clR', 'shL', 'shR', 'haL', 'haR', 'hiL', 'hiR', 'anL', 'anR'], HINGE = ['elL', 'elR', 'knL', 'knR', 'toL', 'toR'], N = 1 + 3 + BALL.length * 4 + HINGE.length + 2;
const Q = 16000;
// one clip -> Int16Array rows of N values, each frame stored as the change from the one before
export function encodeClip(R) {
  const F = R.S.length, o = new Int16Array(F * N), prev = new Int32Array(N), last = {};
  R.S.forEach((S, f) => {
    const v = [Math.round(R.t[f] * 1000)]; for (const x of S.root) v.push(Math.round(x * 10000));
    for (const k of BALL) { let q = S.j[k]; if (last[k] && q[0] * last[k][0] + q[1] * last[k][1] + q[2] * last[k][2] + q[3] * last[k][3] < 0) q = q.map(x => -x); last[k] = q; for (const x of q) v.push(Math.round(x * Q)); }
    for (const k of HINGE) v.push(Math.round(S.j[k] * 5000)); v.push(Math.round(S.grip.L * 1000), Math.round(S.grip.R * 1000)); v.forEach((x, i) => { o[f * N + i] = x - prev[i]; prev[i] = x; });
  }); return o;
}
export function decodeClip(a, meta) {
  const F = a.length / N, t = [], S = [], cur = new Int32Array(N);
  for (let f = 0; f < F; f++) { for (let i = 0; i < N; i++) cur[i] += (a[f * N + i] << 16) >> 16; let p = 0; t.push(cur[p++] / 1000); const s = { root: [cur[p++] / 1e4, cur[p++] / 1e4, cur[p++] / 1e4], j: {}, grip: {}, W: [], X: [] }; for (const k of BALL) s.j[k] = qn([cur[p++] / Q, cur[p++] / Q, cur[p++] / Q, cur[p++] / Q]); for (const k of HINGE) s.j[k] = cur[p++] / 5000; s.grip.L = cur[p++] / 1000; s.grip.R = cur[p++] / 1000; S.push(s); }
  return { t, S, cycle: t[F - 1], hold: meta && meta.hold };
}
// file: "DBC1", header length, JSON header { id: [first frame, frames, hold] }, then low bytes and high bytes apart (packs better)
export function packClips(map) {
  const ids = Object.keys(map), head = {}, rows = ids.map(id => encodeClip(map[id])); let at = 0; ids.forEach((id, i) => { head[id] = [at, rows[i].length / N, map[id].hold == null ? null : +map[id].hold.toFixed(3)]; at += rows[i].length / N; });
  const h = new TextEncoder().encode(JSON.stringify(head)), n = at * N, out = new Uint8Array(8 + h.length + n * 2); out.set([68, 66, 67, 49]); new DataView(out.buffer).setUint32(4, h.length, true); out.set(h, 8);
  let q = 0; const col = 8 + h.length; for (let i = 0; i < N; i++) for (const r of rows) for (let f = 0; f < r.length / N; f++) { const v = r[f * N + i] & 0xffff; out[col + q] = v & 255; out[col + n + q] = v >> 8; q++; } return out;
}
export class Clips {
  constructor(buf) { const u = new Uint8Array(buf); if (u[0] !== 68 || u[3] !== 49) throw new Error('bad clips file'); const hl = new DataView(u.buffer, u.byteOffset).getUint32(4, true); this.head = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + hl))); this.d = u.subarray(8 + hl); this.total = this.d.length / 2 / N; this.cache = new Map(); }
  has(id) { return !!this.head[id]; }
  get(id) {
    let c = this.cache.get(id); if (c) return c; const h = this.head[id]; if (!h) return null; const [a, F, hold] = h, T = this.total, n = T * N, r = new Int16Array(F * N); for (let i = 0; i < N; i++) for (let f = 0; f < F; f++) { const q = i * T + a + f; r[f * N + i] = this.d[q] | (this.d[n + q] << 8); }
    c = decodeClip(r, { hold }); this.cache.set(id, c); if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value); return c;
  }
}
const cr = (a, b, c, d, u, ta, tb) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * ta + (3 * u2 - 2 * u3) * c + (u3 - u2) * tb; };
// the body at time t, in seconds. Repeats loop; holds go in once and then stay.
export function sample(c, t, out) {
  const T = c.t, F = T.length, held = c.hold != null; if (held) t = Math.min(t, c.cycle); else { t %= c.cycle || 1; if (t < 0) t += c.cycle; }
  let lo = 0, hi = F - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } while (lo < F - 2 && T[lo + 1] - T[lo] < 1e-4) lo++;
  if (F === 1 || T[hi] - T[lo] < 1e-4) return c.S[Math.min(lo, F - 1)]; hi = lo + 1; const A = c.S[lo], B = c.S[hi], d = T[hi] - T[lo], u = Math.min(1, Math.max(0, (t - T[lo]) / d));
  let i0 = lo - 1, i3 = hi + 1; if (i0 < 0) i0 = held ? lo : F - 2; if (i3 > F - 1) i3 = held ? hi : 1; const Z = c.S[i0], D = c.S[i3], d0 = i0 === lo ? 0 : i0 > lo ? T[F - 1] - T[F - 2] : T[lo] - T[i0], d3 = i3 === hi ? 0 : i3 < hi ? T[1] - T[0] : T[i3] - T[hi];
  // tangents from real time gaps, and flat wherever the body is resting still
  const h = (z, a, b, e) => { const m = (b - a) / d, m0 = d0 > 1e-4 ? (a - z) / d0 : 0, m3 = d3 > 1e-4 ? (e - b) / d3 : 0, lim = (x, y) => x * y <= 0 ? 0 : (x + y) / 2; return cr(z, a, b, e, u, lim(m0, m) * d, lim(m, m3) * d); };
  const S = out || { root: [0, 0, 0], j: {}, grip: {}, W: [], X: [] }; for (let k = 0; k < 3; k++) S.root[k] = h(Z.root[k], A.root[k], B.root[k], D.root[k]);
  for (const k of BALL) { const a = A.j[k], b = near(B.j[k], a), z = near(Z.j[k], a), e = near(D.j[k], b); S.j[k] = qn([h(z[0], a[0], b[0], e[0]), h(z[1], a[1], b[1], e[1]), h(z[2], a[2], b[2], e[2]), h(z[3], a[3], b[3], e[3])]); }
  for (const k of HINGE) S.j[k] = h(Z.j[k], A.j[k], B.j[k], D.j[k]); S.grip.L = A.grip.L + (B.grip.L - A.grip.L) * u; S.grip.R = A.grip.R + (B.grip.R - A.grip.R) * u; return S;
}
const near = (q, r) => q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q;
const other = k => k.endsWith('L') ? k.slice(0, -1) + 'R' : k.endsWith('R') ? k.slice(0, -1) + 'L' : k;
export function mirror(S) { const o = { root: mirV(S.root), j: {}, grip: { L: S.grip.R, R: S.grip.L }, W: [], X: [] }; for (const k of BALL) o.j[k] = mirQ(S.j[other(k)]); for (const k of HINGE) o.j[k] = S.j[other(k)]; return o; }
export const blend = (A, B, u) => { const S = { root: A.root.map((x, k) => x + (B.root[k] - x) * u), j: {}, grip: { L: A.grip.L + (B.grip.L - A.grip.L) * u, R: A.grip.R + (B.grip.R - A.grip.R) * u }, W: [], X: [] }; for (const k of BALL) S.j[k] = slerp(A.j[k], B.j[k], u); for (const k of HINGE) S.j[k] = A.j[k] + (B.j[k] - A.j[k]) * u; return S; };
