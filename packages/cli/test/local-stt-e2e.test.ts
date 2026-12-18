import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { isDraft } from '@saymd/core';

import { checkTranscript, wavSamples } from '../src/local/transcriber.js';
import { getLocalModel } from '../src/local/manifest.js';

/**
 * Zero-config local transcription through the real CLI, with no keys and a mock engine (SAYMD_LOCAL_ENGINE):
 * no native code, no network, no 574 MB model. The "installed" model is a sparse file of the pinned size plus a
 * verified marker, so the real install check runs.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'src', 'cli.ts');
const TSX = import.meta.resolve('tsx');
const MOCK_ENGINE = join(HERE, 'fixtures', 'mock-whisper-engine.mjs');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const skip = !hasFfmpeg && 'ffmpeg not installed';
const SPOKEN = 'Szóval, azt szeretném, hogy a beállítások oldalon legyen egy sötét mód kapcsoló.';

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, ['--import', TSX, CLI, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.stderr.on('data', (c) => (stderr += c));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** Pretend the default model is installed: a sparse file of the pinned size and a matching marker. */
async function fakeInstall(home: string, id = 'whisper-large-v3-turbo'): Promise<void> {
  const model = getLocalModel(id)!;
  const dest = join(home, '.saymd', 'models', model.id, model.file);
  await mkdir(dirname(dest), { recursive: true });
  const fh = await open(dest, 'w');
  await fh.truncate(model.bytes);
  await fh.close();
  const s = await stat(dest);
  await writeFile(`${dest}.verified`, JSON.stringify({ sha256: model.sha256, bytes: s.size, mtimeMs: s.mtimeMs }));
}

async function withHome(fn: (ctx: { home: string; audio: string; log: string; env: NodeJS.ProcessEnv }) => Promise<void>) {
  const home = await mkdtemp(join(tmpdir(), 'saymd-local-'));
  const audio = join(home, 'memo.m4a');
  spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', audio], { stdio: 'ignore' });
  const log = join(home, 'engine.log');
  // No keys at all: only PATH, HOME and the mock engine.
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: home, SAYMD_LOCAL_ENGINE: MOCK_ENGINE, MOCK_WHISPER_TEXT: SPOKEN, MOCK_WHISPER_LOG: log };
  try {
    await fn({ home, audio, log, env });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

async function engineCalls(log: string): Promise<Array<Record<string, any>>> {
  return (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

test('no keys: transcribes locally and writes a draft; cost line says local and $0', { skip }, async () => {
  await withHome(async ({ home, audio, log, env }) => {
    await fakeInstall(home);
    const r = await runCli(['--file', audio, '--template', 'feature', '-o', '.ai/prompt.md'], home, env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /Transcribing locally \(whisper-large-v3-turbo\)/);
    assert.match(r.stderr, /Audio: 0\.1 min · local \(whisper-large-v3-turbo\) · \$0/);
    assert.match(r.stdout, /Wrote \.ai\/prompt\.md \(draft — your coding agent structures it\)/);
    assert.doesNotMatch(r.stderr + r.stdout, /saymd setup\n.*Missing/);

    const md = await readFile(join(home, '.ai', 'prompt.md'), 'utf8');
    assert.equal(isDraft(md), true);
    assert.match(md, /^stt: local\/whisper-large-v3-turbo$/m);
    assert.match(md, /^language: en$/m, 'the detected language goes into the draft');
    assert.ok(md.includes(SPOKEN));

    const calls = await engineCalls(log);
    assert.match(calls[0].init.filePath, /\.saymd\/models\/whisper-large-v3-turbo\/ggml-large-v3-turbo-q5_0\.bin$/);
    assert.equal(calls[0].init.useGpu, true);
    assert.equal(calls[1].options.language, 'auto');
    assert.ok(calls[1].samples > 16000 * 2.5, 'about 3 s of 16 kHz samples');
    assert.ok(calls.some((c) => c.release));
  });
});

test('--lang reaches the engine as the language hint', { skip }, async () => {
  await withHome(async ({ home, audio, log, env }) => {
    await fakeInstall(home);
    await mkdir(join(home, '.saymd'), { recursive: true });
    await writeFile(join(home, '.saymd', 'config.json'), '{}');
    const r = await runCli(['--file', audio, '--lang', 'hu', '--raw'], home, env);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.split('\n')[0], SPOKEN);
    assert.equal((await engineCalls(log))[1].options.language, 'hu');
  });
});

test('--raw with no keys prints the transcript and never structures', { skip }, async () => {
  await withHome(async ({ home, audio, env }) => {
    await fakeInstall(home);
    const r = await runCli(['--file', audio, '--raw'], home, env);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trim(), SPOKEN);
    assert.doesNotMatch(r.stderr, /Structuring/);
  });
});

test('SAYMD_NO_DOWNLOAD with no model installed exits 1 with the command to run, before recording', { skip }, async () => {
  await withHome(async ({ home, audio, log, env }) => {
    const r = await runCli(['--file', audio], home, { ...env, SAYMD_NO_DOWNLOAD: '1' });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Not installed yet: the local speech engine and model whisper-large-v3-turbo|Not installed yet: model whisper-large-v3-turbo/);
    assert.match(r.stderr, /SAYMD_NO_DOWNLOAD is set, so saymd fetches nothing\. Fetch it with: saymd models pull$/m);
    assert.doesNotMatch(r.stderr, /Reading/);
    assert.deepEqual(await engineCalls(log), []);
  });
});

