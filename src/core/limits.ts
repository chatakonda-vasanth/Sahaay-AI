/**
 * Shared limits. Imported by the browser, the worker and the tests so a single
 * source of truth defines what "too large" means on both sides of the wire.
 */
export const MAX_TEXT_CHARS = 4000;
export const MAX_IMAGE_BYTES = 3_000_000;
export const MAX_REQUEST_BYTES = 4_500_000;
export const MIN_TEXT_CHARS = 4;

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX_REQUESTS = 20;

export const MAX_ACTIONS = 6;
export const MAX_MISSING_INFO = 4;
export const MAX_RISKS = 5;
export const MAX_UNCERTAINTIES = 5;

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** Type guard for an untrusted MIME type string (e.g. from a File). */
export function isAllowedImageMimeType(value: string): value is AllowedImageMimeType {
  return ALLOWED_IMAGE_MIME_TYPES.some((allowed) => allowed === value);
}

export const PROMPT_VERSION = 'sahaayai-analysis-v1';
