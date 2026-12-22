// Reading plans and matching names to movements.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Lines } from '../src/app/lines.js'; import { parsePlan, finish, assign, upgrade } from '../src/app/read.js'; import { match } from '../src/app/match.js'; import { compose } from '../src/app/compose.js'; import { LIB, BY } from '../src/lib/index.js';
const read = t => parsePlan(Lines.fromText(t), { fileName: 'plan' }).workouts.map(w => (w.exercises.forEach(finish), w)), flat = t => read(t).flatMap(w => w.exercises), amt = e => e.sets + 'x' + (e.reps ? e.reps.join('-') : e.seconds.join('-') + 's');

test('every library entry is complete and finds itself', () => {
  assert.ok(LIB.length >= 300); for (const e of LIB) { assert.ok(e.how.length >= 2 && e.m.length && e.mo.keys.length && e.mo.cam, e.id); const m = match(e.name, e.how.join(' ')); assert.ok(m && BY[m.id].name === BY[e.id].name || ['squathold', 'deepsquathold'].includes(e.id), e.id + ' -> ' + (m && m.id)); }
});
test('names people write', () => {
  const T = { 'DB Goblet Squats': 'goblet', 'Dumbell RDLs': 'rdl', '1-arm DB row (each side)': 'onearmrow', 'Mountian climbers': 'mountainclimbers', 'Mt climbers': 'mountainclimbers', 'Jumping jaks': 'jumpingjacks', 'Pushups': 'pushup', 'Bulgarian split squats w/ dumbbells': 'dbbulgarian', 'Glute bridge march': 'marchbridge', 'Side plank from knees': 'kneesideplank', "Child's pose": 'childspose', 'Figure-4 glute stretch': 'figure4', 'Seated leg curl': 'legcurl', 'KB swings': 'kbswing', 'Star jumps': 'jumpingjacks', 'Warrior 3': 'warrior3' };
  for (const n in T) assert.equal((match(n) || {}).id, T[n], n); assert.equal(match('Exercise 3'), null);
});
test('the written position decides between movements with one name', () => {
  assert.equal(match('Hamstring stretch', 'Lie on your back. Loop a towel around one foot and raise the leg.').id, 'hamstringlying'); assert.equal(match('Leg raises', 'Lie on your side with legs straight. Lift the top leg.').id, 'sidelegraise'); assert.equal(match('Exercise 1', 'Stand with feet shoulder width apart. Lower your hips back and down as if sitting in a chair. Push through your heels to stand.').id.includes('squat'), true);
});
test('sets, reps, times, sides, weights and rest', () => {
  const w = read('# Monday\nWarm-up\nJumping jacks 60 sec\nMain\n1. Bench press 5x5 @ 185 lb\n2) Pull-ups: 4 x 6-8\nPush-ups 3 sets to failure\n- side plank 3x30s ea\nLunges, 3 sets, 10 reps per leg\nRest 90 seconds between sets'); assert.deepEqual(w.map(x => x.name), ['Warm-up', 'Main']); const e = w[1].exercises; assert.deepEqual(e.map(amt), ['5x5-5', '4x6-8', '3x12-12', '3x30-30s', '3x10-10']); assert.equal(e[0].load, '185 lb'); assert.equal(e[2].max, true); assert.ok(e[3].perSide && e[4].perSide); assert.equal(w[1].rest.sets, 90);
});
test('tables', () => { const e = flat('Exercise\tSets\tReps\tRest\nGoblet squat\t3\t12\t60 sec\nPlank\t3\t45 sec\t30 sec\nWalking lunges\t3\t10 each leg\t60 s'); assert.deepEqual(e.map(amt), ['3x12-12', '3x45-45s', '3x10-10']); assert.equal(e[2].perSide, true); });
test('therapy handouts with amounts inside sentences', () => { const e = flat('Home Exercise Program\nStraight leg raise\nLie on your back with one knee bent. Lift the straight leg 12 inches. Hold 5 seconds.\nRepeat 10 times on each side. Do 3 sets.\nClamshells\nLie on your side with knees bent. Lift the top knee.\nSets: 3  Reps: 15\nHamstring stretch\nSit on the floor with one leg out. Reach for your toes. Hold for 30 seconds. Repeat 3 times.'); assert.deepEqual(e.map(x => x.pattern), ['straightlegraise', 'clamshell', 'singlelegfold']); assert.deepEqual(e.map(amt), ['3x10-10', '3x15-15', '3x30-30s']); assert.equal(e[0].holdSec, 5); });
test('circuits', () => { const [w] = read('HIIT circuit\n4 rounds\n40 sec burpees\n20 squats\nRest 60 sec'); assert.equal(w.rounds, 4); assert.equal(w.rest.rounds, 60); assert.equal(w.exercises.length, 2); });
test('a plain list of names still makes a routine and says the amounts are guesses', () => { const e = flat("Morning stretch\n- Cat-cow\n- Child's pose\n- Cobra\n- Thread the needle"); assert.equal(e.length, 4); assert.ok(e.every(x => x.guess)); });
test('unknown exercises are built from two names or from the steps', () => {
  const a = assign({ name: 'Lunge with biceps curl' }); assert.equal(a.fit, 'steps'); assert.ok(a.motion.keys.length >= 2); const c = compose('Kneel reach', 'Kneel on a mat with both knees. Raise both arms overhead. Lean back slightly. Return to the start.'); assert.ok(c.motion.keys.length >= 3); assert.equal(assign({ name: 'Zorbing' }).fit, 'none');
});
test('routines saved by the first version keep working', () => {
  const r = { id: 'x', workouts: [{ exercises: [{ name: 'Mystery', pattern: 'row1arm', patternLocked: true, sets: 2, reps: [8, 8] }, { name: 'Squats', pattern: 'squat', sets: 3, reps: [10, 10], perSide: false }] }] }; upgrade(r, i => ({ row1arm: 'onearmrow' })[i] || i); assert.equal(r.workouts[0].exercises[0].pattern, 'onearmrow'); assert.equal(r.workouts[0].exercises[1].pattern, 'squat'); assert.equal(upgrade(r, i => i), false);
});
