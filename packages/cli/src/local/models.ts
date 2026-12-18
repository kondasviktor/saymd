import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { SAYMD_DIR, type SaymdConfig } from '../config.js';
import { checkDiskSpace, confirmDownload, downloadVerified, isInstalled, type DownloadSpec } from './downloads.js';
import { engineInstalled, installEngine, unsupportedPlatformMessage } from './engine.js';
import {
  DEFAULT_LOCAL_MODEL,
  ENGINE,
  enginePlatformPackage,
  formatBytes,
  getLocalModel,
  LOCAL_MODELS,
  localModelIds,
  type LocalModel,
} from './manifest.js';

export const MODELS_DIR = join(SAYMD_DIR, 'models');

export function modelPath(model: LocalModel): string {
  return join(MODELS_DIR, model.id, model.file);
}

function spec(model: LocalModel): DownloadSpec {
  return { url: model.url, dest: modelPath(model), bytes: model.bytes, sha256: model.sha256, label: model.id };
}

/** `--model`, then SAYMD_LOCAL_MODEL, then `saymd config set model` (local), then the default. Unknown ids throw. */
export function resolveLocalModel(config: SaymdConfig, cliModel?: string): LocalModel {
  const id = cliModel?.trim() || process.env.SAYMD_LOCAL_MODEL?.trim() || config.models?.local?.trim() || DEFAULT_LOCAL_MODEL;
  const model = getLocalModel(id);
  if (!model) throw new Error(`Unknown local model: ${id}. Local models: ${localModelIds().join(', ')}`);
  return model;
}

export async function modelInstalled(model: LocalModel): Promise<boolean> {
  return isInstalled(spec(model));
}

/**
 * Make sure the engine and `model` are on disk before anything is recorded. `explicit` (saymd models pull) skips
 * the consent question; a run asks once in a terminal, proceeds in an agent, and refuses with SAYMD_NO_DOWNLOAD.
 */
export async function ensureLocalReady(model: LocalModel, opts: { explicit?: boolean } = {}): Promise<void> {
  if (!process.env.SAYMD_LOCAL_ENGINE && !enginePlatformPackage()) throw new Error(unsupportedPlatformMessage());
  const needEngine = !(await engineInstalled());
  const needModel = !(await modelInstalled(model));
  if (!needEngine && !needModel) return;

  const bytes = (needModel ? model.bytes : 0) + (needEngine ? ENGINE.approxBytes : 0);
  const what =
    needModel && needEngine
      ? `the local speech engine and model ${model.id}`
      : needModel
        ? `local speech model ${model.id}`
        : 'the local speech engine';
  if (!opts.explicit) await confirmDownload(what, bytes, '~/.saymd');
  if (needModel) await checkDiskSpace(MODELS_DIR, model.bytes);
  if (needEngine) await installEngine();
  if (needModel) await downloadVerified(spec(model));
  process.stderr.write(`Local speech ready: ${model.id} (audio stays on this machine).\n`);
}

/** `saymd models [list|pull [id]|remove <id>]` */
export async function runModels(args: string[], config: SaymdConfig): Promise<number> {
  const [sub = 'list', id] = args;
  if (sub === 'list') {
    const current = resolveLocalModel(config).id;
    const engine = (await engineInstalled()) ? `${ENGINE.name}@${ENGINE.version}` : 'not installed';
    console.log(`Local speech models (~/.saymd/models) · engine: ${engine}\n`);
    for (const m of LOCAL_MODELS) {
      let state: string;
      try {
        state = (await modelInstalled(m)) ? 'installed' : 'not installed';
      } catch (err) {
        state = (err as Error).message;
      }
      console.log(`  ${m.id === current ? '*' : ' '} ${m.id.padEnd(24)} ${formatBytes(m.bytes).padStart(7)}  ${state.padEnd(13)}  ${m.note}`);
    }
    console.log(`\n* used for local runs. Fetch: saymd models pull [id] · pick: saymd config set provider local, then saymd config set model <id>`);
    return 0;
  }
  if (sub === 'pull') {
    const model = id ? getLocalModel(id) : resolveLocalModel(config);
    if (!model) {
      console.error(`Unknown local model: ${id}. Local models: ${localModelIds().join(', ')}`);
      return 1;
    }
    await ensureLocalReady(model, { explicit: true });
    return 0;
  }
  if (sub === 'remove') {
    const model = id ? getLocalModel(id) : undefined;
    if (!model) {
      console.error(`Usage: saymd models remove <id>  (${localModelIds().join(', ')})`);
      return 1;
    }
    await rm(join(MODELS_DIR, model.id), { recursive: true, force: true });
    console.log(`Removed ${model.id} (${formatBytes(model.bytes)}).`);
    return 0;
  }
  console.error('Usage: saymd models [list] | saymd models pull [id] | saymd models remove <id>');
  return 1;
}
