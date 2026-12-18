# saymd zero-config spec

17 Dec 2026 · Viktor Kondás

## Summary and decisions

saymd 1.1 runs with no API key and no system setup: `npx saymd` records, transcribes on the machine, and hands the transcript to the coding agent to structure. API keys stay supported as the upgrade path for best accuracy, and nothing changes for users who already have one.

**Why.** A developer on Discord bounced at the API-key screen and asked for local transcription with the coding agent doing the structuring. The Free tier only grows if the first run works with zero accounts.

**Goals**

- A first run with no `~/.saymd`, no keys and no ffmpeg ends with a usable `.ai/prompt.md`.
- Inside Claude Code, Cursor, Codex and the other plugins, `/saymd` produces a structured spec without any key.
- Audio never leaves the machine in local mode.
- Users with keys get exactly today’s behavior.
- `npx saymd` stays small: the speech engine, model and ffmpeg download only on first local use.

**Decisions (17 Dec 2026)**

| Topic | Decision |
| --- | --- |
| Free recording cap | Stays 60 s per take in local mode too. Longer takes remain Pro. |
| Default local model | Multilingual Whisper large-v3-turbo (quantized), covering the top world languages, not only HU/EN. Confirmed by the phase 0 benchmark. |
| Pro flags without a key | Later phase. `--split`, `--ground`, `--continue`, `--review`, `--out` still need an LLM key or Pro Cloud, with a clear message. |
| ffmpeg | Use system ffmpeg when present, otherwise download a static build into `~/.saymd/bin` on first need. |
| Branching | Work on `zero-config/*` branches as draft PRs. Nothing merges, publishes to npm or changes plugin listings until Viktor tests on the Mac. |

## How saymd works today

Three spots in `kondasviktor/saymd` (v1.0.1, main at `3ee1a6b`) block a keyless run, and all of them can be fixed without touching Pro or the cloud.

| Where | What happens now | Why it matters |
| --- | --- | --- |
| `packages/cli/src/cli.ts` `main()` | No STT key for the resolved provider: prints start-here and exits 1. | The very first run dies. This is the Discord bounce. |
| `packages/cli/src/config.ts` `resolveProvider()` | With no provider set, it defaults to `gemini`. | No keyless option exists. |
| `packages/cli/src/pipeline.ts` `runPipeline()` | Always calls `compileSpec()` (LLM structuring) before returning, even for `--raw`. | `--raw` needs an LLM key, and Deepgram/ElevenLabs users need a second key. |
| `packages/core/src/compiler/index.ts` `resolveCompilerProvider()` | Throws when no Gemini/OpenAI/OpenRouter/Groq key exists. | There is no “no LLM” path. |
| `packages/cli/src/audio.ts` | Shells out to system `ffmpeg` (mic via avfoundation/alsa, decoding, chunking) and `ffprobe` (duration). | A second hidden setup step on fresh machines. |

**Constraints the change must respect**

- `@saymd/core` is shared with Pro Cloud on Vercel (`saymd-app`). It must not gain native or heavy dependencies. Local transcription lives in the CLI package and is installed lazily.
- `SttProviderId` in core is used by the cloud. Do not add `local` to it; add a CLI-level provider type instead.
- Pro code stays in the private `saymd-pro` repo. The MIT CLI must not contain Pro logic.
- Node 24+ and ESM, as today. Tests run with `node --test` via `tsx`.
- Recording is macOS and Linux only today (Windows uses `--file` or WSL). That stays.
- An existing pattern to reuse: `pro-install.ts` downloads and installs `@saymd/pro` into `~/.saymd/node_modules`. The local engine follows the same idea.

## Target user flow

Every run makes two choices: who transcribes and who writes the spec. With no keys both new steps run; with keys, today’s path runs unchanged.

```
STT:        --provider / config key / any STT key → cloud provider (today)   else → local Whisper
Structure:  --structure agent, or no LLM key → draft for the coding agent
            LLM key → today's structured spec
```

Outside an agent, the draft file is still readable on its own, and the CLI suggests `saymd setup` for automatic structuring.

## Resolution logic

Two independent choices run on every take: who transcribes (STT) and who structures. Missing keys never cause an error unless the user explicitly asked for a keyed provider.

**STT provider** (new CLI type `CliSttProvider = SttProviderId | 'local'`)

