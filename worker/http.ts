import type { ExecutionContext } from 'hono';
import { MAX_IMAGE_BYTES, type AllowedImageMimeType } from '../src/core/limits';

/**
 * Minimal execution context for invoking the Hono app directly (Worker entry
 * and the local dev server). Neither path needs background work, so the hooks
 * are deliberate no-ops rather than an untyped escape hatch at each call site.
 */
export function createExecutionContext(): ExecutionContext {
  return {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
    props: {},
  };
}

export type RuntimeEnv = {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
};

export const DEFAULT_MODEL = 'gemini-2.5-flash';

const BASE_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'geolocation=(self), microphone=(self), camera=(), payment=(), usb=()',
};

/**
 * CSP is strict on scripts. `style-src` allows inline styles because the UI
 * sets presentational CSS variables at runtime; there is no inline script and no
 * remote origin in the policy.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function isProduction(env: RuntimeEnv): boolean {
  return (env.ENVIRONMENT ?? '').toLowerCase() === 'production';
}

export function secureResponse(
  response: Response,
  options: { html: boolean; production: boolean },
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(BASE_HEADERS)) headers.set(name, value);
  if (options.html) headers.set('content-security-policy', CONTENT_SECURITY_POLICY);
  if (options.production) {
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const ASSET_FILE = /\.[a-z0-9]{1,8}$/iu;

/** True when the path names a static file rather than a client-side route. */
export function isAssetPath(pathname: string): boolean {
  return ASSET_FILE.test(pathname);
}

const JSON_ESCAPE = /[<>&\u2028\u2029]/gu;
const JSON_ESCAPE_MAP: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

/**
 * JSON is data, not markup, but a literal `</script>` or `<!--` inside a JSON
 * string can break out of a script block if a proxy or a future consumer ever
 * inlines the body into HTML. Escaping these code points leaves the payload
 * identical after JSON.parse and removes that class of bug entirely.
 */
export async function hardenJson(response: Response): Promise<Response> {
  const type = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!type.includes('application/json')) return response;

  let text: string;
  try {
    text = await response.text();
  } catch {
    return response;
  }

  const escaped = text.replace(JSON_ESCAPE, (char) => JSON_ESCAPE_MAP[char] ?? char);
  const headers = new Headers(response.headers);
  // The escaped body has a different byte length; let the runtime recompute it.
  headers.delete('content-length');
  return new Response(escaped, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Same-origin is always allowed. Cross-origin POSTs are rejected unless the
 * origin is explicitly allowlisted, which blocks drive-by form posts even though
 * the API holds no cookies.
 */
export function originAllowed(
  request: Request,
  allowedOrigins: string,
): { allowed: boolean; origin: string | null } {
  const origin = request.headers.get('origin');
  if (!origin) return { allowed: true, origin: null };
  if (origin === 'null') return { allowed: false, origin };

  let requestOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    return { allowed: false, origin };
  }
  if (origin === requestOrigin) return { allowed: true, origin };

  const allowlist = allowedOrigins
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return { allowed: allowlist.includes(origin), origin };
}


export type ImageValidation =
  | { ok: true; mimeType: AllowedImageMimeType; bytes: number }
  | { ok: false; code: 'IMAGE_TYPE' | 'IMAGE_SIZE' | 'IMAGE_DATA'; message: string };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;

/**
 * Validate an image before it reaches the model: declared type, base64 shape,
 * decoded size and magic bytes. A mismatch between the declared and detected
 * type is rejected (MIME spoofing).
 */
export function validateImage(input: {
  mimeType: string;
  dataBase64: string;
}): ImageValidation {
  const data = input.dataBase64.replace(/\s+/gu, '');
  if (!BASE64.test(data) || data.length % 4 !== 0) {
    return { ok: false, code: 'IMAGE_DATA', message: 'The image data is not valid base64.' };
  }

  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  const bytes = Math.floor((data.length * 3) / 4) - padding;
  if (bytes <= 0) {
    return { ok: false, code: 'IMAGE_DATA', message: 'The image is empty.' };
  }
  if (bytes > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'IMAGE_SIZE',
      message: 'The image is larger than the 3 MB limit.',
    };
  }

  const detected = detectMagicBytes(data.slice(0, 32));
  if (!detected) {
    return {
      ok: false,
      code: 'IMAGE_TYPE',
      message: 'Only JPEG, PNG or WebP images are accepted.',
    };
  }
  if (detected !== input.mimeType) {
    return {
      ok: false,
      code: 'IMAGE_TYPE',
      message: 'The image content does not match the declared file type.',
    };
  }

  return { ok: true, mimeType: detected, bytes };
}

function detectMagicBytes(prefix: string): AllowedImageMimeType | null {
  const bytes = decodeBase64Prefix(prefix);
  if (!bytes) return null;

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 12) {
    const riff = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
    const webp = String.fromCharCode(bytes[8] ?? 0, bytes[9] ?? 0, bytes[10] ?? 0, bytes[11] ?? 0);
    if (riff === 'RIFF' && webp === 'WEBP') return 'image/webp';
  }
  return null;
}

function decodeBase64Prefix(prefix: string): Uint8Array | null {
  const clean = prefix.replace(/[^A-Za-z0-9+/]/gu, '');
  const aligned = clean.slice(0, clean.length - (clean.length % 4));
  if (aligned.length === 0) return null;
  try {
    const binary = atob(aligned);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

/** Hash the client address so in-memory rate-limit keys are not raw IPs. */
export async function clientKey(request: Request): Promise<string> {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address =
    request.headers.get('cf-connecting-ip') ?? forwarded ?? request.headers.get('x-real-ip') ?? 'local';
  const data = new TextEncoder().encode(address);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest).slice(0, 8);
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

/**
 * Best-effort fixed-window limiter. In a serverless runtime it is per isolate,
 * so it is a defence-in-depth layer, not a billing control. Documented as such.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private readonly max: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(options: { max: number; windowMs: number; now?: () => number }) {
    this.max = options.max;
    this.windowMs = options.windowMs;
    this.now = options.now ?? Date.now;
  }

  check(key: string): RateLimitResult {
    const timestamp = this.now();
    if (this.hits.size > 10_000) this.hits.clear();

    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= timestamp) {
      this.hits.set(key, { count: 1, resetAt: timestamp + this.windowMs });
      return { allowed: true, remaining: this.max - 1, retryAfterSeconds: 0 };
    }

    if (entry.count >= this.max) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - timestamp) / 1000)),
      };
    }

    entry.count += 1;
    return { allowed: true, remaining: this.max - entry.count, retryAfterSeconds: 0 };
  }

  reset(): void {
    this.hits.clear();
  }
}
