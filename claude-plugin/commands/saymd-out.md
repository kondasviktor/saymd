---
name: saymd-out
description: Speak in one language and write the Markdown prompt in another (Pro --out)
---

# /saymd-out

1. Run (Pro), e.g. English output:

```bash
saymd --out en -o .ai/prompt.md --template feature
```

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Open / `@` `.ai/prompt.md`, confirm the output language, then ask whether to implement.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
