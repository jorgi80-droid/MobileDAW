// MobileDAW 2: a module card's screen for the open tab. The module's own display (ui2/realdisp.js, fxdisp.js) shows what the module is
// about; a tab about something else gets a drawing of its own, made from the tab's real parameter values (the shown text of each value,
// fmtParam, read back into Hz / ms / s / dB / %):
//   eq     cuts, damping, tone, bass / treble  -> the frequency response of those cuts and shelves (12 dB/oct, RBJ shelf magnitude)
//   time   predelay, time / delay, feedback, decay  -> the echo taps (predelay, then every delay time at feedback^n) or the decay tail
//   mod    rate / speed, depth / amount, shape  -> the modulation wave at its real rate, moving
//   dyn    threshold, ratio, knee  -> the transfer curve (input dB -> output dB)
//   stereo width, separation, spread, pan  -> left / right as two sources spread across the field
//   level  mix, wet, dry, gain, output  -> the levels as bars with their values
// Nothing is invented: a value the tab does not have is not drawn.
import { h } from '../ui.js';
import { fmtParam } from '../defs.js';

const KIND = [
  ['dyn', /thres|ratio|knee|makeup|attack|release|hold|floor|return/i],
  ['eq', /cut|damp|tone|bass|treble|mid freq|low|high|hp|lp|tilt|filter|freq/i],
  ['time', /delay|time|feedback|fdbk|decay|size|repeat|echo/i],
  ['mod', /rate|speed|lfo|depth|mod|amount|shape|sync/i],
  ['stereo', /width|separ|spread|stereo|pan|l\/r|m\/s|focus/i],
  ['level', /mix|wet|dry|gain|output|level|volume/i],
];
// the kind a tab is about: the most matched kind among its parameter names (the tab name counts double)
export function tabKind(name, names) {
  // the tab's own name is left out of its parameters' names (Multiband "Low": "Low Thres", "Low Ratio" are about dynamics, not lows)
  const tw = String(name).split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const strip = (x) => tw.reduce((a, w) => a.replace(new RegExp('\\b' + w + '\\b', 'ig'), ' '), String(x)).trim();
  const sc = new Map();
  for (const [k, re] of KIND) { let n = re.test(name) ? 2 : 0; for (const x of names) if (re.test(strip(x))) n++; sc.set(k, n); }
  let best = null, bn = 0; for (const [k, n] of sc) if (n > bn) { best = k; bn = n; }
  return bn >= 2 ? best : null;
}
// the shown text of a value back into a number and its unit
export function readVal(t) {
  const s = String(t).replace(/−/g, '-').trim();
  if (/^off$/i.test(s)) return { v: 0, u: 'off' };
  const r = /^(-?\d+(?:\.\d+)?)\s*:\s*1/.exec(s); if (r) return { v: +r[1], u: 'ratio' };
  const f = /^(\d+)\s*\/\s*(\d+)/.exec(s); if (f) return { v: +f[1] / +f[2], u: 'beat' };
  const m = /(-?\d+(?:\.\d+)?)\s*(khz|hz|ms|s|db|%|st|ct|x)?/i.exec(s); if (!m) return null;
  let v = +m[1], u = (m[2] || '').toLowerCase();
  if (u === 'khz') { v *= 1000; u = 'hz'; } if (u === 's') { v *= 1000; u = 'ms'; }
  return { v, u };
}

