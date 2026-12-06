import { describe, expect, it } from 'vitest';
import {
  CONTENT_SECURITY_POLICY,
  RateLimiter,
  clientKey,
  isProduction,
  originAllowed,
  secureResponse,
  validateImage,
} from '../../worker/http';

function base64Bytes(bytes: number[]): string {
  return Buffer.from(bytes).toString('base64');
}

const PNG_HEADER = base64Bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);
const JPEG_HEADER = base64Bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const WEBP_HEADER = base64Bytes([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0, 0, 0, 0]);

describe('originAllowed', () => {
  it('allows same-origin and non-browser requests', () => {
    const sameOrigin = new Request('https://app.test/api/analyze', {
      headers: { origin: 'https://app.test' },
    });
    expect(originAllowed(sameOrigin, '')).toEqual({ allowed: true, origin: 'https://app.test' });
    const noOrigin = new Request('https://app.test/api/analyze');
    expect(originAllowed(noOrigin, '').allowed).toBe(true);
  });

  it('rejects foreign origins and the opaque null origin', () => {
    const foreign = new Request('https://app.test/api/analyze', {
      headers: { origin: 'https://evil.test' },
    });
    expect(originAllowed(foreign, '').allowed).toBe(false);
    const opaque = new Request('https://app.test/api/analyze', { headers: { origin: 'null' } });
    expect(originAllowed(opaque, '').allowed).toBe(false);
  });

  it('honours an explicit allowlist', () => {
    const embedded = new Request('https://app.test/api/analyze', {
      headers: { origin: 'https://embed.test' },
    });
    expect(originAllowed(embedded, 'https://embed.test').allowed).toBe(true);
    expect(originAllowed(embedded, 'https://other.test, https://embed.test').allowed).toBe(true);
  });
});

describe('validateImage', () => {
  it('accepts a real PNG signature', () => {
    const result = validateImage({ mimeType: 'image/png', dataBase64: PNG_HEADER });
    expect(result).toEqual({ ok: true, mimeType: 'image/png', bytes: 16 });
  });

  it('accepts JPEG and WebP signatures', () => {
    expect(validateImage({ mimeType: 'image/jpeg', dataBase64: JPEG_HEADER }).ok).toBe(true);
    expect(validateImage({ mimeType: 'image/webp', dataBase64: WEBP_HEADER }).ok).toBe(true);
  });

  it('rejects MIME spoofing', () => {
    const result = validateImage({ mimeType: 'image/png', dataBase64: JPEG_HEADER });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('IMAGE_TYPE');
  });

  it('rejects unknown bytes, bad base64 and empty data', () => {
    const unknown = validateImage({ mimeType: 'image/png', dataBase64: base64Bytes([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.code).toBe('IMAGE_TYPE');

    const badBase64 = validateImage({ mimeType: 'image/png', dataBase64: '!!!!' });
    expect(badBase64.ok).toBe(false);
    if (!badBase64.ok) expect(badBase64.code).toBe('IMAGE_DATA');

    const empty = validateImage({ mimeType: 'image/png', dataBase64: '' });
    expect(empty.ok).toBe(false);

    const whitespaceOnly = validateImage({ mimeType: 'image/png', dataBase64: '   ' });
    expect(whitespaceOnly.ok).toBe(false);
    if (!whitespaceOnly.ok) expect(whitespaceOnly.code).toBe('IMAGE_DATA');
  });

  it('enforces the 3 MB decoded limit', () => {
    const result = validateImage({ mimeType: 'image/png', dataBase64: 'A'.repeat(4_200_000) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('IMAGE_SIZE');
  });
});

describe('secureResponse', () => {
  it('sets baseline security headers on every response', () => {
    const secured = secureResponse(new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }), {
      html: false,
      production: false,
    });
    expect(secured.headers.get('x-content-type-options')).toBe('nosniff');
    expect(secured.headers.get('x-frame-options')).toBe('DENY');
    expect(secured.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(secured.headers.get('content-security-policy')).toBeNull();
    expect(secured.headers.get('strict-transport-security')).toBeNull();
  });

  it('adds a CSP for HTML and HSTS in production', () => {
    const secured = secureResponse(new Response('<html></html>', { headers: { 'content-type': 'text/html' } }), {
      html: true,
      production: true,
    });
    expect(secured.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    expect(secured.headers.get('strict-transport-security')).toContain('max-age=31536000');
  });

  it('keeps a restrictive policy', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-eval');
    expect(CONTENT_SECURITY_POLICY).not.toContain('script-src *');
  });

  it('detects production mode', () => {
    expect(isProduction({ ENVIRONMENT: 'production' })).toBe(true);
    expect(isProduction({ ENVIRONMENT: 'development' })).toBe(false);
    expect(isProduction({})).toBe(false);
  });
});

describe('RateLimiter', () => {
  it('blocks after the limit and reports retry-after', () => {
    let time = 1_000;
    const limiter = new RateLimiter({ max: 2, windowMs: 1_000, now: () => time });
    expect(limiter.check('a').allowed).toBe(true);
    expect(limiter.check('a').allowed).toBe(true);
    const blocked = limiter.check('a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(1);
    expect(limiter.check('b').allowed).toBe(true);
    time = 2_100;
    expect(limiter.check('a').allowed).toBe(true);
  });

  it('can be reset', () => {
    const limiter = new RateLimiter({ max: 1, windowMs: 1_000, now: () => 0 });
    expect(limiter.check('x').allowed).toBe(true);
    expect(limiter.check('x').allowed).toBe(false);
    limiter.reset();
    expect(limiter.check('x').allowed).toBe(true);
  });
});

describe('clientKey', () => {
  it('is stable per address and does not expose the address', async () => {
    const first = new Request('https://app.test/api/analyze', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    });
    const second = new Request('https://app.test/api/analyze', {
      headers: { 'x-forwarded-for': '203.0.113.7' },
    });
    const other = new Request('https://app.test/api/analyze', {
      headers: { 'cf-connecting-ip': '198.51.100.9' },
    });
    const key = await clientKey(first);
    expect(key).toBe(await clientKey(second));
    expect(key).not.toBe(await clientKey(other));
    expect(key).not.toContain('203.0.113');
    expect(key).toMatch(/^[0-9a-f]{16}$/);
  });

  it('falls back to a local key with no address headers', async () => {
    const key = await clientKey(new Request('https://app.test/api/analyze'));
    expect(key).toMatch(/^[0-9a-f]{16}$/);
  });
});
