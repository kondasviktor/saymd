# saymd for Claude Code

Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.

The `/saymd` commands and the `saymd` skill work with saymd, the voice-to-spec tool, and open the Markdown
files it writes in `.ai/`.

Commands: `/saymd`, `/saymd-feature`, `/saymd-bug`, `/saymd-plan`, and with a saymd Pro license `/saymd-split`,
`/saymd-inbox`, `/saymd-continue`, `/saymd-review`, `/saymd-out`.

## What it needs and runs

- **Written for saymd 1.1.0.** The commands call the `saymd` tool the user already has and check its version first.
- **Needs your own speech-to-text key** (Groq, Google Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter) and ffmpeg. You add
  the key in saymd's own setup, not in the chat.
- **No downloads:** outside this plugin, saymd also has a no-key mode that downloads a speech engine and model. This plugin does
  not use it. If no key is set it stops, and it starts every recording with `SAYMD_NO_DOWNLOAD=1`, which makes saymd refuse to
  download a speech engine, a model or ffmpeg.
- **Pro:** activating a Pro license, which you do yourself outside this plugin, downloads the saymd Pro package from saymd's
  server.

## Who writes the spec

- **With an LLM key** (Google Gemini, OpenAI, Groq or OpenRouter): saymd sends the transcript to that provider, and that
  provider's model writes the spec. Claude does not write it.
- **With only a Deepgram or ElevenLabs key:** saymd writes a draft holding the transcript, and Claude writes the spec from it.
- **Pro commands** (split, continue, review, out) always need an LLM key, so that provider's model writes the result.
- **Pro Cloud voice notes** are transcribed and written into specs by saymd's server, using Google Gemini models, or
  OpenRouter as a backup.

## Data and privacy

The plugin itself holds only text instructions. saymd sends data as follows:

- **Speech-to-text (Free and Pro Local):** audio goes to the speech-to-text provider you chose, with your own key (Groq, Google
  Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter), under that provider's terms.
- **Writing the spec (Free and Pro Local):** with an LLM key, the transcript goes to that provider, under its terms. Pro
  commands may also send it the existing spec, your project vocabulary or a map of the repo (file paths, package and
  schema names, headings of agent instruction files).
- On Free and Pro Local, saymd's server never receives your audio, transcripts, prompt files or keys.
- **Pro license:** the activation code is checked with saymd's server.
- **Pro Cloud only:** Telegram voice notes, your license key, a project name and, only if you opt in, a map of the repo go to
  saymd's server, so specs can reference real files.
- **Retention on saymd's server:** voice-note transcripts and specs until you sync or discard them, at most 30
  days; repo maps until you delete them or the project; license records as business records. Audio is never
  stored. Nothing is used to train models.

The full privacy policy is linked from this plugin's directory listing.

License: MIT
