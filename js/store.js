// Ustawienia i historia: tylko w pamięci tej przeglądarki, nic nie jest wysyłane.
const KEY = 'trener-wideo:v1';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = d => { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } };
export const settings = () => ({ height: '', focus: [], quality: null, exercise: 'squat', ...read().settings });
export const saveSettings = p => { const d = read(); d.settings = { ...d.settings, ...p }; return write(d); };
export const history = () => (read().history || []).slice().sort((a, b) => b.at - a.at);
export const addEntry = e => { const d = read(); d.history = [...(d.history || []).filter(h => h.id !== e.id), e].slice(-500); return write(d); };
export const removeEntry = id => { const d = read(); d.history = (d.history || []).filter(h => h.id !== id); return write(d); };
export const exportJson = () => JSON.stringify({ app: 'trener-wideo', version: 1, history: history() }, null, 1);
export function importJson(text) {
  const d = JSON.parse(text);
  if (d.app !== 'trener-wideo' || !Array.isArray(d.history)) throw new Error('To nie jest kopia historii z tej aplikacji.');
  const clean = d.history.filter(h => h && typeof h.id === 'string' && Number.isFinite(h.at) && typeof h.exercise === 'string');
  const cur = read(), m = new Map((cur.history || []).map(h => [h.id, h]));
  const before = m.size;
  for (const h of clean) if (!m.has(h.id)) m.set(h.id, h);
  cur.history = [...m.values()].sort((a, b) => a.at - b.at).slice(-500);
  if (!write(cur)) throw new Error('Brak miejsca w pamięci przeglądarki.');
  return m.size - before;
}
