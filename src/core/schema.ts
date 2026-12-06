import { z } from 'zod';

/**
 * Contracts shared by the worker, the front end and the tests.
 *
 * Two schemas matter:
 *  - `aiAnalysisSchema` is what a language model is allowed to return. It is
 *    deliberately narrow: no phone numbers, no free-form actions, no URLs.
 *  - `analysisSchema` is what the application returns after validating and
 *    enriching the model output with an allowlisted action catalogue.
 */

export const urgencyLevelSchema = z.enum(['critical', 'high', 'moderate', 'low']);
export type UrgencyLevel = z.infer<typeof urgencyLevelSchema>;

export const situationCategorySchema = z.enum([
  'flood',
  'fire',
  'traffic',
  'public-safety',
  'elderly-care',
  'medical-info',
  'other',
]);
export type SituationCategory = z.infer<typeof situationCategorySchema>;

export const actionCategorySchema = z.enum([
  'immediate-safety',
  'contact',
  'navigate',
  'information',
  'medical-caution',
  'prepare',
]);
export type ActionCategory = z.infer<typeof actionCategorySchema>;

export const evidenceKindSchema = z.enum([
  'user-stated',
  'engine-inference',
  'official-directory',
  'live-unavailable',
  'unverified',
]);
export type EvidenceKind = z.infer<typeof evidenceKindSchema>;

export const confidenceBandSchema = z.enum(['high', 'medium', 'low']);
export type ConfidenceBand = z.infer<typeof confidenceBandSchema>;

export const locationConfidenceSchema = z.enum(['stated', 'inferred', 'unknown']);
export type LocationConfidence = z.infer<typeof locationConfidenceSchema>;

export const contactSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  phone: z.string().min(3).max(20),
  region: z.string().min(1).max(80),
  note: z.string().max(240).nullable(),
});
export type Contact = z.infer<typeof contactSchema>;

export const actionSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(140),
  detail: z.string().min(1).max(600),
  category: actionCategorySchema,
  priority: z.number().int().min(1).max(10),
  rationale: z.string().min(1).max(400),
  contacts: z.array(contactSchema).max(3),
  requiresConfirmation: z.boolean(),
  externalEffect: z.boolean(),
});
export type Action = z.infer<typeof actionSchema>;

export const evidenceItemSchema = z.object({
  id: z.string().min(1).max(64),
  claim: z.string().min(1).max(400),
  kind: evidenceKindSchema,
  verified: z.boolean(),
  source: z
    .object({
      label: z.string().min(1).max(160),
      reference: z.string().max(240).nullable(),
      status: z.enum(['static', 'live', 'unavailable']),
      checkedAt: z.string().max(40).nullable(),
    })
    .nullable(),
  note: z.string().min(1).max(320),
});
export type EvidenceItem = z.infer<typeof evidenceItemSchema>;

export const missingInformationSchema = z.object({
  field: z.string().min(1).max(60),
  question: z.string().min(1).max(240),
  why: z.string().min(1).max(260),
  priority: z.number().int().min(1).max(3),
});
export type MissingInformation = z.infer<typeof missingInformationSchema>;

export const riskSchema = z.object({
  name: z.string().min(1).max(120),
  severity: urgencyLevelSchema,
  mitigation: z.string().min(1).max(280),
});
export type Risk = z.infer<typeof riskSchema>;

export const safetySchema = z.object({
  requiresHumanConfirmation: z.boolean(),
  medicalDisclaimer: z.string().max(400).nullable(),
  injectionAttemptDetected: z.boolean(),
  actionsTakenAutomatically: z.literal(false),
  emergencyNumbersRegion: z.string().min(1).max(80),
});
export type Safety = z.infer<typeof safetySchema>;

export const validationCheckSchema = z.object({
  name: z.string().min(1).max(90),
  passed: z.boolean(),
  detail: z.string().min(1).max(260),
});

export type ValidationCheck = z.infer<typeof validationCheckSchema>;

export const validationSchema = z.object({
  schemaValid: z.boolean(),
  repairedFields: z.array(z.string().max(80)).max(20),
  checks: z.array(validationCheckSchema).max(12),
});
export type Validation = z.infer<typeof validationSchema>;

