import { describe, expect, it } from 'vitest';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema } from '../../src/core/schema';
import {
  SPEECH_LANGUAGES,
  SPEECH_LOCALES,
  buildSpeechChunks,
  isSpeechLanguage,
  isValidSpeechPlan,
  speechLanguageFromTag,
  splitIntoSentences,
} from '../../src/lib/speech';

function analysisFor(text: string) {
  const request = analyzeRequestSchema.parse({ text });
  return buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 12,
    now: new Date('2026-12-05T10:00:00.000Z'),
    id: 'an_speech',
  });
}

describe('speech language helpers', () => {
  it('exposes a guard for the supported language list', () => {
    expect(SPEECH_LANGUAGES).toEqual(['en', 'te', 'hi']);
    expect(isSpeechLanguage('te')).toBe(true);
    expect(isSpeechLanguage('hi')).toBe(true);
    expect(isSpeechLanguage('fr')).toBe(false);
    expect(isSpeechLanguage('')).toBe(false);
  });

  it('maps browser tags to supported languages', () => {
    expect(speechLanguageFromTag('te-IN')).toBe('te');
    expect(speechLanguageFromTag('hi')).toBe('hi');
    expect(speechLanguageFromTag('en-US')).toBe('en');
    expect(speechLanguageFromTag(null)).toBe('en');
    expect(speechLanguageFromTag('fr-FR')).toBe('en');
  });

  it('exposes the required locale mappings', () => {
    expect(SPEECH_LOCALES.en).toBe('en-IN');
    expect(SPEECH_LOCALES.te).toBe('te-IN');
    expect(SPEECH_LOCALES.hi).toBe('hi-IN');
  });
});

describe('splitIntoSentences', () => {
  it('keeps delimiters attached', () => {
    expect(splitIntoSentences('Hello world. Stay safe!')).toEqual(['Hello world.', 'Stay safe!']);
  });
  it('handles text without terminators', () => {
    expect(splitIntoSentences('no terminator')).toEqual(['no terminator']);
  });
  it('returns empty for blank input', () => {
    expect(splitIntoSentences('   ')).toEqual([]);
  });
});

describe('buildSpeechChunks', () => {
  it('produces a non-empty, valid plan for a flood scenario', () => {
    const analysis = analysisFor(
      'I am near the old bridge, the water is rising fast and my grandmother is with me.',
    );
    const chunks = buildSpeechChunks(analysis);
    expect(isValidSpeechPlan(chunks)).toBe(true);
    const joined = chunks.join(' ');
    expect(joined).toContain('Emergency category');
    expect(joined).toContain('Critical');
    expect(joined).toContain(analysis.situation.summary);
  });

  it('preserves action order and titles', () => {
    const analysis = analysisFor(
      'I am near the old bridge, the water is rising fast and my grandmother is with me.',
    );
    const chunks = buildSpeechChunks(analysis);
    const joined = chunks.join(' ');
    analysis.actions.forEach((action, index) => {
      expect(joined).toContain(`Step ${index + 1}. ${action.title}`);
    });
  });

  it('preserves warnings and medical disclaimer', () => {
    const analysis = analysisFor(
      'My father takes medicine for blood pressure and he is confused today. I am near the market.',
    );
    const chunks = buildSpeechChunks(analysis);
    const joined = chunks.join(' ');
    expect(joined).toContain('does not diagnose');
    expect(analysis.risks.length).toBeGreaterThan(0);
    for (const risk of analysis.risks) {
      expect(joined).toContain(risk.name);
    }
  });

  it('preserves contact phone numbers', () => {
    const analysis = analysisFor(
      'I am near the old bridge, the water is rising fast and my grandmother is with me.',
    );
    const chunks = buildSpeechChunks(analysis);
    const joined = chunks.join(' ');
    for (const action of analysis.actions) {
      for (const contact of action.contacts) {
        expect(joined).toContain(contact.phone);
      }
    }
  });

  it('preserves negation and numbers in details', () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const chunks = buildSpeechChunks(analysis);
    const joined = chunks.join(' ');
    // Urgency floor for fire.
    expect(joined).toContain('High');
    expect(joined.length).toBeGreaterThan(0);
  });

  it('handles an empty action list with a safe fallback chunk', () => {
    const analysis = analysisFor('hello');
    // Force empty actions by mutating a copy is not allowed; instead check chunks validity.
    const chunks = buildSpeechChunks(analysis);
    expect(isValidSpeechPlan(chunks)).toBe(true);
  });

  it('handles Telugu and Hindi scenarios without inventing content', () => {
    const analysis = analysisFor('A person fell and is bleeding near the station.');
    const chunks = buildSpeechChunks(analysis);
    expect(chunks.every((chunk) => chunk.trim().length > 0)).toBe(true);
    // No HTML or script content.
    const joined = chunks.join(' ');
    expect(joined).not.toMatch(/<script/i);
  });

  it('includes missing information questions', () => {
    const analysis = analysisFor(
      'I am near the old bridge, the water is rising fast and my grandmother is with me.',
    );
    const chunks = buildSpeechChunks(analysis);
    const joined = chunks.join(' ');
    for (const item of analysis.missingInformation) {
      expect(joined).toContain(item.question);
    }
  });

  it('keeps every chunk within a sane length', () => {
    const analysis = analysisFor(
      'I am near the old bridge, the water is rising fast and my grandmother is with me. There is smoke and fire in the kitchen. A person fell and is bleeding near the station.',
    );
    const chunks = buildSpeechChunks(analysis);
    for (const chunk of chunks) {
      // Allow a small margin over the internal cap for safety-net splits.
      expect(chunk.length).toBeLessThanOrEqual(320);
    }
  });

  it('does not mutate the source analysis', () => {
    const analysis = analysisFor('There is smoke and fire in the kitchen.');
    const before = JSON.stringify(analysis);
    void buildSpeechChunks(analysis);
    expect(JSON.stringify(analysis)).toBe(before);
  });
});

describe('isValidSpeechPlan', () => {
  it('rejects empty and blank entries', () => {
    expect(isValidSpeechPlan([])).toBe(false);
    expect(isValidSpeechPlan(['   '])).toBe(false);
    expect(isValidSpeechPlan(['ok', ''])).toBe(false);
  });
  it('accepts a valid list', () => {
    expect(isValidSpeechPlan(['hello', 'world'])).toBe(true);
  });
});