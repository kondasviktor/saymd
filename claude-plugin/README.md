# saymd for Claude Code

Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.

This folder is the saymd plugin as submitted to the Claude plugin directory: the `/saymd` commands and the
`saymd` skill. They run the saymd CLI installed on your machine; install it first from https://github.com/kondasviktor/saymd#start-here--free.

Install the plugin (Claude Code):

    /plugin install saymd --marketplace kondasviktor/saymd

Commands: `/saymd`, `/saymd-feature`, `/saymd-bug`, `/saymd-plan` (Free) and `/saymd-split`, `/saymd-inbox`,
`/saymd-continue`, `/saymd-review`, `/saymd-out` (Pro, license-gated in the CLI).

## Data and privacy

The plugin itself makes no network calls. Its commands run the saymd CLI on your machine, which sends data off
your machine only as follows:

- **Speech-to-text (Free and Pro Local):** your audio goes to the provider you configured with your own key
  (Groq, Google Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter), under that provider's terms. saymd.app never
  receives your audio, transcripts or prompt files from the CLI. Keys stay in `~/.saymd/config.json`.
- **Pro activation:** `saymd activate` sends your activation code to saymd.app.
- **Pro Cloud only:** `saymd inbox sync` and `saymd project add` contact saymd.app with your license key and a
  project name, plus, only if you opt in, a map of the repo (file paths, package and schema names) so specs can
  reference real files.
- **Retention on saymd.app:** voice-note transcripts and specs until you sync or discard them, at most 30 days;
  repo maps until you delete them or the project; license records as business records. Audio is never stored.
  Nothing is used to train models.

Full policy: https://saymd.app/privacy.html

Generated from the repo's `commands/` and `skills/` by `scripts/build-claude-plugin.js`; edit those, not this folder.

MIT · https://saymd.app · https://github.com/kondasviktor/saymd
