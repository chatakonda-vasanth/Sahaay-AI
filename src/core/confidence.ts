import type { AiAnalysis, ConfidenceBand } from './schema';
import type { Baseline } from './rules-engine';
import { clamp } from './rules-engine';

/**
 * Final confidence is deliberately conservative and explainable:
 *  - the deterministic baseline has a hard ceiling of 0.74
 *  - model confidence is blended, never substituted
 *  - a model that is far more confident than the evidence allows is capped
 */
export function computeConfidence(
  baseline: Baseline,
  ai: AiAnalysis | null,
): { score: number; band: ConfidenceBand; drivers: string[]; limitations: string[] } {
  const limitations: string[] = [
    'No live weather, traffic or official alert feed was queried.',
  ];
  const drivers = [...baseline.confidenceDrivers];

  let score = baseline.confidenceScore;

  if (ai) {
    const ceiling = Math.min(0.92, baseline.confidenceScore + 0.15);
    const blended = 0.5 * baseline.confidenceScore + 0.5 * ai.confidence.score;
    score = clamp(Math.min(blended, ceiling), 0.3, 0.92);
    drivers.push(...ai.confidence.drivers.slice(0, 2));
    limitations.push(...ai.confidence.limitations.slice(0, 2));
  } else {
    limitations.push(
      'Interpretation used the built-in deterministic analyzer, which reads wording but does not understand context the way a language model does.',
    );
  }

  if (baseline.vulnerableGroups.length > 0) {
    drivers.push('A vulnerable person was named, so the plan keeps a low threshold for calling responders.');
  }

  const uniqueDrivers = Array.from(new Set(drivers)).slice(0, 5);
  const uniqueLimitations = Array.from(new Set(limitations)).slice(0, 5);

  return {
    score: round(score),
    band: bandFor(score),
    drivers: uniqueDrivers,
    limitations: uniqueLimitations,
  };
}

export function bandFor(score: number): ConfidenceBand {
  if (score >= 0.75) return 'high';
  if (score >= 0.5) return 'medium';
  return 'low';
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
