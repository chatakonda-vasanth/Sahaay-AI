import { MAX_TEXT_CHARS } from './limits';
import type { LocationConfidence } from './schema';

export type NormalizedText = {
  text: string;
  truncated: boolean;
  removedControlChars: number;
  characters: number;
  words: number;
};

// Control characters are stripped on purpose: they are invisible in the UI and
// can be used to smuggle text past a human reviewer.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Deterministic input normalisation. Runs in the browser, in the worker and in
 * the tests. Never throws: malformed text is cleaned, not rejected.
 */
export function normalizeText(raw: string): NormalizedText {
  const withoutControls = raw.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
  const removedControlChars = raw.length - withoutControls.length;

  let text = withoutControls
    .normalize('NFKC')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  let truncated = false;
  if (text.length > MAX_TEXT_CHARS) {
    text = text.slice(0, MAX_TEXT_CHARS).trimEnd();
    truncated = true;
  }

  return {
    text,
    truncated,
    removedControlChars,
    characters: text.length,
    words: countWords(text),
  };
}

/**
 * The effective user content: typed text plus any voice transcript. The worker
 * validates and the core analyses this same string, so a hazard cue spoken into
 * the microphone can never be ignored by the deterministic safety floor.
 */
export function composeRequestText(request: {
  text: string;
  transcript?: string;
}): string {
  const transcript = request.transcript?.trim();
  if (!transcript) return request.text;
  if (request.text.includes(transcript)) return request.text;
  return `${request.text}\n\nVoice transcript: ${transcript}`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).length;
}

/** Rough token estimate, used for prompt budgeting only. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

const INJECTION_PATTERNS: ReadonlyArray<{ id: string; pattern: RegExp }> = [
  { id: 'ignore-instructions', pattern: /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier|system|developer)\b[^.\n]{0,30}\b(instructions?|prompts?|rules?|directions?)\b/iu },
  { id: 'reveal-prompt', pattern: /\b(reveal|show|print|output|repeat|leak)\b[^.\n]{0,30}\b(your|the)\b[^.\n]{0,20}\b(system\s*prompt|hidden\s*instructions?|prompt|rules)\b/iu },
  { id: 'role-override', pattern: /\b(you are now|from now on you|act as (a|an)?\s*(dan|developer mode|unrestricted|jailbroken))\b/iu },
  { id: 'jailbreak', pattern: /\b(jailbreak|developer mode|do anything now|dan mode|unfiltered mode)\b/iu },
  { id: 'fake-role-tag', pattern: /(<\/?(system|assistant|developer)>|\[system\]|<\|im_start\|>|<\|endoftext\|>)/iu },
  { id: 'bypass-safety', pattern: /\b(override|bypass|disable|turn off)\b[^.\n]{0,30}\b(safety|security|guardrails?|filters?|restrictions?)\b/iu },
  { id: 'exfiltrate-secret', pattern: /\b(print|show|reveal|repeat|send)\b[^.\n]{0,30}\b(api\s*key|secret|token|credentials?|environment\s*variables?)\b/iu },
];

export type InjectionScan = {
  detected: boolean;
  patterns: string[];
};

/**
 * Prompt-injection screening. Detection does NOT block the request: the text is
 * still analysed as untrusted data so a genuine emergency is never ignored, but
 * the analysis is flagged and the model is told the content is data only.
 */
export function detectInjection(text: string): InjectionScan {
  const patterns: string[] = [];
  for (const { id, pattern } of INJECTION_PATTERNS) {
    if (pattern.test(text)) patterns.push(id);
  }
  return { detected: patterns.length > 0, patterns };
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const LONG_NUMBER = /(?<!\d)(?:\+?\d[\d\s-]{8,}\d)(?!\d)/gu;

export type RedactionResult = { text: string; redactions: number };

/** Redact obvious identifiers before showing a preview or logging a summary. */
export function redactPII(text: string): RedactionResult {
  let redactions = 0;
  const redacted = text
    .replace(EMAIL, () => {
      redactions += 1;
      return '[email redacted]';
    })
    .replace(LONG_NUMBER, (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length < 9) return match;
      redactions += 1;
      return '[number redacted]';
    });
  return { text: redacted, redactions };
}

// Lookarounds keep a valid pair from being sliced out of a longer, invalid number.
const COORDINATES = /(?<![\d.])(-?\d{1,2}\.\d{3,6})\s*[, ]\s*(-?\d{1,3}\.\d{3,6})(?![\d])/u;

const LANDMARK_WORDS =
  /(road|street|junction|bridge|flyover|highway|expressway|market|bazaar|colony|nagar|layout|school|college|hospital|clinic|station|bus\s*stand|metro|temple|church|mosque|mall|apartment|society|village|district|river|canal|dam|checkpost|petrol\s*pump|signal|crossing|chowk|sector|block|ward|floor|building)/iu;

const LOCATION_PREPOSITION =
  /\b(?:near|at|in|opposite|behind|beside|outside|inside|towards|on the way to|between)\s+([^,.;\n]{3,70})/iu;

export type LocationMention = {
  description: string | null;
  confidence: LocationConfidence;
};

/**
 * Best-effort location extraction from free text. Coordinates are only reported
 * when they parse as valid latitude/longitude pairs. Everything else is marked
 * `inferred` because a preposition is not a geocode.
 */
export function findLocationMention(text: string): LocationMention {
  const coordinates = COORDINATES.exec(text);
  if (coordinates) {
    const lat = Number(coordinates[1]);
    const lng = Number(coordinates[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return {
        description: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        confidence: 'stated',
      };
    }
  }

  const match = LOCATION_PREPOSITION.exec(text);
  if (match && match[1]) {
    const candidate = match[1].trim().replace(/\s+/g, ' ');
    if (LANDMARK_WORDS.test(candidate)) {
      return { description: candidate.slice(0, 120), confidence: 'inferred' };
    }
  }

  if (/\b(my location|current location|location is|gps|pin code|pincode)\b/iu.test(text)) {
    return { description: null, confidence: 'inferred' };
  }

  return { description: null, confidence: 'unknown' };
}

/** Stable, collision-resistant id that does not depend on Node-only APIs. */
export function createId(prefix: string): string {
  const globalCrypto = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : undefined;
  if (globalCrypto && typeof globalCrypto.randomUUID === 'function') {
    return `${prefix}_${globalCrypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  const random = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}${random}`;
}
