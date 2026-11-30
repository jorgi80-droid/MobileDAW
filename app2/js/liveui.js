// Ableton Live style controls for device panels: value boxes, toggles, drop-downs, tabs, dark displays.
// Everything is a plain element with .update() so panels can refresh it after a preset / automation changes the value.
import { h, menu, toNorm, fromNorm, clamp, touchCtrl } from './ui.js';
import { gestureTiming } from './gesture.js';

// small label above a control (Live puts the name of a control above its box)
export const lvLab = (text, el, cls = '') => h('div', { class: 'lv-fl ' + cls }, h('span', { class: 'lv-lb' }, text), el);

// Value box: drag up / down to change, double tap = reset, long press = automation (onLong).
// p: parameter definition { min, max, def, curve, step } - a plain object is enough for values that are not engine parameters.
export function lvNum(p, get, set, fmt, o = {}) {
  const txt = h('span', { class: 'v' });
  const root = h('div', { class: 'lv-fld' + (o.fill ? ' fill' : '') + (o.cls ? ' ' + o.cls : ''), role: 'slider', tabindex: 0, 'aria-label': o.label || p.n || 'Nilai', style: o.w ? `min-width:${o.w}px;width:${o.w}px` : '' }, txt);
  const draw = () => {
    const v = get();
    txt.textContent = fmt(p, v);
    if (o.fill) root.style.setProperty('--f', String(toNorm(p, v)));
  };
  let st = null;
  root.addEventListener('pointerdown', (e) => {
    root.setPointerCapture(e.pointerId);
    st = { y: e.clientY, x: e.clientX, n: toNorm(p, get()), moved: false, fired: false, t: 0 };
    if (o.onLong) st.t = setTimeout(() => { if (st && !st.moved) { st.fired = true; o.onLong(root.getBoundingClientRect()); } }, gestureTiming().longMs);
  });
  root.addEventListener('pointermove', (e) => {
    if (!st || st.fired) return;
    const dy = st.y - e.clientY, dx = e.clientX - st.x;
    if (!st.moved && (Math.abs(dy) > 3 || Math.abs(dx) > 3)) { st.moved = true; clearTimeout(st.t); touchCtrl(o.onLong); }
    if (st.moved) {
      const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      set(fromNorm(p, st.n + d / (o.px || 150))); draw();
    }
  });
  const end = () => {
    if (!st) return;
    clearTimeout(st.t);
    if (!st.moved && !st.fired) {
      const now = performance.now();
      if (root._lt && now - root._lt < 320) { set(p.def); root._lt = 0; }
      else if (p.step && p.max - p.min <= 4 && !o.noCycle) { const v = get() + p.step; set(v > p.max ? p.min : v); root._lt = now; }
      else root._lt = now;
      draw();
    }
    st = null;
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', () => { if (st) clearTimeout(st.t); st = null; });
  root.update = draw; draw();
  return root;
}

// Toggle button (orange when on). get() -> boolean / 0|1, set(boolean)
export function lvTog(label, get, set, o = {}) {
  const b = h('button', { class: 'lv-btn' + (o.cls ? ' ' + o.cls : ''), 'aria-pressed': 'false', style: o.w ? `min-width:${o.w}px` : '' }, label);
  const draw = () => { const on = !!get(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  b.addEventListener('click', () => { set(!get()); draw(); });
  b.update = draw; draw();
  return b;
}

// Plain action button
export const lvBtn = (label, fn, o = {}) => h('button', { class: 'lv-btn' + (o.cls ? ' ' + o.cls : ''), style: o.w ? `min-width:${o.w}px` : '', onclick: fn }, label);

// Choice button group: only one is on (e.g. Sustain Mode, Octave 0 / -1 / -2). items: [{ label, title }]
export function lvChoice(items, get, set, o = {}) {
  const row = h('div', { class: 'lv-grp' + (o.cls ? ' ' + o.cls : '') });
  const bs = items.map((it, k) => h('button', { class: 'lv-btn', title: it.title || '', 'aria-label': it.title || it.label, onclick: () => { set(k); draw(); } }, it.label));
  const draw = () => { const c = get(); bs.forEach((b, k) => b.classList.toggle('on', k === c)); };
  row.append(...bs); row.update = draw; draw();
  return row;
}

// Drop-down: shows the current choice and a triangle; tap opens the popup list. items() -> [{ label, check?, value, sep?, dim? }]
export function lvSel(items, get, set, o = {}) {
  const txt = h('span', { class: 'v' }), root = h('button', { class: 'lv-fld sel' + (o.cls ? ' ' + o.cls : ''), style: o.w ? `min-width:${o.w}px;width:${o.w}px` : '' }, txt, h('i', { class: 'tri' }));
  const draw = () => { const cur = get(); const it = items().find((x) => x.value === cur); txt.textContent = o.show ? o.show(cur) : (it ? it.label : ''); };
  root.addEventListener('click', () => {
    const r = root.getBoundingClientRect(), cur = get();
    menu(items().map((it) => (it.sep ? { sep: true } : { label: it.label, dim: it.dim, check: it.value === cur, fn: () => { set(it.value); draw(); if (o.after) o.after(); } })), r.left, r.bottom + 1);
  });
  root.update = draw; draw();
  return root;
}

// Tab bar like the Sampler / Wavetable header: a tab is a box with an optional LED (orange = the section has something active).
export function lvTabs(tabs, cur, onSel, o = {}) {
  const row = h('div', { class: 'lv-tabs' + (o.cls ? ' ' + o.cls : '') });
  const bs = tabs.map((t, k) => {
    const led = t.led || t.lit ? h('i', { class: 'led' }) : null;
    const chk = t.check ? h('i', { class: 'chk' }) : null;
    const b = h('button', { class: 'lv-tab' + (k === cur ? ' on' : ''), onclick: (e) => { if (e.target.classList && e.target.classList.contains('chk') && t.onCheck) { t.onCheck(); paint(); return; } sel(k); } }, chk, led, t.label);
    return b;
  });
  const paint = () => tabs.forEach((t, k) => { const f = t.check || t.lit; if (f) bs[k].classList.toggle('lit', !!f()); });   // check = switch on the tab, lit = Live's LED (the section is in use)
  function sel(k) { cur = k; bs.forEach((b, m) => b.classList.toggle('on', m === k)); onSel(k); }
  row.append(...bs); row.update = paint; paint();
  row.select = sel;
  return row;
}

// Dark display with an orange / blue drawing, sharp at any pixel density. draw(g, w, h) gets a ready 2D context in CSS pixels.
// MobileDAW 2 (Material You): the display colours of the device cards follow the theme (the accent = primary instead of Live's orange / blue)
const tokC = new Map();
if (typeof window !== 'undefined') window.addEventListener('themechange', () => tokC.clear());
const tok = (k, d) => { let v = tokC.get(k); if (v === undefined) { try { v = (getComputedStyle(document.documentElement).getPropertyValue(k) || '').trim() || d; } catch (_) { v = d; } tokC.set(k, v); } return v; };
// the display itself is always dark (an Ableton device screen, in every theme: the light themes drew a pale grey screen the light curves vanished on);
// what is drawn on it takes the theme's accent (Material You)
// a display inside a module card draws in that card's one accent (--cc: the effect family's colour, the instrument track's colour),
// so its curve, its knobs' arcs and its switch are one colour (Material You: one tonal accent per surface); elsewhere the theme's accent
let dispAcc = null;
const HEX6 = /^#[0-9a-f]{6}$/i;
function cardAcc(c) {
  if (c._acc !== undefined) return c._acc;
  if (!c.isConnected) return null;   // not placed yet: ask again at the next paint
  const card = c.closest && c.closest('.u2c.v4'); let v = null;
  if (card) { try { v = getComputedStyle(card).getPropertyValue('--cc').trim(); } catch (_) { v = null; } if (!HEX6.test(v || '')) v = null; }
  return (c._acc = v);
}
// a display with its own paint (FLM panels) draws in its card's accent the same way
export function withCardAcc(c, fn) { const prev = dispAcc; dispAcc = cardAcc(c); try { return fn(); } finally { dispAcc = prev; } }
export const DISPC = { bg: '#141519', grid: '#2a2b30', grid2: '#3b3c42', ink: '#9b9ca4',   // hex: some drawings add an alpha suffix
  get or() { return dispAcc || tok('--accent', '#fdb443'); }, orD: '#7f67be', get bl() { return dispAcc || tok('--accent', '#62cffa'); }, sel: '#4a4458', selD: '#332d41' };
// the Wavetable look (Live's Wavetable, fxkit VI[11]) for any shape a control morphs: a stack of frames in perspective - the shape at 9
// steps of that control, thin and grey -, the current frame bright in the card's accent at its place, a position bar on the right.
// wave(u, N) -> N samples of the shape at u (0..1 along the stack); pos 0..1. o.norm: 'frame' (each frame at full height: the SHAPE
// moves - oscillators) or 'all' (one scale: the level moves too - transfer curves); o.on false = dimmed
export const lvStackBand = (hh) => { const H2 = Math.min(hh, 170); return [Math.round((hh - H2) / 2), H2]; };
export function lvStack(g, w, hh, wave, pos, o = {}) {
  const NF = 9, N = 160, frames = []; for (let f = 0; f < NF; f++) frames.push(wave(f / (NF - 1), N));
  const u = Math.max(0, Math.min(1, pos)), cur = wave(u, N), on = o.on !== false;
  const pk1 = (a) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
  const all = Math.max(0.05, ...frames.map(pk1), pk1(cur)), peak = (a) => (o.norm === 'all' ? all : (pk1(a) > 0.02 ? pk1(a) : 1));
  // a tall display (a tablet's rack) keeps the stack's proportions: a band of at most 170 px in its middle (lvStackBand)
  const [y0, H2] = lvStackBand(hh), L = 10, sk = 1.8, wv = w - 40 - (NF - 1) * sk, base = y0 + H2 - (o.bottom ?? 16), top = y0 + (o.top ?? 30), step = (base - top) / (NF - 1), amp = Math.min(22, H2 * 0.18);
  const line = (arr, f) => { const pk = peak(arr); g.beginPath(); for (let x = 0; x < arr.length; x++) { const X = L + f * sk + (x / (arr.length - 1)) * wv, Y = base - f * step - arr[x] / pk * amp; x ? g.lineTo(X, Y) : g.moveTo(X, Y); } };
  g.lineWidth = 1; g.lineJoin = 'round';
  for (let f = NF - 1; f >= 0; f--) { line(frames[f], f); g.strokeStyle = on ? 'rgba(200,200,206,' + (0.22 + 0.22 * (1 - f / (NF - 1))).toFixed(2) + ')' : 'rgba(120,120,126,.3)'; g.stroke(); }
  line(cur, u * (NF - 1)); g.strokeStyle = on ? DISPC.or : DISPC.orD; g.lineWidth = 2; g.stroke();
  const sx = w - 16, t0 = top - 8, b0 = y0 + H2 - 12, py = b0 - u * (b0 - t0);
  g.fillStyle = DISPC.grid2; g.fillRect(sx, t0, 2, b0 - t0); g.fillStyle = on ? DISPC.or : DISPC.orD; g.fillRect(sx, py, 2, b0 - py); g.fillRect(sx - 4, Math.round(py) - 2, 10, 4);
}
export function lvDisp(w, hh, draw, o = {}) {
  const c = document.createElement('canvas'), d = Math.min(3, window.devicePixelRatio || 1);
  c.width = Math.round(w * d); c.height = Math.round(hh * d); c.className = 'lv-disp' + (o.cls ? ' ' + o.cls : '');
  c.style.width = w + 'px'; c.style.height = hh + 'px';
  c._w = w; c._h = hh;
  const paint = () => {
    const g = c.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = DISPC.bg; g.fillRect(0, 0, w, hh);
    const prev = dispAcc; dispAcc = cardAcc(c);
    try { draw(g, w, hh, c); } finally { dispAcc = prev; }
  };
  c.paint = paint; paint();
  c.resize = (nw, nh) => { w = nw; hh = nh; c.width = Math.round(w * d); c.height = Math.round(hh * d); c._w = w; c._h = hh; paint(); };   // fill displays (fxkit DF) follow their box
  return c;
}
// pointer drag on a display: onDown(x, y, e) may return a state; onMove(x, y, dx, dy, state, e); positions are in CSS px inside the canvas
export function lvDrag(c, o) {
  let st = null, id = null;
  const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c._w / r.width), (e.clientY - r.top) * (c._h / r.height)]; };
  c.addEventListener('pointerdown', (e) => {
    c.setPointerCapture(e.pointerId); id = e.pointerId;
    const [x, y] = pos(e); st = { x0: x, y0: y, s: o.onDown ? o.onDown(x, y, e) : {} };
    if (st.s === false) st = null;
  });
  c.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== id) return;
    const [x, y] = pos(e); o.onMove(x, y, x - st.x0, y - st.y0, st.s, e);
  });
  const up = (e) => { if (st && o.onUp) { const [x, y] = pos(e); o.onUp(x, y, st.s); } st = null; };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', () => { st = null; });
}

