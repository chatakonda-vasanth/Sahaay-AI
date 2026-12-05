import { describe, expect, it } from 'vitest';
import { analyseWithRules } from '../../src/core/rules-engine';
import { buildEvidence, MEDICAL_DISCLAIMER } from '../../src/core/evidence';
import { bandFor, computeConfidence } from '../../src/core/confidence';
import type { AiAnalysis } from '../../src/core/schema';

const TEXT = 'The water is rising near the bridge and my grandmother is with me.';
const CHECKED_AT = '2026-12-05T10:00:00.000Z';

function makeAi(score: number): AiAnalysis {
  return {
    intent: { primary: 'Reach safety', secondary: [] },
    situation: { category: 'flood', summary: 'Rising water.' },
    urgency: { level: 'high', rationale: 'Rising water.', timeframeMinutes: 10 },
    people: { affected: 2, vulnerableGroups: ['Older adult'], description: 'Two people.' },
    location: { description: 'near the bridge', confidence: 'inferred' },
    missingInformation: [],
    risks: [],
    recommendedActionIds: ['call-emergency'],
    uncertainties: [],
    confidence: { score, drivers: ['Model driver'], limitations: ['Model limitation'] },
    evidenceNotes: [],
  };
}

describe('buildEvidence', () => {
  it('labels user text as unverified and live data as unavailable', () => {
    const baseline = analyseWithRules(TEXT);
    const evidence = buildEvidence({
      baseline,
      engine: 'rules',
      hasImage: false,
      location: baseline.location,
      aiEvidenceNotes: [],
      checkedAt: CHECKED_AT,
    });
    expect(evidence[0]?.kind).toBe('user-stated');
    expect(evidence[0]?.verified).toBe(false);
    const live = evidence.find((item) => item.kind === 'live-unavailable');
    expect(live?.source?.status).toBe('unavailable');
    expect(live?.verified).toBe(false);
    expect(evidence.some((item) => item.kind === 'engine-inference')).toBe(true);
    expect(evidence.some((item) => item.kind === 'official-directory' && item.verified)).toBe(true);
  });

  it('adds a model-interpretation item only when the model was used', () => {
    const baseline = analyseWithRules(TEXT);
    const withoutModel = buildEvidence({
      baseline,
      engine: 'rules',
      hasImage: false,
      location: baseline.location,
      aiEvidenceNotes: [],
      checkedAt: CHECKED_AT,
    });
    const withModel = buildEvidence({
      baseline,
      engine: 'gemini',
      hasImage: true,
      location: baseline.location,
      aiEvidenceNotes: ['The model read the wording as a flood.'],
      checkedAt: CHECKED_AT,
    });
    expect(withoutModel.some((item) => item.source?.label === 'Gemini interpretation')).toBe(false);
    expect(withModel.some((item) => item.source?.label === 'Gemini interpretation')).toBe(true);
    expect(withModel.some((item) => item.kind === 'unverified')).toBe(true);
    expect(withModel.length).toBeLessThanOrEqual(8);
  });

  it('ships a medical disclaimer constant', () => {
    expect(MEDICAL_DISCLAIMER).toMatch(/does not diagnose/i);
  });
});

describe('computeConfidence', () => {
  it('caps the deterministic engine below the high band', () => {
    const baseline = analyseWithRules(TEXT);
    const confidence = computeConfidence(baseline, null);
    expect(confidence.score).toBeLessThanOrEqual(0.74);
    expect(confidence.band).not.toBe('high');
    expect(confidence.limitations.join(' ')).toMatch(/deterministic|live/i);
  });

  it('blends model confidence but keeps it below the evidence ceiling', () => {
    const baseline = analyseWithRules(TEXT);
    const confidence = computeConfidence(baseline, makeAi(1));
    expect(confidence.score).toBeLessThanOrEqual(baseline.confidenceScore + 0.15);
    expect(confidence.score).toBeGreaterThanOrEqual(baseline.confidenceScore);
    expect(confidence.drivers).toContain('Model driver');
    expect(confidence.limitations).toContain('Model limitation');
  });

  it('deduplicates and caps drivers and limitations', () => {
    const baseline = analyseWithRules(TEXT);
    const confidence = computeConfidence(baseline, makeAi(0.6));
    expect(confidence.drivers.length).toBeLessThanOrEqual(5);
    expect(confidence.limitations.length).toBeLessThanOrEqual(5);
    expect(new Set(confidence.drivers).size).toBe(confidence.drivers.length);
  });

  it('maps scores onto bands', () => {
    expect(bandFor(0.9)).toBe('high');
    expect(bandFor(0.75)).toBe('high');
    expect(bandFor(0.6)).toBe('medium');
    expect(bandFor(0.4)).toBe('low');
  });
});
