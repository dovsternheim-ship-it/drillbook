// Points the camera must keep in view (body plus what is held), and where a floor mat belongs.
import { add, sub, mul, norm, qv } from './math.js';
export function framePoints(rig, S, props) {
  const pts = rig.samples.filter((_, i) => i % 9 === 0).map(s => rig.skinPt(S, s)), G = s => rig.pt(S, rig.ix['hand.' + s], rig.hand[s].grip);
  for (const n of ['shin.L', 'shin.R', 'foot.L', 'foot.R', 'forearm.L', 'forearm.R', 'hand.L', 'hand.R']) { const c = S.X[rig.ix[n]], r = 0.07; for (const k of [0, 1, 2]) for (const s of [-r, r]) { const q = c.slice(); q[k] += s; pts.push(q); } }
  for (const p of props || []) {
    if (p.k === 'bar' || p.k === 'stick') { const a = G('L'), b = G('R'), c = mul(add(a, b), 0.5), d = norm(sub(a, b)), w = (p.k === 'bar' ? (p.w || 1.7) : 1.2) / 2 * 0.92, r = p.k === 'bar' && p.plates !== 0 ? (p.r || 0.15) : 0.03; for (const k of [-1, 1]) for (const y of [-r, r]) pts.push(add(add(c, mul(d, w * k)), [0, y, 0])); }
    else if (p.h) for (const s of p.h === 'B' ? ['L', 'R'] : [p.h]) { const c = G(s), r = p.k === 'kb' ? 0.2 : 0.13; pts.push(add(c, [0, r, 0]), add(c, [0, -r, 0]), add(c, [r, 0, r]), add(c, [-r, 0, -r])); }
    else if (p.k === 'swissball') { const r = p.r || 0.32, c = p.at || [0, 0, 0]; pts.push(add(c, [0, r, 0]), add(c, [0, -r, 0]), add(c, [r, 0, 0]), add(c, [0, 0, r]), add(c, [0, 0, -r])); }
  } return pts;
}
export function placeMat(rig, states, props) {
  return (props || []).map(p => { if (p.k !== 'mat' || p.at) return p; let a = [1e9, 1e9], b = [-1e9, -1e9]; for (const S of states) for (const s of rig.samples) { const q = rig.skinPt(S, s); if (q[1] > 0.06) continue; a = [Math.min(a[0], q[0]), Math.min(a[1], q[2])]; b = [Math.max(b[0], q[0]), Math.max(b[1], q[2])]; } return a[0] > 1e8 ? p : { ...p, at: [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2] }; });
}
