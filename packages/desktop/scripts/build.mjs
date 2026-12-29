// Bundles the app into dist/. The CLI's config, provider and model code is compiled in from source, so the app
// and the CLI always share one implementation and the CLI package itself needs no change.
import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'renderer'), { recursive: true });

const shared = {
  bundle: true,
  absWorkingDir: root,
  nodePaths: [join(root, 'node_modules')],
  alias: { '@saymd/core': join(root, '../core/src/index.ts') },
  logLevel: 'warning',
  legalComments: 'none',
};

const node = { ...shared, platform: 'node', target: 'node24', format: 'cjs', external: ['electron', '@fugood/whisper.node'] };
await esbuild.build({ ...node, entryPoints: ['src/main/index.ts'], outfile: 'dist/main.cjs' });
await esbuild.build({ ...node, entryPoints: ['src/worker/whisper.ts'], outfile: 'dist/whisper-worker.cjs' });
await esbuild.build({ ...node, entryPoints: ['src/preload/index.ts'], outfile: 'dist/preload.cjs' });

await esbuild.build({
  ...shared,
  platform: 'browser',
  target: 'chrome150',
  format: 'esm',
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  entryPoints: { app: 'src/renderer/app.tsx', hud: 'src/renderer/hud.tsx' },
  outdir: 'dist/renderer',
});
for (const f of ['app.html', 'hud.html', 'app.css', 'hud.css', 'capture-worklet.js']) {
  await cp(join(root, 'src/renderer', f), join(out, 'renderer', f));
}
await cp(join(root, 'build/tray'), join(out, 'tray'), { recursive: true });
