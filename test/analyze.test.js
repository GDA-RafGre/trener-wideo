import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, findReps, J, fmt } from '../js/analyze.js';
import { EXERCISES } from '../js/exercises.js';
import { buildReport } from '../js/report.js';

// Szkielet 2D o znanych kątach. Sylwetka z boku (dir: 1 = w prawo) albo z przodu.
const HEIGHT = 180, PX = 3; // 3 px na cm
const rad = d => d * Math.PI / 180;
function pose({ lean = 0, thigh = 0, shin = 0, arm = 0, elbow = 170, front = false, lAbd = 10, rAbd = 10, dir = 1 }) {
  const s = f => f * HEIGHT * PX, p = Array.from({ length: 33 }, () => [0, 0, 0]);
  const off = front ? .1 : 0, z = front ? 0 : .18;
  for (const [side, k] of [['l', 1], ['r', -1]]) {
    const X = off * k * HEIGHT * PX, set = (n, x, y) => { p[J[side + n]] = [x, y, z * k]; return [x, y]; };
    const an = set('An', X, 0); set('He', X - dir * (front ? 0 : 15), 12); set('To', X + dir * (front ? 0 : 50), 14);
    const kn = set('Kn', an[0] + dir * Math.sin(rad(shin)) * s(.246), an[1] - Math.cos(rad(shin)) * s(.246));
    const hip = set('Hip', kn[0] - dir * Math.sin(rad(thigh)) * s(.245), kn[1] - Math.cos(rad(thigh)) * s(.245));
    const sh = set('Sh', hip[0] + dir * Math.sin(rad(lean)) * s(.288), hip[1] - Math.cos(rad(lean)) * s(.288));
    if (front) {
      const a = rad(side === 'l' ? lAbd : rAbd), el = set('El', sh[0] + k * Math.sin(a) * s(.186), sh[1] + Math.cos(a) * s(.186));
      set('Wr', el[0] + k * Math.sin(a) * s(.146), el[1] + Math.cos(a) * s(.146));
    } else {
      const u = rad(arm), el = set('El', sh[0] + dir * Math.sin(u) * s(.186), sh[1] + Math.cos(u) * s(.186)), w = u + rad(180 - elbow);
      set('Wr', el[0] + dir * Math.sin(w) * s(.146), el[1] + Math.cos(w) * s(.146));
    }
    set('Ear', sh[0], sh[1] - s(.1));
  }
  p[J.nose] = [(p[J.lSh][0] + p[J.rSh][0]) / 2 + dir * 20, p[J.lSh][1] - s(.1), 0];
  return p;
}
function track(fn, dur, fps = 30, noise = .8) {
  const W = 1080, H = 1920, n = Math.round(dur * fps);
  const t = { fps, t0: 0, n, W, H, found: new Uint8Array(n).fill(1), lm: new Float32Array(n * 99), wl: new Float32Array(n * 99) };
  let seed = 7; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - .5) * 2 * noise;
  for (let i = 0; i < n; i++) pose(fn(i / fps)).forEach(([x, y, z], j) => {
    const o = (i * 33 + j) * 3;
    t.lm.set([(540 + x + rnd()) / W, (1500 + y + rnd()) / H, .95], o); t.wl.set([x / PX / 100, y / PX / 100, z], o);
  });
  return t;
}
/** 0 -> 1 -> 0: faza 1, zatrzymanie, faza 2, odpoczynek */
const cycle = (a, hold, b, rest) => { const T = a + hold + b + rest, e = x => (1 - Math.cos(Math.PI * x)) / 2; return t => { t = (t - .5 + T * 10) % T; return t < a ? e(t / a) : t < a + hold ? 1 : t < a + hold + b ? 1 - e((t - a - hold) / b) : 0; }; };
const chk = (R, id) => R.agg.find(a => a.def.id === id);

