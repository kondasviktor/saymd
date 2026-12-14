#!/usr/bin/env node
/**
 * Builds the ZIP uploaded to the OpenAI plugin portal (ChatGPT and Codex): .codex-plugin/plugin.json,
 * skills/saymd/SKILL.md and assets/icon-512.png.
 *
 * OpenAI's review refuses listing text with pricing or subscription offers, or that names another AI assistant,
 * model or platform. The root skill is shared with Claude Code, Cursor, Grok Build and Antigravity, so the ZIP
 * gets a Codex version of it: no plan prices, no provider or agent names, Codex-only setup and tracking links.
 *
 *   node scripts/build-codex-zip.js <out.zip>
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !OUT.endsWith('.zip')) {
  console.error('Usage: node scripts/build-codex-zip.js <out.zip>');
  process.exit(1);
}

// Names OpenAI's review treats as other AI assistants, models or platforms, and pricing.
const TIERS = /\b(Pro|Free)\b|pricing|paywall|subscription|upgrade/;
const BANNED = /€|\$\d|\/month|\/year|one-time|\b(Claude|Cursor|Gemini|OpenAI|Groq|Grok|Antigravity|Copilot|OpenRouter|Deepgram|ElevenLabs|Whisper|ChatGPT|Anthropic|Google|vscode)\b/i;

function codexSkill(text) {
  let s = text
    // Plan prices: drop the whole section.
    .replace(/\n## Free, Pro Local and Pro Cloud\n[\s\S]*?(?=\n## )/, '\n')
    .replace(' (**BYOK**; Groq has a free tier with no card)', ' (**BYOK**)')
    .replace(
      'Set up MCP once per repo: `saymd mcp config claude` (or `cursor`, `codex`, `antigravity`, `vscode`) prints the settings to add.',
      'Set up MCP once per repo: `saymd mcp config codex` prints the settings to add.'
    )
    .replace(/utm_source=<[^>]+>/g, 'utm_source=codex')
    .replace(/\nUse the host agent name as `utm_source`\. Fallback: `utm_source=github`\.\n/, '\n')
    // Plan tiers and upsell wording read as subscription offers: describe what commands do, not what they cost.
    .replace(
      'Run the local Free MIT CLI (`npx saymd@1.0.0`). On Free and Pro Local, audio goes only to',
      'Run the local MIT CLI (`npx saymd@1.0.0`). Audio goes only to'
    )
    .replace(
      /Pro is license-gated in the CLI\. On a paywall message, send the user to:\n\n`https:\/\/saymd\.app\/pricing\.html\?([^`]+)`/,
      'Some commands need a saymd license. If the CLI says so, relay its message and link `https://saymd.app/?$1`.'
    )
    .replace(/^(\s*- )Pro Cloud: /gm, '$1notes from the phone: ')
    .replace(/^(\s*- )Pro, long memo: /gm, '$1long memo: ')
    .replace(/\(Pro; /g, '(')
    .replace(/ \(Pro(?: Cloud| Local)?\)/g, '');
  const bad = s.split('\n').filter((l) => BANNED.test(l) || TIERS.test(l));
  if (bad.length) throw new Error(`Codex skill still names pricing or another platform:\n${bad.join('\n')}`);
  return s;
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, '.codex-plugin/plugin.json'), 'utf8'));
const listing = [manifest.description, manifest.interface?.shortDescription, manifest.interface?.longDescription, ...(manifest.interface?.defaultPrompt || [])];
const badListing = listing.filter((t) => t && (BANNED.test(t) || TIERS.test(t)));
if (badListing.length) throw new Error(`.codex-plugin/plugin.json listing text names pricing or another platform:\n${badListing.join('\n')}`);

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'saymd-codex-'));
fs.mkdirSync(path.join(stage, '.codex-plugin'), { recursive: true });
fs.mkdirSync(path.join(stage, 'skills/saymd'), { recursive: true });
fs.mkdirSync(path.join(stage, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, '.codex-plugin/plugin.json'), path.join(stage, '.codex-plugin/plugin.json'));
fs.writeFileSync(path.join(stage, 'skills/saymd/SKILL.md'), codexSkill(fs.readFileSync(path.join(ROOT, 'skills/saymd/SKILL.md'), 'utf8')));
fs.copyFileSync(path.join(ROOT, 'assets/icon-512.png'), path.join(stage, 'assets/icon-512.png'));

fs.rmSync(OUT, { force: true });
execFileSync('zip', ['-X', '-q', OUT, '.codex-plugin/plugin.json', 'skills/saymd/SKILL.md', 'assets/icon-512.png'], { cwd: stage });
fs.rmSync(stage, { recursive: true, force: true });
console.log(`Wrote ${OUT}`);
