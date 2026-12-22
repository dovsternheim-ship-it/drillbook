// Builds a movement for an exercise that is not in the library: from two movements it names, or from its written steps.
import { BY } from '../lib/index.js';
import { match, posture } from './match.js';
import { K, F, HANG, WGT, HIPS, EARS, CROSS, GUARD, REACH, DB2, LOAD2, MAT, SUP, SIDEARM, KNEES, QH, QK, QUAD, HP, FP, PRONE, SIT } from '../lib/core.js';

const clone = o => JSON.parse(JSON.stringify(o));
const pitch = k => (k.tor && k.tor[0]) || 0, UPPER = new Set(['Arms', 'Shoulders']), armsOf = k => ({ ...(k.arms ? { arms: k.arms } : {}), ...(k.aL ? { aL: k.aL } : {}), ...(k.aR ? { aR: k.aR } : {}) });
const free = k => [k.arms, k.aL, k.aR].filter(Boolean).every(a => a.u || a.at); // arm goals that travel with the body
const stands = m => m.mo.keys && !(m.mo.rest || m.mo.keys[0].rest) && Math.abs(pitch(m.mo.keys[0])) < 35 && (m.mo.keys[0].pel || [0, 0])[1] > 0.88;

/* "Lunge with biceps curl", "Squat to overhead press": the second movement joins the first, or follows it */
export function combine(name) {
  const p = String(name).replace(/\([^)]*\)/g, ' ').split(/\s+(?:to|into|with|and|plus|then)\s+|\s*[+&]\s*/i).filter(x => /[a-z]{3}/i.test(x)); if (p.length !== 2) return null;
  let [A, B] = p.map(x => { const m = match(x); return m && m.by === 'name' ? BY[m.id] : null; }); if (!A || !B || A === B || A.hold || B.hold || A.mo.spline || B.mo.spline) return null; const together = /\bwith\b|\band\b|[+&]/i.test(name) && !/\b(to|into|then)\b/i.test(name);
  if (!stands(A) || !stands(B)) return null; if (UPPER.has(A.cat) && !UPPER.has(B.cat)) { if (together) [A, B] = [B, A]; }
  const a = clone(A.mo.keys), b = clone(B.mo.keys), props = [...(A.mo.props || []), ...(B.mo.props || []).filter(q => !(A.mo.props || []).some(r => r.k === q.k && r.h === q.h))], held = b.every(free) && UPPER.has(B.cat);
  const mo = { cam: A.mo.cam, props, bal: false, flip: A.mo.flip, load: B.mo.load || A.mo.load }; if (props.filter(q => q.h).length > 2) return null;
  if (together && held && b.length === 2) mo.keys = a.map((k, i) => { const { arms, aL, aR, ...r } = k; return { ...r, ...armsOf(b[i % 2]), t: Math.max(k.t, 1.2) }; });
  else if (held && !UPPER.has(A.cat)) { const rest = armsOf(b[0]); mo.keys = a.map(k => { const { arms, aL, aR, ...r } = k; return { ...r, ...rest }; }); const s = mo.keys[0]; mo.keys.push(...[{ ...s, t: a[0].t, h: 0.1 }, ...b.slice(1).map(k => ({ ...s, ...armsOf(k), arms: k.arms, t: k.t, h: k.h }))]); }
  else mo.keys = [...a, ...b];
  return { motion: mo, like: A.id, sure: 0.93 };
}

