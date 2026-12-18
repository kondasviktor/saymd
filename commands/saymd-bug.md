---
name: saymd-bug
description: Record a bug-report voice prompt into .ai/prompt.md (--template bug)
---

# /saymd-bug

Before the first recording, check local mode: run `npx saymd@1.0.1 doctor --json`. If `stt.provider` is `local` and `stt.local.modelInstalled` is false, first run `npx saymd@1.0.1 models pull` with a 10-minute timeout (a one-time speech model of about 574 MB; later runs start at once).

1. Run:

```bash
npx saymd@1.0.1 -o .ai/prompt.md --template bug
```

Or: `npx saymd@1.0.1 --file bug.m4a -o .ai/prompt.md --template bug`

2. Open / `@` `.ai/prompt.md`.
3. If its frontmatter says `saymd: draft`, it holds the raw transcript (no LLM key was set, so you structure it): follow its "How to structure" section, rewrite the file in place as the spec, fix package, file and framework names only where this repo confirms them, and set `saymd: spec`.
4. Restate Steps to reproduce + Expected vs Actual briefly, then ask whether to fix.

First-run: `npx saymd@1.0.1 setup` → `npx saymd@1.0.1 doctor` if needed.
