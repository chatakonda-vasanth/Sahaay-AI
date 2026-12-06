import {
  aiAnalysisSchema,
  type AiAnalysis,
  type UrgencyLevel,
  type ValidationCheck,
} from './schema';
import { defaultSummary, higherUrgency, urgencyRank, type Baseline } from './rules-engine';
import { isKnownActionId } from './actions';
import { MAX_MISSING_INFO, MAX_RISKS, MAX_UNCERTAINTIES } from './limits';

export type ValidatedAi = {
  ai: AiAnalysis;
  repairedFields: string[];
  checks: ValidationCheck[];
};

/**
 * Validate the model output against the deterministic baseline.
 *
 * This is the core safety boundary. The model may add nuance but it cannot:
 *  - lower the urgency below the wording-based floor
 *  - invent an action outside the allowlist
 *  - claim a precise location that was not in the input
 *  - be dramatically more confident than the evidence supports
 */
export function validateAiAnalysis(raw: unknown, baseline: Baseline): ValidatedAi | null {
  const parsed = aiAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ai: {
        intent: { primary: baseline.intentPrimary, secondary: [] },
        situation: {
          category: baseline.category,
          summary: defaultSummary(baseline),
        },
        urgency: {
          level: baseline.urgency,
          rationale: 'Model output did not match the required schema, so the deterministic reading was used.',
          timeframeMinutes: null,
        },
        people: {
          affected: baseline.peopleEstimate,
          vulnerableGroups: [...baseline.vulnerableGroups],
          description: 'Taken from the deterministic reading because the model output was unusable.',
        },
        location: { ...baseline.location },
        missingInformation: [],
        risks: [],
        recommendedActionIds: [...baseline.actionIds],
        uncertainties: [],
        confidence: { score: 0, drivers: [], limitations: [] },
        evidenceNotes: [],
      },
      repairedFields: ['model-output'],
      checks: [
        {
          name: 'schema',
          passed: false,
          detail: 'Model output failed schema validation; the deterministic analysis was substituted.',
        },
      ],
    };
  }

  const ai = parsed.data;
  const repairedFields: string[] = [];
  const checks: ValidationCheck[] = [
    { name: 'schema', passed: true, detail: 'Model output matched the declared JSON schema.' },
  ];

  // --- Actions: allowlist only -------------------------------------------
  const knownActions = ai.recommendedActionIds.filter((id) => isKnownActionId(id));
  if (knownActions.length !== ai.recommendedActionIds.length) {
    repairedFields.push('recommendedActionIds');
  }
  if (knownActions.length === 0) {
    repairedFields.push('recommendedActionIds.empty');
  }

  // --- Urgency: safety floor from wording --------------------------------
  const flooredUrgency: UrgencyLevel = higherUrgency(ai.urgency.level, baseline.urgency);
  if (flooredUrgency !== ai.urgency.level) {
    repairedFields.push('urgency.level');
  }
  const urgencyDetail =
    flooredUrgency === ai.urgency.level
      ? `Model urgency (${ai.urgency.level}) met the wording-based floor (${baseline.urgency}).`
      : `Model urgency (${ai.urgency.level}) was raised to ${flooredUrgency} by the safety floor.`;

  // --- Category: keep a strong deterministic hazard ----------------------
  const categoryScore = baseline.categoryScores[baseline.category] ?? 0;
  const keepBaselineCategory =
    ai.situation.category === 'other' && baseline.category !== 'other' && categoryScore >= 3;
  if (keepBaselineCategory) repairedFields.push('situation.category');

  // --- Location precision ------------------------------------------------
  let locationConfidence = ai.location.confidence;
  if (locationConfidence === 'stated' && baseline.location.confidence !== 'stated') {
    locationConfidence = 'inferred';
    repairedFields.push('location.confidence');
  }

  // --- Confidence: no overconfidence -------------------------------------
  const scoreCap = Math.min(0.92, baseline.confidenceScore + 0.15);
  const clampedScore = Math.max(0, Math.min(ai.confidence.score, scoreCap));
  if (clampedScore !== ai.confidence.score) repairedFields.push('confidence.score');

  const finalCategory = keepBaselineCategory ? baseline.category : ai.situation.category;
  // The model may recognise fire from an image where the text carries no fire
  // cue, so the deterministic fire floor has to be re-applied to the merged
  // category, not only to the wording baseline.
  const finalUrgency: UrgencyLevel =
    finalCategory === 'fire' && urgencyRank(flooredUrgency) < urgencyRank('high')
      ? 'high'
      : flooredUrgency;
  if (finalUrgency !== flooredUrgency) repairedFields.push('urgency.fire-floor');

  const normalised: AiAnalysis = {
    ...ai,
    recommendedActionIds: knownActions,
    urgency: { ...ai.urgency, level: finalUrgency },
    situation: {
      ...ai.situation,
      category: finalCategory,
    },
    location: { ...ai.location, confidence: locationConfidence },
    confidence: { ...ai.confidence, score: clampedScore },
    missingInformation: ai.missingInformation.slice(0, MAX_MISSING_INFO),
    risks: ai.risks.slice(0, MAX_RISKS),
    uncertainties: ai.uncertainties.slice(0, MAX_UNCERTAINTIES),
  };

  checks.push({
    name: 'urgency-floor',
    passed: urgencyRank(normalised.urgency.level) >= urgencyRank(baseline.urgency),
    detail: urgencyDetail,
  });
  checks.push({
    name: 'action-allowlist',
    passed: normalised.recommendedActionIds.every(isKnownActionId),
    detail: 'Every recommended action resolves to a capability in the fixed catalogue.',
  });
  checks.push({
    name: 'location-precision',
    passed: normalised.location.confidence !== 'stated' || baseline.location.confidence === 'stated',
    detail: 'A precise location is only reported when the input contained coordinates.',
  });
  checks.push({
    name: 'confidence-cap',
    passed: normalised.confidence.score <= scoreCap,
    detail: 'Model confidence cannot exceed what the evidence supports.',
  });

  return { ai: normalised, repairedFields, checks };
}
