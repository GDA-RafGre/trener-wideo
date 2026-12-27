import { EXERCISES } from './exercises.js';
import { analyze, fmt, clamp } from './analyze.js';
import { createDetector } from './pose.js';
import { frames, exportVideo } from './video.js';
import { drawOverlay, drawBanner, repAt, inRep, phaseOf } from './overlay.js';
import { buildReport } from './report.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tone = s => s === null ? 'na' : s >= 80 ? 'ok' : s >= 60 ? 'warn' : 'bad';
const sec = s => s.toFixed(1).replace('.', ',') + ' s';
const phone = matchMedia('(pointer:coarse)').matches;
let file = null, fileUrl = null, job = null, R = null, entry = null, track = null, busy = false;

// ---------- widoki ----------
function show(view) { for (const v of ['setup', 'progress', 'result', 'history']) $('v-' + v).hidden = v !== view; }
function route() {
  const h = location.hash === '#historia';
  $('nav-analiza').toggleAttribute('aria-current', !h); $('nav-historia').toggleAttribute('aria-current', h);
  $('video').pause();
  if (h) { renderHistory(); show('history'); } else { show(job ? 'progress' : R ? 'result' : 'setup'); if (R && !job) requestAnimationFrame(paint); }
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
$('nav-analiza').addEventListener('click', () => { if (location.hash !== '#historia' && R && !job) { closeResult(); route(); } });

// ---------- formularz ----------
const S = store.settings();
{
  const groups = {};
  for (const e of Object.values(EXERCISES)) (groups[e.group] ??= []).push(e);
  $('exercise').innerHTML = Object.entries(groups).map(([g, l]) => `<optgroup label="${g}">${l.map(e => `<option value="${e.id}">${e.name}</option>`).join('')}</optgroup>`).join('');
  $('exercise').value = EXERCISES[S.exercise] ? S.exercise : 'squat';
  $('height').value = S.height; $('quality').value = S.quality || (phone ? 'fast' : 'best');
  document.querySelectorAll('[name=focus]').forEach(c => { c.checked = S.focus.includes(c.value); });
}
const hint = () => { const e = EXERCISES[$('exercise').value]; $('viewhint').textContent = e.view === 'front' ? 'Nagraj z przodu lub z tyłu, dokładnie na wprost.' : 'Nagraj dokładnie z boku, z telefonem na wysokości bioder.'; };
hint();
$('setup').addEventListener('change', () => {
  hint();
  store.saveSettings({ height: $('height').value, exercise: $('exercise').value, quality: $('quality').value, focus: [...document.querySelectorAll('[name=focus]:checked')].map(c => c.value) });
});
const fail = msg => { $('error').textContent = msg; $('error').hidden = !msg; if (msg) $('error').scrollIntoView({ block: 'nearest' }); };

function pick(f) {
  if (!f) return;
  fail('');
  if (!f.type.startsWith('video/') && !/\.(mov|mp4|m4v|webm)$/i.test(f.name)) return fail('To nie jest plik wideo. Wybierz MOV albo MP4.');
  file = f;
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(f);
  const v = $('pv');
  $('go').disabled = true;
  v.onloadedmetadata = () => {
    const d = Number.isFinite(v.duration) ? v.duration : 0;
    if (!d) return fail('Nie mogę odczytać długości filmu. Spróbuj zapisać go ponownie w aplikacji Zdjęcia.');
    for (const id of ['from', 'to']) $(id).max = d.toFixed(1);
    $('from').value = 0; $('to').value = $('to').max; trimText();
    $('fileinfo').textContent = `${f.name}, ${(f.size / 1e6).toFixed(1).replace('.', ',')} MB, ${sec(d)}`;
    $('preview').hidden = false; $('go').disabled = false;
    v.currentTime = Math.min(.05, d / 2);
  };
  v.onerror = () => { $('preview').hidden = true; fail('Ta przeglądarka nie odczyta tego filmu. Na MacBooku użyj Safari albo nagraj w formacie „Najbardziej zgodne” (Ustawienia, Aparat, Formaty).'); };
  v.src = fileUrl; v.load();
  $('drop').classList.add('has'); $('droptext').innerHTML = '<b>Zmień film</b>';
}
const trimText = () => { $('fromout').textContent = sec(+$('from').value); $('toout').textContent = sec(+$('to').value); };
$('from').addEventListener('input', () => { if (+$('from').value > +$('to').value - 1) $('from').value = Math.max(0, +$('to').value - 1); $('pv').currentTime = +$('from').value; trimText(); });
$('to').addEventListener('input', () => { if (+$('to').value < +$('from').value + 1) $('to').value = +$('from').value + 1; $('pv').currentTime = +$('to').value; trimText(); });
$('file').addEventListener('change', e => pick(e.target.files[0]));
for (const ev of ['dragover', 'drop']) addEventListener(ev, e => e.preventDefault());
$('drop').addEventListener('dragover', () => $('drop').classList.add('over'));
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('over'));
$('drop').addEventListener('drop', e => { $('drop').classList.remove('over'); pick(e.dataTransfer.files[0]); });
$('setup').addEventListener('submit', e => { e.preventDefault(); if (file && !job) run(); });
$('cancel').addEventListener('click', () => job?.abort());

