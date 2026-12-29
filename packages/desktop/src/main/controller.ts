import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { arch, release } from 'node:os';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { app, clipboard, dialog, globalShortcut, shell, systemPreferences } from 'electron';
import { hasCompilerKey, isDraft, listProviders, STT_ONLY_PROVIDERS } from '@saymd/core';

import {
  compilerBase,
  configKeyField,
  isCliSttProvider,
  isSttProviderId,
  loadConfig,
  providerKeys,
  SAYMD_DIR,
  saveConfig,
} from '../../../cli/src/config.js';
import { ENGINE, getLocalModel } from '../../../cli/src/local/manifest.js';
import { resolveLocalModel } from '../../../cli/src/local/models.js';
import type { CallArgs, CallName, CaptureCommand, CaptureEvent } from '../shared/ipc.js';
import {
  COMMANDS,
  FREE_CUSTOM_ACTIONS,
  FREE_MAX_SECONDS,
  IDLE_HUD,
  PRICING_URL,
  type Action,
  type AppState,
  type HistoryItem,
  type Hud,
  type Permission,
  type Settings,
  type View,
} from '../shared/types.js';
import { pasteText, saveAsNote, saveToRepo, shortPath, undoSave, type Saved } from './deliver.js';
import { listModels, ModelDownloader } from './downloads.js';
import { canPaste, frontmostApp, sendPaste, type FrontApp } from './frontmost.js';
import { currentSetup, runTake, type Take } from './pipeline.js';
import { allActions, defaultSettings, HISTORY_LIMIT, isFolder, loadHistory, loadSettings, saveHistory, saveSettings } from './store.js';
import { stopWorker, TakeError } from './transcribe.js';
import { peakOf, SAMPLE_RATE, secondsOf, wavFile } from './wav.js';
import { broadcast, hideHud, hudWindow, mainWindow, openExternal, showHud, showMain } from './windows.js';

const execFileAsync = promisify(execFile);
/** Recordings live here only until they are transcribed. Emptied at every start, in case the app was killed. */
const AUDIO_DIR = join(SAYMD_DIR, 'recordings');
const BUSY: Hud['phase'][] = ['starting', 'recording', 'transcribing', 'structuring'];
const LINKS = {
  site: 'https://saymd.app/?utm_source=mac&utm_medium=app',
  vcl: 'https://www.vibecoderslife.com/',
  support: 'mailto:support@saymd.app',
  github: 'https://github.com/kondasviktor/saymd',
};

/** Everything the app does. Windows, menu bar and shortcuts only call into this. */
export class Controller {
  settings: Settings = defaultSettings();
  history: HistoryItem[] = [];
  hud: Hud = { ...IDLE_HUD };
  shortcutProblems: Record<string, string> = {};
  /** Menu bar redraw. */
  onChange: () => void = () => undefined;

  private readonly downloads = new ModelDownloader((throttled) => this.changed(throttled));
  private chunks: Buffer[] = [];
  private bytes = 0;
  private action: Action | undefined;
  private front: FrontApp | undefined;
  private stopReason: 'user' | 'limit' | 'cancel' = 'user';
  private failedTake: { take: Take; dir: string; action: Action; hitLimit: boolean } | undefined;
  private lastSave: { saved: Saved; text: string; itemId: string } | undefined;
  private processing: AbortController | undefined;
  private hideTimer: NodeJS.Timeout | undefined;
  private startTimer: NodeJS.Timeout | undefined;
  private pushTimer: NodeJS.Timeout | undefined;
  private shortcutsPaused = false;

  async init(): Promise<void> {
    await rm(AUDIO_DIR, { recursive: true, force: true });
    await mkdir(AUDIO_DIR, { recursive: true, mode: 0o700 });
    this.settings = await loadSettings();
    if (this.settings.currentRepo && !isFolder(this.settings.currentRepo)) this.settings.currentRepo = null;
    this.history = await loadHistory();
    this.registerShortcuts();
  }

  // ---- state ----------------------------------------------------------------------------------------------------

