/**
 * A transparent, hand-written lexicon. It is intentionally small and readable:
 * every tag can be traced to the words that produced it, which is what makes
 * the deterministic engine auditable and testable without a model.
 */

export type SignalGroup =
  | 'flood'
  | 'fire'
  | 'traffic'
  | 'publicSafety'
  | 'elderly'
  | 'medical'
  | 'criticalCue'
  | 'highCue'
  | 'ambiguity'
  | 'vulnerable'
  | 'claim'
  | 'injury';

type LexiconEntry = {
  id: string;
  label: string;
  group: SignalGroup;
  weight: number;
  terms: readonly string[];
};

const LEXICON: readonly LexiconEntry[] = [
  {
    id: 'flood-water',
    label: 'flood or rising water',
    group: 'flood',
    weight: 3,
    terms: ['flood', 'flooding', 'flood water', 'flooded road', 'flash flood', 'baadh', 'badh', 'paani', 'submerged', 'waterlogged', 'water logging', 'overflow', 'overflowing', 'rising water', 'water is rising', 'water rising', 'rising fast', 'water level', 'dam', 'tsunami', 'cyclone', 'landslide', 'high tide'],
  },
  {
    id: 'flood-crossing',
    label: 'crossing flood water',
    group: 'flood',
    weight: 3,
    terms: ['stuck in water', 'water entering', 'knee deep', 'waist deep', 'swept away', 'drowning', 'current', 'canal'],
  },
  {
    id: 'fire-signal',
    label: 'fire or smoke',
    group: 'fire',
    weight: 3,
    terms: ['fire', 'smoke', 'burning', 'blaze', 'aag', 'flames', 'on fire', 'gas leak', 'explosion', 'short circuit', 'cylinder leak'],
  },
  {
    id: 'traffic-signal',
    label: 'road incident',
    group: 'traffic',
    weight: 2,
    terms: ['accident', 'collision', 'crash', 'road blocked', 'traffic jam', 'traffic', 'skid', 'hit by', 'run over', 'pothole', 'broken down', 'two wheeler', 'pile up'],
  },
  {
    id: 'public-safety-signal',
    label: 'public safety claim',
    group: 'publicSafety',
    weight: 2,
    terms: ['rumour', 'rumor', 'fake news', 'forward', 'forwarded', 'whatsapp', 'viral', 'verify', 'is it true', 'panic', 'protest', 'stampede', 'crowd', 'missing person', 'child alone', 'abduction', 'suspicious'],
  },
  {
    id: 'claim-signal',
    label: 'second-hand claim',
    group: 'claim',
    weight: 1,
    terms: ['someone said', 'someone forwarded', 'someone sent', 'heard that', 'news says', 'video shows', 'video showing', 'message saying', 'message says', 'forwarded message', 'screenshot', 'according to', 'people are saying'],
  },
  {
    id: 'elderly-signal',
    label: 'older adult needing support',
    group: 'elderly',
    weight: 2,
    terms: ['elderly', 'older adult', 'grandmother', 'grandfather', 'grandma', 'grandpa', 'senior citizen', 'wheelchair', 'dementia', 'alzheimer', 'cannot walk', 'lives alone', 'nursing home', 'old age'],
  },
  {
    id: 'medical-signal',
    label: 'medical concern',
    group: 'medical',
    weight: 2,
    terms: ['chest pain', 'heart attack', 'stroke', 'seizure', 'unconscious', 'not breathing', 'breathless', 'shortness of breath', 'bleeding', 'insulin', 'diabetes', 'blood pressure', 'medicine', 'prescription', 'dosage', 'dose', 'symptoms', 'pregnant', 'overdose', 'poison', 'fever', 'infection', 'allergy', 'injury'],
  },
  {
    id: 'injury-signal',
    label: 'injury',
    group: 'injury',
    weight: 2,
    terms: ['injured', 'hurt', 'bleeding', 'wound', 'fracture', 'broken leg', 'broken arm', 'burns', 'burnt', 'unconscious'],
  },
  {
    id: 'critical-critical',
    label: 'life-threatening cue',
    group: 'criticalCue',
    weight: 3,
    terms: ['trapped', "can't breathe", 'cannot breathe', 'not breathing', 'unconscious', 'bleeding heavily', 'heavy bleeding', 'drowning', 'dying', 'heart attack', 'stroke', 'severe', 'swept away', 'water is rising', 'rising fast', 'collapsed', 'no pulse', 'still inside', 'stampede'],
  },
  {
    id: 'critical-urgent',
    label: 'time pressure',
    group: 'criticalCue',
    weight: 2,
    terms: ['urgent', 'emergency', 'immediately', 'right now', 'asap', 'no time', 'hurry', 'quickly', 'stranded'],
  },
  {
    id: 'high-help',
    label: 'request for help',
    group: 'highCue',
    weight: 2,
    terms: ['help', 'need help', 'please help', 'rescue', 'stranded', 'lost', 'stranded'],
  },
  {
    id: 'high-isolation',
    label: 'isolation or low resources',
    group: 'highCue',
    weight: 2,
    terms: ['alone', 'no signal', 'no network', 'battery low', 'phone dying', 'dark', 'at night', 'no power', 'no water', 'no food'],
  },
  {
    id: 'ambiguity-uncertain',
    label: 'uncertain statement',
    group: 'ambiguity',
    weight: 1,
    terms: ['maybe', 'i think', 'not sure', 'unsure', "don't know", 'do not know', 'possibly', 'probably', 'somewhere', 'kind of', 'confused', "can't remember", 'approximately', 'around'],
  },
  {
    id: 'vulnerable-elderly',
    label: 'older adult',
    group: 'vulnerable',
    weight: 2,
    terms: ['elderly', 'older adult', 'grandmother', 'grandfather', 'grandma', 'grandpa', 'senior citizen', '80 year old', '85 year old', '90 year old'],
  },
  {
    id: 'vulnerable-child',
    label: 'child',
    group: 'vulnerable',
    weight: 2,
    terms: ['child', 'children', 'baby', 'infant', 'toddler', 'kid', 'kids', 'newborn'],
  },
  {
    id: 'vulnerable-pregnant',
    label: 'pregnancy',
    group: 'vulnerable',
    weight: 2,
    terms: ['pregnant', 'pregnancy', 'expecting'],
  },
  {
    id: 'vulnerable-mobility',
    label: 'limited mobility',
    group: 'vulnerable',
    weight: 2,
    terms: ['wheelchair', 'cannot walk', "can't walk", 'bedridden', 'crutches', 'blind', 'deaf', 'disabled', 'confused', 'disoriented'],
  },
];

