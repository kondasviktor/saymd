import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { isDraft } from '@saymd/core';

/**
 * Agent structuring mode (zero-config PR 1) through the real CLI with mock providers, no network:
 * --raw and --structure agent never call an LLM, a Deepgram-only key writes a draft instead of failing,
 * and Pro flags without an LLM key stop before any audio is sent.
 */

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.ts');
const TSX = import.meta.resolve('tsx');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const skip = !hasFfmpeg && 'ffmpeg not installed';
const SPOKEN = 'Add a dark mode toggle to the settings page and remember the choice.';

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function startMock(): Promise<{ server: Server; url: string; paths: string[] }> {
  const paths: string[] = [];
  const server = createServer(async (req, res) => {
    await readBody(req);
    const path = (req.url ?? '').split('?')[0];
    paths.push(path);
    res.setHeader('Content-Type', 'application/json');
    if (path === '/openai/v1/audio/transcriptions') {
      res.end(JSON.stringify({ text: SPOKEN }));
    } else if (path === '/deepgram/v1/listen') {
      res.end(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript: SPOKEN }], detected_language: 'en' }] } }));
    } else if (path === '/openai/v1/chat/completions') {
      const content = JSON.stringify({ language: 'en', clean: SPOKEN, sections: { objective: 'Add a dark mode toggle' } });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    } else {
      res.statusCode = 404;
      res.end('{}');
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, paths };
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, ['--import', TSX, CLI, ...args], { cwd, env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => (stdout += c));
    child.stderr.on('data', (c) => (stderr += c));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function withWork(fn: (ctx: { work: string; audio: string; mock: Awaited<ReturnType<typeof startMock>> }) => Promise<void>) {
  const mock = await startMock();
  const work = await mkdtemp(join(tmpdir(), 'saymd-agent-'));
  const audio = join(work, 'memo.wav');
  spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', audio], { stdio: 'ignore' });
  try {
    await fn({ work, audio, mock });
  } finally {
    mock.server.close();
    await rm(work, { recursive: true, force: true });
  }
}

const groqEnv = (work: string, url: string): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH,
  HOME: work,
  GROQ_API_KEY: 'gsk_e2e_dummy',
  GROQ_BASE_URL: `${url}/openai/v1`,
  NO_PROXY: '127.0.0.1',
});
const deepgramEnv = (work: string, url: string): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH,
  HOME: work,
  DEEPGRAM_API_KEY: 'dg_e2e_dummy',
  DEEPGRAM_BASE_URL: `${url}/deepgram/v1`,
  NO_PROXY: '127.0.0.1',
});

test('--raw prints the transcript and never calls the LLM', { skip }, async () => {
  await withWork(async ({ work, audio, mock }) => {
    const r = await runCli(['--provider', 'groq', '--file', audio, '--raw'], work, groqEnv(work, mock.url));
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.split('\n')[0], SPOKEN);
    assert.deepEqual(mock.paths, ['/openai/v1/audio/transcriptions']);
  });
});

test('--raw with a Deepgram-only key works (1.0.1 demanded a second key)', { skip }, async () => {
  await withWork(async ({ work, audio, mock }) => {
    const r = await runCli(['--provider', 'deepgram', '--file', audio, '--raw'], work, deepgramEnv(work, mock.url));
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /dark mode toggle/);
    assert.deepEqual(mock.paths, ['/deepgram/v1/listen']);
  });
});

test('--structure agent with a Groq key writes a draft and skips the LLM', { skip }, async () => {
  await withWork(async ({ work, audio, mock }) => {
    const r = await runCli(
      ['--provider', 'groq', '--file', audio, '--template', 'feature', '--structure', 'agent', '-o', '.ai/prompt.md'],
      work,
      groqEnv(work, mock.url)
    );
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Wrote \.ai\/prompt\.md \(draft — your coding agent structures it\)/);
    assert.doesNotMatch(r.stderr, /Structuring into markdown/);
    assert.doesNotMatch(r.stderr, /--continue/, 'no Pro nudge after a draft');
    assert.deepEqual(mock.paths, ['/openai/v1/audio/transcriptions']);

    const md = await readFile(join(work, '.ai', 'prompt.md'), 'utf8');
    assert.equal(isDraft(md), true);
    assert.match(md, /^template: feature$/m);
    assert.match(md, /^stt: groq\/whisper-large-v3-turbo$/m);
    assert.match(md, new RegExp(`## Transcript\\n\\n${SPOKEN}`));
    assert.match(md, /## Acceptance criteria/);
  });
});

test('a Deepgram-only key: auto picks agent mode and writes a draft; --json and --dry-run emit it', { skip }, async () => {
  await withWork(async ({ work, audio, mock }) => {
    const env = deepgramEnv(work, mock.url);
    const r = await runCli(['--provider', 'deepgram', '--file', audio, '-o', '.ai/prompt.md'], work, env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /draft — your coding agent structures it/);
    assert.equal(isDraft(await readFile(join(work, '.ai', 'prompt.md'), 'utf8')), true);
    assert.match(r.stderr, /Audio: .* Deepgram/);

    const j = await runCli(['--provider', 'deepgram', '--file', audio, '--json'], work, env);
    assert.equal(j.code, 0, j.stderr);
    const out = JSON.parse(j.stdout);
    assert.equal(out.draft, true);
    assert.equal(isDraft(out.markdown), true);

    const d = await runCli(['--provider', 'deepgram', '--file', audio, '--dry-run', '-o', '.ai/other.md'], work, env);
    assert.equal(d.code, 0, d.stderr);
    assert.match(d.stdout, /saymd: draft/);
    await assert.rejects(stat(join(work, '.ai', 'other.md')), 'dry run writes nothing');
    assert.ok(!mock.paths.includes('/openai/v1/chat/completions'));
  });
});

test('Pro flags with no LLM key exit 1 before any audio is sent', { skip }, async () => {
  await withWork(async ({ work, audio, mock }) => {
    const env = deepgramEnv(work, mock.url);
    for (const flags of [['--split'], ['--ground'], ['--out', 'en'], ['--continue', '.ai/prompt.md']]) {
      const r = await runCli(['--provider', 'deepgram', '--file', audio, ...flags], work, env);
      assert.equal(r.code, 1, `${flags[0]}: ${r.stdout}`);
      assert.match(r.stderr, new RegExp(`${flags[0]} needs an LLM key`), flags[0]);
      assert.match(r.stderr, /Agent mode for Pro features is coming/);
    }
    const llm = await runCli(['--provider', 'deepgram', '--file', audio, '--structure', 'llm'], work, env);
    assert.equal(llm.code, 1);
    assert.match(llm.stderr, /--structure llm needs an LLM key/);
    assert.deepEqual(mock.paths, [], 'nothing transcribed');
  });
});

test('--structure rejects an unknown mode', () => {
  const r = spawnSync(process.execPath, ['--import', TSX, CLI, '--structure', 'raw'], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: tmpdir() } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--structure <auto\|llm\|agent>/);
});