  async state(): Promise<AppState> {
    const config = await loadConfig();
    const setup = await currentSetup();
    const keys = providerKeys(config);
    return {
      version: app.getVersion(),
      platform: process.platform,
      settings: this.settings,
      hud: this.hud,
      history: this.history,
      models: await listModels(),
      localModel: this.localModelId(config),
      download: this.downloads.current ? { ...this.downloads.current } : null,
      providers: listProviders().map((p) => ({
        id: p.id,
        name: p.displayName,
        hasKey: Boolean(keys[p.id]),
        writesSpecs: !(STT_ONLY_PROVIDERS as readonly string[]).includes(p.id),
      })),
      provider: config.provider ?? 'auto',
      activeProvider: setup.provider,
      structure: config.structure ?? 'auto',
      activeStructure: setup.structure,
      microphone: this.microphone(),
      accessibility: process.platform === 'darwin' ? (canPaste() ? 'granted' : 'denied') : 'unknown',
      shortcutProblems: this.shortcutProblems,
      ready: setup.ready,
    };
  }

  private localModelId(config: Awaited<ReturnType<typeof loadConfig>>): string {
    try {
      return resolveLocalModel(config).id;
    } catch {
      return resolveLocalModel({}).id;
    }
  }

  private microphone(): Permission {
    if (process.platform !== 'darwin') return 'granted';
    const s = systemPreferences.getMediaAccessStatus('microphone');
    return s === 'granted' ? 'granted' : s === 'denied' || s === 'restricted' ? 'denied' : 'unknown';
  }