export function tabView(groups, mk, family, every) {
  const cv = h('canvas', { class: 'u2tabv', 'aria-hidden': 'true' }), g = cv.getContext('2d');
  const own = { eq: 'eq', echo: 'time', level: 'dyn', mod: 'mod', pitch: 'stereo' }[family] || null;
  let gi = 0, kind = null, t0 = performance.now();
  const vals = () => groups[gi][1].map((k) => { const p = mk.def(k); const txt = fmtParam(p, mk.get(k)); return { n: String(p.n), txt, r: readVal(txt), u: (mk.get(k) - p.min) / ((p.max - p.min) || 1) }; });
  const find = (L, re, unit) => L.find((x) => re.test(x.n) && x.r && (!unit || x.r.u === unit));
  // a kind is drawn only when the tab has the values it needs in real units (no Hz in the text = no frequency curve)
  const drawable = (k, L) => k === 'eq' ? !!(find(L, /lo|low|hp|bass cut/i, 'hz') || find(L, /hi|high|lp|damp/i, 'hz') || find(L, /bass|treble|low gain|high gain/i, 'db'))
    : k === 'time' ? !!(find(L, /pre/i, 'ms') || L.find((x) => /time|delay/i.test(x.n) && x.r && (x.r.u === 'ms' || x.r.u === 'beat')) || find(L, /decay/i, 'ms'))
    : k === 'mod' ? !!L.find((x) => /rate|speed|freq/i.test(x.n) && x.r && (x.r.u === 'hz' || x.r.u === 'beat'))
    : k === 'dyn' ? !!find(L, /thres/i, 'db')
    : k === 'stereo' ? !!L.find((x) => /width|separ|spread|stereo|focus|pan/i.test(x.n) && x.r)
    : L.some((x) => /mix|wet|dry|gain|output|level|volume/i.test(x.n));
  function draw() {
    const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * d), H = Math.round(r.height * d);
    if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    g.clearRect(0, 0, W, H); if (!kind) return;
    const cs = getComputedStyle(cv), col = cs.getPropertyValue('--cc').trim() || '#9ad', ink = cs.getPropertyValue('--text').trim() || '#eee';
    const L = vals(), F = (px) => `${px * d}px system-ui, sans-serif`;
    // the drawing starts under the card's title bar wherever this screen sits
    const hd = cv.closest('.u2s') && cv.closest('.u2s').querySelector(':scope > .u2c-h'), hb = hd ? (hd.getBoundingClientRect().bottom - r.top) * d : 0;
    const pad = 10 * d, top = Math.max(26 * d, hb + 18 * d), x0 = pad, x1 = W - pad, y0 = top, y1 = H - 14 * d;
    g.strokeStyle = ink; g.globalAlpha = 0.12; g.lineWidth = d; g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1;
    g.font = F(10); g.fillStyle = ink; g.globalAlpha = 0.7; g.textAlign = 'left'; g.fillText(groups[gi][0], x0, y0 - 6 * d); g.globalAlpha = 1;
    const line = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = col; g.lineWidth = 1.8 * d; g.stroke(); };
    const fill = (pts, yb) => { g.beginPath(); g.moveTo(pts[0][0], yb); for (const [x, y] of pts) g.lineTo(x, y); g.lineTo(pts[pts.length - 1][0], yb); g.closePath(); g.fillStyle = col; g.globalAlpha = 0.18; g.fill(); g.globalAlpha = 1; };
    const lab = (txt, x, y, al = 'center') => { g.font = F(9.5); const tw = g.measureText(txt).width;   // kept inside the screen
      if (al === 'center') x = Math.max(x0 + tw / 2, Math.min(x1 - tw / 2, x)); else if (al === 'left') x = Math.max(x0, Math.min(x1 - tw, x)); else x = Math.min(x1, Math.max(x0 + tw, x));
      g.fillStyle = ink; g.globalAlpha = 0.75; g.textAlign = al; g.fillText(txt, x, y); g.globalAlpha = 1; };
    if (kind === 'eq') {   // 20 Hz .. 20 kHz, -24 .. +12 dB
      const fx = (f) => x0 + Math.log10(f / 20) / 3 * (x1 - x0), dy = (db) => y0 + (12 - Math.max(-24, Math.min(12, db))) / 36 * (y1 - y0);
      const lo = find(L, /lo|low|hp|bass cut/i, 'hz'), hi = find(L, /hi|high|lp|damp/i, 'hz');
      const bass = find(L, /bass|low gain/i, 'db'), treb = find(L, /treble|high gain/i, 'db');
      const resp = (f) => { let db = 0;
        if (lo && lo.r.v > 0) db += 10 * Math.log10(1 / (1 + Math.pow(lo.r.v / f, 4)));
        if (hi && hi.r.v > 0) db += 10 * Math.log10(1 / (1 + Math.pow(f / hi.r.v, 4)));
        if (bass) db += bass.r.v / (1 + Math.pow(f / 200, 2)); if (treb) db += treb.r.v / (1 + Math.pow(3000 / f, 2));
        return db; };
      for (const f of [100, 1000, 10000]) { g.globalAlpha = 0.1; g.fillStyle = ink; g.fillRect(fx(f), y0, d, y1 - y0); g.globalAlpha = 1; lab(f >= 1000 ? f / 1000 + 'k' : String(f), fx(f), y1 + 11 * d); }
      g.globalAlpha = 0.18; g.fillStyle = ink; g.fillRect(x0, dy(0), x1 - x0, d); g.globalAlpha = 1;
      const pts = []; for (let k = 0; k <= 120; k++) { const f = 20 * Math.pow(1000, k / 120); pts.push([fx(f), dy(resp(f))]); }
      fill(pts, y1); line(pts);
      for (const q of [lo, hi]) if (q && q.r.v > 0) { const x = fx(Math.max(20, Math.min(20000, q.r.v))); g.fillStyle = col; g.beginPath(); g.arc(x, dy(resp(q.r.v)), 4 * d, 0, 7); g.fill(); lab(q.txt, x, dy(resp(q.r.v)) - 8 * d); }
    } else if (kind === 'time') {   // 0 .. a window that holds the taps / the tail
      const pre = find(L, /pre/i, 'ms'), tm = L.find((x) => /time|delay/i.test(x.n) && !/pre/i.test(x.n) && x.r && (x.r.u === 'ms' || x.r.u === 'beat'));
      const fb = find(L, /feedback|fdbk|repeat/i), dec = find(L, /decay/i, 'ms');
      const p0 = pre ? pre.r.v : 0, step = tm ? (tm.r.u === 'beat' ? tm.r.v * 2000 : tm.r.v) : 0, fv = fb && fb.r ? Math.max(0, Math.min(0.98, fb.r.u === '%' ? fb.r.v / 100 : fb.u)) : 0;
      const span = Math.max(200, step ? p0 + step * 6 : p0 + (dec ? dec.r.v * 1.2 : 1000)), tx = (ms) => x0 + ms / span * (x1 - x0), ay = (a) => y1 - a * (y1 - y0) * 0.92;
      g.fillStyle = col; g.fillRect(tx(0), ay(1), 3 * d, y1 - ay(1)); lab('0', tx(0), y1 + 11 * d, 'left');
      if (step) { let a = 1; for (let n = 1; n <= 12 && tx(p0 + n * step) < x1; n++) { a *= fv || 0.5; if (a < 0.02) break; g.globalAlpha = 0.85; g.fillRect(tx(p0 + n * step), ay(a), 3 * d, y1 - ay(a)); } g.globalAlpha = 1; lab(tm.txt, tx(p0 + step), ay(fv || 0.5) - 6 * d); }
      else if (dec) { const pts = []; for (let k = 0; k <= 100; k++) { const ms = p0 + k / 100 * (span - p0); pts.push([tx(ms), ay(Math.pow(10, -3 * (ms - p0) / Math.max(1, dec.r.v)))]); } fill(pts, y1); line(pts); lab('RT60 ' + dec.txt, tx(p0 + dec.r.v * 0.5), y0 + 12 * d); }
      if (pre && p0 > 0) { g.globalAlpha = 0.3; g.fillStyle = ink; g.fillRect(tx(0), y1 - 3 * d, tx(p0) - tx(0), 3 * d); g.globalAlpha = 1; lab('pre ' + pre.txt, (tx(0) + tx(p0)) / 2, y1 - 6 * d); }
      lab(Math.round(span) + ' ms', x1, y1 + 11 * d, 'right');
    } else if (kind === 'mod') {
      const rt = L.find((x) => /rate|speed|freq/i.test(x.n) && x.r && (x.r.u === 'hz' || x.r.u === 'beat')), dp = L.find((x) => /depth|amount|amt/i.test(x.n) && x.r);
      const hz = rt ? (rt.r.u === 'hz' ? rt.r.v : 1 / Math.max(0.01, rt.r.v * 2)) : 1, amp = dp ? Math.max(0.05, Math.min(1, dp.r.u === '%' ? dp.r.v / 100 : dp.u)) : 1;
      const sec = 2, now = (performance.now() - t0) / 1000, mid = (y0 + y1) / 2, pts = [];
      for (let k = 0; k <= 160; k++) { const s = k / 160 * sec; pts.push([x0 + k / 160 * (x1 - x0), mid - Math.sin(2 * Math.PI * hz * (s + now)) * amp * (y1 - y0) * 0.45]); }
      g.globalAlpha = 0.15; g.fillStyle = ink; g.fillRect(x0, mid, x1 - x0, d); g.globalAlpha = 1; line(pts);
      lab((rt ? rt.txt : '') + (dp ? '  ·  ' + dp.txt : ''), x0, y1 + 11 * d, 'left'); lab(sec + ' s', x1, y1 + 11 * d, 'right');
    } else if (kind === 'dyn') {   // input -60 .. 0 dB
      const th = find(L, /thres/i, 'db'), ra = L.find((x) => /ratio/i.test(x.n) && x.r), kn = find(L, /knee/i, 'db');
      const T = th ? th.r.v : 0, R = ra ? Math.max(1, ra.r.u === 'ratio' ? ra.r.v : 1 + ra.u * 19) : 1, K = kn ? Math.max(0, kn.r.v) : 0;
      const out = (x) => { if (2 * (x - T) < -K) return x; if (2 * Math.abs(x - T) <= K && K > 0) return x + (1 / R - 1) * Math.pow(x - T + K / 2, 2) / (2 * K); return T + (x - T) / R; };
      const sx = (db) => x0 + (db + 60) / 60 * (x1 - x0), sy = (db) => y1 - (Math.max(-60, db) + 60) / 60 * (y1 - y0);
      g.globalAlpha = 0.15; g.strokeStyle = ink; g.beginPath(); g.moveTo(sx(-60), sy(-60)); g.lineTo(sx(0), sy(0)); g.stroke(); g.globalAlpha = 1;
      const pts = []; for (let k = 0; k <= 120; k++) { const x = -60 + k / 2; pts.push([sx(x), sy(out(x))]); } line(pts);
      if (th) { g.fillStyle = col; g.beginPath(); g.arc(sx(T), sy(out(T)), 4 * d, 0, 7); g.fill(); lab(th.txt + (ra ? '  ' + ra.txt : ''), sx(T), sy(out(T)) - 8 * d); }
      lab('-60', x0, y1 + 11 * d, 'left'); lab('0 dB', x1, y1 + 11 * d, 'right');
    } else if (kind === 'stereo') {
      const wd = L.find((x) => /width|separ|spread|stereo|focus/i.test(x.n) && x.r), pn = L.find((x) => /pan/i.test(x.n) && x.r);
      const w = wd ? Math.max(0, Math.min(2, wd.r.u === '%' ? wd.r.v / 100 : wd.u)) : 1, p = pn ? Math.max(-1, Math.min(1, pn.u * 2 - 1)) : 0;
      const cx = (x0 + x1) / 2 + p * (x1 - x0) * 0.3, cy = (y0 + y1) / 2, spread = Math.min(1, w / 2 + 0.02) * (x1 - x0) * 0.45;
      g.globalAlpha = 0.15; g.fillStyle = ink; g.fillRect((x0 + x1) / 2, y0, d, y1 - y0); g.globalAlpha = 1;
      g.fillStyle = col; g.globalAlpha = 0.2; g.fillRect(cx - spread, cy - 10 * d, spread * 2, 20 * d); g.globalAlpha = 1;
      for (const [s, t] of [[-1, 'L'], [1, 'R']]) { g.fillStyle = col; g.beginPath(); g.arc(cx + s * spread, cy, 7 * d, 0, 7); g.fill(); lab(t, cx + s * spread, cy + 22 * d); }
      lab((wd ? wd.txt : '') + (pn ? '  ·  Pan ' + pn.txt : ''), x0, y1 + 11 * d, 'left');
    } else if (kind === 'list') {   // a note effect's tab: its own parameters and their values, one row each
      g.textBaseline = 'middle'; const rows = L.slice(0, Math.max(1, Math.floor((y1 - y0) / (20 * d)))), rh = Math.min(24 * d, (y1 - y0) / rows.length);
      rows.forEach((x, k) => { const y = y0 + rh * (k + 0.5); g.font = F(11); g.fillStyle = ink; g.globalAlpha = 0.65; g.textAlign = 'left'; g.fillText(x.n, x0 + 4 * d, y);
        g.globalAlpha = 1; g.font = `600 ${12 * d}px system-ui, sans-serif`; g.fillStyle = col; g.textAlign = 'right'; g.fillText(x.txt, x1 - 4 * d, y);
        if (k) { g.globalAlpha = 0.08; g.fillStyle = ink; g.fillRect(x0, y0 + rh * k, x1 - x0, d); g.globalAlpha = 1; } });
      g.textBaseline = 'alphabetic';
    } else {   // level bars
      const B = L.filter((x) => /mix|wet|dry|gain|output|level|volume/i.test(x.n)).slice(0, 5); if (!B.length) return;
      const bw = (x1 - x0) / B.length;
      B.forEach((x, k) => { const bx = x0 + k * bw + bw * 0.25, hh = Math.max(2 * d, x.u * (y1 - y0 - 14 * d)); g.globalAlpha = 0.12; g.fillStyle = ink; g.fillRect(bx, y0 + 14 * d, bw * 0.5, y1 - y0 - 14 * d); g.globalAlpha = 1; g.fillStyle = col; g.fillRect(bx, y1 - hh, bw * 0.5, hh); lab(x.txt, bx + bw * 0.25, y0 + 10 * d); lab(x.n.length > 9 ? x.n.slice(0, 8) + '…' : x.n, bx + bw * 0.25, y1 + 11 * d); });
    }
  }
  cv.setTab = (n) => {
    gi = Math.max(0, Math.min(groups.length - 1, n));
    const k = n === 0 ? null : tabKind(groups[gi][0], groups[gi][1].map((q) => String(mk.def(q).n)));
    // the module's display already shows its own kind - except dynamics split over several band tabs (Multiband: each band's own curve)
    const many = k === 'dyn' && groups.filter((gr) => tabKind(gr[0], gr[1].map((q) => String(mk.def(q).n))) === 'dyn').length > 1;
    kind = k && (k !== own || many) && drawable(k, vals()) ? k : null;
    if (!kind && family === 'flmnote' && n > 0) kind = 'list';   // a note effect's later tabs list their own values
    cv.classList.toggle('on', !!kind); t0 = performance.now(); draw();
  };
  every(50, () => { if (kind && cv.isConnected) draw(); });
  return cv;
}

