# Zero-config phase 0: spike results

18 Dec 2026 · branch `zero-config/spike` · spec: `docs/specs/zero-config.md` (on `zero-config/agent-structuring`)

Machine: MacBook with Apple M5, 17 GB, macOS 27.2, Node 26.13. No Linux run yet (no container runtime on this Mac).

## Decision status

**Engine: decided.** `@fugood/whisper.node` meets every engine requirement (section 1). Pin the exact version.

**Speed: not a concern.** With Metal on an M5, every model transcribes a 60 s clip in 0.7–4.1 s. The spec's limit was about 20 s.

**English: decided.** Every model gets 2–4% WER on the English clips.

**Default model: `whisper-large-v3-turbo` q5_0 (574 MB), as the spec proposed.** On a 27-clip set in 9 languages (section 3), turbo with the language hint averages 2–10% error on DE, ES, FR, IT, PT, PL, JA and EN, and 13–29% on Hungarian. The Hungarian errors are mostly spacing and hyphenation ("sötétmódkapcsoló", "rá kattintani"), which the agent or LLM structuring step absorbs. `large-v3` q5_0 is a few points better on Hungarian (6–21%) at about twice the disk, memory and time. Offer it as an opt-in model, not the default.

**Why the first Hungarian results were so bad.** The first test set was made with ElevenLabs `eleven_multilingual_v2`. Its Hungarian is the problem, not Whisper's. The same scripts in the same voices (Levente, Vivianna), regenerated with `eleven_v4`, went from 52–169% to 13–15% error with turbo. Auto-detection also recovered: all three `eleven_v4` Hungarian clips were detected as `hu` (before: `sk`, `la`, `en`). The old clips are kept in the set as a stress test for hard-to-recognize speech.

**Parakeet v3: not a default.** It is the fastest (under 1 s per minute) and good on clean European speech, but it does not support Japanese (142–147% error), fell apart on one noisy Spanish clip (102%), and has no language hint.

**Still worth doing before release:** one run on 3–4 of Viktor's own recordings, with `GROQ_API_KEY` set as a cloud yardstick. Synthetic speech is cleaner than a real microphone, so treat these numbers as an upper bound.

## 1. Engine: `@fugood/whisper.node`

| Requirement | Result |
| --- | --- |
| Prebuilt, no compiler | ✓ `npm i @fugood/whisper.node` pulls `@fugood/node-whisper-<platform>-<arch>` (9 MB on darwin-arm64). The postinstall only builds when `npm_config_build_from_source` is set. Prebuilds: darwin-arm64, darwin-x64, linux-x64, linux-arm64, win32-x64, win32-arm64 (+ CUDA/Vulkan variants, + a WASM fallback). |
| Metal on Apple Silicon | ✓ `useGpu: true`; the log shows the Metal library loading, and a 60 s clip takes ~3 s with turbo. |
| 16 kHz mono PCM input | ✓ `transcribeData()` takes s16le bytes, an `Int16Array` or a `Float32Array`. saymd's `normalizeAudio()` WAV can be passed as samples with no extra decoding. |
| Language detection + hint | ✓ `language: 'auto'` or an ISO code. Detection is unreliable for Hungarian (see results). |
| Initial prompt | ✓ `prompt` option (documented in the types as "Initial Prompt"). It hurts Hungarian (see results). |
| License | ✓ MIT. |
| Parakeet | ✓ `initParakeet()` runs Parakeet TDT 0.6B v3 GGUF through the same package (no language or prompt option). |

Watch-outs:
- `latest` on npm is a release candidate (`1.2.0-rc.3`, 1 Dec 2026). Pin the exact version in the manifest.
- The engine prints whisper.cpp logs to stderr (`whisper_full_with_state: auto-detected language …`). Use `toggleNativeLog(false)` or filter them in PR 3.
- Not verified on linux-x64 / linux-arm64: there is no container runtime on this Mac. CI or a Linux box must run `scripts/bench-local.mjs` once with `whisper-small` before PR 3 merges.

