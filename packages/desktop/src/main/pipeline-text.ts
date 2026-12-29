import type { SaymdSections } from '@saymd/core';

/** Add the action's own instruction to a draft, where the coding agent reads how to structure it. */
export function withInstruction(draft: string, instruction: string): string {
  if (!instruction) return draft;
  return draft.replace('## How to structure\n', `## How to structure\n\nFirst, the user's own instruction for this action: ${instruction.replace(/\s+/g, ' ')}\n`);
}

/** A short title: the spec's objective, else the first words spoken. */
export function titleOf(sections: Partial<SaymdSections>, raw: string): string {
  const text = (sections.objective || raw).replace(/\s+/g, ' ').trim();
  const sentence = /^.{12,}?[.!?。！？](?=\s|$)/u.exec(text)?.[0] ?? text;
  const clean = sentence.replace(/[.。]$/u, '');
  if (clean.length <= 72) return clean || 'Untitled';
  const cut = clean.slice(0, 72);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 72)}…`;
}
