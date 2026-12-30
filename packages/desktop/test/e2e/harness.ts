import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, type ElectronApplication, type Page } from 'playwright';

import { LOCAL_MODELS } from '../../../cli/src/local/manifest.js';
import { wavFile } from '../../src/main/wav.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const SHOTS = process.env.SAYMD_SHOTS;

export interface Harness {
  app: ElectronApplication;
  home: string;
  repo: string;
  window: Page;
  hud: Page;
  close: () => Promise<void>;
}

/** A second of tone per second: loud enough to count as speech, recognised by the mock engine. */
export function tone(seconds: number): Buffer {
  const pcm = Buffer.alloc(seconds * 32_000);
  for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(9000 * Math.sin(i / 8) * (0.6 + 0.4 * Math.sin(i / 3000))), i * 2);
  return pcm;
}

/** Give up on a call that may never answer, such as one to a blocked app. */
export function within<T>(ms: number, what: string, p: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer after ${ms / 1000} s: ${what}`)), ms)));
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** One line on what the app showed when a test failed, for the CI summary. */
export async function describe(h: Harness): Promise<string> {
  const ask = async (what: string, p: Promise<unknown>) => `${what}=${await within(5000, what, p).then((v) => JSON.stringify(v), (e: Error) => e.message.split('\n')[0])}`;
  const state = h.window.evaluate(async () => {
    const s = (await (window as never as { saymd: { call: (n: string) => Promise<Record<string, unknown>> } }).saymd.call('getState')) as { hud: unknown; microphone: string; ready: unknown };
    return { hud: s.hud, microphone: s.microphone, ready: s.ready };
  });
  return `APP state ${await ask('state', state)} ${await ask('recorder', h.hud.evaluate(() => document.body.innerText.slice(0, 200)))} ${await ask('main', h.app.evaluate(({ app: a }) => a.isReady()))}`;
}

/** Start the built app with its own home folder, a fake microphone, and (by default) an "installed" mock model. */
export async function launch(opts: { app?: object; config?: object; env?: Record<string, string>; model?: boolean; text?: string; silent?: boolean; home?: string } = {}): Promise<Harness> {
  const home = opts.home ?? (await mkdtemp(join(tmpdir(), 'saymd-home-')));
  const repo = join(home, 'code/webshop');
  await mkdir(repo, { recursive: true });
  const dir = join(home, '.saymd');
  await mkdir(dir, { recursive: true });
  if (opts.app) await writeFile(join(dir, 'app.json'), JSON.stringify({ onboarded: true, repos: [repo], currentRepo: repo, ...opts.app }));
  if (opts.config) await writeFile(join(dir, 'config.json'), JSON.stringify(opts.config));
  if (opts.model !== false) {
    const m = LOCAL_MODELS[0];
    const file = join(dir, 'models', m.id, m.file);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, 'mock model');
    const s = await stat(file);
    await writeFile(`${file}.verified`, JSON.stringify({ sha256: m.sha256, bytes: s.size, mtimeMs: s.mtimeMs }));
  }
  // Chromium's fake microphone beeps. For silence it plays a file instead (on a Mac its sandbox can't read one,
  // which gives silence too).
  const mic = join(home, 'mic.wav');
  if (opts.silent) await writeFile(mic, wavFile([Buffer.alloc(32_000 * 3)]));

  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !/_API_KEY$|_BASE_URL$/.test(k)) env[k] = v;
  const app = await _electron.launch({
    cwd: root,
    args: [
      '.',
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      `--user-data-dir=${join(home, 'electron')}`,
      '--use-fake-device-for-media-stream',
      ...(opts.silent ? [`--use-file-for-fake-audio-capture=${mic}`] : []),
    ],
    env: {
      ...env,
      HOME: home,
      SAYMD_DESKTOP_MOCK_ENGINE: join(root, '../cli/test/fixtures/mock-whisper-engine.mjs'),
      MOCK_WHISPER_TEXT: opts.text ?? 'Add a dark mode toggle to the settings page. Remember the choice between visits. Do not add a new library for it.',
      ...opts.env,
    },
  });
  const find = async (name: string) => {
    for (let i = 0; i < 100; i++) {
      const page = app.windows().find((w) => w.url().endsWith(name));
      if (page) return page;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`window ${name} did not open`);
  };
  const [window, hud] = [await find('app.html'), await find('hud.html')];
  window.setDefaultTimeout(10_000);
  hud.setDefaultTimeout(10_000);
  return {
    app,
    home,
    repo,
    window,
    hud,
    close: async () => {
      const child = app.process();
      await within(5000, 'exit', app.evaluate(({ app: a }) => a.exit(0))).catch(() => undefined);
      await within(5000, 'close', app.close()).catch(() => child.kill('SIGKILL'));
      await rm(home, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

export async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

/** Record for a moment through the real microphone path. */
export async function record(h: Harness, ms = 1200): Promise<void> {
  await h.window.getByRole('button', { name: /New recording/ }).click();
  await h.hud.getByRole('button', { name: 'Done' }).waitFor();
  await new Promise((r) => setTimeout(r, ms));
  await shot(h.hud, 'hud-recording');
  await h.hud.getByRole('button', { name: 'Done' }).click();
}
