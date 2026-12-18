import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline/promises';

import { formatBytes } from './manifest.js';

/**
 * Verified, resumable downloads for local mode (engine, models, ffmpeg): `<file>.part` resumed with an HTTP Range
 * request, SHA-256 checked, then renamed. A `<file>.verified` marker (hash, size, mtime) saves re-hashing on
 * every run; a file that no longer matches its marker is hashed again, and deleted if the hash is wrong.
 */

export interface DownloadSpec {
  url: string;
  dest: string;
  bytes: number;
  sha256: string;
  /** Shown in progress lines, e.g. "whisper-large-v3-turbo". */
  label: string;
}

export interface DownloadDeps {
  fetchImpl?: typeof fetch;
  /** Progress output; defaults to stderr. */
  write?: (text: string) => void;
  isTTY?: boolean;
  /** Free bytes on the destination volume (tests). */
  freeBytes?: (dir: string) => Promise<number>;
}

interface VerifiedMarker {
  sha256: string;
  bytes: number;
  mtimeMs: number;
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

async function sizeOf(path: string): Promise<number | undefined> {
  try {
    return (await stat(path)).size;
  } catch {
    return undefined;
  }
}

async function writeMarker(spec: DownloadSpec): Promise<void> {
  const s = await stat(spec.dest);
  const marker: VerifiedMarker = { sha256: spec.sha256, bytes: s.size, mtimeMs: s.mtimeMs };
  await writeFile(`${spec.dest}.verified`, JSON.stringify(marker) + '\n');
}

/**
 * Is `spec.dest` present and intact? Missing → false. Present but not matching the pinned SHA-256 → deleted, and
 * an error says so (a corrupted model is never loaded).
 */
export async function isInstalled(spec: DownloadSpec): Promise<boolean> {
  let s;
  try {
    s = await stat(spec.dest);
  } catch {
    return false;
  }
  try {
    const marker = JSON.parse(await readFile(`${spec.dest}.verified`, 'utf8')) as VerifiedMarker;
    if (marker.sha256 === spec.sha256 && marker.bytes === s.size && marker.mtimeMs === s.mtimeMs) return true;
  } catch {
    /* no marker: hash below */
  }
  if (s.size === spec.bytes && (await sha256File(spec.dest)) === spec.sha256) {
    await writeMarker(spec);
    return true;
  }
  await rm(spec.dest, { force: true });
  await rm(`${spec.dest}.verified`, { force: true });
  throw new Error(`${spec.label} was corrupted (checksum mismatch) and has been deleted. Fetch it again: saymd models pull`);
}

async function defaultFreeBytes(dir: string): Promise<number> {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

/** Throws when the volume has less than `bytes` + 10% free. */
export async function checkDiskSpace(dir: string, bytes: number, freeBytes = defaultFreeBytes): Promise<void> {
  await mkdir(dir, { recursive: true });
  const free = await freeBytes(dir);
  const need = Math.ceil(bytes * 1.1);
  if (free < need) {
    throw new Error(`Not enough disk space in ${dir}: ${formatBytes(need)} needed, ${formatBytes(free)} free.`);
  }
}

function progressWriter(label: string, total: number, write: (t: string) => void, isTTY: boolean) {
  let lastPct = -1;
  return (done: number, final = false) => {
    const pct = Math.min(100, Math.floor((done / total) * 100));
    if (isTTY) {
      if (pct !== lastPct || final) write(`\r  ${label}: ${pct}% of ${formatBytes(total)}${final ? '\n' : ''}`);
    } else if ((final && pct !== lastPct) || pct >= lastPct + 10 || lastPct < 0) {
      // Agents read stderr line by line: one line per 10%.
      write(`  ${label}: ${pct}% of ${formatBytes(total)}\n`);
    } else {
      return;
    }
    lastPct = pct;
  };
}

/** Download `spec` to `spec.dest` (resuming a `.part`), verify size and SHA-256, then mark it verified. */
export async function downloadVerified(spec: DownloadSpec, deps: DownloadDeps = {}): Promise<void> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const write = deps.write ?? ((t: string) => void process.stderr.write(t));
  const isTTY = deps.isTTY ?? Boolean(process.stderr.isTTY);
  if (await isInstalled(spec)) return;

  const part = `${spec.dest}.part`;
  await mkdir(dirname(spec.dest), { recursive: true });
  let have = (await sizeOf(part)) ?? 0;
  if (have > spec.bytes) {
    await rm(part, { force: true });
    have = 0;
  }
  await checkDiskSpace(dirname(spec.dest), spec.bytes - have, deps.freeBytes);

  const progress = progressWriter(spec.label, spec.bytes, write, isTTY);
  if (have < spec.bytes) {
    const res = await fetchImpl(spec.url, { headers: have > 0 ? { Range: `bytes=${have}-` } : {} });
    if (res.status === 200 && have > 0) have = 0; // server ignored Range: start over
    else if (!(res.status === 200 || (res.status === 206 && have > 0))) {
      throw new Error(`Download of ${spec.label} failed: HTTP ${res.status} from ${new URL(spec.url).host}`);
    }
    if (!res.body) throw new Error(`Download of ${spec.label} failed: empty response.`);
    if (have > 0) write(`  Resuming ${spec.label} at ${formatBytes(have)}\n`);

    let done = have;
    const counted = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream).on('data', (chunk: Buffer) => {
      done += chunk.length;
      progress(done);
    });
    await pipeline(counted, createWriteStream(part, { flags: have > 0 ? 'a' : 'w' }));
  }
  progress(spec.bytes, true);

