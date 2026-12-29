import type { Api } from '../preload/index.js';

declare global {
  interface Window {
    saymd: Api;
  }
}

export const saymd = window.saymd;

const KEYS: Record<string, string> = { Control: '⌃', Alt: '⌥', Shift: '⇧', Command: '⌘', Super: '⌘', CommandOrControl: '⌘', Space: 'Space', Return: '↩' };

/** `Control+Alt+R` → `⌃⌥R`, as macOS writes it. */
export function keys(accelerator: string | null | undefined): string {
  return accelerator ? accelerator.split('+').map((k) => KEYS[k] ?? k).join('') : '';
}
