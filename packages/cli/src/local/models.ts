import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { SAYMD_DIR, type SaymdConfig } from '../config.js';
import { downloadVerified, fetchNeeds, isInstalled, type DownloadSpec, type Need } from './downloads.js';
import { ffmpegNeeds, ffmpegReport, removeManagedFfmpeg } from './ffmpeg.js';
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

/** What local transcription with `model` still has to fetch: the engine and/or the model. */
export async function localNeeds(model: LocalModel): Promise<Need[]> {
  if (!process.env.SAYMD_LOCAL_ENGINE && !enginePlatformPackage()) throw new Error(unsupportedPlatformMessage());
  const needs: Need[] = [];
  if (!(await engineInstalled())) {
    needs.push({
      what: 'the local speech engine',
      bytes: ENGINE.approxBytes,
      dir: SAYMD_DIR,
      pullCommand: 'saymd models pull',
      local: true,
      fetch: installEngine,
    });
  }
  if (!(await modelInstalled(model))) {
    needs.push({
      what: `model ${model.id}`,
      bytes: model.bytes,
      dir: MODELS_DIR,
      pullCommand: 'saymd models pull',
      local: true,
      fetch: () => downloadVerified(spec(model)),
    });
  }
  return needs;
}

/**
 * Make sure everything a run needs is on disk before anything is recorded: ffmpeg (when none is installed) and, for
 * local transcription, the engine and `model`. One question for all of it; `explicit` (saymd models pull) skips it,
 * an agent run proceeds with one line, SAYMD_NO_DOWNLOAD refuses.
 */
export async function ensureRunReady(model: LocalModel | undefined, opts: { explicit?: boolean } = {}): Promise<void> {
  const local = model ? await localNeeds(model) : [];
  await fetchNeeds([...ffmpegNeeds(), ...local], opts);
  if (model && local.length) process.stderr.write(`Local speech ready: ${model.id} (audio stays on this machine).\n`);
}

/** Engine and model only (kept for setup). */
export async function ensureLocalReady(model: LocalModel, opts: { explicit?: boolean } = {}): Promise<void> {
  await ensureRunReady(model, opts);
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
    const ff = ffmpegReport();
    const ffLine = ff.found ? (ff.source === 'saymd' ? 'fetched by saymd (~/.saymd/bin)' : ff.source === 'env' ? 'SAYMD_FFMPEG' : 'system') : ff.fetchable ? 'not installed — fetched on first run' : 'not installed';
    console.log(`\n  ffmpeg: ${ffLine}`);
    console.log(`\n* used for local runs. Fetch: saymd models pull [id|ffmpeg] · pick: saymd config set provider local, then saymd config set model <id>`);
    return 0;
  }
  if (sub === 'pull' && id === 'ffmpeg') {
    const needs = ffmpegNeeds();
    if (!needs.length) {
      const ff = ffmpegReport();
      console.log(ff.found ? `ffmpeg is already available (${ff.source}).` : 'No ffmpeg build for this platform. Install ffmpeg yourself.');
      return ff.found ? 0 : 1;
    }
    await fetchNeeds(needs, { explicit: true });
    return 0;
  }
  if (sub === 'pull') {
    const model = id ? getLocalModel(id) : resolveLocalModel(config);
    if (!model) {
      console.error(`Unknown local model: ${id}. Local models: ${localModelIds().join(', ')}`);
      return 1;
    }
    await ensureRunReady(model, { explicit: true });
    return 0;
  }
  if (sub === 'remove' && id === 'ffmpeg') {
    console.log((await removeManagedFfmpeg()) ? 'Removed the ffmpeg saymd fetched.' : 'saymd has not fetched an ffmpeg; nothing to remove.');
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
  console.error('Usage: saymd models [list] | saymd models pull [id|ffmpeg] | saymd models remove <id|ffmpeg>');
  return 1;
}
