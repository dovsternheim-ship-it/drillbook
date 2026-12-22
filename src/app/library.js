// The exercise library: browse, search, watch, and add to a routine. Also used to choose the movement for an exercise.
import { LIB, BY } from '../lib/index.js';
import { search, match } from './match.js';
const CATS = ['Legs', 'Glutes & hamstrings', 'Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Full body', 'Cardio', 'Warm-up', 'Stretch', 'Yoga', 'Rehab & balance'];
const st = { q: '', cat: 'All', gear: false, y: 0 };

export function libraryView(root, d) {
  const { esc, ICON, picker } = d, s = picker ? { q: '', cat: 'All', gear: false } : st;
  const near = picker ? [...new Map([match(picker.name), ...search(picker.name.replace(/\([^)]*\)/g, '')).slice(0, 3).map(e => ({ id: e.id }))].filter(Boolean).map(m => [m.id, BY[m.id]])).values()] : [];
  root.innerHTML = `<div class="${picker ? 'pickwrap' : 'wrap'} stack lib">
    ${picker ? `<div style="display:flex;justify-content:space-between;gap:10px;align-items:start"><div><div class="eyebrow">Movement for</div><h2>${esc(picker.name)}</h2></div><button class="iconbtn" data-close aria-label="Close">${ICON.close}</button></div>`
      : `<div class="ov-head" style="margin:0"><h1>Exercises</h1><p class="muted" style="margin:0">${LIB.length} exercises and stretches. Tap one to see how to set up and move.</p></div>`}
    <div class="libhead"><input class="search" type="search" placeholder="Search by name, muscle or equipment" aria-label="Search exercises" value="${esc(s.q)}" autocomplete="off" enterkeyhint="search">
      <div class="chips" role="group" aria-label="Filter">${['All', ...CATS].map(c => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${s.cat === c}">${esc(c)}</button>`).join('')}</div>
      <label class="check small"><input type="checkbox" data-gear ${s.gear ? 'checked' : ''}> No equipment needed</label></div>
    <div class="libres" aria-live="polite"></div></div>${picker ? '' : d.tabs('library')}`;
  const res = root.querySelector('.libres'), inp = root.querySelector('.search');
  const card = e => `<button class="ex" data-ex="${e.id}"><span class="thumb" data-t="${e.id}"></span><span class="ex-n">${esc(e.name)}</span><span class="ex-m">${esc(e.m.slice(0, 2).join(', '))}</span></button>`;
  const draw = () => {
    let list = s.q.trim() ? search(s.q) : LIB; if (s.cat !== 'All') list = list.filter(e => e.cat === s.cat); if (s.gear) list = list.filter(e => !e.eq.length);
    const groups = s.q.trim() ? [[list.length + (list.length === 1 ? ' match' : ' matches'), list]] : [...(near.length && s.cat === 'All' && !s.gear ? [['Closest to this exercise', near]] : []), ...CATS.map(c => [c, list.filter(e => e.cat === c)]).filter(g => g[1].length)];
    res.innerHTML = list.length ? groups.map(([n, l]) => `<section><div class="eyebrow">${esc(n)}</div><div class="exgrid">${l.map(card).join('')}</div></section>`).join('') : `<p class="muted">Nothing matches “${esc(s.q)}”. Try a shorter word, such as “row” or “hip”.</p>`;
    res.querySelectorAll('[data-t]').forEach(t => t.appendChild(d.thumb(t.getAttribute('data-t'))));
  };
  let wait; inp.oninput = () => { clearTimeout(wait); wait = setTimeout(() => { s.q = inp.value; draw(); }, 90); };
  root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { s.cat = b.getAttribute('data-cat'); root.querySelectorAll('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); });
  root.querySelector('[data-gear]').onchange = ev => { s.gear = ev.target.checked; draw(); };
  res.onclick = ev => { const b = ev.target.closest('[data-ex]'); if (!b) return; const id = b.getAttribute('data-ex'); if (picker) picker.done(id); else detail(d, id); };
  if (picker) root.querySelector('[data-close]').onclick = picker.close; else d.wireTabs(); draw();
}

export function detail(d, id) {
  const { esc, ICON } = d, e = BY[id], time = e.hold || e.cat === 'Cardio'; let still = false;
  d.sheet(`<div style="display:flex;justify-content:space-between;gap:10px;align-items:start"><div><div class="eyebrow">${esc(e.cat)}</div><h2>${esc(e.name)}</h2><div class="small muted">${esc(e.m.join(', '))}</div></div><button class="iconbtn" id="x" aria-label="Close">${ICON.close}</button></div>
    <div class="fig-box" id="fb"></div>
    <div class="seg" role="group" aria-label="What to show"><button id="sMove" aria-pressed="true">Movement</button><button id="sStart" aria-pressed="false">Starting position</button></div>
    <div class="meta" style="display:flex;gap:6px;flex-wrap:wrap">${(e.eq.length ? e.eq : ['No equipment']).map(x => `<span class="pill">${esc(x)}</span>`).join('')}${e.per ? '<span class="pill">One side at a time</span>' : ''}</div>
    <ol>${e.how.map(x => `<li>${esc(x)}</li>`).join('')}</ol>${e.tip ? `<div class="tip">${esc(e.tip)}</div>` : ''}
    <div class="fields"><label class="field">Sets<input id="lS" type="number" inputmode="numeric" min="1" max="20" value="${e.hold ? 1 : 3}"></label><label class="field">${time ? 'Seconds' : 'Reps'}${e.per ? ' each side' : ''}<input id="lA" type="number" inputmode="numeric" min="1" max="3600" value="${time ? 30 : 10}"></label></div>
    <div style="display:flex;gap:10px"><button class="btn ghost" id="lAdd" style="flex:1">Add to a routine</button><button class="btn" id="lGo" style="flex:1">Do it now</button></div>`, () => {
    const $ = q => document.getElementById(q), h = d.Coach.mount($('fb'), id, { label: 'Coach showing ' + e.name }), set = v => { still = v; h.still(v); if (!v) h.restart(); $('sMove').setAttribute('aria-pressed', !v); $('sStart').setAttribute('aria-pressed', v); };
    const n = (q, a, b, z) => Math.max(a, Math.min(b, parseInt($(q).value, 10) || z)), val = () => ({ sets: n('lS', 1, 20, 1), amount: n('lA', 1, 3600, 10), time });
    $('x').onclick = d.closeSheet; $('sMove').onclick = () => set(false); $('sStart').onclick = () => set(true); $('lGo').onclick = () => d.start(id, val()); $('lAdd').onclick = () => d.addTo(id, val());
  });
}
