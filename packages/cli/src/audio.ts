import { spawn, spawnSync } from 'node:child_process';
import { access, open } from 'node:fs/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stdin } from 'node:process';

import { ffmpegPath, locateFfmpeg } from './local/ffmpeg.js';

export interface AudioProbe {
  durationSeconds: number;
  localPath: string;
  mimeType: string;
  tempDir: string;
}

export function commandExists(cmd: string): boolean {
  const r = spawnSync('which', [cmd], { encoding: 'utf8' });
  return r.status === 0 && Boolean(r.stdout?.trim());
}

/** True when saymd can run an ffmpeg: SAYMD_FFMPEG, the system one, or the one saymd fetched. */
export function ffmpegExists(): boolean {
  try {
    return locateFfmpeg().source !== 'missing';
  } catch {
    return false;
  }
}

export async function normalizeAudio(inputPath: string): Promise<AudioProbe> {
  ffmpegPath(); // throws a clear message when there is none
  const tempDir = await mkdtemp(join(tmpdir(), 'saymd-'));
  const outPath = join(tempDir, 'normalized.wav');
  await runFfmpeg([
    '-y',
    '-i',
    inputPath,
    '-ar',
    '16000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    outPath,
  ]);
  const duration = await wavDurationSeconds(outPath);
  return { durationSeconds: duration, localPath: outPath, mimeType: 'audio/wav', tempDir };
}

/**
 * Duration of a PCM WAV from its header (no ffprobe): data bytes ÷ byte rate. ffmpeg writing to a pipe or stopped
 * early can leave the data size at 0 or 0xFFFFFFFF; then the rest of the file is the data. 0 when not a WAV.
 */
export async function wavDurationSeconds(path: string): Promise<number> {
  const fh = await open(path, 'r');
  try {
    const { size } = await fh.stat();
    const head = Buffer.alloc(Math.min(size, 65_536));
    await fh.read(head, 0, head.length, 0);
    if (head.length < 12 || head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') return 0;
    let byteRate = 0;
    let off = 12;
    while (off + 8 <= head.length) {
      const id = head.toString('ascii', off, off + 4);
      const len = head.readUInt32LE(off + 4);
      if (id === 'fmt ' && off + 16 <= head.length) byteRate = head.readUInt32LE(off + 16);
      if (id === 'data') {
        const start = off + 8;
        const data = len === 0 || len === 0xffffffff || start + len > size ? size - start : len;
        return byteRate > 0 ? data / byteRate : 0;
      }
      off += 8 + len + (len % 2);
    }
    return 0;
  } finally {
    await fh.close();
  }
}

export async function recordMic(
  seconds: number,
  opts: { stopOnEnter?: boolean } = {}
): Promise<AudioProbe> {
  const ffmpeg = locateFfmpeg();
  if (!ffmpeg.path) ffmpegPath();
  const tempDir = await mkdtemp(join(tmpdir(), 'saymd-rec-'));
  const outPath = join(tempDir, 'recording.wav');
  const platform = process.platform;
  const stopOnEnter = opts.stopOnEnter !== false && Boolean(stdin.isTTY);

  let args: string[];
  if (platform === 'darwin') {
    args = ['-y', '-f', 'avfoundation', '-i', ':0', '-t', String(seconds), '-ar', '16000', '-ac', '1', outPath];
  } else if (platform === 'linux') {
    // A saymd-fetched (BtbN) ffmpeg has pulse, not alsa; PipeWire desktops serve the Pulse API.
    args = ['-y', '-f', ffmpeg.linuxMicInput, '-i', 'default', '-t', String(seconds), '-ar', '16000', '-ac', '1', outPath];
  } else {
    throw new Error('Recording supported on macOS and Linux only. Use WSL on Windows or pass --file.');
  }

  await runFfmpeg(args, { stopOnEnter });

  try {
    await access(outPath);
  } catch {
    throw new Error('Recording failed — no audio file. Check microphone permission.');
  }
  const duration = await wavDurationSeconds(outPath);

  return {
    durationSeconds: duration || 0.1,
    localPath: outPath,
    mimeType: 'audio/wav',
    tempDir,
  };
}

export async function splitLongAudio(
  inputPath: string,
  maxChunkSeconds = 600
): Promise<{ chunkPaths: string[]; tempDir: string; mimeType: string }> {
  const tempDir = await mkdtemp(join(tmpdir(), 'saymd-chunks-'));
  const duration = await wavDurationSeconds(inputPath);
  if (duration <= maxChunkSeconds) {
    return { chunkPaths: [inputPath], tempDir, mimeType: 'audio/wav' };
  }
  const chunkPaths: string[] = [];
  let start = 0;
  let idx = 0;
  while (start < duration) {
    const out = join(tempDir, `chunk-${idx}.wav`);
    await runFfmpeg([
      '-y',
      '-ss',
      String(start),
      '-t',
      String(maxChunkSeconds),
      '-i',
      inputPath,
      '-ar',
      '16000',
      '-ac',
      '1',
      out,
    ]);
    chunkPaths.push(out);
    start += maxChunkSeconds;
    idx++;
  }
  return { chunkPaths, tempDir, mimeType: 'audio/wav' };
}

function runFfmpeg(args: string[], opts: { stopOnEnter?: boolean } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath(), args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    let stoppedEarly = false;
    proc.stderr?.on('data', (d) => {
      err += String(d);
    });

    const detachStdin = () => {
      stdin.off('data', onStdin);
      if (stdin.isTTY) stdin.pause();
    };

    const onStdin = (chunk: Buffer | string) => {
      const text = String(chunk);
      if (!text.includes('\n') && !text.includes('\r')) return;
      stoppedEarly = true;
      detachStdin();
      process.stderr.write('● Stopped (Enter). Finishing audio…\n');
      try {
        proc.stdin?.write('q');
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        if (proc.exitCode === null) proc.kill('SIGINT');
      }, 300);
    };

    if (opts.stopOnEnter && stdin.isTTY) {
      stdin.resume();
      stdin.setEncoding('utf8');
      stdin.on('data', onStdin);
    }

    proc.on('error', (e) => {
      detachStdin();
      reject(e);
    });

    proc.on('close', (code) => {
      detachStdin();
      // SIGINT / 'q' often exits non-zero even when the wav is valid.
      if (code === 0 || stoppedEarly) resolve();
      else reject(new Error(err.slice(-500) || `ffmpeg exited ${code}`));
    });
  });
}

export async function cleanupAudio(probe: AudioProbe | undefined): Promise<void> {
  if (!probe?.tempDir) return;
  await rm(probe.tempDir, { recursive: true, force: true }).catch(() => undefined);
}

export function micBackendHint(): string {
  if (process.platform === 'darwin') return 'avfoundation (:0 default mic)';
  if (process.platform === 'linux') {
    try {
      return `${locateFfmpeg().linuxMicInput} default`;
    } catch {
      return 'alsa default';
    }
  }
  return 'unsupported — use --file or WSL';
}