`sherpa-onnx-node` 2.0.4 also installs with no compiler (36 MB prebuild on darwin-arm64, Apache-2.0), but it has no initial-prompt support for Whisper, and the fugood binding already covers Parakeet. It was not benchmarked.

## 2. Models

Pinned to `ggerganov/whisper.cpp` revision `5359861c739e955e79d9a303bcbc70fb988958b1` and `ggml-org/parakeet-GGUF` revision `35156454d1a39de06863303dd209fd2bed6ee079`. URL: `https://huggingface.co/<repo>/resolve/<revision>/<file>`. Every SHA-256 below is the Hugging Face LFS id and was checked against the downloaded file.

| Id (proposed) | File | Bytes | SHA-256 |
| --- | --- | --- | --- |
| `whisper-large-v3-turbo` | `ggml-large-v3-turbo-q5_0.bin` | 574,041,195 | `394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2` |
| (q8 variant, not proposed) | `ggml-large-v3-turbo-q8_0.bin` | 874,188,075 | `317eb69c11673c9de1e1f0d459b253999804ec71ac4c23c17ecf5fbe24e259a1` |
| `whisper-large-v3` | `ggml-large-v3-q5_0.bin` | 1,081,140,203 | `d75795ecff3f83b5faa89d1900604ad8c780abd5739fae406de19f23ecd98ad1` |
| `whisper-small` | `ggml-small-q5_1.bin` | 190,085,487 | `ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb` |
| `parakeet-v3` | `ggml-parakeet-tdt-0.6b-v3-q4_k.bin` | 415,611,879 | `8b205b8b39c6535e153de6fb11c51db46125d45c4f16ba496fe41a0fe71b885e` |

Licenses: Whisper weights are MIT. Parakeet TDT 0.6B v3 is CC-BY-4.0 from NVIDIA (the GGUF repo says MIT); credit NVIDIA in the README if saymd offers it.


## 3. Benchmark

### 3a. Multilingual set (27 clips, 18 Dec)

Stored outside the repo in `~/saymd-bench/audio`; `README.md` there lists every clip, voice and TTS model. Each clip is 15–26 s, a developer describing a feature or a bug, with library names (Next.js, Prisma, React Query, Supabase, Vitest, NextAuth…). The script text is the reference.
- `eleven_v4`, new: DE, ES, FR, IT, PT, PL and JA (a feature and a bug each), plus three Hungarian clips with the first set's scripts and voices
- noisy copies (brown noise plus 50 Hz hum) of `de-feature` and `es-feature`
- the first set below (`eleven_multilingual_v2`, EN and HU), renamed `hu-mix-…` etc.

Error rate per file: WER, but CER (per character) for Japanese. `lang` means the language hint was sent, as with `saymd --lang`.

| File | turbo auto-detected | turbo plain | turbo lang | large-v3 plain | large-v3 lang | parakeet |
|---|---|---|---|---|---|---|
| de-bug | de | 0% | 0% | 0% | 0% | 0% |
| de-feature | de | 4% | 4% | 2% | 2% | 2% |
| de-noisy-feature | de | 2% | 2% | 2% | 2% | 2% |
| en-feature | en | 3% | 3% | 3% | 3% | 3% |
| en-plan | en | 4% | 4% | 1% | 1% | 4% |
| es-bug | es | 0% | 0% | 0% | 0% | 0% |
| es-feature | es | 2% | 2% | 2% | 2% | 3% |
| es-noisy-feature | es | 2% | 2% | 2% | 2% | 102% |
| fr-bug | fr | 2% | 2% | 0% | 0% | 0% |
| fr-feature | fr | 2% | 2% | 2% | 2% | 5% |
| it-bug | it | 2% | 2% | 4% | 4% | 4% |
| it-feature | it | 2% | 2% | 2% | 2% | 6% |
| pt-bug | pt | 0% | 0% | 0% | 0% | 4% |
| pt-feature | pt | 9% | 9% | 6% | 6% | 6% |
| pl-bug | pl | 0% | 0% | 0% | 0% | 0% |
| pl-feature | pl | 9% | 9% | 9% | 9% | 9% |
| ja-bug (CER) | ja | 2% | 2% | 2% | 2% | 147% |
| ja-feature (CER) | ja | 10% | 10% | 12% | 12% | 142% |
| hu-bug-v4 | hu | 13% | 13% | 13% | 13% | 15% |
| hu-feature-v4 | hu | 15% | 15% | 6% | 6% | 11% |
| hu-mix-nextjs-v4 | hu | 29% | 29% | 21% | 21% | 17% |
| hu-bug (v2 audio) | en | 169% | 100% | 110% | 31% | 71% |
| hu-feature (v2 audio) | sk | 93% | 63% | 78% | 80% | 67% |
| hu-mix-nextjs (v2 audio) | sk | 71% | 52% | 81% | 48% | 79% |
| hu-mix-stripe (v2 audio) | en | 85% | 79% | 98% | 51% | 87% |
| hu-noisy-mix-nextjs (v2 audio) | sk | 75% | 56% | 79% | 54% | 90% |

