// Silnik analizy: punkty ciała -> kąty -> powtórzenia -> oceny.
// Czysty JS bez DOM, dzięki czemu da się go testować w Node (npm test).
import { EXERCISES } from './exercises.js';

export const J = {
  nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28, lHe: 29, rHe: 30, lTo: 31, rTo: 32,
};
const N = 33, DEG = 180 / Math.PI;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
export const quantile = (a, q) => {
  const s = [...a].filter(Number.isFinite).sort((x, y) => x - y);
  return s.length ? s[clamp(Math.round(q * (s.length - 1)), 0, s.length - 1)] : NaN;
};

// ---------- wygładzanie ----------
function fillGaps(v, ok) {
  const n = v.length, out = Float64Array.from(v);
  let prev = -1;
  for (let i = 0; i < n; i++) {
    if (!ok[i]) continue;
    if (prev < 0) for (let k = 0; k < i; k++) out[k] = v[i];
    else for (let k = prev + 1; k < i; k++) out[k] = v[prev] + (v[i] - v[prev]) * (k - prev) / (i - prev);
    prev = i;
  }
  if (prev >= 0) for (let k = prev + 1; k < n; k++) out[k] = v[prev];
  return out;
}
function median(v, h) {
  return v.map((_, i) => {
    const w = [...v.slice(Math.max(0, i - h), i + h + 1)].sort((a, b) => a - b);
    return w[w.length >> 1];
  });
}
function gauss(v, sigma) {
  if (sigma < 0.3) return v;
  const r = Math.ceil(sigma * 2.5), k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i ** 2) / (2 * sigma ** 2)));
  return v.map((_, i) => {
    let s = 0, w = 0;
    for (let d = -r; d <= r; d++) {
      const x = v[i + d];
      if (x !== undefined) { s += x * k[d + r]; w += k[d + r]; }
    }
    return s / w;
  });
}

/** track: {fps, t0, W, H, n, found:Uint8Array, lm:Float32Array(n*33*3: x,y,vis), wl:Float32Array(n*33*3: x,y,z)} */
export function smoothTrack(track) {
  const { n, fps, W, H, lm, wl, found } = track;
  const P = [], Q = [];
  for (let j = 0; j < N; j++) {
    const col = (src, c, m) => Float64Array.from({ length: n }, (_, i) => src[(i * N + j) * 3 + c] * m);
    const s = v => gauss(median(fillGaps(v, found), 1), 0.05 * fps);
    P.push({ x: s(col(lm, 0, W)), y: s(col(lm, 1, H)), v: col(lm, 2, 1) });
    Q.push({ x: s(col(wl, 0, 1)), y: s(col(wl, 1, 1)), z: s(col(wl, 2, 1)) });
  }
  return { P, Q };
}

// ---------- ustawienie kamery ----------
// 0° = przodem/tyłem do kamery, 90° = idealnie bokiem.
function cameraYaw(Q, n) {
  const a = [];
  for (let i = 0; i < n; i++) for (const [l, r] of [[J.lSh, J.rSh], [J.lHip, J.rHip]])
    a.push(Math.atan2(Math.abs(Q[l].z[i] - Q[r].z[i]), Math.abs(Q[l].x[i] - Q[r].x[i])) * DEG);
  return quantile(a, 0.5);
}

// Nagranie skośne: obracamy model 3D tak, by patrzeć na sylwetkę dokładnie z boku.
function sagittal(Q, P, n, standing) {
  let dx = 0, dz = 0;
  for (let i = 0; i < n; i++) for (const [l, r] of [[J.lSh, J.rSh], [J.lHip, J.rHip]]) {
    dx += Q[l].x[i] - Q[r].x[i]; dz += Q[l].z[i] - Q[r].z[i];
  }
  const m = Math.hypot(dx, dz) || 1;
  let fx = -dz / m, fz = dx / m, s = 0;       // prostopadle do linii barków
  for (let i = 0; i < n; i++) for (const [a, b] of [[J.lTo, J.lHe], [J.rTo, J.rHe]])
    s += (Q[a].x[i] - Q[b].x[i]) * fx + (Q[a].z[i] - Q[b].z[i]) * fz;
  if (s < 0) { fx = -fx; fz = -fz; }
  const out = Q.map((q, j) => ({ x: q.x.map((x, i) => x * fx + q.z[i] * fz), y: q.y.slice(), v: P[j].v }));
  if (standing) {                              // stopy jako punkt odniesienia
    for (let i = 0; i < n; i++) {
      const ax = (out[J.lAn].x[i] + out[J.rAn].x[i]) / 2, ay = (out[J.lAn].y[i] + out[J.rAn].y[i]) / 2;
      for (const o of out) { o.x[i] -= ax; o.y[i] -= ay; }
    }
  }
  return out;
}

