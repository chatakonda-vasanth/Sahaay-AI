import { describe, expect, it } from 'vitest';
import worker from '../../worker/index';

const html = '<!doctype html><html lang="en"><body>app</body></html>';

function assets(handler: (request: Request) => Promise<Response> | Response) {
  return { fetch: async (request: Request) => handler(request) };
}

describe('worker entry point', () => {
  it('serves the API through the same entry point', async () => {
    const response = await worker.fetch(new Request('http://localhost/api/health'), {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', aiConfigured: false });
  });

  it('returns 404 when no assets binding exists', async () => {
    const response = await worker.fetch(new Request('http://localhost/'), {});
    expect(response.status).toBe(404);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('serves an asset with a CSP when it is HTML', async () => {
    const response = await worker.fetch(new Request('http://localhost/'), {
      ASSETS: assets(() => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('falls back to index.html for a client route', async () => {
    const env = {
      ASSETS: assets((request) => {
        if (new URL(request.url).pathname === '/index.html') {
          return new Response(html, { headers: { 'content-type': 'text/html' } });
        }
        return new Response('missing', { status: 404 });
      }),
    };
    const response = await worker.fetch(new Request('http://localhost/analysis/123'), env);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('app');
  });

  it('does not fall back for a missing asset path', async () => {
    const env = { ASSETS: assets(() => new Response('missing', { status: 404 })) };
    const response = await worker.fetch(new Request('http://localhost/assets/app.js'), env);
    expect(response.status).toBe(404);
  });

  it('returns 404 when the SPA fallback is also missing', async () => {
    const env = { ASSETS: assets(() => new Response('missing', { status: 404 })) };
    const response = await worker.fetch(new Request('http://localhost/some/route'), env);
    expect(response.status).toBe(404);
  });

  it('passes a non-HTML asset through with security headers', async () => {
    const env = {
      ASSETS: assets(() => new Response('body{}', { headers: { 'content-type': 'text/css' } })),
    };
    const response = await worker.fetch(new Request('http://localhost/assets/app.css'), env);
    expect(response.headers.get('content-security-policy')).toBeNull();
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('returns 404 for a missing asset even when the asset layer serves the SPA shell', async () => {
    // Workers assets answer unknown paths with index.html and a 200. A request
    // that names a file must not be told that the file exists.
    const env = {
      ASSETS: assets(() => new Response(html, { headers: { 'content-type': 'text/html' } })),
    };
    const response = await worker.fetch(new Request('http://localhost/assets/missing.js'), env);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('Not found');
    expect(response.headers.get('content-type')).toBe('text/plain;charset=UTF-8');
  });

  it('still serves a real .html file through the asset layer', async () => {
    const env = {
      ASSETS: assets(() => new Response(html, { headers: { 'content-type': 'text/html' } })),
    };
    const response = await worker.fetch(new Request('http://localhost/index.html'), env);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
});