60 s clip: turbo 3.0 s, large-v3 4.0 s, Parakeet 0.9 s.

Turbo on `hu-mix-nextjs-v4` with the hint: "A Next.js App Routerben csináljunk egy új API rútot, ami a Prisma klienccel lekéri a felhasználó előfizetéseit. A bemenetet ZOD-dal validáljuk, és ha nincs bejelentkezve, adjon vissza 401-et. A frontenden React Query-vel töltsük be, a Use Query hook-kal, és a T-agint kártyákba…" Library names survive, except "Tailwind" ("T-agint"). The repo check in agent structuring is meant to fix exactly that.

Vocabulary prompt, re-tested on this set (turbo): mean 18% without it, 19% with it. Per file it moves by 2–4 points either way.

### 3b. First set (7 clips, `eleven_multilingual_v2`)


Test set: 7 clips, about 22–26 s each, plus a 60 s concatenation for timing. Generated with ElevenLabs `eleven_multilingual_v2`: Hungarian voices Levente and Vivianna, English voices Chris and Marina. The script text is the reference.
- 2 English (feature, plan)
- 2 Hungarian (feature, bug)
- 2 mixed Hungarian with library names (Next.js App Router, Prisma, Zod, React Query, useQuery, Tailwind; Stripe webhook, Supabase, Sentry, Vitest)
- 1 noisy copy of a mixed clip (brown noise plus 50 Hz hum)

The audio is not committed; regenerate it or use real recordings.

Passes:
- `plain`: language auto-detected, no prompt.
- `prompt`: auto-detection plus the first 40 `BUILTIN_VOCABULARY` terms as the initial prompt.
- `lang`: the language hint only, as with `saymd --lang hu`.
- `hint`: the language hint plus the prompt.

WER is word level, lowercased, punctuation stripped. That is harsh on Hungarian, where one wrong suffix makes a whole word wrong, so compare engines against each other, not against an absolute threshold.

Mean WER by group, plus the time to transcribe the 60 s clip:

| Engine · pass | EN (2) | HU (2) | Mixed HU/EN (2) | Noisy mixed (1) | 60 s clip |
| --- | --- | --- | --- | --- | --- |
| large-v3-q5_0 lang | 2% | 56% | 50% | 54% | 4.1 s |
| large-v3-q5_0 plain | 2% | 94% | 90% | 79% | 4.0 s |
| large-v3-turbo-q5_0 hint | 4% | 81% | 76% | 73% | 3.2 s |
| large-v3-turbo-q5_0 lang | 4% | 82% | 66% | 56% | 2.7 s |
| large-v3-turbo-q5_0 plain | 4% | 131% | 78% | 75% | 2.7 s |
| large-v3-turbo-q5_0 prompt | 4% | 82% | 77% | 73% | 3.1 s |
| large-v3-turbo-q8_0 lang | 4% | 76% | 66% | 67% | 2.6 s |
| large-v3-turbo-q8_0 plain | 4% | 124% | 81% | 73% | 2.7 s |
| parakeet-tdt-0.6b-v3-q4_k plain | 4% | 69% | 83% | 90% | 0.7 s |
| small-q5_1 hint | 2% | 64% | 65% | 71% | 0.9 s |
| small-q5_1 plain | 2% | 87% | 92% | 88% | 0.9 s |
| small-q5_1 prompt | 2% | 83% | 90% | 92% | 0.9 s |