// ---------- skala px -> cm ----------
// Długości segmentów ciała jako ułamek wzrostu (Drillis & Contini). Działa też w leżeniu i w opadzie,
// gdzie pomiar "od głowy do podłogi" nie ma sensu.
function cmPerPx(P, n, heightCm) {
  const segs = [
    [J.lHip, J.lKn, .245], [J.rHip, J.rKn, .245], [J.lKn, J.lAn, .246], [J.rKn, J.rAn, .246],
    [J.lSh, J.lHip, .288], [J.rSh, J.rHip, .288], [J.lSh, J.lEl, .186], [J.rSh, J.rEl, .186],
    [J.lEl, J.lWr, .146], [J.rEl, J.rWr, .146],
  ];
  let px = 0, k = 0;
  for (const [a, b, f] of segs) {
    const d = [];
    for (let i = 0; i < n; i++) if (P[a].v[i] > .6 && P[b].v[i] > .6) d.push(Math.hypot(P[a].x[i] - P[b].x[i], P[a].y[i] - P[b].y[i]));
    if (d.length > n * .3) { px += quantile(d, .85); k += f; }
  }
  return px ? k * heightCm / px : NaN;
}

// ---------- kąty ----------
function angle(a, b, c, i) {
  const ux = a.x[i] - b.x[i], uy = a.y[i] - b.y[i], vx = c.x[i] - b.x[i], vy = c.y[i] - b.y[i];
  return Math.acos(clamp((ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1), -1, 1)) * DEG;
}

