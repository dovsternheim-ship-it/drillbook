// Small vector / quaternion kit. Vectors are [x,y,z]; quaternions are [x,y,z,w]. World: y up, floor at y = 0, metres.
export const D2R = Math.PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const ID = [0, 0, 0, 1];
export function qm(a, b) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
export const qi = q => [-q[0], -q[1], -q[2], q[3]];
export const qn = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
export function qv(q, v) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w - iw * x - iy * z + iz * y, iy * w - iw * y - iz * x + ix * z, iz * w - iw * z - ix * y + iy * x];
}
export function qa(ax, rad) { const h = rad / 2, s = Math.sin(h); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)]; }
export function qexp(r) { const t = len(r); if (t < 1e-9) return [r[0] / 2, r[1] / 2, r[2] / 2, 1]; const s = Math.sin(t / 2) / t; return [r[0] * s, r[1] * s, r[2] * s, Math.cos(t / 2)]; }
export function qlog(q) { let [x, y, z, w] = q; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } const s = Math.hypot(x, y, z); if (s < 1e-9) return [2 * x, 2 * y, 2 * z]; const k = 2 * Math.atan2(s, w) / s; return [x * k, y * k, z * k]; }
export const qpow = (q, t) => qexp(mul(qlog(q), t));
export function slerp(a, b, t) {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (c < 0) { c = -c; s = -1; }
  let k0 = 1 - t, k1 = t; if (c < 0.9995) { const o = Math.acos(c), n = Math.sin(o); k0 = Math.sin((1 - t) * o) / n; k1 = Math.sin(t * o) / n; }
  k1 *= s; return qn([a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1, a[3] * k0 + b[3] * k1]);
}
// rotation whose matrix columns are x, y, z
export function qcols(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2], tr = m00 + m11 + m22; let q;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  return qn(q);
}
export const ortho = (v, d) => norm(sub(v, mul(d, dot(v, d))));       // part of v square to unit d
export const frame = (d, h) => { d = norm(d); h = ortho(h, d); return qcols(d, h, cross(d, h)); };
export const swingTwist = (q, ax) => { const d = q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2]; const tw = qn([ax[0] * d, ax[1] * d, ax[2] * d, q[3]]); return [qm(q, qi(tw)), tw]; };
export const between = (a, b) => { const c = cross(a, b), w = 1 + dot(a, b); return w < 1e-6 ? qa(norm(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0])), Math.PI) : qn([c[0], c[1], c[2], w]); };
export const mirV = v => [-v[0], v[1], v[2]];
export const mirQ = q => [q[0], -q[1], -q[2], q[3]];