What the transcripts show beyond the numbers:
- **Auto-detection fails on Hungarian.** Clips were detected as `sk`, `la`, `eu` or `en`. Once detected as English, turbo and large-v3 invent English text ("the Russian government sent a letter…", "I'll be able to get the rest of my life"). That is the 110–169% WER rows.
- **With the hint, library names mostly survive** (Stripe, webhook, Prisma, API, event ID). "Next.js" becomes "next j" and Supabase becomes "supabázeben". Agent structuring with the repo check (PR 1) is meant to fix exactly this.
- **Hallucinations.** turbo `lang` turned one HU clip into "Köszönöm szépen!". large-v3 `lang` turned hu-feature into fluent but unrelated Hungarian. PR 3 should treat a transcript much shorter than the audio, or one that repeats itself, as a failure and say so instead of writing a draft.
- **The vocabulary prompt** did not change English and made Hungarian worse (section 5).

Model load and memory, M5, Metal:

| Model | Disk | Load | Process RSS |
| --- | --- | --- | --- |
| small q5_1 | 190 MB | 6.1 s (first run: Metal shaders compiled cold) | 0.45 GB |
| parakeet v3 q4_k | 416 MB | 0.4 s | 0.6 GB |
| large-v3-turbo q5_0 | 574 MB | 0.5 s | 0.8 GB |
| large-v3-turbo q8_0 | 874 MB | 0.5 s | 1.15 GB |
| large-v3 q5_0 | 1,081 MB | 0.7 s | 1.6 GB |

q8_0 is no better than q5_0 on this set, so it is not worth 300 MB more. No Groq column: no `GROQ_API_KEY` on this machine.

## 4. ffmpeg sources

The spec asks for one pinned build per platform that can record and decode. Results, read from each build's published `formats.txt` / `codecs.txt`:

| Platform | Source | Capture | Decoders (aac, mp3, opus, vorbis, flac, pcm_s16le) + demuxers (mov/mp4, mp3, ogg, wav, matroska/webm, caf, aiff) | Pin |
| --- | --- | --- | --- | --- |
| darwin-arm64 | ffmpeg.martin-riedl.de, 9.1 release (signed zip, 28.6 MB) | ✓ avfoundation | ✓ all | `/download/macos/arm64/1795207104_9.1/ffmpeg.zip` · sha256 `1f66e9a690a7f1c9e60b012379f8869c11818d1797f45b21dbb2f2564ba61ae1` |
| darwin-x64 | same, 9.1 release (34.1 MB) | ✓ avfoundation | ✓ all | `/download/macos/amd64/1795212433_9.1/ffmpeg.zip` · sha256 `35b3d82cccc2c1d644d49d15f5e57eb913a08ef68f798042c90eecec62c51f1e` |
| linux-x64 | BtbN/FFmpeg-Builds `autobuild-2026-12-17-12-44`, n9.1 GPL (64.5 MB tar.xz) | ✓ **pulse only** (`--enable-libpulse`), no alsa | ✓ (standard BtbN GPL set; confirm with the check below) | `ffmpeg-n9.1-54-gc04ebf51dc-linux64-gpl-9.1.tar.xz` · sha256 `a1ca783619386ba677bc751b77d3835588e7f8a501004ca20d3fb241f8c9d3e6` |
| linux-arm64 | same (54.4 MB) | ✓ pulse only | ✓ | `ffmpeg-n9.1-54-gc04ebf51dc-linuxarm64-gpl-9.1.tar.xz` · sha256 `4d4aea8b6fd60129d610cc35db1de624ead05fc1f4d9cb50952df9c09fcb1d8a` |

