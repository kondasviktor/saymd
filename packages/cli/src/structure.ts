import { hasCompilerKey, type ProviderKeys, type StructureMode, type SttProviderId } from '@saymd/core';

import type { CliOptions } from './types.js';

/** What actually structures this take: the user's LLM key, or the coding agent (a draft file). */
export type ResolvedStructure = 'llm' | 'agent';

const NO_LLM_KEY_HINT = 'Add a Gemini, OpenAI, Groq or OpenRouter key: saymd setup';

/**
 * Pro flags that need an LLM in this release (agent mode for them comes later). `--out` counts only when
 * given on the command line; a project's `.saymd/config.json` "out" is simply not applied to a draft.
 * `--review` reads a spec and records nothing; it keeps its own LLM-key check in cli.ts.
 */
export function proFlagsNeedingLlm(opts: Pick<CliOptions, 'split' | 'ground' | 'continue' | 'outLang'>): string[] {
  const flags: string[] = [];
  if (opts.split) flags.push('--split');
  if (opts.ground) flags.push('--ground');
  if (opts.continue) flags.push('--continue');
  if (opts.outLang) flags.push('--out');
  return flags;
}

/**
 * Pick the structuring mode, or throw before anything is recorded.
 * - `--raw` never structures; callers skip this.
 * - Pro flags always use the LLM: no LLM key → error; `--structure agent` with them → error.
 * - `auto` (default): `llm` when an LLM key resolves, else `agent`.
 * - `llm` without a key → error; `agent` → draft even when a key exists (privacy, cost).
 * `cliMode` is `--structure`; `configMode` is `saymd config set structure`.
 */
export function resolveStructure(opts: {
  cliMode?: StructureMode;
  configMode?: StructureMode;
  hasLlmKey: boolean;
  proFlags?: string[];
}): ResolvedStructure {
  const proFlags = opts.proFlags ?? [];
  if (proFlags.length) {
    const flag = proFlags[0];
    if (opts.cliMode === 'agent') {
      throw new Error(`${flag} can't be combined with --structure agent yet. Agent mode for Pro features is coming.`);
    }
    if (!opts.hasLlmKey) {
      throw new Error(`${flag} needs an LLM key. ${NO_LLM_KEY_HINT}\nAgent mode for Pro features is coming.`);
    }
    return 'llm';
  }
  const mode = opts.cliMode ?? opts.configMode ?? 'auto';
  if (mode === 'agent') return 'agent';
  if (mode === 'llm') {
    if (!opts.hasLlmKey) throw new Error(`--structure llm needs an LLM key. ${NO_LLM_KEY_HINT}`);
    return 'llm';
  }
  return opts.hasLlmKey ? 'llm' : 'agent';
}

/** resolveStructure for a CLI run, from parsed options, the config's `structure` and the resolved keys. */
export function structureForRun(
  opts: Pick<CliOptions, 'structure' | 'split' | 'ground' | 'continue' | 'outLang'>,
  configMode: StructureMode | undefined,
  sttProvider: SttProviderId,
  keys: ProviderKeys
): ResolvedStructure {
  return resolveStructure({
    cliMode: opts.structure,
    configMode,
    hasLlmKey: hasCompilerKey(sttProvider, keys),
    proFlags: proFlagsNeedingLlm(opts),
  });
}
