---
name: saymd-review
description: Review .ai/prompt.md for gaps before implementation (Pro)
---

# /saymd-review

1. Run (Pro):

```bash
saymd --review .ai/prompt.md
```

2. On paywall, relay the CLI's message to the user; it includes the pricing link.

3. Apply review findings: either update the markdown with the user, or ask to re-record with `/saymd-continue`.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
