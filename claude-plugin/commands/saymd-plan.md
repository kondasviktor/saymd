---
name: saymd-plan
description: Record an implementation-plan voice prompt into .ai/prompt.md (--template plan)
---

# /saymd-plan

1. Run:

```bash
saymd -o .ai/prompt.md --template plan
```

Or: `saymd --file plan.m4a -o .ai/prompt.md --template plan`

2. Open / `@` `.ai/prompt.md`.
3. Outline the numbered Steps, then ask whether to start step 1.

If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. Once it is available, `saymd setup` and `saymd doctor` configure it; then retry.
