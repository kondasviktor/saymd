import { FREE_MAX_SECONDS, PRO_MAX_MIC_SECONDS, PRO_UPGRADE_URL as PRO_URL } from './pro-gate.js';

const GITHUB = 'https://github.com/kondasviktor/saymd';
const PRIVACY = 'https://saymd.app/privacy.html';

/** Human onboarding — `saymd help` */
export function printStartHere(): void {
  console.log(`saymd — voice inbox for your repo. Voice notes become specs and task files any agent can pick up.

Start here — Free
─────────────────
1) saymd setup
   Choose a transcription provider and add your API key.
   Groq is recommended to start: free tier, no card needed.
   Clipboard or hidden paste — the key stays on this machine.

2) saymd doctor
   Checks ffmpeg, microphone, provider, and API key.

3) saymd -o .ai/prompt.md --template feature --seconds 30
   Speak naturally, then press Enter when finished.

Output: Objective / Context / Instructions / Constraints
(The raw transcript is not the main artifact — the structured spec is.)

Then open .ai/prompt.md and @ it in Cursor, Claude Code, Codex,
Antigravity CLI, Copilot, or any AI agent that can read Markdown.

Languages — Free
────────────────
Auto-detect, 85+ languages.
Markdown is written in the same language you spoke.

  saymd --lang hu          # optional hint if auto-detect is wrong
  saymd --out en           # Pro: speak one language, write the spec in another

Templates — Free
────────────────
Same audio in; different markdown out.

  --template feature    Objective, Context, Instructions, Constraints, Acceptance criteria
  --template bug        Objective, Context, Steps to reproduce, Expected / Actual
  --template plan       Objective, Context, numbered Steps, Constraints, Open questions
  (no --template)       Objective, Context, Instructions, Constraints

  saymd --template bug -o .ai/bug.md
  saymd --file idea.m4a --template feature -o .ai/feature.md

Supported audio: mp3, m4a, wav, ogg, opus, flac, webm, aiff, caf, mp4, mov

Recording
─────────
Press Enter to stop — you do not need to wait for the maximum.
Free: up to ${FREE_MAX_SECONDS} seconds per recording (default ${FREE_MAX_SECONDS}s)
Pro:  default 120 seconds, up to ${PRO_MAX_MIC_SECONDS / 60} minutes per recording
  --seconds 30             shorter first test

Providers — BYOK
────────────────
You pay the speech-to-text provider on your own account.

  Groq                     start here — free tier, no card
  Gemini                   most accurate across 85+ languages
  OpenAI                   gpt-transcribe
  Deepgram                 speech-to-text only (your coding agent structures the spec)
  ElevenLabs               speech-to-text only (Scribe v3; same)
  OpenRouter               one key for many models: --model google/gemini-3.5-transcribe,
                           elevenlabs/scribe-v2, openai/gpt-transcribe …

  saymd setup              configure or change provider / key
  saymd config             show current provider (never prints the key)
  saymd config set provider openai
  saymd config set model elevenlabs/scribe-v2   (per provider; default resets)

Who writes the spec
───────────────────
  auto (default)           your LLM key when one is set, otherwise your coding agent:
                           saymd writes a draft (transcript + instructions) and the agent
                           running saymd rewrites it into the spec, checking names in the repo
  --structure agent        always hand the draft to the agent (no LLM call)
  --structure llm          always structure with your key
  saymd config set structure <auto|llm|agent>

Pro Local — your own key, on this machine
─────────────────────────────────────────
  saymd activate <code>
      unlock Pro (the code is shown on the page after checkout)

  saymd --split --ground --file walk.m4a
      one long memo → ordered task files in .ai/tasks/ (01-db.md, 02-api.md …)
      with depends_on and real @paths from this repo

  saymd --ground -o .ai/prompt.md
      one spec that references real files, checked on disk

  saymd mcp config claude          (or cursor, codex, antigravity, vscode)
      let your agent pull the tasks itself: list_tasks, get_item, mark_done, list_inbox

  Also: --continue, --review, --out en, .saymd/vocab.txt, recordings up to ${PRO_MAX_MIC_SECONDS / 60} minutes

Pro Cloud — no API key, voice notes from your phone
───────────────────────────────────────────────────
  1) Send /link <activation code> to the saymd Telegram bot, then a voice note
  2) saymd project add --map     register this repo so notes can be grounded in it
  3) saymd inbox sync            pull ready notes into .ai/inbox/ or .ai/tasks/

  saymd project remove           delete this repo's project and map from saymd.app

Privacy
───────
Free and Pro Local: API keys stay on this machine (~/.saymd/config.json, mode 0600).
Audio goes only to the STT provider you chose, using your key; saymd.app never receives it.
Pro Cloud: saymd.app transcribes your Telegram notes without storing the audio, and
deletes a note once you sync or discard it, or after 30 days.
  ${PRIVACY}

Useful commands
───────────────
  saymd --help             full option list
  saymd doctor             check your installation
  saymd setup              configure or change provider / API key
  saymd activate <code>    activate Pro (downloads Pro automatically)
  saymd inbox sync         Pro Cloud: pull Telegram notes into this repo

  Pro     ${PRO_URL}
  GitHub  ${GITHUB}
`);
}

