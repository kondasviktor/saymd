---
name: saymd-split
description: Split one long voice memo into ordered task files in .ai/tasks/, grounded in this repo (Pro --split --ground)
---

# /saymd-split

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**Needs the user's own keys and ffmpeg:** before the first recording, run `saymd doctor --json`. Go on only if `stt.keySet` is true, `structure.mode` is `llm` and `ffmpeg.found` is true. Otherwise stop and tell the user what is missing: one Groq, Gemini, OpenAI or OpenRouter key covers everything (with a Deepgram or ElevenLabs key for speech, one of those four is needed too). The user adds keys themselves with `saymd setup` in their own terminal; never run it for them or ask for a key in this chat. Keep `SAYMD_NO_DOWNLOAD=1` in front of the recording commands: it makes saymd stop rather than download anything. If saymd stops, relay its message and don't work around it.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro), with a recording or the mic:

```bash
SAYMD_NO_DOWNLOAD=1 saymd --split --ground --file walk.m4a
```

Without `--file` it records from the mic (Enter to stop; up to 10 minutes). `--dry-run` previews the tasks without writing.

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Open / `@` `.ai/tasks/README.md`, list the tasks in run order in one line each, then open the first task whose `depends_on` are all done and ask whether to start it.

If an `@path` is flagged under **Open questions** as missing, ask the user about it before implementing that part.

If saymd says it needs an LLM key, relay that and stop; the user adds the key themselves.