// ---- drawing helpers shared by the displays ------------------------------------------------------
// Live 12 handle, with a soft orange glow (light effect)
export function lvRing(g, x, y, r = 3.2) { g.save(); { const c = DISPC.or; g.shadowColor = /^#[0-9a-f]{6}$/i.test(c) ? c + 'd9' : 'rgba(255,173,50,.85)'; }   /* the glow in the handle's own colour (the card's accent) */ g.shadowBlur = 7; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fillStyle = DISPC.bg; g.fill(); g.strokeStyle = DISPC.or; g.lineWidth = 1.5; g.stroke(); g.restore(); }
// curve with a glow in its own colour (light effect); the area under it fades out downwards
export function lvPath(g, pts, color, fillTo = null, lw = 1.5) {
  if (!pts.length) return;
  if (fillTo !== null) {
    let top = fillTo; for (const q of pts) if (q[1] < top) top = q[1];
    g.beginPath(); pts.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineTo(pts[pts.length - 1][0], fillTo); g.lineTo(pts[0][0], fillTo); g.closePath();
    const gr = g.createLinearGradient(0, top, 0, fillTo); gr.addColorStop(0, color + '55'); gr.addColorStop(1, color + '08'); g.fillStyle = gr; g.fill();
  }
  g.save(); g.beginPath(); pts.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color; g.lineWidth = lw; g.lineJoin = 'round'; if (lw >= 1.4 && /^#[0-9a-f]{6}$/i.test(color)) { g.shadowColor = color + 'b0'; g.shadowBlur = 6; } g.stroke(); g.restore();
}
// ADSR picture: x positions proportional to sqrt(time) so a 20 s release and a 1 ms attack are both visible
export function lvEnvPts(w, hh, a, d, s, r, pad = 4) {
  const wa = Math.sqrt(a), wd = Math.sqrt(d), wr = Math.sqrt(r), wh = Math.max(0.25, (wa + wd + wr) * 0.3), k = (w - 2 * pad) / (wa + wd + wh + wr);
  const X = [pad, pad + wa * k, pad + (wa + wd) * k, pad + (wa + wd + wh) * k, pad + (wa + wd + wh + wr) * k];
  const sy = pad + (1 - s) * (hh - 2 * pad), Y = [hh - pad, pad, sy, sy, hh - pad];
  return X.map((x, n) => [x, Y[n]]);
}
export const lvClamp = clamp;
