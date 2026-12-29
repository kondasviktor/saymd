import { z } from 'zod';

const template = z.enum(['default', 'feature', 'bug', 'plan']);

/** A path inside the repo: no absolute paths, no `..`. */
export const relativeOutput = z
  .string()
  .trim()
  .min(1, 'Enter a file name.')
  .max(200)
  .refine((p) => !p.startsWith('/') && !p.startsWith('~') && !/^[a-z]:/i.test(p), 'Use a path inside the repo, such as .ai/pr.md.')
  .refine((p) => !p.split(/[\\/]/).includes('..'), 'The path must stay inside the repo.')
  .refine((p) => /\.(md|markdown|txt|mdx)$/i.test(p), 'End the file name with .md.');

export const customAction = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1, 'Give the action a name.').max(40),
  template,
  instruction: z.string().trim().max(2000),
  output: relativeOutput,
  raw: z.boolean(),
});

export const settingsPatch = z
  .object({
    onboarded: z.boolean(),
    currentRepo: z.string().nullable(),
    lang: z.string().regex(/^(auto|[a-z]{2,3})$/),
    save: z.boolean(),
    copy: z.boolean(),
    paste: z.boolean(),
    pasteStyle: z.enum(['auto', 'text', 'reference']),
    launchAtLogin: z.boolean(),
  })
  .partial()
  .strict();

const none = z.tuple([]);
const id = z.string().min(1).max(80);

/** Every call the windows can make. The main process validates the arguments before it does anything. */
export const calls = {
  getState: none,
  toggleRecording: z.tuple([id.nullable()]),
  stopRecording: none,
  cancelRecording: none,
  retry: none,
  dismissHud: none,
  undoSave: none,
  openItem: z.tuple([id.nullable()]),
  copyItem: z.tuple([id]),
  revealItem: z.tuple([id]),
  editItem: z.tuple([id, z.string().max(500_000)]),
  deleteItem: z.tuple([id]),
  processSamples: z.tuple([z.instanceof(ArrayBuffer), z.string().max(300)]),
  processFile: z.tuple([z.string().max(4096)]),
  updateSettings: z.tuple([settingsPatch]),
  addRepo: none,
  removeRepo: z.tuple([z.string()]),
  setShortcut: z.tuple([id, z.string().max(60).nullable()]),
  pauseShortcuts: z.tuple([z.boolean()]),
  saveAction: z.tuple([customAction]),
  deleteAction: z.tuple([id]),
  setProvider: z.tuple([z.string().max(30)]),
  setStructure: z.tuple([z.enum(['auto', 'llm', 'agent'])]),
  setKey: z.tuple([z.string().max(30), z.string().trim().max(500)]),
  setLocalModel: z.tuple([z.string().max(60)]),
  downloadModel: z.tuple([z.string().max(60)]),
  cancelDownload: none,
  removeModel: z.tuple([z.string().max(60)]),
  askMicrophone: none,
  askAccessibility: none,
  openPrivacySettings: z.tuple([z.enum(['microphone', 'accessibility'])]),
  openPricing: z.tuple([z.string().regex(/^[a-z0-9_-]{1,40}$/)]),
  openLink: z.tuple([z.enum(['site', 'vcl', 'support', 'github'])]),
  diagnostics: none,
  copyDiagnostics: none,
} as const;

export type CallName = keyof typeof calls;
export type CallArgs<K extends CallName> = z.infer<(typeof calls)[K]>;

export type CaptureCommand = { type: 'start'; maxSeconds: number } | { type: 'stop' } | { type: 'cancel' };
export type CaptureEvent =
  | { type: 'started' }
  | { type: 'level'; peak: number }
  | { type: 'chunk'; samples: ArrayBuffer }
  | { type: 'ended' }
  | { type: 'failed'; name: string; message: string };
