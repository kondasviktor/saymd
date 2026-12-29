---
name: saymd-out
description: Speak in one language and write the Markdown prompt in another (Pro --out)
---

# /saymd-out

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**Needs a speech-to-text key and ffmpeg:** before the first recording, run `saymd doctor --json`. If `stt.provider` is `local` or `stt.keySet` is false, stop and tell the user this plugin needs their own Groq, Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter key, which they add by running `saymd setup` in their own terminal and picking a provider; never ask for the key in this chat. If `ffmpeg.source` is `missing`, stop and tell the user saymd needs ffmpeg on their machine. Always keep `SAYMD_NO_DOWNLOAD=1` in front of the recording commands: it makes saymd stop with a message rather than download anything. If that happens, relay the message and don't work around it.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro), e.g. English output:

```bash
SAYMD_NO_DOWNLOAD=1 saymd --out en -o .ai/prompt.md --template feature
```

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Open / `@` `.ai/prompt.md`, confirm the output language, then ask whether to implement.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