1. `--provider <id>` given: use it. If it’s a cloud id and has no key, error as today.
2. `config.provider` is set and its key resolves: use it.
3. `config.provider` is `local`: use local.
4. Any cloud STT key resolves (env or config), in the current order of preference: use that provider (today’s behavior).
5. Otherwise: `local`. If `config.provider` named a cloud provider without a key, print one line: `No GROQ_API_KEY — transcribing locally instead. Add a key for best accuracy: saymd setup`.

**Structuring mode** (new flag `--structure auto|llm|agent`, config key `structure`, default `auto`)

| Mode | When `auto` picks it | Output |
| --- | --- | --- |
| `llm` | `resolveCompilerProvider` finds a keyed Gemini, OpenAI, OpenRouter or Groq | Today’s structured spec, unchanged |
| `agent` | No LLM key resolves | A draft file: raw transcript plus structuring instructions for the coding agent (see next section) |

- `--structure llm` with no LLM key: error with `saymd setup` hint.
- `--structure agent` with a key: skip the LLM anyway (useful for privacy or cost).
- `--raw`: never structures. Prints the transcript and exits, with or without keys.
- `--json`, `--stdout`, `--clipboard`, `--dry-run`: work in agent mode and emit the draft.
- Pro flags (`--split`, `--continue`, `--review`, `--out`, `--ground`) with no LLM key: exit 1 before recording with `--split needs an LLM key (saymd setup) or Pro Cloud. Agent mode for Pro features is coming.`
- Cost line: local runs print `Audio: 0.8 min · local (whisper-large-v3-turbo) · $0`. Agent structuring adds no cost line.

## Agent structuring mode

In agent mode the CLI writes a draft to the usual output path (`.ai/prompt.md`), and the coding agent rewrites it in place into the same spec the LLM path produces. The agent can see the repo, so it can correct misheard library and file names that a remote LLM cannot.

**Draft file format.** Frontmatter marks it as a draft; the instructions come from the same rules the LLM uses, so both paths stay in step.

```markdown
---
saymd: draft
template: feature
language: hu
stt: local/whisper-large-v3-turbo
created: 2026-12-17T18:40:00Z
---

<!-- saymd draft: a raw voice transcript. Coding agent: rewrite this whole file
     into the spec described under "How to structure", then delete this comment,
     the transcript and the instructions. Change saymd: draft to saymd: spec. -->

## Transcript

(raw transcript, ASR-normalized)

## How to structure

(generated from templatePrompt + freeCompilerRules, phrased as Markdown sections
 instead of JSON: Objective, Context, Instructions, Constraints,
 Acceptance criteria, Open questions — per template)

Repo check: fix identifiers the speaker clearly meant (package, file, framework
names) only when the repo confirms them. Never invent details; put gaps in
Open questions.
```

**Implementation**

- New pure function in core: `agentStructuringBrief(template: TemplateId): string`. It reuses `templatePrompt()` and `freeCompilerRules()` and swaps the JSON schema hint for the Markdown headings that `sectionsToMarkdown()` emits, so the agent’s output parses with `parseMarkdownSections()`.
- New core function `renderDraft({ raw, template, language?, stt, created })` returns the file above. No new dependencies.
- `runPipeline()` returns early with the draft when mode is `agent`; `SaymdResult` gains `draft: true`.
- CLI output after writing a draft: `Wrote .ai/prompt.md (draft — your coding agent structures it)`. In a TTY, add one hint line: `No agent? Add a key for automatic structuring: saymd setup`.
- The language rules (write in the transcript language, keep tech identifiers in English, never name the speaker’s product) go into the brief unchanged.

**Skill and command behavior** (every agent surface: `skills/saymd/SKILL.md`, `claude-plugin/`, `copilot-plugin/`, `commands/*.md`)

1. Run the CLI as today.
2. Read the output file. If its frontmatter says `saymd: draft`, follow its “How to structure” section: rewrite the file in place, check identifiers against the repo, set `saymd: spec`.
3. Then do the existing step: summarize the objective in one sentence and ask whether to implement.
4. Reword “Never transcribe inside the agent” so it still holds: the agent never transcribes audio, it only structures text the CLI wrote.

The MCP server (Pro) needs no change in this delivery. `get_item` simply returns the draft text if a draft is unstructured.

## Local transcription

Local STT is a new `local` provider in the CLI, backed by whisper.cpp through a Node binding that installs lazily into `~/.saymd`, with Whisper large-v3-turbo as the default model. Phase 0 confirms the binding and model before any build work.

**Engine requirements** (phase 0 picks the binding that meets all of them)

