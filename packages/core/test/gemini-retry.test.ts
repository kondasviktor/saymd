import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileSpec,
  geminiTextModels,
  isGeminiModelUnavailable,
  isRetryableGeminiError,
  transcribeAudio,
  withGeminiRetry,
} from '../src/index.js';
import { startGeminiMock } from './gemini-mock.js';

const SPEC = {
  language: 'en',
  clean: 'Add an export button.',
  sections: { objective: 'Add a CSV export button', instructions: ['Admins only'], acceptanceCriteria: ['CSV downloads'] },
};

type Fail = Parameters<typeof startGeminiMock>[0]['fail'];

/** Run fn against a fresh Gemini mock with no retry delay; restores the env afterwards. */
async function withMock<T>(fail: Fail, env: Record<string, string | undefined>, fn: (mock: Awaited<ReturnType<typeof startGeminiMock>>) => Promise<T>) {
  const mock = await startGeminiMock({ transcript: 'Add a CSV export button.', reply: () => JSON.stringify(SPEC), fail });
  const all = { GEMINI_BASE_URL: mock.url, GEMINI_RETRY_BASE_MS: '0', ...env };
  const saved = Object.fromEntries(Object.keys(all).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(all)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const origError = console.error;
  console.error = () => undefined;
  try {
    return await fn(mock);
  } finally {
    console.error = origError;
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await mock.close();
  }
}

const generateModels = (mock: { requests: Array<{ path: string }> }) =>
  mock.requests.map((r) => /models\/([^:]+):generateContent/.exec(r.path)?.[1]).filter(Boolean);

const compile = () => compileSpec({ sttProvider: 'gemini', keys: { gemini: 'AIza-mock' }, raw: 'Add a CSV export button.', template: 'feature' });

test('error classification: 503/429/5xx and network errors retry; 400/401/403 do not; 404 means the model is gone', () => {
  for (const status of [408, 429, 500, 502, 503, 504]) assert.ok(isRetryableGeminiError({ status }), String(status));
  for (const status of [400, 401, 403, 404]) assert.ok(!isRetryableGeminiError({ status }), String(status));
  assert.ok(isRetryableGeminiError(new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand"}}')));
  assert.ok(isRetryableGeminiError(new TypeError('fetch failed')));
  assert.ok(isGeminiModelUnavailable({ status: 404, message: 'models/x is not found' }));
  assert.ok(!isGeminiModelUnavailable({ status: 400, message: 'API key not valid' }));
});

test('withGeminiRetry: stops retrying after 3 retries and throws the last error', async () => {
  process.env.GEMINI_RETRY_BASE_MS = '0';
  let calls = 0;
  await assert.rejects(
    withGeminiRetry(async () => {
      calls++;
      throw Object.assign(new Error('high demand'), { status: 503 });
    }),
    /high demand/
  );
  assert.equal(calls, 4, '1 call + 3 retries');
  calls = 0;
  await assert.rejects(
    withGeminiRetry(async () => {
      calls++;
      throw Object.assign(new Error('API key not valid'), { status: 400 });
    })
  );
  assert.equal(calls, 1, 'a bad key is not retried');
  delete process.env.GEMINI_RETRY_BASE_MS;
});

test('geminiTextModels: 3.5 Flash-Lite alone by default; GEMINI_FALLBACK_MODEL adds a second model', () => {
  const saved = { a: process.env.GEMINI_FALLBACK_MODEL, b: process.env.GEMINI_ENRICH_MODEL };
  delete process.env.GEMINI_FALLBACK_MODEL;
  delete process.env.GEMINI_ENRICH_MODEL;
  assert.deepEqual(geminiTextModels(), ['gemini-3.5-flash-lite'], 'no fallback by default');
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
  assert.deepEqual(geminiTextModels(), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  process.env.GEMINI_FALLBACK_MODEL = 'off';
  assert.deepEqual(geminiTextModels(), ['gemini-3.5-flash-lite']);
  process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
  assert.deepEqual(geminiTextModels(), ['gemini-3.5-flash-lite'], 'no fallback to the same model');
  if (saved.a === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
  else process.env.GEMINI_FALLBACK_MODEL = saved.a;
  if (saved.b === undefined) delete process.env.GEMINI_ENRICH_MODEL;
  else process.env.GEMINI_ENRICH_MODEL = saved.b;
});

test('compileSpec: two 503s on Flash-Lite are retried and the spec is still written on 3.5 Flash-Lite', async () => {
  let busy = 2;
  await withMock((kind) => (kind === 'generate' && busy-- > 0 ? 503 : undefined), { GEMINI_FALLBACK_MODEL: undefined }, async (mock) => {
    const spec = await compile();
    assert.match(spec.markdown, /Add a CSV export button/);
    assert.deepEqual(generateModels(mock), ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  });
});

test('compileSpec: with GEMINI_FALLBACK_MODEL set, 3.5 Flash-Lite busy on every try → the step runs on the fallback', async () => {
  await withMock((kind, model) => (kind === 'generate' && model === 'gemini-3.5-flash-lite' ? 503 : undefined), { GEMINI_FALLBACK_MODEL: 'gemini-3.1-flash-lite' }, async (mock) => {
    const spec = await compile();
    assert.match(spec.markdown, /Add a CSV export button/);
    const models = generateModels(mock);
    assert.equal(models.filter((m) => m === 'gemini-3.5-flash-lite').length, 4, '1 call + 3 retries on the primary');
    assert.equal(models.at(-1), 'gemini-3.1-flash-lite');
  });
});

test('compileSpec: a retired fallback (404) reports the primary\'s 503, not "model not found"', async () => {
  await withMock(
    (kind, model) => (kind !== 'generate' ? undefined : model === 'gemini-3.5-flash-lite' ? 503 : 404),
    { GEMINI_FALLBACK_MODEL: 'gemini-3.1-flash-lite' },
    async () => {
      await assert.rejects(compile(), (err: Error) => /high demand/i.test(err.message) && !/not found/i.test(err.message));
    }
  );
});

test('compileSpec: by default a still-busy Flash-Lite fails after the retries, without a second model', async () => {
  await withMock((kind) => (kind === 'generate' ? 503 : undefined), { GEMINI_FALLBACK_MODEL: undefined }, async (mock) => {
    await assert.rejects(compile(), /high demand/i);
    assert.deepEqual([...new Set(generateModels(mock))], ['gemini-3.5-flash-lite']);
  });
});

test('transcribeAudio: a 503 on upload and on the Interactions API is retried, audio is uploaded only once it succeeds', async () => {
  let upload = 1;
  let interactions = 2;
  await withMock(
    (kind) => (kind === 'upload' && upload-- > 0 ? 503 : kind === 'interactions' && interactions-- > 0 ? 503 : undefined),
    {},
    async (mock) => {
      const t = await transcribeAudio({
        provider: 'gemini',
        apiKey: 'AIza-mock',
        audio: { data: new Uint8Array(100), filename: 'voice.ogg', mimeType: 'audio/ogg' },
        lang: 'en',
      });
      assert.equal(t.raw, 'Add a CSV export button.');
      assert.equal(mock.requests.filter((r) => r.path === '/v1beta/interactions').length, 3);
      assert.equal(mock.requests.filter((r) => r.method === 'DELETE').length, 1, 'the one uploaded file is deleted');
    }
  );
});
