// Checks the finished .app on a Mac, without Node or a key: real download, real Whisper with Metal, real save.
//   node test/packaged.mjs release/mac-arm64/saymd.app
// The fuses block Playwright's own Electron launcher, so this talks to the windows over a debugging port.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const appPath = resolve(process.argv[2]);
const home = mkdtempSync(join(tmpdir(), 'saymd-packaged-'));
const repo = join(home, 'code/webshop');
mkdirSync(repo, { recursive: true });
mkdirSync(join(home, '.saymd'));
writeFileSync(join(home, '.saymd/app.json'), JSON.stringify({ onboarded: true, repos: [repo], currentRepo: repo }));

const helper = JSON.parse(execFileSync(join(appPath, 'Contents/Resources/saymd-helper'), ['frontmost'], { encoding: 'utf8' }));
console.log('helper:', JSON.stringify(helper));

const child = spawn(join(appPath, 'Contents/MacOS/saymd'), ['--remote-debugging-port=9333', `--user-data-dir=${join(home, 'electron')}`], {
  env: { HOME: home, PATH: '/usr/bin:/bin', TMPDIR: process.env.TMPDIR },
  stdio: 'inherit',
});
let code = 1;
try {
  let browser;
  for (let i = 0; !browser && i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    browser = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => undefined);
  }
  assert.ok(browser, 'the app did not start');
  const pages = () => browser.contexts().flatMap((c) => c.pages());
  const find = async (name) => {
    for (let i = 0; i < 60; i++) {
      const p = pages().find((x) => x.url().endsWith(name));
      if (p) return p;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`${name} is not open`);
  };
  const window = await find('app.html');
  const state = () => window.evaluate(() => window.saymd.call('getState'));
  const shots = process.env.SAYMD_SHOTS;
  if (shots) mkdirSync(shots, { recursive: true });
  const shot = (name) => shots && window.screenshot({ path: join(shots, `${name}.png`) }).catch(() => undefined);
  await window.getByText('and speak.').waitFor();
  await shot('mac-empty');

  const model = process.env.SAYMD_TEST_MODEL ?? 'whisper-large-v3-turbo';
  await window.evaluate((m) => window.saymd.call('setLocalModel', m), model);
  await window.evaluate((m) => window.saymd.call('downloadModel', m), model);
  let s;
  for (const end = Date.now() + 10 * 60_000; Date.now() < end; ) {
    await new Promise((r) => setTimeout(r, 2000));
    s = await state();
    if (s.ready) break;
    if (s.download?.error) throw new Error(s.download.error);
  }
  assert.ok(s.ready, 'the model did not download');
  console.log('model ready:', model);

  const problems = s.shortcutProblems;
  console.log('shortcut problems:', JSON.stringify(problems));

  const speak = async (voice, text, file, expected) => {
    execFileSync('/usr/bin/say', [...(voice ? ['-v', voice] : []), '-o', join(home, file), text]);
    const before = (await state()).history.length;
    const started = Date.now();
    await window.evaluate((p) => window.saymd.call('processFile', p), join(home, file));
    let last;
    for (const end = Date.now() + 5 * 60_000; Date.now() < end; ) {
      last = await state();
      if (last.history.length > before || last.hud.phase === 'error') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.notEqual(last.hud.phase, 'error', `${last.hud.message} ${last.hud.detail}`);
    const item = last.history[0];
    console.log(`${file}: ${item.durationSeconds.toFixed(1)} s of audio in ${((Date.now() - started) / 1000).toFixed(1)} s, language ${item.language}: ${item.raw}`);
    assert.match(item.raw, expected);
    return item;
  };
  // First run loads the model; the second one shows the warm time.
  await speak('', 'Add a dark mode toggle to the settings page, and remember the choice between visits.', 'en.aiff', /dark mode/i);
  await speak('', 'Users should be able to export their orders as a spreadsheet. Keep the old endpoint for now.', 'en2.aiff', /export/i);
  if (execFileSync('/usr/bin/say', ['-v', '?'], { encoding: 'utf8' }).includes('hu_HU')) {
    const hu = await speak('Tünde', 'Adj hozzá egy sötét mód kapcsolót a beállítások oldalhoz, és jegyezd meg a választást.', 'hu.aiff', /sötét/i);
    assert.equal(hu.language, 'hu');
  }
  // The recorder shows over another app without taking the keyboard from it.
  const front = () => JSON.parse(execFileSync(join(appPath, 'Contents/Resources/saymd-helper'), ['frontmost'], { encoding: 'utf8' })).name;
  execFileSync('/usr/bin/open', ['-a', 'TextEdit']);
  for (let i = 0; i < 40 && front() !== 'TextEdit'; i++) await new Promise((r) => setTimeout(r, 500));
  assert.equal(front(), 'TextEdit');
  await window.evaluate(() => window.saymd.call('processFile', '/nope.txt'));
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal((await state()).hud.phase, 'error');
  assert.equal(front(), 'TextEdit', 'the recorder took focus');
  console.log('focus stays in the other app: ok');

  const file = readFileSync(join(repo, '.ai/prompt.md'), 'utf8');
  assert.match(file, /^---\nsaymd: draft/);
  await shot('mac-result');
  code = 0;
  console.log('packaged app: ok');
} catch (err) {
  console.error(err);
} finally {
  child.kill();
}
process.exit(code);
