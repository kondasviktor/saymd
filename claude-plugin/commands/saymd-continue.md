---
name: saymd-continue
description: Merge new speech into an existing .ai/prompt.md (Pro)
---

# /saymd-continue

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**First-run download:** with no speech-to-text key, saymd 1.1.0 transcribes on this machine, and its first run downloads the speech engine @fugood/whisper.node 1.2.0-rc.3 (about 18 MB) and the speech model whisper-large-v3-turbo (file ggml-large-v3-turbo-q5_0.bin, revision 5359861c739e, about 574 MB). With or without a key, it also downloads ffmpeg 9.1 if the machine has no ffmpeg. Each is downloaded once. `saymd doctor --json` shows what is already there. If something is missing, tell the user what will be downloaded and get their OK before the first recording, then give that command a 10-minute timeout.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro):

```bash
saymd --continue .ai/prompt.md
```

2. If the CLI prints a Pro paywall, relay the CLI's message to the user; it includes the pricing link.

3. After a successful continue, re-open / `@` `.ai/prompt.md` and ask whether to implement the updated spec.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
