---
name: saymd-split
description: Split one long voice memo into ordered task files in .ai/tasks/, grounded in this repo (Pro --split --ground)
---

# /saymd-split

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**First-run download:** with no speech-to-text key, saymd 1.1.0 transcribes on this machine, and its first run downloads the speech engine @fugood/whisper.node 1.2.0-rc.3 (about 18 MB) and the speech model whisper-large-v3-turbo (file ggml-large-v3-turbo-q5_0.bin, revision 5359861c739e, about 574 MB). With or without a key, it also downloads ffmpeg 9.1 if the machine has no ffmpeg. Each is downloaded once. `saymd doctor --json` shows what is already there. If something is missing, tell the user what will be downloaded and get their OK before the first recording, then give that command a 10-minute timeout.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro), with a recording or the mic:

```bash
saymd --split --ground --file walk.m4a
```

Without `--file` it records from the mic (Enter to stop; up to 10 minutes). `--dry-run` previews the tasks without writing.

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Open / `@` `.ai/tasks/README.md`, list the tasks in run order in one line each, then open the first task whose `depends_on` are all done and ask whether to start it.

If an `@path` is flagged under **Open questions** as missing, ask the user about it before implementing that part.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
