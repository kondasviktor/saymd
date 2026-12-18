import { rm } from 'node:fs/promises';

import {
  getProvider,
  hasCompilerKey,
  isKnownModel,
  providerLabel,
  resolveCompilerApiKey,
  resolveCompilerProvider,
  resolveSttModel,
} from '@saymd/core';
import { micBackendHint, recordMic } from './audio.js';
import { ffmpegReport, type FfmpegSource } from './local/ffmpeg.js';
import {
  compilerBase,
  loadConfig,
  providerKeys,
  resolveProviderChoice,
  resolveSttApiKey,
  sttKeyEnvName,
  type CliSttProvider,
} from './config.js';
import { engineInstalled } from './local/engine.js';
import { ENGINE, formatBytes } from './local/manifest.js';
import { modelInstalled, resolveLocalModel } from './local/models.js';

/** `saymd doctor --json`: what skills read before recording (no mic test, no key verification calls). */
export interface DoctorReport {
  ok: boolean;
  node: { version: string; ok: boolean };
  /** source: env (SAYMD_FFMPEG), system, saymd (fetched into ~/.saymd/bin) or missing; fetchable = saymd can fetch it. */
  ffmpeg: { found: boolean; source: FfmpegSource; path?: string; fetchable: boolean; note?: string };
  stt: {
    provider: CliSttProvider;
    model: string;
    notice?: string;
    /** Cloud: whether the key is set (verification needs a network call; human doctor does it). */
    keySet?: boolean;
    /** Local: engine and model on disk; missing ones are fetched on the first run or by `saymd models pull`. */
    local?: { engineInstalled: boolean; modelInstalled: boolean; modelBytes: number; error?: string };
  };
  structure: { mode: 'llm' | 'agent'; reason: string };
}

function structureReport(provider: CliSttProvider, config: Awaited<ReturnType<typeof loadConfig>>): DoctorReport['structure'] {
  const hasKey = hasCompilerKey(compilerBase(provider), providerKeys(config));
  if (config.structure === 'agent') return { mode: 'agent', reason: 'saymd config' };
  if (config.structure === 'llm') return { mode: 'llm', reason: hasKey ? 'saymd config' : 'saymd config, but no LLM key' };
  return hasKey ? { mode: 'llm', reason: 'LLM key' } : { mode: 'agent', reason: 'no LLM key' };
}

export async function buildDoctorReport(): Promise<DoctorReport> {
  const config = await loadConfig();
  const choice = resolveProviderChoice(config);
  const provider = choice.provider;
  const node = { version: process.versions.node, ok: Number(process.versions.node.split('.')[0]) >= 24 };
  const ffmpeg = ffmpegReport();
  let stt: DoctorReport['stt'];
  if (provider === 'local') {
    let model;
    try {
      model = resolveLocalModel(config);
    } catch (err) {
      return {
        ok: false,
        node,
        ffmpeg,
        stt: { provider, model: config.models?.local ?? '?', local: { engineInstalled: false, modelInstalled: false, modelBytes: 0, error: (err as Error).message } },
        structure: structureReport(provider, config),
      };
    }
    let installed = false;
    let error: string | undefined;
    try {
      installed = await modelInstalled(model);
    } catch (err) {
      error = (err as Error).message;
    }
    stt = {
      provider,
      model: model.id,
      notice: choice.notice,
      local: { engineInstalled: await engineInstalled(), modelInstalled: installed, modelBytes: model.bytes, error },
    };
  } else {
    stt = { provider, model: resolveSttModel(provider, config.models), notice: choice.notice, keySet: Boolean(resolveSttApiKey(provider, config)) };
  }
  const structure = structureReport(provider, config);
  // A missing ffmpeg is fine when saymd can fetch it on the first run.
  const ok = node.ok && (ffmpeg.found || ffmpeg.fetchable) && stt.keySet !== false && !stt.local?.error && !(config.structure === 'llm' && structure.mode === 'llm' && structure.reason.includes('no LLM key'));
  return { ok, node, ffmpeg, stt, structure };
}

