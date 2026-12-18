import assert from 'node:assert/strict';
import test from 'node:test';

import { compilerBase, resolveProviderChoice, type SaymdConfig } from '../src/config.js';
import { structureForRun } from '../src/structure.js';
import { providerKeys } from '../src/config.js';

/** Who transcribes: the five-step order of zero-config local mode, with keys from env and config. */

const KEY_ENVS = ['GROQ_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'DEEPGRAM_API_KEY', 'ELEVENLABS_API_KEY', 'OPENROUTER_API_KEY'];

function withEnv(env: Record<string, string>, fn: () => void): void {
  const saved = Object.fromEntries(KEY_ENVS.map((k) => [k, process.env[k]]));
  for (const k of KEY_ENVS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    fn();
  } finally {
    for (const k of KEY_ENVS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

const cases: Array<{ name: string; config: SaymdConfig; env?: Record<string, string>; cli?: 'local' | 'groq'; provider: string; notice?: RegExp }> = [
  { name: 'nothing at all → local, silently', config: {}, provider: 'local' },
  { name: 'GEMINI_API_KEY only, no config → gemini (1.0 behavior)', config: {}, env: { GEMINI_API_KEY: 'g' }, provider: 'gemini' },
  { name: 'GROQ_API_KEY only, no config → groq (1.0 asked for a Gemini key)', config: {}, env: { GROQ_API_KEY: 'q' }, provider: 'groq' },
  { name: 'Gemini and Groq keys, no config → gemini first', config: {}, env: { GROQ_API_KEY: 'q', GEMINI_API_KEY: 'g' }, provider: 'gemini' },
  { name: 'config groq with its key → groq', config: { provider: 'groq', groqApiKey: 'q' }, env: { GEMINI_API_KEY: 'g' }, provider: 'groq' },
  { name: 'config local, keys set → local (opt-in wins)', config: { provider: 'local' }, env: { GROQ_API_KEY: 'q' }, provider: 'local' },
  {
    name: 'config groq without a key, no other key → local with a notice',
    config: { provider: 'groq' },
    provider: 'local',
    notice: /^No GROQ_API_KEY — transcribing locally instead\. Add a key for best accuracy: saymd setup$/,
  },
  {
    name: 'config groq without a key, Deepgram key → deepgram with a notice',
    config: { provider: 'groq', deepgramApiKey: 'd' },
    provider: 'deepgram',
    notice: /^No GROQ_API_KEY — using deepgram instead\.$/,
  },
  { name: '--provider local beats every key', config: { provider: 'groq', groqApiKey: 'q' }, cli: 'local', provider: 'local' },
  { name: '--provider groq without a key stays groq (the pipeline then asks for the key)', config: {}, cli: 'groq', provider: 'groq' },
];

for (const c of cases) {
  test(`provider: ${c.name}`, () => {
    withEnv(c.env ?? {}, () => {
      const choice = resolveProviderChoice(c.config, c.cli);
      assert.equal(choice.provider, c.provider);
      if (c.notice) assert.match(choice.notice ?? '', c.notice);
      else assert.equal(choice.notice, undefined);
    });
  });
}

test('local transcription structures with any LLM key, else the agent', () => {
  withEnv({}, () => {
    assert.equal(compilerBase('local'), 'deepgram');
    assert.equal(compilerBase('groq'), 'groq');
    const none = { provider: 'local' } satisfies SaymdConfig;
    assert.equal(structureForRun({}, undefined, compilerBase('local'), providerKeys(none)), 'agent');
    const groq = { provider: 'local', groqApiKey: 'q' } satisfies SaymdConfig;
    assert.equal(structureForRun({}, undefined, compilerBase('local'), providerKeys(groq)), 'llm');
    assert.throws(() => structureForRun({ split: '.ai/tasks' }, undefined, compilerBase('local'), providerKeys(none)), /--split needs an LLM key/);
  });
});