// ekran nie gaśnie w trakcie liczenia
async function awake() { try { return await navigator.wakeLock?.request('screen'); } catch { return null; } }
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

// ---------- analiza ----------
async function run() {
  const exercise = $('exercise').value, heightCm = +$('height').value, best = $('quality').value === 'best';
  const focus = [...document.querySelectorAll('[name=focus]:checked')].map(c => c.value);
  const from = +$('from').value, to = +$('to').value;
  const ctl = job = new AbortController();
  fail(''); show('progress'); scrollTo(0, 0);
  $('ptitle').textContent = 'Przygotowuję analizę'; $('ptext').textContent = ''; $('pbar').value = 0;
  const lock = await awake();
  let det;
  try {
    det = await createDetector(best ? 'heavy' : 'full', p => { $('ptext').textContent = `Wczytuję model ruchu: ${Math.round(p * 100)}%`; $('pbar').value = p; });
    // Bardzo długie nagrania: rzadsze próbkowanie zamiast wielominutowego czekania.
    const dur = to - from, fps = clamp(2400 / dur, 10, best ? 30 : 20), n = Math.floor(dur * fps);
    const times = Array.from({ length: n }, (_, i) => from + i / fps);
    track = { fps, t0: from, n, W: 0, H: 0, found: new Uint8Array(n), lm: new Float32Array(n * 99), wl: new Float32Array(n * 99) };
    $('ptitle').textContent = 'Śledzę 33 punkty ciała';
    const pc = $('pcanvas'), g = pc.getContext('2d');
    let i = 0, painted = 0; const t0 = performance.now();
    for await (const f of frames(file, times, best ? 960 : 720)) {
      if (ctl.signal.aborted) throw new DOMException('Przerwano', 'AbortError');
      if (f) {
        if (!track.W) { track.W = f.W; track.H = f.H; pc.width = f.W; pc.height = f.H; }
        const res = det.detectForVideo(f.canvas, Math.round(i * 1000 / fps) + 1), lm = res.landmarks?.[0], wl = res.worldLandmarks?.[0];
        if (lm && wl) {
          track.found[i] = 1;
          for (let j = 0; j < 33; j++) { const o = (i * 33 + j) * 3; track.lm[o] = lm[j].x; track.lm[o + 1] = lm[j].y; track.lm[o + 2] = lm[j].visibility ?? 1; track.wl[o] = wl[j].x; track.wl[o + 1] = wl[j].y; track.wl[o + 2] = wl[j].z; }
        }
        if (performance.now() - painted > 160) {
          painted = performance.now();
          g.drawImage(f.canvas, 0, 0);
          if (lm) { g.fillStyle = '#fff'; for (const p of lm) { g.beginPath(); g.arc(p.x * f.W, p.y * f.H, f.W / 130, 0, 7); g.fill(); } }
          const left = (performance.now() - t0) / (i + 1) * (n - i - 1) / 1000;
          $('ptext').textContent = `${Math.round((i + 1) / n * 100)}%` + (i > 20 ? `, zostało ok. ${left > 90 ? Math.round(left / 60) + ' min' : Math.max(1, Math.round(left)) + ' s'}` : '');
        }
        res.close?.();
      }
      $('pbar').value = ++i / n;
      await breathe();
    }
    if (!track.W) throw new Error('Nie udało się odczytać żadnej klatki filmu.');
    const out = analyze(track, exercise, { heightCm, focus });
    if (globalThis.__debug) globalThis.__last = { track, out };
    job = null;
    if (!out.ok) { show('setup'); return fail([out.reason, ...(out.warnings || [])].join(' ')); }
    R = out;
    entry = { id: crypto.randomUUID?.() ?? String(Date.now()), at: Date.now(), exercise, name: R.def.name, score: R.score, reps: R.reps.map(r => r.score), ecc: +(R.reps.reduce((s, r) => s + r.tEcc, 0) / R.reps.length).toFixed(2), vLoss: R.vLoss, fixes: R.fixes.map(f => ({ id: f.def.id, label: f.def.label })), weight: '', rpe: '', note: '' };
    store.addEntry(entry);
    renderResult(); route();
  } catch (e) {
    job = null; show('setup');
    if (e.name !== 'AbortError') { console.error(e); fail(e.message || 'Analiza się nie udała. Spróbuj ponownie w trybie „Szybko”.'); }
  } finally { job = null; try { det?.close(); } catch {} lock?.release?.().catch(() => {}); }
}

