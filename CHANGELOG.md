# Changelog

## 1.1.0 — zero config

saymd now runs with no account and no API key: `npx saymd` transcribes on your machine and your coding agent writes the spec. Keys still win when you have them, and nothing changes for you if you already use one.

**Local transcription (new `local` provider)**

- Whisper large-v3-turbo (q5_0, 574 MB) through whisper.cpp, fetched once into `~/.saymd` with your OK (asked once in a terminal; an agent gets one line). Audio never leaves the machine; later runs work offline.
- `saymd models` lists, `models pull [id|ffmpeg]` fetches, `models remove` deletes. Also `whisper-small` (190 MB) and `whisper-large-v3` (1.1 GB).
- Downloads are pinned by SHA-256, resume after an interruption, check free disk space, and a corrupted model is deleted instead of loaded.
- A local transcript that is empty, far too short or looping stops the run with a hint (`--lang`, or a key) instead of becoming a wrong spec.
- `SAYMD_NO_DOWNLOAD=1`, `SAYMD_LOCAL_MODEL`, `SAYMD_DEBUG=1`.

**Your coding agent structures the spec**

- With no LLM key, saymd writes a draft (`saymd: draft`): the transcript plus the structuring rules saymd itself uses. The skill and slash commands have the agent rewrite it into the spec (`saymd: spec`), checking names against the repo.
- `--structure auto|llm|agent` and `saymd config set structure`. `auto` uses your key when there is one.
- Deepgram or ElevenLabs alone now works (draft mode) instead of asking for a second key.
- `--raw` no longer needs or calls an LLM.
- Pro flags (`--split`, `--ground`, `--continue`, `--review`, `--out`) without an LLM key stop before recording, with a clear message.

**ffmpeg on demand**

- saymd uses your ffmpeg; with none, it fetches a pinned static build into `~/.saymd/bin` (signed Martin Riedl builds on macOS, BtbN builds on Linux, which record through PulseAudio/PipeWire). `SAYMD_FFMPEG` points at your own. ffprobe is no longer needed.

**Provider choice**

- No flag and no saved provider: the first key found (Gemini first), else local. A saved provider without its key falls back to local with one line saying so. `--provider groq` without a key still fails.

**Setup and doctor**

- `saymd setup` offers Local first, a cloud key second.
- `saymd doctor --json` for agents; doctor shows the ffmpeg source, the local engine and model, and who structures the spec. A missing key is no longer a failure.

**Package**

- Source maps are no longer published, so the package stays the size of 1.0.1 although it does more. The engine, models and ffmpeg are fetched at run time, never bundled.

## 1.0.1

- Gemini Transcribe 1 is the default Gemini speech model (about 37% cheaper than Gemini 3.5 Transcribe, same custom vocabulary).

## 1.0.0

- saymd v2: voice inbox for your repo. Free MIT CLI (mic or `--file`, 85+ languages, templates, BYOK providers); Pro Local (`--split`, `--ground`, `saymd mcp`); Pro Cloud (Telegram voice inbox).
