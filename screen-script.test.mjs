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
  runLocalChecks,
} from './screen-script.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT = fileURLToPath(new URL('./screen-script.mjs', import.meta.url));

function makeSentences(count, wordsEach) {
  const unit = Array.from({ length: wordsEach }, (_, i) => `word${i}`).join(' ') + '.';
  return Array.from({ length: count }, () => unit).join(' ');
}

test('checkWordCount enforces an optional word band', () => {
  const text = Array.from({ length: 4800 }, () => 'w').join(' ');
  assert.equal(checkWordCount(text).ok, true);
  assert.equal(checkWordCount(text, { min: 4500, max: 5200 }).ok, true);
  assert.equal(checkWordCount('too short', { min: 100 }).ok, false);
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


test('CLI --check-local runs offline without API calls', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'jev-screen-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const draft = path.join(dir, 'draft.md');
  const body = `${makeSentences(120, 20)} ${makeSentences(120, 14)} ${makeSentences(120, 6)}`;
  await writeFile(draft, `# Quiet Roads\n\n${body}\n`, 'utf8');
  const ok = JSON.parse((await execFileAsync(process.execPath, [SCRIPT, '--check-local', draft, '--min-words', '4500', '--max-words', '5200'])).stdout);
  assert.equal(ok.ok, true);
  assert.equal(ok.wordCount.words, 4800);
  await assert.rejects(execFileAsync(process.execPath, [SCRIPT, '--check-local', draft, '--min-words', '6000']), err => err.code === 1);
});

test('runLocalChecks reports issues', () => {
  const res = runLocalChecks({ raw: 'Short test sentence.', minWords: 100 });
  assert.equal(res.ok, false);
  assert.ok(res.issues.length >= 1);
});
