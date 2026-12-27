// Rysowanie szkieletu na klatce filmu.
import { J, fmt } from './analyze.js';
export const COL = { ok: '#3ecf6b', warn: '#ffc53d', bad: '#ff5147', na: '#cfd6d2', line: '#f4f5f0' };
const rank = { na: 0, ok: 1, warn: 2, bad: 3 };
const SEG = s => ({ torso: [s + 'Sh', s + 'Hip'], thigh: [s + 'Hip', s + 'Kn'], shin: [s + 'Kn', s + 'An'], foot: [s + 'He', s + 'To'], upperarm: [s + 'Sh', s + 'El'], forearm: [s + 'El', s + 'Wr'] });

export const repAt = (R, i) => R.reps.find((r, k) => i <= r.b + 2 || k === R.reps.length - 1 || i < R.reps[k + 1].a) || R.reps.at(-1);
export const inRep = (r, i) => i >= r.a && i <= r.b;
export function phaseOf(R, r, i) {
  if (!inRep(r, i)) return null;
  if (i >= r.h0 && i <= r.h1) return 'hold';
  return i >= r.con[0] && i <= r.con[1] ? 'con' : 'ecc';
}

export function drawOverlay(g, R, i, W, H, { srcW, srcH, labels = true } = {}) {
  const kx = W / srcW, ky = H / srcH, u = Math.min(W, H) / 400, P = R.P;
  const at = j => [P[j].x[i] * kx, P[j].y[i] * ky];
  const r = repAt(R, i), segCol = {};
  if (inRep(r, i)) r.checks.forEach((c, k) => { for (const s of R.def.checks[k].seg || []) if (rank[c.status] > rank[segCol[s] || 'na']) segCol[s] = c.status; });
  const both = R.def.view === 'front', sides = both ? ['l', 'r'] : [R.C.side];
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  // ślad ruchu (ciężar lub barki) z ostatniej sekundy
  const tj = { wrist: 'Wr', hip: 'Hip', shoulder: 'Sh' }[R.def.track], from = Math.max(0, i - Math.round(R.C.fps * 1.2));
  for (const s of sides) {
    g.beginPath();
    for (let k = from; k <= i; k++) { const p = P[J[s + tj]]; g.lineTo(p.x[k] * kx, p.y[k] * ky); }
    g.strokeStyle = 'rgba(80,160,255,.75)'; g.lineWidth = 2.5 * u; g.stroke();
  }
  const line = (a, b, st) => {
    const [ax, ay] = at(J[a]), [bx, by] = at(J[b]);
    for (const [w, c] of [[6.5 * u, 'rgba(0,0,0,.45)'], [3.4 * u, COL[st] || COL.line]]) { g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
  };
  if (both) { line('lSh', 'rSh', segCol.shoulders); line('lHip', 'rHip', segCol.pelvis); }
  for (const s of sides) for (const [name, [a, b]] of Object.entries(SEG(s))) if (vis(P, J[a], i) && vis(P, J[b], i)) line(a, b, segCol[name]);
  for (const s of sides) for (const k of ['Sh', 'El', 'Wr', 'Hip', 'Kn', 'An']) {
    if (!vis(P, J[s + k], i)) continue;
    const [x, y] = at(J[s + k]);
    g.beginPath(); g.arc(x, y, 3.6 * u, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.4 * u; g.strokeStyle = '#111'; g.stroke();
  }
  if (labels) R.def.live.forEach((l, k) => {
    const j = J[l.at] ?? J[R.C.side + l.at];
    if (!vis(P, j, i)) return;
    const [x, y] = at(j), left = both ? l.at[0] === 'r' ? P[j].x[i] < P[j - 1].x[i] : P[j].x[i] < P[j + 1].x[i] : R.C.facing > 0;
    const bx = Math.min(W - 13 * u, Math.max(13 * u, x + (left ? -30 : 30) * u)), by = y - 12 * u;
    g.beginPath(); g.moveTo(x, y); g.lineTo(bx, by); g.lineWidth = 1.5 * u; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.arc(bx, by, 10.5 * u, 0, 7); g.fillStyle = '#f4f5f0'; g.fill();
    g.fillStyle = '#101312'; g.font = `700 ${14 * u}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k + 1, bx, by + .5 * u);
  });
  g.restore();
}
const vis = (P, j, i) => P[j].v[i] > .3;

/** Pasek z wynikiem wtopiony w zapisany film. */
export function drawBanner(g, R, i, W, H) {
  const u = W / 400, r = repAt(R, i), pad = 12 * u, live = R.def.live;
  const worst = r.checks.map((c, k) => ({ ...c, def: R.def.checks[k] })).filter(c => c.status === 'bad' || c.status === 'warn').sort((a, b) => b.w * (1 - b.score) - a.w * (1 - a.score))[0];
  const h = 74 * u, y = H - h, F = (w, s) => `${w} ${s * u}px "Barlow Condensed", sans-serif`;
  g.save(); g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(16,19,18,.86)'; g.fillRect(0, y, W, h);
  const col = r.score >= 80 ? COL.ok : r.score >= 60 ? COL.warn : COL.bad;
  g.fillStyle = col; g.font = F(700, 44); g.textAlign = 'left'; g.fillText(r.score ?? '–', pad, y + 43 * u);
  g.fillStyle = '#f4f5f0'; g.font = F(700, 17); g.fillText(`${R.def.name}`, 84 * u, y + 21 * u);
  g.fillStyle = '#b9c1bc'; g.font = F(600, 14); g.fillText(`Powtórzenie ${r.n} z ${R.reps.length}`, 84 * u, y + 39 * u);
  g.textAlign = 'right';
  live.slice(0, 3).forEach((l, k) => { g.fillStyle = '#b9c1bc'; g.font = F(600, 12.5); const v = fmt(R.M[l.k][i], l.unit || '°'); g.fillText(`${l.label}  ${v}`, W - pad, y + (16 + k * 14) * u); });
  g.textAlign = 'left'; g.font = F(600, 14.5); g.fillStyle = worst ? COL[worst.status] : COL.ok;
  g.fillText(worst ? `${worst.def.label}: ${fmt(worst.value, worst.def.unit)} (cel: ${worst.def.target})` : 'Czyste powtórzenie', pad, y + 64 * u, W - 2 * pad);
  g.restore();
}
