import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { SAYMD_DIR } from '../config.js';
import { ENGINE, enginePlatformPackage } from './manifest.js';

const execFileAsync = promisify(execFile);

/**
 * The engine lives in its own npm prefix, ~/.saymd/engine, so `saymd activate` (which npm-installs Pro into
 * ~/.saymd) never pulls in the engine's optional GPU builds (CUDA alone is ~280 MB on Linux).
 */
export const ENGINE_DIR = join(SAYMD_DIR, 'engine');

/** The subset of @fugood/whisper.node saymd uses. */
export interface WhisperEngine {
  initWhisper(options: { filePath: string; useGpu?: boolean }): Promise<WhisperContextLike>;
  toggleNativeLog?(enable: boolean): Promise<void> | void;
  addNativeLogListener?(listener: (level: string, text: string) => void): { remove(): void };
}

export interface WhisperContextLike {
  transcribeData(
    data: Int16Array | ArrayBuffer,
    options: { language?: string; maxThreads?: number; prompt?: string }
  ): { promise: Promise<{ result?: string; language?: string }> };
  release(): Promise<void> | void;
}

export function unsupportedPlatformMessage(): string {
  return `Local transcription isn't available on ${process.platform}-${process.arch}. Add a speech-to-text key instead: saymd setup`;
}

/** Installed engine version, or undefined. */
export async function installedEngineVersion(): Promise<string | undefined> {
  try {
    const pkg = JSON.parse(await readFile(join(ENGINE_DIR, 'node_modules', ...ENGINE.name.split('/'), 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : undefined;
  } catch {
    return undefined;
  }
}

export async function engineInstalled(): Promise<boolean> {
  if (process.env.SAYMD_LOCAL_ENGINE) return true;
  return (await installedEngineVersion()) === ENGINE.version && Boolean(await platformPackageVersion());
}

async function platformPackageVersion(): Promise<string | undefined> {
  const pkg = enginePlatformPackage();
  if (!pkg) return undefined;
  try {
    return JSON.parse(await readFile(join(ENGINE_DIR, 'node_modules', ...pkg.split('/'), 'package.json'), 'utf8')).version;
  } catch {
    return undefined;
  }
}

/** npm-install the pinned engine and this platform's prebuilt package into ~/.saymd/engine. */
export async function installEngine(write: (t: string) => void = (t) => void process.stderr.write(t)): Promise<void> {
  const platformPkg = enginePlatformPackage();
  if (!platformPkg) throw new Error(unsupportedPlatformMessage());
  await mkdir(ENGINE_DIR, { recursive: true, mode: 0o700 });
  const pkgJson = join(ENGINE_DIR, 'package.json');
  await writeFile(pkgJson, JSON.stringify({ name: 'saymd-engine', private: true }, null, 2) + '\n').catch(() => undefined);
  write(`  speech engine: installing ${ENGINE.name}@${ENGINE.version}…\n`);
  try {
    await execFileAsync(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      [
        'install',
        `${ENGINE.name}@${ENGINE.version}`,
        `${platformPkg}@${ENGINE.version}`,
        '--prefix',
        ENGINE_DIR,
        '--save-exact',
        '--omit=optional',
        '--ignore-scripts',
        '--no-fund',
        '--no-audit',
        '--loglevel=error',
      ],
      { env: process.env, maxBuffer: 10 * 1024 * 1024 }
    );
  } catch (err) {
    const detail = ((err as { stderr?: string }).stderr || (err as Error).message).trim().split('\n').slice(-3).join('\n');
    throw new Error(`Could not install the local speech engine (npm install failed):\n${detail}`);
  }
  if (!(await engineInstalled())) throw new Error('npm install did not produce the local speech engine in ~/.saymd/engine.');
}

/**
 * Load the engine. `SAYMD_LOCAL_ENGINE` points at a module with the same API (tests use a mock; no native code).
 * Imported only when a run actually transcribes locally.
 */
export async function loadEngine(): Promise<WhisperEngine> {
  const override = process.env.SAYMD_LOCAL_ENGINE?.trim();
  if (override) return (await import(pathToFileURL(override).href)) as WhisperEngine;
  if (!(await engineInstalled())) throw new Error('Local speech engine not installed. Run: saymd models pull');
  const require = createRequire(join(ENGINE_DIR, 'package.json'));
  return require(ENGINE.name) as WhisperEngine;
}
