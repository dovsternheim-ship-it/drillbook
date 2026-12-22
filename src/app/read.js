// Turns what was read into a routine: every exercise gets its movement, numbers and sides.
import { Parser } from './parser.js';
import { match } from './match.js';
import { compose } from './compose.js';
import { BY } from '../lib/index.js';
const known = n => { const m = match(n); return !!m && m.by === 'name'; };
export const parsePlan = (lines, opts) => Parser.parse(lines, { ...opts, known });
// one-sided moves people usually count across both legs
const SWAPS = new Set('lunge dblunge reverselunge dbreverselunge walkinglunge sidelunge cossack curtsylunge stepup dbstepup'.split(' '));
const LOAD = /\b(?:@|at|with|using)\s*(\d+(?:\.\d+)?\s*(?:lb|lbs|kg|kgs|pounds?|kilos?)\b)/i;
// choose the movement: the library when it knows the exercise, otherwise one built from the written steps
export function assign(e) {
  const text = [(e.steps || []).join(' '), e.desc || ''].join(' ').trim(), m = match(e.name, text + ' ' + (e.tips || []).join(' ')); delete e.motion; e.pattern = null; e.fit = null;
  if (m && (m.by === 'name' || m.score >= 0.86)) { e.pattern = m.id; e.fit = 'exact'; }
  else { const c = compose(e.name, text); if (c && (!m || c.sure > m.score)) { e.motion = c.motion; e.oneSide = !!c.per; e.pattern = c.like || (m && m.id) || 'mountain'; e.fit = 'steps'; } else if (m) { e.pattern = m.id; e.fit = 'close'; } else { e.pattern = 'mountain'; e.fit = 'none'; } }
  return e;
}
// routines saved by the first version: same exercises, new movements
export function upgrade(r, fromOld) {
  if (r.v === 3) return false; for (const w of r.workouts || []) for (const e of w.exercises || []) { const was = e.pattern, sides = e.perSide; e.pattern = null; if (e.patternLocked && fromOld(was)) { e.pattern = fromOld(was); e.fit = 'exact'; } else { assign(e); if (e.fit === 'none' && fromOld(was)) { e.pattern = fromOld(was); e.fit = 'close'; } } finish(e); e.perSide = sides; }
  r.v = 3; return true;
}
export function finish(e) {
  if (!e.pattern && !e.motion) assign(e); const L = BY[e.pattern] || {};
  if (!e.perSide && ((L.per && (L.hold || !SWAPS.has(e.pattern)) && !e.motion) || (e.motion && e.oneSide)) && !/\b(alternat|total)/i.test(e.name + ' ' + (e.doseText || ''))) e.perSide = true;
  if (!e.reps && !e.seconds) { if (L.hold) e.seconds = [30, 30]; else if (L.cat === 'Cardio') e.seconds = [30, 30]; else e.reps = [10, 10]; e.guess = true; }
  if (e.include == null) e.include = !e.optional; if (!e.breath) e.breath = Parser.breathCue((e.steps || []).join(' ') + ' ' + e.name); const w = [e.doseText, e.name].join(' ').match(LOAD); if (w && !e.load) e.load = w[1]; return e;
}
