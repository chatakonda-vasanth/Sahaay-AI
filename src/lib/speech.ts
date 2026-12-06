import type { Analysis } from '../core/schema';
import { CATEGORY_COPY, URGENCY_COPY } from './format';

export type SpeechLanguage = 'en' | 'te' | 'hi';

export const SPEECH_LOCALES: Record<SpeechLanguage, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

export const SPEECH_LANGUAGES: readonly SpeechLanguage[] = ['en', 'te', 'hi'];

export const SPEECH_LANGUAGE_LABELS: Record<SpeechLanguage, string> = {
  en: 'English',
  te: 'Telugu',
  hi: 'Hindi',
};

/** Type guard for a language value coming from a form control. */
export function isSpeechLanguage(value: string): value is SpeechLanguage {
  return SPEECH_LANGUAGES.some((language) => language === value);
}

/**
 * Map a browser language tag to one of the three supported speech languages.
 * Unknown tags fall back to English rather than guessing.
 */
export function speechLanguageFromTag(tag: string | null | undefined): SpeechLanguage {
  const normalized = (tag ?? '').toLowerCase();
  if (normalized.startsWith('te')) return 'te';
  if (normalized.startsWith('hi')) return 'hi';
  return 'en';
}

/**
 * Split a long string into safe sentence-sized pieces without breaking on
 * arbitrary character positions. Used only as a safety net for oversized
 * chunks; normal plans are already chunked by meaning.
 */
export function splitIntoSentences(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  // Keep the delimiter attached to the preceding sentence.
  const parts = trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/gu) ?? [trimmed];
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

const MAX_CHUNK_CHARS = 260;

function chunkText(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.length <= MAX_CHUNK_CHARS) return [trimmed];
  // Split on sentence boundaries first, then on commas/clauses if needed.
  const sentences = splitIntoSentences(trimmed);
  const result: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= MAX_CHUNK_CHARS) {
      result.push(sentence);
    } else {
      // Fall back to clause boundaries, never to raw character slicing.
      const clauses = sentence.split(/(?<=[,;:])\s+/u);
      let buffer = '';
      for (const clause of clauses) {
        if (buffer.length + clause.length + 1 <= MAX_CHUNK_CHARS) {
          buffer = buffer ? `${buffer} ${clause}` : clause;
        } else {
          if (buffer) result.push(buffer);
          buffer = clause;
        }
      }
      if (buffer) result.push(buffer);
    }
  }
  return result.length > 0 ? result : [trimmed.slice(0, MAX_CHUNK_CHARS)];
}

/**
 * Build an ordered list of speech chunks from a validated analysis.
 *
 * The order and content mirror the visual plan: category and urgency first,
 * then the situation summary, then each action in priority order, then the
 * gaps, risks, safety notes and evidence limits. Nothing is reordered,
 * dropped or invented. Numbers, negation and contact details are preserved
 * verbatim from the source plan.
 */
export function buildSpeechChunks(analysis: Analysis): string[] {
  const chunks: string[] = [];

  const urgencyCopy = URGENCY_COPY[analysis.urgency.level];
  chunks.push(
    `Emergency category: ${CATEGORY_COPY[analysis.situation.category]}. Urgency: ${urgencyCopy.label}. ${urgencyCopy.meaning}`,
  );

  chunks.push(`What we understood. ${analysis.situation.summary}`);

  if (analysis.people.description) {
    chunks.push(`People. ${analysis.people.description}`);
  }
  if (analysis.location.description) {
    chunks.push(`Location. ${analysis.location.description}. Confidence: ${analysis.location.confidence}.`);
  }
  chunks.push(`Urgency reason. ${analysis.urgency.rationale}`);

  if (analysis.actions.length === 0) {
    chunks.push('No validated action was generated. If this is an emergency, call 112.');
  } else {
    analysis.actions.forEach((action, index) => {
      let text = `Step ${index + 1}. ${action.title}. ${action.detail}`;
      if (action.contacts.length > 0) {
        text += ` ${action.contacts.map((contact) => `${contact.name}: ${contact.phone}`).join('. ')}.`;
      }
      chunks.push(text);
    });
  }

  if (analysis.missingInformation.length > 0) {
    chunks.push(
      `Still needed. ${analysis.missingInformation.map((item) => item.question).join(' ')}`,
    );
  }

  if (analysis.risks.length > 0) {
    chunks.push(
      `Watch out. ${analysis.risks.map((risk) => `${risk.name}. ${risk.mitigation}`).join(' ')}`,
    );
  }

  if (analysis.safety.medicalDisclaimer) {
    chunks.push(analysis.safety.medicalDisclaimer);
  }

  if (analysis.safety.injectionAttemptDetected) {
    chunks.push(
      'The description contained phrases aimed at an AI system. They were treated as data only and did not change this plan.',
    );
  }

  const uncertaintyText = analysis.uncertainties.join(' ').trim();
  if (uncertaintyText.length > 0) {
    chunks.push(`Limits and uncertainty. ${uncertaintyText}`);
  }

  chunks.push(
    `Confidence: ${analysis.confidence.band}, ${Math.round(analysis.confidence.score * 100)} percent. ${analysis.confidence.limitations.join(' ')}`.trim(),
  );

  chunks.push(
    `Analysis by ${analysis.provenance.engine === 'gemini' ? 'Gemini interpretation' : 'the deterministic safety analyzer'}. This is not a verified live report. Nothing was called, sent or shared automatically.`,
  );

  // Apply the safety-net chunking so no single utterance is excessively long,
  // while preserving sentence boundaries and order.
  const result: string[] = [];
  for (const chunk of chunks) {
    for (const piece of chunkText(chunk)) {
      if (piece.trim().length > 0) result.push(piece.trim());
    }
  }
  return result;
}

/**
 * Validate that a speech chunk list is non-empty and contains no empty entries.
 * Exposed for tests and defensive callers.
 */
export function isValidSpeechPlan(chunks: readonly string[]): boolean {
  return chunks.length > 0 && chunks.every((chunk) => chunk.trim().length > 0);
}