// ---- positions a set of instructions can start from
const lieLegs = a => ({ t: [90 + a, 4], s: [90 + a, 4], an: -20 }), SIDE = () => { const k = clone(BY.sidelegraise.mo.keys[0]); return k; }, sitL = { t: [91, 4], s: [91, 4], an: 0 };
const START = {
  stand: { key: { legs: F(0.13, 8), pel: [0, 0.956, -0.01], arms: HANG }, off: 0, cam: [38, 9] },
  chair: { key: { ...SIT(0.46, 0.02), legs: { ft: [0.13, 0, 0.43, 6] }, arms: { at: 'thigh.s', p: [0, -0.3, 0.085], n: [0, 0, -1], hf: [0, -1, 0], palm: 1 } }, off: 0, cam: [46, 10], props: [{ k: 'chair', at: [0, 0, 0] }] },
  sit: { key: { ...SIT(0.015), legs: sitL, arms: { at: 'thigh.s', p: [0, -0.28, 0.09], n: [0, 0, -1], hf: [0, -1, 0], palm: 1 } }, off: 0, cam: [56, 12], props: [MAT] },
  supine: { key: { ...SUP, legs: KNEES(), arms: SIDEARM }, off: 90, cam: [64, 14], props: [MAT] }, prone: { key: { ...PRONE, arms: { u: [-86, 12], f: [-88, 8], n: 'up', gr: 0.1 } }, off: -90, cam: [66, 14], props: [MAT] },
  side: { off: 0, cam: [26, 30], props: [{ ...MAT, yaw: 90 }], flip: 1 }, quad: { key: QUAD, off: -90, cam: [66, 12], props: [MAT] }, plank: { key: HP, off: -90, cam: [66, 12], props: [MAT] },
  kneel: { key: { legs: QK(), pel: [0, 0.5, 0], arms: HANG }, off: 0, cam: [52, 10], props: [MAT] }, halfkneel: { key: { lL: { ft: [0.12, 0, 0.4, 4] }, lR: { kn: [0.12, 0, -0.12], s: [-90, 0] }, pel: [0, 0.52, -0.09], arms: HIPS }, off: 0, cam: [60, 9], props: [MAT] },
};
const has = (t, r) => r.test(t);
/* The written steps, one position after another. Directions are told from the body: 0 along it toward the feet, 90 out in front, 180 overhead. */
export function fromSteps(name, text) {
  const all = (name + '. ' + text).toLowerCase(), pos = posture(all); if (!pos || pos === 'hang' || !text || text.length < 20) return null; const B = START[pos], base = pos === 'side' ? SIDE() : clone(B.key), off = B.off, lying = pos === 'supine' || pos === 'prone';
  const arm = (d, w = 6, el = 0) => ({ u: [off + d, w], f: [off + d + el, Math.max(0, w - 3)], n: 'in', gr: 0.2 }), side = (d = 84) => ({ u: [off + 30, d], f: [off + 40, d - 2], n: 'down', gr: 0.15 }), foot = lying || pos === 'quad' ? -40 : 0;
  const leg = (h, k = 0, a = 4) => ({ t: [off + h, a], s: [off + h - k, a], an: k > 40 ? 0 : foot });
  const wt = has(all, /dumbbell|weights? in|holding (a )?weight|\bdb\b/) && !['quad', 'plank', 'prone', 'side'].includes(pos);
  // how the body is set before anything moves
  if (pos === 'supine') { if (has(all, /legs? (are )?(straight|extended|flat|out)|straight legs?|lie flat/) && !has(all, /knees? (are )?bent|bent knees?|feet flat/)) base.legs = lieLegs(4); if (has(all, /table ?top|knees over (your )?hips|legs? (up )?in the air/)) base.legs = { t: [178, 4], s: [90, 4], an: -10 }; if (has(all, /arms? (straight )?(up )?(toward|to) the ceiling|arms? straight up|arms? above (your )?chest/)) base.arms = arm(90); if (has(all, /arms? (are )?(out )?to (the|your) sides?|t[- ]shape/)) base.arms = { u: [92, 74], f: [90, 72], n: 'up', gr: 0.1 }; }
  if (pos === 'prone' && has(all, /arms? (are )?(straight |stretched |extended )?(overhead|out in front|in front|forward)/)) base.arms = { u: [88, 10], f: [88, 6], n: 'down', gr: 0.1 }; if (pos === 'plank' && has(all, /forearm|elbows? (under|on)/)) Object.assign(base, clone(FP));
  if (has(all, /hands? (are )?behind (your |the )?(head|neck|ears)|fingertips/)) base.arms = EARS; else if (has(all, /arms? (are )?crossed|cross your arms/)) base.arms = CROSS; else if (pos === 'stand' || pos === 'kneel') { if (has(all, /hands? on (your )?hips/)) base.arms = HIPS; else if (wt) base.arms = WGT; }
  if (pos === 'stand' && has(all, /feet (are )?(wide|wider)|wide stance/)) base.legs = F(0.32, 22); if (pos === 'stand' && has(all, /feet (are )?together/)) base.legs = F(0.06, 4);
  const parts = text.toLowerCase().split(/[.;|]|,? then |, and |\bwhile\b/).map(s => s.trim()).filter(Boolean), keys = [{ ...clone(base), t: 1.3, h: 0.3 }]; let cur = clone(base), n = 0, one = false, bal, holdT = 0, hold = false;
  const put = (o, x = {}) => { cur = { ...cur, ...o }; n++; keys.push({ ...clone(cur), t: 1.3, h: 0.5, ...x }); };
  const SPLIT = () => { if (cur.legs) { cur.lL = cur.lL || clone(cur.legs); cur.lR = cur.lR || clone(cur.legs); delete cur.legs; } }, ARMS = () => { if (cur.arms) { cur.aL = cur.aL || clone(cur.arms); cur.aR = cur.aR || clone(cur.arms); delete cur.arms; } };
  const work = pos === 'side' ? 'lR' : pos === 'halfkneel' ? 'lR' : 'lL', stance = { ft: [0.03, 0, 0, 5] };
  for (const s of parts) {
    const h = s.match(/hold[^\d]{0,30}(\d+)\s*(s|sec|min|breath)/); if (h) { const v = +h[1] * (h[2] === 'min' ? 60 : h[2] === 'breath' ? 4 : 1); if (keys.length > 1) keys[keys.length - 1].h = Math.min(3, Math.max(1, v)); if (v >= 15) hold = true; }
    if (/^(lie|lay|sit|stand(?! (back )?up)|kneel|start|begin|get (on|into)|place|position|keep|hold|do not|don.t|avoid|breathe|inhale|exhale|repeat|perform|do |complete|you should|feel|make sure|this|rest )/.test(s) && !/\b(and|to) (lift|raise|bend|lower|press|push|pull|reach|step|rotate|twist|lean)/.test(s)) continue;
    if (/\b(return|back to (the )?start|come back|starting position|lower (it |them |your |the )?(back )?(slowly|down|with control|under control)?$|^lower (slowly|back|down)|^relax|slowly lower (?!your (hips|body|chest)))/.test(s)) { if (n && keys.length > 1) { cur = clone(base); keys.push({ ...clone(base), t: 1.3, h: 0.2, _home: 1 }); } continue; }
    const single = /\b(one|left|right|top|opposite|other|single)\b/.test(s), up = /\b(lift|raise|bring|reach|extend|kick|swing|press|push|pull|float|drive|draw|hug|stretch|move|slide)\b/.test(s), patch = {}; let hit = false; const legOnly = /\b(legs?|knees?|foot|feet|heels?|thigh)\b/.test(s), armsIn = /\b(arms?|hands?|elbows?|dumbbells?|weights?|palms?|fist)\b/.test(s);
    // legs
    if (legOnly && !/\b(arms?|hands?)\b.*\b(knees?|leg|foot|toes?)\b/.test(s) || /\b(leg|knee)\b/.test(s) && armsIn && /opposite/.test(s)) {
      let g = null; const chest = /knees?[^,]*(to|toward|towards|into)[^,]*(chest|elbow|hip height|waist)|drive[^,]*knee|(lift|raise|bring)[^,]*\bknees?\b/.test(s) && !/straight/.test(s), curl = /heels?[^,]*(toward|to|up to)[^,]*(glute|butt|bottom|seat|buttock)|bend[^,]*knees?/.test(s) && !/\bhips? back|squat/.test(s), out = /(out )?to the side|outward|sideways|apart|away from|open/.test(s), back = /\b(back|behind)\b/.test(s) && !/your back|back (flat|straight)/.test(s), line = /lift|raise|extend|kick|swing|float|straighten/.test(s) && /\b(leg|legs|foot|feet|thigh)\b/.test(s);
      if (chest) g = pos === 'plank' || pos === 'quad' ? { t: [62, 5], s: [-48, 3], an: -10 } : lying ? leg(118, 110) : leg(pos === 'chair' ? 112 : 100, 98); else if (pos === 'side' && (line || out)) g = { t: [0, 40], s: [0, 40], c: 1, an: 0 }; else if (pos === 'quad' && (line || back)) g = out ? { t: [0, 62], s: [-88, 12], an: 0 } : { t: [-91, 2], s: [-90, 2], an: -20 }; else if (pos === 'plank' && line) g = { t: [-86, 4], s: [-86, 4], an: -20 };
      else if (pos === 'prone' && curl) g = leg(0, 95); else if (pos === 'prone' && line) g = leg(-16); else if (pos === 'supine' && out && /knees?/.test(s)) g = { ft: [0.11, 0, 0.43, 20], kd: [1, 0.6, 0.3] }; else if (pos === 'supine' && line) g = leg(/ceiling|straight up|90/.test(s) ? 86 : 45); else if (pos === 'chair' && /straight|extend|kick|lift/.test(s)) g = { t: [92, 4], s: [86, 4], an: 8 };
      else if (pos === 'stand' && out && line) g = { t: [0, 34], s: [0, 34], an: 4 }; else if (pos === 'stand' && back && line) g = leg(-26, 2); else if (pos === 'stand' && curl && single) g = { t: [0, 4], s: [-98, 4], an: -20 }; else if (pos === 'stand' && line) g = leg(52); else if (pos === 'sit' && line) g = { t: [108, 4], s: [108, 4], an: 0 };
      if (g) { hit = true; bal = false; const two = /\bboth\b|\blegs\b|\bknees\b/.test(s) && !single && pos !== 'stand' && pos !== 'plank' && pos !== 'quad'; if (two) { delete cur.lL; delete cur.lR; patch.legs = g; } else { SPLIT(); patch[work] = g; if (pos === 'stand') { patch[work === 'lL' ? 'lR' : 'lL'] = stance; patch.pel = [0, 0.953, -0.01]; } one = true; } }
    }
    // the whole body going down or up
    if (!hit && pos === 'stand') {
      if (/step (forward|back|to)|lunge/.test(s) && !/step back to|step back in/.test(s)) { const bk = /back/.test(s), sd = /side/.test(s), z = bk ? -0.92 : 0.78; delete cur.legs; if (sd) Object.assign(patch, { lL: { ft: [0.72, 0, 0, 12] }, lR: { ft: [0.13, 0, 0, 8] }, pel: [0.4, 0.62, -0.2], tor: [30] }); else Object.assign(patch, bk ? { lL: { ft: [0.1, 0, z, 2], mode: 'ball' }, lR: { ft: [0.1, 0, 0, 4] }, pel: [0, 0.52, -0.42], tor: [8] } : { lL: { ft: [0.1, 0, z, 4] }, lR: { ft: [0.1, 0, -0.13, 2], mode: 'ball' }, pel: [0, 0.52, 0.365], tor: [5] }); patch.lift = 0.1; bal = false; one = true; hit = true; }
      else if (/squat|(lower|sink|sit|drop)[^,]*(hips|down|back|body)|bend (both |your |the )*knees/.test(s)) { const half = /slight|little|quarter|half|mini|partial/.test(s); Object.assign(patch, half ? { pel: [0, 0.78, -0.16], tor: [20], nk: [-12] } : { pel: [0, 0.5, -0.25], tor: [27], sp: [6], nk: [-22] }); if (!wt && base.arms === HANG) patch.arms = REACH; hit = true; }
      else if (/hinge|bend (forward|over|at (the|your) (hips|waist))|fold|lean forward|push your hips back|hips back/.test(s)) { Object.assign(patch, { pel: [0, 0.87, -0.24], tor: [66], nk: [-22], arms: wt || !/hips/.test(JSON.stringify(cur.arms || '')) ? { u: [2, 6], f: [4, 4], n: 'in', gr: wt ? 1 : 0.1 } : cur.arms }); hit = true; }
      else if (/heels? (off|up)|(raise|lift|rise)[^,]*(heels|toes|tiptoe|balls of)/.test(s)) { Object.assign(patch, { legs: { ft: [0.12, 0, 0, 5], mode: 'ball', an: -42, toe: 45 }, pel: [0, 1.03, 0.05] }); bal = false; hit = true; }
      else if (/stand (up|tall|back)|straighten (up|your legs|your knees)|drive up|push (up|through)|rise/.test(s)) { const { legs, lL, lR, pel, tor, sp, nk } = base; ['lL', 'lR', 'legs', 'tor', 'sp', 'nk'].forEach(k => delete cur[k]); Object.assign(patch, JSON.parse(JSON.stringify({ legs, lL, lR, pel, tor, sp, nk }))); hit = true; }
    }
    if (!hit && pos === 'supine' && /(lift|raise|push|press|drive)[^,]*(hips|pelvis|bottom|butt|glutes)/.test(s)) { Object.assign(patch, clone(BY.bridge.mo.keys[1])); delete patch.t; delete patch.h; hit = true; }
    // the trunk
    if (!hit && /(lift|raise|curl|peel)[^,]*(head|shoulders?|chest|upper (body|back)|torso)/.test(s) && !/shoulder (height|level)/.test(s)) { if (pos === 'supine') Object.assign(patch, { tor: [-80], sp: [34], nk: [18], pel: [0, 0.112, 0], rest: { pelvis: 0 } }); else if (pos === 'prone') Object.assign(patch, { sp: [-26], nk: [-12] }); hit = lying; }
    if (/\b(rotate|twist|turn)\b/.test(s) && !/(palms?|hands?|arms?|toes|head|foot|feet|thumbs?)\b/.test(s)) { patch.sp = [(cur.sp || [0])[0], 0, 38]; patch.nk = [(cur.nk || [0])[0], 0, 12]; bal = false; one = hit = true; } else if (/(lean|bend|tilt|reach)[^,]*(to (the|your|one) (left|right |other )?side|sideways)/.test(s) && !legOnly && pos !== 'side') { patch.sp = [0, -32]; patch.nk = [0, -6]; if (pos === 'stand') patch.pel = [0.04, 0.95, -0.01]; bal = false; one = hit = true; }
    else if (/\barch\b/.test(s) && !/(do not|don.t|without|avoid)/.test(s)) { patch.sp = [-22]; hit = true; } else if (/\bround\b[^,]*(back|spine)/.test(s)) { patch.sp = [34]; patch.nk = [20]; hit = true; } else if (pos !== 'stand' && !lying && /lean (back|forward)|fold forward|bend forward|reach[^,]*(toes|feet)/.test(s)) { patch.tor = [(cur.tor ? cur.tor[0] : 0) + (/back/.test(s) ? -22 : 32)]; if (!/back/.test(s)) patch.sp = [26]; hit = true; }
    if (/\bhead\b|\bneck\b|\bchin\b/.test(s) && /turn|tilt|rotate|tuck|nod|look/.test(s)) { patch.nk = /tuck|nod|down/.test(s) ? [22] : /tilt|ear/.test(s) ? [0, 28] : [0, 0, 50]; one = !/tuck|nod|down/.test(s); hit = true; }
    // arms
    if ((armsIn || pos === 'sit' && /reach[^,]*(toes|feet|ankles)/.test(s)) && (up || /curl|bend|straighten|lower|open|spread|circle|cross|squeeze/.test(s)) && !(pos === 'plank' && !/(lift|reach|raise)/.test(s))) {
      let a = null; if (pos === 'sit' && /(toes|feet|ankles|shins)/.test(s)) a = { at: 'shin.s', p: [0, -0.3, 0.07], n: [0, 0, -1], hf: [0, -1, 0.1], palm: 1 }; else if (/curl|bend[^,]*elbows?|toward[^,]*shoulders?/.test(s) && !/behind/.test(s)) a = { u: [off + 12, 6], f: [off + 148, 2], n: 'back', gr: wt ? 1 : 0.6 }; else if (/overhead|above (your )?head|ceiling|straight up|\bup high|over your head/.test(s)) a = lying && /ceiling|straight up/.test(s) ? arm(90) : arm(pos === 'prone' ? 188 : 176, 8); else if (/to (the|your) sides?|out(ward)? to|sideways|shoulder height at|apart|open|spread/.test(s)) a = lying ? { u: [pos === 'supine' ? 92 : -90, 76], f: [pos === 'supine' ? 92 : -92, 74], n: pos === 'supine' ? 'up' : 'down', gr: 0.15 } : side(); else if (/(pull|row|squeeze|draw)[^,]*(back|ribs|waist|elbows|sides|blades)/.test(s)) a = { u: [off - 40, 14], f: [off + 80, 2], n: 'in', gr: 0.9 }; else if (/forward|in front|away from (you|your chest)|shoulder (height|level)|straight out|out in front/.test(s)) a = pos === 'quad' || pos === 'plank' ? { u: [90, 4], f: [90, 2], n: 'in', gr: 0.1 } : arm(pos === 'prone' ? 182 : 88); else if (/\b(behind|backward)/.test(s)) a = arm(-34, 8); else if (/^(raise|lift|reach|press|extend)/.test(s) && !hit) a = pos === 'quad' || pos === 'plank' ? { u: [90, 4], f: [90, 2], n: 'in', gr: 0.1 } : arm(170, 8);
      if (a) { if (wt) a.gr = 1; if (single || ((pos === 'quad' || pos === 'plank') && !/\bboth\b/.test(s))) { ARMS(); patch[/opposite/.test(s) || work === 'lR' ? 'aR' : /left/.test(s) || !one ? 'aL' : 'aR'] = a; one = true; if (pos === 'quad' || pos === 'plank') bal = false; } else { delete cur.aL; delete cur.aR; patch.arms = a; } hit = true; }
    }
    if (hit) put(patch, keys[keys.length - 1]._home ? {} : {});
  }
  if (!n) return null; while (keys.length > 2 && keys[keys.length - 1]._home) keys.pop(); if (keys.length > 6) keys.length = 6; for (const k of keys) { delete k._home; if (k.lL || k.lR) if (!(k.lL && k.lR) && !k.legs) return null; }
  const mo = { cam: one && pos === 'stand' ? [30, 8] : B.cam, props: [...(B.props || []), ...(wt ? DB2 : [])], keys, custom: 1 }; if (B.flip) mo.flip = 1; if (bal === false || pos === 'sit' || pos === 'side') mo.bal = false; if (wt) mo.load = LOAD2; if (hold && n <= 2) { mo.hold = true; } return { motion: mo, per: one, sure: Math.min(0.85, 0.62 + 0.08 * n) };
}
export const compose = (name, text) => combine(name) || fromSteps(name, text || '');
