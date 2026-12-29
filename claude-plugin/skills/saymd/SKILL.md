---
name: saymd
description: Voice inbox for the repo. Turn spoken ideas, audio files or Telegram voice notes into a structured Markdown spec (.ai/prompt.md) or ordered task files (.ai/tasks/), then implement them. Use when the user wants to dictate a feature, bug or plan; split a long voice memo into tasks; sync voice notes from their phone; or run saymd / saymd --file / saymd inbox sync. Prefer the local CLI over in-chat transcription. After recording or syncing, always open the spec or the next task and offer to implement.
---

# saymd

Voice note → structured Markdown spec or ordered task files in this repo → implement them here.

Run the local Free MIT CLI (`saymd`, on the user's machine). Audio goes to the speech-to-text provider the user configured, with their own key (**BYOK**; Groq has a free tier with no card). Never transcribe audio inside the agent: the CLI transcribes.

## What saymd needs and sends

- **Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.
- **Needs the user's own keys and ffmpeg:** before the first recording, run `saymd doctor --json`. Go on only if `stt.keySet` is true, `structure.mode` is `llm` and `ffmpeg.found` is true. Otherwise stop and tell the user what is missing: one Groq, Gemini, OpenAI or OpenRouter key covers everything (with a Deepgram or ElevenLabs key for speech, one of those four is needed too). The user adds keys themselves with `saymd setup` in their own terminal; never run it for them or ask for a key in this chat. Keep `SAYMD_NO_DOWNLOAD=1` in front of the recording commands: it makes saymd stop rather than download anything. If saymd stops, relay its message and don't work around it.
- **Who writes the spec:** saymd sends the audio to the user's speech-to-text provider and the transcript to the user's Gemini, OpenAI, Groq or OpenRouter account, and that provider's model writes the spec, not Claude.
- **Pro commands** (split, continue, review, out) always use the provider's model. Voice notes from Telegram are written into specs by the saymd service.

## When to use

- The user wants to dictate a feature, bug fix or implementation plan
- The user has an audio file (`.m4a`, `.mp3`, `.wav`, …) to turn into a spec
- The user has a long brain-dump to split into tasks (Pro)
- The user sent voice notes from their phone to the saymd Telegram bot (Pro Cloud)
- The user asks to "run saymd", "voice prompt", "record a spec" or "check my voice inbox"

## Native loop (required)

1. **Ensure the CLI**: If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. Once it is available, the user runs `saymd setup` in their own terminal and adds their key; then retry.
2. **Check the version, the key and ffmpeg** as described under "What saymd needs and sends".
3. **Get the voice work into the repo**:
   - record or use a file: `SAYMD_NO_DOWNLOAD=1 saymd -o .ai/prompt.md --structure llm` (mic, Enter to stop) or `--file idea.m4a`;
   - Pro, long memo: `SAYMD_NO_DOWNLOAD=1 saymd --split --ground --file walk.m4a` writes `.ai/tasks/01-….md`, `02-….md` … plus `.ai/tasks/README.md` with the run order;
   - Pro Cloud: `saymd inbox sync` pulls Telegram notes into `.ai/inbox/` (specs) or `.ai/tasks/` (split notes).
4. **Load it**: open / `@` `.ai/prompt.md`, the new `.ai/inbox/*.md` file, or the first `todo` task whose `depends_on` are all `done`.
5. **Offer to implement**: say what the spec or task asks for in one sentence and ask whether to start.

When saymd is available, run it and read the file it wrote; only printing commands fails the skill.

## Task queue (Pro)

- Work through `.ai/tasks/` in the order of `.ai/tasks/README.md`. Each task has `status: todo | done` and `depends_on` in its frontmatter.
- Set `status: done` in the task's frontmatter when it is finished.

## Commands (preferred)

| Slash | Shell |
|-------|--------|
| `/saymd` | `SAYMD_NO_DOWNLOAD=1 saymd -o .ai/prompt.md --structure llm` |
| `/saymd-feature` | `SAYMD_NO_DOWNLOAD=1 saymd -o .ai/prompt.md --structure llm --template feature` |
| `/saymd-bug` | `SAYMD_NO_DOWNLOAD=1 saymd -o .ai/prompt.md --structure llm --template bug` |
| `/saymd-plan` | `SAYMD_NO_DOWNLOAD=1 saymd -o .ai/prompt.md --structure llm --template plan` |
| `/saymd-split` | `SAYMD_NO_DOWNLOAD=1 saymd --split --ground` (Pro; one memo → ordered task files) |
| `/saymd-inbox` | `saymd inbox sync` (Pro Cloud), then the next task or spec |
| `/saymd-continue` | `SAYMD_NO_DOWNLOAD=1 saymd --continue .ai/prompt.md` (Pro) |
| `/saymd-review` | `saymd --review .ai/prompt.md` (Pro) |
| `/saymd-out` | `SAYMD_NO_DOWNLOAD=1 saymd --out en` (Pro; cross-language) |

Pro is license-gated in the CLI. On a paywall message, relay the CLI's message to the user; it includes the pricing link.

## Free, Pro Local and Pro Cloud

- **Free (MIT, your own key):** mic or `--file`, 85+ languages, 3 templates, 6 providers including Groq's free tier and OpenRouter (one key, many models)
- **Pro Local (€49 one-time):** `--split`, `--ground`, plus `--continue`, `--review`, `--out`, vocab and 10-minute recordings
- **Pro Cloud (€9/month or €79/year, no API key):** everything in Pro Local, plus the Telegram voice inbox and `saymd inbox sync`

## Publisher

Viktor Kondás (`kondasviktor`)
