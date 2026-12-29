import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { app, systemPreferences } from 'electron';

export interface FrontApp {
  pid: number;
  bundleId: string;
  name: string;
}

function helperPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'saymd-helper') : join(__dirname, '../native/saymd-helper');
}

function run(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(helperPath(), args, { timeout: 2000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

/** The app the user is in, or undefined (not a Mac, or the helper failed). */
export async function frontmostApp(): Promise<FrontApp | undefined> {
  if (process.platform !== 'darwin') return undefined;
  try {
    const info = JSON.parse(await run(['frontmost'])) as FrontApp;
    return info.pid > 0 && info.pid !== process.pid ? info : undefined;
  } catch {
    return undefined;
  }
}

export function canPaste(): boolean {
  return process.platform === 'darwin' && systemPreferences.isTrustedAccessibilityClient(false);
}

/** Send Cmd+V to `target`, only if it is still in front. */
export async function sendPaste(target: FrontApp): Promise<boolean> {
  try {
    await run(['paste', String(target.pid)]);
    return true;
  } catch {
    return false;
  }
}
