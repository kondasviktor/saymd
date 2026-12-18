import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';

import { loadEngine, type WhisperEngine } from './engine.js';
import { modelPath } from './models.js';
import type { LocalModel } from './manifest.js';

export interface LocalTranscript {
  text: string;
  language?: string;
  model: string;
  seconds: number;
}

/** 16-bit PCM samples from a WAV file (the 16 kHz mono file normalizeAudio() and recordMic() write). */
export function wavSamples(wav: Buffer): { samples: Int16Array; sampleRate: number; channels: number } {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file.');
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      channels = wav.readUInt16LE(body + 2);
      sampleRate = wav.readUInt32LE(body + 4);
      bits = wav.readUInt16LE(body + 14);
    } else if (id === 'data') {
      if (bits !== 16) throw new Error(`Expected 16-bit PCM WAV, got ${bits}-bit.`);
      // ffmpeg writes 0xFFFFFFFF as the size when it can't seek back (piped output): read to the end.
      const end = size === 0xffffffff ? wav.length : Math.min(wav.length, body + size);
      const bytes = wav.subarray(body, end - ((end - body) % 2));
      const samples = new Int16Array(bytes.length / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i * 2);
      return { samples, sampleRate, channels };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV file has no audio data.');
}

/** Whisper's non-speech markers: [BLANK_AUDIO], [Music], (applause) … */
function stripMarkers(text: string): string {
  return text
    .replace(/\[[^\]]{0,40}\]/g, ' ')
    .replace(/\((?:music|applause|silence|laughter|noise|inaudible)[^)]{0,20}\)/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Whisper sometimes hallucinates on audio it can't place: one stock phrase ("Thank you.") or a sentence repeated
 * until the window ends. Refuse those instead of handing the agent invented text.
 */
export function checkTranscript(text: string, seconds: number, lang?: string): void {
  const heard = text.length > 160 ? `${text.slice(0, 160)}…` : text;
  const hint =
    lang && lang !== 'auto'
      ? 'Try again closer to the microphone, or use cloud transcription for this language: saymd setup'
      : 'If you spoke another language, pass it with --lang (e.g. --lang hu). For cloud transcription: saymd setup';
  if (!text) throw new Error(`No speech recognized in ${seconds.toFixed(0)} s of audio. Check the microphone, or ${hint.charAt(0).toLowerCase()}${hint.slice(1)}`);
  const chars = text.replace(/[\s\p{P}]/gu, '').length;
  if (seconds >= 10 && chars < seconds * 1.5) {
    throw new Error(`The local transcript is too short for ${seconds.toFixed(0)} s of audio, so it is probably wrong: "${heard}". ${hint}`);
  }
  const sentences = text
    .split(/[.!?。！？]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.split(/\s+/).length >= 3);
  const counts = new Map<string, number>();
  for (const s of sentences) counts.set(s, (counts.get(s) ?? 0) + 1);
  if ([...counts.values()].some((n) => n >= 3 && n * 2 > sentences.length)) {
    throw new Error(`The local transcript repeats itself, so it is probably wrong: "${heard}". ${hint}`);
  }
}

/** Transcribe a 16 kHz mono WAV on this machine. The engine is loaded only here. */
export async function transcribeLocal(opts: {
  wavPath: string;
  model: LocalModel;
  lang?: string;
  durationSeconds: number;
  engine?: WhisperEngine;
}): Promise<LocalTranscript> {
  const { samples, sampleRate, channels } = wavSamples(await readFile(opts.wavPath));
  if (sampleRate !== 16000 || channels !== 1) {
    throw new Error(`Local transcription needs 16 kHz mono audio (got ${sampleRate} Hz, ${channels} channels).`);
  }
  const engine = opts.engine ?? (await loadEngine());
  // whisper.cpp prints ~60 lines to stderr unless its log goes to a JS callback. Route it there (dropped, or
  // forwarded with SAYMD_DEBUG=1), and switch it off afterwards: the callback otherwise keeps Node from exiting.
  await engine.toggleNativeLog?.(true);
  const forward = process.env.SAYMD_DEBUG ? engine.addNativeLogListener?.((_level, text) => void process.stderr.write(text)) : undefined;
  const started = performance.now();
  let ctx: Awaited<ReturnType<WhisperEngine['initWhisper']>>;
  try {
    ctx = await engine.initWhisper({ filePath: modelPath(opts.model), useGpu: true });
  } catch (err) {
    await engine.toggleNativeLog?.(false);
    throw new Error(`Could not load the local model ${opts.model.id}: ${(err as Error).message}. Fetch it again: saymd models remove ${opts.model.id} && saymd models pull`);
  }
  try {
    const language = opts.lang && opts.lang !== 'auto' ? opts.lang : 'auto';
    const { promise } = ctx.transcribeData(samples, { language, maxThreads: Math.min(8, cpus().length) });
    const result = await promise;
    const text = stripMarkers(result.result ?? '');
    checkTranscript(text, opts.durationSeconds, opts.lang);
    return {
      text,
      language: result.language || (language !== 'auto' ? language : undefined),
      model: opts.model.id,
      seconds: (performance.now() - started) / 1000,
    };
  } finally {
    await ctx.release();
    forward?.remove();
    await engine.toggleNativeLog?.(false);
  }
}
