import type {
  AiAnalysis,
  Analysis,
  AnalyzeRequest,
  MissingInformation,
} from './schema';
import { analysisSchema, aiAnalysisSchema } from './schema';
import {
  analyseWithRules,
  higherUrgency,
  urgencyRank,
  type Baseline,
} from './rules-engine';
import { isKnownActionId, materializeActions } from './actions';
import { buildEvidence, MEDICAL_DISCLAIMER } from './evidence';
import { computeConfidence } from './confidence';
import { createId, normalizeText, redactPII, type NormalizedText } from './text';
import { MAX_MISSING_INFO, MAX_RISKS, MAX_UNCERTAINTIES, PROMPT_VERSION } from './limits';
import { detectInjection } from './text';
import type { UrgencyLevel } from './schema';

export type BuildAnalysisArgs = {
  request: AnalyzeRequest;
  ai: AiAnalysis | null;
  engine: 'gemini' | 'rules';
  model: string | null;
  durationMs: number;
  now?: Date;
  id?: string;
  notices?: readonly string[];
};

export type ValidatedAi = {
  ai: AiAnalysis;
  repairedFields: string[];
  checks: Array<{ name: string; passed: boolean; detail: string }>;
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
  const checks: Array<{ name: string; passed: boolean; detail: string }> = [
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

export function buildAnalysis(args: BuildAnalysisArgs): Analysis {
  const { request, ai: rawAi, engine, model, durationMs } = args;
  const now = args.now ?? new Date();
  const id = args.id ?? createId('an');
  const checkedAt = now.toISOString();

  const normalized: NormalizedText = normalizeText(request.text);
  const baseline = analyseWithRules(normalized.text);
  const validated = rawAi ? validateAiAnalysis(rawAi, baseline) : null;
  const ai = validated?.ai ?? null;

  const injection = detectInjection(normalized.text);
  const urgency: UrgencyLevel = ai ? ai.urgency.level : baseline.urgency;

  const actionIds = mergeActionIds(ai, baseline);
  const category = ai?.situation.category ?? baseline.category;
  const actions = materializeActions({
    actionIds,
    urgency,
    category,
    vulnerableGroups: ai?.people.vulnerableGroups ?? baseline.vulnerableGroups,
  });

  const location = {
    description: ai?.location.description ?? baseline.location.description,
    confidence: ai?.location.confidence ?? baseline.location.confidence,
  };

  const medicalFromText = baseline.medical || /\b(medicine|dose|dosage|symptom|diagnos|prescription|clinic)\b/iu.test(normalized.text);

  const missingInformation = mergeMissingInformation(ai, baseline);
  const risks = ai && ai.risks.length > 0 ? ai.risks.slice(0, MAX_RISKS) : baseline.risks;

  const confidence = computeConfidence(baseline, ai);
  const hasImage = Boolean(request.image);

  const evidence = buildEvidence({
    baseline,
    engine,
    hasImage,
    location,
    aiEvidenceNotes: ai?.evidenceNotes ?? [],
    checkedAt,
  });

  const uncertainties = Array.from(
    new Set([
      ...(engine === 'rules'
        ? ['AI interpretation was not used; this result came from the deterministic analyzer.']
        : []),
      ...baseline.uncertainties,
      ...(ai?.uncertainties ?? []),
      ...(injection.detected
        ? ['The text contained instruction-like phrases addressed to an AI system. They were treated as data only and had no effect on the actions.']
        : []),
    ]),
  ).slice(0, MAX_UNCERTAINTIES);

  const confirmationRequired = actions.some((action) => action.externalEffect);
  const checks = [
    ...(validated?.checks ?? [
      { name: 'schema', passed: true, detail: 'Deterministic analyzer produced a structured result.' },
    ]),
    {
      name: 'contacts-directory',
      passed: actions.every((action) => action.contacts.every((contact) => contact.phone.length > 0)),
      detail: 'Every contact shown was resolved from the static directory, never from model text.',
    },
    {
      name: 'human-confirmation',
      passed: actions.every((action) => !action.externalEffect || action.requiresConfirmation),
      detail: 'Every action with an external effect is gated behind explicit user confirmation.',
    },
    {
      name: 'medical-safety',
      passed:
        !medicalFromText ||
        actions.every((action) => !/\b(take|start|stop|increase|reduce)\b[^.]{0,40}\b\d+\s?mg\b/iu.test(action.detail)),
      detail: 'No dosage instructions are generated; medical questions are routed to a clinician.',
    },
  ];

  const analysis: Analysis = {
    id,
    input: {
      kind: inputKind(request),
      summary: `${kindLabel(request)}: ${baseline.redactedPreview.slice(0, 240)}`,
      redactedPreview: baseline.redactedPreview.slice(0, 600),
      characters: normalized.characters,
      truncated: normalized.truncated,
      hasImage,
      hasVoiceTranscript: Boolean(request.transcript && request.transcript.trim().length > 0),
    },
    intent: {
      primary: ai?.intent.primary ?? baseline.intentPrimary,
      secondary: (ai?.intent.secondary ?? []).slice(0, 4),
      description: baseline.intentDescription,
    },
    situation: {
      category,
      summary: ai?.situation.summary ?? defaultSummary(baseline),
    },
    urgency: {
      level: urgency,
      rationale:
        ai?.urgency.rationale ??
        `Based on the wording: urgency floor ${baseline.urgency}, ${baseline.detectedLabels.length} signal(s) detected.`,
      timeframeMinutes: ai?.urgency.timeframeMinutes ?? null,
    },
    people: {
      affected: ai?.people.affected ?? baseline.peopleEstimate,
      vulnerableGroups: Array.from(
        new Set([...(ai?.people.vulnerableGroups ?? []), ...baseline.vulnerableGroups]),
      ).slice(0, 6),
      description:
        ai?.people.description ??
        (baseline.vulnerableGroups.length > 0
          ? `Includes: ${baseline.vulnerableGroups.join(', ')}. Count estimated from your wording.`
          : 'No vulnerable person was explicitly named. Count unknown.'),
    },
    location,
    missingInformation,
    risks,
    actions,
    evidence,
    uncertainties,
    confidence,
    safety: {
      requiresHumanConfirmation: confirmationRequired,
      medicalDisclaimer: medicalFromText ? MEDICAL_DISCLAIMER : null,
      injectionAttemptDetected: injection.detected,
      actionsTakenAutomatically: false,
      emergencyNumbersRegion: 'India (static directory)',
    },
    provenance: {
      engine,
      model,
      promptVersion: PROMPT_VERSION,
      generatedAt: checkedAt,
      durationMs,
    },
    validation: {
      schemaValid: validated?.checks.find((check) => check.name === 'schema')?.passed ?? true,
      repairedFields: validated?.repairedFields ?? [],
      checks,
    },
  };

  // Final structural guarantee: nothing leaves the core unparsed.
  return analysisSchema.parse(analysis) as Analysis;
}

function mergeActionIds(ai: AiAnalysis | null, baseline: Baseline): string[] {
  const ids: string[] = [];
  const push = (id: string) => {
    if (isKnownActionId(id) && !ids.includes(id)) ids.push(id);
  };
  if (ai) {
    ai.recommendedActionIds.forEach(push);
    // Safety net: the deterministic engine's core actions are never dropped.
    baseline.actionIds.slice(0, 3).forEach(push);
  } else {
    baseline.actionIds.forEach(push);
  }
  return ids;
}

function mergeMissingInformation(ai: AiAnalysis | null, baseline: Baseline): MissingInformation[] {
  const merged: MissingInformation[] = [];
  const seen = new Set<string>();
  const add = (item: MissingInformation) => {
    if (seen.has(item.field) || merged.length >= MAX_MISSING_INFO) return;
    seen.add(item.field);
    merged.push(item);
  };
  if (ai) {
    ai.missingInformation.forEach((item, index) => {
      add({
        field: item.field,
        question: item.question,
        why: item.why,
        priority: Math.min(3, Math.max(1, 3 - index)),
      });
    });
  }
  baseline.missingInformation.forEach(add);
  return merged;
}

function inputKind(request: AnalyzeRequest): Analysis['input']['kind'] {
  const voice = request.inputMode === 'voice' || request.inputMode === 'voice+image';
  const image = Boolean(request.image);
  if (voice && image) return 'text+voice+image';
  if (voice) return 'text+voice';
  if (image) return 'text+image';
  return 'text';
}

function kindLabel(request: AnalyzeRequest): string {
  const kind = inputKind(request);
  switch (kind) {
    case 'text+voice':
      return 'Voice note (transcribed)';
    case 'text+image':
      return 'Description with photo';
    case 'text+voice+image':
      return 'Voice note with photo';
    case 'text':
      return 'Written description';
  }
}

function defaultSummary(baseline: Baseline): string {
  const labels = baseline.detectedLabels.slice(0, 3);
  if (labels.length === 0) {
    return 'Not enough detail to classify the situation yet. The questions below are the fastest way to make this actionable.';
  }
  return `Your description points to ${labels.join(', ')}. The plan below is ordered to reduce immediate risk first.`;
}

export function sanitizeNotices(notices: readonly string[]): string[] {
  return notices.map((notice) => redactPII(notice).text).slice(0, 5);
}
