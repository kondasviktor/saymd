---
name: saymd-bug
description: Record a bug-report voice prompt into .ai/prompt.md (--template bug)
---

# /saymd-bug

1. Run:

```bash
saymd -o .ai/prompt.md --template bug
```

Or: `saymd --file bug.m4a -o .ai/prompt.md --template bug`

2. Open / `@` `.ai/prompt.md`.
3. If its frontmatter says `saymd: draft`, it holds the raw transcript (no LLM key was set, so you structure it): follow its "How to structure" section, rewrite the file in place as the spec, fix package, file and framework names only where this repo confirms them, and set `saymd: spec`.
4. Restate Steps to reproduce + Expected vs Actual briefly, then ask whether to fix.

If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. Once it is available, `saymd setup` and `saymd doctor` configure it; then retry.
