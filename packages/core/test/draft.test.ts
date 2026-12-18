import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agentStructuringBrief,
  freeCompilerRules,
  isDraft,
  isStructureMode,
  parseMarkdownSections,
  renderDraft,
  sectionsToMarkdown,
  templateHeadings,
  type TemplateId,
} from '../src/index.js';

const TEMPLATES: TemplateId[] = ['default', 'feature', 'bug', 'plan'];

test('agentStructuringBrief: every template lists its headings and carries every free rule unchanged', () => {
  for (const t of TEMPLATES) {
    const brief = agentStructuringBrief(t);
    for (const h of templateHeadings(t)) assert.ok(brief.includes(`\`## ${h}\``), `${t}: heading ${h}`);
    assert.ok(brief.includes(freeCompilerRules()), `${t}: free rules`);
    assert.match(brief, /saymd: spec/);
    assert.match(brief, /Repo check/);
    assert.doesNotMatch(brief, /Return JSON only/);
  }
  assert.ok(templateHeadings('bug').includes('Steps to reproduce'));
  assert.ok(templateHeadings('plan').includes('Steps'));
  assert.ok(!templateHeadings('plan').includes('Instructions'));
});

test('every brief heading is one sectionsToMarkdown emits for that template and parseMarkdownSections reads back', () => {
  const full = {
    objective: 'o',
    context: 'c',
    instructions: ['i'],
    constraints: ['k'],
    acceptanceCriteria: ['a'],
    openQuestions: ['q'],
    stepsToReproduce: ['s'],
    expectedBehavior: 'e',
    actualBehavior: 'x',
  };
  for (const t of TEMPLATES) {
    const md = sectionsToMarkdown(full, t);
    const emitted = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    for (const h of templateHeadings(t)) assert.ok(emitted.includes(h), `${t}: brief lists ${h}, renderer never emits it`);
    const parsed = parseMarkdownSections(md);
    assert.equal(parsed.objective, 'o');
    assert.ok(Object.keys(parsed).length >= templateHeadings(t).length, `${t}: parser reads every heading`);
  }
});

test('renderDraft: frontmatter, agent comment, transcript and brief; isDraft round-trips', () => {
  const md = renderDraft({
    raw: 'Adjunk hozzá egy dark mode kapcsolót a settings oldalhoz.',
    template: 'feature',
    language: 'hu',
    stt: 'groq/whisper-large-v3-turbo',
    created: '2026-12-18T10:00:00Z',
  });
  assert.match(md, /^---\nsaymd: draft\ntemplate: feature\nlanguage: hu\nstt: groq\/whisper-large-v3-turbo\ncreated: 2026-12-18T10:00:00Z\n---\n/);
  assert.match(md, /<!-- saymd draft: .*-->/s);
  assert.match(md, /## Transcript\n\nAdjunk hozzá egy dark mode kapcsolót/);
  assert.match(md, /## How to structure\n\nRewrite this whole file as a `feature` spec/);
  assert.equal(isDraft(md), true);

  // No language when unknown; the agent fills it in.
  const noLang = renderDraft({ raw: 'x', template: 'default', stt: 'deepgram/nova-3', created: '2026-12-18T10:00:00Z' });
  assert.doesNotMatch(noLang, /^language:/m);
  assert.equal(isDraft(noLang), true);
});

test('renderDraft escapes a transcript line that would read as a heading', () => {
  const md = renderDraft({ raw: '## not a heading', template: 'default', stt: 'groq/x', created: 't' });
  assert.match(md, /^\\## not a heading$/m);
  const headings = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(headings, ['Transcript', 'How to structure']);
});

test('isDraft: only a saymd: draft frontmatter counts', () => {
  assert.equal(isDraft('---\nsaymd: spec\ntemplate: feature\n---\n\n## Objective\n\nx\n'), false);
  assert.equal(isDraft('## Objective\n\nsaymd: draft\n'), false);
  assert.equal(isDraft('---\nid: 01-db\nstatus: todo\n---\n# Title\n'), false);
  assert.equal(isDraft('\uFEFF---\r\nsaymd: "draft"\r\n---\r\n'), true);
});

test('a hand-structured draft (what the agent writes back) parses with parseMarkdownSections', () => {
  const structured = `---
saymd: spec
template: feature
language: hu
stt: groq/whisper-large-v3-turbo
created: 2026-12-18T10:00:00Z
---

## Objective

Adj hozzá egy dark mode kapcsolót a settings oldalhoz.

## Context

Next.js App Router, a beállítások a \`app/settings/page.tsx\` fájlban vannak.

## Instructions

- Tegyél egy kapcsolót a settings oldalra
- Mentsd el a választást localStorage-ba

## Constraints

- Az alapértelmezett téma maradjon világos

## Acceptance criteria

- [ ] A kapcsoló átváltja a témát
- [ ] A választás újratöltés után is megmarad
`;
  assert.equal(isDraft(structured), false);
  const s = parseMarkdownSections(structured);
  assert.equal(s.objective, 'Adj hozzá egy dark mode kapcsolót a settings oldalhoz.');
  assert.match(s.context ?? '', /Next\.js App Router/);
  assert.deepEqual(s.instructions, ['Tegyél egy kapcsolót a settings oldalra', 'Mentsd el a választást localStorage-ba']);
  assert.deepEqual(s.constraints, ['Az alapértelmezett téma maradjon világos']);
  assert.deepEqual(s.acceptanceCriteria, ['A kapcsoló átváltja a témát', 'A választás újratöltés után is megmarad']);
});

test('isStructureMode', () => {
  for (const m of ['auto', 'llm', 'agent']) assert.equal(isStructureMode(m), true);
  for (const m of ['raw', 'AGENT', '']) assert.equal(isStructureMode(m), false);
});
