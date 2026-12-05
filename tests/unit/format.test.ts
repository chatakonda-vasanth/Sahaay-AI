import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COPY,
  URGENCY_COPY,
  buildPlanText,
  confidenceLabel,
  engineLabel,
  percent,
  telHref,
} from '../../src/lib/format';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema } from '../../src/core/schema';

function analysisFor(text: string) {
  const request = analyzeRequestSchema.parse({ text });
  return buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 12,
    now: new Date('2026-12-05T10:00:00.000Z'),
    id: 'an_test',
  });
}

describe('format helpers', () => {
  it('has copy for every urgency and category', () => {
    expect(URGENCY_COPY.critical.label).toBe('Critical');
    expect(CATEGORY_COPY.flood).toMatch(/flood/i);
    expect(CATEGORY_COPY['public-safety']).toMatch(/claim/i);
  });

  it('formats confidence and labels', () => {
    expect(percent(0.664)).toBe('66%');
    expect(confidenceLabel('high')).toBe('High confidence');
    expect(confidenceLabel('low')).toBe('Low confidence');
    expect(engineLabel('gemini')).toContain('Gemini');
    expect(engineLabel('rules')).toMatch(/deterministic/i);
  });

  it('builds tel links without spaces or punctuation', () => {
    expect(telHref('112')).toBe('tel:112');
    expect(telHref('+91 98765-43210')).toBe('tel:+919876543210');
  });

  it('builds a plain-text plan with actions, questions and a disclaimer', () => {
    const analysis = analysisFor(
      'My father takes medicine for blood pressure and he is confused today. I am near the market.',
    );
    const plan = buildPlanText(analysis);
    expect(plan).toContain('SahaayAI plan');
    expect(plan).toContain(analysis.situation.summary);
    expect(plan).toContain('Actions');
    expect(plan).toContain('Still needed');
    expect(plan).toContain('does not diagnose');
    expect(plan).not.toMatch(/<script/i);
  });
});
