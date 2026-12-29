import assert from 'node:assert/strict';
import { test } from 'node:test';

import { peakOf, secondsOf, wavFile } from '../../src/main/wav.js';
import { mergeSettings } from '../../src/main/store.js';
import { titleOf, withInstruction } from '../../src/main/pipeline-text.js';
import { calls, customAction, relativeOutput } from '../../src/shared/ipc.js';
import { wavSamples } from '../../../cli/src/local/transcriber.js';

const action = { id: 'pr', name: 'PR', template: 'default', instruction: '', output: '.ai/pr.md', raw: false };

test('broken or foreign settings fall back to defaults', () => {
  const s = mergeSettings({ save: 'yes', lang: '../x', repos: ['/a', 3], currentRepo: '/b', lastActionId: 'gone', shortcuts: { record: null, 'action:gone': 'Control+Alt+9' } }, 'nope');
  assert.equal(s.save, true);
  assert.equal(s.lang, 'auto');
  assert.deepEqual(s.repos, ['/a']);
  assert.equal(s.currentRepo, null);
  assert.equal(s.lastActionId, 'spec');
  assert.equal(s.shortcuts.record, null);
  assert.equal('action:gone' in s.shortcuts, false);
  assert.equal(mergeSettings(undefined, undefined).shortcuts.record, 'Control+Alt+R');
});

test('Free keeps one custom action, even if the file lists more', () => {
  const s = mergeSettings({}, [action, { ...action, id: 'two' }]);
  assert.deepEqual(s.customActions.map((a) => a.id), ['pr']);
});

test('a custom action can only write a Markdown file inside the repo', () => {
  for (const bad of ['/etc/x.md', '../x.md', '.ai/../../x.md', '~/x.md', 'C:/x.md', '.zshrc', '']) assert.equal(relativeOutput.safeParse(bad).success, false, bad);
  for (const good of ['.ai/pr.md', 'docs/notes.txt']) assert.equal(relativeOutput.safeParse(good).success, true, good);
  assert.equal(customAction.safeParse({ ...action, name: ' ' }).success, false);
});

test('calls from a window are checked', () => {
  assert.equal(calls.updateSettings.safeParse([{ paste: true }]).success, true);
  assert.equal(calls.updateSettings.safeParse([{ repos: ['/'] }]).success, false);
  assert.equal(calls.openLink.safeParse(['https://evil.example']).success, false);
  assert.equal(calls.openPricing.safeParse(['a&b=c']).success, false);
});

test('WAV files are what the CLI transcriber reads', () => {
  const pcm = Buffer.alloc(32_000);
  pcm.writeInt16LE(-16384, 100);
  const { samples, sampleRate, channels } = wavSamples(wavFile([pcm.subarray(0, 50), pcm.subarray(50)]));
  assert.deepEqual([samples.length, sampleRate, channels, samples[50]], [16_000, 16_000, 1, -16384]);
  assert.equal(secondsOf(pcm.length), 1);
  assert.equal(peakOf([pcm]), 0.5);
});

test('titles are the objective, or the first words', () => {
  assert.equal(titleOf({ objective: 'Add a dark mode toggle. Remember it.' }, 'x'), 'Add a dark mode toggle');
  assert.equal(titleOf({}, 'okay so'), 'okay so');
  assert.equal(titleOf({}, ''), 'Untitled');
  const long = titleOf({}, 'word '.repeat(40));
  assert.ok(long.length <= 73 && long.endsWith('…'));
});

test('an instruction lands in the draft brief', () => {
  const out = withInstruction('a\n## How to structure\n\nrules', 'Write a\nPR.');
  assert.match(out, /## How to structure\n\nFirst, the user's own instruction for this action: Write a PR\.\n\nrules/);
});
