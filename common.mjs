// Shared Jev (OpenRouter typesafe/jev-1.14) helpers for sleep-channel screening.
import fs from 'node:fs'; import os from 'node:os';
export const KEY = (process.env.OPENROUTER_API_KEY || '').trim();
export const MODEL = 'typesafe/jev-1.14';
export const J = p => fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
export async function decide(state, questions, tries = 4) {
  if (!KEY) throw new Error('Set OPENROUTER_API_KEY');
  for (let a = 0; a < tries; a++) {
    const res = await fetch('https://openrouter.ai/api/alpha/decisions', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, state, questions }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok && !j.error && j.answers) return Object.fromEntries(Object.entries(j.answers).map(([k, v]) => [k, v.type === 'score' ? v.score : v.noul ?? v.choice ?? v]));
    if (a === tries - 1) { console.error('jev fail', res.status, JSON.stringify(j).slice(0, 300)); return null; }
    await new Promise(s => setTimeout(s, 3000 * (a + 1)));
  }
}
// Plain text from "[mm:ss - mm:ss] text" captions; also the part before `untilSec`.
export function plain(tr, untilSec = Infinity) {
  const out = [];
  for (const line of tr.split('\n')) { const m = line.match(/^\[(\d+):(\d+)(?::(\d+))?\s*-[^\]]*\]\s*(.*)$/); if (!m) { if (untilSec === Infinity) out.push(line); continue; }
    const sec = m[3] !== undefined ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]); if (sec < untilSec) out.push(m[4]); }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}
// Jev's normal mode handles about 32 KB; keep the head and the ending of long scripts.
export function fit(text, maxChars = 9000) { return text.length <= maxChars ? text : text.slice(0, maxChars - 3000) + ' … ' + text.slice(-3000); }
export async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }
