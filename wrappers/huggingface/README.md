---
title: saymd
emoji: 🎙️
colorFrom: blue
colorTo: indigo
sdk: static
pinned: false
license: mit
short_description: Voice inbox for your repo — specs and task queues for agents
tags:
  - cli
  - voice
  - markdown
  - prompt-engineering
  - agents
  - byok
  - mcp
---

# saymd

**Not a hosted demo.** This Space is a pointer to the Free MIT CLI.

**Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.** Talk it through on a walk; find the spec in your repo, ready for Claude Code, Codex, Cursor, Copilot, Antigravity CLI, OpenCode, or any agent that reads Markdown.

## Start here

1. Open **[saymd.app](https://saymd.app/?utm_source=huggingface&utm_medium=space&utm_campaign=saymd)**
2. Or run it locally, no key needed: `npx saymd@1.1.0 -o .ai/prompt.md`
3. Secondary: [GitHub](https://github.com/kondasviktor/saymd)

**No API key needed** — saymd transcribes on your machine (audio never leaves it) and your coding agent writes the spec. For best accuracy, **BYOK**: bring your own key (Groq, Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter); audio then goes to the provider you chose, not to saymd.app.

**Pro Local** (€49 one-time): `--split` turns one long memo into ordered task files, `--ground` makes specs reference your real files, and `saymd mcp` lets your agent pull the next task and mark it done. **Pro Cloud** (€9/month or €79/year) adds a Telegram voice inbox with no API key. [Pricing](https://saymd.app/pricing.html?utm_source=huggingface&utm_medium=space&utm_campaign=saymd)
