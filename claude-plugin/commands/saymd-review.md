---
name: saymd-review
description: Review .ai/prompt.md for gaps before implementation (Pro)
---

# /saymd-review

**Version:** this plugin is written for saymd 1.1.0. Check with `saymd --version`; if it prints another version, tell the user and ask before going on.

**Who writes the result:** this command needs a Gemini, OpenAI, Groq or OpenRouter key. saymd sends the text it works on (the transcript, and for some commands the existing spec or a map of the repo's file, package and schema names) to that provider, and that provider's model writes the result, not Claude.

1. Run (Pro):

```bash
saymd --review .ai/prompt.md
```

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Apply review findings: either update the markdown with the user, or ask to re-record with `/saymd-continue`.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
