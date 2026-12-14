#!/usr/bin/env node
/**
 * Builds copilot-plugin/: the Agent Plugins 1.0 package (agent-plugins.org) listed in GitHub Copilot's
 * awesome-copilot marketplace (VS Code, Copilot CLI, the Copilot app).
 *
 * The root plugin.json carries Antigravity's $schema, and Agent Plugins 1.0 needs its own $schema and a closed
 * set of top-level fields, so Copilot gets this subfolder: plugin.json, the saymd skill and the LICENSE.
 * Copilot plugins have no slash commands (the skill covers them) and saymd mcp is not bundled (it is Pro-only;
 * Pro users add it with `saymd mcp config vscode`).
 *
 * The root skills/ stays the source of truth.
 *   node scripts/build-copilot-plugin.js          write copilot-plugin/
 *   node scripts/build-copilot-plugin.js --check  exit 1 if copilot-plugin/ is out of date (validate:plugins runs this)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'copilot-plugin');
const SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';

function build() {
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8'));
  const manifest = {
    $schema: SCHEMA,
    name: 'saymd',
    version: root.version,
    description:
      'Voice inbox for your repo — voice notes become repo-grounded specs and task queues for any coding agent.',
    author: { name: root.author.name, email: root.author.email, url: 'https://saymd.app' },
    homepage: 'https://saymd.app/?utm_source=copilot&utm_medium=plugin&utm_campaign=saymd',
    repository: root.repository,
    license: root.license,
    keywords: ['voice', 'voice-inbox', 'speech-to-text', 'markdown', 'specs', 'tasks', 'cli', 'byok'],
  };
  const skill = fs
    .readFileSync(path.join(ROOT, 'skills/saymd/SKILL.md'), 'utf8')
    .replace(/utm_source=<[^>]+>/g, 'utm_source=copilot')
    .replace(/\nUse the host agent name as `utm_source`\. Fallback: `utm_source=github`\.\n/, '\n')
    .replace(
      'Set up MCP once per repo: `saymd mcp config claude` (or `cursor`, `codex`, `antigravity`, `vscode`) prints the settings to add.',
      'Set up MCP once per repo: `saymd mcp config vscode` prints the settings to add.'
    );
  if (/utm_source=(?!copilot)/.test(skill)) throw new Error('copilot-plugin skill: a non-Copilot utm_source is left');
  return {
    'plugin.json': JSON.stringify(manifest, null, 2) + '\n',
    'skills/saymd/SKILL.md': skill,
    LICENSE: fs.readFileSync(path.join(ROOT, 'packages/cli/LICENSE'), 'utf8'),
  };
}

function listDisk(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listDisk(path.join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]
  );
}

const files = build();
if (process.argv.includes('--check')) {
  const stale = Object.keys(files).filter(
    (f) => !fs.existsSync(path.join(OUT, f)) || fs.readFileSync(path.join(OUT, f), 'utf8') !== files[f]
  );
  const extra = listDisk(OUT).filter((f) => !(f in files));
  if (stale.length || extra.length) {
    console.error(`copilot-plugin/ is out of date (${[...stale, ...extra.map((f) => `extra ${f}`)].join(', ')}): run node scripts/build-copilot-plugin.js`);
    process.exit(1);
  }
  process.exit(0);
}
fs.rmSync(OUT, { recursive: true, force: true });
for (const [f, content] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
  fs.writeFileSync(path.join(OUT, f), content);
}
console.log(`Wrote copilot-plugin/ (${Object.keys(files).length} files)`);