function buildContext(P, n, cm, def) {
  const ids = Array.from({ length: n }, (_, i) => i);
  const vis = j => mean([...P[j].v]);
  const sideVis = s => ['Sh', 'El', 'Wr', 'Hip', 'Kn', 'An'].reduce((a, k) => a + vis(J[s + k]), 0);
  let side = sideVis('l') >= sideVis('r') ? 'l' : 'r';
  if (def.frontLeg) side = mean([...P[J.lAn].y]) >= mean([...P[J.rAn].y]) ? 'l' : 'r'; // wykrok: noga na podłodze
  const g = (k, s = side) => P[J[s + k]];
  const mid = (a, b) => ({ x: a.x.map((x, i) => (x + b.x[i]) / 2), y: a.y.map((y, i) => (y + b.y[i]) / 2) });
  let f = mean(ids.map(i => g('To').x[i] - g('He').x[i]));
  if (def.lying) f = mean(ids.map(i => g('Sh').x[i] - g('Hip').x[i]));
  const facing = f >= 0 ? 1 : -1;
  const C = { P, J, n, cm, side, facing, g, mid, ids };
  const M = {};
  for (const s of ['l', 'r']) {
    M[s + 'Knee'] = ids.map(i => angle(g('Hip', s), g('Kn', s), g('An', s), i));
    M[s + 'Elbow'] = ids.map(i => angle(g('Sh', s), g('El', s), g('Wr', s), i));
    M[s + 'Hip'] = ids.map(i => angle(g('Sh', s), g('Hip', s), g('Kn', s), i));
    M[s + 'Abd'] = ids.map(i => angle(g('Hip', s), g('Sh', s), g('El', s), i));
  }
  for (const k of ['Knee', 'Elbow', 'Hip', 'Abd']) {
    M[k.toLowerCase()] = M[side + k];
    M[k.toLowerCase() + 'Avg'] = ids.map(i => (M['l' + k][i] + M['r' + k][i]) / 2);
  }
  const sh = g('Sh'), hip = g('Hip'), kn = g('Kn'), an = g('An'), el = g('El'), wr = g('Wr'), he = g('He'), to = g('To');
  const tilt = (a, b) => ids.map(i => Math.atan2((b.x[i] - a.x[i]) * facing, a.y[i] - b.y[i]) * DEG);
  M.lean = tilt(hip, sh);                      // tułów od pionu, + = do przodu
  M.shin = tilt(an, kn);                       // piszczel od pionu
  M.forearm = tilt(el, wr);
  M.thigh = ids.map(i => Math.atan2(kn.y[i] - hip.y[i], Math.abs(kn.x[i] - hip.x[i])) * DEG); // 0 = udo równolegle
  M.bodyline = ids.map(i => angle(sh, hip, an, i));
  // odległość punktu od linii tułowia: + przed ciałem, - za plecami
  const fwd = p => ids.map(i => {
    const ux = sh.x[i] - hip.x[i], uy = sh.y[i] - hip.y[i], L = Math.hypot(ux, uy) || 1;
    return ((p.x[i] - hip.x[i]) * -uy + (p.y[i] - hip.y[i]) * ux) / L * facing * cm;
  });
  M.elbowFwd = fwd(el);
  // ramię względem tułowia, + = łokieć wysunięty do przodu
  M.armSwing = ids.map(i => Math.asin(clamp(M.elbowFwd[i] / cm / (Math.hypot(el.x[i] - sh.x[i], el.y[i] - sh.y[i]) || 1), -1, 1)) * DEG);
  M.barFoot = ids.map(i => Math.abs(wr.x[i] - (he.x[i] + to.x[i]) / 2) * cm);
  M.heel = he.y.map(y => -y * cm);
  M.shoulderH = sh.y.map(y => -y * cm);
  M.hipH = hip.y.map(y => -y * cm);
  // przód / tył
  const mS = mid(P[J.lSh], P[J.rSh]), mH = mid(P[J.lHip], P[J.rHip]), mA = mid(P[J.lAn], P[J.rAn]), mW = mid(P[J.lWr], P[J.rWr]);
  const level = (a, b) => ids.map(i => (P[a].y[i] - P[b].y[i]) * cm); // + = lewa strona niżej
  M.shLevel = level(J.lSh, J.rSh); M.hipLevel = level(J.lHip, J.rHip); M.wrLevel = level(J.lWr, J.rWr);
  M.hipShift = ids.map(i => {                  // + = biodra uciekają w lewo ćwiczącego
    const s = Math.sign(P[J.lHip].x[i] - P[J.rHip].x[i]) || 1;
    return (mH.x[i] - mA.x[i]) * s * cm;
  });
  M.sway = ids.map(i => Math.atan2(mS.x[i] - mH.x[i], mH.y[i] - mS.y[i]) * DEG);
  M.midHipX = mH.x.map(x => x * cm);
  M.hipOverAnkle = ids.map(i => (mA.y[i] - mH.y[i]) * cm);
  M.shOverAnkle = ids.map(i => (mA.y[i] - mS.y[i]) * cm);
  M.kneeRatio = ids.map(i => Math.abs(P[J.lKn].x[i] - P[J.rKn].x[i]) / (Math.abs(P[J.lAn].x[i] - P[J.rAn].x[i]) || 1));
  M.chinOverHands = ids.map(i => (mW.y[i] - P[J.nose].y[i]) * cm);
  M.wristOverShoulder = ids.map(i => Math.abs(wr.x[i] - sh.x[i]) * cm);
  M.earShoulder = ids.map(i => (P[J.lSh].y[i] + P[J.rSh].y[i] - P[J.lEar].y[i] - P[J.rEar].y[i]) / 2 * cm);
  C.M = M;
  C.point = { wrist: def.view === 'front' ? mW : wr, hip: def.view === 'front' ? mH : hip, shoulder: def.view === 'front' ? mS : sh }[def.track];
  return C;
}

// ---------- wykrywanie powtórzeń ----------
// x rośnie w stronę punktu zwrotnego. Zygzak z progiem -> szczyty -> odrzucenie ruchów przygotowawczych.
export function findReps(x, fps, minRom) {
  const n = x.length, th = minRom * .5, piv = [];
  let dir = 0, hi = 0, lo = 0;
  for (let i = 1; i < n; i++) {
    if (x[i] > x[hi]) hi = i;
    if (x[i] < x[lo]) lo = i;
    if (dir >= 0 && x[hi] - x[i] > th) { if (dir > 0 || hi > 0) piv.push([hi, 1]); dir = -1; lo = i; hi = i; }
    else if (dir <= 0 && x[i] - x[lo] > th) { piv.push([lo, 0]); dir = 1; hi = i; lo = i; }
  }
  if (dir > 0) piv.push([hi, 1]); else if (dir < 0) piv.push([lo, 0]);
  let c = [];
  for (let k = 1; k < piv.length - 1; k++) {
    if (!piv[k][1] || piv[k - 1][1] || piv[k + 1][1]) continue;
    const v0 = piv[k - 1][0], p = piv[k][0], v1 = piv[k + 1][0];
    c.push({ v0, p, v1, up: x[p] - x[v0], down: x[p] - x[v1] });
  }
  c = c.filter(r => Math.min(r.up, r.down) >= minRom * .6 && Math.max(r.up, r.down) >= minRom);
  const typ = quantile(c.map(r => Math.min(r.up, r.down)), .5);
  const lvl = quantile(c.map(r => x[r.p]), .5);
  c = c.filter(r => Math.min(r.up, r.down) >= typ * .5 && Math.abs(x[r.p] - lvl) < typ * .6);
  return c.map(({ v0, p, v1, up, down }) => {
    const e = .07;
    let a = p, h0 = p, h1 = p, b = p;
    while (a > v0 && x[a] > x[v0] + e * up) a--;
    while (b < v1 && x[b] > x[v1] + e * down) b++;
    while (h0 > a && x[h0] > x[p] - e * up) h0--;
    while (h1 < b && x[h1] > x[p] - e * down) h1++;
    return { a, h0, p, h1, b, v0, v1, rom: Math.min(up, down) };
  }).filter(r => { const d = (r.b - r.a) / fps; return d > .5 && d < 20; });
}

