# saymd for Claude Code

Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.

The `/saymd` commands and the `saymd` skill work with saymd, the voice-to-spec tool, and open the Markdown
files it writes in `.ai/`.

Commands: `/saymd`, `/saymd-feature`, `/saymd-bug`, `/saymd-plan`, and with a saymd Pro license `/saymd-split`,
`/saymd-inbox`, `/saymd-continue`, `/saymd-review`, `/saymd-out`.

## Data and privacy

This plugin makes no network calls of its own. saymd sends data only as follows:

- **Speech-to-text (Free and Pro Local):** audio goes to the speech-to-text provider you chose, with your own key
  (Groq, Google Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter), under that provider's terms. saymd's server
  never receives your audio, transcripts, prompt files or keys.
- **Pro license:** the activation code is checked with saymd's server.
- **Pro Cloud only:** your license key, a project name and, only if you opt in, a map of the repo (file paths,
  package and schema names) go to saymd's server, so specs can reference real files.
- **Retention on saymd's server:** voice-note transcripts and specs until you sync or discard them, at most 30
  days; repo maps until you delete them or the project; license records as business records. Audio is never
  stored. Nothing is used to train models.

The full privacy policy is linked from this plugin's directory listing.

License: MIT
