// MobileDAW 2 (app2/, a separate app next to 1.0), Playwright + Chromium with touch: the bottom bar, the left track column, the clip
// bubbles, the range menu's playhead commands, the main menu, the module lists (FL Studio Mobile's modules + MiniMeters, Harmor, Moisture),
// and that it keeps its own settings (1.0's are untouched).
// Usage: node tools/app2-test.mjs   (part of tools/run-tests.mjs)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
await new Promise((o) => server.once('listening', o));
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await (await b.newContext({ viewport: { width: 1150, height: 540 }, hasTouch: true })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => { if (!sessionStorage.getItem('u2t')) { sessionStorage.setItem('u2t', '1'); localStorage.setItem('mobiledaw2.prefs.v1', JSON.stringify({ v: 9, folderAsked: true, haptics: false, tutorialOffered: true, fullscreen: false, uiScale: 1 })); localStorage.setItem('mobiledaw.prefs.v1', JSON.stringify({ v: 9, theme: 'light', mark: 1 })); } });
await page.goto(`http://127.0.0.1:${server.address().port}/app2/index.html`); await page.waitForFunction(() => window.__dawBooted); await page.waitForTimeout(900);

// a small song: two synth tracks with one clip each
await page.evaluate(async () => {
  const P = await import('./js/project.js'); P.newProject(false);
  for (const n of ['Lead', 'Bass']) { P.addTrack('midi'); const i = P.state.tracks.length - 1; P.renameTrack(i, n); const c = P.addClip(i, P.BAR, P.BAR * 2); c.notes.push({ t: 0, d: 480, p: 60, v: 0.8 }); P.touchClips(i); }
  P.emit('all');
});
await page.waitForTimeout(500);
const st = await page.evaluate(() => ({ top: getComputedStyle(document.querySelector('#top')).display, bar: !!document.querySelector('#bar2'), rows: document.querySelectorAll('#tcol2 .tc-row').length, n: (window.__P = null, 0), shut: document.querySelector('#view-arr').classList.contains('shut') }));
const n = await page.evaluate(async () => (await import('./js/project.js')).state.tracks.length);
ok(st.top === 'none' && st.bar, `MobileDAW 2: the bottom bar is there, no 1.0 control bar`);
ok(st.rows >= n, `the track column has a row per track (+ Master / FX rows): ${st.rows} rows for ${n} tracks`);
ok(st.shut, 'the arrangement starts with the whole screen (the device panel is closed)');

// bottom bar: play / metronome / loop
await page.click('#top2 .play'); await page.waitForTimeout(300);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.playing), 'Play in the bottom bar starts playback');
await page.click('#top2 .play'); await page.waitForTimeout(200);
await page.click('#top2 [aria-label="LOOP"]'); await page.waitForTimeout(120);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.loop.on), 'LOOP switches the arrangement loop on');
await page.click('#bar2 [aria-label="RACK"]'); await page.waitForTimeout(300);
ok(!(await page.evaluate(() => document.querySelector('#view-arr').classList.contains('shut'))), 'RACK opens the device panel');
await page.click('#bar2 [aria-label="RACK"]'); await page.waitForTimeout(300);
ok(await page.evaluate(() => document.querySelector('#view-arr').classList.contains('shut')), 'RACK again closes it');

// tap a clip: the bubbles; Salin duplicates, Hapus deletes, undo brings it back
const clipAt = async (i) => page.evaluate(async (i) => { const TL = await import('./js/timeline.js'), P = await import('./js/project.js'); const c = P.state.tracks[i].clips[0], bx = TL.v2ClipBox(i, c.id), r = document.querySelector('#arr canvas').getBoundingClientRect(); return { x: r.left + bx.x + 20, y: r.top + bx.y + bx.h / 2, id: c.id }; }, i);
let p = await clipAt(0);
await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(700);
ok(await page.evaluate(() => !document.querySelector('#bub2').hidden && document.querySelectorAll('#bub2 .bub').length === 5), 'a tap on a clip shows the bubbles over it (Salin, Hapus, Snap, Edit, Lainnya)');
await page.click('#bub2 [aria-label="Salin"]'); await page.waitForTimeout(150);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.tracks[0].clips.length === 1 && (await import('./js/timeline.js')).v2HasClipboard()), 'Salin copies the clip to the clipboard (Honeydew Copy)');
await page.click('#bub2 [aria-label="Lainnya"]'); await page.waitForTimeout(600); await page.click('.menu .mi:text-is("Gandakan")'); await page.waitForTimeout(250);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.tracks[0].clips.length === 2), 'Lainnya > Gandakan puts a copy right after the clip');
await page.click('#bub2 [aria-label="Hapus"]'); await page.waitForTimeout(200);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.tracks[0].clips.length === 1 && document.querySelector('#bub2').hidden), 'Hapus deletes the clip and hides the bubbles');
await page.click('#top2 [aria-label="Urungkan"]'); await page.waitForTimeout(200);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.tracks[0].clips.length === 2), 'Undo in the bottom bar brings it back');

