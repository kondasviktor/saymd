import {
  compileSpec,
  estimateCostUsd,
  getProvider,
  hasCompilerKey,
  normalizeKnownAsr,
  providerLabel,
  renderDraft,
  resolveSttModel,
} from '@saymd/core';

import { compilerBase, loadConfig, providerKeys, resolveProviderChoice, resolveSttApiKey } from '../../../cli/src/config.js';
import { describeError } from '../../../cli/src/errors.js';
import { modelInstalled, modelPath, resolveLocalModel } from '../../../cli/src/local/models.js';
import { resolveStructure } from '../../../cli/src/structure.js';
import type { Action } from '../shared/types.js';
import { titleOf, withInstruction } from './pipeline-text.js';
import { TakeError, transcribeLocally } from './transcribe.js';

export interface Take {
  wavPath: string;
  seconds: number;
}

export interface TakeResult {
  title: string;
  markdown: string;
  raw: string;
  draft: boolean;
  provider: string;
  sttModel: string;
  language: string;
  costUsd: number;
  /** Something the user should know although it worked. */
  notice: string;
}

function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new TakeError('CANCELLED', 'Cancelled.'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject);
  });
}

/** What the next recording would use. */
export async function currentSetup(): Promise<{ provider: string; structure: 'llm' | 'agent'; ready: boolean }> {
  const config = await loadConfig();
  const { provider } = resolveProviderChoice(config);
  const hasLlmKey = hasCompilerKey(compilerBase(provider), providerKeys(config));
  const structure = config.structure === 'llm' && !hasLlmKey ? 'agent' : resolveStructure({ configMode: config.structure, hasLlmKey });
  let ready = true;
  if (provider === 'local') ready = await modelInstalled(resolveLocalModel(config)).catch(() => false);
  return { provider, structure, ready };
}

/** Transcribe one recording and write the spec, with the CLI's provider choice and structuring rules. */
export async function runTake(
  take: Take,
  action: Action,
  lang: string,
  onStage: (stage: 'transcribing' | 'structuring', label: string) => void,
  signal: AbortSignal
): Promise<TakeResult> {
  const config = await loadConfig();
  const setup = await currentSetup();
  const choice = resolveProviderChoice(config);
  const providerId = choice.provider;
  let notice = choice.notice ? 'The provider you chose has no key, so another one was used.' : '';
  const spoken = lang === 'auto' ? undefined : lang;

  let text: string;
  let language = spoken ?? '';
  let sttModel: string;
  let costUsd = 0;
  if (providerId === 'local') {
    const model = resolveLocalModel(config);
    onStage('transcribing', 'On this Mac');
    const local = await transcribeLocally({ wavPath: take.wavPath, modelPath: modelPath(model), lang, seconds: take.seconds }, signal);
    text = local.text;
    language ||= local.language;
    if (local.short) notice = 'The transcript looks short for this recording. Check it.';
    sttModel = model.id;
  } else {
    const model = resolveSttModel(providerId, config.models as never);
    onStage('transcribing', providerLabel(providerId));
    try {
      const t = await abortable(
        getProvider(providerId).transcribeFile(resolveSttApiKey(providerId, config)!, {
          localPath: take.wavPath,
          mimeType: 'audio/wav',
          lang: spoken,
          durationSeconds: take.seconds,
          model,
          vocabulary: [],
        }),
        signal
      );
      text = t.text;
      sttModel = t.model;
      costUsd = t.costUsd ?? estimateCostUsd(providerId, take.seconds, t.model);
    } catch (err) {
      if (err instanceof TakeError) throw err;
      throw new TakeError('NETWORK', `${providerLabel(providerId)} could not transcribe this.`, describeError(err).split('\n')[0].slice(0, 240));
    }
  }

  const raw = normalizeKnownAsr(text).trim();
  if (!raw) throw new TakeError('NO_SPEECH', 'No speech heard.', 'Check which microphone is selected in System Settings, then try again.');
  const base = { raw, provider: providerId, sttModel, costUsd };

  if (action.raw) {
    return { ...base, title: titleOf({}, raw), markdown: `${raw}\n`, draft: false, language, notice };
  }

  const draft = (why: string): TakeResult => ({
    ...base,
    title: titleOf({}, raw),
    markdown: withInstruction(
      renderDraft({
        raw,
        template: action.template,
        language: language || undefined,
        stt: `${providerId}/${sttModel}`,
        created: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      }),
      action.instruction
    ),
    draft: true,
    language,
    notice: why,
  });
  if (setup.structure === 'agent') return draft(notice);

  onStage('structuring', '');
  try {
    const spec = await abortable(
      compileSpec({
        sttProvider: compilerBase(providerId),
        keys: providerKeys(config),
        raw,
        template: action.template,
        addendum: action.instruction ? `The user's own instruction for this spec: ${action.instruction}` : undefined,
      }),
      signal
    );
    return { ...base, title: titleOf(spec.sections, raw), markdown: spec.markdown, draft: false, language: spec.language || language, notice };
  } catch (err) {
    if (err instanceof TakeError) throw err;
    // The words are safe. Hand them over as a draft instead of losing the take to a network or quota problem.
    return draft(`The spec could not be written (${describeError(err).split('\n')[0].slice(0, 120)}). Saved as a draft instead.`);
  }
}