export async function runDoctor(opts: { json?: boolean } = {}): Promise<number> {
  const report = await buildDoctorReport();
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
    return report.ok ? 0 : 1;
  }

  let ok = report.ok;
  console.log('saymd doctor\n');
  console.log(report.node.ok ? `✓ Node ${report.node.version}` : `✗ Node ${report.node.version} — saymd needs Node 24+ (https://nodejs.org)`);
  const ff = report.ffmpeg;
  if (ff.source === 'system') console.log('✓ ffmpeg found (system)');
  else if (ff.source === 'env') console.log(ff.found ? `✓ ffmpeg: ${ff.path} (SAYMD_FFMPEG)` : `✗ ${ff.note}`);
  else if (ff.source === 'saymd') console.log(`✓ ffmpeg fetched by saymd: ~/.saymd/bin/ffmpeg\n  ${ff.note} — a separate program, not part of saymd`);
  else if (ff.fetchable) console.log('· ffmpeg not installed — saymd fetches a static build on the first run, or now with: saymd models pull ffmpeg');
  else console.log('✗ ffmpeg missing — install ffmpeg and run saymd doctor again');
  console.log(`· Mic backend: ${micBackendHint()}`);

  const config = await loadConfig();
  const { stt } = report;
  if (stt.notice) console.log(`! ${stt.notice}`);
  if (stt.provider === 'local') {
    const local = stt.local!;
    console.log(`· Speech-to-text: local Whisper (${stt.model}) — no key, audio stays on this machine`);
    if (local.error) {
      console.log(`✗ ${local.error}`);
    } else {
      console.log(
        local.engineInstalled
          ? `✓ Local speech engine: ${ENGINE.name}@${ENGINE.version}`
          : '· Local speech engine: not installed yet — fetched on the first run, or now with: saymd models pull'
      );
      console.log(
        local.modelInstalled
          ? `✓ Model ${stt.model} installed (${formatBytes(local.modelBytes)})`
          : `· Model ${stt.model} (${formatBytes(local.modelBytes)}): not installed yet — fetched on the first run, or now with: saymd models pull`
      );
    }
    console.log('  Best accuracy: add a speech-to-text key with saymd setup');
  } else {
    const provider = getProvider(stt.provider);
    console.log(`· STT provider: ${providerLabel(stt.provider)} (${stt.model})`);
    if (!isKnownModel(stt.provider, stt.model)) {
      console.log(`! ${stt.model} isn't a model saymd knows for ${providerLabel(stt.provider)} — it will be tried as-is`);
    }
    const sttKey = resolveSttApiKey(stt.provider, config);
    if (!sttKey) {
      console.log(`✗ ${sttKeyEnvName(stt.provider)} not set — run: saymd setup`);
    } else {
      try {
        await provider.verifyApiKey(sttKey);
        console.log(`✓ ${sttKeyEnvName(stt.provider)} valid`);
      } catch (err) {
        console.log(`✗ ${sttKeyEnvName(stt.provider)} invalid: ${(err as Error).message}`);
        ok = false;
      }
    }
  }

  const keys = providerKeys(config);
  const base = compilerBase(stt.provider);
  if (config.structure === 'agent') {
    console.log('· Structuring: agent (saymd config) — saymd writes a draft and your coding agent structures it');
  } else if (!hasCompilerKey(base, keys)) {
    if (config.structure === 'llm') {
      console.log('✗ Structuring: llm (saymd config) but no Gemini, OpenAI, Groq or OpenRouter key — run: saymd setup');
    } else {
      console.log('· Structuring: agent — no LLM key, so saymd writes a draft and your coding agent structures it');
      console.log('  Add a Gemini, OpenAI, Groq or OpenRouter key for automatic structuring: saymd setup');
    }
  } else {
    try {
      const compilerProvider = resolveCompilerProvider(base, keys);
      const compilerKey = resolveCompilerApiKey(compilerProvider, keys)!;
      if (compilerProvider === stt.provider && compilerKey === resolveSttApiKey(stt.provider, config)) {
        console.log(`· Prompt compiler: ${compilerProvider} (same key as speech-to-text)`);
      } else {
        await getProvider(compilerProvider).verifyApiKey(compilerKey);
        console.log(`✓ Prompt compiler: ${compilerProvider} key valid`);
      }
    } catch (err) {
      console.log(`✗ Compiler key: ${(err as Error).message}`);
      ok = false;
    }
  }

  if (report.ffmpeg.found && process.platform !== 'win32') {
    try {
      console.log('· Recording 1s mic test…');
      const probe = await recordMic(1, { stopOnEnter: false });
      console.log(`✓ Mic test clip: ${probe.localPath} (${probe.durationSeconds.toFixed(1)}s)`);
      await rm(probe.tempDir, { recursive: true, force: true });
    } catch (err) {
      console.log(`✗ Mic test failed: ${(err as Error).message}`);
      console.log('  Grant microphone permission or use --file with a pre-recorded clip.');
      ok = false;
    }
  }

  console.log(ok ? '\nAll checks passed.' : '\nFix the issues above, then retry.');
  if (ok) {
    console.log(`
Next
────
  saymd -o .ai/prompt.md --template feature --seconds 30

Speak, then press Enter → @ the markdown in your agent.
Need more later? saymd --continue .ai/prompt.md (Pro)
`);
  }
  return ok ? 0 : 1;
}
