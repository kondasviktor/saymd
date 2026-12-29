import { readFile } from 'node:fs/promises';
import { basename, extname, join, normalize } from 'node:path';
import { app, ipcMain, Menu, nativeImage, protocol, session, Tray, type MenuItemConstructorOptions } from 'electron';

import { calls, type CallName, type CaptureEvent } from '../shared/ipc.js';
import { Controller } from './controller.js';
import { allActions } from './store.js';
import { createHud, hudWindow, mainWindow, ORIGIN, showMain } from './windows.js';

if (!app.requestSingleInstanceLock()) app.quit();
protocol.registerSchemesAsPrivileged([{ scheme: 'saymd-app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; worker-src 'self'; base-uri 'none'; form-action 'none'";

const controller = new Controller();
let tray: Tray | undefined;

function icon(name: string) {
  const image = nativeImage.createFromPath(join(__dirname, 'tray', `${name}Template.png`));
  image.setTemplateImage(true);
  return image;
}

function trayMenu(): Menu {
  const { settings, hud, history } = controller;
  const accelerator = (id: string) => settings.shortcuts[id] ?? undefined;
  const recording = hud.phase === 'recording' || hud.phase === 'starting';
  const items: MenuItemConstructorOptions[] = [
    recording
      ? { label: 'Stop recording', accelerator: accelerator('record'), registerAccelerator: false, click: () => controller.stopRecording() }
      : { label: 'Start recording', accelerator: accelerator('record'), registerAccelerator: false, enabled: !controller.busy, click: () => void controller.toggleRecording(null) },
    {
      label: 'Record as',
      enabled: !controller.busy,
      submenu: allActions(settings).map((a) => ({
        label: a.name,
        accelerator: accelerator(`action:${a.id}`),
        registerAccelerator: false,
        click: () => void controller.toggleRecording(a.id),
      })),
    },
    { type: 'separator' },
    {
      label: settings.currentRepo ? `Repo: ${basename(settings.currentRepo)}` : 'No repo (saving to ~/saymd)',
      submenu: [
        ...settings.repos.map((r): MenuItemConstructorOptions => ({ label: basename(r), type: 'radio', checked: r === settings.currentRepo, click: () => controller.setRepo(r) })),
        { label: 'No repo (~/saymd)', type: 'radio', checked: !settings.currentRepo, click: () => controller.setRepo(null) },
        { type: 'separator' },
        { label: 'Add a repo…', click: () => void controller.call('addRepo', []) },
      ],
    },
    ...(history.length
      ? [
          { type: 'separator' } as MenuItemConstructorOptions,
          { label: 'Recent (click to copy)', enabled: false },
          ...history.slice(0, 5).map((h): MenuItemConstructorOptions => ({ label: h.title.slice(0, 56), click: () => void controller.call('copyItem', [h.id]) })),
        ]
      : []),
    { type: 'separator' },
    { label: 'Open saymd', click: () => controller.show('library') },
    { label: 'Settings…', click: () => controller.show('settings') },
    { type: 'separator' },
    { label: 'Quit saymd', role: 'quit' },
  ];
  return Menu.buildFromTemplate(items);
}

function appMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'saymd',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'CommandOrControl+,', click: () => controller.show('settings') },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'New recording', accelerator: 'CommandOrControl+N', click: () => void controller.toggleRecording(null) },
        { label: 'Add a repo…', click: () => void controller.call('addRepo', []) },
        { type: 'separator' },
        { role: 'close' },
      ],
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
  ]);
}

app.on('second-instance', () => showMain());
app.on('activate', () => showMain());
app.on('window-all-closed', () => undefined);
app.on('will-quit', () => void controller.quit());

void app.whenReady().then(async () => {
  const pages = join(__dirname, 'renderer');
  protocol.handle('saymd-app', async (request) => {
    const url = new URL(request.url);
    const file = normalize(join(pages, decodeURIComponent(url.pathname)));
    if (url.host !== 'app' || !file.startsWith(pages)) return new Response('Not found', { status: 404 });
    try {
      return new Response(new Uint8Array(await readFile(file)), {
        headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Security-Policy': CSP },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  // Only the floating panel may use the microphone. Nothing gets any other permission.
  const fromHud = (contents: Electron.WebContents | null) => Boolean(contents && contents === hudWindow()?.webContents);
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(permission === 'media' && fromHud(contents)));
  session.defaultSession.setPermissionCheckHandler((contents, permission) => permission === 'media' && fromHud(contents));

  ipcMain.handle('call', async (event, name: CallName, args: unknown) => {
    if (!event.senderFrame?.url.startsWith(`${ORIGIN}/`) || !Object.hasOwn(calls, name)) throw new Error('Not allowed.');
    const parsed = calls[name].safeParse(args);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Invalid input.');
    return controller.call(name, parsed.data as never);
  });
  ipcMain.on('capture', (event, message: CaptureEvent) => {
    if (fromHud(event.sender)) controller.onCapture(message);
  });

  await controller.init();
  Menu.setApplicationMenu(appMenu());
  createHud();

  tray = new Tray(icon('idle'));
  tray.setToolTip('saymd');
  let shown = '';
  controller.onChange = () => {
    const state = controller.hud.phase === 'recording' ? 'recording' : 'idle';
    if (state !== shown) tray!.setImage(icon(state));
    shown = state;
    tray!.setContextMenu(trayMenu());
  };
  controller.changed();

  // Opened at login: stay in the menu bar. Otherwise show the window, so a first launch is never invisible.
  const atLogin = process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin;
  if (!atLogin || !controller.settings.onboarded) showMain();
  // Permissions and folders change outside the app.
  app.on('browser-window-focus', () => mainWindow() && controller.changed());
});

