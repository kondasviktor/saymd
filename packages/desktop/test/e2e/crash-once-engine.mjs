// Dies like a native crash the first time it transcribes; works after that.
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const flag = join(process.env.HOME, 'crashed');
export async function initWhisper() {
  return {
    transcribeData() {
      if (!existsSync(flag)) {
        writeFileSync(flag, '');
        process.kill(process.pid, 'SIGKILL');
      }
      return { promise: Promise.resolve({ result: 'The second try works.', language: 'en' }) };
    },
    async release() {},
  };
}
