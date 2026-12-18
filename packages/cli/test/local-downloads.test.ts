import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { checkDiskSpace, confirmDownload, downloadVerified, isInstalled, type DownloadSpec } from '../src/local/downloads.js';

/** Verified, resumable downloads with a mocked fetch: no network, no large files. */

const PAYLOAD = Buffer.from('0123456789'.repeat(1000));
const SHA = createHash('sha256').update(PAYLOAD).digest('hex');

async function tempSpec(): Promise<{ dir: string; spec: DownloadSpec }> {
  const dir = await mkdtemp(join(tmpdir(), 'saymd-dl-'));
  return { dir, spec: { url: 'https://example.test/model.bin', dest: join(dir, 'm', 'model.bin'), bytes: PAYLOAD.length, sha256: SHA, label: 'test-model' } };
}

/** A fetch that serves PAYLOAD and honours (or ignores) Range, recording the requests. */
function mockFetch(opts: { ignoreRange?: boolean; body?: Buffer } = {}) {
  const ranges: Array<string | undefined> = [];
  const impl = (async (_url: string, init?: RequestInit) => {
    const range = (init?.headers as Record<string, string> | undefined)?.Range;
    ranges.push(range);
    const body = opts.body ?? PAYLOAD;
    const from = range && !opts.ignoreRange ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
    return new Response(body.subarray(from), { status: from > 0 ? 206 : 200 });
  }) as typeof fetch;
  return { impl, ranges };
}

const quiet = { write: () => undefined, isTTY: false, freeBytes: async () => 1e12 };

test('downloads, verifies and marks the file; a second call makes no request', async () => {
  const { dir, spec } = await tempSpec();
  try {
    const f = mockFetch();
    await downloadVerified(spec, { ...quiet, fetchImpl: f.impl });
    assert.deepEqual(await readFile(spec.dest), PAYLOAD);
    assert.ok((await stat(`${spec.dest}.verified`)).isFile());
    await downloadVerified(spec, { ...quiet, fetchImpl: f.impl });
    assert.equal(f.ranges.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('resumes a .part file with an HTTP Range request', async () => {
  const { dir, spec } = await tempSpec();
  try {
    await mkdir(dirname(spec.dest), { recursive: true });
    await writeFile(`${spec.dest}.part`, PAYLOAD.subarray(0, 4000));
    const f = mockFetch();
    const lines: string[] = [];
    await downloadVerified(spec, { ...quiet, write: (t) => void lines.push(t), fetchImpl: f.impl });
    assert.deepEqual(f.ranges, ['bytes=4000-']);
    assert.deepEqual(await readFile(spec.dest), PAYLOAD);
    assert.ok(lines.some((l) => l.includes('Resuming test-model')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a server that ignores Range (200) restarts the file instead of appending', async () => {
  const { dir, spec } = await tempSpec();
  try {
    await downloadVerified(spec, { ...quiet, fetchImpl: mockFetch().impl });
    await rm(spec.dest);
    await rm(`${spec.dest}.verified`);
    await writeFile(`${spec.dest}.part`, PAYLOAD.subarray(0, 4000));
    await downloadVerified(spec, { ...quiet, fetchImpl: mockFetch({ ignoreRange: true }).impl });
    assert.deepEqual(await readFile(spec.dest), PAYLOAD);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a checksum mismatch deletes the download and fails loudly', async () => {
  const { dir, spec } = await tempSpec();
  try {
    const wrong = Buffer.from('X'.repeat(PAYLOAD.length));
    await assert.rejects(downloadVerified(spec, { ...quiet, fetchImpl: mockFetch({ body: wrong }).impl }), /failed its checksum and was deleted/);
    await assert.rejects(stat(`${spec.dest}.part`));
    await assert.rejects(stat(spec.dest));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a model corrupted after download is deleted and reported, never used', async () => {
  const { dir, spec } = await tempSpec();
  try {
    await downloadVerified(spec, { ...quiet, fetchImpl: mockFetch().impl });
    await writeFile(spec.dest, Buffer.from('Y'.repeat(PAYLOAD.length)));
    await assert.rejects(isInstalled(spec), /test-model was corrupted \(checksum mismatch\) and has been deleted.*saymd models pull/);
    await assert.rejects(stat(spec.dest));
    assert.equal(await isInstalled(spec), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('not enough disk space (size + 10%) fails before any request', async () => {
  const { dir, spec } = await tempSpec();
  try {
    const f = mockFetch();
    await assert.rejects(
      downloadVerified(spec, { ...quiet, fetchImpl: f.impl, freeBytes: async () => PAYLOAD.length }),
      /Not enough disk space/
    );
    assert.equal(f.ranges.length, 0);
    await checkDiskSpace(dir, PAYLOAD.length, async () => PAYLOAD.length * 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('confirmDownload: SAYMD_NO_DOWNLOAD refuses, an agent proceeds, a terminal asks', async () => {
  const saved = process.env.SAYMD_NO_DOWNLOAD;
  try {
    process.env.SAYMD_NO_DOWNLOAD = '1';
    await assert.rejects(confirmDownload('m', 100, '~/.saymd', { isTTY: true, ask: async () => 'y' }), /SAYMD_NO_DOWNLOAD.*saymd models pull/);
    delete process.env.SAYMD_NO_DOWNLOAD;
    const lines: string[] = [];
    await confirmDownload('local speech model m', 574e6, '~/.saymd', { isTTY: false, write: (t) => void lines.push(t) });
    assert.match(lines.join(''), /Fetching local speech model m \(~574 MB\) to ~\/.saymd/);
    let asked = '';
    await confirmDownload('m', 100, '~/.saymd', { isTTY: true, ask: async (q) => ((asked = q), '') });
    assert.match(asked, /\[Y\/n\]/);
    await assert.rejects(confirmDownload('m', 100, '~/.saymd', { isTTY: true, ask: async () => 'n' }), /Cancelled.*saymd setup/);
  } finally {
    if (saved === undefined) delete process.env.SAYMD_NO_DOWNLOAD;
    else process.env.SAYMD_NO_DOWNLOAD = saved;
  }
});