// ---------- wiarygodność śledzenia ----------
// Udział pomiarów, w których staw jest poza kadrem, niewidoczny albo „teleportuje się” między klatkami.
// Model potrafi zgubić sylwetkę i nadal zwracać punkty, więc bez tej kontroli ocena byłaby zmyślona.
function untrusted(track, def, side, a, b) {
  const { lm, wl, found, fps } = track, names = /elbow/.test(def.signal) ? ['Sh', 'El', 'Wr'] : /abd/.test(def.signal) ? ['Hip', 'Sh', 'El'] : ['Sh', 'Hip', 'Kn', 'An'];
  let bad = 0, all = 0;
  for (const s of def.view === 'front' ? ['l', 'r'] : [side]) for (const k of names) for (let i = Math.max(1, a); i <= b; i++) {
    const o = (i * N + J[s + k]) * 3, q = o - N * 3;
    all++;
    if (!found[i] || lm[o] < 0 || lm[o] > 1 || lm[o + 1] < 0 || lm[o + 1] > 1 || lm[o + 2] < .3
      || (found[i - 1] && Math.hypot(wl[o] - wl[q], wl[o + 1] - wl[q + 1]) * fps > 3)) bad++;
  }
  return all ? bad / all : 1;
}

// ---------- całość ----------
export function analyze(track, exerciseId, opts = {}) {
  const def = EXERCISES[exerciseId], { fps, n } = track;
  const warnings = [];
  const seen = [...track.found].reduce((a, b) => a + b, 0) / (n || 1);
  if (n < 5 || seen < .2) return { ok: false, reason: 'Nie widzę sylwetki na nagraniu. Sprawdź światło i czy całe ciało jest w kadrze.' };
  if (seen < .85) warnings.push(`Sylwetka widoczna tylko w ${Math.round(seen * 100)}% klatek. Część pomiarów jest uzupełniona.`);
  const { P, Q } = smoothTrack(track);
  const yaw = cameraYaw(Q, n);
  let pts = P, mode = '2D';
  if (def.view === 'side' && yaw < 60 && !def.lying) {
    pts = sagittal(Q, P, n, true); mode = '3D';
    warnings.push(yaw < 30
      ? 'Kamera stoi z przodu lub z tyłu, a to ćwiczenie ocenia się z boku. Kąty są szacunkowe. Nagraj serię bokiem.'
      : 'Kamera stoi pod skosem. Kąty liczę z modelu 3D, więc są mniej dokładne niż przy ujęciu z boku.');
  } else if (def.view === 'side' && yaw < 60) {
    warnings.push('Kamera nie stoi dokładnie z boku, więc kąty są szacunkowe, a część elementów pomijam.');
  } else if (def.view === 'front' && yaw > 50) {
    warnings.push('To ćwiczenie ocenia się z przodu lub z tyłu, a kamera stoi raczej z boku. Ocena symetrii jest niepewna.');
  }
  const cm = cmPerPx(pts, n, opts.heightCm || 178);
  if (!Number.isFinite(cm)) return { ok: false, reason: 'Za mało widocznych stawów, żeby cokolwiek zmierzyć. Nagraj całą sylwetkę.' };
  const C = buildContext(pts, n, cm, def), M = C.M;
  C.fps = fps; C.oblique = def.view === 'side' && yaw < 60;
  const signal = M[def.signal];
  const x = def.turn === 'max' ? signal : signal.map(v => -v);
  const speed = C.ids.map(i => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return -(C.point.y[b] - C.point.y[a]) * cm / 100 / ((b - a) / fps || 1);
  });
  const found = findReps(x, fps, def.minRom), trust = found.map(r => untrusted(track, def, C.side, r.a, r.b));
  const kept = found.filter((_, k) => trust[k] <= .1);
  if (found.length && (kept.length < found.length * .75 || (def.lying && yaw < 18))) return { ok: false, P, warnings, signal, M, def, yaw, trust, reason: 'Model gubi sylwetkę na tym nagraniu, więc nie wystawiam oceny, bo byłaby zmyślona. Ustaw kamerę z boku, na wysokości bioder, z całym ciałem w kadrze i dobrym światłem.' };
  if (kept.length < found.length) warnings.push(`Pominięte powtórzenia, w których sylwetka była źle widoczna: ${found.length - kept.length}.`);
  const reps = kept.map((r, k) => {
    const up = [r.a, r.h0], down = [r.h1, r.b];
    r.con = def.first === 'con' ? up : down;
    r.ecc = def.first === 'con' ? down : up;
    r.n = k + 1;
    r.tCon = (r.con[1] - r.con[0]) / fps; r.tEcc = (r.ecc[1] - r.ecc[0]) / fps; r.tHold = (r.h1 - r.h0) / fps;
    r.vPeak = 0;
    for (let i = r.con[0]; i <= r.con[1]; i++) r.vPeak = Math.max(r.vPeak, Math.abs(speed[i]));
    r.checks = def.checks.map(c => runCheck(c, C, r, opts));
    const used = r.checks.filter(c => c.score !== null), w = used.reduce((s, c) => s + c.w, 0);
    r.score = w ? Math.round(100 * used.reduce((s, c) => s + c.w * c.score, 0) / w) : null;
    return r;
  });
  if (!reps.length) return { ok: false, P, warnings, signal, M, def, yaw, reason: `Nie znalazłem pełnych powtórzeń ćwiczenia „${def.name}”. Sprawdź, czy wybrałeś właściwe ćwiczenie i czy ruch jest widoczny od początku do końca.` };
  return { ok: true, trust, def, exerciseId, mode, yaw, cm, warnings, P, M, C, signal, speed, reps, ...summarize(def, reps) };
}

