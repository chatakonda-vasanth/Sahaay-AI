import { describe, expect, it } from 'vitest';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_REQUEST_BYTES,
  isAllowedImageMimeType,
} from '../../src/core/limits';

describe('shared limits', () => {
  it('keeps the request limit above the image limit', () => {
    expect(MAX_REQUEST_BYTES).toBeGreaterThan(MAX_IMAGE_BYTES);
  });

  it('accepts exactly the declared image MIME types', () => {
    for (const type of ALLOWED_IMAGE_MIME_TYPES) {
      expect(isAllowedImageMimeType(type)).toBe(true);
    }
    expect(ALLOWED_IMAGE_MIME_TYPES).toHaveLength(3);
    expect(isAllowedImageMimeType('image/gif')).toBe(false);
    expect(isAllowedImageMimeType('text/html')).toBe(false);
    expect(isAllowedImageMimeType('')).toBe(false);
  });
});
