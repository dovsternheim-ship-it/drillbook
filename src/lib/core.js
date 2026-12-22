// The exercise library: every movement is written as a few key positions of a real body, in metres and degrees.
// x: to the person's own left (for limbs: away from the midline), y: up, z: the way they face. Side-view angles: 0 down, 90 forward, 180 up, -90 back.
export const LIB = [], BY = {};
/* ex(id, name, { cat, m: muscles, eq: equipment, a: other names, how: 'step|step|step', tip, per: one side at a time, hold, dose }, motion) */
export function ex(id, name, info, mo) {
  if (BY[id]) throw new Error('duplicate ' + id); if (mo.like) { const p = BY[mo.like]; if (!p) throw new Error(id + ': no ' + mo.like); mo = { ...p.mo, ...mo }; }
  mo.hold = !!info.hold; const e = { id, name, ...info, how: (info.how || '').split('|').filter(Boolean), a: info.a ? info.a.split('|') : [], m: (info.m || '').split(',').filter(Boolean), eq: (info.eq || '').split(',').filter(Boolean), mo }; LIB.push(e); BY[id] = e; return e;
}
export const K = (t, h, p, o) => ({ t, h, ...p, ...o });               // a key position: seconds to get there, seconds to stay
export const F = (w = 0.13, out = 10, z = 0, y = 0, o) => ({ ft: [w, y, z, out], ...o });
export const ball = (w = 0.13, z = 0, out = 4, y = 0, o) => ({ ft: [w, y, z, out], mode: 'ball', ...o });
export const HANG = { u: [2, 9], f: [14, 5], n: 'in' };
export const WGT = { u: [0, 10], f: [6, 7], n: 'in', gr: 0.95 };      // arms hanging with a weight
export const HIPS = { at: 'hips', p: [0.165, 0.075, 0.06], n: [-0.9, -0.3, -0.25], hf: [-0.2, -0.35, 0.9], el: [1, 0.1, -0.5], palm: 1, w: 7 };
export const CROSS = { at: 'spine01', p: [-0.13, 0.02, 0.18], n: [0, -0.2, -1], hf: [-1, 0.25, 0], el: [0.5, -0.5, 0.6], palm: 1, w: 5 }; // arms crossed on the chest
export const GUARD = { u: [28, 14], f: [128, -14], n: 'in', gr: 0.5 };                                     // hands up in front of the chest
export const EARS = { at: 'head', p: [0.095, 0.08, -0.045], n: [-0.8, 0, 0.55], hf: [-0.45, 0.35, -0.8], el: [1, 0.15, -0.05], palm: 1, w: 7 }; // fingertips behind the ears
export const REACH = { u: [88, 4], f: [92, 0], n: 'down', gr: 0.15 };
export const DB2 = [{ k: 'db', h: 'L' }, { k: 'db', h: 'R' }], KB2 = [{ k: 'kb', h: 'L' }, { k: 'kb', h: 'R' }], MAT = { k: 'mat' };
export const LOAD2 = { L: 0.11, R: 0.11 }, BARL = { L: 0.25, R: 0.25 };
export const db1 = h => [{ k: 'db', h }], BAR = { k: 'bar', h: 'B' };
// bar goals: hands hw apart from the middle at height y, z in front. over = palms away/down, under = palms up/forward
export const bar = (hw, y, z, n, o) => ({ to: [hw, y, z], n: n || 'back', gr: 1, ...o });
// ---- lying, kneeling, plank frames
export const SUP = { tor: [-90], pel: [0, 0.11, 0], rest: { upback: 0, pelvis: 0, headback: 0 }, nk: [4] };
export const KNEES = (w = 0.11, z = 0.43, o) => ({ ft: [w, 0, z, 4], ...o });
export const SIDEARM = { u: [82, 22], f: [87, 14], n: 'down', gr: 0.12 };
export const FLATARMS = { to: [0.33, 0, 0.0], flat: 1, n: 'down', hf: 'fwd', nob: 1, w: 4 };
export const QH = (z = 0.46, w = 0.19, o) => ({ to: [w, 0, z], flat: 1, n: 'down', hf: [0.1, 0, 1], ...o });
export const QK = (z = 0, w = 0.11, o) => ({ kn: [w, 0, z], s: [-90, 0], ...o });
export const QUAD = { tor: [82], pel: [0, 0.5, 0], legs: QK(), arms: QH(), nk: [-8] };
export const HP = { tor: [73], pel: [0, 0.425, -0.436], legs: ball(0.09, -1.385, 0), arms: QH(0, 0.2), nk: [-10], sp: [0] };   // straight-arm plank
export const FP = { tor: [81.5], pel: [0, 0.27, -0.45], legs: ball(0.09, -1.415, 0), arms: { fore: 0, ep: [0.2, 0.0], u: [0, 3], f: [90, -14], n: 'in', gr: 0.6 }, nk: [-10] };
export const PRONE = { tor: [90], pel: [0, 0.11, 0], rest: { belly: 0, pelvis: 0 }, legs: { t: [-90, 4], s: [-90, 4], an: -62 }, nk: [-4] };
export const ONB = { u: [80, 24], f: [40, 10], n: 'in' };
export const BENCH = { k: 'bench' }, BL = { tor: [-90], pel: [0, 0.56, 0.32], rest: { upback: 0.44, pelvis: 0.44, headback: 0.44 }, legs: { ft: [0.24, 0, 0.72, 12] }, nk: [4] };
export const SIT = (y, z = 0) => ({ pel: [0, y + 0.1, z], rest: { pelvis: y } });
export const M = (...a) => Object.assign({}, ...a);