Rejected:
- **Martin Riedl Linux builds**: no alsa or pulse input device, so they decode but cannot record.
- **johnvansickle.com**: the last release build is 7.0.2 (June 2024), with MD5 sums only.

Notes for PR 4:
- **Linux input.** saymd records with `-f alsa -i default` today. With a saymd-managed BtbN ffmpeg, use `-f pulse -i default`. PipeWire desktops provide the Pulse API, so this covers current Ubuntu and Fedora. Keep system ffmpeg first, as the spec says.
- **Pinning risk.** BtbN prunes old autobuild releases, so a pinned URL can disappear, and Martin Riedl's Intel Mac release builds stop in January 2027. The safest option is to mirror the four archives as assets on a saymd GitHub release, keeping the upstream SHA-256 values in the manifest.
- **Gatekeeper.** Martin Riedl's zips are signed, so clearing `com.apple.quarantine` should be enough. Confirm on first run.
- **Not run here.** The auto-mode classifier blocked running a downloaded ffmpeg binary in this session. Run this once on the Mac before PR 4:

```bash
mkdir -p /tmp/ff && cd /tmp/ff
curl -fLO https://ffmpeg.martin-riedl.de/download/macos/arm64/1795207104_9.1/ffmpeg.zip
shasum -a 256 ffmpeg.zip   # expect 1f66e9a6…ba61ae1
unzip -o ffmpeg.zip && xattr -d com.apple.quarantine ffmpeg 2>/dev/null
./ffmpeg -hide_banner -f avfoundation -i ':0' -t 3 -ar 16000 -ac 1 mic.wav   # expect the mic permission prompt once
./ffmpeg -hide_banner -i mic.wav -f null -   # decodes
```


## 5. Spec corrections for PR 3 and PR 4

- **`BUILTIN_VOCABULARY` as the Whisper prompt.** The first 40 terms are devices and cloud brands. On the multilingual set the prompt changes nothing on average (18% vs 19%). PR 3 can skip it, or send only repo terms such as package names. It is not worth the complexity until real recordings show a gain.
- **Language hint.** On clean `eleven_v4` audio auto-detection was right for all 9 languages. On the harder `eleven_multilingual_v2` Hungarian it failed (`sk`, `la`, `en`), and turbo then invented English text (169%) or hallucinated "Köszönöm szépen!". Whisper also detects one language per 30 s window, so on the 60 s HU→EN clip the Hungarian part came out as `[FOREIGN]`. PR 3 should pass `--lang` / project `in` when set, and setup can ask non-English speakers once. That is cheap insurance, not a hard requirement.
- **Hallucination guard.** Treat a transcript that is much shorter than the audio, or that repeats one sentence, as a failure and say so, instead of writing a draft.
- **Speed is not the constraint.** Turbo runs at an RTF of about 0.05 with Metal (60 s → about 3 s, against the spec's 20 s limit), and model load takes 0.5 s. The question is only quality.
- **The spec's ~600 MB figure** fits turbo q5_0 (574 MB). `large-v3` q5_0 is 1.08 GB.


## How to rerun

```bash
# engine and models live outside the repo
mkdir -p ~/saymd-bench && cd ~/saymd-bench && npm init -y && npm i @fugood/whisper.node@1.2.0-rc.3
# put ggml-*.bin models in ~/saymd-bench/models (URLs and SHA-256 above)
cd ~/Projects/saymd/cli && npm run build
GROQ_API_KEY=… node scripts/bench-local.mjs <audio-dir> --engine ~/saymd-bench --models ~/saymd-bench/models --out bench.md
```

A `<name>.txt` next to each audio file is its reference transcript (used for WER, or CER for ja/zh/ko/th). Start each file name with a two-letter language code (`hu-…`, `de-noisy-…`) so the `lang` and `hint` passes know the language.
