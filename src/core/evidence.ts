import type { Baseline } from './rules-engine';
import type { EvidenceItem } from './schema';
import {
  DIRECTORY_REGION,
  DIRECTORY_REVIEWED,
  DIRECTORY_SOURCE_LABEL,
} from './contacts';
import { createId } from './text';

export type EvidenceArgs = {
  baseline: Baseline;
  engine: 'gemini' | 'rules';
  hasImage: boolean;
  location: { description: string | null; confidence: 'stated' | 'inferred' | 'unknown' };
  aiEvidenceNotes: readonly string[];
  checkedAt: string;
};

/**
 * Evidence is never invented. Each item says what kind of source it is and
 * whether it is verified. Live conditions are explicitly marked unavailable
 * because this app has no live feed.
 */
export function buildEvidence(args: EvidenceArgs): EvidenceItem[] {
  const { baseline, engine, hasImage, location, aiEvidenceNotes, checkedAt } = args;
  const items: EvidenceItem[] = [];

  items.push({
    id: createId('ev'),
    claim: `Your own account: ${baseline.redactedPreview.slice(0, 180)}`,
    kind: 'user-stated',
    verified: false,
    source: null,
    note: 'Reported by you. It is the starting point for help, but it is not independently confirmed.',
  });

  if (baseline.detectedLabels.length > 0) {
    items.push({
      id: createId('ev'),
      claim: `Signals found in the wording: ${baseline.detectedLabels.slice(0, 6).join(', ')}.`,
      kind: 'engine-inference',
      verified: false,
      source: null,
      note: 'A word-pattern match, not a factual finding. It can be wrong if the words mean something else.',
    });
  }

  items.push({
    id: createId('ev'),
    claim: `Emergency numbers shown in actions come from a static directory for ${DIRECTORY_REGION}.`,
    kind: 'official-directory',
    verified: true,
    source: {
      label: DIRECTORY_SOURCE_LABEL,
      reference: 'Static emergency contact table shipped with the app',
      status: 'static',
      checkedAt: DIRECTORY_REVIEWED,
    },
    note: 'Numbers are the published national short codes. Verify locally if a number does not connect.',
  });

  items.push({
    id: createId('ev'),
    claim: 'Current weather, road, water level and official alert conditions at this location.',
    kind: 'live-unavailable',
    verified: false,
    source: {
      label: 'No live data source connected',
      reference: null,
      status: 'unavailable',
      checkedAt: null,
    },
    note: 'This app cannot confirm what is happening right now. Treat any description of current conditions as unverified.',
  });

  if (engine === 'gemini') {
    items.push({
      id: createId('ev'),
      claim:
        aiEvidenceNotes.length > 0
          ? aiEvidenceNotes.slice(0, 2).join(' ')
          : 'A language model interpreted the description into the structure shown.',
      kind: 'engine-inference',
      verified: false,
      source: {
        label: 'Gemini interpretation',
        reference: 'Model output validated against a fixed schema and action allowlist',
        status: 'static',
        checkedAt,
      },
      note: 'Model interpretation is a reading of your words, not a verified report. Confirmed actions still need your call.',
    });
  }

  if (hasImage) {
    items.push({
      id: createId('ev'),
      claim: 'A photo was supplied with the description.',
      kind: 'unverified',
      verified: false,
      source: null,
      note:
        location.confidence === 'stated'
          ? 'The photo has no verified geotag; location is taken from your text only.'
          : 'The photo has no verified geotag and was not matched to any known location.',
    });
  }

  return items.slice(0, 8);
}

export const MEDICAL_DISCLAIMER =
  'This app does not diagnose or prescribe. For any medical question contact a qualified clinician; in an emergency call 112 or 108.';
