import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { wavFile } from '../../src/main/wav.js';
import { describe, launch, record, shot, tone, within, type Harness } from './harness.js';

async function withApp(opts: Parameters<typeof launch>[0], run: (h: Harness) => Promise<void>): Promise<void> {
  const h = await launch(opts);
  try {
    await within(100_000, 'the test', run(h));
  } catch (err) {
    console.log(await describe(h));
    throw err;
  } finally {
    await h.close();
  }
}

const clipboard = (h: Harness) => within(10_000, 'clipboard', h.app.evaluate(({ clipboard: c }) => c.readText()));

test('first run: from welcome to a first result', async () => {
  await withApp({}, async ({ window, hud, home }) => {
    await shot(window, '01-welcome');
    await window.getByRole('button', { name: 'Get started' }).click();
    await shot(window, '02-microphone');
    // On a CI Mac nobody can answer the permission question, so the step can't be passed there.
    if (process.platform === 'darwin') return;
    await window.getByRole('button', { name: 'Continue' }).click();
    await window.getByText('Whisper Turbo').waitFor();
    await window.getByRole('button', { name: 'Continue' }).click();
    await shot(window, '03-folder');
    await window.getByRole('button', { name: 'No repo, use ~/saymd' }).click();
    await shot(window, '04-try');
    await window.getByRole('button', { name: 'Record with the mouse' }).click();
    await hud.getByRole('button', { name: 'Done' }).waitFor();
    await new Promise((r) => setTimeout(r, 1000));
    await hud.getByRole('button', { name: 'Done' }).click();
    await window.getByText('That’s all there is to it').waitFor();
    await window.getByRole('button', { name: 'Open saymd' }).click();
    await window.getByRole('heading', { name: 'Add a dark mode toggle to the settings page' }).waitFor();
    const notes = await readdir(join(home, 'saymd'));
    assert.equal(notes.length, 1);
    assert.match(notes[0], /^\d{4}-\d\d-\d\d-\d{4}-add-a-dark-mode-toggle.*\.md$/);
  });
});

test('without a model: the download is offered and recording is not started', async () => {
  await withApp({ app: {}, model: false }, async ({ window, hud }) => {
    await window.getByRole('button', { name: /New recording/ }).click();
    await window.getByRole('heading', { name: 'Speech to text' }).waitFor();
    await window.getByRole('button', { name: 'Download 574 MB' }).waitFor();
    await hud.getByText('Download the speech model first').waitFor();
    await shot(window, '10-models');
  });
});

test('a recording is saved, copied, listed, undone and edited', async () => {
  await withApp({ app: {} }, async (h) => {
    const { window, hud, repo } = h;
    await shot(window, '05-empty');
    await mkdir(join(repo, '.ai'));
    await writeFile(join(repo, '.ai/prompt.md'), 'previous');
    await record(h);
    await hud.getByText('Saved to .ai/prompt.md').waitFor();
    await shot(hud, 'hud-done');
    const file = await readFile(join(repo, '.ai/prompt.md'), 'utf8');
    assert.match(file, /^---\nsaymd: draft\ntemplate: default\nlanguage: en\nstt: local\/whisper-large-v3-turbo/);
    assert.match(file, /Remember the choice between visits/);
    assert.equal(await readFile(join(repo, '.ai/prompt.md.bak'), 'utf8'), 'previous');
    assert.equal(await clipboard(h), file);
    await window.getByText('This is a draft.').waitFor();
    await shot(window, '06-draft');

    await hud.getByRole('button', { name: 'Undo' }).click();
    await hud.getByText('Previous file restored').waitFor();
    assert.equal(await readFile(join(repo, '.ai/prompt.md'), 'utf8'), 'previous');

    await window.getByRole('button', { name: 'Edit' }).click();
    await window.getByLabel('Markdown', { exact: true }).fill('## Objective\n\nEdited.');
    await window.getByRole('button', { name: 'Save changes' }).click();
    await window.getByText('Edited.').waitFor();
    const history = JSON.parse(await readFile(join(h.home, '.saymd/history.json'), 'utf8'));
    assert.equal(history[0].markdown, '## Objective\n\nEdited.');
    // No audio stays behind.
    assert.deepEqual(await readdir(join(h.home, '.saymd/recordings')), []);
  });
});

