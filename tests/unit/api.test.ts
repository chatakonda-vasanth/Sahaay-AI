import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyze, ApiError, fetchHealth } from '../../src/lib/api';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema, analyzeResponseSchema } from '../../src/core/schema';

const FLOOD = 'I am near the old bridge and the water is rising fast.';

function validPayload() {
  const request = analyzeRequestSchema.parse({ text: FLOOD });
  const analysis = buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 5,
    id: 'an_api',
    now: new Date('2026-12-05T10:00:00.000Z'),
  });
  return analyzeResponseSchema.parse({ analysis, engine: 'rules', notices: [] });
}

function stubFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const mock = vi.fn(handler);
  vi.stubGlobal('fetch', mock);
  return mock;
}

const signal = new AbortController().signal;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('analyze request', () => {
  it('sends the exact JSON payload and returns the parsed response', async () => {
    const payload = validPayload();
    const mock = stubFetch(async () => new Response(JSON.stringify(payload), { status: 200 }));

    const result = await analyze({ text: FLOOD, inputMode: 'text' }, signal);

    expect(result.analysis.id).toBe('an_api');
    const [url, init] = mock.mock.calls[0] ?? [];
    expect(String(url)).toBe('/api/analyze');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ text: FLOOD, inputMode: 'text' });
  });

  it('surfaces a validated error body with its code, status and field errors', async () => {
    stubFetch(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'INVALID_REQUEST',
              message: 'The request did not pass validation.',
              fieldErrors: ['text: too short to analyse'],
            },
          }),
          { status: 422 },
        ),
    );

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('INVALID_REQUEST');
    expect(error.status).toBe(422);
    expect(error.fieldErrors).toEqual(['text: too short to analyse']);
  });

  it('falls back to a generic message for a body outside the error contract', async () => {
    stubFetch(async () => new Response(JSON.stringify({ error: { code: 42 } }), { status: 500 }));

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error.code).toBe('REQUEST_FAILED');
    expect(error.message).toBe('The request could not be completed.');
    expect(error.status).toBe(500);
    expect(error.fieldErrors).toEqual([]);
  });

  it('keeps a generic message for a non-JSON error page', async () => {
    stubFetch(async () => new Response('<html>Bad gateway</html>', { status: 502 }));

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error.code).toBe('REQUEST_FAILED');
    expect(error.message).not.toContain('Bad gateway');
    expect(error.status).toBe(502);
  });

  it('rejects a success body that does not match the analysis contract', async () => {
    stubFetch(async () => new Response(JSON.stringify({ analysis: {} }), { status: 200 }));

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error.code).toBe('BAD_RESPONSE');
    expect(error.status).toBe(200);
  });

  it('reports unreadable success bodies as a bad response', async () => {
    stubFetch(async () => new Response('not json', { status: 200 }));

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error.code).toBe('BAD_RESPONSE');
    expect(error.message).toMatch(/could not be read/i);
  });

  it('maps a transport failure to NETWORK', async () => {
    stubFetch(async () => {
      throw new TypeError('Failed to fetch');
    });

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error.code).toBe('NETWORK');
    expect(error.status).toBe(0);
  });

  it('rethrows an abort instead of reporting it as an API error', async () => {
    stubFetch(async () => {
      throw new DOMException('The operation was aborted.', 'AbortError');
    });

    const error = await analyze({ text: FLOOD, inputMode: 'text' }, signal).catch((thrown) => thrown);

    expect(error).toBeInstanceOf(DOMException);
    expect(error).not.toBeInstanceOf(ApiError);
  });
});

describe('fetchHealth', () => {
  it('parses a healthy response', async () => {
    stubFetch(
      async () =>
        new Response(
          JSON.stringify({
            status: 'ok',
            aiConfigured: false,
            model: null,
            directoryRegion: 'India (static directory)',
            promptVersion: 'sahaayai-analysis-v1',
            timestamp: '2026-12-05T10:00:00.000Z',
          }),
          { status: 200 },
        ),
    );

    const health = await fetchHealth(signal);
    expect(health?.status).toBe('ok');
    expect(health?.aiConfigured).toBe(false);
  });

  it('returns null for a failed or malformed health response', async () => {
    stubFetch(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    expect(await fetchHealth(signal)).toBeNull();

    stubFetch(async () => new Response('down', { status: 503 }));
    expect(await fetchHealth(signal)).toBeNull();

    stubFetch(async () => {
      throw new Error('offline');
    });
    expect(await fetchHealth(signal)).toBeNull();
  });
});
