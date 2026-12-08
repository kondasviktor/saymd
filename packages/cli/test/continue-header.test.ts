import assert from 'node:assert/strict';
import test from 'node:test';

import { keepSpecHeader } from '../src/continue-header.js';

const task = `---
id: 02-billing-csv-export
title: Add admin-only CSV export button to billing page
depends_on: [01-fix-session-timeout]
status: todo
---

# Add admin-only CSV export button to billing page

## Objective

Old objective.
`;
const merged = `## Objective

New objective.

## Instructions

- Add the invoice number column
`;

test('keepSpecHeader: a split task keeps its frontmatter and # title after --continue (T2, 8 Dec)', () => {
  const out = keepSpecHeader(task, merged);
  assert.ok(out.startsWith('---\nid: 02-billing-csv-export\n'));
  assert.match(out, /depends_on: \[01-fix-session-timeout\]\nstatus: todo\n---\n\n# Add admin-only CSV export button to billing page\n\n## Objective\n\nNew objective\./);
  assert.equal(out.match(/^# /gm)?.length, 1);
  assert.equal(out.match(/^---$/gm)?.length, 2);
});

test('keepSpecHeader: a plain .ai/prompt.md (no header) is unchanged; nothing is duplicated', () => {
  assert.equal(keepSpecHeader('## Objective\n\nOld.\n', merged), merged);
  const inbox = '---\nsource: telegram\ncloud_id: abc\n---\n\n# Note\n\n## Objective\n\nOld.\n';
  const out = keepSpecHeader(inbox, `---\nsource: telegram\ncloud_id: abc\n---\n\n# Note\n\n${merged}`);
  assert.equal(out.match(/cloud_id/g)?.length, 1);
  assert.equal(out.match(/^# Note$/gm)?.length, 1);
});