const status = s => s === null ? 'na' : s >= .8 ? 'ok' : s >= .4 ? 'warn' : 'bad';

function runCheck(c, C, r, opts) {
  const w = c.w * (c.tag && opts.focus?.includes(c.tag) ? 1.6 : 1);
  const base = { id: c.id, w, i: r.p, value: null, score: null, status: 'na' };
  const need = (c.need || []).flatMap(k => C.J[k] !== undefined ? [k] : c.both ? ['l' + k, 'r' + k] : [C.side + k]);
  for (const k of need) {
    let v = 0; for (let i = r.a; i <= r.b; i++) v += C.P[C.J[k]].v[i];
    if (v / (r.b - r.a + 1) < .35) return base;
  }
  let res = c.val(C.M, r, C);
  if (!Array.isArray(res)) res = [res, r.p];
  if (!Number.isFinite(res[0])) return base;
  const score = clamp((res[0] - c.bad) / (c.good - c.bad), 0, 1);
  return { ...base, value: res[0], i: res[1], score, status: status(score) };
}

export const fmt = (v, unit) => {
  if (v === null || !Number.isFinite(v)) return '–';
  const d = unit === 's' || unit === '×' ? 1 : 0;
  const s = (Math.abs(v) < .5 * 10 ** -d ? 0 : v).toFixed(d).replace('.', ',').replace('-', '−');
  return unit === '°' ? s + '°' : `${s} ${unit}`;
};

function summarize(def, reps) {
  const scored = reps.filter(r => r.score !== null);
  const score = scored.length ? Math.round(mean(scored.map(r => r.score))) : null;
  const agg = def.checks.map((c, k) => {
    const rs = reps.map(r => ({ ...r.checks[k], rep: r.n })).filter(x => x.score !== null);
    if (!rs.length) return { def: c, na: true };
    const worst = rs.reduce((a, b) => b.score < a.score ? b : a), s = mean(rs.map(x => x.score));
    return { def: c, w: rs[0].w, score: s, status: status(s), avg: mean(rs.map(x => x.value)), worst, failed: rs.filter(x => x.status !== 'ok').length, total: rs.length };
  });
  const fixes = agg.filter(a => !a.na && (a.status !== 'ok' || a.failed > a.total / 2)).sort((a, b) => b.w * (1 - b.score) - a.w * (1 - a.score));
  const good = agg.filter(a => !a.na && !fixes.includes(a));
  const na = agg.filter(a => a.na);
  const best = Math.max(...reps.map(r => r.vPeak)), last = reps.at(-1).vPeak;
  return { score, agg, fixes, good, na, vLoss: reps.length >= 3 && best > 0 ? Math.round(100 * (1 - last / best)) : null };
}
