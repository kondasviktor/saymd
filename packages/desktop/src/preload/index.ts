import { contextBridge, ipcRenderer, webUtils } from 'electron';

import type { CallArgs, CallName, CaptureCommand, CaptureEvent } from '../shared/ipc.js';
import type { AppState, Hud, View } from '../shared/types.js';

function on<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: unknown, payload: T) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => void ipcRenderer.removeListener(channel, wrapped);
}

const api = {
  /** Every argument is validated again in the main process. */
  call: <K extends CallName>(name: K, ...args: CallArgs<K>): Promise<unknown> => ipcRenderer.invoke('call', name, args),
  onState: (f: (s: AppState) => void) => on('state', f),
  onHud: (f: (h: Hud) => void) => on('hud', f),
  onNavigate: (f: (to: { view: View; section: string }) => void) => on('navigate', f),
  onCapture: (f: (c: CaptureCommand) => void) => on('capture', f),
  capture: (event: CaptureEvent) => ipcRenderer.send('capture', event),
  pathOf: (file: File) => webUtils.getPathForFile(file),
};

export type Api = typeof api;
contextBridge.exposeInMainWorld('saymd', api);
