import { join } from 'node:path';
import { app, utilityProcess, type UtilityProcess } from 'electron';

import type { TranscribeReply, TranscribeRequest } from '../worker/whisper.js';

export class TakeError extends Error {
  constructor(
    readonly code: 'NO_SPEECH' | 'UNRELIABLE' | 'MODEL' | 'ENGINE' | 'CRASHED' | 'CANCELLED' | 'NETWORK' | 'TOO_LONG' | 'OTHER',
    message: string,
    readonly detail = ''
  ) {
    super(message);
  }
}

let worker: UtilityProcess | undefined;
let nextId = 1;
const waiting = new Map<number, { resolve: (r: TranscribeReply) => void; reject: (e: Error) => void }>();

function start(): UtilityProcess {
  // The mock engine is for tests of the unpackaged app only.
  const mock = !app.isPackaged ? process.env.SAYMD_DESKTOP_MOCK_ENGINE : undefined;
  const env = { ...process.env };
  delete env.SAYMD_DESKTOP_MOCK_ENGINE;
  if (mock) env.SAYMD_DESKTOP_MOCK_ENGINE = mock;
  const child = utilityProcess.fork(join(__dirname, 'whisper-worker.cjs'), [], { serviceName: 'saymd speech', env, stdio: 'ignore' });
  child.on('message', (reply: TranscribeReply) => {
    waiting.get(reply.id)?.resolve(reply);
    waiting.delete(reply.id);
  });
  child.on('exit', () => {
    if (worker === child) worker = undefined;
    for (const w of waiting.values()) w.reject(new TakeError('CRASHED', 'The speech engine stopped unexpectedly.', 'Your recording is kept. Try again.'));
    waiting.clear();
  });
  return child;
}

/** Transcribe a 16 kHz mono WAV on this Mac. */
export async function transcribeLocally(
  req: Omit<TranscribeRequest, 'id'>,
  signal: AbortSignal
): Promise<{ text: string; language: string; short: boolean }> {
  worker ??= start();
  const id = nextId++;
  const reply = await new Promise<TranscribeReply>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    // whisper.cpp can't be interrupted from here, so cancelling ends the worker; the next take starts a new one.
    signal.addEventListener('abort', () => {
      waiting.delete(id);
      stopWorker();
      reject(new TakeError('CANCELLED', 'Cancelled.'));
    }, { once: true });
    worker!.postMessage({ ...req, id });
  });
  if (reply.ok) return { text: reply.text, language: reply.language, short: reply.short };
  switch (reply.code) {
    case 'NO_SPEECH':
      throw new TakeError('NO_SPEECH', 'No speech heard.', 'Check which microphone is selected in System Settings, then try again.');
    case 'UNRELIABLE':
      throw new TakeError('UNRELIABLE', 'The transcript doesn’t look right.', 'Try again closer to the microphone, or set your spoken language in Settings.');
    case 'MODEL':
      throw new TakeError('MODEL', 'The speech model could not be loaded.', 'Remove it in Settings, then download it again.');
    default:
      throw new TakeError('ENGINE', 'The speech engine failed.', reply.message.slice(0, 200));
  }
}

export function stopWorker(): void {
  const w = worker;
  worker = undefined;
  w?.kill();
}