test('uginanie: liczba powtórzeń, kąty i zbyt szybkie opuszczanie', () => {
  const c = cycle(.8, .4, .7, .3), R = analyze(track(t => ({ elbow: 160 - 112 * c(t) }), 9.3), 'curl', { heightCm: HEIGHT });
  assert.ok(R.ok); assert.equal(R.reps.length, 4);
  assert.ok(Math.abs(chk(R, 'top').avg - 48) < 4); assert.ok(Math.abs(chk(R, 'stretch').avg - 160) < 4);
  assert.equal(R.fixes[0].def.id, 'ecc'); assert.equal(chk(R, 'swing').status, 'ok'); assert.equal(chk(R, 'pin').status, 'ok');
  assert.ok(R.reps[0].tEcc < .75 && R.reps[0].tEcc > .4);
});
test('uginanie: wolne opuszczanie jest chwalone, bujanie wykrywane, w obie strony kamery', () => {
  for (const dir of [1, -1]) {
    const c = cycle(1, .5, 3, .4), R = analyze(track(t => ({ elbow: 160 - 112 * c(t), lean: -20 * c(t), dir }), 15.2), 'curl', { heightCm: HEIGHT });
    assert.equal(R.reps.length, 3); assert.equal(chk(R, 'ecc').status, 'ok'); assert.equal(chk(R, 'swing').status, 'bad');
    assert.ok(Math.abs(chk(R, 'swing').avg - 20) < 3); assert.equal(R.C.facing, dir);
  }
});
test('skala: wzrost zamienia piksele na centymetry', () => {
  const c = cycle(1, .3, 1, .3), R = analyze(track(t => ({ elbow: 160 - 100 * c(t) }), 8), 'curl', { heightCm: HEIGHT });
  assert.ok(Math.abs(R.cm * PX - 1) < .03, `cm/px ${R.cm}`);
});
test('przysiad: płytki kontra głęboki', () => {
  const sq = d => { const c = cycle(1.8, .2, 1, .5); return analyze(track(t => ({ thigh: d * c(t), shin: 25 * c(t), lean: 35 * c(t) }), 11), 'squat', { heightCm: HEIGHT }); };
  const deep = sq(88), shallow = sq(52);
  assert.equal(deep.reps.length, 3); assert.equal(shallow.reps.length, 3);
  assert.equal(chk(deep, 'depth').status, 'ok'); assert.equal(chk(shallow, 'depth').status, 'bad');
  assert.ok(deep.score > shallow.score + 15); assert.equal(chk(deep, 'heel').status, 'ok');
});
test('martwy ciąg: biodra uciekające w górę przed barkami', () => {
  const dl = early => { const c = cycle(1.4, .5, 1.3, .6); return analyze(track(t => { const u = c(t); return { thigh: 60 * (1 - u), shin: 12 * (1 - u), lean: early ? Math.max(0, 50 + 80 * u - 130 * u * u) : 55 * (1 - u) }; }, 12), 'deadlift', { heightCm: HEIGHT }); };
  assert.equal(chk(dl(false), 'hips').status, 'ok'); assert.notEqual(chk(dl(true), 'hips').status, 'ok');
});
test('wznosy bokiem: asymetria', () => {
  const c = cycle(1, .3, 1.8, .4), go = r => analyze(track(t => ({ front: true, lAbd: 12 + 75 * c(t), rAbd: 12 + r * c(t) }), 11), 'lateral', { heightCm: HEIGHT });
  assert.equal(chk(go(75), 'sym').status, 'ok'); assert.equal(chk(go(50), 'sym').status, 'bad'); assert.equal(go(75).reps.length, 3);
});
test('ochrona pleców podnosi wagę błędów lędźwi', () => {
  const c = cycle(1, .4, 1, .4), T = track(t => ({ elbow: 160 - 112 * c(t), lean: -14 * c(t) }), 9);
  assert.ok(analyze(T, 'curl', { heightCm: HEIGHT, focus: ['back'] }).score < analyze(T, 'curl', { heightCm: HEIGHT }).score);
});
test('ruch przygotowawczy nie jest liczony jako powtórzenie', () => {
  const x = [], add = (from, to, n) => { for (let i = 0; i < n; i++) x.push(from + (to - from) * i / n); };
  add(0, 28, 20); add(28, 0, 20); for (let k = 0; k < 5; k++) { add(0, 100, 30); add(100, 0, 40); }
  assert.equal(findReps(x, 30, 40).length, 5);
});
test('brak sylwetki i brak ruchu dają czytelny powód zamiast oceny', () => {
  const T = track(() => ({}), 4); assert.equal(analyze(T, 'squat', {}).ok, false);
  T.found.fill(0); assert.match(analyze(T, 'squat', {}).reason, /Nie widzę/);
});
test('każde ćwiczenie ma komplet danych, a raport się buduje', () => {
  for (const e of Object.values(EXERCISES)) {
    assert.equal(new Set(e.checks.map(c => c.id)).size, e.checks.length, e.id);
    for (const c of e.checks) assert.ok(c.label && c.cue && c.why && c.target && c.w > 0 && c.good !== c.bad, `${e.id}/${c.id}`);
  }
  const c = cycle(1, .4, 1, .4), R = analyze(track(t => ({ elbow: 160 - 112 * c(t) }), 9), 'curl', { heightCm: HEIGHT });
  assert.match(buildReport(R, { weight: 20 }), /20 kg, 3 powt\./); assert.equal(fmt(-.2, 'cm'), '0 cm');
});
test('zgubiona sylwetka: odmowa oceny zamiast zmyślonego wyniku', () => {
  const c = cycle(1, .4, 1, .4), T = track(t => ({ elbow: 160 - 112 * c(t) }), 9);
  for (let i = 0; i < T.n; i += 2) for (const j of [J.lWr, J.rWr, J.lEl, J.rEl]) T.lm[(i * 33 + j) * 3 + 2] = .1; // ręka niewidoczna
  const R = analyze(T, 'curl', { heightCm: HEIGHT }); assert.equal(R.ok, false); assert.match(R.reason, /nie wystawiam oceny/);
});
