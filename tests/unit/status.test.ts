import { describe, expect, it } from 'vitest';
import { statusMessageFor } from '../../src/lib/status';
import { ApiError } from '../../src/lib/api';
import { buildAnalysis } from '../../src/core/analysis';
import { analyzeRequestSchema, analyzeResponseSchema } from '../../src/core/schema';

function successState() {
  const request = analyzeRequestSchema.parse({
    text: 'There is smoke in the corridor and the alarm is going off.',
  });
  const analysis = buildAnalysis({
    request,
    ai: null,
    engine: 'rules',
    model: null,
    durationMs: 9,
    id: 'an_status',
    now: new Date('2026-12-05T10:00:00.000Z'),
  });
  return {
    status: 'success' as const,
    response: analyzeResponseSchema.parse({ analysis, engine: 'rules', notices: [] }),
  };
}

describe('statusMessageFor', () => {
  it('is silent while idle', () => {
    expect(statusMessageFor({ status: 'idle' })).toBe('');
  });

  it('announces the in-flight analysis', () => {
    expect(statusMessageFor({ status: 'loading' })).toBe('Analysing your description.');
  });

  it('includes the error message without the input text', () => {
    const state = {
      status: 'error' as const,
      error: new ApiError('RATE_LIMITED', 'Too many analyses from this address.'),
    };
    expect(statusMessageFor(state)).toBe('Analysis failed. Too many analyses from this address.');
  });

  it('summarises urgency and action count on success', () => {
    const state = successState();
    const message = statusMessageFor(state);
    expect(message).toMatch(/^Analysis ready\. Urgency /);
    expect(message).toContain(String(state.response.analysis.actions.length));
  });
});
