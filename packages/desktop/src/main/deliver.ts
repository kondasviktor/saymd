import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';

import type { PasteStyle } from '../shared/types.js';

export const NOTES_DIR = join(homedir(), 'saymd');

export interface Saved {
  file: string;
  /** What was there before, for Undo. */
  previous: string | null;
}

async function readOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/** Same as the CLI: overwrite the file, keep the previous one beside it as `.bak`. */
export async function saveToRepo(repo: string, output: string, markdown: string): Promise<Saved> {
  // Never recreate a repo that was moved or deleted.
  if (!(await stat(repo).catch(() => undefined))?.isDirectory()) throw new Error('the repo folder is missing');
  const file = join(repo, output);
  await mkdir(dirname(file), { recursive: true });
  const previous = await readOrNull(file);
  if (previous !== null) await copyFile(file, `${file}.bak`);
  await writeFile(file, markdown, 'utf8');
  return { file, previous };
}

export function slug(title: string): string {
  const s = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return s || 'note';
}

/** With no repo: a new dated file in ~/saymd, never overwriting one. */
export async function saveAsNote(title: string, markdown: string, now = new Date(), dir = NOTES_DIR): Promise<Saved> {
  await mkdir(dir, { recursive: true });
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
  for (let n = 1; ; n++) {
    const file = join(dir, `${stamp}-${slug(title)}${n > 1 ? `-${n}` : ''}.md`);
    try {
      await writeFile(file, markdown, { encoding: 'utf8', flag: 'wx' });
      return { file, previous: null };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
}

/** Put the previous file back, unless someone changed the new one since. */
export async function undoSave(saved: Saved, written: string): Promise<boolean> {
  if ((await readOrNull(saved.file)) !== written) return false;
  if (saved.previous === null) await rm(saved.file, { force: true });
  else await writeFile(saved.file, saved.previous, 'utf8');
  return true;
}

/** Pasting several lines into a shell can run them, so terminals get one line that points at the file. */
const TERMINALS = new Set([
  'com.apple.Terminal',
  'com.googlecode.iterm2',
  'com.mitchellh.ghostty',
  'dev.warp.Warp-Stable',
  'dev.warp.Warp-Preview',
  'net.kovidgoyal.kitty',
  'org.alacritty',
  'io.alacritty',
  'com.github.wez.wezterm',
  'co.zeit.hyper',
  'org.tabby',
  'com.raphaelamorim.rio',
  'com.termius-dmg.mac',
]);

export function isTerminal(bundleId: string): boolean {
  return TERMINALS.has(bundleId);
}

/** What to paste into the app in front, or null when only copying is safe. */
export function pasteText(opts: { style: PasteStyle; bundleId: string; markdown: string; file: string | null; repo: string | null }): string | null {
  const inside = opts.file && opts.repo && !relative(opts.repo, opts.file).startsWith('..') ? relative(opts.repo, opts.file) : null;
  const path = inside ?? opts.file;
  const reference = path ? (/\s/.test(path) ? `@"${path}" ` : `@${path} `) : null;
  if (isTerminal(opts.bundleId)) return reference;
  if (opts.style === 'reference') return reference ?? opts.markdown;
  return opts.markdown;
}

export function shortPath(file: string, repo: string | null): string {
  if (repo) {
    const r = relative(repo, file);
    if (!r.startsWith('..')) return r;
  }
  return file.startsWith(homedir()) ? `~${file.slice(homedir().length)}` : basename(file);
}
