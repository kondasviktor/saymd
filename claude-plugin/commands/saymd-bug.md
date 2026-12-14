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
3. Restate Steps to reproduce + Expected vs Actual briefly, then ask whether to fix.

If `saymd` isn't installed, point the user to the install instructions at https://github.com/kondasviktor/saymd#start-here--free and stop. Once it is installed, `saymd setup` and `saymd doctor` configure it; then retry.
