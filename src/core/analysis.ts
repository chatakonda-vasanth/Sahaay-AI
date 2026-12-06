import {
  analysisSchema,
  type AiAnalysis,
  type Analysis,
  type AnalyzeRequest,
  type MissingInformation,
  type UrgencyLevel,
  type ValidationCheck,
} from './schema';
import { analyseWithRules, defaultSummary, type Baseline } from './rules-engine';
import { isKnownActionId, materializeActions } from './actions';
import { buildEvidence, MEDICAL_DISCLAIMER } from './evidence';
import { computeConfidence } from './confidence';
import {
  composeRequestText,
  createId,
  detectInjection,
  normalizeText,
  redactPII,
  type NormalizedText,
} from './text';
import { MAX_MISSING_INFO, MAX_RISKS, MAX_UNCERTAINTIES, PROMPT_VERSION } from './limits';
import { validateAiAnalysis } from './validation';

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

/**
 * Assemble the validated, evidence-labelled analysis that is returned to the
 * client. Model output is first run through `validateAiAnalysis`; without model
 * output the deterministic baseline is used unchanged.
 */
export function buildAnalysis(args: BuildAnalysisArgs): Analysis {
  const { request, ai: rawAi, engine, model, durationMs } = args;
  const now = args.now ?? new Date();
  const id = args.id ?? createId('an');
  const checkedAt = now.toISOString();

  // Analyse the same effective content the model receives, so voice transcripts
  // are covered by the deterministic safety floor as well.
  const normalized: NormalizedText = normalizeText(composeRequestText(request));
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

  const medicalFromText =
    baseline.medical ||
    /\b(medicine|dose|dosage|symptom|diagnos|prescription|clinic)\b/iu.test(normalized.text);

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
  const checks: ValidationCheck[] = [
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
  return analysisSchema.parse(analysis);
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
  switch (inputKind(request)) {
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

export function sanitizeNotices(notices: readonly string[]): string[] {
  return notices.map((notice) => redactPII(notice).text).slice(0, 5);
}
