// MobileDAW 2's mixer, its only mixer view: one strip per track, then the master, each with its name in the track colour, a tall fader with
// a round thumb, its level meter, a pan ring, Mute / Solo / Rekam, and the track's kind at the bottom (tap = select, the strip lights up).
import { h, clamp, menu, modal, knob, ask } from '../ui.js';
import * as P from '../project.js';
import { MASTER, RET0 } from '../engine.js';
import { checkpoint } from '../history.js';
import { gestureTiming } from '../gesture.js';
import { tone } from '../theme.js';
const { state } = P;
const VMAX = 1.4, meterFrac = (lv) => clamp((20 * Math.log10(Math.max(lv, 1e-4)) + 60) / 66, 0, 1);
let root = null, list = null, strips = [], sig = '';

const ICON = {
  midi: '<path d="M4 5h16v14H4zM8 5v14M12 5v14M16 5v14"/><path d="M6.6 5v7.5M10.6 5v7.5M14.6 5v7.5M18.2 5v7.5" stroke-width="2.4"/>',
  drum: '<path d="M4 5h4v4H4zM10 5h4v4h-4zM16 5h4v4h-4zM4 11h4v4H4zM10 11h4v4h-4zM16 11h4v4h-4zM4 17h4v2H4zM10 17h4v2h-4zM16 17h4v2h-4z"/>',
  audio: '<path d="M3 12h2M6.5 8v8M9.5 5v14M12.5 9v6M15.5 6.5v11M18.5 10v4"/>',
  bus: '<path d="M5 19V10M9.5 19V5M14 19v-7M18.5 19V8"/>',
};
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// the tracks, then the Master (the return channels A / B live in "Mixer lengkap", not here)
const order = () => { const o = []; state.tracks.forEach((t, i) => { if (t.kind !== 'auto') o.push(i); }); state.returns.forEach((_, k) => o.push(RET0 + k)); o.push(MASTER); return o; };   // tracks, the return channels, the Master (Ableton's order)
const colorOf = (i) => tone(i === MASTER ? (state.master.color || '#c9c9cf') : i >= RET0 ? (state.returns[i - RET0].color || '#a89be0') : state.tracks[i].color);   // the theme's own treatment of track colours
const nameOf = (i) => (i === MASTER ? 'Master' : P.tr(i).name);
const dbTxt = (v) => (v > 1e-4 ? (20 * Math.log10(v)).toFixed(1) : '-∞');

