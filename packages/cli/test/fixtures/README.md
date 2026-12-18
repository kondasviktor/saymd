# Test fixtures

- `mock-whisper-engine.mjs`: stands in for `@fugood/whisper.node` (`SAYMD_LOCAL_ENGINE`), so the local-mode tests need no native code or model.
- `speech-en.mp3`: 4 s of synthetic English speech, "Add a dark mode toggle to the settings page and remember the choice." Generated with ElevenLabs (eleven_v4, premade voice "Chris") for saymd's tests; no real person's recording. Used by the opt-in real-engine test (`SAYMD_LOCAL_E2E=1`).
