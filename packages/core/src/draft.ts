import { freeCompilerRules } from './compiler/rules.js';
import { templatePrompt } from './templates.js';
import type { TemplateId } from './types.js';

/**
 * Agent structuring mode (zero-config, saymd 1.1): with no LLM key the CLI writes a draft — the raw transcript plus
 * instructions — and the coding agent that ran saymd rewrites it into the same spec the LLM path produces.
 * The brief reuses the LLM's own template prompt and rules, so both paths stay in step.
 */

/** How the structuring mode is chosen. `auto` = `llm` when an LLM key resolves, else `agent`. */
export type StructureMode = 'auto' | 'llm' | 'agent';
export const STRUCTURE_MODES: readonly StructureMode[] = ['auto', 'llm', 'agent'];

export function isStructureMode(value: string): value is StructureMode {
  return (STRUCTURE_MODES as readonly string[]).includes(value);
}

/** The `##` headings sectionsToMarkdown emits for each template, in order. */
export function templateHeadings(template: TemplateId): string[] {
  switch (template) {
    case 'bug':
      return ['Objective', 'Context', 'Steps to reproduce', 'Expected behavior', 'Actual behavior', 'Constraints', 'Open questions'];
    case 'plan':
      return ['Objective', 'Context', 'Steps', 'Constraints', 'Open questions'];
    case 'feature':
      return ['Objective', 'Context', 'Instructions', 'Constraints', 'Acceptance criteria', 'Open questions'];
    default:
      return ['Objective', 'Context', 'Instructions', 'Constraints', 'Acceptance criteria', 'Open questions'];
  }
}

/** One format line per heading: what goes there and how lists are written (matches sectionsToMarkdown). */
function headingFormat(heading: string): string {
  switch (heading) {
    case 'Objective':
      return '`## Objective`: one or two sentences.';
    case 'Context':
      return '`## Context`: a short paragraph (setting, product, stack, environment).';
    case 'Instructions':
      return '`## Instructions`: `- ` bullets.';
    case 'Steps':
      return '`## Steps`: numbered `1.` `2.` … in order.';
    case 'Steps to reproduce':
      return '`## Steps to reproduce`: `- ` bullets.';
    case 'Expected behavior':
      return '`## Expected behavior`: a short paragraph.';
    case 'Actual behavior':
      return '`## Actual behavior`: a short paragraph.';
    case 'Constraints':
      return '`## Constraints`: `- ` bullets, hard limits only.';
    case 'Acceptance criteria':
      return '`## Acceptance criteria`: `- [ ] ` checkboxes, plain sentences.';
    case 'Open questions':
      return '`## Open questions`: `- ` bullets, only for real gaps.';
    default:
      return `\`## ${heading}\``;
  }
}

/** The JSON field names the shared rules use, and the heading each becomes in the file. */
const FIELD_HEADINGS =
  'objective → Objective, context → Context, instructions → Instructions (Steps in a plan), constraints → Constraints, ' +
  'acceptanceCriteria → Acceptance criteria, openQuestions → Open questions, stepsToReproduce → Steps to reproduce, ' +
  'expectedBehavior → Expected behavior, actualBehavior → Actual behavior';

/**
 * Instructions for the coding agent: the template prompt and the free structuring rules the LLM path uses,
 * with the JSON schema swapped for the Markdown headings, so the result parses with parseMarkdownSections.
 */
export function agentStructuringBrief(template: TemplateId): string {
  const headings = templateHeadings(template);
  return [
    `Rewrite this whole file as a \`${template}\` spec. Use these \`##\` headings, in this order, and leave out any that would be empty:`,
    '',
    ...headings.map((h) => `- ${headingFormat(h)}`),
    '',
    'No other headings, no title line, no JSON. Keep the frontmatter, but change `saymd: draft` to `saymd: spec` and set `language:` to the ISO 639-1 code of the transcript language.',
    '',
    `Template: ${templatePrompt(template)}`,
    '',
    `The rules below are the ones saymd's own structuring uses. They name JSON fields; in this file each field is a heading: ${FIELD_HEADINGS}.`,
    '',
    freeCompilerRules(),
    '',
    'Repo check: fix identifiers the speaker clearly meant (package, file, framework and function names misheard by speech-to-text) only when this repo confirms them, e.g. in package.json, file names or the code. Never invent details; put gaps in Open questions.',
    '',
    'When done, delete the HTML comment, the Transcript section and this How to structure section. The file must contain only the frontmatter and the spec.',
  ].join('\n');
}

export interface DraftOptions {
  /** Raw transcript, ASR-normalized. */
  raw: string;
  template: TemplateId;
  /** ISO 639-1 code when known (e.g. from --lang); the agent fills it in otherwise. */
  language?: string;
  /** Speech-to-text that produced the transcript, e.g. `groq/whisper-large-v3-turbo`. */
  stt: string;
  /** ISO timestamp. */
  created: string;
}

const DRAFT_COMMENT = `<!-- saymd draft: a raw voice transcript. Coding agent: rewrite this whole file
     into the spec described under "How to structure", then delete this comment,
     the transcript and the instructions. Change saymd: draft to saymd: spec. -->`;

/** One-line YAML scalar: plain when safe, otherwise double-quoted. */
function yamlValue(value: string): string {
  const v = value.replace(/[\r\n]+/g, ' ').trim();
  return /^[\w./:+-]+$/.test(v) ? v : JSON.stringify(v);
}

/** The draft file the CLI writes in agent structuring mode. */
export function renderDraft(opts: DraftOptions): string {
  const fm = [
    '---',
    'saymd: draft',
    `template: ${yamlValue(opts.template)}`,
    ...(opts.language?.trim() ? [`language: ${yamlValue(opts.language)}`] : []),
    `stt: ${yamlValue(opts.stt)}`,
    `created: ${yamlValue(opts.created)}`,
    '---',
  ];
  // A transcript line that starts with `## ` would read as a heading; indent-free escape keeps the text.
  const transcript = opts.raw.trim().replace(/^(#{1,6} )/gm, '\\$1') || '(empty transcript)';
  return [
    ...fm,
    '',
    DRAFT_COMMENT,
    '',
    '## Transcript',
    '',
    transcript,
    '',
    '## How to structure',
    '',
    agentStructuringBrief(opts.template),
    '',
  ].join('\n');
}

/** True when the Markdown is a saymd draft the agent has not structured yet (`saymd: draft` in its frontmatter). */
export function isDraft(markdown: string): boolean {
  const fm = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown);
  return Boolean(fm && /^saymd:\s*["']?draft["']?\s*$/m.test(fm[1]));
}