export const analysisSchema = z.object({
  id: z.string().min(1).max(64),
  input: z.object({
    kind: z.enum(['text', 'text+image', 'text+voice', 'text+voice+image']),
    summary: z.string().min(1).max(400),
    redactedPreview: z.string().max(600),
    characters: z.number().int().nonnegative(),
    truncated: z.boolean(),
    hasImage: z.boolean(),
    hasVoiceTranscript: z.boolean(),
  }),
  intent: z.object({
    primary: z.string().min(1).max(120),
    secondary: z.array(z.string().max(80)).max(4),
    description: z.string().min(1).max(400),
  }),
  situation: z.object({
    category: situationCategorySchema,
    summary: z.string().min(1).max(600),
  }),
  urgency: z.object({
    level: urgencyLevelSchema,
    rationale: z.string().min(1).max(500),
    timeframeMinutes: z.number().int().min(0).max(1440).nullable(),
  }),
  people: z.object({
    affected: z.number().int().min(0).max(100000).nullable(),
    vulnerableGroups: z.array(z.string().max(60)).max(6),
    description: z.string().min(1).max(400),
  }),
  location: z.object({
    description: z.string().max(300).nullable(),
    confidence: locationConfidenceSchema,
  }),
  missingInformation: z.array(missingInformationSchema).max(4),
  risks: z.array(riskSchema).max(5),
  actions: z.array(actionSchema).max(6),
  evidence: z.array(evidenceItemSchema).max(8),
  uncertainties: z.array(z.string().max(280)).max(5),
  confidence: z.object({
    score: z.number().min(0).max(1),
    band: confidenceBandSchema,
    drivers: z.array(z.string().max(180)).max(5),
    limitations: z.array(z.string().max(220)).max(5),
  }),
  safety: safetySchema,
  provenance: z.object({
    engine: z.enum(['gemini', 'rules']),
    model: z.string().max(80).nullable(),
    promptVersion: z.string().max(60),
    generatedAt: z.string().max(40),
    durationMs: z.number().int().nonnegative(),
  }),
  validation: validationSchema,
});
export type Analysis = z.infer<typeof analysisSchema>;

/** Model output contract. Every field is bounded; no actions, no phone numbers. */
export const aiAnalysisSchema = z.object({
  intent: z.object({
    primary: z.string().min(1).max(80),
    secondary: z.array(z.string().min(1).max(80)).max(4).default([]),
  }),
  situation: z.object({
    category: situationCategorySchema,
    summary: z.string().min(1).max(400),
  }),
  urgency: z.object({
    level: urgencyLevelSchema,
    rationale: z.string().min(1).max(300),
    timeframeMinutes: z
      .union([z.number().int().min(0).max(1440), z.null()])
      .default(null),
  }),
  people: z.object({
    affected: z.union([z.number().int().min(0).max(100000), z.null()]).default(null),
    vulnerableGroups: z.array(z.string().min(1).max(60)).max(6).default([]),
    description: z.string().min(1).max(300),
  }),
  location: z.object({
    description: z.union([z.string().max(240), z.null()]).default(null),
    confidence: locationConfidenceSchema,
  }),
  missingInformation: z
    .array(
      z.object({
        field: z.string().min(1).max(60),
        question: z.string().min(1).max(200),
        why: z.string().min(1).max(200),
      }),
    )
    .max(4)
    .default([]),
  risks: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        severity: urgencyLevelSchema,
        mitigation: z.string().min(1).max(240),
      }),
    )
    .max(5)
    .default([]),
  /** Must reference the action catalogue; unknown ids are dropped server-side. */
  recommendedActionIds: z.array(z.string().min(1).max(64)).max(8).default([]),
  uncertainties: z.array(z.string().min(1).max(200)).max(5).default([]),
  confidence: z.object({
    score: z.number().min(0).max(1),
    drivers: z.array(z.string().min(1).max(160)).max(5).default([]),
    limitations: z.array(z.string().min(1).max(200)).max(5).default([]),
  }),
  evidenceNotes: z.array(z.string().min(1).max(200)).max(4).default([]),
});
export type AiAnalysis = z.infer<typeof aiAnalysisSchema>;

export const imageInputSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(32).max(4_200_000),
});

export const analyzeRequestSchema = z.object({
  text: z.string().min(1).max(8000),
  transcript: z.string().max(4000).optional(),
  inputMode: z.enum(['text', 'voice', 'image', 'voice+image']).default('text'),
  image: imageInputSchema.optional(),
  locale: z.string().max(16).optional(),
});
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;

export const analyzeResponseSchema = z.object({
  analysis: analysisSchema,
  engine: z.enum(['gemini', 'rules']),
  notices: z.array(z.string().max(240)).max(5),
});
export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  aiConfigured: z.boolean(),
  model: z.string().max(80).nullable(),
  directoryRegion: z.string().max(80),
  promptVersion: z.string().max(60),
  timestamp: z.string().max(40),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string().max(60),
    message: z.string().max(400),
    fieldErrors: z.array(z.string().max(200)).max(10).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
