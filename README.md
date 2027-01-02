# saymd

**Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.**

Talk it through on a walk; find the spec in your repo. The Free MIT CLI turns microphone speech or audio files into structured Markdown specs. **No API key needed:** it transcribes on your machine and your coding agent writes the spec. Add your own key (**BYOK**) any time for the best accuracy and automatic structuring. Pro splits a long memo into ordered task files grounded in your repo and serves them to agents over MCP; Pro Cloud adds a Telegram voice inbox with no API key.

**Works with:** Cursor · Claude Code · Codex · Grok Build · Grok Bot · GitHub Copilot · Antigravity CLI · OpenCode (and any agent that can `@` a Markdown file).

[![Codex / ChatGPT plugin](https://img.shields.io/badge/Codex%20%2F%20ChatGPT-Plugin%20Directory-412991?style=flat-square)](https://chatgpt.com/plugins/plugins_6aa7de5bf4f48191b8eb88fcf33e2f24)
[![Grok Build plugin](https://img.shields.io/badge/Grok%20Build-Community%20Directory-111111?style=flat-square)](https://grok-build.directory/plugins/saymd)
[![Grok Bot directory](https://img.shields.io/badge/Grok%20Bot-Community%20Directory-111111?style=flat-square)](https://grok-bot.directory/apps/saymd)
[![Antigravity CLI plugin](https://img.shields.io/badge/Antigravity%20CLI-Plugin-1a73e8?style=flat-square)](https://github.com/kondasviktor/saymd)

Pro (`--split`, `--ground`, `saymd mcp`, `--continue`, `--review`, `--out`, vocab, longer recordings) is a **separate proprietary package**. It is not in this repository. Removing a check in this CLI does not unlock Pro.

### Free includes

- **No account, no key:** local Whisper transcription (audio stays on your machine), and your coding agent structures the draft
- Mic **or** existing audio via `--file`
- **85+ input languages** with automatic detection
- Structured Markdown (not a raw transcript dump)
- Templates: `feature`, `bug`, `plan` (or default headings)
- Or your own key (BYOK) for best accuracy: `whisper-large-v3-turbo` (Groq), `gemini-transcribe-1`, `gpt-transcribe`, `nova-3`, `scribe_v3`, OpenRouter

## Start here — Free

One line, no setup:

```bash
npx saymd@1.1.0 -o .ai/prompt.md --template feature
```

1. **First run only:** saymd asks once, then fetches what it needs into `~/.saymd`: the speech engine (~19 MB), the Whisper model (574 MB) and, if you have none, ffmpeg. In a coding agent it says what it fetches and goes ahead.
2. **Speak** — press **Enter** to stop (you do not need to wait for the maximum), or pass an audio file with `--file`.
3. **@ the prompt** — open `.ai/prompt.md` in your agent. With no LLM key it is a **draft** (`saymd: draft`): the raw transcript plus instructions, and your coding agent rewrites it into the spec. The slash commands do that for you.

Later runs start at once and work offline.

**Better accuracy (optional):** add a key. Groq has a free tier with no card; Gemini is the most accurate across languages. With a key, saymd also structures the spec itself.

```bash
npx saymd@1.1.0 setup     # choose Local, or a provider and key (the key stays on this machine)
npx saymd@1.1.0 doctor    # ffmpeg, mic, speech-to-text and structuring
```

**Install once** so the `saymd` command works everywhere, including the Claude Code plugin and the Pro commands:

```bash
npm install -g saymd@1.1.0
```

![saymd --file demo](./assets/demo.gif)

## Install in Cursor / Claude / Codex / Grok / Antigravity

This repo is the plugin package (shared skill + slash commands). The Free CLI stays `npx saymd@1.1.0`.

| Agent | Install |
|-------|---------|
| **Cursor** | Clone or add this repo as a plugin; local: symlink into `~/.cursor/plugins/local/saymd`. Manifest: `.cursor-plugin/plugin.json` |
| **Claude Code** | `claude plugin marketplace add kondasviktor/saymd` then install **saymd**. The Claude plugin directory gets the `claude-plugin/` folder (Markdown and JSON only, runs an installed `saymd`), built by `node scripts/build-claude-plugin.js`. |
| **Codex** | Listed in the [OpenAI Plugins Directory](https://chatgpt.com/plugins/plugins_6aa7de5bf4f48191b8eb88fcf33e2f24) (ChatGPT + Codex). Manifest: `.codex-plugin/plugin.json` |
| **Grok Build** | [Community directory listing](https://grok-build.directory/plugins/saymd), or from GitHub: `grok plugin marketplace add kondasviktor/saymd` then install **saymd**. Official catalog PR pending ([xai-org/plugin-marketplace](https://github.com/xai-org/plugin-marketplace)). Manifest: `.grok-plugin/plugin.json` |
| **Grok Bot** | Open the [Grok Bot Directory listing](https://grok-bot.directory/apps/saymd) and choose **Add to Grok Bot** (community app; adds the saymd skill). |
| **Antigravity CLI** (`agy`) | `agy plugin install https://github.com/kondasviktor/saymd` (root `plugin.json` + `skills/`). |

Slash commands: `/saymd`, `/saymd-feature`, `/saymd-bug`, `/saymd-plan`, `/saymd-split` (Pro), `/saymd-inbox` (Pro Cloud), `/saymd-continue`, `/saymd-review`, `/saymd-out`.

Native loop: record or `saymd inbox sync` → `@` the spec or the next task → offer to implement. With Pro, connect `saymd mcp` (`saymd mcp config <agent>`) and the agent pulls the next task itself. Pro CTAs use `?utm_source=<agent>&utm_medium=plugin`.

The raw transcript is not the main artifact — the structured spec is.

Default output shape (no `--template`): **Objective / Context / Instructions / Constraints**.

## Local mode — no key

With no key (or after `saymd config set provider local`), saymd transcribes with [whisper.cpp](https://github.com/ggml-org/whisper.cpp) on your machine. Nothing is uploaded.

| What | Where | Size |
|------|-------|------|
| Speech engine (`@fugood/whisper.node`, prebuilt, Metal on Apple Silicon) | `~/.saymd/engine` | ~19 MB |
| Model (default `whisper-large-v3-turbo`, q5_0) | `~/.saymd/models/<id>/` | 574 MB |
| ffmpeg, only if none is installed | `~/.saymd/bin/ffmpeg` | 29–64 MB |

Every file is pinned by SHA-256 and checked after download; a broken download resumes, a corrupted model is deleted and fetched again. On an M-series Mac a minute of audio takes about 3 seconds.

```bash
saymd models                   # models, sizes, what is installed (* = used)
saymd models pull              # fetch now (e.g. before going offline, or in CI)
saymd models pull whisper-small            # 190 MB, English and major languages
saymd models pull whisper-large-v3         # 1.1 GB, a little better on harder languages
saymd config set provider local            # use local even when you have a key
saymd config set model whisper-small       # pick the local model
saymd models remove whisper-large-v3
```

| Env var | Effect |
|---------|--------|
| `SAYMD_NO_DOWNLOAD=1` | never fetch; fail with the command to run instead |
| `SAYMD_LOCAL_MODEL` | local model for this run |
| `SAYMD_FFMPEG` | path to the ffmpeg to use |
| `SAYMD_DEBUG=1` | show whisper.cpp's own log |

**Accuracy.** Whisper turbo transcribes English, German, Spanish, French, Italian, Portuguese, Polish and Japanese almost word for word. Smaller languages (Hungarian, for example) and mixed-language speech are harder: pass `--lang`, or add a key — Gemini is clearly better there. If a local transcript comes out empty, far too short or looping, saymd stops instead of writing a wrong spec.

**Structuring.** `--structure auto` (default) uses your LLM key when there is one, otherwise writes a draft for your coding agent. `--structure agent` asks for a draft even with a key; `--structure llm` requires a key. Save a default with `saymd config set structure agent`.

**ffmpeg.** saymd uses the ffmpeg you have. Without one it fetches a static build: on macOS the signed build from [ffmpeg.martin-riedl.de](https://ffmpeg.martin-riedl.de), on Linux [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds) (records through PulseAudio/PipeWire). Those builds are GPL-licensed programs that saymd runs separately; they are not part of the npm package. `saymd doctor` shows which ffmpeg is used.

## Languages — Free (85+)

saymd supports **more than 85 input languages** with **automatic detection**. On Free, every section of the Markdown is written in the **same language you spoke**.

Examples:

| You speak | Free output language | Optional flags |
|-----------|----------------------|----------------|
| English | English | _(auto)_ |
| Hungarian | Hungarian | `saymd --lang hu` if auto-detect is wrong |
| German | German | `saymd --lang de` |
| Mixed / unclear | Detected language | `--lang` hint |

```bash
saymd --lang hu -o .ai/prompt.md --template feature
saymd --file idea.m4a --lang de --template bug -o .ai/bug.md
```

**Pro only:** speak in one language, write the spec in another:

```bash
saymd --out en           # e.g. speak Hungarian → English Markdown
```

Conventional tech identifiers (REST, Stripe, PostgreSQL, `saymd`, …) may stay in English inside otherwise native-language prose.

## Templates — Free

Same audio in; different markdown out.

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

Supported audio: mp3, m4a, wav, ogg, opus, flac, webm, aiff, caf, mp4, mov

## Recording

Press **Enter** to stop — you do not need to wait for the maximum.

| Plan | Default | Max per recording |
|------|---------|-------------------|
| Free | 60s | 60s |
| Pro | 120s | 10 minutes |

```bash
saymd --seconds 30       # shorter first test
```

## Providers — BYOK (exact models)

**BYOK = Bring Your Own Key.** You create a key with the provider, paste it into `saymd setup`, and pay that provider directly. saymd never sells transcription credits.

All providers below are available on **Free**:

| `--provider` | Exact model ID | What it does |
|--------------|----------------|--------------|
| `groq` **(start here)** | `whisper-large-v3-turbo` | Speech-to-text **and** Markdown structuring (`openai/gpt-oss-120b`). Free tier, no card needed. Cheapest and least accurate of the five |
| `gemini` | `gemini-transcribe-1` (or `--model gemini-3.5-transcribe`) | Speech-to-text (Interactions API, with `saymd` and your Pro vocabulary as custom vocabulary) **and** Markdown structuring (`gemini-3.1-flash-lite`). Best all-round accuracy across 85+ languages. Transcribe 1 is the default since 1.0.1: about 37% cheaper than `gemini-3.5-transcribe`, with the same custom vocabulary |
| `openai` | `gpt-transcribe` | Speech-to-text **and** Markdown structuring (`gpt-6-luna`) |
| `deepgram` | `nova-3` | Speech-to-text only — your coding agent structures the draft, or add a Gemini, OpenAI or Groq key for automatic structuring |
| `elevenlabs` | `scribe_v3` | Speech-to-text only — same as Deepgram. 90+ languages |
| `local` | `whisper-large-v3-turbo` | On your machine, no key — see [Local mode](#local-mode--no-key) |
| `openrouter` | `google/gemini-3.5-transcribe` | One key for many models: pick any with `--model`, e.g. `elevenlabs/scribe-v2`, `openai/gpt-transcribe`, `deepgram/nova-3`. Also structures Markdown (`google/gemini-3.5-flash-lite`; `OPENROUTER_STRUCTURE_MODEL` overrides). The cost shown is OpenRouter's own figure |

```bash
saymd setup                              # Local, or pick a provider + paste key
saymd config                             # current provider and model (never prints the key)
saymd config set provider openai
saymd config set model elevenlabs/scribe-v2   # saved per provider (here OpenRouter); `default` resets it
saymd --provider openrouter --model openai/gpt-transcribe --file memo.m4a   # one run only
saymd --provider deepgram --file meeting.wav
```

Model overrides also work through env vars: `GROQ_TRANSCRIBE_MODEL`, `GEMINI_TRANSCRIBE_MODEL`, `OPENAI_TRANSCRIBE_MODEL`, `DEEPGRAM_TRANSCRIBE_MODEL`, `ELEVENLABS_TRANSCRIBE_MODEL`. `GROQ_STRUCTURE_MODEL` and `GEMINI_ENRICH_MODEL` change the structuring model for Groq and Gemini. When Gemini is busy (503 "high demand") or rate-limited, saymd retries each step up to 3 times with a short backoff; `GEMINI_FALLBACK_MODEL` names a second Gemini model for the structuring step when the first is still busy (none by default). Gemini transcription is biased towards about 180 common developer terms (MacBook, GitHub, Next.js, Supabase, OAuth…) so English names survive inside other languages; Pro vocabulary terms come first, and `SAYMD_BUILTIN_VOCABULARY=off` turns the built-in list off. `GROQ_BASE_URL`, `GEMINI_BASE_URL` and `OPENAI_BASE_URL` point a provider at a gateway.

Keys live in `~/.saymd/config.json` (mode **0600**) or environment variables:

- `GROQ_API_KEY`
- `GEMINI_API_KEY`
- `OPENAI_API_KEY`
- `DEEPGRAM_API_KEY`
- `ELEVENLABS_API_KEY`
- `OPENROUTER_API_KEY`

With no flag and no saved provider, saymd uses whichever key it finds (Gemini first), and local mode when there is none. A saved provider whose key is missing falls back to local with one line saying so.

Get keys: [Groq](https://console.groq.com/keys) · [Google AI Studio](https://aistudio.google.com/app/apikey) · [OpenAI](https://platform.openai.com/api-keys) · [Deepgram](https://console.deepgram.com/) · [ElevenLabs](https://elevenlabs.io/)

A typical ~60 second dictation is usually well under **$0.01** on your own key (provider pricing applies).

## Pro — when you need more

Two paid tiers at [saymd.app/pricing](https://saymd.app/pricing.html):

| | Price | Runs where | Adds |
|---|---|---|---|
| **Pro Local** | **€49 one-time**, 12 months of updates (keeps working after) | Your machine, your key | `--split`, `--ground`, `saymd mcp`, `--continue` / `--review` / `--out`, vocab, 10-minute recordings |
| **Pro Cloud** | **€9/month** or **€79/year**, cancel anytime | Hosted, no API key | Everything in Pro Local, plus the Telegram voice inbox (300 min/month fair use) and `saymd inbox sync` |

Pro Cloud includes Pro Local while it is paid.

Then:

```bash
saymd activate <activation-code>   # downloads @saymd/pro into ~/.saymd automatically
saymd --split --ground --file walk.m4a   # one long memo → .ai/tasks/01-db.md, 02-api.md … + README index
saymd --ground -o .ai/prompt.md    # one spec that references real @paths, checked against disk
saymd mcp config claude            # settings for Claude Code, Cursor, Codex, Antigravity CLI, VS Code
saymd --continue .ai/prompt.md     # add more speech; merge into the same spec
saymd --review .ai/prompt.md       # missing requirements, constraints, acceptance criteria
saymd --out en                     # speak one language → write the spec in another
```

- **`--split [dir]`** writes one task per pull request, foundations first, each with `depends_on` frontmatter and `status: todo`, plus a `README.md` index with the run order. A later split adds tasks after the existing ones; nothing is overwritten.
- **`--ground`** builds a local map of the repo — file paths (`.gitignore` respected), `package.json`, Prisma / SQL / OpenAPI names and `AGENTS.md` / `CLAUDE.md` headings, never source code — and puts it in the prompt. Every `@path` in the result is checked on disk; missing ones are flagged in **Open questions**.

- **`saymd mcp`** is an MCP server your agent starts in the repo. Tools: `list_tasks` (the queue in run order, with the next ready task), `get_item`, `mark_done` (sets `status: done`, updates the index, returns the next task) and `list_inbox` (voice specs in `.ai/inbox/` and `.ai/prompt.md`). Agents pull voice work themselves, no `@` tagging needed. `saymd mcp --check` shows what it would serve.

### Pro Cloud — voice notes from Telegram

With a Pro Cloud plan, send the saymd Telegram bot a voice note on a walk. It answers with the spec, plus buttons: **✂️ Split into tasks**, **📁 Project** (ground the spec in one of your repos) and **🗑 Discard**. Back at the laptop:

```bash
saymd project add --map   # register this repo; optionally upload its repo map (paths and names, never source code or the folder location)
saymd inbox sync          # pull ready notes into .ai/inbox/ (specs) or .ai/tasks/ (split notes); --dry-run to preview
saymd project remove      # delete this repo's project and map from saymd.app (--no-map on add deletes just the map)
```

Sync refreshes the uploaded map, writes each note once (a repeat sync never duplicates), then tells the server, which deletes the note's content. Notes never synced are deleted after 30 days.

`.saymd/vocab.txt` — project names, APIs, acronyms (one per line). Also biases Gemini transcription. Ignored on Free.

Pro implementation ships as `@saymd/pro` from a **private** repo. This MIT tree only has a dynamic import and a paywall message.

## Privacy

In local mode the audio never leaves your machine. With a key, the key stays on this machine and audio is sent only to the STT provider you chose, using your key. saymd does not receive your audio, transcripts, or prompt files. Pro Cloud is the exception you opt in to: Telegram voice notes are processed on saymd.app: audio is never stored, and a note's content is deleted once it is synced or discarded, or after 30 days.

[Privacy policy](https://saymd.app/privacy.html)

## Requirements

- Node 24+ (`node --version`)
- ffmpeg — used if installed, otherwise fetched automatically (macOS, Linux x64/arm64)
- macOS or Linux (Windows: WSL or `--file` only)
- Local mode: about 700 MB of disk for the engine, the default model and ffmpeg

```bash
saymd help                 # start-here guide (matches this README)
saymd --help               # full option list
saymd doctor               # check your installation (doctor --json for agents)
saymd models               # local speech models
saymd setup                # Local, or configure a provider / API key
saymd activate <code>      # activate Pro
```

## How you can help (please)

1. ⭐ **Star this repo** if saymd is useful — stars help other developers find a free, no-key voice-to-Markdown CLI, and they tell us the project is worth maintaining.
2. 🍴 **Fork it** when you want to experiment, fix a bug, or adapt the Free CLI for your workflow — Pro stays out of this tree on purpose.
3. 💻 **Try the Free CLI** — `npx saymd@1.1.0` with no key, then one short recording or `--file` clip, and [open an issue](https://github.com/kondasviktor/saymd/issues) if something breaks.
4. ✉️ **[Subscribe to the Vibe Coder's Life newsletter](https://vibecoderslife.com/?utm_source=github&utm_medium=readme&utm_campaign=saymd#subscribe-email)** for product updates and developer tooling write-ups — no need to live in GitHub to stay in the loop.
5. ☕ **[Buy Me a Coffee](https://buymeacoffee.com/kondasviktor)** if you want to support maintenance — optional tips help keep the Free MIT CLI updated.

Site + Pro: [saymd.app](https://saymd.app/?utm_source=github&utm_medium=readme&utm_campaign=saymd) · Hugging Face Space (pointer, not a demo): [kondasviktor/saymd](https://huggingface.co/spaces/kondasviktor/saymd)

## Repo layout

This repository is the **MIT CLI only** (`packages/cli` → npm package [`saymd`](https://www.npmjs.com/package/saymd)).

| Repo | Role |
|------|------|
| [`kondasviktor/saymd`](https://github.com/kondasviktor/saymd) | MIT CLI (this repo) |
| `kondasviktor/saymd-pro` | Private `@saymd/pro` — never MIT |
| `kondasviktor/saymd-app` | Private landing + Stripe (Vercel → [saymd.app](https://saymd.app)) |

See [docs/REPOS.md](./docs/REPOS.md).

## Develop

```bash
npm install
npm run build
npm test
node packages/cli/dist/cli.js doctor
```

Pro locally: build and `npm link` `@saymd/pro` from the private `saymd-pro` repo. Do not add a `file:` dependency in this package — that would ship a path to Pro source.

## License

- CLI (`saymd`): MIT
- `@saymd/pro`: proprietary (separate private repo; subscribers only)