// ---------- wynik ----------
const V = $('video');
const idx = t => clamp(Math.round((t - track.t0) * track.fps), 0, track.n - 1);
let cur = 0, shownRep = null;
const seek = i => { V.pause(); cur = clamp(i, 0, track.n - 1); V.currentTime = track.t0 + cur / track.fps + .001; paint(); };

function headline() {
  const f = R.fixes[0];
  if (!f) return 'Technika trzyma się planu';
  return `Najpierw popraw: ${f.def.label.charAt(0).toLowerCase()}${f.def.label.slice(1)}`;
}
function renderResult() {
  shownRep = null; cur = 0;
  V.src = fileUrl; V.load();
  V.onloadeddata = () => { V.onloadeddata = null; seek(R.reps[0].a); };
  const avg = k => R.reps.reduce((s, r) => s + r[k], 0) / R.reps.length;
  $('verdict').innerHTML = `
    <div class="top"><div class="big t-${tone(R.score)}" id="score">${R.score ?? '–'}</div><div><h1>${headline()}</h1><p>${R.def.name}, ${R.reps.length} powt., ocena na 100</p></div></div>
    ${R.warnings.map(w => `<p class="note">${esc(w)}</p>`).join('')}
    <div class="reps" role="group" aria-label="Powtórzenia">${R.reps.map(r => `<button type="button" class="t-${tone(r.score)}" data-seek="${r.a}" data-rep="${r.n}"><small>powt. ${r.n}</small>${r.score ?? '–'}</button>`).join('')}</div>
    ${R.fixes.length ? `<h2>Co poprawić</h2><ol class="fixes">${R.fixes.map(f => `<li>
      <div class="hd"><h3>${f.def.label}</h3><span class="t-${f.status}">${fmt(f.avg, f.def.unit)}</span></div>
      <p class="cue">${f.def.cue}</p>
      <div class="nums"><span>Cel: ${f.def.target}</span><span>Poza celem: ${f.failed} z ${f.total} powt.</span></div>
      <p class="why">${f.def.why}</p>
      <button type="button" data-seek="${f.worst.i}">Pokaż najgorszy moment (powt. ${f.worst.rep}, ${fmt(f.worst.value, f.def.unit)})</button></li>`).join('')}</ol>` : ''}
    ${R.good.length || R.na.length ? `<h2>Pozostałe pomiary</h2><table><thead><tr><th>Element</th><th>Cel</th><th class="n">Średnio</th></tr></thead><tbody>${R.good.map(f => `<tr><td>${f.def.label}</td><td>${f.def.target}</td><td class="n t-ok">${fmt(f.avg, f.def.unit)}</td></tr>`).join('')}${R.na.map(f => `<tr><td>${f.def.label}</td><td>${f.def.target}</td><td class="n t-na">brak pomiaru</td></tr>`).join('')}</tbody></table>` : ''}
    ${R.def.manual ? `<p class="hint"><b>Sprawdź sam.</b> ${R.def.manual}</p><button type="button" data-seek="${R.def.turn === 'max' ? R.reps[0].a : R.reps[0].p}">Pokaż dolną pozycję</button>` : ''}
    <h2>Tempo</h2>
    <table><thead><tr><th>Powt.</th><th class="n">Opuszczanie</th><th class="n">Pauza</th><th class="n">Podnoszenie</th><th class="n">Prędkość</th></tr></thead><tbody>
    ${R.reps.map(r => `<tr><td>${r.n}</td><td class="n">${sec(r.tEcc)}</td><td class="n">${sec(r.tHold)}</td><td class="n">${sec(r.tCon)}</td><td class="n">${r.vPeak.toFixed(2).replace('.', ',')} m/s</td></tr>`).join('')}</tbody></table>
    ${R.vLoss !== null ? `<p class="hint">Ostatnie powtórzenie wolniejsze od najszybszego o ${Math.max(0, R.vLoss)}%. ${R.vLoss > 30 ? 'Duży spadek: seria była blisko upadku.' : R.vLoss > 15 ? 'Umiarkowane zmęczenie.' : 'Mały spadek: zwykle oznacza zapas powtórzeń, jeśli podnosisz z pełną intencją.'}</p>` : ''}
    <h2>Raport dla trenera</h2>
    <div class="meta">
      <div><label for="m-weight">Ciężar (kg)</label><input id="m-weight" type="text" inputmode="decimal" autocomplete="off"></div>
      <div><label for="m-rpe">RPE (1–10)</label><input id="m-rpe" type="text" inputmode="decimal" autocomplete="off"></div>
      <div class="wide"><label for="m-note">Notatka</label><input id="m-note" type="text" autocomplete="off" placeholder="np. kłucie po lewej w ostatnim powtórzeniu"></div>
      <div class="wide"><label for="report">Tekst do wklejenia trenerowi</label><textarea id="report" readonly></textarea></div>
    </div>
    <div class="row"><button type="button" id="copy">Kopiuj raport</button><button type="button" id="save">Zapisz film z analizą</button><button type="button" id="again">Nowa analiza</button></div>
    <p id="rmsg" role="status"></p>`;
  const meta = () => ({ at: entry.at, weight: $('m-weight').value.trim(), rpe: $('m-rpe').value.trim(), note: $('m-note').value.trim() });
  const upd = () => { Object.assign(entry, meta()); store.addEntry(entry); $('report').value = buildReport(R, entry); };
  for (const id of ['m-weight', 'm-rpe', 'm-note']) $(id).addEventListener('input', upd);
  upd();
  $('copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('report').value); $('rmsg').textContent = 'Skopiowano. Wklej raport w rozmowie z trenerem.'; }
    catch { $('report').focus(); $('report').select(); $('rmsg').textContent = 'Zaznaczyłem tekst. Skopiuj go ręcznie.'; }
  });
  $('save').addEventListener('click', saveVideo);
  $('again').addEventListener('click', () => { closeResult(); route(); });
}
$('verdict').addEventListener('click', e => {
  const b = e.target.closest('[data-seek]');
  if (!b) return;
  seek(+b.dataset.seek);
  $('screen').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
});
function closeResult() { if (busy) busy.abort(); V.pause(); V.removeAttribute('src'); V.load(); R = null; entry = null; track = null; }

