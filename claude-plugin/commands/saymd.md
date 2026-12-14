---
name: saymd
description: Record speech or an audio file into .ai/prompt.md, then load it into the current task
---

# /saymd

1. Run in the project terminal (mic; press Enter to stop):

```bash
saymd -o .ai/prompt.md
```

Or with an existing recording:

```bash
saymd --file idea.m4a -o .ai/prompt.md
```

2. Open / `@` `.ai/prompt.md` in this chat.
3. Summarize Objective + Constraints in one short sentence, then ask whether to implement.

If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. Once it is available, `saymd setup` and `saymd doctor` configure it; then retry.
