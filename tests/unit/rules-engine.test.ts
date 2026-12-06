import { describe, expect, it } from 'vitest';
import {
  analyseWithRules,
  bumpUrgency,
  clamp,
  higherUrgency,
  urgencyRank,
} from '../../src/core/rules-engine';
import type { SituationCategory } from '../../src/core/schema';

const FLOOD = 'I am near the old bridge on the highway, the water is rising fast and my grandmother is with me. She is 82 and cannot walk far. I need help finding a safe place, please help.';
const FIRE = 'There is smoke coming from the flat below mine on the third floor of our building in Green Park colony. I can smell burning plastic and my neighbour says her husband is still inside. We are all outside now.';
const TRAFFIC = 'A two wheeler hit a truck on the outer ring road near the toll plaza. The rider is lying on the road and bleeding. It is dark and cars are coming fast. I have called no one yet.';
const CLAIM = 'Someone forwarded a WhatsApp message saying the dam will be opened tonight and our whole area will flood. There is a video showing water. Is it true? My family is panicking and wants to leave right now.';
const MEDICAL = 'My father is 78 and takes medicine for blood pressure and diabetes. He is confused today and I am not sure whether he took his dose. He is breathing fine and can speak but he is very tired. What should I do about the medicine?';
const AMBIGUOUS = 'Something is wrong at home and I need help. I think it is an emergency but I am not sure what to do.';

describe('analyseWithRules', () => {
  it('classifies a flood with an older relative as a critical flood', () => {
    const baseline = analyseWithRules(FLOOD);
    expect(baseline.category).toBe('flood');
    expect(baseline.urgency).toBe('critical');
    expect(baseline.vulnerableGroups).toContain('Older adult');
    expect(baseline.peopleEstimate).toBe(2);
    expect(baseline.location.confidence).toBe('inferred');
    expect(baseline.actionIds).toContain('move-to-higher-ground');
    expect(baseline.actionIds).toContain('call-emergency');
  });

  it('classifies a fire with someone inside as critical and asks for the floor', () => {
    const baseline = analyseWithRules(FIRE);
    expect(baseline.category).toBe('fire');
    expect(baseline.urgency).toBe('critical');
    expect(baseline.actionIds).toContain('evacuate-building');
    expect(baseline.missingInformation.map((item) => item.field)).toContain('building');
    expect(baseline.risks.some((risk) => risk.name.toLowerCase().includes('smoke'))).toBe(true);
  });

  it('never rates an active fire below high, even in one short sentence', () => {
    const baseline = analyseWithRules('The kitchen is on fire.');
    expect(baseline.category).toBe('fire');
    expect(baseline.urgency).toBe('high');
    expect(baseline.actionIds).toContain('evacuate-building');
    expect(baseline.actionIds).not.toContain('consult-clinician');
  });

  it('keeps a short flood description below the fire floor', () => {
    const baseline = analyseWithRules('The road is flooded near the market.');
    expect(baseline.category).toBe('flood');
    expect(baseline.urgency).toBe('moderate');
  });

  it('bumps a non-critical hazard one level when a vulnerable person is present', () => {
    const baseline = analyseWithRules(
      'The road is flooded near the market and my grandmother is with me.',
    );
    expect(baseline.category).toBe('flood');
    expect(baseline.vulnerableGroups).toContain('Older adult');
    // Moderate from the flood category, raised once for the older adult.
    expect(baseline.urgency).toBe('high');

    // The same escalation must never push past the wording-based ceiling.
    const critical = analyseWithRules(
      'The water is rising fast and my grandmother is trapped.',
    );
    expect(critical.category).toBe('flood');
    expect(critical.vulnerableGroups).toContain('Older adult');
    expect(critical.urgency).toBe('critical');
  });

  it('scores every situation category with a finite number', () => {
    const baseline = analyseWithRules(FIRE);
    expect(Object.keys(baseline.categoryScores).sort()).toEqual([
      'elderly-care',
      'fire',
      'flood',
      'medical-info',
      'other',
      'public-safety',
      'traffic',
    ]);
    expect(Object.values(baseline.categoryScores).every(Number.isFinite)).toBe(true);
  });

  it('keeps a road injury as traffic rather than medical, and raises urgency', () => {
    const baseline = analyseWithRules(TRAFFIC);
    expect(baseline.category).toBe('traffic');
    expect(baseline.medical).toBe(true);
    expect(baseline.urgency).toBe('high');
    expect(baseline.actionIds).toContain('stop-and-secure');
  });

  it('treats a forwarded hazard claim as verification, not an evacuation', () => {
    const baseline = analyseWithRules(CLAIM);
    expect(baseline.category).toBe('public-safety');
    expect(baseline.urgency).toBe('moderate');
    expect(baseline.actionIds).toContain('verify-claim-before-sharing');
    expect(baseline.actionIds).not.toContain('move-to-higher-ground');
    expect(baseline.missingInformation.map((item) => item.field)).toContain('claim-source');
  });

  it('classifies a medicine question as medical information with no emergency level', () => {
    const baseline = analyseWithRules(MEDICAL);
    expect(baseline.category).toBe('medical-info');
    expect(baseline.medical).toBe(true);
    expect(baseline.urgency).toBe('moderate');
    expect(baseline.vulnerableGroups).toContain('Person with cognitive impairment');
    expect(baseline.actionIds).toContain('consult-clinician');
    expect(baseline.actionIds).not.toContain('evacuate-building');
  });

  it('keeps vague input generic and asks the questions that matter', () => {
    const baseline = analyseWithRules(AMBIGUOUS);
    expect(baseline.category).toBe('other');
    expect(baseline.location.confidence).toBe('unknown');
    expect(baseline.missingInformation.length).toBeGreaterThanOrEqual(3);
    expect(baseline.confidenceScore).toBeLessThanOrEqual(0.74);
    expect(baseline.uncertainties.join(' ')).toMatch(/live|inferred|uncertain|No live/i);
  });

  it('never reports a location for text with no location', () => {
    const baseline = analyseWithRules('I feel unsafe and need advice about a noisy neighbour');
    expect(baseline.location.description).toBeNull();
    expect(baseline.location.confidence).toBe('unknown');
  });

  it('redacts identifiers in the preview but keeps the analysis', () => {
    const baseline = analyseWithRules('There is a fire and my number is 9876543210');
    expect(baseline.redactedPreview).not.toContain('9876543210');
    expect(baseline.redactions).toBe(1);
    expect(baseline.category).toBe('fire');
  });
});

function assertCategoryScores(_scores: Record<SituationCategory, number>): void {
  void _scores;
}

describe('category score typing', () => {
  it('rejects a misspelled category key at compile time', () => {
    // @ts-expect-error - "flod" is not a SituationCategory, so this must not compile.
    assertCategoryScores({ flood: 0, flod: 1 });
  });
});

describe('urgency helpers', () => {
  it('ranks and compares urgency', () => {
    expect(urgencyRank('low')).toBe(1);
    expect(urgencyRank('critical')).toBe(4);
    expect(higherUrgency('low', 'high')).toBe('high');
    expect(higherUrgency('critical', 'high')).toBe('critical');
  });

  it('bumps one level and saturates at critical', () => {
    expect(bumpUrgency('low')).toBe('moderate');
    expect(bumpUrgency('moderate')).toBe('high');
    expect(bumpUrgency('high')).toBe('critical');
    expect(bumpUrgency('critical')).toBe('critical');
  });

  it('clamps numbers', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });
});
