---
name: saymd-feature
description: Record a feature-spec voice prompt into .ai/prompt.md (--template feature)
---

# /saymd-feature

Before the first recording, check local mode: run `npx saymd@1.1.0 doctor --json`. If `stt.provider` is `local` and `stt.local.modelInstalled` is false, first run `npx saymd@1.1.0 models pull` with a 10-minute timeout (a one-time speech model of about 574 MB; later runs start at once).

1. Run:

```bash
npx saymd@1.1.0 -o .ai/prompt.md --template feature
```

Or: `npx saymd@1.1.0 --file idea.m4a -o .ai/prompt.md --template feature`

2. Open / `@` `.ai/prompt.md`.
3. If its frontmatter says `saymd: draft`, it holds the raw transcript (no LLM key was set, so you structure it): follow its "How to structure" section, rewrite the file in place as the spec, fix package, file and framework names only where this repo confirms them, and set `saymd: spec`.
4. Confirm the feature Objective, then ask whether to implement.

First-run: `npx saymd@1.1.0 setup` → `npx saymd@1.1.0 doctor` if needed.