test('a corrupted model is deleted and reported, never loaded', { skip }, async () => {
  await withHome(async ({ home, audio, log, env }) => {
    await fakeInstall(home);
    const model = getLocalModel('whisper-large-v3-turbo')!;
    const dest = join(home, '.saymd', 'models', model.id, model.file);
    await writeFile(`${dest}.verified`, JSON.stringify({ sha256: model.sha256, bytes: 1, mtimeMs: 0 })); // marker no longer matches
    const r = await runCli(['--file', audio], home, { ...env, SAYMD_NO_DOWNLOAD: '1' });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /corrupted \(checksum mismatch\) and has been deleted/);
    await assert.rejects(stat(dest));
    assert.deepEqual(await engineCalls(log), []);
  });
});

test('--split with no keys exits 1 before recording, with the Pro message', { skip }, async () => {
  await withHome(async ({ home, audio, log, env }) => {
    await fakeInstall(home);
    const r = await runCli(['--file', audio, '--split'], home, env);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /--split needs an LLM key/);
    assert.deepEqual(await engineCalls(log), []);
  });
});

test('config provider groq without a key falls back to local with one line', { skip }, async () => {
  await withHome(async ({ home, audio, env }) => {
    await fakeInstall(home);
    await mkdir(join(home, '.saymd'), { recursive: true });
    await writeFile(join(home, '.saymd', 'config.json'), JSON.stringify({ provider: 'groq' }));
    const r = await runCli(['--file', audio, '--raw'], home, env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /No GROQ_API_KEY — transcribing locally instead\. Add a key for best accuracy: saymd setup/);
  });
});

test('--provider groq without a key still fails (an explicit keyed provider)', { skip }, async () => {
  await withHome(async ({ home, audio, env }) => {
    const r = await runCli(['--file', audio, '--provider', 'groq'], home, env);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /GROQ_API_KEY not set\. Run: saymd setup/);
  });
});

test('doctor --json reports local mode, engine, model and agent structuring; models list shows the default', async () => {
  await withHome(async ({ home, env }) => {
    let r = await runCli(['doctor', '--json'], home, env);
    let report = JSON.parse(r.stdout);
    assert.equal(report.stt.provider, 'local');
    assert.equal(report.stt.model, 'whisper-large-v3-turbo');
    assert.equal(report.stt.local.modelInstalled, false);
    assert.equal(report.structure.mode, 'agent');
    assert.equal(report.ok, hasFfmpeg, 'a missing model is not a failure');

    await fakeInstall(home);
    r = await runCli(['doctor', '--json'], home, env);
    report = JSON.parse(r.stdout);
    assert.equal(report.stt.local.modelInstalled, true);
    assert.equal(report.stt.local.engineInstalled, true);

    r = await runCli(['models'], home, env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /\* whisper-large-v3-turbo +574 MB +installed/);
    assert.match(r.stdout, /  whisper-small +190 MB +not installed/);

    r = await runCli(['models', 'remove', 'whisper-large-v3-turbo'], home, env);
    assert.equal(r.code, 0);
    r = await runCli(['doctor', '--json'], home, env);
    assert.equal(JSON.parse(r.stdout).stt.local.modelInstalled, false);
  });
});

test('config set provider local / model whisper-small; unknown local models are refused', async () => {
  await withHome(async ({ home, env }) => {
    const keyed = { ...env, GROQ_API_KEY: 'gsk_dummy' };
    let r = await runCli(['config', 'set', 'provider', 'local'], home, keyed);
    assert.equal(r.code, 0, r.stderr);
    r = await runCli(['config', 'set', 'model', 'whisper-small'], home, keyed);
    assert.equal(r.code, 0, r.stderr);
    r = await runCli(['doctor', '--json'], home, keyed);
    const report = JSON.parse(r.stdout);
    assert.equal(report.stt.provider, 'local', 'local opt-in wins over a key');
    assert.equal(report.stt.model, 'whisper-small');
    assert.equal(report.structure.mode, 'llm', 'the Groq key still structures');
    r = await runCli(['config', 'set', 'model', 'whisper-huge'], home, keyed);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Local models: whisper-large-v3-turbo, whisper-large-v3, whisper-small/);
  });
});