let readyVideo = null;
async function saveVideo() {
  const btn = $('save'), msg = $('rmsg');
  if (busy) return busy.abort();
  const name = `${R.def.id}-${new Date(entry.at).toLocaleDateString('sv')}.mp4`;
  if (readyVideo?.id === entry.id) return deliver(readyVideo.blob, name, msg);
  const ctl = busy = new AbortController(), lock = await awake(), r = R, id = entry.id, tr = track;
  V.pause(); btn.textContent = 'Przerwij zapis';
  try {
    const times = Array.from({ length: tr.n }, (_, i) => tr.t0 + i / tr.fps);
    const blob = await exportVideo(file, times, tr.fps, (g, i, W, H) => { drawOverlay(g, r, i, W, H, { srcW: tr.W, srcH: tr.H }); drawBanner(g, r, i, W, H); }, p => { msg.textContent = `Zapisuję film: ${Math.round(p * 100)}%`; }, ctl.signal);
    readyVideo = { id, blob };
    // iOS wymaga świeżego dotknięcia, żeby otworzyć arkusz udostępniania
    if (phone && navigator.canShare?.({ files: [new File([blob], name, { type: 'video/mp4' })] })) { msg.textContent = 'Film gotowy. Dotknij „Udostępnij film”.'; btn.textContent = 'Udostępnij film'; }
    else { await deliver(blob, name, msg); btn.textContent = 'Pobierz film ponownie'; }
  } catch (e) { btn.textContent = 'Zapisz film z analizą'; msg.textContent = e.name === 'AbortError' ? 'Przerwano zapis.' : e.message; }
  finally { busy = false; lock?.release?.().catch(() => {}); }
}
async function deliver(blob, name, msg) {
  const f = new File([blob], name, { type: blob.type });
  if (phone && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') msg.textContent = 'Nie udało się otworzyć udostępniania.'; } return; }
  download(f, name); msg.textContent = 'Film zapisany w pobranych.';
}
function download(blob, name) { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }

// ---------- odtwarzacz ----------
function paint() {
  if (!R || $('v-result').hidden) return;
  const o = $('overlay'), dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(V.clientWidth * dpr), H = Math.round(V.clientHeight * dpr);
  if (W && H) {
    if (o.width !== W || o.height !== H) { o.width = W; o.height = H; }
    const g = o.getContext('2d'); g.clearRect(0, 0, W, H);
    drawOverlay(g, R, cur, W, H, { srcW: track.W, srcH: track.H });
  }
  drawChart();
  const r = repAt(R, cur);
  if (!$('live').children.length || $('live').dataset.ex !== R.def.id) { $('live').dataset.ex = R.def.id; $('live').innerHTML = R.def.live.map((l, k) => `<div><dt>${k + 1}. ${l.label}</dt><dd></dd></div>`).join(''); }
  [...$('live').querySelectorAll('dd')].forEach((d, k) => { const l = R.def.live[k]; d.textContent = fmt(R.M[l.k][cur], l.unit || '°'); });
  if (shownRep !== r.n) { shownRep = r.n; document.querySelectorAll('[data-rep]').forEach(b => b.setAttribute('aria-pressed', b.dataset.rep == r.n)); }
}
function tick(_, m) {
  if (!R) return;
  if (!V.paused) {
    cur = idx(m?.mediaTime ?? V.currentTime); paint();
    if (V.currentTime >= track.t0 + track.n / track.fps) V.pause();
  }
  if (!V.paused) next();
}
const next = () => V.requestVideoFrameCallback ? V.requestVideoFrameCallback(tick) : requestAnimationFrame(() => tick());
V.addEventListener('play', () => { $('play').textContent = 'Pauza'; next(); });
V.addEventListener('pause', () => { $('play').textContent = 'Odtwórz'; });
V.addEventListener('ended', () => V.pause());
for (const ev of ['loadedmetadata', 'seeked', 'loadeddata']) V.addEventListener(ev, paint);
$('play').addEventListener('click', () => { if (!V.paused) return V.pause(); if (cur >= track.n - 2 || V.ended) { cur = 0; V.currentTime = track.t0; } V.play().catch(() => {}); });
$('prev').addEventListener('click', () => seek(cur - 1));
$('next').addEventListener('click', () => seek(cur + 1));
document.querySelector('.speed').addEventListener('click', e => { const b = e.target.closest('[data-speed]'); if (b) setSpeed(+b.dataset.speed); });
function setSpeed(s) { V.defaultPlaybackRate = V.playbackRate = s; document.querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.speed === s)); }
setSpeed(.5);
addEventListener('keydown', e => {
  if (!R || $('v-result').hidden || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(e.target.tagName)) return;
  if (e.key === ' ') { e.preventDefault(); $('play').click(); } else if (e.key === 'ArrowLeft') seek(cur - 1); else if (e.key === 'ArrowRight') seek(cur + 1);
});
const ro = new ResizeObserver(() => paint()); ro.observe($('screen')); ro.observe($('chart'));

