// Stand-in for @fugood/whisper.node in tests (SAYMD_LOCAL_ENGINE=<this file>): no native code, no model.
// MOCK_WHISPER_TEXT is the transcript; MOCK_WHISPER_LOG, when set, receives the options of each call as JSON lines.
import { appendFileSync } from 'node:fs';

function log(entry) {
  if (process.env.MOCK_WHISPER_LOG) appendFileSync(process.env.MOCK_WHISPER_LOG, JSON.stringify(entry) + '\n');
}

export async function toggleNativeLog() {}

export async function initWhisper(options) {
  log({ init: options });
  return {
    transcribeData(data, options) {
      log({ samples: data.length, options });
      const language = options.language === 'auto' ? 'en' : options.language;
      return { promise: Promise.resolve({ result: process.env.MOCK_WHISPER_TEXT ?? 'mock local transcript', language }) };
    },
    async release() {
      log({ release: true });
    },
  };
}
