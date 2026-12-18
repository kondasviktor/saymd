import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SAYMD_DIR } from '../config.js';
import { downloadVerified, type DownloadDeps, type Need } from './downloads.js';
import { ffmpegBuild, type FfmpegBuild } from './manifest.js';

/**
 * Where saymd's ffmpeg comes from, in this order: SAYMD_FFMPEG, the system ffmpeg on PATH, then a static build saymd
 * fetched into ~/.saymd/bin. System ffmpeg always wins, so nobody who has one is ever asked to download.
 */

export const BIN_DIR = join(SAYMD_DIR, 'bin');
export const MANAGED_FFMPEG = join(BIN_DIR, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const MARKER = join(BIN_DIR, 'ffmpeg.json');

export type FfmpegSource = 'env' | 'system' | 'saymd' | 'missing';

export interface FfmpegLocation {
  source: FfmpegSource;
  /** Command or absolute path to spawn; undefined when missing. */
  path?: string;
  /** Mic input format on Linux: a saymd-fetched build has pulse, a system build usually alsa. */
  linuxMicInput: 'alsa' | 'pulse';
}

function onPath(cmd: string): string | undefined {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  const first = r.status === 0 ? r.stdout?.split('\n')[0]?.trim() : '';
  return first || undefined;
}

interface Marker {
  sha256: string;
}

function managedReady(build = ffmpegBuild()): boolean {
  if (!build || !existsSync(MANAGED_FFMPEG)) return false;
  try {
    // Sync: called from sync code paths (recording args, doctor). A changed pin means a re-fetch.
    const m = JSON.parse(readFileSync(MARKER, 'utf8')) as Marker;
    return m.sha256 === build.sha256;
  } catch {
    return false;
  }
}

export function locateFfmpeg(): FfmpegLocation {
  const env = process.env.SAYMD_FFMPEG?.trim();
  if (env) {
    if (!existsSync(env) && !onPath(env)) throw new Error(`SAYMD_FFMPEG is set to ${env}, which does not exist.`);
    return { source: 'env', path: env, linuxMicInput: 'alsa' };
  }
  const system = onPath('ffmpeg');
  if (system) return { source: 'system', path: 'ffmpeg', linuxMicInput: 'alsa' };
  if (managedReady()) return { source: 'saymd', path: MANAGED_FFMPEG, linuxMicInput: ffmpegBuild()?.micInput === 'pulse' ? 'pulse' : 'alsa' };
  return { source: 'missing', linuxMicInput: 'alsa' };
}

/** The ffmpeg to spawn, or a clear error when there is none. */
export function ffmpegPath(): string {
  const loc = locateFfmpeg();
  if (loc.path) return loc.path;
  throw new Error(
    ffmpegBuild()
      ? 'ffmpeg not found. Fetch it with: saymd models pull ffmpeg (or install it: brew install ffmpeg / apt install ffmpeg)'
      : 'ffmpeg not found. Install ffmpeg and run saymd doctor.'
  );
}

/** What a run still has to fetch for ffmpeg: nothing when one is installed or the platform has no pinned build. */
export function ffmpegNeeds(deps: DownloadDeps = {}): Need[] {
  const build = ffmpegBuild();
  if (!build || locateFfmpeg().source !== 'missing') return [];
  return [
    {
      what: 'ffmpeg (audio tool)',
      bytes: build.bytes,
      dir: BIN_DIR,
      pullCommand: 'saymd models pull ffmpeg',
      local: false,
      fetch: () => installFfmpeg(build, deps),
    },
  ];
}

async function findFile(dir: string, name: string): Promise<string | undefined> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isFile() && entry.name === name) return p;
    if (entry.isDirectory()) {
      const found = await findFile(p, name);
      if (found) return found;
    }
  }
  return undefined;
}

function extract(archive: string, kind: FfmpegBuild['archive'], into: string): void {
  const r =
    kind === 'zip'
      ? spawnSync('unzip', ['-o', '-q', archive, '-d', into], { encoding: 'utf8' })
      : spawnSync('tar', ['-xJf', archive, '-C', into], { encoding: 'utf8' });
  if (r.error || r.status !== 0) {
    const tool = kind === 'zip' ? 'unzip' : 'tar with xz';
    throw new Error(`Could not unpack ffmpeg (${tool}): ${(r.stderr || r.error?.message || '').trim().slice(0, 300)}`);
  }
}

/** Download the pinned archive (verified, resumable), unpack only the ffmpeg binary into ~/.saymd/bin. */
export async function installFfmpeg(build: FfmpegBuild, deps: DownloadDeps = {}): Promise<void> {
  await mkdir(BIN_DIR, { recursive: true });
  const archive = join(BIN_DIR, build.archive === 'zip' ? 'ffmpeg-download.zip' : 'ffmpeg-download.tar.xz');
  let lastError: Error | undefined;
  for (const url of build.urls) {
    try {
      await downloadVerified({ url, dest: archive, bytes: build.bytes, sha256: build.sha256, label: 'ffmpeg' }, deps);
      lastError = undefined;
      break;
    } catch (err) {
      lastError = err as Error;
    }
  }
  if (lastError) throw lastError;

  const tmp = await mkdtemp(join(BIN_DIR, 'unpack-'));
  try {
    extract(archive, build.archive, tmp);
    const bin = await findFile(tmp, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
    if (!bin) throw new Error('The ffmpeg archive held no ffmpeg binary.');
    await rm(MANAGED_FFMPEG, { force: true });
    await rename(bin, MANAGED_FFMPEG);
    await chmod(MANAGED_FFMPEG, 0o755);
    if (process.platform === 'darwin') spawnSync('xattr', ['-d', 'com.apple.quarantine', MANAGED_FFMPEG]);
    await writeFile(MARKER, JSON.stringify({ sha256: build.sha256, source: build.source }));
  } finally {
    await rm(tmp, { recursive: true, force: true });
    await rm(archive, { force: true });
    await rm(`${archive}.verified`, { force: true });
  }
  (deps.write ?? ((t: string) => void process.stderr.write(t)))(`ffmpeg ready: ${MANAGED_FFMPEG}\n`);
}

/** For `saymd doctor`: where ffmpeg comes from, and the license note for a saymd-fetched one. */
export function ffmpegReport(): { found: boolean; source: FfmpegSource; path?: string; note?: string; fetchable: boolean } {
  let loc: FfmpegLocation;
  try {
    loc = locateFfmpeg();
  } catch (err) {
    return { found: false, source: 'env', note: (err as Error).message, fetchable: false };
  }
  const build = ffmpegBuild();
  return {
    found: loc.source !== 'missing',
    source: loc.source,
    path: loc.path,
    note: loc.source === 'saymd' ? build?.source : undefined,
    fetchable: Boolean(build),
  };
}

export async function removeManagedFfmpeg(): Promise<boolean> {
  const had = existsSync(MANAGED_FFMPEG);
  await rm(MANAGED_FFMPEG, { force: true });
  await rm(MARKER, { force: true });
  return had;
}