  const size = (await sizeOf(part)) ?? 0;
  const actual = size === spec.bytes ? await sha256File(part) : undefined;
  if (actual !== spec.sha256) {
    await rm(part, { force: true });
    throw new Error(
      size !== spec.bytes
        ? `Download of ${spec.label} is incomplete (${formatBytes(size)} of ${formatBytes(spec.bytes)}). Run the command again to retry.`
        : `Download of ${spec.label} failed its checksum and was deleted. Run the command again to retry.`
    );
  }
  await rename(part, spec.dest);
  await writeMarker(spec);
}

/** Something local mode still has to fetch. All of a run's needs are confirmed with one question, then fetched. */
export interface Need {
  /** "the local speech engine", "model whisper-large-v3-turbo", "ffmpeg (audio tool)" */
  what: string;
  bytes: number;
  /** Directory whose volume must hold `bytes` (+10%). */
  dir: string;
  /** The command that fetches just this, for SAYMD_NO_DOWNLOAD. */
  pullCommand: string;
  /** True when it is part of local transcription (the prompt then says the audio stays on this machine). */
  local: boolean;
  fetch: () => Promise<void>;
}

function listWhat(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Ask once for every need (unless `explicit`), check disk space, then fetch each. */
export async function fetchNeeds(needs: Need[], opts: { explicit?: boolean; isTTY?: boolean; ask?: (q: string) => Promise<string>; write?: (t: string) => void } = {}): Promise<void> {
  if (!needs.length) return;
  if (!opts.explicit) {
    const pulls = [...new Set(needs.map((n) => n.pullCommand))];
    await confirmDownload(
      listWhat(needs.map((n) => n.what)),
      needs.reduce((sum, n) => sum + n.bytes, 0),
      '~/.saymd',
      { ...opts, local: needs.some((n) => n.local), pullCommand: pulls.join(' && ') }
    );
  }
  for (const n of needs) await checkDiskSpace(n.dir, n.bytes);
  for (const n of needs) await n.fetch();
}

/**
 * Ask before a large download. `SAYMD_NO_DOWNLOAD=1` refuses (with the command to run instead); a terminal gets a
 * [Y/n] question; anything else (an agent running saymd) proceeds and says what it is fetching.
 */
export async function confirmDownload(
  what: string,
  bytes: number,
  where: string,
  opts: {
    isTTY?: boolean;
    ask?: (q: string) => Promise<string>;
    write?: (t: string) => void;
    /** Local transcription (default) or only ffmpeg for a cloud run. */
    local?: boolean;
    pullCommand?: string;
  } = {}
): Promise<void> {
  const write = opts.write ?? ((t: string) => void process.stderr.write(t));
  const local = opts.local ?? true;
  if (process.env.SAYMD_NO_DOWNLOAD?.trim() && process.env.SAYMD_NO_DOWNLOAD !== '0') {
    throw new Error(`Not installed yet: ${what}. SAYMD_NO_DOWNLOAD is set, so saymd fetches nothing. Fetch it with: ${opts.pullCommand ?? 'saymd models pull'}`);
  }
  const isTTY = opts.isTTY ?? Boolean(process.stdin.isTTY && process.stderr.isTTY);
  if (!isTTY) {
    write(`Fetching ${what} (~${formatBytes(bytes)}) to ${where} — one time.\n`);
    return;
  }
  const ask =
    opts.ask ??
    (async (q: string) => {
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      try {
        return await rl.question(q);
      } finally {
        rl.close();
      }
    });
  // Ctrl+D or Ctrl+C at the question counts as "no".
  const why = local ? 'One time; audio stays on this machine.' : 'One time.';
  const answer = (await ask(`Download ${what} (~${formatBytes(bytes)}) to ${where}? ${why} [Y/n] `).catch(() => 'n'))
    .trim()
    .toLowerCase();
  if (answer && answer !== 'y' && answer !== 'yes') {
    throw new Error(
      local
        ? 'Cancelled. For cloud transcription instead, add a key: saymd setup'
        : 'Cancelled. Install ffmpeg yourself (brew install ffmpeg, apt install ffmpeg) or answer y next time.'
    );
  }
}