test('regression: a GROQ_API_KEY alone (no flag, no config) still uses Groq for speech and structuring, never local', { skip }, async () => {
  const paths: string[] = [];
  const server = createServer((req, res) => {
    paths.push(req.url ?? '');
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/openai/v1/audio/transcriptions') return res.end(JSON.stringify({ text: 'Add a dark mode toggle.' }));
      const content = JSON.stringify({
        language: 'en',
        clean: 'Add a dark mode toggle.',
        sections: { objective: 'Add a dark mode toggle', context: 'Settings page.', instructions: ['Add the toggle'], constraints: [], acceptanceCriteria: ['The toggle switches the theme'] },
      });
      res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await withHome(async ({ home, audio, log, env }) => {
      const r = await runCli(['--file', audio, '--template', 'feature', '-o', '.ai/prompt.md'], home, {
        ...env,
        GROQ_API_KEY: 'gsk_e2e_dummy',
        GROQ_BASE_URL: `${url}/openai/v1`,
        NO_PROXY: '127.0.0.1',
      });
      assert.equal(r.code, 0, r.stderr);
      assert.match(r.stderr, /Structuring into markdown/);
      assert.doesNotMatch(r.stderr, /locally|local speech|Fetching/i);
      assert.match(r.stderr, /Transcribing via Groq \(whisper-large-v3-turbo\)…/);
      assert.match(r.stderr, /Audio: 0\.1 min · est\. Groq cost: ~\$0\.001 \(BYOK\)/, "the 1.0.1 cost line");
      assert.deepEqual(paths, ['/openai/v1/audio/transcriptions', '/openai/v1/chat/completions']);
      assert.deepEqual(await engineCalls(log), [], 'the local engine is never loaded');
      const md = await readFile(join(home, '.ai', 'prompt.md'), 'utf8');
      assert.equal(isDraft(md), false);
      assert.match(md, /## Objective\n\nAdd a dark mode toggle/);
      await assert.rejects(stat(join(home, '.saymd', 'models')), 'nothing fetched');
    });
  } finally {
    server.close();
  }
});

test('wavSamples reads 16-bit PCM after any extra chunks', () => {
  const header = Buffer.alloc(12);
  header.write('RIFF', 0);
  header.write('WAVE', 8);
  const fmt = Buffer.alloc(24);
  fmt.write('fmt ', 0);
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8);
  fmt.writeUInt16LE(1, 10);
  fmt.writeUInt32LE(16000, 12);
  fmt.writeUInt16LE(16, 22);
  const list = Buffer.concat([Buffer.from('LIST'), Buffer.from([3, 0, 0, 0]), Buffer.from('abc'), Buffer.from([0])]);
  const data = Buffer.alloc(8 + 6);
  data.write('data', 0);
  data.writeUInt32LE(6, 4);
  data.writeInt16LE(1, 8);
  data.writeInt16LE(-2, 10);
  data.writeInt16LE(32767, 12);
  const { samples, sampleRate, channels } = wavSamples(Buffer.concat([header, fmt, list, data]));
  assert.deepEqual([...samples], [1, -2, 32767]);
  assert.equal(sampleRate, 16000);
  assert.equal(channels, 1);
  assert.throws(() => wavSamples(Buffer.from('nope')), /Not a WAV file/);
});

test('checkTranscript refuses empty, too-short and looping transcripts', () => {
  assert.throws(() => checkTranscript('', 5), /No speech recognized/);
  assert.throws(() => checkTranscript('Köszönöm szépen!', 24), /too short for 24 s of audio.*--lang/);
  assert.throws(() => checkTranscript('Köszönöm szépen!', 24, 'hu'), (e: Error) => !e.message.includes('--lang') && /saymd setup/.test(e.message));
  const loop = "I'm not sure what the information is. ".repeat(6);
  assert.throws(() => checkTranscript(loop, 24), /repeats itself/);
  checkTranscript('Add a dark mode toggle.', 3);
  checkTranscript(SPOKEN + ' ' + SPOKEN.replace('Szóval', 'És'), 9);
  checkTranscript('ログイン画面にバグがあります。パスワードを間違えて入力したあと、正しく直しても、ログインボタンがグレーのままで押せません。', 17);
});

// Opt-in: the real engine and model on a real 4 s English clip (ElevenLabs voice, see test/fixtures/README.md).
// SAYMD_LOCAL_E2E=1 npm test; SAYMD_LOCAL_E2E_HOME picks a home that already holds ~/.saymd/engine and the model,
// otherwise your own home is used and the first run fetches them (~592 MB).
const realSkip = !process.env.SAYMD_LOCAL_E2E ? 'set SAYMD_LOCAL_E2E=1 to run the real local engine' : skip;
test('real local engine transcribes a short English clip with no keys', { skip: realSkip, timeout: 900_000 }, async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'saymd-real-'));
  try {
    const home = process.env.SAYMD_LOCAL_E2E_HOME ?? process.env.HOME;
    const r = await runCli(['--file', join(HERE, 'fixtures', 'speech-en.mp3'), '--raw'], cwd, { PATH: process.env.PATH, HOME: home });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /dark mode toggle to the settings page/i);
    assert.match(r.stderr, /local \(whisper-large-v3-turbo\) · \$0/);
    assert.doesNotMatch(r.stderr, /whisper_|ggml_/, 'native logs stay quiet');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