- Prebuilt binaries for darwin-arm64, darwin-x64, linux-x64 and linux-arm64; win32-x64 is a bonus. No compiler at install.
- Metal on Apple Silicon.
- Takes a 16 kHz mono WAV or PCM buffer. The CLI already produces exactly this in `normalizeAudio()`.
- Automatic language detection plus an optional language hint (`--lang`).
- An initial-prompt option for vocabulary biasing.
- MIT or Apache license.

**Candidates to test, in order**

| Package | Platforms | Notes |
| --- | --- | --- |
| [`@fugood/whisper.node`](https://www.npmjs.com/package/@fugood/whisper.node) | macOS arm64 (Metal) and x64, Linux and Windows x64/arm64 | whisper.cpp; also runs Parakeet v3. MIT. Initial prompt for Whisper not documented: verify. |
| [`sherpa-onnx-node`](https://k2-fsa.github.io/sherpa/onnx/javascript-api/install.html) | Linux, macOS, Windows prebuilt | ONNX Runtime; Whisper, Parakeet, Moonshine. Apache-2.0. Hotwords only for transducer models, so no Whisper vocabulary biasing. |
| [`whisper-cpp-node`](https://www.npmjs.com/package/whisper-cpp-node) | macOS arm64, Windows x64 only | No Linux. Fallback only. |

**Models** (a manifest in the CLI pins each by URL, byte size and SHA-256)

| Id | Use | Languages | Approx. size |
| --- | --- | --- | --- |
| `whisper-large-v3-turbo` | Default | 99, including the top world languages | \~0.55–1 GB, depending on quantization |
| `whisper-small` | Low disk or slow CPU | 99, weaker on mixed-language speech | \~0.2–0.5 GB |
| `parakeet-v3` | Optional, if the engine supports it | 25 European languages, incl. Hungarian | \~0.36–0.67 GB |

Phase 0 records the exact file and size for each and writes them into the manifest. Selection: `--model <id>`, `saymd config set model <id>` (stored per provider, as today), or `SAYMD_LOCAL_MODEL`.

**Downloads** (one module, `packages/cli/src/local/downloads.ts`, shared with ffmpeg)

- Location: engine in `~/.saymd/node_modules`, models in `~/.saymd/models/<id>/`, ffmpeg in `~/.saymd/bin/`.
- Interactive TTY: ask once, `Download local speech model whisper-large-v3-turbo (~600 MB) to ~/.saymd/models? [Y/n]`, then show a progress bar on stderr.
- Non-interactive (an agent running the CLI): download without asking, print progress lines to stderr. `SAYMD_NO_DOWNLOAD=1` turns this off and exits with the command to run.
- `saymd models pull [id]` pre-downloads; `saymd models list` shows installed, size and default; `saymd models remove <id>` deletes.
- Download to `<file>.part`, resume with HTTP Range, verify SHA-256, then rename. A checksum mismatch deletes the file and fails loudly.
- Check free disk space before starting; need size + 10%.
- Agents often time out long commands (Claude Code’s default is 2 minutes). The skill runs `saymd doctor --json` first and, when the model is missing, runs `saymd models pull` with a long timeout before recording.

**Vocabulary**

- Whisper’s initial prompt holds roughly 224 tokens. Build it from the first \~40 terms of `BUILTIN_VOCABULARY` (already ordered by how often they’re misheard), plus Pro `.saymd/vocab.txt` terms first when licensed.
- Keep `normalizeKnownAsr()` on the local transcript, as for cloud providers.

**Long audio.** Free is capped at 60 s, so one pass is enough. Pro’s 10 to 20 minute files reuse `splitLongAudio()` chunks and join the text, as `chunkAndTranscribe` does today.

## ffmpeg on demand

The CLI keeps using ffmpeg for everything it does today, but finds it in this order: `SAYMD_FFMPEG` env, system `ffmpeg` on PATH, then `~/.saymd/bin/ffmpeg`, downloaded on first need through the same downloader.

- **Resolver.** Replace every `spawn('ffmpeg', …)` and `which ffmpeg` in `audio.ts` and `doctor.ts` with `resolveFfmpeg(): Promise<string>`. The download prompt and `SAYMD_NO_DOWNLOAD` behave as for models.
- **Drop ffprobe.** `probeDuration()` is only called on WAV files saymd itself wrote (16 kHz, mono, s16le). Read the duration from the WAV header instead (data bytes ÷ 32,000). Inputs keep going through `normalizeAudio()` first. This removes the second binary.
- **Static builds.** Phase 0 picks one pinned source per platform (URL + SHA-256 in the manifest) and checks that each build can: record from avfoundation (macOS) and alsa or pulse (Linux); decode m4a/AAC, mp3, ogg/opus, wav and webm; write pcm\_s16le WAV. A build that can decode but not record is not good enough.
- **macOS Gatekeeper.** A downloaded binary may be quarantined. Clear `com.apple.quarantine` on the file saymd wrote, and check that the first mic recording triggers the normal microphone permission prompt for the terminal.
- **License note.** Static ffmpeg builds are usually GPL. saymd downloads and runs ffmpeg as a separate program and does not bundle it in the npm package; mention the source and license in `saymd doctor` and the README.

## CLI, config, setup and doctor

Every change below is in `packages/cli` unless it says core.

| Area | Change |
| --- | --- |
| `cli.ts` `main()` | Delete the “no STT key → printStartHere + exit” block. Resolution handles it. Add `--structure`, and the `models` command (`pull`, `list`, `remove`). |
| `config.ts` | `SaymdConfig.provider` becomes `CliSttProvider`. New `structure?: 'auto' \| 'llm' \| 'agent'`. `resolveProvider()` implements the five-step order. `isSttProviderId()` accepts `local` at the CLI layer only. |
| `pipeline.ts` | Branch on provider: `local` calls the new local transcriber; others unchanged. Branch on structuring mode before `compileSpec()`. Return early for `--raw`. Pro-flag guard runs before recording. |
| `local/` (new) | `transcriber.ts` (engine load, model load, transcribe, timing), `manifest.ts` (pinned engine/model/ffmpeg URLs, sizes, SHA-256), `downloads.ts`, `models.ts` (pull/list/remove). The engine is imported dynamically so non-local runs never load it. |
| `audio.ts` | `resolveFfmpeg()`, WAV-header duration, no `ffprobe`. |
| `types.ts` | `SaymdResult.provider: CliSttProvider`, `draft?: boolean`, `estimatedCostUsd` = 0 for local. |
| core `compiler/` + new `draft.ts` | `agentStructuringBrief()`, `renderDraft()`, a `isDraft(markdown)` helper. Exported from `index.ts`. No new deps. |
| `setup.ts` | First screen: `1) Local — no account, audio stays on this Mac (~600 MB one-time download)` and `2) Cloud key — best accuracy (Groq free tier, no card)`, then today’s provider list. Choosing local sets `provider: local` and runs `models pull`. |
| `doctor.ts` | Report: ffmpeg source (system / saymd-managed / missing → will download), local engine installed, model installed + size, structuring mode that `auto` resolves to. New `--json` output for skills. Missing keys are no longer failures. |
| `help.ts` | Start-here leads with `npx saymd` (works with no setup). Keys move to “Better accuracy”. Document `--structure`, `models`, `SAYMD_NO_DOWNLOAD`, `SAYMD_LOCAL_MODEL`, `SAYMD_FFMPEG`. |
| Post-run Pro nudge | Unchanged, except not shown after a draft (it would point to `--continue`, which needs a key). |

**Version.** Bump `saymd` and `@saymd/core` to 1.1.0 and update every `npx saymd@1.0.1` pin in skills and commands.

## Skills, commands and copy

The root `skills/` and `commands/` stay the source of truth; `claude-plugin/` and `copilot-plugin/` are rebuilt from them with the existing scripts, and `npm run validate:plugins` must pass.

**Skill and command text**

- Add the draft step from the agent structuring section to `skills/saymd/SKILL.md` and all nine `commands/*.md`.
- Add a preflight step: run `saymd doctor --json`; if the local model is missing, run `saymd models pull` with a long timeout, then record.
- Replace “Free (MIT, BYOK)” with “Free (MIT): local transcription with no key, or your own key for best accuracy”.
- The Claude plugin build (`scripts/build-claude-plugin.js`) refuses URLs, `install`, `download`, `npm`, `npx` and `.json` in commands and skills. Write the new steps without those words (“fetch the speech model with `saymd models pull`”), and run `node scripts/build-claude-plugin.js --check`.
- Update the version pins: `npx saymd@1.0.1` becomes `npx saymd@1.1.0` in every file the build scripts read, plus `server.json`, the plugin manifests and `wrappers/huggingface/README.md`.

**README and help** (`README.md`, `packages/cli/README.md`)

- The quick start becomes one line: `npx saymd`. Keys move to a “Better accuracy” section.
- New “Local mode” section: what downloads, where it lives, sizes, `saymd models`, privacy (audio stays on the machine), and the ffmpeg source and license.
- Requirements: ffmpeg becomes “used if installed, otherwise fetched automatically”.

**Landing and pricing** (separate PR in `saymd-app`)

- Free tier: “No API key needed: local transcription, your coding agent writes the spec”. Keep BYOK as the accuracy upgrade.
- Setup block: `npx saymd`, then optional `saymd setup` for a key.
- Pro Local’s line “runs on your machine” now reads true end to end; say so.

**Launch follow-up.** Reply to the Discord commenter when 1.1.0 is published, and use the change as VCL newsletter content.

## Delivery plan

Five draft PRs in `kondasviktor/saymd` plus one in `saymd-app`. PR 1 ships value on its own and can start today; PRs 3 and 4 wait for the phase 0 decision.

| # | Branch | Scope | Depends on | Viktor tests on the Mac |
| --- | --- | --- | --- | --- |
| 1 | `zero-config/agent-structuring` | Structuring modes, draft format, `--raw` fix, Pro-flag guard, skill/command draft step | — | Run with a Groq key only and `--structure agent` in Claude Code; Deepgram-only key now works |
| 2 | `zero-config/spike` | Phase 0: engine, model and ffmpeg sources; benchmark script; a `docs/zero-config-spike.md` with results. No product code. | — | Run the benchmark on 6 own recordings; pick the default |
| 3 | `zero-config/local-stt` | `local` provider, manifest, downloader, `models` command, vocabulary prompt, setup/doctor | 1, 2 | Fresh `HOME`, no keys: `npx` the built CLI, record HU, EN and mixed |
| 4 | `zero-config/ffmpeg` | `resolveFfmpeg()`, static build download, WAV-header duration | 2 | Same, with ffmpeg removed from PATH |
| 5 | `zero-config/release` | README, help, skills pins, plugin rebuilds, 1.1.0 bump, changelog | 3, 4 | Full acceptance list below |
| 6 | `saymd-app` `zero-config/landing` | Free tier and setup copy | 5 | Preview build |

**Phase 0 spike: what it must answer** (time-box: one Claude Code session plus Viktor’s test run)

1. Which Node binding meets every engine requirement? Install it in a clean container for linux-x64 and on the Mac, with no compiler.
2. Does it accept an initial prompt for Whisper? If no binding does, record that and plan vocabulary through agent structuring only.
3. Exact model files, sizes and SHA-256 for `whisper-large-v3-turbo` and `whisper-small` (and `parakeet-v3` if supported).
4. Benchmark: `scripts/bench-local.mjs <dir>` transcribes every audio file with each local model and, when `GROQ_API_KEY` is set, with Groq, then writes a Markdown table of text, seconds and real-time factor. Viktor’s set: 2 Hungarian, 2 English, 2 mixed HU/EN with library names, one noisy.
5. One static ffmpeg source per platform that records and decodes as required, with pinned URL and SHA-256.

**Decision rule.** Keep `whisper-large-v3-turbo` as the default if a 60 s note transcribes in under about 20 s on an M-series Mac and the mixed HU/EN notes come out usable after agent structuring. Otherwise make `whisper-small` the default and offer turbo through `saymd models pull whisper-large-v3-turbo`.

## Acceptance criteria and tests

The release is done when every box below is ticked on Viktor’s Mac and in a clean linux-x64 container.

**Acceptance**

- [ ] Fresh `HOME`, no keys, ffmpeg not on PATH: `npx saymd` asks once, fetches engine, model and ffmpeg, records 60 s max, writes a draft `.ai/prompt.md`, exit 0.
- [ ] Same machine, second run: no prompt, no network calls (check with network off).
- [ ] In Claude Code with the plugin, no keys: `/saymd` ends with a structured `.ai/prompt.md` (`saymd: spec`, template headings) and the “implement?” question.
- [ ] Hungarian note: spec prose in Hungarian, tech terms in English, as the free rules require.
- [ ] With `GROQ_API_KEY` set: output and stderr match 1.0.1 for the same audio (regression).
- [ ] Deepgram key only: draft mode instead of the old “STT-only” error.
- [ ] `--raw` with no keys prints the transcript; no LLM call is made.
- [ ] `--split` with no LLM key exits 1 before recording, with the Pro message.
- [ ] `SAYMD_NO_DOWNLOAD=1` with nothing installed exits 1 and prints `saymd models pull`.
- [ ] A corrupted model file (wrong SHA-256) is deleted and reported, never loaded.
- [ ] `saymd doctor` and `saymd doctor --json` report engine, model, ffmpeg source and structuring mode; no missing-key failures.
- [ ] `npm run validate:plugins` and `node scripts/build-claude-plugin.js --check` pass.
- [ ] The published npm package size stays within 10% of 1.0.1 (engine and models are not in it).

**Automated tests** (no large downloads in CI)

- Unit, core: `agentStructuringBrief()` for each template contains the template’s headings and every free rule; `renderDraft()` round-trips through `isDraft()`; a hand-written structured version of a draft parses with `parseMarkdownSections()`.
- Unit, CLI: the five-step provider resolution and the `auto` structuring choice, as a table-driven test over env/config combinations; the Pro-flag guard; `--raw` never calls the compiler (inject a compiler that throws).
- Unit, downloads: resume from `.part`, checksum mismatch, disk-space check, `SAYMD_NO_DOWNLOAD` (mock `fetch` and the file system).
- Unit, audio: WAV-header duration matches ffprobe on fixtures; `resolveFfmpeg()` order.
- Local transcriber with a mock engine module (like `createMockProvider`), so the pipeline is tested without native code.
- Opt-in e2e: `SAYMD_LOCAL_E2E=1` fetches the smallest Whisper model and transcribes a 5 s fixture WAV. Run manually and in a weekly CI job, not on every push.
- Existing suites (`groq-e2e`, `gemini-e2e`, Pro `cli-e2e` with `SAYMD_CLI`) still pass.

## Out of scope, risks and open questions

**Out of scope for 1.1.0**

- Pro features through the agent (`--split`, `--ground`, `--continue`, `--review`, `--out` with no key). Next phase, with the agent instructions shipped inside `@saymd/pro`.
- Mic recording on Windows.
- The Mac desktop app and Apple’s on-device speech framework.
- Keyless transcription for Pro Cloud users from the CLI mic. Today `cloud.ts` only syncs the Telegram inbox.
- Streaming or live transcription while speaking.

**Risks**

| Risk | Mitigation |
| --- | --- |
| Local quality on mixed HU/EN and library names is below Gemini/Groq | Vocabulary prompt, agent fixes identifiers from the repo, benchmark gate, key stays one command away |
| \~600 MB first fetch feels heavy or times out inside an agent | Ask once in a TTY, `models pull` preflight in the skill, `whisper-small` fallback, resume support |
| Native binding breaks on a platform or Node version | Lazy install, so a failure only affects local mode; clear error pointing to `saymd setup` for a key |
| Static ffmpeg lacks a capture device or codec | Phase 0 checks each platform; system ffmpeg always wins |
| Agents skip the draft step and implement from the raw transcript | The draft’s HTML comment and “How to structure” section instruct the agent inside the file itself, not only in the skill |
| Plugin directory rejects new skill wording | Run `build-claude-plugin.js --check` in PR 1 and PR 5 |

**Open questions**

- Should local mode become the default even when a key exists, for privacy-minded users? Proposed answer: no; keys win, `saymd config set provider local` opts in.
- Does Pro Cloud’s “no API key needed” promise need the CLI mic to use managed transcription? Separate issue in `saymd-app`.
- Should `saymd setup` remove a stored key when the user switches to local? Proposed answer: keep keys, only change `provider`.

## Kickoff prompt for Claude Code

Paste this into Claude Code in the `saymd` repo, with this spec exported as Markdown to `docs/specs/zero-config.md`. Start PR 1 and PR 2 in two sessions; they don’t depend on each other.

```markdown
Read docs/specs/zero-config.md. It is the spec for saymd 1.1.0 "zero config".

Rules:
- Work on the branch named in the Delivery plan for the PR I give you, as a draft PR.
- Do not merge, publish to npm, change plugin listings or touch live Stripe.
- Do not add native or heavy dependencies to @saymd/core; local STT lives in packages/cli
  and is imported dynamically.
- Do not put Pro logic in this MIT repo.
- Keep behavior identical for users who have API keys; add a regression test for it.
- Run npm test, npm run typecheck and npm run validate:plugins before opening the PR.
- In the PR description, list every acceptance item this PR covers and how you checked it,
  plus anything I must test on my Mac.

Start with PR 1 (zero-config/agent-structuring). Before writing code, show me the plan:
files you'll change, the new types, and the draft file format you'll emit.
```

For PR 2, replace the last paragraph with: `Start with PR 2 (zero-config/spike). Produce docs/zero-config-spike.md and scripts/bench-local.mjs. No product code.`
