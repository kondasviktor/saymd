# saymd

**Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.**

Free MIT CLI — **no API key needed**: it transcribes on your machine and your coding agent writes the spec. Or bring your own speech-to-text key (**BYOK**) for best accuracy. Pro adds ordered task files, repo grounding and an MCP server; Pro Cloud adds a Telegram voice inbox. Works with Cursor · Claude Code · Codex · GitHub Copilot · Antigravity CLI · OpenCode. Pro is a **separate proprietary package** (`@saymd/pro`) — not in this package.

### Free includes

- **No account, no key:** local Whisper (audio stays on your machine); your coding agent structures the draft
- Mic **or** `--file` audio
- **85+ languages** with auto-detect (output stays in the language you spoke)
- Exact models: `whisper-large-v3-turbo` (Groq), `gemini-transcribe-1`, `gpt-transcribe`, `nova-3`, `scribe_v3`
- Templates: `feature`, `bug`, `plan`

## Start here — Free

```bash
npx saymd@1.1.0 -o .ai/prompt.md --template feature
```

The first run asks once and fetches the speech engine (~19 MB), the Whisper model (574 MB) and, if you have none, ffmpeg into `~/.saymd`. Speak, press **Enter** to stop, then `@` `.ai/prompt.md` in Cursor, Claude Code, Codex, Copilot, Antigravity CLI, OpenCode, or any agent that can read Markdown. With no LLM key the file is a draft (`saymd: draft`) that your agent rewrites into the spec. Later runs start at once and work offline.

**Better accuracy (optional):** `npx saymd@1.1.0 setup` adds a key (Groq: free tier, no card). With a key saymd also structures the spec itself. `npx saymd@1.1.0 doctor` checks everything.

## Local mode — no key

| What | Where | Size |
|------|-------|------|
| Speech engine (whisper.cpp, prebuilt) | `~/.saymd/engine` | ~19 MB |
| Model `whisper-large-v3-turbo` (default) | `~/.saymd/models/` | 574 MB |
| ffmpeg, only if none is installed | `~/.saymd/bin/` | 29–64 MB |

```bash
saymd models                          # list (* = used)
saymd models pull [id|ffmpeg]         # fetch now; whisper-small (190 MB), whisper-large-v3 (1.1 GB)
saymd config set provider local       # local even when you have a key
saymd config set model whisper-small
```

Pinned by SHA-256, resumable. `SAYMD_NO_DOWNLOAD=1` never fetches; `SAYMD_LOCAL_MODEL`, `SAYMD_FFMPEG`, `SAYMD_DEBUG=1`. Best on English and major European languages and Japanese; for smaller languages pass `--lang` or add a key. `--structure auto|llm|agent` chooses who writes the spec. The fetched ffmpeg (Martin Riedl macOS builds, BtbN Linux builds) is a separate GPL program, not part of this package.

Default output (no `--template`): **Objective / Context / Instructions / Constraints**.

## Languages — Free (85+)

Auto-detect across **85+** input languages. Free Markdown is written in the **same language you spoke**.

```bash
saymd --lang hu          # optional hint if auto-detect is wrong
saymd --out en           # Pro: speak one language, write another
```

## Templates — Free

| `--template` | Headings |
|--------------|----------|
| `feature` | Objective, Context, Instructions, Constraints, Acceptance criteria |
| `bug` | Objective, Context, Steps to reproduce, Expected / Actual |
| `plan` | Objective, Context, numbered Steps, Constraints, Open questions |
| _(none)_ | Objective, Context, Instructions, Constraints |

```bash
saymd --template bug -o .ai/bug.md
saymd --file idea.m4a --template feature -o .ai/feature.md
```

Audio: mp3, m4a, wav, ogg, opus, flac, webm, aiff, caf, mp4, mov

## Recording

Enter to stop. Free: max **60s** per take. Pro: default 120s, max 10 min.

## BYOK providers (exact models)

You pay the STT provider. Keys in `~/.saymd/config.json` (0600) or env — never printed by `saymd config`.

| `--provider` | Exact model ID |
|--------------|----------------|
| `groq` (start here: free tier, no card) | `whisper-large-v3-turbo`; structures with `openai/gpt-oss-120b` |
| `gemini` | `gemini-transcribe-1` (or `--model gemini-3.5-transcribe`); structures with `gemini-3.5-flash-lite` |
| `openai` | `gpt-transcribe`; structures with `gpt-6-luna` |
| `deepgram` | `nova-3` (speech only: your agent structures, or add Gemini, OpenAI or Groq) |
| `elevenlabs` | `scribe_v3` (speech only: same as Deepgram) |
| `openrouter` | `google/gemini-3.5-transcribe`; any model with `--model` |
| `local` | `whisper-large-v3-turbo` on your machine, no key |

```bash
saymd setup
saymd config set provider openai
saymd config set model elevenlabs/scribe-v2      # with --provider openrouter
saymd --provider openrouter --model openai/gpt-transcribe --file memo.m4a
saymd --provider deepgram --file meeting.wav
```

## Pro

`--split`, `--ground`, `saymd mcp`, `--continue`, `--review`, `--out`, `.saymd/vocab.txt`, and longer recordings require **Pro Local** (€49 one-time). **Pro Cloud** (€9/mo or €79/yr) adds the Telegram voice inbox with no API key. [saymd.app/pricing](https://saymd.app/pricing.html)

```bash
saymd activate <activation-code>
saymd --split --ground --file walk.m4a   # ordered task files in .ai/tasks/ with depends_on
saymd --ground -o .ai/prompt.md          # spec with real @paths, checked against disk
saymd mcp config claude                  # agent settings; tools: list_tasks, get_item, mark_done, list_inbox
saymd --continue .ai/prompt.md
saymd --review .ai/prompt.md
saymd --out en
saymd project add --map                  # Pro Cloud: register this repo for Telegram voice notes
saymd inbox sync                         # Pro Cloud: pull Telegram specs/tasks into .ai/inbox/ and .ai/tasks/
```

## Privacy

Local mode: audio never leaves your machine. With a key: audio goes only to the provider you chose, with your key. [Privacy](https://saymd.app/privacy.html)

## Platforms

macOS + Linux. Windows: WSL or `--file` only. Node 24+. ffmpeg is used if installed, otherwise fetched automatically.

```bash
saymd help
saymd --help
saymd doctor
```

## How you can help

- ⭐ [Star on GitHub](https://github.com/kondasviktor/saymd)
- ✉️ [Vibe Coder's Life newsletter](https://vibecoderslife.com/?utm_source=npm&utm_medium=readme&utm_campaign=saymd#subscribe-email)
- ☕ [Buy Me a Coffee](https://buymeacoffee.com/kondasviktor)

Full docs: [github.com/kondasviktor/saymd](https://github.com/kondasviktor/saymd)
