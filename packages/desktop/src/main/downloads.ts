import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { downloadVerified } from '../../../cli/src/local/downloads.js';
import { getLocalModel, LOCAL_MODELS } from '../../../cli/src/local/manifest.js';
import { MODELS_DIR, modelInstalled, modelPath } from '../../../cli/src/local/models.js';
import type { Download, ModelInfo } from '../shared/types.js';

export async function listModels(): Promise<ModelInfo[]> {
  return Promise.all(
    LOCAL_MODELS.map(async (m) => ({
      id: m.id,
      bytes: m.bytes,
      note: m.note,
      installed: await modelInstalled(m).catch(() => false),
    }))
  );
}

/** Reports bytes as they arrive, on top of the CLI's resumable, checksum-verified download. */
function countingFetch(signal: AbortSignal, onBytes: (received: number) => void): typeof fetch {
  return async (url, init) => {
    const range = new Headers(init?.headers).get('range');
    const res = await fetch(url, { ...init, signal });
    if (!res.body) return res;
    let received = res.status === 206 && range ? Number(/bytes=(\d+)/.exec(range)?.[1] ?? 0) : 0;
    const counted = res.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          received += chunk.byteLength;
          onBytes(received);
          controller.enqueue(chunk);
        },
      })
    );
    return new Response(counted, { status: res.status, headers: res.headers });
  };
}

export class ModelDownloader {
  current: Download | null = null;
  private abort: AbortController | undefined;

  constructor(private readonly changed: (throttled: boolean) => void) {}

  async start(modelId: string): Promise<boolean> {
    const model = getLocalModel(modelId);
    if (!model || this.current?.active) return false;
    const abort = new AbortController();
    this.abort = abort;
    const d: Download = { modelId, received: 0, total: model.bytes, error: null, active: true };
    this.current = d;
    this.changed(false);
    try {
      await downloadVerified(
        { url: model.url, dest: modelPath(model), bytes: model.bytes, sha256: model.sha256, label: model.id },
        {
          fetchImpl: countingFetch(abort.signal, (n) => {
            d.received = n;
            this.changed(true);
          }),
          write: () => undefined,
          isTTY: false,
        }
      );
      this.current = null;
      return true;
    } catch (err) {
      d.active = false;
      d.error = abort.signal.aborted
        ? 'Paused. It continues where it stopped.'
        : /disk space/i.test((err as Error).message)
          ? (err as Error).message
          : /checksum/i.test((err as Error).message)
            ? 'The download was damaged and has been deleted. Download it again.'
            : 'The download stopped. Check your connection, then continue.';
      return false;
    } finally {
      this.changed(false);
    }
  }

  cancel(): void {
    this.abort?.abort();
  }

  async remove(modelId: string): Promise<void> {
    if (!getLocalModel(modelId)) return;
    await rm(join(MODELS_DIR, modelId), { recursive: true, force: true });
    if (this.current?.modelId === modelId) this.current = null;
  }
}
