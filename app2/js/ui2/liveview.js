// MobileDAW 2: the live layer over a module card's screen. It reads the engine's analysis probe on the module's own output
// (engine devOut 3000 + device index, 3099 = the strip after its chain) and draws what the open tab is about, while sound plays:
//   spectrum  EQ / tone / filter / band tabs: the 32-band spectrum of the module's output, under the module's own curve
//   stereo    stereo / spread / space / pan tabs: the width (side over mid) and the left-right correlation, as a field and a bar
//   level     output / gain / dynamics tabs: left and right RMS bars with the peak
// With no sound the layer is empty (the module's drawing stays as it is). Nothing here changes the audio.
import { h } from '../ui.js';
import { eng } from '../engine.js';

const RX = {
  spectrum: /eq|tone|band|filter|cut|low|mid|high|tuning|spektrum|spectrum|freq|kind|slope/i,
  stereo: /stereo|spread|space|width|l\/r|m\/s|pan|mode|separat|focus/i,
  level: /output|keluaran|gain|level|limiter|compress|gate|duck|drive|leveller|dynam|amp|master/i,
};
export function modeFor(tabName, family) {
  const n = String(tabName || '');
  if (family === 'inst') return RX.level.test(n) || /volume|vol\b/i.test(n) ? 'level' : /unison|spread|pan|stereo|chorus|width/i.test(n) ? 'stereo' : /fx|delay|reverb|distor|phaser|filter/i.test(n) ? 'spectrum' : 'none';
  if (RX.stereo.test(n)) return 'stereo';
  if (RX.spectrum.test(n)) return 'spectrum';
  if (RX.level.test(n)) return 'level';
  if (family === 'eq') return 'spectrum';
  if (family === 'pitch') return 'stereo';
  if (family === 'level') return 'level';
  return 'spectrum';
}

