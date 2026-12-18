---
name: saymd-review
description: Review .ai/prompt.md for gaps before implementation (Pro)
---

# /saymd-review

1. Run (Pro):

```bash
saymd --review .ai/prompt.md
```

2. On paywall → `https://saymd.app/pricing.html?utm_source=github&utm_medium=plugin&utm_campaign=saymd` (prefer host-agent `utm_source`).

3. Apply review findings: either update the markdown with the user, or ask to re-record with `/saymd-continue`.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
