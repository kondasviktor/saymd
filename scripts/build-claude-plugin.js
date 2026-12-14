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
const INSTALL_URL = 'https://github.com/kondasviktor/saymd#start-here--free';
const INSTALL =
  `If \`saymd\` isn't installed, point the user to the install instructions at ${INSTALL_URL} and stop. ` +
  'Once it is installed, `saymd setup` and `saymd doctor` configure it; then retry.';

function transform(text) {
  let s = text
    // First-run / setup lines become a pointer to the tool's own install instructions.
    .replace(/^First-run: `npx saymd@[\d.]+ setup` → `npx saymd@[\d.]+ doctor` if needed\.$/gm, INSTALL)
    .replace(/^If `saymd` is not set up: `npx saymd@[\d.]+ setup` then `npx saymd@[\d.]+ doctor`, then retry\.$/gm, INSTALL)
    .replace(
      /^1\. \*\*Ensure the CLI\*\*: if `saymd` is missing, run `npx saymd@[\d.]+ setup`, then `npx saymd@[\d.]+ doctor`\.$/gm,
      `1. **Ensure the CLI**: ${INSTALL}`
    )
    .replace('Run the local Free MIT CLI (`npx saymd@1.0.0`).', 'Run the local Free MIT CLI (`saymd`, installed by the user).')
    // Everything else runs the installed CLI.
    .replace(
      'If you only print install instructions without running the CLI and reading the file, you failed the skill.',
      'When saymd is installed, run it and read the file it wrote; only printing commands fails the skill.'
    )
    // saymd mcp is a local MCP server; only a Verified organization's plugin may tell Claude to add one.
    .replace(/^- If the `saymd` MCP server is connected, use its tools[^\n]*\n/m, '')
    .replace('- Without MCP, set `status: done`', '- Set `status: done`')
    .replace(/^- Set up MCP once per repo:[^\n]*\n/m, '')
    .replace(' (or call the `saymd` MCP tool `list_tasks` if it is connected)', '')
    .replace('`--split`, `--ground`, `saymd mcp`, plus', '`--split`, `--ground`, plus')
    .replace(/npx saymd@[\d.]+/g, 'saymd')
    .replace(/utm_source=github&/g, 'utm_source=claude&');
  if (/\bnpx\b|npm (i|install)\b|curl |wget /.test(s)) throw new Error('a download or install command is left in the Claude plugin text');
  if (/\bmcp\b/i.test(s)) throw new Error('an MCP server step is left in the Claude plugin text: ' + s.split('\n').filter((l) => /\bmcp\b/i.test(l)).join(' | '));
  return s;
}

function build() {
  const files = {};
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin/plugin.json'), 'utf8'));
  manifest.keywords = (manifest.keywords || []).filter((k) => k !== 'mcp');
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
\`saymd\` skill. They run the saymd CLI installed on your machine; install it first from ${INSTALL_URL}.

Install the plugin (Claude Code):

    /plugin install saymd --marketplace kondasviktor/saymd

Commands: \`/saymd\`, \`/saymd-feature\`, \`/saymd-bug\`, \`/saymd-plan\` (Free) and \`/saymd-split\`, \`/saymd-inbox\`,
\`/saymd-continue\`, \`/saymd-review\`, \`/saymd-out\` (Pro, license-gated in the CLI).

## Data and privacy

The plugin itself makes no network calls. Its commands run the saymd CLI on your machine, which sends data off
your machine only as follows:

- **Speech-to-text (Free and Pro Local):** your audio goes to the provider you configured with your own key
  (Groq, Google Gemini, OpenAI, Deepgram, ElevenLabs or OpenRouter), under that provider's terms. saymd.app never
  receives your audio, transcripts or prompt files from the CLI. Keys stay in \`~/.saymd/config.json\`.
- **Pro activation:** \`saymd activate\` sends your activation code to saymd.app.
- **Pro Cloud only:** \`saymd inbox sync\` and \`saymd project add\` contact saymd.app with your license key and a
  project name, plus, only if you opt in, a map of the repo (file paths, package and schema names) so specs can
  reference real files.
- **Retention on saymd.app:** voice-note transcripts and specs until you sync or discard them, at most 30 days;
  repo maps until you delete them or the project; license records as business records. Audio is never stored.
  Nothing is used to train models.

Full policy: https://saymd.app/privacy.html

Generated from the repo's \`commands/\` and \`skills/\` by \`scripts/build-claude-plugin.js\`; edit those, not this folder.

MIT · https://saymd.app · https://github.com/kondasviktor/saymd
`;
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