// a control dragged along one axis (relative), double tap = its default
function drag(el, axis, get, set, reset, span) {
  let d = null, last = 0;
  el.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); el.setPointerCapture(e.pointerId);
    const now = performance.now(); if (now - last < gestureTiming().dtapMs) { checkpoint(); reset(); last = 0; return; } last = now;
    d = { p: axis === 'y' ? e.clientY : e.clientX, u: get(), moved: false };
  });
  el.addEventListener('pointermove', (e) => {
    if (!d) return; const q = axis === 'y' ? d.p - e.clientY : e.clientX - d.p, sp = span(); if (!d.moved && Math.abs(q) < 3) return;
    if (!d.moved) { d.moved = true; checkpoint(); } set(clamp(d.u + q / sp, 0, 1));
  });
  const end = () => { d = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

// the name of a strip's output: the Master or an FX track
const outName = (t) => (t && t.out >= 0 && state.returns[t.out] ? state.returns[t.out].name || 'FX ' + (t.out + 1) : 'Master');
// a tap on a track's name: where it goes (Master or an FX track) and its sends
function routeMenu(i, r) {
  const t = state.tracks[i]; if (!t) return;
  const sends = (t.send || [0, 0]);
  menu([
    { label: 'OUTPUT', dim: true },
    { label: 'Master', check: !(t.out >= 0), fn: () => { checkpoint(); P.setOut(i, -1); update(); } },
    ...state.returns.map((q, k) => ({ label: q.name || 'FX ' + (k + 1), check: t.out === k, fn: () => { checkpoint(); P.setOut(i, k); update(); } })),
    { sep: true },
    ...[0, 1].map((k) => ({ label: 'Send ' + 'AB'[k] + ': ' + Math.round((sends[k] || 0) * 100) + ' %\u2026', fn: () => ask('Send ' + 'AB'[k] + ' (%)', Math.round((sends[k] || 0) * 100), (v) => { if (Number.isFinite(+v)) { checkpoint(); P.setSend(i, k, clamp(+v / 100, 0, 1)); update(); } }, 'number') })),
  ], r.left, r.bottom + 4);
}
function strip(i) {
  const isT = i < MASTER, t = P.tr(i), kind = isT ? t.kind : 'bus';
  const name = h('button', { class: 'm2-name' }), ic = h('i', { class: 'm2-ic' }); ic.innerHTML = svg(ICON[kind] || ICON.midi);
  // fader with its dB scale and the stereo meter beside it
  const scale = h('div', { class: 'm2-scale', 'aria-hidden': 'true' }, ...[6, 0, -6, -12, -24, -48].map((db) => h('span', { style: `--u:${Math.sqrt(clamp(Math.pow(10, db / 20) / VMAX, 0, 1)).toFixed(4)}` }, db > 0 ? '+' + db : String(db))));
  const fad = h('div', { class: 'm2-fad', 'aria-label': 'Volume' }, h('i', { class: 'trk' }), h('i', { class: 'fill' }), h('em'));
  // the gain meter: two channel slots always visible, the level, a falling peak line and a clip light
  const met = h('div', { class: 'm2-met' }, h('span', { class: 'ch' }, h('i'), h('b')), h('span', { class: 'ch' }, h('i'), h('b')), h('em', { class: 'clip' })), db = h('div', { class: 'm2-db' }), pkv = h('div', { class: 'm2-pkv', title: 'Puncak level (dBFS)' }, '-\u221e');
  // pan: the same ring knob as the track header (drag sideways, double tap = centre), its value beside it
  const pan = h('div', { class: 'm2-pan u2ring', 'aria-label': 'Pan' }, h('i')), pv = h('span', { class: 'm2-pv' });
  // Ableton's mixer section as rings: Send A / B (tracks), Pan, Width - each a small ring with its name and value under it
  const ring = (label, uni) => { const r = h('div', { class: 'm2-kr u2ring' + (uni ? ' uni' : ''), 'aria-label': label }, h('i')), v = h('span', { class: 'm2-kv' }); return { r, v, el: h('div', { class: 'm2-k' }, r, h('span', { class: 'm2-kl' }, label), v) }; };
  const sA = isT ? ring('Send A', true) : null, sB = isT ? ring('Send B', true) : null, wd = ring('Width');   // sends: one-sided arcs from the left (Live); Width / Pan: from the centre
  const panCell = h('div', { class: 'm2-k' }, pan, h('span', { class: 'm2-kl' }, 'Pan'), pv);
  const on = h('button', { class: 'm2-b m2-m', 'aria-label': 'Mute' }, 'M'), solo = h('button', { class: 'm2-b m2-s', 'aria-label': 'Solo' }, 'S'), rec = h('button', { class: 'm2-b m2-r', 'aria-label': 'Rekam' }, h('i'));
  const el = h('div', { class: 'm2-strip' + (isT ? '' : ' bus') },
    h('div', { class: 'm2-head' }, ic, name),
    h('div', { class: 'm2-info' }, h('span', { class: 'm2-out' }), h('span', { class: 'm2-fx' })),
    h('div', { class: 'm2-mid' }, scale, fad, met), h('div', { class: 'm2-read' }, db, pkv),
    h('div', { class: 'm2-ks' }, ...(sA ? [sA.el, sB.el] : [h('div', { class: 'm2-k ph' }), h('div', { class: 'm2-k ph' })]), panCell, wd.el),   // no sends on a return / the Master: the same room, so every fader lines up
    h('div', { class: 'm2-row' }, ...(isT ? [on, solo, rec] : i === MASTER ? [h('span', { class: 'm2-out' }, 'Output')] : [on, h('span', { class: 'm2-out' }, 'Return')])));   // a return can be muted (Live's return Activator); the Master has none
  el.style.setProperty('--tc', colorOf(i));
  drag(fad, 'y', () => Math.sqrt(clamp(P.tr(i).vol / VMAX, 0, 1)), (u) => { P.setVol(i, u * u * VMAX); paint(s); }, () => { P.setVol(i, 1); paint(s); }, () => Math.max(60, fad.clientHeight - 20));
  drag(pan, 'x', () => (clamp(P.tr(i).pan || 0, -1, 1) + 1) / 2, (u) => { P.setPan(i, Math.round((u * 2 - 1) * 100) / 100); paint(s); }, () => { P.setPan(i, 0); paint(s); }, () => 120);
  for (const [k, q] of [[0, sA], [1, sB]]) if (q) drag(q.r, 'y', () => clamp(((P.tr(i).send || [0, 0])[k]) || 0, 0, 1), (u) => { P.setSend(i, k, Math.round(u * 100) / 100); paint(s); }, () => { P.setSend(i, k, 0); paint(s); }, () => 120);
  drag(wd.r, 'y', () => clamp((P.tr(i).width ?? 1) / 2, 0, 1), (u) => { P.setWidth(i, Math.round(u * 200) / 100); paint(s); }, () => { P.setWidth(i, 1); paint(s); }, () => 120);
  on.onclick = () => { if (isT) P.toggleMute(i); else if (i >= RET0) P.toggleReturnMute(i - RET0); paint(s); };
  solo.onclick = () => { P.toggleSolo(i); paint(s); };
  rec.onclick = () => { P.toggleArm(i); paint(s); };
  name.onclick = () => { P.selectTrack(i); if (isT) routeMenu(i, name.getBoundingClientRect()); };
  const s = { i, el, name, fad, met, db, pkv, pan, pv, sA, sB, wd, on, solo, rec, kindB: ic, lv: [0, 0], pkDb: -Infinity, pkT: 0 };
  paint(s); return s;
}
function paint(s) {
  const t = P.tr(s.i); if (!t) return;
  if (s.name.textContent !== nameOf(s.i)) s.name.textContent = nameOf(s.i);
  const u = Math.sqrt(clamp(t.vol / VMAX, 0, 1)); s.fad.style.setProperty('--u', u.toFixed(4)); s.db.textContent = dbTxt(t.vol);
  const pn = clamp(t.pan || 0, -1, 1); s.pan.style.setProperty('--a', (pn * 135).toFixed(1) + 'deg'); const pr = Math.round(pn * 50); s.pv.textContent = pr === 0 ? 'C' : Math.abs(pr) + (pr < 0 ? 'L' : 'R');
  const arc = (q, u, txt) => { q.r.style.setProperty('--a', ((u - 0.5) * 270).toFixed(1) + 'deg'); q.r.style.setProperty('--u', u.toFixed(3)); if (q.v.textContent !== txt) q.v.textContent = txt; };
  for (const [k, q] of [[0, s.sA], [1, s.sB]]) if (q) { const v = clamp(((t.send || [0, 0])[k]) || 0, 0, 1); arc(q, v, Math.round(v * 100) + '%'); }
  { const w = clamp(t.width ?? 1, 0, 2); arc(s.wd, w / 2, Math.round(w * 100) + '%'); }
  s.on.classList.toggle('on', !!t.mute); s.solo.classList.toggle('on', !!t.solo);
  if (s.i < MASTER) { const can = ['audio', 'midi', 'drum'].includes(t.kind); s.rec.classList.toggle('on', !!t.arm); s.rec.disabled = !can; }
  s.el.classList.toggle('sel', state.sel.track === s.i); s.el.classList.toggle('muted', !!t.mute);
  { const o = s.el.querySelector('.m2-info .m2-out'), f = s.el.querySelector('.m2-info .m2-fx'), n = (t.devices || []).length;   // where it goes, how many effects
    const ot = s.i === MASTER ? 'Output' : s.i >= RET0 ? 'Master' : outName(t); if (o.textContent !== ot) { o.textContent = ot; o.title = 'Output ke ' + ot; }
    const ft = n ? n + ' FX' : ''; if (f.textContent !== ft) f.textContent = ft; f.hidden = !n; }
}

export function build() {
  if (!root) return;
  strips = order().map(strip); list.replaceChildren(...strips.map((s) => s.el));
  sig = order().join(',');
}
export function update() { if (!root) return; if (order().join(',') !== sig) build(); for (const s of strips) { s.el.style.setProperty('--tc', colorOf(s.i)); paint(s); } }
export function frame() {
  if (!root || root.hidden) return;
  const now = performance.now();
  for (const s of strips) {
    s.pk = s.pk || [0, 0]; s.clip = s.clip || 0;
    for (let ch = 0; ch < 2; ch++) {   // instant attack, a gentle release; the peak holds, then falls
      const lv = (state.meters[s.i * 2 + ch] || 0) / 1000, f = meterFrac(lv); s.lv[ch] = f > s.lv[ch] ? f : Math.max(f, s.lv[ch] - 0.02);
      s.pk[ch] = f >= s.pk[ch] ? f : Math.max(f, s.pk[ch] - 0.004);
      if (lv >= 1) s.clip = now;
      const slot = s.met.children[ch], bar = slot.firstChild, pk = slot.lastChild, hgt = (s.lv[ch] * 100).toFixed(1) + '%', pkb = (s.pk[ch] * 100).toFixed(1) + '%';
      if (bar.style.height !== hgt) bar.style.height = hgt; if (pk.style.bottom !== pkb) pk.style.bottom = pkb; pk.style.opacity = s.pk[ch] > 0.02 ? '1' : '0';
    }
    s.met.lastChild.classList.toggle('on', now - s.clip < 1500);
    { // the peak level in dB, held 1.5 s (tap the meter's number to see what the track really reaches)
      const lv = Math.max(state.meters[s.i * 2] || 0, state.meters[s.i * 2 + 1] || 0) / 1000, d = lv > 1e-5 ? 20 * Math.log10(lv) : -Infinity;
      if (d >= s.pkDb || now - s.pkT > 1500) { s.pkDb = d; s.pkT = now; }
      const tx = s.pkDb > -90 ? (s.pkDb > 0 ? '+' : '') + s.pkDb.toFixed(1) : '-\u221e'; if (s.pkv.textContent !== tx) { s.pkv.textContent = tx; s.pkv.classList.toggle('hot', s.pkDb > -1); }
    }
  }
}
export function show(on) { if (root) { root.hidden = !on; if (on) update(); } }
export const visible = () => !!root && !root.hidden;
export function initMixer2(host) {
  list = h('div', { class: 'm2-list' });
  root = h('section', { id: 'mix2', hidden: true }, list);
  host.append(root);
  P.onChange((w) => { if (w === 'tracks' || w === 'all') build(); else if (w === 'mix' || w === 'sel') update(); });
  window.addEventListener('themechange', () => update());
  build();
}
