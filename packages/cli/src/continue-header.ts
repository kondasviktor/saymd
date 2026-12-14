/**
 * `--continue` merges new speech into the sections of a spec. Files in .ai/tasks/ and .ai/inbox/ also carry
 * a YAML frontmatter (id, depends_on, status, source …) and a `# Title` line that the task queue,
 * `saymd inbox sync` and `saymd mcp` rely on. The merge rebuilds only the sections, so keep that header.
 * (T2, 8 Dec 2026: --continue on a split task dropped its frontmatter and title.)
 */
export function keepSpecHeader(existing: string, merged: string): string {
  const text = existing.replace(/^﻿/, '');
  let header = '';
  let rest = text;
  const fm = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(rest);
  if (fm) {
    header += fm[0];
    rest = rest.slice(fm[0].length);
  }
  // A `# Title` before the first section (a `##` heading).
  const title = /^\s*(# [^\n]+)\n/.exec(rest);
  if (title && !/^#{2,}/.test(title[1])) header += `${fm ? '\n' : ''}${title[1]}\n`;
  if (!header) return merged;

  let body = merged.replace(/^﻿/, '');
  // Don't duplicate what the merge already kept.
  if (fm && body.startsWith('---')) body = body.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  if (title) body = body.replace(/^\s*# [^\n]+\n/, '');
  return `${header}\n${body.replace(/^\s+/, '')}`;
}
