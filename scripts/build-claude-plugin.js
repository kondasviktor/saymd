#!/usr/bin/env node
/**
 * Builds claude-plugin/: the folder submitted to the Claude plugin directory.
 *
 * The directory reads the whole submitted folder and, for publishers that aren't a Verified organization, refuses
 * anything but Markdown, text, JSON, YAML and images, any package.json or lockfile, and any command that
 * downloads a program at run time (such as `npx saymd@1.0.0`). So this folder holds only the plugin manifest,
 * the commands, the skill, a README and the LICENSE, and it calls an installed `saymd` instead of npx, sending
 * the user to saymd.app's install instructions when the CLI is missing.
 *
 * The root commands/ and skills/ stay the source of truth (Cursor, Grok Build, Antigravity and Codex read them).
 *   node scripts/build-claude-plugin.js          write claude-plugin/
 *   node scripts/build-claude-plugin.js --check  exit 1 if claude-plugin/ is out of date (validate:plugins runs this)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'claude-plugin');
// The directory refuses web addresses, install or download steps, package manager names and settings-file names
// in commands and skills (only the top-level README and the manifest's link fields may hold addresses).
const INSTALL =
  "If the `saymd` command isn't available, tell the user this plugin needs the saymd command-line tool on their machine and stop. " +
  'Once it is available, `saymd setup` and `saymd doctor` configure it; then retry.';
const RELAY = "relay the CLI's message to the user; it includes the pricing link.";
const FORBIDDEN = /https?:\/\/|www\.|\b[\w-]+\.(app|com|io|dev|org|net)\b|[\w.-]+@[\w-]+\.[a-z]{2,}|\binstall|download|\bnpm\b|\bnpx\b|\bcurl\b|\bwget\b|\$[A-Z_{]|\.json\b|&#/i;

function transform(text) {
  let s = text
    // First-run / setup lines become a pointer to the tool's own install instructions.
    .replace(/^First-run: `npx saymd@[\d.]+ setup` → `npx saymd@[\d.]+ doctor` if needed\.$/gm, INSTALL)
    .replace(/^If `saymd` is not set up: `npx saymd@[\d.]+ setup` then `npx saymd@[\d.]+ doctor`, then retry\.$/gm, INSTALL)
    .replace(
      /^1\. \*\*Ensure the CLI\*\*: if `saymd` is missing, run `npx saymd@[\d.]+ setup`, then `npx saymd@[\d.]+ doctor`\.$/gm,
      `1. **Ensure the CLI**: ${INSTALL}`
    )
    .replace('Run the local Free MIT CLI (`npx saymd@1.0.0`).', "Run the local Free MIT CLI (`saymd`, on the user's machine).")
    // Everything else runs the installed CLI.
    .replace(
      'If you only print install instructions without running the CLI and reading the file, you failed the skill.',
      'When saymd is available, run it and read the file it wrote; only printing commands fails the skill.'
    )
    // saymd mcp is a local MCP server; only a Verified organization's plugin may tell Claude to add one.
    .replace(/^- If the `saymd` MCP server is connected, use its tools[^\n]*\n/m, '')
    .replace('- Without MCP, set `status: done`', '- Set `status: done`')
    .replace(/^- Set up MCP once per repo:[^\n]*\n/m, '')
    .replace(' (or call the `saymd` MCP tool `list_tasks` if it is connected)', '')
    .replace('`--split`, `--ground`, `saymd mcp`, plus', '`--split`, `--ground`, plus')
    // Paywall: the CLI's own message carries the pricing link, so no address is needed here.
    .replace(/If the CLI prints a Pro paywall, open:\n\n`https:[^`]+`\n\nPrefer `utm_source=[^`]+` when you know the host agent\./, `If the CLI prints a Pro paywall, ${RELAY}`)
    .replace(/On paywall( or "No saymd license")? → `https:[^`]+`(?: \(prefer[^)]*\))?\./g, `On paywall$1, ${RELAY}`)
    .replace(/On a paywall message, send the user to:\n\n`https:[^`]+`\n\nUse the host agent name as `utm_source`\. Fallback: `utm_source=github`\./, `On a paywall message, ${RELAY}`)
    .replace(/^(Viktor Kondás \(`kondasviktor`\)) · https:[^\n]*$/m, '$1')
    .replace(/npx saymd@[\d.]+/g, 'saymd');
  const bad = s.split('\n').filter((l) => FORBIDDEN.test(l));
  if (bad.length) throw new Error(`address, install, download or settings-file text left in the Claude plugin:\n${bad.join('\n')}`);
  if (/\bmcp\b/i.test(s)) throw new Error('an MCP server step is left in the Claude plugin text: ' + s.split('\n').filter((l) => /\bmcp\b/i.test(l)).join(' | '));
  return s;
}

function build() {
  const files = {};
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin/plugin.json'), 'utf8'));
  manifest.keywords = (manifest.keywords || []).filter((k) => k !== 'mcp');
  if (manifest.author) delete manifest.author.email; // an email address outside a link field is refused
  // The directory accepts an address only in a link field such as homepage, and flagged repository (the source a
  // user could fetch the tool from) as a download link. Keep one plain homepage.
  // homepage was flagged too, so the Claude copy carries no address; the listing form has its own homepage field.
  delete manifest.repository;
  delete manifest.homepage;
  files['.claude-plugin/plugin.json'] = JSON.stringify(manifest, null, 2) + '\n';
  for (const f of fs.readdirSync(path.join(ROOT, 'commands')).filter((f) => f.endsWith('.md')).sort()) {
    files[`commands/${f}`] = transform(fs.readFileSync(path.join(ROOT, 'commands', f), 'utf8'));
  }
  files['skills/saymd/SKILL.md'] = transform(fs.readFileSync(path.join(ROOT, 'skills/saymd/SKILL.md'), 'utf8'));
  files['LICENSE'] = fs.readFileSync(path.join(ROOT, 'packages/cli/LICENSE'), 'utf8');
  files['.claude-plugin/icon.png'] = fs.readFileSync(path.join(ROOT, 'assets/icon-512.png'));
  files['README.md'] = `# saymd for Claude Code

Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.

This folder is the saymd plugin as submitted to the Claude plugin directory: the \`/saymd\` commands and the
\`saymd\` skill. They run the saymd command-line tool on your machine.

Commands: \`/saymd\`, \`/saymd-feature\`, \`/saymd-bug\`, \`/saymd-plan\` (Free) and \`/saymd-split\`, \`/saymd-inbox\`,
\`/saymd-continue\`, \`/saymd-review\`, \`/saymd-out\` (Pro, license-gated in the CLI).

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
`;
  const badReadme = files['README.md'].split('\n').filter((l) => /\binstall|download|get it|github|\bnpm\b|\bnpx\b|\$[A-Z_{]|\.json\b|`saymd [a-z]/i.test(l));
  if (badReadme.length) throw new Error(`install, download or settings-file text left in the Claude plugin README:\n${badReadme.join('\n')}`);
  return files;
}

function listDisk(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listDisk(path.join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]
  );
}

const files = build();
if (process.argv.includes('--check')) {
  const disk = listDisk(OUT).sort();
  const want = Object.keys(files).sort();
  const stale = want.filter((f) => !fs.existsSync(path.join(OUT, f)) || !fs.readFileSync(path.join(OUT, f)).equals(Buffer.from(files[f])));
  const extra = disk.filter((f) => !(f in files));
  if (stale.length || extra.length) {
    console.error(`claude-plugin/ is out of date (${[...stale, ...extra.map((f) => `extra ${f}`)].join(', ')}): run node scripts/build-claude-plugin.js`);
    process.exit(1);
  }
  process.exit(0);
}
fs.rmSync(OUT, { recursive: true, force: true });
for (const [f, content] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
  fs.writeFileSync(path.join(OUT, f), content);
}
console.log(`Wrote claude-plugin/ (${Object.keys(files).length} files)`);
