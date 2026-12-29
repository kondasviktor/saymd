import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { cpus } from 'node:os';
import { pathToFileURL } from 'node:url';

import type { WhisperContextLike, WhisperEngine } from '../../../cli/src/local/engine.js';
import { checkTranscript, wavSamples } from '../../../cli/src/local/transcriber.js';

/**
 * Whisper in its own process: a native crash ends this worker, never the app. The model stays loaded for a few
 * minutes, so the next recording skips the load.
 */
export interface TranscribeRequest {
  id: number;
  wavPath: string;
  modelPath: string;
  lang: string;
  seconds: number;
}
export type TranscribeReply =
  | { id: number; ok: true; text: string; language: string; short: boolean }
  | { id: number; ok: false; code: 'NO_SPEECH' | 'UNRELIABLE' | 'MODEL' | 'ENGINE'; message: string };

const KEEP_LOADED_MS = 5 * 60_000;
let engine: WhisperEngine | undefined;
let loaded: { path: string; ctx: WhisperContextLike } | undefined;
let unloadTimer: NodeJS.Timeout | undefined;

async function getEngine(): Promise<WhisperEngine> {
  if (engine) return engine;
  const mock = process.env.SAYMD_DESKTOP_MOCK_ENGINE;
  engine = mock
    ? ((await import(pathToFileURL(mock).href)) as WhisperEngine)
    : (createRequire(__filename)('@fugood/whisper.node') as WhisperEngine);
  // Sends whisper.cpp's ~60 log lines to JS instead of stderr.
  await engine.toggleNativeLog?.(true);
  return engine;
}

async function unload(): Promise<void> {
  const ctx = loaded?.ctx;
  loaded = undefined;
  await ctx?.release();
}

async function getContext(path: string): Promise<WhisperContextLike> {
  if (loaded?.path === path) return loaded.ctx;
  await unload();
  const ctx = await (await getEngine()).initWhisper({ filePath: path, useGpu: true });
  loaded = { path, ctx };
  return ctx;
}

/** Whisper's non-speech markers: [BLANK_AUDIO], (music) … */
function stripMarkers(text: string): string {
  return text
    .replace(/\[[^\]]{0,40}\]/g, ' ')
    .replace(/\((?:music|applause|silence|laughter|noise|inaudible)[^)]{0,20}\)/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

async function transcribe(req: TranscribeRequest): Promise<TranscribeReply> {
  clearTimeout(unloadTimer);
  let ctx: WhisperContextLike;
  try {
    await getEngine();
  } catch (err) {
    return { id: req.id, ok: false, code: 'ENGINE', message: (err as Error).message };
  }
  try {
    ctx = await getContext(req.modelPath);
  } catch (err) {
    return { id: req.id, ok: false, code: 'MODEL', message: (err as Error).message };
  }
  try {
    const { samples } = wavSamples(await readFile(req.wavPath));
    const { promise } = ctx.transcribeData(samples, { language: req.lang, maxThreads: Math.min(8, cpus().length) });
    const result = await promise;
    const text = stripMarkers(result.result ?? '');
    let short = false;
    try {
      checkTranscript(text, req.seconds, req.lang);
    } catch (err) {
      // The CLI refuses a transcript that looks short, because an agent reads it unseen. Here the user sees it at
      // once, and long pauses are normal, so it is delivered with a hint. Empty or looping text is still refused.
      if (!/too short/.test((err as Error).message)) {
        return { id: req.id, ok: false, code: text ? 'UNRELIABLE' : 'NO_SPEECH', message: (err as Error).message };
      }
      short = true;
    }
    return { id: req.id, ok: true, text, language: result.language || (req.lang === 'auto' ? '' : req.lang), short };
  } catch (err) {
    return { id: req.id, ok: false, code: 'ENGINE', message: (err as Error).message };
  } finally {
    unloadTimer = setTimeout(() => void unload(), KEEP_LOADED_MS);
  }
}

// One at a time, in order.
let queue: Promise<unknown> = Promise.resolve();
process.parentPort.on('message', (event: { data: TranscribeRequest }) => {
  queue = queue.then(async () => process.parentPort.postMessage(await transcribe(event.data)));
});