// an instrument's amp envelope on its screen, from its real values (the shown text: ms / s, sustain in dB or %): attack rises,
// hold stays, decay falls to the sustain level, a held stretch, then release; times on one scale so their sizes compare
export function envScreen(keys, mk, every) {
  const cv = h('canvas', { class: 'u2envs', 'aria-hidden': 'true' }), g = cv.getContext('2d');
  const box = h('div', { class: 'u2fx u2envbox' }, cv);
  const ms = (k) => { if (k == null) return 0; const r = readVal(fmtParam(mk.def(k), mk.get(k))); return r && r.u === 'ms' ? Math.max(0, r.v) : 0; };
  const lvl = (k) => { if (k == null) return 1; const p = mk.def(k), r = readVal(fmtParam(p, mk.get(k))); if (r && r.u === 'db') return Math.pow(10, Math.min(0, r.v) / 20); if (r && r.u === '%') return Math.max(0, Math.min(1, r.v / 100)); return (mk.get(k) - p.min) / ((p.max - p.min) || 1); };
  function draw() {
    const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * d), H = Math.round(r.height * d);
    if (!W || !H) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    g.clearRect(0, 0, W, H);
    const cs = getComputedStyle(cv), col = cs.getPropertyValue('--cc').trim() || '#9ad', ink = cs.getPropertyValue('--text').trim() || '#eee';
    const a = ms(keys.a), hd = ms(keys.h), dc = ms(keys.d), s = lvl(keys.s), rl = ms(keys.r), held = Math.max(150, (a + hd + dc + rl) * 0.35), tot = a + hd + dc + held + rl || 1;
    const x0 = 8 * d, x1 = W - 8 * d, y0 = 16 * d, y1 = H - 16 * d, X = (t) => x0 + t / tot * (x1 - x0), Y = (v) => y1 - v * (y1 - y0);
    const pts = [[X(0), Y(0)], [X(a), Y(1)], [X(a + hd), Y(1)], [X(a + hd + dc), Y(s)], [X(a + hd + dc + held), Y(s)], [X(tot), Y(0)]];
    g.beginPath(); g.moveTo(pts[0][0], y1); for (const [x, y] of pts) g.lineTo(x, y); g.closePath(); g.fillStyle = col; g.globalAlpha = 0.2; g.fill(); g.globalAlpha = 1;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = col; g.lineWidth = 1.8 * d; g.stroke();
    g.fillStyle = col; for (const [x, y] of pts.slice(1, 5)) { g.beginPath(); g.arc(x, y, 3 * d, 0, 7); g.fill(); }
    g.font = `${9.5 * d}px system-ui, sans-serif`; g.fillStyle = ink; g.globalAlpha = 0.7; g.textAlign = 'left'; g.fillText('Amp envelope', x0, 11 * d);
    g.textAlign = 'right'; g.fillText('A+D+R ' + Math.round(tot - held) + ' ms', x1, 11 * d); g.globalAlpha = 1;
  }
  every(120, () => { if (cv.isConnected) draw(); });
  return box;
}
