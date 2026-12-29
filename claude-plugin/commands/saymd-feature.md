---
name: saymd-feature
description: Record a feature-spec voice prompt into .ai/prompt.md (--template feature)
---

# /saymd-feature

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**Needs the user's own keys and ffmpeg:** before the first recording, run `saymd doctor --json`. Go on only if `stt.keySet` is true, `structure.mode` is `llm` and `ffmpeg.found` is true. Otherwise stop and tell the user what is missing: one Groq, Gemini, OpenAI or OpenRouter key covers everything (with a Deepgram or ElevenLabs key for speech, one of those four is needed too). The user adds keys themselves with `saymd setup` in their own terminal; never run it for them or ask for a key in this chat. Keep `SAYMD_NO_DOWNLOAD=1` in front of the recording commands: it makes saymd stop rather than download anything. If saymd stops, relay its message and don't work around it.

**Who writes the spec:** saymd sends the audio to the user's speech-to-text provider and the transcript to the user's Gemini, OpenAI, Groq or OpenRouter account, and that provider's model writes the spec, not Claude.

1. Run:

```bash
SAYMD_NO_DOWNLOAD=1 saymd -o .ai/prompt.md --structure llm --template feature
```

Or: `SAYMD_NO_DOWNLOAD=1 saymd --file idea.m4a -o .ai/prompt.md --structure llm --template feature`

2. Open / `@` `.ai/prompt.md`.
3. Confirm the feature Objective, then ask whether to implement.

If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. Once it is available, the user runs `saymd setup` in their own terminal and adds their key; then retry.
