import assert from 'node:assert/strict';
import test from 'node:test';

import { proFlagsNeedingLlm, resolveStructure, structureForRun } from '../src/structure.js';

test('resolveStructure: auto, llm and agent with and without an LLM key', () => {
  const cases: Array<[Parameters<typeof resolveStructure>[0], 'llm' | 'agent' | RegExp]> = [
    [{ hasLlmKey: true }, 'llm'],
    [{ hasLlmKey: false }, 'agent'],
    [{ cliMode: 'auto', hasLlmKey: true }, 'llm'],
    [{ cliMode: 'auto', hasLlmKey: false }, 'agent'],
    [{ cliMode: 'agent', hasLlmKey: true }, 'agent'],
    [{ cliMode: 'agent', hasLlmKey: false }, 'agent'],
    [{ cliMode: 'llm', hasLlmKey: true }, 'llm'],
    [{ cliMode: 'llm', hasLlmKey: false }, /--structure llm needs an LLM key.*saymd setup/],
    // Config is the fallback; the flag wins.
    [{ configMode: 'agent', hasLlmKey: true }, 'agent'],
    [{ configMode: 'llm', hasLlmKey: false }, /needs an LLM key/],
    [{ cliMode: 'auto', configMode: 'agent', hasLlmKey: true }, 'llm'],
    [{ cliMode: 'llm', configMode: 'agent', hasLlmKey: true }, 'llm'],
    // Pro flags: LLM only in this release.
    [{ hasLlmKey: true, proFlags: ['--split'] }, 'llm'],
    [{ configMode: 'agent', hasLlmKey: true, proFlags: ['--ground'] }, 'llm'],
    [{ hasLlmKey: false, proFlags: ['--split'] }, /--split needs an LLM key.*saymd setup\nAgent mode for Pro features is coming/],
    [{ cliMode: 'agent', hasLlmKey: true, proFlags: ['--continue'] }, /--continue can't be combined with --structure agent/],
  ];
  for (const [input, expected] of cases) {
    if (expected instanceof RegExp) assert.throws(() => resolveStructure(input), expected, JSON.stringify(input));
    else assert.equal(resolveStructure(input), expected, JSON.stringify(input));
  }
});

test('proFlagsNeedingLlm lists the Pro flags that call an LLM; --review has its own check', () => {
  assert.deepEqual(proFlagsNeedingLlm({}), []);
  assert.deepEqual(proFlagsNeedingLlm({ split: '.ai/tasks', ground: true, continue: '.ai/prompt.md', outLang: 'en' }), [
    '--split',
    '--ground',
    '--continue',
    '--out',
  ]);
});

test('structureForRun: which keys count as an LLM key (regression: keyed users keep llm)', () => {
  const run = (provider: Parameters<typeof structureForRun>[2], keys: Parameters<typeof structureForRun>[3]) =>
    structureForRun({}, undefined, provider, keys);
  assert.equal(run('groq', { groq: 'g' }), 'llm');
  assert.equal(run('gemini', { gemini: 'g' }), 'llm');
  assert.equal(run('openai', { openai: 'o' }), 'llm');
  assert.equal(run('openrouter', { openrouter: 'o' }), 'llm');
  assert.equal(run('deepgram', { deepgram: 'd', gemini: 'g' }), 'llm');
  assert.equal(run('elevenlabs', { elevenlabs: 'e', groq: 'g' }), 'llm');
  // STT-only key: 1.0.1 failed with "Deepgram and ElevenLabs are STT-only"; now the agent structures.
  assert.equal(run('deepgram', { deepgram: 'd' }), 'agent');
  assert.equal(run('elevenlabs', { elevenlabs: 'e' }), 'agent');
  assert.throws(() => structureForRun({ split: '.ai/tasks' }, undefined, 'deepgram', { deepgram: 'd' }), /--split needs an LLM key/);
});
