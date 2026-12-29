import { join } from 'node:path';
import { app, BrowserWindow, screen, shell } from 'electron';

export const ORIGIN = 'saymd-app://app';
const preload = join(__dirname, 'preload.cjs');
const webPreferences = { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: true };

/** No window ever leaves the app's own pages or opens a new one. */
function lockDown(win: BrowserWindow): void {
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

let main: BrowserWindow | undefined;
let quitting = false;
app.on('before-quit', () => (quitting = true));

export function mainWindow(): BrowserWindow | undefined {
  return main && !main.isDestroyed() ? main : undefined;
}

export function showMain(): BrowserWindow {
  let win = mainWindow();
  if (!win) {
    win = new BrowserWindow({
      width: 1020,
      height: 700,
      minWidth: 760,
      minHeight: 520,
      title: 'saymd',
      show: false,
      backgroundColor: '#f7f7f5',
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
      trafficLightPosition: { x: 18, y: 18 },
      webPreferences,
    });
    main = win;
    lockDown(win);
    // Closing hides it: saymd keeps running in the menu bar.
    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault();
      win!.hide();
    });
    win.on('hide', () => app.dock?.hide());
    win.on('show', () => void app.dock?.show());
    win.once('ready-to-show', () => {
      win!.show();
      app.focus({ steal: true });
      win!.focus();
    });
    void win.loadURL(`${ORIGIN}/app.html`);
    return win;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  app.focus({ steal: true });
  win.focus();
  return win;
}

const HUD = { width: 520, height: 150 };
let hud: BrowserWindow | undefined;

/** The floating panel. It also owns the microphone, so it exists for as long as the app runs. */
export function createHud(): BrowserWindow {
  hud = new BrowserWindow({
    ...HUD,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    // Never takes focus from the app the user is in.
    focusable: false,
    acceptFirstMouse: true,
    ...(process.platform === 'darwin' ? { type: 'panel' as const } : {}),
    webPreferences: { ...webPreferences, backgroundThrottling: false },
  });
  hud.setAlwaysOnTop(true, 'screen-saver');
  hud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  lockDown(hud);
  void hud.loadURL(`${ORIGIN}/hud.html`);
  return hud;
}

export function hudWindow(): BrowserWindow | undefined {
  return hud && !hud.isDestroyed() ? hud : undefined;
}

export function showHud(): void {
  const win = hudWindow();
  if (!win || win.isVisible()) return;
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  win.setBounds({ ...HUD, x: Math.round(workArea.x + (workArea.width - HUD.width) / 2), y: workArea.y + workArea.height - HUD.height - 16 });
  win.showInactive();
}

export function hideHud(): void {
  hudWindow()?.hide();
}

export function broadcast(channel: string, payload: unknown): void {
  for (const win of [mainWindow(), hudWindow()]) if (win && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
}

export function openExternal(url: string): void {
  if (/^(https:|mailto:|x-apple\.systempreferences:)/.test(url)) void shell.openExternal(url);
}
