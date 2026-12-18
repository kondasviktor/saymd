---
name: saymd
description: Record speech or an audio file into .ai/prompt.md, then load it into the current task
---

# /saymd

Before the first recording, check local mode: run `npx saymd@1.1.0 doctor --json`. If `stt.provider` is `local` and `stt.local.modelInstalled` is false, first run `npx saymd@1.1.0 models pull` with a 10-minute timeout (a one-time speech model of about 574 MB; later runs start at once).

1. Run in the project terminal (mic; press Enter to stop):

```bash
npx saymd@1.1.0 -o .ai/prompt.md
```

Or with an existing recording:

```bash
npx saymd@1.1.0 --file idea.m4a -o .ai/prompt.md
```

2. Open / `@` `.ai/prompt.md` in this chat.
3. If its frontmatter says `saymd: draft`, it holds the raw transcript (no LLM key was set, so you structure it): follow its "How to structure" section, rewrite the file in place as the spec, fix package, file and framework names only where this repo confirms them, and set `saymd: spec`.
4. Summarize Objective + Constraints in one short sentence, then ask whether to implement.

If `saymd` is not set up: `npx saymd@1.1.0 setup` then `npx saymd@1.1.0 doctor`, then retry.
