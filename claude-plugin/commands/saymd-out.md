---
name: saymd-out
description: Speak in one language and write the Markdown prompt in another (Pro --out)
---

# /saymd-out

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**First-run download:** with no speech-to-text key, saymd 1.1.0 transcribes on this machine, and its first run downloads the speech engine @fugood/whisper.node 1.2.0-rc.3 (about 18 MB) and the speech model whisper-large-v3-turbo (file ggml-large-v3-turbo-q5_0.bin, revision 5359861c739e, about 574 MB). With or without a key, it also downloads ffmpeg 9.1 if the machine has no ffmpeg. Each is downloaded once. `saymd doctor --json` shows what is already there. If something is missing, tell the user what will be downloaded and get their OK before the first recording, then give that command a 10-minute timeout.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro), e.g. English output:

```bash
saymd --out en -o .ai/prompt.md --template feature
```

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Open / `@` `.ai/prompt.md`, confirm the output language, then ask whether to implement.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
