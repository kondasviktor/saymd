import { GoogleGenAI } from '@google/genai';

/** Gemini structuring / verify model. Gemini 3.5 Flash-Lite: Google's current low-cost text model. */
export const GEMINI_DEFAULT_TEXT_MODEL = 'gemini-3.5-flash-lite';

/**
 * Optional second text model (GEMINI_FALLBACK_MODEL) for one step when the primary stays busy (503) or is
 * gone (404) after retries. Off by default: tested 7 Dec 2026 on a paid key, no cheap Gemini model could stand in.
 * gemini-3.1-flash-lite answered 503 to 10 of 10 calls (deprecated, capacity cut) and gemini-2.5-flash-lite is
 * closed to new users (404). Set it when Google ships a new Lite model.
 */
export const GEMINI_DEFAULT_FALLBACK_TEXT_MODEL: string | undefined = undefined;

export function geminiTextModel(): string {
  return process.env.GEMINI_ENRICH_MODEL?.trim() || GEMINI_DEFAULT_TEXT_MODEL;
}

/** The text models to try in order: the primary, then GEMINI_FALLBACK_MODEL when set (not `off`, not the primary). */
export function geminiTextModels(): string[] {
  const primary = geminiTextModel();
  const fallback = process.env.GEMINI_FALLBACK_MODEL?.trim() || GEMINI_DEFAULT_FALLBACK_TEXT_MODEL;
  if (!fallback || /^(off|none|0|false)$/i.test(fallback) || fallback === primary) return [primary];
  return [primary, fallback];
}

/** Gemini client. GEMINI_BASE_URL points it at a gateway or a local mock (tests). */
export function geminiClient(apiKey: string): GoogleGenAI {
  const baseUrl = process.env.GEMINI_BASE_URL?.trim();
  return new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
}

function errorStatus(err: unknown): number | undefined {
  const e = err as { status?: unknown; code?: unknown; error?: { code?: unknown } };
  for (const v of [e?.status, e?.code, e?.error?.code]) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && /^\d{3}$/.test(v)) return Number(v);
  }
  const m = /"code"\s*:\s*(\d{3})/.exec(String((err as Error)?.message ?? ''));
  return m ? Number(m[1]) : undefined;
}

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

/**
 * Worth trying again: Google's "high demand" 503 and other server-side or rate errors, plus network
 * failures. A 503 is shared capacity running out, not this account's quota, and paid keys see it too.
 */
export function isRetryableGeminiError(err: unknown): boolean {
  const status = errorStatus(err);
  if (status !== undefined) return RETRYABLE_STATUS.has(status);
  const msg = String((err as Error)?.message ?? err);
  return /UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|high demand|overloaded|fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(msg);
}

/** The model itself is unavailable to this key (unknown, retired or unsupported): try the next one. */
export function isGeminiModelUnavailable(err: unknown): boolean {
  const status = errorStatus(err);
  const msg = String((err as Error)?.message ?? err);
  if (status === 404) return true;
  return status === 400 && /model.*(not found|is not supported|no longer available|has been (deprecated|retired|shut ?down))/i.test(msg);
}

function retryBaseMs(): number {
  const v = Number(process.env.GEMINI_RETRY_BASE_MS);
  return Number.isFinite(v) && v >= 0 ? v : 1000;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Run one Gemini call, retrying retryable errors with exponential backoff and jitter
 * (about 1 s, 2 s, 4 s by default). Other errors are thrown at once.
 */
export async function withGeminiRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  const base = retryBaseMs();
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isRetryableGeminiError(err)) throw err;
      const delay = base * 2 ** attempt;
      await sleep(delay + Math.random() * delay * 0.5);
    }
  }
}

/**
 * Run a text-model call on the primary model with retries; if it is still busy, or the model is gone,
 * run the same call once more (with retries) on the fallback model. Returns the result and the model used.
 */
export async function withGeminiTextFallback<T>(
  call: (model: string) => Promise<T>,
  models: string[] = geminiTextModels()
): Promise<{ result: T; model: string }> {
  let firstErr: unknown;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const result = await withGeminiRetry(() => call(model));
      return { result, model };
    } catch (err) {
      firstErr ??= err;
      const next = models[i + 1];
      // A retired fallback should not hide why the primary failed: report the primary's error.
      if (!next) throw i > 0 && isGeminiModelUnavailable(err) ? firstErr : err;
      if (!(isRetryableGeminiError(err) || isGeminiModelUnavailable(err))) throw err;
      const why = isGeminiModelUnavailable(err) ? 'is unavailable' : 'is busy';
      console.error(`Gemini ${model} ${why}; using ${next} for this step.`);
    }
  }
  throw firstErr;
}