/** Conventional flag reference — `saymd --help` */
export function printHelp(): void {
  console.log(`saymd — voice inbox for your repo. Voice notes become specs and task files any agent can pick up.

Onboarding:  saymd help
Quick start: saymd setup && saymd doctor && saymd -o .ai/prompt.md --template feature --seconds 30

Usage
  saymd [--file audio] [options]
  saymd setup | doctor | help | config | --version
  saymd config set provider <groq|gemini|openai|deepgram|elevenlabs|openrouter>
  saymd config set model <model-id|default>
  saymd config set structure <auto|llm|agent>
  saymd activate <activation-code>   # downloads Pro into ~/.saymd automatically
  saymd mcp [--root dir] [--check]   # Pro: MCP server for agents (stdio)
  saymd mcp config [claude|cursor|codex|antigravity|vscode]   # agent settings for the MCP server

Free options
  --provider groq|gemini|openai|deepgram|elevenlabs|openrouter
  --model ID            STT model for this run, e.g. elevenlabs/scribe-v2 (OpenRouter)
  --template feature|bug|plan
                        feature: Objective, Context, Instructions, Constraints, Acceptance criteria
                        bug:     Objective, Context, Steps to reproduce, Expected / Actual
                        plan:    Objective, Context, numbered Steps, Constraints, Open questions
  -o, --output path     markdown path (default: .ai/prompt.md)
  --lang CODE           input language hint (auto-detect 85+; same language out)
  --seconds N           max seconds per recording (Enter to stop sooner)
                        Free default/max: ${FREE_MAX_SECONDS}s per recording
                        Pro default: 120s, max ${PRO_MAX_MIC_SECONDS / 60} min per recording
  --file path           mp3, m4a, wav, ogg, opus, flac, webm, aiff, caf, mp4, mov
  --structure MODE      auto (default): your LLM key if set, else a draft for your coding agent
                        agent: always write a draft · llm: always structure with your key
  --raw                 print the transcript only (no structuring, no LLM key needed)
  --stdout | --clipboard | --json | --diff | --dry-run

Pro options → ${PRO_URL}
  --continue [file]     merge new speech into an existing spec
  --review [file]       missing requirements, constraints, acceptance criteria
  --out CODE            cross-language output (e.g. speak HU, write EN)
  --split [dir]         one recording → ordered task files with depends_on + README index
                        (default dir: .ai/tasks; new tasks are numbered after existing ones)
  --ground              ground the spec in this repo: real @paths, checked against disk
  saymd project add     register this repo with Pro Cloud (--map uploads paths + headings, never code; --no-map deletes it)
  saymd project remove  delete this repo's project and map from saymd.app
  saymd inbox sync      pull Telegram voice notes into .ai/inbox/ (or .ai/tasks/ when split)
  saymd mcp             MCP server for agents: list_inbox, get_item, list_tasks, mark_done
                        (saymd mcp --check shows what it would serve)

BYOK: keys in ~/.saymd/config.json or env. Never paste keys into chat.
Privacy: ${PRIVACY}
`);
}

export function printNextAfterSetup(providerId: string): void {
  console.log(`
Next
────
  saymd doctor
  saymd -o .ai/prompt.md --template feature --seconds 30

Speak, press Enter, then @ the file in your agent.
Pro: saymd --split --ground --file memo.m4a  → ordered task files (${PRO_URL})

Provider saved: ${providerId}
`);
}
