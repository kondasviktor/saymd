import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { SAYMD_DIR } from '../../../cli/src/config.js';
import { customAction } from '../shared/ipc.js';
import { BUILTIN_ACTIONS, COMMANDS, FREE_CUSTOM_ACTIONS, type Action, type HistoryItem, type Settings } from '../shared/types.js';

/** App settings live beside the CLI's in ~/.saymd. Keys, provider and models stay in the CLI's config.json. */
export const APP_FILE = join(SAYMD_DIR, 'app.json');
export const ACTIONS_FILE = join(SAYMD_DIR, 'actions.json');
export const HISTORY_FILE = join(SAYMD_DIR, 'history.json');
export const HISTORY_LIMIT = 100;

export function defaultSettings(): Settings {
  return {
    onboarded: false,
    repos: [],
    currentRepo: null,
    shortcuts: Object.fromEntries(COMMANDS.map((c) => [c.id, c.default])),
    lang: 'auto',
    save: true,
    copy: true,
    paste: false,
    pasteStyle: 'auto',
    launchAtLogin: false,
    lastActionId: 'spec',
    customActions: [],
  };
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return undefined;
  }
}

/** Write through a temporary file, so a crash or a second process never leaves half a file. */
export async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  await rename(tmp, path);
}

export function isFolder(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Merge what is on disk over the defaults, dropping anything with the wrong type. */
export function mergeSettings(saved: unknown, actions: unknown): Settings {
  const base = defaultSettings();
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  for (const key of ['onboarded', 'save', 'copy', 'paste', 'launchAtLogin'] as const) if (typeof s[key] === 'boolean') base[key] = s[key];
  if (typeof s.lang === 'string' && /^(auto|[a-z]{2,3})$/.test(s.lang)) base.lang = s.lang;
  if (s.pasteStyle === 'text' || s.pasteStyle === 'reference') base.pasteStyle = s.pasteStyle;
  if (Array.isArray(s.repos)) base.repos = s.repos.filter((r): r is string => typeof r === 'string');
  if (typeof s.currentRepo === 'string' && base.repos.includes(s.currentRepo)) base.currentRepo = s.currentRepo;
  if (s.shortcuts && typeof s.shortcuts === 'object') {
    for (const [id, value] of Object.entries(s.shortcuts)) if (value === null || typeof value === 'string') base.shortcuts[id] = value;
  }
  const list = Array.isArray(actions) ? actions : [];
  base.customActions = list
    .map((a) => customAction.safeParse(a))
    .flatMap((r) => (r.success ? [{ ...r.data, builtin: false }] : []))
    .slice(0, FREE_CUSTOM_ACTIONS);
  const known = new Set([...BUILTIN_ACTIONS, ...base.customActions].map((a) => a.id));
  if (typeof s.lastActionId === 'string' && known.has(s.lastActionId)) base.lastActionId = s.lastActionId;
  for (const id of Object.keys(base.shortcuts)) {
    if (id.startsWith('action:') && !known.has(id.slice(7))) delete base.shortcuts[id];
  }
  return base;
}

export async function loadSettings(): Promise<Settings> {
  return mergeSettings(await readJson(APP_FILE), await readJson(ACTIONS_FILE));
}

export async function saveSettings(settings: Settings): Promise<void> {
  const { customActions, ...rest } = settings;
  await writeJson(APP_FILE, rest);
  await writeJson(ACTIONS_FILE, customActions.map(({ builtin: _builtin, ...a }) => a));
}

export function allActions(settings: Settings): Action[] {
  return [...BUILTIN_ACTIONS, ...settings.customActions];
}

export async function loadHistory(): Promise<HistoryItem[]> {
  const list = await readJson(HISTORY_FILE);
  return Array.isArray(list) ? (list as HistoryItem[]).filter((h) => h && typeof h.id === 'string' && typeof h.markdown === 'string').slice(0, HISTORY_LIMIT) : [];
}

export async function saveHistory(items: HistoryItem[]): Promise<void> {
  await writeJson(HISTORY_FILE, items.slice(0, HISTORY_LIMIT));
}
