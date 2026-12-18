import type { SaymdSections, StructureMode, SttProviderId, TemplateId } from '@saymd/core';

/** A cloud speech-to-text provider, or `local` (Whisper on this machine, no key). CLI only; core never sees `local`. */
export type CliSttProvider = SttProviderId | 'local';

export { sectionsSchema } from '@saymd/core';
export type { SaymdSections, TemplateId } from '@saymd/core';

export interface SplitTask {
  slug: string;
  title: string;
  depends_on: string[];
  sections: SaymdSections;
}

export interface PathSummary {
  found: string[];
  newFiles: string[];
  missing: string[];
}

export interface SaymdResult {
  raw: string;
  clean: string;
  language: string;
  sections: SaymdSections;
  markdown: string;
  durationSeconds: number;
  estimatedCostUsd: number;
  provider: CliSttProvider;
  sttModel: string;
  /** Pro --split: ordered draft tasks (numbered when written). */
  tasks?: SplitTask[];
  summary?: string;
  /** Pro --ground: @path check against disk. */
  paths?: PathSummary;
  /** Agent structuring mode: `markdown` is a draft (transcript + brief) for the coding agent to structure. */
  draft?: boolean;
}

export interface CliOptions {
  file?: string;
  provider?: CliSttProvider;
  /** STT model override, e.g. gpt-transcribe or elevenlabs/scribe-v2. */
  model?: string;
  template: TemplateId;
  output: string;
  lang?: string;
  outLang?: string;
  raw: boolean;
  /** --structure: who writes the spec (default auto: the LLM when a key resolves, else the coding agent). */
  structure?: StructureMode;
  stdout: boolean;
  clipboard: boolean;
  json: boolean;
  diff: boolean;
  dryRun: boolean;
  continue?: string;
  review?: string;
  /** Pro: task directory for --split (default .ai/tasks). */
  split?: string;
  /** Pro: ground the spec in a local repo map. */
  ground: boolean;
  recordSeconds: number;
}
