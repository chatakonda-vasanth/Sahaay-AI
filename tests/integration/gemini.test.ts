import { describe, expect, it, vi } from 'vitest';
import { GeminiError, invokeGemini } from '../../worker/gemini';

const VALID_AI = {
  intent: { primary: 'Reach safety', secondary: [] },
  situation: { category: 'flood', summary: 'Rising water.' },
  urgency: { level: 'high', rationale: 'Rising water.', timeframeMinutes: 10 },
  people: { affected: 2, vulnerableGroups: ['Older adult'], description: 'Two people.' },
  location: { description: 'near the bridge', confidence: 'inferred' },
  missingInformation: [],
  risks: [],
  recommendedActionIds: ['call-emergency'],
  uncertainties: [],
  confidence: { score: 0.7, drivers: [], limitations: [] },
  evidenceNotes: [],
};

function geminiResponse(text: string): Response {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function stubFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  return vi.fn(handler) as unknown as typeof fetch;
}

const baseArgs = {
  text: 'The water is rising near the bridge',
  apiKey: 'test-key',
  model: 'gemini-2.5-flash',
  timeoutMs: 500,
} as const;

describe('invokeGemini', () => {
  it('sends a schema-constrained request and parses the JSON candidate', async () => {
    let captured: { url: string; body: unknown; headers: Record<string, string> } | null = null;
    const fetchImpl = stubFetch(async (input, init) => {
      captured = {
        url: String(input),
        body: init?.body ? JSON.parse(String(init.body)) : null,
        headers: (init?.headers ?? {}) as Record<string, string>,
      };
      return geminiResponse(JSON.stringify(VALID_AI));
    });

    const result = await invokeGemini({ ...baseArgs, fetchImpl });
    expect(result.ai.situation.category).toBe('flood');
    expect(result.model).toBe('gemini-2.5-flash');
    expect(result.rawChars).toBeGreaterThan(0);

    expect(captured).not.toBeNull();
    const request = captured as unknown as {
      url: string;
      body: {
        generationConfig: { responseMimeType: string; responseSchema: unknown; temperature: number };
        systemInstruction: { parts: Array<{ text: string }> };
        contents: Array<{ parts: Array<{ text?: string }> }>;
      };
      headers: Record<string, string>;
    };
    expect(request.url).toContain('/models/gemini-2.5-flash:generateContent');
    expect(request.body.generationConfig.responseMimeType).toBe('application/json');
    expect(request.body.generationConfig.responseSchema).toBeTruthy();
    expect(request.body.generationConfig.temperature).toBeLessThan(0.5);
    expect(request.body.systemInstruction.parts[0]?.text).toContain('SahaayAI');
    expect(request.body.contents[0]?.parts[0]?.text).toContain('untrusted');
    expect(request.headers['x-goog-api-key']).toBe('test-key');
  });

  it('strips markdown fences from the candidate', async () => {
    const fetchImpl = stubFetch(async () => geminiResponse('```json\n' + JSON.stringify(VALID_AI) + '\n```'));
    const result = await invokeGemini({ ...baseArgs, fetchImpl });
    expect(result.ai.intent.primary).toBe('Reach safety');
  });

  it('includes an inline image part only when a photo is supplied', async () => {
    let imagePart: unknown = null;
    const fetchImpl = stubFetch(async (_input, init) => {
      const body = JSON.parse(String(init?.body));
      imagePart = body.contents[0].parts[1] ?? null;
      return geminiResponse(JSON.stringify(VALID_AI));
    });
    await invokeGemini({
      ...baseArgs,
      image: { mimeType: 'image/png', dataBase64: 'A'.repeat(48) },
      fetchImpl,
    });
    expect(imagePart).toMatchObject({ inlineData: { mimeType: 'image/png' } });
  });

  it('maps a rate limit to a typed error', async () => {
    const fetchImpl = stubFetch(async () => new Response('{}', { status: 429 }));
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({
      name: 'GeminiError',
      code: 'rate-limited',
    });
  });

  it('maps server errors to a typed error', async () => {
    const fetchImpl = stubFetch(async () => new Response('{}', { status: 503 }));
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'upstream' });
  });

  it('rejects a non-JSON body', async () => {
    const fetchImpl = stubFetch(
      async () => new Response('<html>oops</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'invalid-json' });
  });

  it('rejects a candidate that is not JSON', async () => {
    const fetchImpl = stubFetch(async () => geminiResponse('Sure! Here is your analysis.'));
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'invalid-json' });
  });

  it('rejects a candidate that does not match the schema', async () => {
    const fetchImpl = stubFetch(async () => geminiResponse(JSON.stringify({ hello: 'world' })));
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'invalid-shape' });
  });

  it('rejects an empty candidate', async () => {
    const fetchImpl = stubFetch(async () => geminiResponse(''));
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'invalid-shape' });
  });

  it('reports a blocked prompt', async () => {
    const fetchImpl = stubFetch(
      async () =>
        new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'blocked' });
  });

  it('times out and reports a typed timeout', async () => {
    const fetchImpl = stubFetch(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );
    await expect(invokeGemini({ ...baseArgs, timeoutMs: 5, fetchImpl })).rejects.toMatchObject({
      code: 'timeout',
    });
  });

  it('reports an unreachable service without leaking internals', async () => {
    const fetchImpl = stubFetch(async () => {
      throw new TypeError('network down');
    });
    const error = await invokeGemini({ ...baseArgs, fetchImpl }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GeminiError);
    expect((error as GeminiError).code).toBe('upstream');
    expect((error as GeminiError).message).not.toContain('network down');
  });

  it('retries once on a transient 503 and then succeeds', async () => {
    let calls = 0;
    const fetchImpl = stubFetch(async () => {
      calls += 1;
      if (calls === 1) return new Response('{}', { status: 503 });
      return geminiResponse(JSON.stringify(VALID_AI));
    });

    const result = await invokeGemini({ ...baseArgs, timeoutMs: 5_000, fetchImpl });
    expect(calls).toBe(2);
    expect(result.ai.situation.category).toBe('flood');
  });

  it('retries a rate limit once and then reports it as rate-limited', async () => {
    let calls = 0;
    const fetchImpl = stubFetch(async () => {
      calls += 1;
      return new Response('{}', { status: 429 });
    });

    await expect(invokeGemini({ ...baseArgs, timeoutMs: 5_000, fetchImpl })).rejects.toMatchObject({
      code: 'rate-limited',
    });
    expect(calls).toBe(2);
  });

  it('never retries a timeout, because the caller is already waiting', async () => {
    let calls = 0;
    const fetchImpl = stubFetch(
      (_input, init) => {
        calls += 1;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    );

    await expect(invokeGemini({ ...baseArgs, timeoutMs: 20, fetchImpl })).rejects.toMatchObject({
      code: 'timeout',
    });
    expect(calls).toBe(1);
  });

  it('does not retry when the remaining budget is too small', async () => {
    let calls = 0;
    const fetchImpl = stubFetch(async () => {
      calls += 1;
      return new Response('{}', { status: 503 });
    });

    await expect(invokeGemini({ ...baseArgs, timeoutMs: 400, fetchImpl })).rejects.toMatchObject({
      code: 'upstream',
    });
    expect(calls).toBe(1);
  });

  it('reports a safety stop as blocked rather than as an outage', async () => {
    const fetchImpl = stubFetch(
      async () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(invokeGemini({ ...baseArgs, fetchImpl })).rejects.toMatchObject({ code: 'blocked' });
  });

  it('reports a truncated answer as an unusable shape', async () => {
    const fetchImpl = stubFetch(
      async () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: 'MAX_TOKENS' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
    const error = await invokeGemini({ ...baseArgs, fetchImpl }).catch((caught: unknown) => caught);
    expect((error as GeminiError).code).toBe('invalid-shape');
    expect((error as GeminiError).message).toMatch(/stopped before completing/i);
  });
});
