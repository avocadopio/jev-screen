// Screen an English sleep-history draft (and candidate titles) against 6 reference channels before any voice or picture is made.
// Usage: node scripts/jev-screen/screen-script.mjs <draft.md|.txt> [--title "..."] [--desc "..."] [--alt "other title" ...]
//        node scripts/jev-screen/screen-script.mjs --titles-only --alt "A" --alt "B"     (topic/title check only, about $0.0001 each)
//        node scripts/jev-screen/screen-script.mjs --check-local [<draft.md|.txt>] [--title "..."] [--desc "..."] (0 API calls; word count, density decline, disclosures)
// Advisory only: a warning to re-check the topic or a rule, never an automatic reject. It does not pick winners.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { decide, J } from './common.mjs'; import { states, FORMAT } from './states.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = path.join(HERE, 'data');

export function stripDraftMarkdown(raw) {
  return raw
    .replace(/^---[\s\S]*?---/, '')
    .replace(/^#+\s.*$/gm, '')
    .replace(/\[[^\]]{0,40}\]/g, ' ')
    .replace(/[*_`>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkWordCount(script, { min = 4500, max = 5200 } = {}) {
  const words = script.trim() ? script.trim().split(/\s+/).length : 0;
  const ok = words >= min && words <= max;
  return {
    words,
    min,
    max,
    ok,
    warning: ok ? null : `word count ${words} outside target range ${min}-${max}`,
  };
}

export function checkDecliningSentenceLength(script) {
  const sentences = script
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => s.split(/\s+/).filter(Boolean).length)
    .filter(n => n > 0);
  if (sentences.length < 6) {
    return { ok: true, earlyAvg: null, lateAvg: null, sentenceCount: sentences.length, warning: null };
  }
  const third = Math.max(1, Math.floor(sentences.length / 3));
  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
  const earlyAvg = +avg(sentences.slice(0, third)).toFixed(2);
  const lateAvg = +avg(sentences.slice(-third)).toFixed(2);
  const ok = lateAvg <= earlyAvg;
  return {
    ok,
    earlyAvg,
    lateAvg,
    sentenceCount: sentences.length,
    warning: ok ? null : `final-third avg sentence length (${lateAvg}w) exceeds opening-third (${earlyAvg}w); reduce density toward end`,
  };
}

export function lintDisclosures({ title = '', description = '' } = {}) {
  const combined = `${title}\n${description}`;
  const errors = [];
  if (/\bno\s+ads\b/i.test(combined)) {
    errors.push('forbidden phrase "No Ads" found; use "No Mid-Roll Ads" instead');
  }
  if (!/\bno\s+mid-?roll\s+ads\b/i.test(combined)) {
    errors.push('missing required disclosure "No Mid-Roll Ads"');
  }
  if (!/\bblack\s+screen\s+after\s+5\s*min(?:utes?)?\b/i.test(combined)) {
    errors.push('missing required disclosure "Black Screen After 5 Min"');
  }
  return { ok: errors.length === 0, errors };
}

export function runLocalChecks({ raw = null, title = '', description = '' } = {}) {
  const result = {};
  if (raw !== null) {
    const script = stripDraftMarkdown(raw);
    result.wordCount = checkWordCount(script);
    result.sentenceDensity = checkDecliningSentenceLength(script);
  }
  if (title || description) {
    result.disclosures = lintDisclosures({ title, description });
  }
  const issues = [
    result.wordCount?.warning,
    result.sentenceDensity?.warning,
    ...(result.disclosures?.errors || []),
  ].filter(Boolean);
  result.ok = issues.length === 0;
  result.issues = issues;
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const val = f => args.flatMap((a, i) => a === f ? [args[i + 1]] : []);
  const checkLocal = args.includes('--check-local');
  const titlesOnly = args.includes('--titles-only');
  const positional = args.filter((a, i) => !a.startsWith('--') && !['--title', '--desc', '--alt'].includes(args[i - 1]));
  const file = titlesOnly ? null : (positional[0] || null);

  if (checkLocal) {
    const raw = file ? fs.readFileSync(file, 'utf8') : null;
    const title = val('--title')[0] || (raw ? ((raw.match(/^#\s+(.+)$/m) || [])[1] || path.basename(file)).replace(/\s+—.*$/, '').replace(/`/g, '') : '');
    const description = val('--desc')[0] || '';
    const local = runLocalChecks({ raw, title, description });
    console.log(JSON.stringify(local, null, 2));
    if (!local.ok) process.exitCode = 1;
    return;
  }

  const CORE = JSON.parse(fs.readFileSync(path.join(HERE, 'core.json'), 'utf8'));
  const pick = (keys, need) => Object.fromEntries(keys.filter(k => CORE.questions[k].needs === need).map(k => { const { type, instructions, criteria } = CORE.questions[k]; return [k, { type, instructions, criteria }]; }));
  // reference distribution (main corpus, 280 videos)
  const corpus = JSON.parse(fs.readFileSync(path.join(REF, 'reference.json'), 'utf8')).rows;
  const stat = k => { const c = corpus.map(r => r[k]); const m = c.reduce((a, b) => a + b) / c.length; return [m, Math.sqrt(c.reduce((a, b) => a + (b - m) ** 2, 0) / c.length) || 1]; };
  const ST = Object.fromEntries([...CORE.topic, ...CORE.rules].map(k => [k, stat(k)]));
  const topicScore = o => CORE.topic.reduce((a, k) => a + CORE.sign[k] * (o[k] - ST[k][0]) / ST[k][1], 0);
  const refTopic = corpus.map(topicScore);
  const topicPct = o => Math.round(100 * refTopic.filter(t => t < topicScore(o)).length / refTopic.length);
  const nearest = o => corpus.map(r => ({ r, t: Math.abs(topicScore(r) - topicScore(o)) })).sort((a, b) => a.t - b.t).slice(0, 3).map(({ r }) => `${r.title.slice(0, 60)} (${r.channel}, ${r.tier})`);
  const titleCheck = async t => { const d = await decide({ title: t, format: FORMAT }, pick(CORE.topic, 'title')); if (!d) throw new Error('Jev call failed'); const p = topicPct(d); return { 제목: t, 소재_백분위: p, 판정: p < 20 ? '경고(소재·제목): 레퍼런스 하위권 소재와 닮음' : p < 40 ? '주의' : '통과(참고용)', 항목: Object.fromEntries(CORE.topic.map(k => [CORE.labels[k], +d[k].toFixed(2)])), 비슷한_레퍼런스: nearest(d) }; };
  const out = {};
  if (!titlesOnly) {
    const raw = fs.readFileSync(file, 'utf8');
    const script = stripDraftMarkdown(raw);
    const title = val('--title')[0] || ((raw.match(/^#\s+(.+)$/m) || [])[1] || path.basename(file)).replace(/\s+—.*$/, '').replace(/`/g, '');
    const description = val('--desc')[0] || '';
    const st = states(title, script);
    const [t, op, fl] = await Promise.all([titleCheck(title), decide(st.opening, pick(CORE.rules, 'opening')), decide(st.full, pick(CORE.rules, 'full'))]);
    if (!op || !fl) { console.error('Jev call failed'); process.exit(1); }
    const d = { ...op, ...fl };
    const rules = CORE.rules.map(k => { const col = corpus.map(r => r[k]); const worse = col.filter(v => CORE.sign[k] > 0 ? v < d[k] : v > d[k]).length / col.length; return { 항목: CORE.labels[k], 값: +d[k].toFixed(2), 레퍼런스중_더나쁜비율: Math.round(worse * 100), 위반의심: worse < 0.2 }; });
    const localChecks = runLocalChecks({ raw, title, description });
    Object.assign(out, { 원고: file, 단어수: localChecks.wordCount.words, 로컬규칙점검: localChecks, 소재제목: t, 규칙점검_조회수상관미확인: rules });
  }
  const alts = val('--alt'); if (alts.length) out.제목후보 = []; for (const a of alts) out.제목후보.push(await titleCheck(a));
  console.log(JSON.stringify(out, null, 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(err => { console.error(err); process.exitCode = 1; });
}
