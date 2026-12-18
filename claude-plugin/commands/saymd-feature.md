---
name: saymd-feature
description: Record a feature-spec voice prompt into .ai/prompt.md (--template feature)
---

# /saymd-feature

Before the first recording, check local mode: run `saymd doctor --json`. If `stt.provider` is `local` and `stt.local.modelInstalled` is false, first run `saymd models pull` with a 10-minute timeout (a one-time speech model of about 574 MB; later runs start at once).

1. Run:

```bash
saymd -o .ai/prompt.md --template feature
```

Or: `saymd --file idea.m4a -o .ai/prompt.md --template feature`

2. Open / `@` `.ai/prompt.md`.
3. If its frontmatter says `saymd: draft`, it holds the raw transcript (no LLM key was set, so you structure it): follow its "How to structure" section, rewrite the file in place as the spec, fix package, file and framework names only where this repo confirms them, and set `saymd: spec`.
4. Confirm the feature Objective, then ask whether to implement.

If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. Once it is available, `saymd setup` and `saymd doctor` configure it; then retry.
