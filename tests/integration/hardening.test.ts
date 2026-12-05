import { describe, expect, it } from 'vitest';
import { createApiApp } from '../../worker/app';
import { hardenJson } from '../../worker/http';

const ENDPOINT = 'http://localhost/api/analyze';

function post(body: unknown) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  } satisfies RequestInit;
}

describe('API response hardening', () => {
  it('escapes markup-breaking characters without changing the parsed payload', async () => {
    const app = createApiApp({ env: {} });
    const hostile = 'Smoke and fire </script><script>alert(1)</script> near the market and shops';
    const response = await app.request(ENDPOINT, post({ text: hostile }));
    expect(response.status).toBe(200);

    const raw = await response.text();
    expect(raw).not.toContain('</script>');
    expect(raw).not.toContain('<script>');
    expect(raw).toContain('\\u003c');

    // The escaping is lossless JSON: consumers still see the original text.
    const parsed = JSON.parse(raw) as {
      analysis: { input: { redactedPreview: string } };
    };
    expect(parsed.analysis.input.redactedPreview).toContain('</script>');
  });

  it('leaves a non-JSON response completely untouched', async () => {
    const original = new Response('<p>a & b</p>', { headers: { 'content-type': 'text/html' } });
    const hardened = await hardenJson(original);
    expect(hardened).toBe(original);
  });

  it('drops a stale content-length after escaping changes the byte count', async () => {
    const original = new Response('{"message":"<b>x</b>"}', {
      headers: { 'content-type': 'application/json', 'content-length': '22' },
    });
    const hardened = await hardenJson(original);
    expect(hardened.headers.get('content-length')).toBeNull();
    expect(await hardened.json()).toEqual({ message: '<b>x</b>' });
  });

  it('keeps error responses hardened and free of internals', async () => {
    const app = createApiApp({ env: {} });
    const response = await app.request(ENDPOINT, post({ text: '<b>' }));
    expect(response.status).toBe(422);
    const raw = await response.text();
    expect(raw).not.toContain('<b>');
    const parsed = JSON.parse(raw) as { error: { code: string; fieldErrors: string[] } };
    expect(parsed.error.code).toBe('INVALID_REQUEST');
    expect(parsed.error.fieldErrors.length).toBeGreaterThan(0);
  });
});