const PC = { con: '#4a96ff', hold: '#f4f5f0', ecc: '#c07bff' };
function drawChart() {
  const c = $('chart'), dpr = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
  if (!w) return;
  if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
  if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const s = R.signal, n = track.n, x = i => i / (n - 1) * w, lo = Math.min(...s), hi = Math.max(...s), y = v => h - 16 - (v - lo) / (hi - lo || 1) * (h - 40), r = repAt(R, cur);
  g.font = '600 14px "Barlow Condensed", sans-serif'; g.textAlign = 'center';
  for (const q of R.reps) {
    g.fillStyle = q === r ? '#2c3532' : '#1a1f1d'; g.fillRect(x(q.a), 0, x(q.b) - x(q.a), h);
    g.fillStyle = '#f4f5f0'; g.fillText(q.n, x((q.a + q.b) / 2), 14);
    for (const [k, [a, b]] of [['con', q.con], ['ecc', q.ecc], ['hold', [q.h0, q.h1]]]) { g.fillStyle = PC[k]; g.fillRect(x(a), h - 6, Math.max(1, x(b) - x(a)), 6); }
  }
  g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(x(i), y(s[i]));
  g.strokeStyle = '#f4f5f0'; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = '#4a96ff'; g.fillRect(x(cur) - 1, 0, 2, h); g.beginPath(); g.arc(x(cur), y(s[cur]), 5, 0, 7); g.fill();
}
{
  let drag = false; const go = e => { const b = $('chart').getBoundingClientRect(); seek(Math.round((e.clientX - b.left) / b.width * (track.n - 1))); };
  $('chart').addEventListener('pointerdown', e => { drag = true; $('chart').setPointerCapture(e.pointerId); go(e); });
  $('chart').addEventListener('pointermove', e => { if (drag) go(e); });
  for (const ev of ['pointerup', 'pointercancel']) $('chart').addEventListener(ev, () => { drag = false; });
}