  changed(throttled = false): void {
    if (throttled && this.pushTimer) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = undefined;
      void this.state().then((s) => broadcast('state', s));
    }, throttled ? 200 : 0);
    this.onChange();
  }

  private setHud(patch: Partial<Hud>, hideAfter?: number): void {
    clearTimeout(this.hideTimer);
    this.hud = { ...this.hud, ...patch };
    if (this.hud.phase === 'idle') hideHud();
    else showHud();
    if (hideAfter) this.hideTimer = setTimeout(() => this.setHud({ ...IDLE_HUD }), hideAfter);
    broadcast('hud', this.hud);
    this.changed();
  }

  private note(message: string, detail = ''): void {
    if (this.busy) return;
    this.setHud({ ...IDLE_HUD, phase: 'notice', message, detail }, 2600);
  }

  get busy(): boolean {
    return BUSY.includes(this.hud.phase);
  }

  private repoName(): string | null {
    return this.settings.currentRepo ? basename(this.settings.currentRepo) : null;
  }

  // ---- recording ------------------------------------------------------------------------------------------------

  async toggleRecording(actionId: string | null): Promise<void> {
    if (this.hud.phase === 'recording') return this.stopRecording();
    if (this.busy) return;
    const actions = allActions(this.settings);
    const action = actions.find((a) => a.id === (actionId ?? this.settings.lastActionId)) ?? actions[0];

    if (!(await currentSetup()).ready) {
      this.note('Download the speech model first', 'saymd opened the page for it.');
      this.show('settings', 'models');
      return;
    }
    if (this.busy) return;
    await this.dropFailedTake();
    this.action = action;
    this.chunks = [];
    this.bytes = 0;
    this.stopReason = 'user';
    this.lastSave = undefined;
    this.setHud({ ...IDLE_HUD, phase: 'starting', actionName: action.name, repoName: this.repoName() });
    this.front = await frontmostApp();

    // The automated tests bring their own fake microphone, which macOS knows nothing about.
    const fakeMic = !app.isPackaged && app.commandLine.hasSwitch('use-fake-device-for-media-stream');
    if (process.platform === 'darwin' && !fakeMic && this.microphone() !== 'granted' && !(await systemPreferences.askForMediaAccess('microphone'))) {
      this.fail(new TakeError('OTHER', 'saymd can’t use the microphone.', 'Allow it in System Settings › Privacy & Security › Microphone.'));
      return;
    }
    if (this.hud.phase !== 'starting') return; // cancelled while macOS was asking
    if (action.id !== this.settings.lastActionId) {
      this.settings.lastActionId = action.id;
      void saveSettings(this.settings);
    }
    this.capture({ type: 'start', maxSeconds: FREE_MAX_SECONDS });
    this.startTimer = setTimeout(() => {
      if (this.hud.phase !== 'starting') return;
      this.capture({ type: 'cancel' });
      this.fail(new TakeError('OTHER', 'The microphone did not start.', 'Check that it is connected, then try again.'));
    }, 8000);
  }

  private capture(command: CaptureCommand): void {
    hudWindow()?.webContents.send('capture', command);
  }

  stopRecording(): void {
    if (this.hud.phase === 'starting') return this.cancel();
    if (this.hud.phase !== 'recording') return;
    this.stopReason = 'user';
    this.capture({ type: 'stop' });
  }

  cancel(): void {
    if (this.hud.phase === 'starting' || this.hud.phase === 'recording') {
      this.stopReason = 'cancel';
      this.capture({ type: 'cancel' });
      clearTimeout(this.startTimer);
      this.chunks = [];
      this.registerCancel(false);
      this.setHud({ ...IDLE_HUD });
      this.note('Recording cancelled');
    } else if (this.processing) {
      this.processing.abort();
    }
  }

  onCapture(event: CaptureEvent): void {
    const phase = this.hud.phase;
    if (event.type === 'started' && phase === 'starting') {
      clearTimeout(this.startTimer);
      this.registerCancel(true);
      this.setHud({ phase: 'recording', startedAt: Date.now() });
    } else if (event.type === 'chunk' && phase === 'recording') {
      const room = FREE_MAX_SECONDS * SAMPLE_RATE * 2 - this.bytes;
      if (room <= 0) return;
      const chunk = Buffer.from(event.samples.slice(0, Math.min(event.samples.byteLength, room)));
      this.chunks.push(chunk);
      this.bytes += chunk.length;
      if (chunk.length === room) {
        this.stopReason = 'limit';
        this.capture({ type: 'stop' });
      }
    } else if (event.type === 'failed' && (phase === 'starting' || phase === 'recording')) {
      clearTimeout(this.startTimer);
      this.registerCancel(false);
      const none = event.name === 'NotFoundError';
      this.fail(
        new TakeError(
          'OTHER',
          none ? 'No microphone found.' : 'saymd can’t use the microphone.',
          none ? 'Connect one, then try again.' : event.message.slice(0, 160)
        )
      );
    } else if (event.type === 'ended' && phase === 'recording') {
      this.registerCancel(false);
      const chunks = this.chunks;
      const seconds = secondsOf(this.bytes);
      this.chunks = [];
      if (seconds < 0.5) return this.fail(new TakeError('NO_SPEECH', 'That was too short.', 'Press the shortcut, speak, then press it again.'));
      if (peakOf(chunks) < 0.002) {
        return this.fail(new TakeError('NO_SPEECH', 'The microphone is silent.', 'Check that it is not muted and that the right one is selected in System Settings.'));
      }
      void this.processAudio(chunks, seconds, this.action!, this.stopReason === 'limit');
    }
  }

  private async processAudio(chunks: Buffer[], seconds: number, action: Action, hitLimit: boolean): Promise<void> {
    const dir = await mkdtemp(join(AUDIO_DIR, 'take-'));
    const wavPath = join(dir, 'recording.wav');
    await writeFile(wavPath, wavFile(chunks), { mode: 0o600 });
    await this.process({ wavPath, seconds }, dir, action, hitLimit);
  }

  private async process(take: Take, dir: string, action: Action, hitLimit: boolean): Promise<void> {
    const abort = new AbortController();
    this.processing = abort;
    this.setHud({ ...IDLE_HUD, phase: 'transcribing', actionName: action.name, repoName: this.repoName(), hitLimit });
    try {
      const result = await runTake(
        take,
        action,
        this.settings.lang,
        (phase, detail) => this.setHud({ phase, detail }),
        abort.signal
      );
      await rm(dir, { recursive: true, force: true });
      const item: HistoryItem = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        title: result.title,
        actionName: action.name,
        template: action.template,
        repo: this.settings.currentRepo,
        file: null,
        markdown: result.markdown,
        raw: result.raw,
        draft: result.draft,
        provider: result.provider,
        sttModel: result.sttModel,
        language: result.language,
        durationSeconds: take.seconds,
        costUsd: result.costUsd,
      };
      await this.deliver(item, action.output, hitLimit, result.notice);
    } catch (err) {
      const e = err instanceof TakeError ? err : new TakeError('OTHER', 'Something went wrong.', (err as Error).message.slice(0, 200));
      if (e.code === 'CANCELLED') {
        await rm(dir, { recursive: true, force: true });
        this.setHud({ ...IDLE_HUD });
        this.note('Cancelled');
        return;
      }
      // Keep the audio for Retry, except when there was nothing in it.
      if (e.code === 'NO_SPEECH') await rm(dir, { recursive: true, force: true });
      else this.failedTake = { take, dir, action, hitLimit };
      this.fail(e);
    } finally {
      if (this.processing === abort) this.processing = undefined;
    }
  }

  private fail(e: TakeError): void {
    this.setHud({ phase: 'error', message: e.message, detail: e.detail, startedAt: null, canRetry: Boolean(this.failedTake), canUndo: false }, this.failedTake ? undefined : 9000);
  }

  async retry(): Promise<void> {
    const f = this.failedTake;
    if (!f || this.busy) return;
    this.failedTake = undefined;
    await this.process(f.take, f.dir, f.action, f.hitLimit);
  }

  private async dropFailedTake(): Promise<void> {
    const f = this.failedTake;
    this.failedTake = undefined;
    if (f) await rm(f.dir, { recursive: true, force: true });
  }

  /** Save, copy, then paste: whatever fails later, the text is already safe. */
  private async deliver(item: HistoryItem, output: string, hitLimit: boolean, notice: string): Promise<void> {
    const done: string[] = [];
    const problems: string[] = notice ? [notice] : [];
    if (this.settings.save) {
      try {
        const saved = item.repo ? await saveToRepo(item.repo, output, item.markdown) : await saveAsNote(item.title, item.markdown);
        item.file = saved.file;
        this.lastSave = { saved, text: item.markdown, itemId: item.id };
        done.push(`Saved to ${shortPath(saved.file, item.repo)}`);
      } catch (err) {
        problems.push(`Could not save the file (${(err as NodeJS.ErrnoException).code ?? (err as Error).message}).`);
      }
    }
    this.history = [item, ...this.history].slice(0, HISTORY_LIMIT);
    await saveHistory(this.history);

    const paste = this.settings.paste && (await this.pasteItem(item, this.front));
    if (paste) done.push(`Pasted into ${this.front!.name}`);
    else if (this.settings.copy || this.settings.paste) {
      await clipboard.writeText(item.markdown);
      done.push(this.settings.paste ? 'Copied. Press ⌘V to paste' : 'Copied');
    }
    this.setHud(
      {
        phase: 'done',
        message: done[0] ?? 'Ready in saymd',
        detail: [...done.slice(1), ...problems].join(' · '),
        startedAt: null,
        hitLimit,
        canUndo: Boolean(this.lastSave),
        canRetry: false,
        itemId: item.id,
      },
      hitLimit || problems.length ? 14_000 : 7000
    );
  }

  /** Paste into `front`, leaving the full text on the clipboard afterwards. */
  private async pasteItem(item: HistoryItem, front: FrontApp | undefined): Promise<boolean> {
    if (!front || !canPaste()) return false;
    const text = pasteText({ style: this.settings.pasteStyle, bundleId: front.bundleId, markdown: item.markdown, file: item.file, repo: item.repo });
    if (text === null) return false;
    await clipboard.writeText(text);
    const ok = await sendPaste(front);
    // Give a slow app time to read the clipboard before the full text replaces the one-line link.
    if (text !== item.markdown) {
      setTimeout(async () => {
        if ((await clipboard.readText()) === text) await clipboard.writeText(item.markdown);
      }, 1200);
    }
    return ok;
  }

  // ---- files ----------------------------------------------------------------------------------------------------

  /** Samples the window already decoded to 16 kHz mono. */
  async processSamples(samples: ArrayBuffer, name: string): Promise<void> {
    if (this.busy) return;
    const buffer = Buffer.from(samples);
    const seconds = secondsOf(buffer.length);
    if (!(await currentSetup()).ready) return void this.toggleRecording(null);
    if (seconds > FREE_MAX_SECONDS + 0.5) {
      this.setHud(
        { ...IDLE_HUD, phase: 'error', message: `${name.slice(0, 60)} is ${formatLength(seconds)} long`, detail: 'Free handles files up to 60 seconds. Pro goes up to 20 minutes.', hitLimit: true },
        12_000
      );
      return;
    }
    if (seconds < 0.5) return this.fail(new TakeError('NO_SPEECH', 'That file has no audio.', ''));
    await this.dropFailedTake();
    this.front = undefined;
    const actions = allActions(this.settings);
    await this.processAudio([buffer], seconds, actions.find((a) => a.id === this.settings.lastActionId) ?? actions[0], false);
  }

  /** Formats Chromium can't decode (aiff, caf): macOS converts them. */
  async processFile(path: string): Promise<void> {
    if (this.busy) return;
    const bad = () => this.fail(new TakeError('OTHER', 'saymd can’t read that file.', 'Use mp3, m4a, wav, ogg, flac, webm, aiff, caf, mp4 or mov.'));
    if (process.platform !== 'darwin' || !/^\.(aiff?|aifc|caf|m4a|mp4|mov|mp3|wav|flac|aac)$/i.test(extname(path))) return bad();
    const info = await stat(path).catch(() => undefined);
    if (!info?.isFile() || info.size > 500_000_000) return bad();
    const dir = await mkdtemp(join(AUDIO_DIR, 'take-'));
    try {
      const out = join(dir, 'converted.wav');
      await execFileAsync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', path, out], { timeout: 60_000 });
      const wav = await readFile(out);
      const at = wav.indexOf('data', 12, 'ascii');
      if (at < 0) return bad();
      const data = wav.subarray(at + 8);
      await this.processSamples(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, basename(path));
    } catch {
      bad();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  // ---- shortcuts ------------------------------------------------------------------------------------------------

  private registerShortcuts(): void {
    globalShortcut.unregisterAll();
    this.shortcutProblems = {};
    if (this.shortcutsPaused) return;
    const seen = new Map<string, string>();
    for (const [id, accelerator] of Object.entries(this.settings.shortcuts)) {
      if (!accelerator) continue;
      if (seen.has(accelerator)) {
        this.shortcutProblems[id] = 'Used twice in saymd';
        continue;
      }
      seen.set(accelerator, id);
      if (id === 'cancel') continue; // only while recording
      this.register(id, accelerator);
    }
    if (this.hud.phase === 'recording') this.registerCancel(true);
  }

  private register(id: string, accelerator: string): void {
    try {
      if (!globalShortcut.register(accelerator, () => this.command(id))) this.shortcutProblems[id] = 'Already used by another app';
    } catch {
      this.shortcutProblems[id] = 'Not a valid shortcut';
    }
  }

  private registerCancel(on: boolean): void {
    const accelerator = this.settings.shortcuts.cancel;
    if (!accelerator || this.shortcutsPaused) return;
    if (on) this.register('cancel', accelerator);
    else globalShortcut.unregister(accelerator);
  }

  command(id: string): void {
    if (id === 'record') void this.toggleRecording(null);
    else if (id.startsWith('action:')) void this.toggleRecording(id.slice(7));
    else if (id === 'cancel') this.cancel();
    else if (id === 'paste-last') void this.pasteLast();
    else if (id === 'open-last') this.call('openItem', [null]);
    else if (id === 'switch-repo') this.nextRepo();
  }

  private async pasteLast(): Promise<void> {
    const item = this.history[0];
    if (!item) return this.note('Nothing to paste yet');
    const front = await frontmostApp();
    if (await this.pasteItem(item, front)) return;
    await clipboard.writeText(item.markdown);
    this.note('Copied. Press ⌘V to paste', item.title);
  }

  private nextRepo(): void {
    const { repos, currentRepo } = this.settings;
    if (!repos.length) return this.note('No repo added yet', 'Add one in saymd › Settings.');
    // The list ends with "no repo", which saves dated files in ~/saymd.
    const order: (string | null)[] = [...repos, null];
    this.setRepo(order[(order.indexOf(currentRepo) + 1) % order.length]);
    this.note(this.settings.currentRepo ? `Repo: ${this.repoName()}` : 'No repo: saving to ~/saymd');
  }

  setRepo(repo: string | null): void {
    this.settings.currentRepo = repo && this.settings.repos.includes(repo) ? repo : null;
    void saveSettings(this.settings);
    this.changed();
  }

  // ---- calls from the windows -------------------------------------------------------------------------------------

  show(view: View, section = ''): void {
    const existed = mainWindow();
    const win = showMain();
    const go = () => win.webContents.send('navigate', { view, section });
    if (existed) go();
    else win.webContents.once('did-finish-load', () => setTimeout(go, 50));
  }

  private item(id: string): HistoryItem | undefined {
    return this.history.find((h) => h.id === id);
  }

  async call<K extends CallName>(name: K, rawArgs: CallArgs<K>): Promise<unknown> {
    const args = rawArgs as unknown[];
    switch (name) {
      case 'getState':
        return this.state();
      case 'toggleRecording':
        return this.toggleRecording(args[0] as string | null);
      case 'stopRecording':
        return this.stopRecording();
      case 'cancelRecording':
        return this.cancel();
      case 'retry':
        return this.retry();
      case 'dismissHud':
        if (!this.busy) this.setHud({ ...IDLE_HUD });
        return this.busy ? undefined : this.dropFailedTake();
      case 'undoSave': {
        const last = this.lastSave;
        this.lastSave = undefined;
        if (!last) return;
        const ok = await undoSave(last.saved, last.text);
        const item = this.item(last.itemId);
        if (ok && item) item.file = null;
        await saveHistory(this.history);
        return this.note(ok ? (last.saved.previous === null ? 'File removed' : 'Previous file restored') : 'The file has changed since, so it was left alone', 'The result is still in saymd.');
      }
      case 'openItem': {
        const id = (args[0] as string | null) ?? this.history[0]?.id;
        return this.show('library', id ?? '');
      }
      case 'copyItem': {
        const item = this.item(args[0] as string);
        if (item) await clipboard.writeText(item.markdown);
        return Boolean(item);
      }
      case 'revealItem': {
        const item = this.item(args[0] as string);
        if (item?.file) shell.showItemInFolder(item.file);
        return;
      }
      case 'editItem': {
        const item = this.item(args[0] as string);
        if (!item) return { file: false };
        let file = false;
        // Update the saved file too, unless someone (or an agent) changed it meanwhile.
        if (item.file && (await readFile(item.file, 'utf8').catch(() => null)) === item.markdown) {
          await writeFile(item.file, args[1] as string, 'utf8');
          file = true;
        }
        item.markdown = args[1] as string;
        item.draft = isDraft(item.markdown);
        await saveHistory(this.history);
        this.changed();
        return { file };
      }
      case 'deleteItem':
        this.history = this.history.filter((h) => h.id !== args[0]);
        await saveHistory(this.history);
        return this.changed();
      case 'processSamples':
        return this.processSamples(args[0] as ArrayBuffer, args[1] as string);
      case 'processFile':
        return this.processFile(args[0] as string);
      case 'updateSettings':
        return this.updateSettings(args[0] as Partial<Settings>);
      case 'addRepo':
        return this.addRepo();
      case 'removeRepo':
        this.settings.repos = this.settings.repos.filter((r) => r !== args[0]);
        if (this.settings.currentRepo === args[0]) this.settings.currentRepo = null;
        await saveSettings(this.settings);
        return this.changed();
      case 'setShortcut':
        this.settings.shortcuts[args[0] as string] = args[1] as string | null;
        this.shortcutsPaused = false;
        this.registerShortcuts();
        await saveSettings(this.settings);
        return this.changed();
      case 'pauseShortcuts':
        this.shortcutsPaused = args[0] as boolean;
        return this.registerShortcuts();
      case 'saveAction': {
        const a = args[0] as Omit<Action, 'builtin'>;
        const others = this.settings.customActions.filter((c) => c.id !== a.id);
        if (others.length >= FREE_CUSTOM_ACTIONS) throw new Error('Free includes one custom action.');
        this.settings.customActions = [...others, { ...a, builtin: false }];
        this.settings.shortcuts[`action:${a.id}`] ??= null;
        await saveSettings(this.settings);
        return this.changed();
      }
      case 'deleteAction':
        this.settings.customActions = this.settings.customActions.filter((c) => c.id !== args[0]);
        delete this.settings.shortcuts[`action:${args[0]}`];
        if (this.settings.lastActionId === args[0]) this.settings.lastActionId = 'spec';
        this.registerShortcuts();
        await saveSettings(this.settings);
        return this.changed();
      case 'setProvider': {
        const config = await loadConfig();
        if (args[0] === 'auto') delete config.provider;
        else if (isCliSttProvider(args[0] as string)) config.provider = args[0] as never;
        await saveConfig(config);
        return this.changed();
      }
      case 'setStructure': {
        const config = await loadConfig();
        config.structure = args[0] as never;
        await saveConfig(config);
        return this.changed();
      }
      case 'setKey': {
        const id = args[0] as string;
        if (!isSttProviderId(id)) return;
        const config = await loadConfig();
        const field = configKeyField(id);
        if (args[1]) (config as Record<string, unknown>)[field] = args[1];
        else delete config[field];
        await saveConfig(config);
        return this.changed();
      }
      case 'setLocalModel': {
        const config = await loadConfig();
        if (!getLocalModel(args[0] as string)) return;
        config.models = { ...config.models, local: args[0] as string };
        await saveConfig(config);
        return this.changed();
      }
      case 'downloadModel':
        void this.downloads.start(args[0] as string);
        return;
      case 'cancelDownload':
        return this.downloads.cancel();
      case 'removeModel':
        stopWorker();
        await this.downloads.remove(args[0] as string);
        return this.changed();
      case 'askMicrophone':
        if (process.platform === 'darwin') await systemPreferences.askForMediaAccess('microphone');
        return this.changed();
      case 'askAccessibility':
        if (process.platform === 'darwin') systemPreferences.isTrustedAccessibilityClient(true);
        return this.changed();
      case 'openPrivacySettings':
        return openExternal(`x-apple.systempreferences:com.apple.preference.security?Privacy_${args[0] === 'microphone' ? 'Microphone' : 'Accessibility'}`);
      case 'openPricing':
        return openExternal(`${PRICING_URL}&utm_campaign=${args[0]}`);
      case 'openLink':
        return openExternal(LINKS[args[0] as keyof typeof LINKS]);
      case 'copyDiagnostics':
        return clipboard.writeText(await this.diagnostics());
      case 'diagnostics':
        return this.diagnostics();
    }
  }

  private async updateSettings(patch: Partial<Settings>): Promise<void> {
    const { currentRepo, ...rest } = patch;
    Object.assign(this.settings, rest);
    if (currentRepo !== undefined) this.settings.currentRepo = currentRepo && this.settings.repos.includes(currentRepo) ? currentRepo : null;
    if (patch.launchAtLogin !== undefined && app.isPackaged) app.setLoginItemSettings({ openAtLogin: patch.launchAtLogin });
    await saveSettings(this.settings);
    this.changed();
  }

  private async addRepo(): Promise<string | null> {
    const options = { title: 'Choose a repo', buttonLabel: 'Use this folder', properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[] };
    const win = mainWindow();
    const { filePaths } = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const repo = filePaths[0];
    if (!repo) return null;
    if (!this.settings.repos.includes(repo)) this.settings.repos.push(repo);
    this.settings.currentRepo = repo;
    await saveSettings(this.settings);
    this.changed();
    return repo;
  }

  /** A report the user can paste into a support email. No keys, no transcripts, no paths. */
  private async diagnostics(): Promise<string> {
    const s = await this.state();
    const config = await loadConfig();
    const yes = (b: boolean) => (b ? 'yes' : 'no');
    const problems = Object.entries(s.shortcutProblems).map(([id, why]) => `${id} (${why.toLowerCase()})`);
    return [
      `saymd for Mac ${s.version}`,
      `System: ${process.platform} ${process.getSystemVersion?.() ?? release()} ${arch()}`,
      `Electron ${process.versions.electron}, engine ${ENGINE.name}@${ENGINE.version}`,
      `Transcribes with: ${s.activeProvider}${s.activeProvider === 'local' ? ` (${s.localModel})` : ''}`,
      `Spec written by: ${s.activeStructure === 'llm' ? 'your API key' : 'your coding agent (draft)'}`,
      `Models installed: ${s.models.filter((m) => m.installed).map((m) => m.id).join(', ') || 'none'}`,
      `Keys saved for: ${s.providers.filter((p) => p.hasKey).map((p) => p.id).join(', ') || 'none'}`,
      `Can write specs with a key: ${yes(hasCompilerKey(compilerBase(s.activeProvider as never), providerKeys(config)))}`,
      `Microphone: ${s.microphone}. Accessibility: ${s.accessibility}`,
      `Repos added: ${s.settings.repos.length}. Repo selected: ${yes(Boolean(s.settings.currentRepo))}`,
      `Shortcut problems: ${problems.join(', ') || 'none'}`,
    ].join('\n');
  }

  async quit(): Promise<void> {
    globalShortcut.unregisterAll();
    stopWorker();
    await this.dropFailedTake();
  }
}

export function formatLength(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s} seconds` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} minutes`;
}

