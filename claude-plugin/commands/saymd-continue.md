---
name: saymd-continue
description: Merge new speech into an existing .ai/prompt.md (Pro)
---

# /saymd-continue

1. Run (Pro):

```bash
saymd --continue .ai/prompt.md
```

2. If the CLI prints a Pro paywall, relay the CLI's message to the user; it includes the pricing link.

3. After a successful continue, re-open / `@` `.ai/prompt.md` and ask whether to implement the updated spec.

If saymd says the flag needs an LLM key, relay that: Pro commands need an LLM key for now (no draft mode yet), and `saymd setup` adds one.
