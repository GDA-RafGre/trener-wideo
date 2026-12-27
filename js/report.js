import { fmt, mean } from './analyze.js';
const n1 = v => v.toFixed(1).replace('.', ',');
/** Tekst do wklejenia trenerowi (człowiekowi, TrueCoach albo czatowi z Claude). */
export function buildReport(R, meta = {}) {
  const L = [], d = new Date(meta.at || Date.now());
  L.push(`ANALIZA WIDEO: ${R.def.name}`, d.toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }));
  const load = [meta.weight && `${String(meta.weight).replace('.', ',')} kg`, `${R.reps.length} powt.`, meta.rpe && `RPE ${String(meta.rpe).replace('.', ',')}`].filter(Boolean).join(', ');
  L.push(`Seria: ${load}`, `Ocena techniki: ${R.score}/100 (powtórzenia: ${R.reps.map(r => r.score ?? '–').join(', ')})`);
  L.push(`Średnie tempo: opuszczanie ${n1(mean(R.reps.map(r => r.tEcc)))} s, zatrzymanie ${n1(mean(R.reps.map(r => r.tHold)))} s, podnoszenie ${n1(mean(R.reps.map(r => r.tCon)))} s`);
  if (R.vLoss !== null) L.push(`Spadek prędkości, najszybsze vs ostatnie powtórzenie: ${Math.max(0, R.vLoss)}%`);
  if (R.fixes.length) { L.push('', 'DO POPRAWY (od najważniejszego):'); R.fixes.forEach((f, i) => L.push(`${i + 1}. ${f.def.label}: średnio ${fmt(f.avg, f.def.unit)}, najgorzej ${fmt(f.worst.value, f.def.unit)} w powt. ${f.worst.rep}; cel: ${f.def.target}; ${f.failed} z ${f.total} powt. poza celem`)); }
  if (R.good.length) { L.push('', 'W PORZĄDKU:'); R.good.forEach(f => L.push(`- ${f.def.label}: średnio ${fmt(f.avg, f.def.unit)}`)); }
  if (R.na.length) L.push('', `NIEOCENIONE (słaba widoczność): ${R.na.map(f => f.def.label).join(', ')}`);
  if (meta.note) L.push('', `Moja notatka: ${meta.note}`);
  if (R.warnings.length) L.push('', `Uwagi do pomiaru: ${R.warnings.join(' ')}`);
  if (R.def.manual) L.push('', `Poza zasięgiem pomiaru: ${R.def.manual}`);
  L.push('', 'Pytanie do trenera: co zmienić w następnej sesji (ciężar, tempo, ćwiczenia uzupełniające)?');
  return L.join('\n');
}