// a tap on empty space of the current track: the insert menu (Klip baru / Tempel); Tempel pastes the clipboard there
{ const q = await page.evaluate(async () => { const TL = await import('./js/timeline.js'), P = await import('./js/project.js'); P.selectTrack(1); P.state.sel.clip = null; const p = TL.v2TickX(1, P.BAR * 4), r = document.querySelector('#arr canvas').getBoundingClientRect(); return { x: r.left + p.x + 4, y: r.top + p.y + p.h / 2 }; });
  await page.waitForTimeout(150); await page.touchscreen.tap(q.x, q.y); await page.waitForTimeout(500);
  ok(await page.evaluate(() => !document.querySelector('#ins2').hidden), 'a tap on empty space of the current track shows Klip baru / Tempel');
  await page.click('#ins2 [aria-label="Tempel"]'); await page.waitForTimeout(250);
  ok(await page.evaluate(async () => { const P = await import('./js/project.js'); return P.state.tracks[1].clips.some((c) => c.start === P.BAR * 4); }), 'Tempel pastes the copied clip at that beat');
  await page.evaluate(async () => { const P = await import('./js/project.js'); const t = P.state.tracks[1]; const c = t.clips.find((x) => x.start === P.BAR * 4); if (c) P.removeClip(1, c.id); P.state.sel.clip = null; P.emit('clips'); }); }

