#!/usr/bin/env node
/**
 * Zero-config phase 0: benchmark local Whisper (whisper.cpp via @fugood/whisper.node) against Groq.
 *
 *   node scripts/bench-local.mjs <audio-dir> --engine <dir> --models <dir> [--out report.md] [--no-prompt-pass]
 *
 *   <audio-dir>  audio files (mp3, m4a, wav, ogg, …). A <name>.txt next to a file is its reference transcript:
 *                the report then shows the word error rate (WER) for it.
 *   --engine     a folder whose node_modules has @fugood/whisper.node (the engine is not a saymd dependency)
 *   --models     a folder with ggml-*.bin models; each one is benchmarked. Whisper models (whisper.cpp) run every
 *                pass; Parakeet TDT v3 (ggml-parakeet-*.bin, from ggml-org/parakeet-GGUF) takes no language or prompt,
 *                so it runs once, as `plain`.
 *   GROQ_API_KEY when set, also transcribes every file with Groq whisper-large-v3-turbo for comparison
 *
 * Each local model runs every file in three passes:
 *   plain   language auto-detected, no prompt
 *   prompt  language auto-detected, with the vocabulary prompt saymd would send (first terms of BUILTIN_VOCABULARY)
 *   lang    a language hint only, as with `saymd --lang hu` (see hint), no prompt
 *   hint    the vocabulary prompt plus a language hint, as with `saymd --lang hu`: from the file name prefix
 *           (a two-letter code before the first dash: hu-feature → hu, de-noisy-bug → de;
 *           mix- and noisy-mix- → hu for the first test set; anything else → auto)
 * --passes plain,hint picks passes; --no-prompt-pass = plain only. Needs ffmpeg (decodes to 16 kHz mono PCM)
 * and a built @saymd/core (npm run build).
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, extname, join, resolve } from 'node:path';
import { cpus, totalmem } from 'node:os';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const audioDir = args[0] && !args[0].startsWith('--') ? resolve(args[0]) : undefined;
const engineDir = opt('--engine') && resolve(opt('--engine'));
const modelsDir = opt('--models') && resolve(opt('--models'));
const outPath = opt('--out');
const passes = args.includes('--no-prompt-pass') ? ['plain'] : (opt('--passes') ?? 'plain,prompt,lang,hint').split(',');

/** Language hint from the file name, standing in for `saymd --lang`. */
function hintFor(name) {
  if (/^(?:noisy-)?mix-/.test(name)) return 'hu';
  return /^([a-z]{2})-/.exec(name)?.[1] ?? 'auto';
}

/** Languages written without spaces: scored per character (CER) instead of per word. */
const CHAR_SCORED = new Set(['ja', 'zh', 'ko', 'th']);
if (!audioDir || !engineDir || !modelsDir) {
  console.error('Usage: node scripts/bench-local.mjs <audio-dir> --engine <dir> --models <dir> [--out report.md] [--no-prompt-pass]');
  process.exit(1);
}

const AUDIO = /\.(mp3|m4a|wav|ogg|opus|oga|flac|webm|aiff|caf|mp4|mov)$/i;
const files = readdirSync(audioDir).filter((f) => AUDIO.test(f)).sort();
const models = readdirSync(modelsDir).filter((f) => /^ggml-.*\.bin$/.test(f)).sort();
if (!files.length) throw new Error(`No audio in ${audioDir}`);
if (!models.length) throw new Error(`No ggml-*.bin models in ${modelsDir}`);

/** Vocabulary prompt: what PR 3 would send. Whisper's prompt holds ~224 tokens; 40 terms fit comfortably. */
async function vocabularyPrompt() {
  try {
    const core = await import(new URL('../packages/core/dist/index.js', import.meta.url));
    return core.BUILTIN_VOCABULARY.slice(0, 40).join(', ') + '.';
  } catch {
    throw new Error('Build @saymd/core first: npm run build');
  }
}

