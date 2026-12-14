# saymd for Claude Code

Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.

This folder is the saymd plugin as submitted to the Claude plugin directory: the `/saymd` commands and the
`saymd` skill. They run the saymd command-line tool on your machine.

Commands: `/saymd`, `/saymd-feature`, `/saymd-bug`, `/saymd-plan` (Free) and `/saymd-split`, `/saymd-inbox`,
`/saymd-continue`, `/saymd-review`, `/saymd-out` (Pro, license-gated in the CLI).

## Data and privacy

The plugin itself makes no network calls. Its commands run the saymd command-line tool on your machine, which
sends data off your machine only as follows:

- **Speech-to-text (Free and Pro Local):** your audio goes to the speech-to-text provider you configured with
  your own key (Groq, Google Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter), under that provider's terms.
  saymd's own server never receives your audio, transcripts or prompt files. Keys stay on your machine.
- **Pro license:** activating a license sends the activation code to saymd's server.
- **Pro Cloud only:** syncing the voice inbox and registering a project send your license key and a project name
  to saymd's server, plus, only if you opt in, a map of the repo (file paths, package and schema names) so specs
  can reference real files.
- **Retention on saymd's server:** voice-note transcripts and specs until you sync or discard them, at most 30
  days; repo maps until you delete them or the project; license records as business records. Audio is never
  stored. Nothing is used to train models.

Privacy policy: https://saymd.app/privacy.html

Generated from the saymd repository's commands and skills; edit those, not this folder.

License: MIT
