import type { Analysis, SituationCategory, UrgencyLevel } from '../core/schema';

export const URGENCY_COPY: Record<UrgencyLevel, { label: string; meaning: string }> = {
  critical: { label: 'Critical', meaning: 'Act now. Someone may be in immediate danger.' },
  high: { label: 'High', meaning: 'Act soon. The situation can get worse quickly.' },
  moderate: { label: 'Moderate', meaning: 'Act today and keep checking the situation.' },
  low: { label: 'Low', meaning: 'No immediate danger detected in the description.' },
};

export const CATEGORY_COPY: Record<SituationCategory, string> = {
  flood: 'Flood or water hazard',
  fire: 'Fire or smoke',
  traffic: 'Road and traffic safety',
  'public-safety': 'Public safety claim',
  'elderly-care': 'Support for an older person',
  'medical-info': 'Medical information',
  other: 'General assistance',
};

export function confidenceLabel(band: 'high' | 'medium' | 'low'): string {
  return band === 'high' ? 'High confidence' : band === 'medium' ? 'Medium confidence' : 'Low confidence';
}

export function engineLabel(engine: 'gemini' | 'rules'): string {
  return engine === 'gemini' ? 'Gemini interpretation' : 'Deterministic safety analyzer';
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/gu, '')}`;
}

/** A plain-text plan the user can hand to a helper. No HTML, no scripts. */
export function buildPlanText(analysis: Analysis): string {
  const lines: string[] = [
    'SahaayAI plan',
    `Situation: ${analysis.situation.summary}`,
    `Category: ${CATEGORY_COPY[analysis.situation.category]}`,
    `Urgency: ${URGENCY_COPY[analysis.urgency.level].label}`,
    `Location: ${analysis.location.description ?? 'not known'}`,
    '',
    'Actions',
  ];
  analysis.actions.forEach((action, index) => {
    lines.push(`${index + 1}. ${action.title} - ${action.detail}`);
    action.contacts.forEach((contact) => {
      lines.push(`   ${contact.name}: ${contact.phone}`);
    });
  });
  if (analysis.missingInformation.length > 0) {
    lines.push('', 'Still needed');
    analysis.missingInformation.forEach((item) => lines.push(`- ${item.question}`));
  }
  lines.push(
    '',
    `Confidence: ${confidenceLabel(analysis.confidence.band)} (${percent(analysis.confidence.score)})`,
    `Analysis: ${engineLabel(analysis.provenance.engine)}. Not a verified live report.`,
  );
  if (analysis.safety.medicalDisclaimer) lines.push('', analysis.safety.medicalDisclaimer);
  return lines.join('\n');
}
