import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  checkWordCount,
  checkDecliningSentenceLength,
  lintDisclosures,
  runLocalChecks,
} from './screen-script.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT = fileURLToPath(new URL('./screen-script.mjs', import.meta.url));

function makeSentences(count, wordsEach) {
  const unit = Array.from({ length: wordsEach }, (_, i) => `word${i}`).join(' ') + '.';
  return Array.from({ length: count }, () => unit).join(' ');
}

test('checkWordCount enforces 4500-5200 word band', () => {
  const good = Array.from({ length: 4800 }, () => 'sleep').join(' ');
  assert.equal(checkWordCount(good).ok, true);
  assert.equal(checkWordCount('too short').ok, false);
  const tooLong = Array.from({ length: 5300 }, () => 'sleep').join(' ');
  assert.equal(checkWordCount(tooLong).ok, false);
});

test('checkDecliningSentenceLength passes when final third is shorter than opening third', () => {
  const good = `${makeSentences(10, 18)} ${makeSentences(10, 14)} ${makeSentences(10, 9)}`;
  const resGood = checkDecliningSentenceLength(good);
  assert.equal(resGood.ok, true);
  assert.ok(resGood.lateAvg < resGood.earlyAvg);

  const bad = `${makeSentences(10, 8)} ${makeSentences(10, 12)} ${makeSentences(10, 20)}`;
  const resBad = checkDecliningSentenceLength(bad);
  assert.equal(resBad.ok, false);
  assert.match(resBad.warning, /exceeds opening-third/u);
});

test('lintDisclosures rejects No Ads and requires both standard disclosures', () => {
  const ok = lintDisclosures({
    title: 'How Ancient Roman Aqueducts Carried Water | No Mid-Roll Ads | Black Screen After 5 Min',
  });
  assert.equal(ok.ok, true);

  const badNoAds = lintDisclosures({
    title: 'Ancient Aqueducts | No Ads | Black Screen After 5 Min',
  });
  assert.equal(badNoAds.ok, false);
  assert.ok(badNoAds.errors.some(e => /forbidden phrase "No Ads"/u.test(e)));

  const missingBlack = lintDisclosures({
    title: 'Ancient Aqueducts | No Mid-Roll Ads',
  });
  assert.equal(missingBlack.ok, false);
  assert.ok(missingBlack.errors.some(e => /Black Screen After 5 Min/u.test(e)));
});

test('CLI --check-local runs offline without API calls', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sleep-screen-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const draft = path.join(dir, 'draft.md');
  const body = `${makeSentences(120, 20)} ${makeSentences(120, 14)} ${makeSentences(120, 6)}`; // 4800 words, declining
  await writeFile(draft, `# Quiet Roads | No Mid-Roll Ads | Black Screen After 5 Min\n\n${body}\n`, 'utf8');

  const ok = await execFileAsync(process.execPath, [SCRIPT, '--check-local', draft]);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.wordCount.words, 4800);

  await assert.rejects(
    execFileAsync(process.execPath, [SCRIPT, '--check-local', '--title', 'Quiet Roads | No Ads']),
    (err) => err.code === 1 && /forbidden phrase/u.test(err.stdout),
  );
});

test('runLocalChecks combines word count, density, and disclosures', () => {
  const res = runLocalChecks({
    raw: 'Short test sentence.',
    title: 'Bad Title | No Ads',
  });
  assert.equal(res.ok, false);
  assert.ok(res.issues.length >= 2);
});