// strip: the engine strip; dev: the device index (-1 = the strip after its chain); every: the card's timer
export function liveLayer(strip, dev, every) {
  const cv = h('canvas', { class: 'u2live', 'aria-hidden': 'true' }), g = cv.getContext('2d');
  let mode = 'spectrum', o = null, alive = 0, sm = new Float32Array(32).fill(-100), lv = [-100, -100], wd = 0, cr = 1, pk = -100;
  const code = 3000 + (dev < 0 ? 99 : dev);
  const size = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), w = Math.round(r.width * d), hh = Math.round(r.height * d); if (w > 0 && (cv.width !== w || cv.height !== hh)) { cv.width = w; cv.height = hh; } return { w: cv.width, hh: cv.height, d }; };
  const css = (v, f) => getComputedStyle(cv).getPropertyValue(v).trim() || f;
  function draw() {
    const { w, hh, d } = size(); if (!w || !hh) return;
    g.clearRect(0, 0, w, hh);
    if (alive <= 0) { cv.classList.remove('on'); return; }
    cv.classList.add('on');
    const hx = (c, f) => { g.fillStyle = '#000'; g.fillStyle = c; const v = g.fillStyle; return /^#[0-9a-f]{6}$/i.test(v) ? v : f; };   // a colour the alpha suffix works on
    const col = hx(css('--cc', '#99aadd'), '#99aadd'), ink = hx(css('--text', '#eeeeee'), '#eeeeee');
    if (mode === 'none') return;
    if (mode === 'spectrum') {   // a filled curve from 30 Hz to 16 kHz, -72 .. 0 dB, along the bottom of the screen
      const y0 = hh * 0.18, y1 = hh - 2 * d, Y = (db) => y1 - (Math.max(-72, Math.min(0, db)) + 72) / 72 * (y1 - y0);
      g.beginPath(); g.moveTo(0, y1);
      for (let b = 0; b < 32; b++) { const x = (b + 0.5) / 32 * w; g.lineTo(x, Y(sm[b])); }
      g.lineTo(w, y1); g.closePath();
      const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, col + 'aa'); gr.addColorStop(1, col + '14'); g.fillStyle = gr; g.globalAlpha = 0.75; g.fill(); g.globalAlpha = 1;
      g.beginPath(); for (let b = 0; b < 32; b++) { const x = (b + 0.5) / 32 * w; if (b) g.lineTo(x, Y(sm[b])); else g.moveTo(x, Y(sm[b])); } g.strokeStyle = col; g.lineWidth = 1.4 * d; g.stroke();
    } else if (mode === 'stereo') {   // the stereo field: an ellipse as wide as the image, tilted by the correlation; a correlation bar under it
      const cx = w / 2, cy = hh * 0.46, R = Math.min(w * 0.42, hh * 0.36), rx = R * Math.min(1, 0.12 + wd * 0.9), ry = R * Math.max(0.25, 1 - Math.min(1, wd) * 0.55);
      const a = Math.max(0, Math.min(1, (10 ** (Math.max(lv[0], lv[1]) / 20)) * 3));
      g.strokeStyle = ink + '33'; g.lineWidth = d; g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke();
      g.fillStyle = col + '55'; g.strokeStyle = col; g.lineWidth = 1.6 * d; g.beginPath(); g.ellipse(cx, cy, Math.max(2, rx * (0.4 + a * 0.6)), Math.max(2, ry * (0.4 + a * 0.6)), 0, 0, Math.PI * 2); g.fill(); g.stroke();
      const by = hh - 12 * d, bw = w * 0.7, bx = (w - bw) / 2;
      g.fillStyle = ink + '22'; g.fillRect(bx, by, bw, 4 * d); g.fillStyle = cr < 0 ? '#e25555' : col; const px = bx + (cr + 1) / 2 * bw; g.fillRect(Math.min(px, bx + bw / 2), by, Math.abs(px - (bx + bw / 2)) || 2 * d, 4 * d);
      g.fillStyle = ink + 'bb'; g.font = `${10 * d}px system-ui, sans-serif`; g.textAlign = 'left'; g.fillText('Lebar ' + Math.round(Math.min(2, wd) * 100) + '%', 8 * d, 14 * d); g.textAlign = 'right'; g.fillText('Korelasi ' + cr.toFixed(2), w - 8 * d, 14 * d);
    } else {   // level: two bars (left, right), the peak in numbers
      const bx = w - 30 * d, bt = hh * 0.12, bb = hh - 10 * d, H = bb - bt, Y = (db) => bb - (Math.max(-60, Math.min(0, db)) + 60) / 60 * H;
      for (let c = 0; c < 2; c++) { const x = bx + c * 12 * d; g.fillStyle = ink + '1f'; g.fillRect(x, bt, 8 * d, H); const y = Y(lv[c]); g.fillStyle = lv[c] > -3 ? '#e25555' : lv[c] > -12 ? '#e6c84a' : col; g.fillRect(x, y, 8 * d, bb - y); }
      g.fillStyle = ink + 'cc'; g.font = `${10 * d}px system-ui, sans-serif`; g.textAlign = 'right'; g.fillText((pk > -90 ? pk.toFixed(1) : '-∞') + ' dB', bx - 6 * d, bt + 10 * d);
    }
  }
  every(60, () => {
    if (!cv.isConnected) return;
    const r = eng.devOut(strip, code); o = Array.isArray(r) || (r && r.length) ? r : null;
    if (o && o.length >= 38 && o[0] === 1) {
      let any = false; for (let b = 0; b < 32; b++) { const v = o[1 + b]; sm[b] = sm[b] < -99 ? v : sm[b] + (v - sm[b]) * (v > sm[b] ? 0.6 : 0.3); if (v > -70) any = true; }
      lv = [o[33], o[34]]; cr = o[35]; wd = wd + (o[36] - wd) * 0.4; pk = o[37];
      alive = any || lv[0] > -60 || lv[1] > -60 ? 12 : Math.max(0, alive - 1);
    } else alive = Math.max(0, alive - 1);
    draw();
  });
  cv.setMode = (m) => { if (m !== mode) { mode = m; draw(); } };
  return cv;
}