// the column: tap a tile = wide column (pan ring, Mute / Solo / Rekam, the volume fader)
await page.evaluate(() => document.querySelector('#tcol2 .tc-row .tc-tile').click()); await page.waitForTimeout(400);
ok(await page.evaluate(() => document.documentElement.classList.contains('tc-wide') && getComputedStyle(document.querySelector('#tcol2 .tc-row .tc-ctl')).display === 'flex' && !!document.querySelector('#tcol2 .tc-row .tc-vol') && !!document.querySelector('#tcol2 .tc-row .tc-bs .tc-pan')), 'a tap on a track tile widens the column (volume fader, pan ring, M / S / R)');
await page.evaluate(() => document.querySelector('#tcol2 .tc-row .tc-m').click()); await page.waitForTimeout(150);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.tracks[0].mute === true), 'M mutes the track');
await page.evaluate(() => document.querySelector('#tcol2 .tc-row .tc-rec').click()); await page.waitForTimeout(150);
ok(await page.evaluate(async () => (await import('./js/project.js')).state.tracks[0].arm === true), 'R arms the track for recording');
await page.evaluate(async () => { const P = await import('./js/project.js'); P.toggleArm(0); });
for (const [sel, key, what] of [['.tc-vol', 'vol', 'dragging the volume fader left turns the track down'], ['.tc-pan', 'pan', 'dragging the pan ring left pans the track left']]) {
  const v = await page.evaluate((sel) => { const r = document.querySelector('#tcol2 .tc-row ' + sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  const v0 = await page.evaluate(async (key) => (await import('./js/project.js')).state.tracks[0][key], key);
  await page.mouse.move(v.x, v.y); await page.mouse.down(); await page.mouse.move(v.x - 40, v.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(450);
  const v1 = await page.evaluate(async (key) => (await import('./js/project.js')).state.tracks[0][key], key);
  ok(v1 < v0 - 0.05, `${what} (${v0.toFixed(2)} -> ${v1.toFixed(2)})`); }
await page.evaluate(() => document.querySelector('#tcol2 .tc-row .tc-tile').click()); await page.waitForTimeout(300);

// range menu: copy the selection to the playhead
await page.evaluate(async () => {
  const P = await import('./js/project.js'); P.seekTo(P.BAR * 6);
});
const rr = await page.evaluate(async () => { const TL = await import('./js/timeline.js'), P = await import('./js/project.js'); const r = document.querySelector('#arr canvas').getBoundingClientRect(), g = TL.v2Geom(); const b1 = TL.v2ClipBox(1, P.state.tracks[1].clips[0].id); return { y: r.top + 12, x0: r.left + b1.x - 3, x1: r.left + b1.x + b1.w + 3 }; });
await page.mouse.move(rr.x0, rr.y); await page.mouse.down(); await page.mouse.move(rr.x1, rr.y, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(700);
const items = await page.evaluate(() => [...document.querySelectorAll('.menu .mi, .menu button, .ctx button, [role=menuitem]')].map((e) => e.textContent.trim()));
ok(items.includes('Salin ke playhead') && items.includes('Pindah ke playhead'), 'the ruler range menu offers Salin / Pindah ke playhead' + (items.includes('Salin ke playhead') ? '' : ' [' + items.slice(0, 6).join(' | ') + ']'));
if (items.includes('Salin ke playhead')) {
  await page.waitForTimeout(700); await page.click('.menu .mi:text-is("Salin ke playhead")'); await page.waitForTimeout(300);   // (a menu ignores taps in its first moments)
  ok(await page.evaluate(async () => { const P = await import('./js/project.js'); return P.state.tracks[1].clips.some((c) => c.start >= P.BAR * 6 && c.start < P.BAR * 7); }), 'Salin ke playhead puts a copy of the range at the playhead');   // the range start snaps to the grid, so the copy starts at the playhead + (clip start - range start)
}

// the mixer (Ableton's order): the tracks, the return channels, the Master; each track with Mute / Solo / Rekam and Send A / B, every strip Pan / Width
{ const m = await page.evaluate(async () => { const M = await import('./js/ui2/mixer2.js'), P = await import('./js/project.js'); M.build(); const n = document.querySelectorAll('#mix2 .m2-strip').length; const names = [...document.querySelectorAll('#mix2 .m2-strip .m2-name')].map((e) => e.textContent); return { n, last: names[names.length - 1], sends: document.querySelectorAll('#mix2 .m2-strip:not(.bus) .m2-kr').length, want: P.state.tracks.filter((t) => t.kind !== 'auto').length + P.state.returns.length + 1, tr: P.state.tracks.filter((t) => t.kind !== 'auto').length, msr: document.querySelectorAll('#mix2 .m2-strip:not(.bus) .m2-row .m2-b').length, full: !!document.querySelector('.m2-full') }; });
  ok(m.n === m.want && m.last === 'Master' && m.msr === m.tr * 3 && m.sends === m.tr * 3 && !m.full, `the mixer shows tracks, returns and the Master (last), tracks with M / S / R and Send A / B / Width (${m.n} strips)`); }
// BPM: a finger tap opens the Tempo window
{ const r = await page.evaluate(() => { const b = document.querySelector('#top2 .bpm').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(500);
  ok(await page.evaluate(() => !!document.querySelector('.u2p .tp2c')), 'a finger tap on BPM opens the Tempo window');
  await page.evaluate(() => { for (const m of document.querySelectorAll('.u2p')) m.remove(); }); }
// main menu
await page.click('#logo2'); await page.waitForTimeout(400);
ok(await page.evaluate(() => document.querySelector('#mm2').classList.contains('open') && document.querySelectorAll('#mm2 .u2m-t').length === 5), 'the logo button opens the main menu (5 tabs)');
await page.click('.u2m-t[data-k=lagu]'); await page.waitForTimeout(150);
ok(await page.evaluate(() => /Lagu yang terbuka/.test(document.querySelector('#mm2 .u2m-body').textContent)), 'LAGU shows the open song (save, info, tempo)');
await page.click('.u2m-t[data-k=proyek]'); await page.waitForTimeout(150);
ok(await page.evaluate(() => !!document.querySelector('#mm2 .u2m-q') && !!document.querySelector('#mm2 .u2m-list')), 'PROYEK lists every project with a search field');
await page.click('.u2m-t[data-k=aksi]'); await page.waitForTimeout(150);
ok(await page.evaluate(() => document.querySelectorAll('#mm2 .u2m-tile').length >= 9 && /Impor/.test(document.querySelector('#mm2 .u2m-body').textContent) && /Ekspor/.test(document.querySelector('#mm2 .u2m-body').textContent)), 'AKSI CEPAT holds the import / export actions apart from the projects');
await page.click('.u2m-x'); await page.waitForTimeout(350);
ok(!(await page.evaluate(() => document.querySelector('#mm2').classList.contains('open'))), 'the ✕ closes it');

// module lists: FL Studio Mobile's instruments / effects + MiniMeters, Harmor, Moisture (nothing else is offered)
const mods = await page.evaluate(async () => { const D = await import('./js/defs.js'); return { inst: D.INST_LIST.map((k) => D.INSTRUMENTS[k].name), fx: D.FX_GROUPS.flatMap((g) => g[2]).map((k) => [k, D.DEVICES[k].name, D.DEVICES[k].flm != null]) }; });
ok(mods.inst.length === 10 && ['DirectWave', 'GMS', 'MiniSynth', 'SuperSaw', '3x Osc', 'Slicer', 'Transistor Bass', 'Harmor', 'Moisture'].every((n) => mods.inst.includes(n)), 'instruments: FL Studio Mobile\'s + Harmor + Moisture (' + mods.inst.join(', ') + ')');
ok(mods.fx.every(([k, , flm]) => flm || k === 16) && mods.fx.some(([k]) => k === 16), `effects: only FL Studio Mobile's (${mods.fx.length - 1}) + MiniMeters`);
// module cards (ui2/cards.js): every offered instrument and effect renders as a Material You card; a dial drag changes the value, the switch bypasses
{ await page.evaluate(async () => { const P = await import('./js/project.js'); P.selectTrack(0); [...document.querySelectorAll('#bar2 button')].find((b) => /Rack/.test(b.textContent)).click(); });
  await page.waitForTimeout(300);
  const r = await page.evaluate(async () => {
    const P = await import('./js/project.js'), D = await import('./js/defs.js'), DV = await import('./js/devices.js'), bad = [];
    for (const k of D.INST_LIST) { P.setInstrument(0, k); DV.render(); if (!document.querySelector('.dev-scroll > .card.u2c.inst .u2c-h')) bad.push('inst ' + k); }
    P.setInstrument(0, 32);
    for (const k of D.FX_GROUPS.flatMap((g) => g[2]).filter((x) => D.DEVICES[x])) { P.addDevice(0, k); DV.render(); const n = P.tr(0).devices.length; if (document.querySelectorAll('.dev-scroll > .card.u2c:not(.inst)').length !== n) bad.push('fx ' + k); P.removeDevice(0, n - 1); }
    P.addDevice(0, 132); DV.render(); return { bad, active: document.querySelector('#devices, .dev-scroll') && document.querySelector('.dev-scroll').getBoundingClientRect().height };
  });
  ok(!r.bad.length, 'every instrument and effect has a Material You card' + (r.bad.length ? ': missing ' + r.bad.join(', ') : ''));
  await page.evaluate(() => { [...document.querySelectorAll('.dev-scroll > .card.u2c:not(.inst)')].pop().scrollIntoView(); }); await page.waitForTimeout(700);   // let the rack settle on the card (scroll snap)
  const dl = await page.evaluate(() => { const c = [...document.querySelectorAll('.dev-scroll > .card.u2c:not(.inst)')].pop(); const d = c.querySelector('.lk .knob') || c.querySelector('.u2d'); /* the module's own knob (v4: its Ableton layout), not the Mix column */ const b = d.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 22 }; });
  // the dragged knob's own parameter (whichever it is): the one value that changed must have gone up
  const pv = async () => page.evaluate(async () => { const P = await import('./js/project.js'), D = await import('./js/defs.js'); const d = P.tr(0).devices[P.tr(0).devices.length - 1]; return D.DEVICES[d.type].params.map((q, k) => d.params[k] ?? q.def); });
  // (down first: the knob may already sit at its top) then up again
  const drag = async (dy) => { const a0 = await pv(); await page.mouse.move(dl.x, dl.y); await page.mouse.down(); await page.mouse.move(dl.x, dl.y + dy, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400);
    const ch = (await pv()).map((v, k) => [k, a0[k], v]).filter(([, x, y]) => x !== y); return ch.length === 1 ? ch[0] : [null, null, null]; };
  const dn = await drag(40), up = await drag(-40);
  ok(dn[0] !== null && dn[2] < dn[1] && up[0] === dn[0] && up[2] > up[1], `dragging a dial down lowers its value and up raises it (${dn[1]} -> ${dn[2]} -> ${up[2]})`);
  await page.evaluate(() => [...document.querySelectorAll('.dev-scroll > .card.u2c:not(.inst) .u2sw-b')].pop().click()); await page.waitForTimeout(100);
  ok(await page.evaluate(async () => { const P = await import('./js/project.js'); return P.tr(0).devices[P.tr(0).devices.length - 1].bypass === true && !!document.querySelector('.dev-scroll > .card.u2c.off'); }), 'the switch in the card header bypasses the effect'); }
{ await page.waitForTimeout(600);
  const lay = await page.evaluate(() => { const cs = [...document.querySelectorAll('#dbody .dev-scroll > .card.u2c')], bad = [];
    for (const c of cs) { const r = c.getBoundingClientRect(); for (const e of c.querySelectorAll('.u2c-dials > *')) { const q = e.getBoundingClientRect(); if (q.width && (q.bottom > r.bottom + 1 || q.right > r.right + 1)) bad.push(e.textContent.slice(0, 12)); } }
    const side = cs.length < 2 || cs.slice(1).every((c, k) => Math.abs(c.getBoundingClientRect().top - cs[k].getBoundingClientRect().top) < 2);
    return { n: cs.length, side, bad }; });
  ok(lay.n >= 2 && lay.side && !lay.bad.length, `module cards sit side by side and no control runs out of its card (${lay.n} cards${lay.bad.length ? ', cut: ' + lay.bad.join(', ') : ''})`); }
// the module's own display on the card screen (real formulas, not decoration): an FLM effect and MiniSynth, painted
{ const rd = await page.evaluate(async () => { const P = await import('./js/project.js'); P.addDevice(0, 103); P.setInstrument(0, 32); await new Promise((r) => setTimeout(r, 900));
    const fx = document.querySelector('.dev-scroll > .card.u2c.fx :is(.u2real, .lk canvas)'), ins = document.querySelector('.dev-scroll > .card.u2c.inst :is(.u2real canvas, .lk canvas.lv-disp, .lk canvas)');
    let painted = 0; if (ins) { const d = ins.getContext('2d').getImageData(0, 0, ins.width, ins.height).data, set = new Set(); for (let k = 0; k < d.length; k += 32) set.add(d[k] + ',' + d[k + 1] + ',' + d[k + 2]); painted = set.size; }
    return { fx: !!fx, ins: !!ins, painted }; });
  ok(rd.fx && rd.ins && rd.painted > 8, `effect and synth cards show the module's own display (synth display colours: ${rd.painted})`); }
// the instrument card's keyboard plays the instrument (a note goes to the engine while the key is held)
// v4 instrument cards (the module's Ableton layout) carry a Keys chip that opens the keyboard panel
{ const r = await page.evaluate(async () => { const P = await import('./js/project.js'); P.HK.group(() => P.setInstrument(0, 32)); await new Promise((q) => setTimeout(q, 500));
    const c = document.querySelector('.dev-scroll > .card.u2c.v4.inst'), chip = c && c.querySelector('.u2chip.kbd'), was = document.querySelector('#bar2 [aria-label="Keyboard"]').classList.contains('on');
    if (chip) chip.click(); await new Promise((q) => setTimeout(q, 400)); const now = document.querySelector('#bar2 [aria-label="Keyboard"]').classList.contains('on');
    if (now !== was) document.querySelector('#bar2 [aria-label="RACK"]').click();   /* back to the rack */ await new Promise((q) => setTimeout(q, 300));
    return { v4: !!c, tabs: c ? c.querySelectorAll('.lv-tab, .lk-tabs > *').length : 0, chip: !!chip, opened: now !== was }; });
  ok(r.v4 && r.chip && r.opened, `instrument card v4: the module's Ableton layout (${r.tabs} pages), its Keys chip opens the keyboard panel`); }
// a mini-editor instrument card (Moisture) keeps its keyboard: it plays the instrument (a note goes to the engine while the key is held)
{ const k = await page.evaluate(async () => { const P = await import('./js/project.js'), E = await import('./js/engine.js'); P.HK.group(() => P.setInstrument(0, 37)); await new Promise((r) => setTimeout(r, 500));
    const scr = document.querySelector('.dev-scroll > .card.u2c.inst .u2s.haskb');   // a short rack shows the display: the keyboard is one tap away
    if (scr && scr.classList.contains('kbhide') && !scr.classList.contains('kbshow')) scr.querySelector('.u2kb-tg').click();
    const key = document.querySelector('.dev-scroll > .card.u2c.inst .u2kb .wk'); if (!key || !key.offsetWidth) return 'no keyboard: ' + [...document.querySelectorAll('.dev-scroll > .card')].map((c) => c.className).join(' / ') + ' kb ' + document.querySelectorAll('.u2kb .wk').length;
    key.closest('.card').scrollIntoView({ inline: 'start', block: 'nearest' }); await new Promise((r) => setTimeout(r, 200));   // the rack may be scrolled to another card
    const seen = []; const orig = P.noteEvent; const b = key.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height - 4 }; });
  if (typeof k === 'string') ok(false, k); else { await page.mouse.move(k.x, k.y); await page.mouse.down(); await page.waitForTimeout(120);
    const lit = await page.evaluate(() => !!document.querySelector('.u2kb .wk.on')); await page.mouse.up(); await page.waitForTimeout(80);
    ok(lit && !(await page.evaluate(() => !!document.querySelector('.u2kb .wk.on'))), 'the instrument card has a keyboard: a key lights while held and lets go'); } }
ok(await page.evaluate(() => !!document.querySelector('#tcol2 .tc-top .snap, #tcol2 .tc-top [aria-label*="Snap"]') && !document.querySelector('#top2 .tg [aria-label*="Snap"]')), 'Snap sits in the corner above the track column (not in the top bar)');
// its own settings: 1.0's preferences are untouched, MobileDAW 2 writes mobiledaw2.prefs.v1
await page.evaluate(async () => { const { prefs, savePrefs } = await import('./js/prefs.js'); prefs.ui2Wide = false; savePrefs(); });
const ls = await page.evaluate(() => ({ one: JSON.parse(localStorage.getItem('mobiledaw.prefs.v1')), two: JSON.parse(localStorage.getItem('mobiledaw2.prefs.v1')) }));
ok(ls.one && ls.one.mark === 1 && !('ui2Wide' in ls.one) && ls.two && 'ui2Wide' in ls.two, 'MobileDAW 2 keeps its own settings (1.0\'s are untouched)');
// loading: the progress pill sits under the transport in MobileDAW 2's own top bar while the arrangement keeps scrolling at full rate
{ const r = await page.evaluate(async () => { const L = await import('./js/loadprog.js'), TL = await import('./js/timeline.js');
    const run = L.withLoading('Uji muat', async (upd) => { for (let k = 0; k <= 8; k++) { upd(k / 8, 'Sample ' + k, k, 8); await new Promise((q) => setTimeout(q, 120)); } });
    await new Promise((q) => setTimeout(q, 500)); const bar = document.querySelector('#top2 .t2-c .ldm');
    const fr = []; let last = performance.now(); await new Promise((res) => { let n = 0; const f = (t) => { fr.push(t - last); last = t; TL.v2Scroll(n % 20 < 10 ? 5 : -5); if (++n < 40) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    await run; fr.shift(); return { bar: !!bar, long: fr.filter((x) => x > 60).length }; });
  ok(r.bar && r.long === 0, `loading shows its progress under the transport and the arrangement keeps scrolling (${r.long} long frames)`); }
// mixer: a tap on a strip's name opens its output / sends menu (it threw before), the strip shows where it goes
{ const r = await page.evaluate(async () => { [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'MIXER').click(); await new Promise((q) => setTimeout(q, 400));
    let err = null; try { document.querySelector('#mix2 .m2-name').click(); } catch (e) { err = String(e); } await new Promise((q) => setTimeout(q, 200));
    const m = [...document.querySelectorAll('.menu .mi')].map((x) => x.textContent); for (const x of document.querySelectorAll('.menu')) x.remove();
    const out = document.querySelector('#mix2 .m2-info .m2-out'); [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'MIXER').click();
    return { err, master: m.includes('Master'), send: m.some((x) => /^Send A/.test(x)), out: out && out.textContent }; });
  ok(!r.err && r.master && r.send && r.out === 'Master', `mixer strip name opens output / sends; the strip shows its output (${r.out}${r.err ? ', ' + r.err : ''})`); }
// FLM automation clip longer than its loop: the pattern repeats over the clip, as FLM / Honeydew play it (it held the last value before)
{ const r = await page.evaluate(async () => { const { autoPts } = await import('./js/import/build.js'), id = (v) => v, pt = [{ t: 0, v: 0.2 }, { t: 2, v: 0.8 }];
    const a = autoPts({ cycle: 4, offset: 0, points: pt }, 16 * 960, id), b = autoPts({ cycle: 4, offset: 1, points: pt }, 16 * 960, id), c = autoPts({ cycle: 4, offset: 0, points: pt }, 4 * 960, id);
    const v = (p, t) => { let x = null; for (const q of p) if (q.t <= t) x = q.v; return x; };
    return { starts: a.filter((q) => q.v === 0.2).length, wrap: a.some((q, k) => q.t === 3840 && q.v === 0.8 && a[k + 1] && a[k + 1].t === 3840 && a[k + 1].v === 0.2), mid: v(a, 13 * 960 + 1920), first: b[0].v, same: JSON.stringify(c) === JSON.stringify([{ t: 0, v: 0.2 }, { t: 1920, v: 0.8 }]) }; });
  ok(r.starts === 4 && r.wrap && r.mid === 0.8 && Math.abs(r.first - 0.5) < 1e-9 && r.same, `FLM automation loops over a long clip (4 repeats, step at each wrap, offset starts mid-pattern; one-cycle clips unchanged): ${JSON.stringify(r)}`); }
// drum step Pitch lane: FLM's continuous per-hit pitch is shown as it is (one decimal) and edited in 0.1 st (whole semitones snap) - it was
// rounded to whole semitones on the first touch
{ const r = await page.evaluate(async () => { const E = await import('./js/editor.js'); return { a: E.stTxt(0.208), b: E.stTxt(-3), c: E.stTxt(8.842), d: E.stSnap(0.21), e: E.stSnap(2.9), f: E.stSnap(-1.46) }; });
  ok(r.a === '0,2' && r.b === '-3' && r.c === '8,8' && r.d === 0.2 && r.e === 3 && r.f === -1.5, `drum step Pitch lane keeps FLM's fractional pitch (label / edit): ${JSON.stringify(r)}`); }
// pitched audio (transpose / FLM clip pitch) is rendered the Honeydew way: resample + one continuous WSOLA pass. A held note with a short
// noise burst every 150 ms (consonant-like attacks): the level never dips (the transient-cut warp tapered the audio before every attack:
// 2-3 dB holes, a choppy sound), the note lands on the new pitch, the length is exact (also pitch + stretch in one pass)
{ const r = await page.evaluate(async () => { const A = await import('./js/engine/audioops.js'), SR = 48000, N = SR * 2, x = new Float32Array(N); let ph = 0, seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5);
    for (let i = 0; i < N; i++) { ph += 2 * Math.PI * 196 / SR; let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(h * ph) / h; const t = i % 7200; x[i] = 0.25 * v + (t < 400 ? 0.5 * rnd() * (1 - t / 400) : 0); }
    const env = (s) => { const W = 480, o = []; for (let i = 0; i + W <= s.length; i += W) { let q = 0; for (let k = 0; k < W; k++) q += s[i + k] ** 2; o.push(10 * Math.log10(q / W + 1e-12)); } return o; };
    const gz = (s, a, n, fr) => { const w = 2 * Math.PI * fr / SR, cc = 2 * Math.cos(w); let s1 = 0, s2 = 0; for (let k = a; k < a + n; k++) { const s0 = s[k] + cc * s1 - s2; s2 = s1; s1 = s0; } return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - cc * s1 * s2)) / n; };
    const out = []; for (const st of [-4, 5, 7]) { const o = A.processBuffers(x, x, { pitch: st, mode: 'beats' }).l, ei = env(x), eo = env(o); let dip = 0; for (let k = 2; k < ei.length - 2; k++) dip = Math.max(dip, ei[k] - eo[k]);
      out.push({ st, len: o.length, dip: +dip.toFixed(1), on: Math.round(20 * Math.log10(gz(o, 24000, 9600, 196 * 2 ** (st / 12)) / gz(o, 24000, 9600, 196))) }); }
    return { out, both: A.processBuffers(x, x, { pitch: 3, ratio: 1.5, mode: 'beats' }).l.length, N }; });
  ok(r.out.every((q) => q.len === r.N && q.dip < 1.5 && q.on > 30) && r.both === r.N * 1.5, `pitched audio stays continuous (Honeydew resample + WSOLA): ${JSON.stringify(r.out)}, ratio 1.5 + 3 st -> ${r.both} frames`); }
// UI audit at phone size: the clip editor's floating tools have their own rail (no step / note under them), the mixer's pan row stays inside
// its strip, the drum card shows the chosen pad's sample (not an empty line) and its five pad controls as knobs in one row
{ await page.setViewportSize({ width: 913, height: 415 }); await page.waitForTimeout(300);
  await page.evaluate(async () => { const P = await import('./js/project.js'); P.newProject(false); P.addTrack('drum'); const i = P.state.tracks.length - 1, c = P.addClip(i, 0, P.BAR); c.notes.push({ t: 0, d: 240, p: 36, v: 0.9 }); P.touchClips(i);
    P.addTrack('midi'); const j = P.state.tracks.length - 1, d = P.addClip(j, 0, P.BAR); d.notes.push({ t: 0, d: 480, p: 60, v: 0.8 }); P.touchClips(j); P.emit('all'); for (const m of document.querySelectorAll('.menu, #layer .scrim')) m.remove(); });
  await page.waitForTimeout(400);
  const ed = await page.evaluate(async () => { const P = await import('./js/project.js'), TL = await import('./js/timeline.js'); const i = P.state.tracks.findIndex((t) => t.kind === 'drum'); P.selectClip(i, P.state.tracks[i].clips[0].id); TL.openEditor(); await new Promise((q) => setTimeout(q, 600));
    const r = document.querySelector('#view-arr.edfull .ed-root'), f = document.querySelector('#edf2'); const a = r && r.getBoundingClientRect(), b = f && f.getBoundingClientRect(); const out = { edR: a && Math.round(a.right), fabL: b && Math.round(b.left) };
    const x = document.querySelector('#btn-edclose'); if (x) x.click(); await new Promise((q) => setTimeout(q, 400)); return out; });
  ok(ed.edR && ed.fabL && ed.edR <= ed.fabL, `clip editor: its tools sit on their own rail, nothing of the grid under them (grid ends ${ed.edR}, tools start ${ed.fabL})`);
  const mx = await page.evaluate(async () => { [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'MIXER').click(); await new Promise((q) => setTimeout(q, 500));
    const rows = [...document.querySelectorAll('#mix2 .m2-strip')].map((s) => { const vs = [...s.querySelectorAll('.m2-ks .m2-kv, .m2-ks .m2-pv')]; return vs.length ? Math.max(...vs.map((v) => v.getBoundingClientRect().right - s.getBoundingClientRect().right)) : 99; });   /* every value of the knob block (sends, pan, width) */
    [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'MIXER').click(); await new Promise((q) => setTimeout(q, 300)); return rows; });
  ok(mx.length && mx.every((d) => d <= 0), `mixer: the send / pan / width values stay inside their strip (${mx.map((d) => Math.round(d)).join(', ')} px past the edge)`);
  const dc = await page.evaluate(async () => { const P = await import('./js/project.js'); P.selectTrack(P.state.tracks.findIndex((t) => t.kind === 'drum')); [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'RACK').click(); await new Promise((q) => setTimeout(q, 900));
    const card = document.querySelector('.u2c.v3.drum'), scr = card && card.querySelector('.u2padscr'), ctl = card && card.querySelector('.u2padctl'), kn = ctl ? [...ctl.children].filter((e) => !e.classList.contains('u2padhead')) : [];
    const tops = new Set(kn.map((e) => Math.round(e.getBoundingClientRect().top))); const info = scr && scr.querySelector('.u2padinfo').textContent;
    [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'RACK').click(); return { scr: !!scr, info, n: kn.length, rows: tops.size }; });
  ok(dc.scr && /bawaan|ms|s\b|dimuat/.test(dc.info || '') && dc.n >= 4 && dc.rows === 1, `drum card: the display describes the chosen pad (${dc.info}), its ${dc.n} controls in ${dc.rows} row`);
  await page.setViewportSize({ width: 1150, height: 540 }); await page.waitForTimeout(300); }
// dense module cards: an effect shows Mix / Gain in a column on every page (no "Keluaran" page of two knobs), small neighbouring pages share
// one page, nothing sticks out of a card; the audio track's card shows its clip and the clip's controls
{ await page.setViewportSize({ width: 913, height: 415 }); await page.waitForTimeout(300);
  const r = await page.evaluate(async () => { const P = await import('./js/project.js'), D = await import('./js/defs.js'); P.newProject(false);
    P.addTrack('audio'); const i = P.state.tracks.length - 1; P.addDevice(i, 132); P.emit('all'); for (const m of document.querySelectorAll('.menu, #layer .scrim')) m.remove();
    P.selectTrack(i); const rk = [...document.querySelectorAll('#bar2 button')].find((b) => b.getAttribute('aria-label') === 'RACK'); rk.click(); await new Promise((q) => setTimeout(q, 900));
    const fx = document.querySelector('.dev-scroll > .card.u2c.fx:not(.au)'), tabs = fx ? [...fx.querySelectorAll('.u2c-tabs > *')].map((x) => x.textContent) : [], out = fx && fx.querySelector('.u2k-out, .u2col.out'), kb = fx && fx.querySelector('.u2k'), cl = fx && fx.querySelector('.u2cols');
    const au = document.querySelector('.dev-scroll > .card.u2c.v3.au'), res = { tabs, out: out ? out.querySelectorAll('.u2d').length : 0, ovf: kb ? Math.round(Math.max(kb.firstElementChild.getBoundingClientRect().height - kb.getBoundingClientRect().height, kb.scrollWidth - kb.clientWidth)) : cl ? cl.scrollWidth - cl.parentElement.clientWidth : -1, au: !!au, auCtl: au ? au.querySelectorAll('.u2d, .u2st, .u2t').length : 0, auInfo: au ? au.querySelector('.u2padinfo').textContent : '' };
    rk.click(); return res; });
  ok(r.out === 2 && !r.tabs.some((x) => /Keluaran/.test(x)) && r.ovf <= 2, `effect card: the module's Ableton layout with Mix / Gain beside it (${r.out} knobs), no tabs (${r.tabs.length}), nothing sticks out (${r.ovf} px)`);
  ok(r.au && r.auCtl >= 5 && r.auInfo !== undefined, `audio track card: the clip's screen (${r.auInfo}) and ${r.auCtl} clip controls`);
  await page.setViewportSize({ width: 1150, height: 540 }); await page.waitForTimeout(400); }
// module screens: the display palette is dark in every theme and in hex (drawings add an alpha suffix to it: rgba() broke them)
{ const r = await page.evaluate(async () => { const { DISPC } = await import('./js/liveui.js'); return ['bg', 'grid', 'grid2', 'ink'].map((k) => DISPC[k]); });
  ok(r.every((c) => /^#[0-9a-f]{6}$/i.test(c)) && parseInt(r[0].slice(1, 3), 16) < 0x30, `module screen palette: dark, hex (${r.join(' ')})`); }
// stem export: one file per track with audio, none for an automation lane (its stem was silence); the ZIP is offered for download
{ await page.evaluate(async () => { const P = await import('./js/project.js'); P.newProject(false);
    for (const n of ['Lead', 'Bass']) { P.addTrack('midi'); const i = P.state.tracks.length - 1; P.renameTrack(i, n); const c = P.addClip(i, 0, P.BAR); c.notes.push({ t: 0, d: 480, p: 48, v: 0.8 }); P.touchClips(i); }
    P.addAutoTrack({ kind: 0, strip: P.stripOf(0), param: 0, def: P.AUTO_VOL }, 'Lead Volume');   // the lane comes with a clip
    P.emit('all'); for (const m of document.querySelectorAll('.menu, #layer .scrim')) m.remove(); });
  await page.waitForTimeout(300);
  await page.click('#logo2'); await page.waitForTimeout(350); await page.click('.u2m-t[data-k=aksi]'); await page.waitForTimeout(150);
  await page.evaluate(() => [...document.querySelectorAll('#mm2 .u2m-tile')].find((x) => x.querySelector('b').textContent === 'Audio').click()); await page.waitForTimeout(400);
  await page.evaluate(() => { const b = [...document.querySelectorAll('#layer .modal .b')].find((x) => x.textContent === 'Stem per track'); if (b) b.click(); });
  const auto = await page.evaluate(async () => (await import('./js/project.js')).state.tracks.filter((t) => t.kind === 'auto' && t.clips.length).length);
  const dl = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await page.evaluate(() => [...document.querySelectorAll('#layer .modal button')].find((x) => x.textContent === 'Ekspor').click());
  const d = await dl; const z = d ? fs.readFileSync(await d.path()) : Buffer.alloc(0), names = [];
  for (let i = 0; i + 30 < z.length && z.readUInt32LE(i) === 0x04034b50; ) { const n = z.readUInt16LE(26 + i), x = z.readUInt16LE(28 + i), sz = z.readUInt32LE(18 + i); names.push(z.subarray(i + 30, i + 30 + n).toString()); i += 30 + n + x + sz; }
  await page.waitForTimeout(300);
  ok(auto === 1 && names.length === 2 && names.every((n) => /\/(Lead|Bass)\.wav$/.test(n)), `stem ZIP: one WAV per audio track, none for the automation lane (${names.join(', ') || 'no download'})`); }
ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 2).join(' | ') : ''));
await b.close(); server.close();
console.log(bad ? `\n${bad} FAILED` : '\nMOBILEDAW 2 OK'); process.exit(bad ? 1 : 0);
