import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { isTerminal, pasteText, saveAsNote, saveToRepo, shortPath, slug, undoSave } from '../../src/main/deliver.js';

const temp = () => mkdtemp(join(tmpdir(), 'saymd-test-'));

test('saving keeps the previous file as .bak and undo restores it', async () => {
  const repo = await temp();
  await mkdir(join(repo, '.ai'));
  await writeFile(join(repo, '.ai/prompt.md'), 'old');
  const saved = await saveToRepo(repo, '.ai/prompt.md', 'new');
  assert.equal(await readFile(saved.file, 'utf8'), 'new');
  assert.equal(await readFile(`${saved.file}.bak`, 'utf8'), 'old');
  assert.equal(await undoSave(saved, 'new'), true);
  assert.equal(await readFile(saved.file, 'utf8'), 'old');
});

test('undo removes a file that did not exist before', async () => {
  const repo = await temp();
  const saved = await saveToRepo(repo, '.ai/prompt.md', 'new');
  assert.equal(await undoSave(saved, 'new'), true);
  assert.deepEqual(await readdir(join(repo, '.ai')), []);
});

test('undo leaves a file alone when an agent changed it since', async () => {
  const repo = await temp();
  const saved = await saveToRepo(repo, '.ai/prompt.md', 'new');
  await writeFile(saved.file, 'finished by the agent');
  assert.equal(await undoSave(saved, 'new'), false);
  assert.equal(await readFile(saved.file, 'utf8'), 'finished by the agent');
});

test('a repo that was moved away is not recreated', async () => {
  const gone = join(await temp(), 'gone');
  await assert.rejects(saveToRepo(gone, '.ai/prompt.md', 'x'), /missing/);
  await assert.rejects(readdir(gone));
});

test('notes never overwrite each other', async () => {
  const dir = await temp();
  const at = new Date(2026, 11, 29, 21, 5);
  const a = await saveAsNote('Add dark mode', 'one', at, dir);
  const b = await saveAsNote('Add dark mode', 'two', at, dir);
  assert.match(a.file, /2026-12-29-2105-add-dark-mode\.md$/);
  assert.match(b.file, /2026-12-29-2105-add-dark-mode-2\.md$/);
  assert.equal(await readFile(a.file, 'utf8'), 'one');
});

test('slug handles Hungarian, other scripts and empty titles', () => {
  assert.equal(slug('Sötét mód kapcsoló a beállításokhoz!'), 'sotet-mod-kapcsolo-a-beallitasokhoz');
  assert.equal(slug('設定画面'), '設定画面');
  assert.equal(slug('../../etc'), 'etc');
  assert.equal(slug('…'), 'note');
});

test('terminals get one line, never the text itself', () => {
  const base = { markdown: '# a\nrm -rf x\n', repo: '/r/app', file: '/r/app/.ai/prompt.md', style: 'text' as const };
  for (const bundleId of ['com.apple.Terminal', 'com.googlecode.iterm2', 'com.mitchellh.ghostty']) {
    assert.equal(isTerminal(bundleId), true);
    assert.equal(pasteText({ ...base, bundleId }), '@.ai/prompt.md ');
    assert.equal(pasteText({ ...base, bundleId, file: null }), null);
  }
  assert.equal(pasteText({ ...base, bundleId: 'com.apple.Terminal', repo: null, file: '/Users/v/saymd/a b.md' }), '@"/Users/v/saymd/a b.md" ');
});

test('other apps get the text, or the file link when chosen', () => {
  const base = { markdown: 'text', repo: '/r/app', file: '/r/app/.ai/prompt.md', bundleId: 'com.todesktop.230313mzl4w4u92' };
  assert.equal(pasteText({ ...base, style: 'auto' }), 'text');
  assert.equal(pasteText({ ...base, style: 'reference' }), '@.ai/prompt.md ');
  assert.equal(pasteText({ ...base, style: 'reference', file: null }), 'text');
});

test('paths are shown relative to the repo', () => {
  assert.equal(shortPath('/r/app/.ai/prompt.md', '/r/app'), '.ai/prompt.md');
});
