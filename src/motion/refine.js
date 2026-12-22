// The shorts have few triangles and each leg follows its own bone, so a deep hip fold would tear them at the middle seam.
// Here they get finer triangles and skin weights that change gradually across the seam.
export function refineCloth(p, rounds = 14) {
  const edge = new Map(), n0 = p.n, add = [], mid = (a, b) => { const k = a < b ? a * 65536 + b : b * 65536 + a; let i = edge.get(k); if (i == null) { i = n0 + add.length; add.push([a, b]); edge.set(k, i); } return i; }, idx = [];
  for (let t = 0; t < p.idx.length; t += 3) { const [a, b, c] = [p.idx[t], p.idx[t + 1], p.idx[t + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a); idx.push(a, x, z, x, b, y, z, y, c, x, y, z); }
  const n = n0 + add.length, grow = (src, k) => { const o = new src.constructor(n * k); o.set(src.subarray(0, n0 * k)); add.forEach(([a, b], i) => { for (let q = 0; q < k; q++) o[(n0 + i) * k + q] = (src[a * k + q] + src[b * k + q]) / 2; }); return o; };
  const P = grow(p.P, 3), W = Array.from({ length: n }, () => new Map()), put = (m, b, w) => { if (w > 0) m.set(b, (m.get(b) || 0) + w); };
  for (let i = 0; i < n0; i++) for (let k = 0; k < 4; k++) put(W[i], p.si[i * 4 + k], p.sw[i * 4 + k] / 255); add.forEach(([a, b], i) => { for (const s of [a, b]) for (const [k, w] of W[s]) put(W[n0 + i], k, w / 2); });
  // corners that sit in the same place are one point
  const key = i => Math.round(P[i * 3] * 2e4) + ',' + Math.round(P[i * 3 + 1] * 2e4) + ',' + Math.round(P[i * 3 + 2] * 2e4), at = new Map(), of = new Int32Array(n), node = []; for (let i = 0; i < n; i++) { const k = key(i); if (!at.has(k)) { at.set(k, node.length); node.push(i); } of[i] = at.get(k); }
  const nb = node.map(() => new Set()); for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = of[idx[t + k]], b = of[idx[t + (k + 1) % 3]]; if (a !== b) { nb[a].add(b); nb[b].add(a); } }
  let cur = node.map(i => W[i]); for (let r = 0; r < rounds; r++) cur = cur.map((m, i) => { const y = P[node[i] * 3 + 1], x = Math.abs(P[node[i] * 3]), f = 0.65 * Math.min(1, Math.max(0, (0.11 - x) / 0.05)) * Math.min(1, Math.max(0, (y - 0.76) / 0.04)); if (!f || !nb[i].size) return m; const o = new Map(); for (const [k, w] of m) put(o, k, w * (1 - f)); for (const j of nb[i]) for (const [k, w] of cur[j]) put(o, k, w * f / nb[i].size); return o; });
  const si = new p.si.constructor(n * 4), sw = new p.sw.constructor(n * 4); for (let i = 0; i < n; i++) { const e = [...cur[of[i]]].sort((a, b) => b[1] - a[1]).slice(0, 4), s = e.reduce((a, x) => a + x[1], 0); let left = 255; e.forEach(([b, w], k) => { const v = k === e.length - 1 ? left : Math.min(left, Math.round(w / s * 255)); si[i * 4 + k] = b; sw[i * 4 + k] = v; left -= v; }); }
  const out = { ...p, n, P, si, sw, idx: n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), nor: grow(p.nor, 4), uv: grow(p.uv, 2), ao: grow(p.ao, 1) }; if (p.cut) out.cut = grow(p.cut, 1); return out;
}