/** Decode any audio to 16 kHz mono s16le PCM, as saymd's normalizeAudio() does. */
function decodePcm(path) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], {
    maxBuffer: 1 << 30,
  });
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${path}: ${r.stderr}`);
  const buf = r.stdout;
  return new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
}

/** Lowercase, strip punctuation, split into words (or characters for ja/zh/ko/th): a rough error rate. */
function tokens(text, byChar) {
  const clean = text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return byChar ? [...clean.replace(/\s+/g, '')] : clean.split(/\s+/).filter(Boolean);
}

/** Word error rate against input.ref, or character error rate for languages without spaces. */
function wer(input, hyp) {
  if (!input.ref) return undefined;
  const byChar = CHAR_SCORED.has(hintFor(input.name));
  const r = tokens(input.ref, byChar);
  const h = tokens(hyp, byChar);
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++)
    for (let j = 1; j <= h.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  return r.length ? d[r.length][h.length] / r.length : 0;
}

async function groq(path) {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return undefined;
  const form = new FormData();
  form.append('model', 'whisper-large-v3-turbo');
  form.append('file', new Blob([readFileSync(path)]), basename(path));
  const t0 = performance.now();
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);
  const { text } = await res.json();
  return { text: text.trim(), seconds: (performance.now() - t0) / 1000 };
}

const require = createRequire(join(engineDir, 'package.json'));
const whisper = require('@fugood/whisper.node');
const engineVersion = JSON.parse(readFileSync(require.resolve('@fugood/whisper.node/package.json'), 'utf8')).version;
const prompt = await vocabularyPrompt();

const inputs = files.map((f) => {
  const path = join(audioDir, f);
  const pcm = decodePcm(path);
  const refPath = join(audioDir, basename(f, extname(f)) + '.txt');
  return { name: f, path, pcm, seconds: pcm.length / 16000, ref: existsSync(refPath) ? readFileSync(refPath, 'utf8').trim() : undefined };
});

const rows = [];
const loads = [];
for (const model of models) {
  const modelPath = join(modelsDir, model);
  const t0 = performance.now();
  const isParakeet = model.includes('parakeet');
  const ctx = isParakeet
    ? await whisper.initParakeet({ filePath: modelPath, useGpu: true })
    : await whisper.initWhisper({ filePath: modelPath, useGpu: true });
  const loadSeconds = (performance.now() - t0) / 1000;
  loads.push({ model, mb: Math.round(statSync(modelPath).size / 1e6), loadSeconds, rssMb: Math.round(process.memoryUsage().rss / 1e6) });
  console.error(`${model}: loaded in ${loadSeconds.toFixed(1)}s`);
  for (const pass of isParakeet ? ['plain'] : passes) {
    for (const input of inputs) {
      const t1 = performance.now();
      const { promise } = ctx.transcribeData(input.pcm, isParakeet ? { maxThreads: Math.min(8, cpus().length) } : {
        language: pass === 'hint' || pass === 'lang' ? hintFor(input.name) : 'auto',
        maxThreads: Math.min(8, cpus().length),
        ...(pass === 'plain' || pass === 'lang' ? {} : { prompt }),
      });
      const result = await promise;
      const seconds = (performance.now() - t1) / 1000;
      const text = (result.result ?? '').trim();
      rows.push({ file: input.name, audio: input.seconds, engine: `${model.replace(/^ggml-|\.bin$/g, '')} ${pass}`, seconds, language: result.language, text, wer: wer(input, text) });
      console.error(`  ${pass} ${input.name}: ${seconds.toFixed(1)}s`);
    }
  }
  await ctx.release();
}

for (const input of inputs) {
  const g = await groq(input.path);
  if (g) rows.push({ file: input.name, audio: input.seconds, engine: 'groq whisper-large-v3-turbo', seconds: g.seconds, text: g.text, wer: wer(input, g.text) });
}

const pct = (x) => (x === undefined ? '' : `${(x * 100).toFixed(0)}%`);
const esc = (s) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const engines = [...new Set(rows.map((r) => r.engine))];
const summary = engines.map((e) => {
  const rs = rows.filter((r) => r.engine === e);
  const scored = rs.filter((r) => r.wer !== undefined);
  const rtf = rs.reduce((a, r) => a + r.seconds, 0) / rs.reduce((a, r) => a + r.audio, 0);
  const meanWer = scored.length ? scored.reduce((a, r) => a + r.wer, 0) / scored.length : undefined;
  const long = rs.find((r) => r.audio >= 55);
  return `| ${e} | ${rtf.toFixed(3)} | ${long ? long.seconds.toFixed(1) + ' s' : ''} | ${pct(meanWer)} |`;
});

const md = `# Local speech benchmark

${new Date().toISOString().slice(0, 10)} · ${process.platform}-${process.arch} · ${cpus()[0]?.model ?? ''} · ${cpus().length} cores · ${Math.round(totalmem() / 1e9)} GB · Node ${process.versions.node} · @fugood/whisper.node ${engineVersion} (Metal: useGpu)

Prompt pass: \`${prompt}\`

## Models

| Model | Size | Load | RSS after load |
| --- | --- | --- | --- |
${loads.map((l) => `| ${l.model} | ${l.mb} MB | ${l.loadSeconds.toFixed(1)} s | ${l.rssMb} MB |`).join('\n')}

## Summary

RTF = transcription time ÷ audio length (lower is faster). WER over the files with a reference transcript (CER, per character, for ja/zh/ko/th).

| Engine | RTF | 60 s clip | Mean WER |
| --- | --- | --- | --- |
${summary.join('\n')}

## Every file

| File | Audio | Engine | Time | Lang | WER | Text |
| --- | --- | --- | --- | --- | --- | --- |
${rows.map((r) => `| ${r.file} | ${r.audio.toFixed(1)} s | ${r.engine} | ${r.seconds.toFixed(1)} s | ${r.language ?? ''} | ${pct(r.wer)} | ${esc(r.text)} |`).join('\n')}
`;

if (outPath) {
  writeFileSync(outPath, md);
  console.error(`Wrote ${outPath}`);
} else {
  console.log(md);
}
