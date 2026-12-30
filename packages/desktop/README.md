# saymd for Mac

A menu bar app around the saymd engine: press a shortcut in any app, speak, and get Markdown in your repo, on your clipboard and (if you allow it) in the app you are in.

**Status: 0.1.0, a test version.** Free features only. Test builds are not notarized.

| Path | What it is |
| --- | --- |
| `src/main` | Electron main process: menu bar, shortcuts, recording limits, saving, pasting |
| `src/worker` | Whisper, in its own process |
| `src/renderer` | The window and the floating recorder (React) |
| `src/shared` | Types, limits and the checked list of calls a window can make |
| `native/helper.swift` | Names the frontmost app and sends Cmd+V. Nothing else |

Config, providers, model downloads and structuring rules are compiled in from `packages/cli/src` and `packages/core/src`, so the app and the CLI share `~/.saymd` and behave the same. This folder is not an npm workspace: installing it never touches the CLI's lockfile.

```bash
cd packages/desktop
npm ci
npm run helper   # Mac only, needs Xcode command line tools
npm start        # run it
npm test         # unit and end-to-end tests, with a fake microphone and a mock engine
npm run dist     # Mac only: release/saymd-mac-arm64.dmg
node test/packaged.mjs release/mac-arm64/saymd.app   # real download and real Whisper
```

GitHub Actions builds and tests every push to a `mac/` branch that changes the app, and attaches the `.dmg` to the run.