// ---------- historia ----------
let filter = '';
function renderHistory() {
  const all = store.history(), box = $('hist');
  if (!all.length) { box.innerHTML = '<p>Pierwsza przeanalizowana seria pojawi się tutaj. Zobaczysz, czy ocena rośnie i które błędy wracają.</p>'; return; }
  const names = new Map(all.map(h => [h.exercise, h.name]));
  if (!names.has(filter)) filter = '';
  const list = all.filter(h => !filter || h.exercise === filter), count = {};
  for (const h of list.slice(0, 10)) for (const f of h.fixes || []) count[f.label] = (count[f.label] || 0) + 1;
  const rep = Object.entries(count).filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, 3);
  box.innerHTML = `<label for="hf">Ćwiczenie</label><select id="hf"><option value="">Wszystkie</option>${[...names].map(([k, v]) => `<option value="${esc(k)}"${k === filter ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
    ${filter && list.length > 1 ? trend(list.slice(0, 20).reverse()) : ''}
    ${rep.length ? `<h2>Błędy, które wracają</h2><p>${rep.map(([l, c]) => `${esc(l)} (${c} z ${Math.min(10, list.length)} ostatnich serii)`).join(', ')}</p>` : ''}
    <h2>Serie</h2>${list.map(h => `<div class="hrow"><strong class="t-${tone(h.score)}">${esc(h.score ?? '–')}</strong><div><b>${esc(h.name)}</b><p>${new Date(h.at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}, ${esc((h.reps || []).length)} powt.${h.weight ? `, ${esc(h.weight)} kg` : ''}${h.rpe ? `, RPE ${esc(h.rpe)}` : ''}</p><p>${(h.fixes || []).length ? 'Do poprawy: ' + h.fixes.slice(0, 3).map(f => esc(f.label.toLowerCase())).join(', ') : 'Bez uwag'}</p>${h.note ? `<p>${esc(h.note)}</p>` : ''}</div><button type="button" data-del="${esc(h.id)}" aria-label="Usuń serię ${esc(h.name)}">Usuń</button></div>`).join('')}`;
  $('hf').addEventListener('change', e => { filter = e.target.value; renderHistory(); });
}
function trend(l) {
  const W = 600, H = 150, x = i => 20 + i / (l.length - 1) * (W - 40), y = v => 128 - (v ?? 0);
  return `<h2>Ocena techniki w czasie</h2><svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Oceny kolejnych serii: ${l.map(h => +h.score || 0).join(', ')}"><path d="M20 ${y(0)}H${W - 20}M20 ${y(80)}H${W - 20}" stroke="#323a37"/><polyline points="${l.map((h, i) => `${x(i)},${y(+h.score || 0)}`).join(' ')}" fill="none" stroke="#4a96ff" stroke-width="3"/>${l.map((h, i) => `<circle cx="${x(i)}" cy="${y(+h.score || 0)}" r="5" fill="#4a96ff"/>${i === 0 || i === l.length - 1 ? `<text x="${x(i)}" y="${y(+h.score || 0) - 10}" fill="#f4f5f0" font-size="16" text-anchor="middle">${+h.score || 0}</text>` : ''}`).join('')}</svg>`;
}
let armed = null;
$('hist').addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  if (armed !== b) { if (armed) armed.textContent = 'Usuń'; armed = b; b.textContent = 'Na pewno?'; return; }
  store.removeEntry(b.dataset.del); armed = null; renderHistory();
});
$('hexport').addEventListener('click', async () => {
  const name = 'trener-wideo-historia.json', f = new File([store.exportJson()], name, { type: 'application/json' });
  if (phone && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  download(f, name);
});
$('himport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const n = store.importJson(await f.text()); renderHistory(); $('hmsg').textContent = `Dodano serii: ${n}.`; }
  catch (x) { $('hmsg').textContent = x instanceof SyntaxError ? 'Nie mogę odczytać tego pliku. Wybierz kopię zapisaną w tej aplikacji.' : x.message; }
});

route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
