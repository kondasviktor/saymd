---
name: saymd-continue
description: Merge new speech into an existing .ai/prompt.md (Pro)
---

# /saymd-continue

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**Needs the user's own keys and ffmpeg:** before the first recording, run `saymd doctor --json`. Go on only if `stt.keySet` is true, `structure.mode` is `llm` and `ffmpeg.found` is true. Otherwise stop and tell the user what is missing: one Groq, Gemini, OpenAI or OpenRouter key covers everything (with a Deepgram or ElevenLabs key for speech, one of those four is needed too). The user adds keys themselves with `saymd setup` in their own terminal; never run it for them or ask for a key in this chat. Keep `SAYMD_NO_DOWNLOAD=1` in front of the recording commands: it makes saymd stop rather than download anything. If saymd stops, relay its message and don't work around it.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro):

```bash
SAYMD_NO_DOWNLOAD=1 saymd --continue .ai/prompt.md
```

2. If the CLI prints a Pro paywall, relay the CLI's message to the user; it includes the pricing link.

3. After a successful continue, re-open / `@` `.ai/prompt.md` and ask whether to implement the updated spec.

If saymd says it needs an LLM key, relay that and stop; the user adds the key themselves.
