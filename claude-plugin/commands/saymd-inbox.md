---
name: saymd-inbox
description: Pull voice notes sent from the phone (saymd Telegram bot) into this repo, then pick up the next task or spec (Pro Cloud)
---

# /saymd-inbox

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**Who writes the spec:** voice notes sent to the Telegram bot are transcribed and written into specs by the saymd service, using Google Gemini models, or OpenRouter as a backup, not by Claude. This command only fetches the finished files.

1. Run (Pro Cloud) in the repo:

```bash
saymd inbox sync
```

First time in this repo: `saymd project add` registers it, so notes can be sent to it from Telegram. Adding `--map` also sends a map of the repo (file paths, package and schema names, no source code) to saymd's server so specs can name real files. Use `--map` only after the user says yes to that.

2. On paywall or "No saymd license", relay the CLI's message to the user; it includes the pricing link.

3. Pick up the work:
   - split notes are written to `.ai/tasks/`: open the first `todo` task whose `depends_on` are all done;
   - single specs are written to `.ai/inbox/<date>-<title>.md`: open the newest (or call `list_inbox`).

4. Summarize it in one sentence and ask whether to implement. When a task is finished, set `status: done` (or call `mark_done`).

If sync says the inbox is empty, tell the user and stop.