test('with a key the finished spec is written, and a failing provider falls back to a draft', async () => {
  let fail = false;
  const server = createServer((_req, res) => {
    if (fail) {
      res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":{"message":"Incorrect API key provided"}}');
      return;
    }
    const content = JSON.stringify({
      language: 'en',
      clean: 'Add a dark mode toggle to the settings page.',
      sections: {
        objective: 'Add a dark mode toggle to the settings page.',
        context: 'The settings page of the webshop.',
        instructions: ['Add a toggle to `settings/page.tsx`', 'Remember the choice between visits'],
        constraints: ['Do not add a new library'],
        acceptanceCriteria: ['The choice survives a reload'],
      },
    });
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  try {
    await withApp({ app: {}, config: { provider: 'local', openaiApiKey: 'sk-test-1234567890' }, env: { OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1` } }, async (h) => {
      await record(h);
      await h.hud.getByText('Saved to .ai/prompt.md').waitFor();
      const file = await readFile(join(h.repo, '.ai/prompt.md'), 'utf8');
      assert.match(file, /^## Objective\n/);
      assert.match(file, /- \[ \] The choice survives a reload/);
      await h.window.getByRole('heading', { name: 'Acceptance criteria' }).waitFor();
      await shot(h.window, '07-spec');
      await h.window.emulateMedia({ colorScheme: 'dark' });
      await shot(h.window, '08-spec-dark');
      await h.window.emulateMedia({ colorScheme: 'light' });

      fail = true;
      await record(h);
      await h.hud.getByText(/Saved as a draft instead/).waitFor();
      assert.match(await readFile(join(h.repo, '.ai/prompt.md'), 'utf8'), /^---\nsaymd: draft/);
      // Keys never reach the windows.
      const state = JSON.stringify(await h.window.evaluate(() => (window as never as { saymd: { call: (n: string) => Promise<unknown> } }).saymd.call('getState')));
      assert.equal(state.includes('sk-test'), false);
    });
  } finally {
    server.close();
  }
});

test('Free stops at 60 seconds and keeps everything that was said', { timeout: 120_000 }, async () => {
  const text = 'Build the export page first, then the import. Users need CSV and JSON. Keep the old endpoint until March, and add a test for empty files before anything else.';
  await withApp({ app: {}, text }, async (h) => {
    await h.window.getByRole('button', { name: /New recording/ }).click();
    await h.hud.getByText(/\d s left/).waitFor({ timeout: 56_000 });
    await shot(h.hud, 'hud-warning');
    await h.hud.getByText('Stopped at 60 seconds. Pro records up to 10 minutes.').waitFor({ timeout: 20_000 });
    await shot(h.hud, 'hud-limit');
    const [item] = JSON.parse(await readFile(join(h.home, '.saymd/history.json'), 'utf8'));
    assert.equal(item.durationSeconds, 60);
  });
});

test('silence, cancelling and a speech engine crash', async () => {
  await withApp({ app: {}, silent: true }, async (h) => {
    await record(h, 800);
    await h.hud.getByText('The microphone is silent.').waitFor();
    await shot(h.hud, 'hud-silent');
  });
  const engine = join(import.meta.dirname, 'crash-once-engine.mjs');
  await withApp({ app: {}, env: { SAYMD_DESKTOP_MOCK_ENGINE: engine } }, async (h) => {
    await h.window.getByRole('button', { name: /New recording/ }).click();
    await h.hud.getByRole('button', { name: 'Cancel' }).click();
    await h.hud.getByText('Recording cancelled').waitFor();
    await assert.rejects(readFile(join(h.repo, '.ai/prompt.md')));

    await record(h);
    await h.hud.getByText('The speech engine stopped unexpectedly.').waitFor();
    await shot(h.hud, 'hud-crash');
    await h.hud.getByRole('button', { name: 'Retry' }).click();
    await h.hud.getByText('Saved to .ai/prompt.md').waitFor();
    assert.match(await readFile(join(h.repo, '.ai/prompt.md'), 'utf8'), /second try works/);
  });
});

test('custom action, shortcuts and the Free limit of one', async () => {
  await withApp({ app: {} }, async (h) => {
    const { window } = h;
    await window.getByRole('button', { name: 'Settings', exact: true }).click();
    await shot(window, '09-general');
    await window.getByRole('tab', { name: 'Shortcuts and actions' }).click();
    await window.getByRole('button', { name: 'Add an action' }).click();
    await window.getByLabel('Name').fill('PR description');
    await window.getByLabel('Your instruction').fill('Write it as a pull request description with a test plan.');
    await window.getByLabel('File in your repo').fill('../outside.md');
    await window.getByRole('button', { name: 'Add action' }).click();
    await window.getByText('The path must stay inside the repo.').waitFor();
    await window.getByLabel('File in your repo').fill('.ai/pr.md');
    await window.getByRole('button', { name: 'Add action' }).click();
    await window.getByRole('button', { name: 'Shortcut for PR description' }).click();
    await window.keyboard.press('Control+Alt+Digit4');
    await window.getByText('⌃⌥4').waitFor();
    await window.getByRole('button', { name: 'Get more actions with Pro' }).waitFor();
    await shot(window, '11-shortcuts');

    await window.keyboard.press('Control+k');
    await window.getByPlaceholder('Type a command').fill('pr desc');
    await shot(window, '12-palette');
    await window.keyboard.press('Enter');
    await h.hud.getByRole('button', { name: 'Done' }).waitFor();
    await new Promise((r) => setTimeout(r, 900));
    await h.hud.getByRole('button', { name: 'Done' }).click();
    await h.hud.getByText('Saved to .ai/pr.md').waitFor();
    assert.match(await readFile(join(h.repo, '.ai/pr.md'), 'utf8'), /Write it as a pull request description with a test plan\./);

    await window.getByRole('button', { name: /Free plan/ }).click();
    await shot(window, '13-plan');
    await window.getByRole('button', { name: 'Settings', exact: true }).click();
    await window.getByRole('tab', { name: 'Diagnostics' }).click();
    const report = window.locator('.report');
    await report.getByText('saymd for Mac').waitFor();
    assert.equal((await report.textContent())!.includes(h.home), false);
    await shot(window, '14-diagnostics');
  });
});

test('dropped audio files: short ones work, long ones explain the limit', async () => {
  await withApp({ app: {} }, async (h) => {
    const drop = async (name: string, wav: Buffer) => {
      const data = await h.window.evaluateHandle(
        ([n, b64]) => {
          const dt = new DataTransfer();
          dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], n));
          return dt;
        },
        [name, wav.toString('base64')]
      );
      await h.window.dispatchEvent('.shell', 'drop', { dataTransfer: data });
    };
    await drop('walk.wav', wavFile([tone(4)]));
    await h.hud.getByText('Saved to .ai/prompt.md').waitFor();
    await drop('long.wav', wavFile([tone(75)]));
    await h.hud.getByText('long.wav is 1:15 minutes long').waitFor();
    await shot(h.hud, 'hud-long');
    await drop('notes.txt', Buffer.from('x'));
    await h.window.getByText(/Drop an audio file/).waitFor();
  });
});

test('windows are locked down', async () => {
  await withApp({ app: {} }, async (h) => {
    const found = await h.window.evaluate(async () => ({
      node: typeof (globalThis as { require?: unknown }).require + typeof (globalThis as { process?: unknown }).process,
      net: await fetch('https://saymd.app').then(() => 'open', () => 'blocked'),
      mic: await navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'open', () => 'blocked'),
      escape: await fetch('saymd-app://app/..%2f..%2fpackage.json').then((r) => String(r.status), () => 'blocked'),
      bad: await (window as never as { saymd: { call: (n: string, ...a: unknown[]) => Promise<unknown> } }).saymd.call('constructor').then(() => 'open', () => 'blocked'),
    }));
    assert.deepEqual({ ...found, escape: 'x' }, { node: 'undefinedundefined', net: 'blocked', mic: 'blocked', escape: 'x', bad: 'blocked' });
    assert.notEqual(found.escape, '200');
  });
});
