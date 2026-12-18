import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * ffmpeg on demand: resolver order, the verified fetch + unpack into ~/.saymd/bin, WAV-header duration, and the CLI
 * with no ffmpeg on PATH. No real ffmpeg archive is fetched and no fetched binary is run: the "builds" here are tiny
 * shell scripts packed into a zip / tar.xz and served from memory.
 */

// ~/.saymd is fixed when config.js loads, so point HOME at a temp dir before importing anything from src.
const HOME = await mkdtemp(join(tmpdir(), 'saymd-ff-'));
process.env.HOME = HOME;
const { locateFfmpeg, installFfmpeg, ffmpegNeeds, MANAGED_FFMPEG, removeManagedFfmpeg } = await import('../src/local/ffmpeg.js');
const { wavDurationSeconds } = await import('../src/audio.js');
const { ffmpegBuild } = await import('../src/local/manifest.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'src', 'cli.ts');
const TSX = import.meta.resolve('tsx');
const REAL_FFMPEG = spawnSync('which', ['ffmpeg'], { encoding: 'utf8' }).stdout.trim();
const hasFfmpeg = Boolean(REAL_FFMPEG);
const hasFfprobe = spawnSync('which', ['ffprobe']).status === 0;
/** A PATH with node but without any ffmpeg. */
const NO_FFMPEG_PATH = [dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');

function withEnv<T>(env: Record<string, string | undefined>, fn: () => T): T {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(env)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}

test('WAV-header duration matches ffprobe (normal, odd chunks, unknown data size)', { skip: !(hasFfmpeg && hasFfprobe) && 'ffmpeg/ffprobe not installed' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'saymd-wav-'));
  try {
    const cases: Array<[string, string[]]> = [
      ['plain.wav', ['-f', 'lavfi', '-i', 'sine=duration=3.25', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le']],
      ['stereo44.wav', ['-f', 'lavfi', '-i', 'sine=duration=1.5', '-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le']],
      ['meta.wav', ['-f', 'lavfi', '-i', 'sine=duration=2', '-metadata', 'title=a LIST chunk', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le']],
    ];
    for (const [name, args] of cases) {
      const out = join(dir, name);
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args, out]);
      const probe = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8' }).stdout);
      assert.ok(Math.abs((await wavDurationSeconds(out)) - probe) < 0.01, `${name}: ${await wavDurationSeconds(out)} vs ${probe}`);
    }
    // A WAV piped by ffmpeg has no final sizes (0xFFFFFFFF); the rest of the file is the data.
    const piped = join(dir, 'piped.wav');
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=2', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'], { maxBuffer: 1 << 24 });
    await writeFile(piped, r.stdout);
    assert.ok(Math.abs((await wavDurationSeconds(piped)) - 2) < 0.01);
    await writeFile(join(dir, 'not.wav'), 'hello');
    assert.equal(await wavDurationSeconds(join(dir, 'not.wav')), 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('locateFfmpeg order: SAYMD_FFMPEG, then system, then ~/.saymd/bin, else missing', async () => {
  const bin = await mkdtemp(join(tmpdir(), 'saymd-sysbin-'));
  await writeFile(join(bin, 'ffmpeg'), '#!/bin/sh\nexit 0\n');
  await chmod(join(bin, 'ffmpeg'), 0o755);
  try {
    await removeManagedFfmpeg();
    withEnv({ PATH: NO_FFMPEG_PATH, SAYMD_FFMPEG: undefined }, () => assert.equal(locateFfmpeg().source, 'missing'));
    withEnv({ PATH: `${bin}:${NO_FFMPEG_PATH}`, SAYMD_FFMPEG: undefined }, () => {
      const loc = locateFfmpeg();
      assert.equal(loc.source, 'system');
      assert.equal(loc.linuxMicInput, 'alsa');
      assert.deepEqual(ffmpegNeeds(), [], 'nothing to fetch when ffmpeg is installed');
    });
    withEnv({ PATH: `${bin}:${NO_FFMPEG_PATH}`, SAYMD_FFMPEG: join(bin, 'ffmpeg') }, () => assert.equal(locateFfmpeg().source, 'env'));
    withEnv({ PATH: NO_FFMPEG_PATH, SAYMD_FFMPEG: '/nope/ffmpeg' }, () => assert.throws(() => locateFfmpeg(), /SAYMD_FFMPEG is set to \/nope\/ffmpeg/));

    // A managed ffmpeg counts only with a marker for the pinned build.
    await mkdir(dirname(MANAGED_FFMPEG), { recursive: true });
    await writeFile(MANAGED_FFMPEG, '#!/bin/sh\nexit 0\n');
    withEnv({ PATH: NO_FFMPEG_PATH, SAYMD_FFMPEG: undefined }, () => assert.equal(locateFfmpeg().source, 'missing', 'no marker'));
    await writeFile(join(dirname(MANAGED_FFMPEG), 'ffmpeg.json'), JSON.stringify({ sha256: ffmpegBuild()?.sha256 }));
    if (ffmpegBuild()) {
      withEnv({ PATH: NO_FFMPEG_PATH, SAYMD_FFMPEG: undefined }, () => {
        const loc = locateFfmpeg();
        assert.equal(loc.source, 'saymd');
        assert.equal(loc.linuxMicInput, ffmpegBuild()!.micInput === 'pulse' ? 'pulse' : 'alsa');
      });
      withEnv({ PATH: `${bin}:${NO_FFMPEG_PATH}`, SAYMD_FFMPEG: undefined }, () => assert.equal(locateFfmpeg().source, 'system', 'system wins'));
    }
    await writeFile(join(dirname(MANAGED_FFMPEG), 'ffmpeg.json'), JSON.stringify({ sha256: 'an-older-pin' }));
    withEnv({ PATH: NO_FFMPEG_PATH, SAYMD_FFMPEG: undefined }, () => assert.equal(locateFfmpeg().source, 'missing', 'a changed pin re-fetches'));
  } finally {
    await removeManagedFfmpeg();
    await rm(bin, { recursive: true, force: true });
  }
});

async function packArchive(kind: 'zip' | 'tar.xz'): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'saymd-pack-'));
  try {
    const inner = kind === 'zip' ? dir : join(dir, 'ffmpeg-n9.1-linux64-gpl', 'bin');
    await mkdir(inner, { recursive: true });
    await writeFile(join(inner, 'ffmpeg'), '#!/bin/sh\necho fake-ffmpeg\n');
    await writeFile(join(dir, 'LICENSE.txt'), 'GPL');
    const out = join(dir, kind === 'zip' ? 'a.zip' : 'a.tar.xz');
    const r =
      kind === 'zip'
        ? spawnSync('zip', ['-q', '-r', out, 'ffmpeg', 'LICENSE.txt'], { cwd: dir })
        : spawnSync('tar', ['-cJf', out, 'ffmpeg-n9.1-linux64-gpl', 'LICENSE.txt'], { cwd: dir });
    assert.equal(r.status, 0, String(r.stderr));
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

for (const kind of ['zip', 'tar.xz'] as const) {
  test(`installFfmpeg: verified fetch, unpack (${kind}), executable, marker, archive cleaned up; mirror fallback`, async () => {
    const body = await packArchive(kind);
    const sha256 = createHash('sha256').update(body).digest('hex');
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      if (url.includes('mirror')) return new Response('gone', { status: 404 });
      return new Response(body, { status: 200, headers: { 'content-length': String(body.length) } });
    }) as typeof fetch;
    const out: string[] = [];
    try {
      await installFfmpeg(
        { urls: ['https://mirror.example/ffmpeg', 'https://upstream.example/ffmpeg'], bytes: body.length, sha256, archive: kind, source: 'test build, GPL', micInput: 'pulse' },
        { fetchImpl, write: (t) => out.push(t), isTTY: false }
      );
      assert.deepEqual(urls, ['https://mirror.example/ffmpeg', 'https://upstream.example/ffmpeg']);
      const s = await stat(MANAGED_FFMPEG);
      assert.ok(s.mode & 0o100, 'executable');
      assert.match(await readFile(MANAGED_FFMPEG, 'utf8'), /fake-ffmpeg/);
      assert.equal(JSON.parse(await readFile(join(dirname(MANAGED_FFMPEG), 'ffmpeg.json'), 'utf8')).sha256, sha256);
      const left = spawnSync('ls', [dirname(MANAGED_FFMPEG)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).sort();
      assert.deepEqual(left, ['ffmpeg', 'ffmpeg.json'], 'only the binary and its marker stay');
      assert.ok(out.some((l) => l.startsWith('ffmpeg ready:')));
    } finally {
      await removeManagedFfmpeg();
    }
  });
}

test('installFfmpeg: a wrong checksum deletes the download and installs nothing', async () => {
  const body = await packArchive('zip');
  const fetchImpl = (async () => new Response(body, { status: 200 })) as unknown as typeof fetch;
  await assert.rejects(
    installFfmpeg({ urls: ['https://x.example/f.zip'], bytes: body.length, sha256: '0'.repeat(64), archive: 'zip', source: 't', micInput: 'avfoundation' }, { fetchImpl, write: () => {}, isTTY: false }),
    /checksum/
  );
  await assert.rejects(stat(MANAGED_FFMPEG));
});

// --- the CLI with no ffmpeg on PATH (mock speech engine, no keys) ---

const MOCK_ENGINE = join(HERE, 'fixtures', 'mock-whisper-engine.mjs');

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

async function fakeModel(home: string) {
  const { getLocalModel } = await import('../src/local/manifest.js');
  const m = getLocalModel('whisper-large-v3-turbo')!;
  const dest = join(home, '.saymd', 'models', m.id, m.file);
  await mkdir(dirname(dest), { recursive: true });
  const { open } = await import('node:fs/promises');
  const fh = await open(dest, 'w');
  await fh.truncate(m.bytes);
  await fh.close();
  const s = await stat(dest);
  await writeFile(`${dest}.verified`, JSON.stringify({ sha256: m.sha256, bytes: s.size, mtimeMs: s.mtimeMs }));
}

const cliSkip = (!hasFfmpeg && 'ffmpeg not installed') || (!ffmpegBuild() && 'no pinned ffmpeg build for this platform');

test('CLI, no ffmpeg anywhere: SAYMD_NO_DOWNLOAD names ffmpeg and the model in one message; doctor --json says fetchable', { skip: cliSkip }, async () => {
  const home = await mkdtemp(join(tmpdir(), 'saymd-noff-'));
  try {
    const env = { PATH: NO_FFMPEG_PATH, HOME: home, SAYMD_LOCAL_ENGINE: MOCK_ENGINE };
    const audio = join(home, 'a.m4a');
    await writeFile(audio, 'x');
    let r = await runCli(['--file', audio], home, { ...env, SAYMD_NO_DOWNLOAD: '1' });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /Not installed yet: ffmpeg \(audio tool\) and model whisper-large-v3-turbo\. SAYMD_NO_DOWNLOAD is set/);
    assert.match(r.stderr, /Fetch it with: saymd models pull ffmpeg && saymd models pull/);

    r = await runCli(['doctor', '--json'], home, env);
    const report = JSON.parse(r.stdout);
    assert.deepEqual([report.ffmpeg.found, report.ffmpeg.source, report.ffmpeg.fetchable], [false, 'missing', true]);
    assert.equal(report.ok, true, 'a fetchable ffmpeg is not a failure');

    await fakeModel(home);
    r = await runCli(['--file', audio, '--provider', 'local'], home, { ...env, SAYMD_NO_DOWNLOAD: '1' });
    assert.match(r.stderr, /Not installed yet: ffmpeg \(audio tool\)\. .*Fetch it with: saymd models pull ffmpeg$/m);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('CLI uses the ffmpeg in ~/.saymd/bin when none is on PATH (WAV duration, no ffprobe)', { skip: cliSkip }, async () => {
  const home = await mkdtemp(join(tmpdir(), 'saymd-managed-'));
  try {
    // Stand-in for a fetched build: a wrapper around the real ffmpeg, plus the marker saymd writes.
    const binDir = join(home, '.saymd', 'bin');
    await mkdir(binDir, { recursive: true });
    await writeFile(join(binDir, 'ffmpeg'), `#!/bin/sh\necho "$@" >> "${join(home, 'ffmpeg-calls.log')}"\nexec "${REAL_FFMPEG}" "$@"\n`);
    await chmod(join(binDir, 'ffmpeg'), 0o755);
    await writeFile(join(binDir, 'ffmpeg.json'), JSON.stringify({ sha256: ffmpegBuild()!.sha256 }));
    await fakeModel(home);
    const audio = join(home, 'memo.m4a');
    spawnSync(REAL_FFMPEG, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=duration=3', audio]);

    const env = { PATH: NO_FFMPEG_PATH, HOME: home, SAYMD_LOCAL_ENGINE: MOCK_ENGINE, MOCK_WHISPER_TEXT: 'Add a dark mode toggle.' };
    const r = await runCli(['--file', audio, '--raw'], home, env);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'Add a dark mode toggle.');
    assert.match(r.stderr, /Audio: 0\.1 min · local/, 'duration from the WAV header');
    assert.match(await readFile(join(home, 'ffmpeg-calls.log'), 'utf8'), /-ar 16000 -ac 1 -c:a pcm_s16le/);

    const doc = JSON.parse((await runCli(['doctor', '--json'], home, env)).stdout);
    assert.deepEqual([doc.ffmpeg.found, doc.ffmpeg.source], [true, 'saymd']);
    assert.match(doc.ffmpeg.note, /GPL/);

    const list = await runCli(['models'], home, env);
    assert.match(list.stdout, /ffmpeg: fetched by saymd/);
    const removed = await runCli(['models', 'remove', 'ffmpeg'], home, env);
    assert.match(removed.stdout, /Removed the ffmpeg saymd fetched/);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test.after(async () => {
  await rm(HOME, { recursive: true, force: true });
});
