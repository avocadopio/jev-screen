// Build data/reference.json from competitor YouTube channels: list recent uploads, download English subtitles,
// compute era-adjusted views, and score every video with the Jev questions in core.json.
// Usage: node build-reference.mjs --channel https://www.youtube.com/@ChannelA --channel https://www.youtube.com/@ChannelB
//          [--per-channel 50] [--min-age-days 30] [--min-minutes 0] [--format "short description of the video format"]
//          [--questions core.json] [--out data/reference.json] [--cache .cache]
// Needs yt-dlp on PATH (or YTDLP=/path/to/yt-dlp) and OPENROUTER_API_KEY.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { decide, pool } from './common.mjs'; import { states } from './states.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const val = (f, d) => { const i = args.lastIndexOf(f); return i >= 0 ? args[i + 1] : d; };
const channels = args.flatMap((a, i) => a === '--channel' ? [args[i + 1]] : []);
if (!channels.length) { console.error('Give at least one --channel URL'); process.exit(2); }
const PER = +val('--per-channel', 50), MIN_AGE = +val('--min-age-days', 30), MIN_MIN = +val('--min-minutes', 0);
const FORMAT = val('--format', 'YouTube video');
const Q = JSON.parse(fs.readFileSync(path.resolve(val('--questions', path.join(HERE, 'core.json'))), 'utf8'));
const OUT = path.resolve(val('--out', path.join(HERE, 'data/reference.json')));
const CACHE = path.resolve(val('--cache', path.join(HERE, '.cache')));
const YTDLP = process.env.YTDLP || 'yt-dlp';
fs.mkdirSync(CACHE, { recursive: true });

const yt = a => execFileSync(YTDLP, a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });

// 1. list uploads
const items = [];
for (const url of channels) {
  const base = url.replace(/\/(videos|streams|shorts|featured)?\/?$/, '');
  const list = JSON.parse(yt(['--flat-playlist', '-J', '--playlist-end', String(PER), base + '/videos']));
  const ch = list.channel || list.uploader || list.title || base;
  for (const e of list.entries || []) if (e.id) items.push({ channel: ch, id: e.id });
  console.error(`${ch}: ${list.entries?.length || 0} videos`);
}

// 2. metadata + English subtitles (cached, resumable)
const ts = s => { const [h, m, x] = s.split(':'); return +h * 3600 + +m * 60 + parseFloat(x); };
function vttToText(vtt) {
  const out = [];
  for (const block of vtt.split(/\n\n+/)) {
    const lines = block.split('\n'); const k = lines.findIndex(l => l.includes('-->')); if (k < 0) continue;
    for (let l of lines.slice(k + 1)) {
      l = l.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&#39;/g, "'").replace(/\[(music|applause|laughter)\]/gi, ' ').trim();
      if (l && out.at(-1) !== l) out.push(l);
    }
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}
const rows = [];
await pool(items, 3, async ({ channel, id }) => {
  const info = path.join(CACHE, `${id}.info.json`);
  if (!fs.existsSync(info)) {
    try { yt(['--skip-download', '--write-info-json', '--write-auto-subs', '--write-subs', '--sub-langs', 'en,en-orig,en-US,en-GB', '--sub-format', 'vtt', '-o', path.join(CACHE, '%(id)s.%(ext)s'), `https://www.youtube.com/watch?v=${id}`]); }
    catch (e) { console.error('skip', id, String(e.stderr || e).split('\n')[0]); return; }
  }
  if (!fs.existsSync(info)) return;
  const m = JSON.parse(fs.readFileSync(info, 'utf8'));
  const sub = ['en', 'en-US', 'en-GB', 'en-orig'].map(l => path.join(CACHE, `${id}.${l}.vtt`)).find(f => fs.existsSync(f));
  const d = m.upload_date ? new Date(`${m.upload_date.slice(0, 4)}-${m.upload_date.slice(4, 6)}-${m.upload_date.slice(6)}T12:00:00Z`) : null;
  rows.push({ channel, id, title: m.title, date: d?.toISOString().slice(0, 10), views: m.view_count ?? null, minutes: +((m.duration || 0) / 60).toFixed(1), ageDays: d ? Math.round((Date.now() - d) / 864e5) : null, text: sub ? vttToText(fs.readFileSync(sub, 'utf8')) : '' });
});

// 3. era-adjusted views: log10(views) minus the median of the 8 nearest-in-date mature videos of the same channel
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
for (const r of rows) r.mature = r.ageDays >= MIN_AGE && r.views > 0 && r.minutes >= MIN_MIN && r.text.split(' ').length > 300;
for (const r of rows) if (r.mature) {
  const nb = rows.filter(p => p.channel === r.channel && p.mature && p.id !== r.id).map(p => ({ p, d: Math.abs(new Date(p.date) - new Date(r.date)) })).sort((a, b) => a.d - b.d).slice(0, 8).map(x => Math.log10(x.p.views));
  r.rel = +(Math.log10(r.views) - med(nb)).toFixed(3);
}
for (const ch of new Set(rows.map(r => r.channel))) {
  const rk = rows.filter(r => r.channel === ch && r.rel != null).sort((a, b) => b.rel - a.rel);
  rk.forEach((r, i) => { r.relRank = i + 1; r.tier = i < rk.length / 4 ? 'top25' : i >= rk.length * 3 / 4 ? 'bottom25' : 'middle'; });
}

// 4. score with Jev
const by = n => Object.fromEntries(Object.entries(Q.questions).filter(([k, v]) => v.needs === n && [...Q.topic, ...Q.rules].includes(k)).map(([k, v]) => [k, { type: v.type, instructions: v.instructions, criteria: v.criteria }]));
const groups = ['title', 'opening', 'full'].map(n => [n, by(n)]).filter(([, q]) => Object.keys(q).length);
const scored = []; const todo = rows.filter(r => r.relRank);
console.error(`scoring ${todo.length} videos (about $${(todo.length * 0.0005).toFixed(2)})`);
await pool(todo, 6, async r => {
  const st = states(r.title, r.text, FORMAT);
  const parts = await Promise.all(groups.map(([g, q]) => decide(st[g], q)));
  if (parts.some(p => !p)) return;
  scored.push({ title: r.title, channel: r.channel, tier: r.tier, rel: r.rel, ...Object.assign({}, ...parts) });
});
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ built: new Date().toISOString(), format: FORMAT, channels, note: 'Public titles, channel names, era-adjusted view rank and Jev scores only. No transcripts.', rows: scored }));
console.error(`wrote ${scored.length} rows to ${OUT}`);
