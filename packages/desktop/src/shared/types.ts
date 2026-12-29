import type { StructureMode, TemplateId } from '@saymd/core';

export type { StructureMode, TemplateId };

export const FREE_MAX_SECONDS = 60;
export const WARN_AT_SECONDS = 50;
export const FREE_CUSTOM_ACTIONS = 1;
export const PRICING_URL = 'https://saymd.app/pricing.html?utm_source=mac&utm_medium=app';
export const DEFAULT_OUTPUT = '.ai/prompt.md';

export interface Action {
  id: string;
  name: string;
  template: TemplateId;
  /** Extra instruction for whoever writes the spec. */
  instruction: string;
  /** Where the result goes, relative to the repo. */
  output: string;
  /** Transcript only, no spec. */
  raw: boolean;
  builtin: boolean;
}

export const BUILTIN_ACTIONS: Action[] = [
  { id: 'spec', name: 'Spec', template: 'default', instruction: '', output: DEFAULT_OUTPUT, raw: false, builtin: true },
  { id: 'feature', name: 'Feature spec', template: 'feature', instruction: '', output: DEFAULT_OUTPUT, raw: false, builtin: true },
  { id: 'bug', name: 'Bug report', template: 'bug', instruction: '', output: DEFAULT_OUTPUT, raw: false, builtin: true },
  { id: 'plan', name: 'Plan', template: 'plan', instruction: '', output: DEFAULT_OUTPUT, raw: false, builtin: true },
];

/** Fixed commands that can have a global shortcut. Custom actions use the id `action:<id>`. */
export const COMMANDS = [
  { id: 'record', name: 'Start or stop recording', default: 'Control+Alt+R' },
  { id: 'action:feature', name: 'Record a feature spec', default: 'Control+Alt+1' },
  { id: 'action:bug', name: 'Record a bug report', default: 'Control+Alt+2' },
  { id: 'action:plan', name: 'Record a plan', default: 'Control+Alt+3' },
  { id: 'paste-last', name: 'Paste the last result again', default: 'Control+Alt+V' },
  { id: 'open-last', name: 'Open the last result', default: 'Control+Alt+L' },
  { id: 'switch-repo', name: 'Switch repo', default: 'Control+Alt+P' },
  { id: 'cancel', name: 'Cancel the recording', default: 'Control+Alt+X' },
] as const;

export type PasteStyle = 'auto' | 'text' | 'reference';

export interface Settings {
  onboarded: boolean;
  repos: string[];
  currentRepo: string | null;
  /** Command id → Electron accelerator, or null when switched off. */
  shortcuts: Record<string, string | null>;
  /** Spoken language, ISO 639-1, or `auto`. */
  lang: string;
  save: boolean;
  copy: boolean;
  paste: boolean;
  pasteStyle: PasteStyle;
  launchAtLogin: boolean;
  lastActionId: string;
  customActions: Action[];
}

export type Phase = 'idle' | 'starting' | 'recording' | 'transcribing' | 'structuring' | 'done' | 'error' | 'notice';

export interface Hud {
  phase: Phase;
  actionName: string;
  repoName: string | null;
  /** Date.now() when the first audio arrived. */
  startedAt: number | null;
  message: string;
  detail: string;
  /** The take stopped at the Free limit. */
  hitLimit: boolean;
  canUndo: boolean;
  canRetry: boolean;
  itemId: string | null;
}

export interface HistoryItem {
  id: string;
  createdAt: string;
  title: string;
  actionName: string;
  template: TemplateId;
  repo: string | null;
  /** Absolute path it was saved to, or null when saving was off. */
  file: string | null;
  markdown: string;
  raw: string;
  /** A transcript plus instructions: the user's coding agent writes the spec. */
  draft: boolean;
  provider: string;
  sttModel: string;
  language: string;
  durationSeconds: number;
  costUsd: number;
}

export interface ModelInfo {
  id: string;
  bytes: number;
  note: string;
  installed: boolean;
}

export interface Download {
  modelId: string;
  received: number;
  total: number;
  error: string | null;
  active: boolean;
}

export interface ProviderInfo {
  id: string;
  name: string;
  hasKey: boolean;
  /** Can also write the spec, not only transcribe. */
  writesSpecs: boolean;
}

export type Permission = 'granted' | 'denied' | 'unknown';

export interface AppState {
  version: string;
  platform: string;
  settings: Settings;
  hud: Hud;
  history: HistoryItem[];
  models: ModelInfo[];
  localModel: string;
  download: Download | null;
  providers: ProviderInfo[];
  /** Configured provider, or `auto`. */
  provider: string;
  /** What a recording started now would use. */
  activeProvider: string;
  structure: StructureMode;
  /** What would write the spec now. */
  activeStructure: 'llm' | 'agent';
  microphone: Permission;
  accessibility: Permission;
  /** Command id → why its shortcut is not active. */
  shortcutProblems: Record<string, string>;
  ready: boolean;
}

export const IDLE_HUD: Hud = {
  phase: 'idle',
  actionName: '',
  repoName: null,
  startedAt: null,
  message: '',
  detail: '',
  hitLimit: false,
  canUndo: false,
  canRetry: false,
  itemId: null,
};

export type View = 'library' | 'settings' | 'plan';