export type SignalHit = {
  id: string;
  label: string;
  group: SignalGroup;
  weight: number;
  match: string;
};

export type SignalResult = {
  groups: Record<SignalGroup, number>;
  hits: SignalHit[];
  labels: string[];
};

function escapeTerm(term: string): string {
  return term
    .trim()
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
}

/** Word-boundary match that tolerates common English suffixes. */
function termPattern(term: string): RegExp {
  const escaped = escapeTerm(term);
  const suffix = /[a-z]$/u.test(term.trim()) ? '(?:s|es|ed|ing|d)?' : '';
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}${suffix}(?![\\p{L}\\p{N}])`, 'iu');
}

const COMPILED = LEXICON.map((entry) => ({
  entry,
  patterns: entry.terms.map((term) => termPattern(term)),
}));

function emptyGroups(): Record<SignalGroup, number> {
  return {
    flood: 0,
    fire: 0,
    traffic: 0,
    publicSafety: 0,
    elderly: 0,
    medical: 0,
    criticalCue: 0,
    highCue: 0,
    ambiguity: 0,
    vulnerable: 0,
    claim: 0,
    injury: 0,
  };
}

/**
 * Scan normalised text for hazard, urgency, vulnerability and ambiguity cues.
 * Each lexicon entry contributes once so a single repeated word cannot inflate
 * the score.
 */
export function detectSignals(text: string): SignalResult {
  const groups = emptyGroups();
  const hits: SignalHit[] = [];
  const labels = new Set<string>();

  for (const { entry, patterns } of COMPILED) {
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (!match) continue;
      groups[entry.group] += entry.weight;
      hits.push({
        id: entry.id,
        label: entry.label,
        group: entry.group,
        weight: entry.weight,
        match: match[0],
      });
      labels.add(entry.label);
      break;
    }
  }

  return { groups, hits, labels: Array.from(labels) };
}
