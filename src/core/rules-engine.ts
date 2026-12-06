import type {
  MissingInformation,
  Risk,
  SituationCategory,
  UrgencyLevel,
  VulnerableGroupName,
} from './types';
import { detectSignals, type SignalGroup } from './signals';
import { findLocationMention, redactPII } from './text';
import { defaultActionIdsFor } from './actions';
import { MAX_MISSING_INFO, MAX_RISKS } from './limits';
import type { LocationConfidence } from './schema';

export type Baseline = {
  category: SituationCategory;
  categoryScores: Record<SituationCategory, number>;
  urgency: UrgencyLevel;
  intentPrimary: string;
  intentDescription: string;
  vulnerableGroups: VulnerableGroupName[];
  detectedLabels: string[];
  medical: boolean;
  peopleEstimate: number | null;
  location: { description: string | null; confidence: LocationConfidence };
  missingInformation: MissingInformation[];
  risks: Risk[];
  actionIds: string[];
  uncertainties: string[];
  confidenceScore: number;
  confidenceDrivers: string[];
  redactedPreview: string;
  redactions: number;
};

const URGENCY_RANK: Record<UrgencyLevel, number> = {
  low: 1,
  moderate: 2,
  high: 3,
  critical: 4,
};

export function urgencyRank(level: UrgencyLevel): number {
  return URGENCY_RANK[level];
}

export function higherUrgency(a: UrgencyLevel, b: UrgencyLevel): UrgencyLevel {
  return URGENCY_RANK[a] >= URGENCY_RANK[b] ? a : b;
}

export function bumpUrgency(level: UrgencyLevel): UrgencyLevel {
  switch (level) {
    case 'low':
      return 'moderate';
    case 'moderate':
      return 'high';
    case 'high':
      return 'critical';
    case 'critical':
      return 'critical';
  }
}



const INTENT: Record<SituationCategory, { primary: string; description: string }> = {
  flood: {
    primary: 'Get to safety from flooding and summon help',
    description: 'The person needs to leave rising water safely and reach verified assistance.',
  },
  fire: {
    primary: 'Escape a fire and alert the fire service',
    description: 'The person needs to get clear of fire or smoke and have responders attend.',
  },
  traffic: {
    primary: 'Secure a road incident and report it',
    description: 'The person needs to avoid further collisions and have the road hazard handled.',
  },
  'public-safety': {
    primary: 'Check a safety claim before acting or sharing',
    description: 'The person needs to separate a verified fact from an unverified forward.',
  },
  'elderly-care': {
    primary: 'Support an older person through this situation',
    description: 'The person needs practical, low-risk support for someone who may be frail.',
  },
  'medical-info': {
    primary: 'Organise medical information and reach a clinician',
    description: 'The person needs their medical details organised and a qualified opinion.',
  },
  other: {
    primary: 'Understand the situation and take a safe next step',
    description: 'The person needs the situation structured before choosing an action.',
  },
};

/**
 * The deterministic engine. It runs on every request, is fully unit tested, and
 * acts as both the offline fallback and the safety floor for model output.
 */
export function analyseWithRules(input: string): Baseline {
  const signals = detectSignals(input);
  const categoryScores: Record<SituationCategory, number> = {
    flood: signals.groups.flood,
    fire: signals.groups.fire,
    traffic: signals.groups.traffic,
    'public-safety': signals.groups.publicSafety,
    'elderly-care': signals.groups.elderly,
    'medical-info': signals.groups.medical,
    other: 0,
  };

  const category = pickCategory(categoryScores, signals.groups);
  const medical = signals.groups.medical > 0 || signals.groups.injury > 0;
  const vulnerableGroups = collectVulnerableGroups(input, signals.groups);
  const urgency = pickUrgency(signals.groups, category, vulnerableGroups.length > 0);
  const location = findLocationMention(input);
  const peopleEstimate = estimatePeople(input);
  const redaction = redactPII(input);

  const missingInformation = buildMissingInformation({
    category,
    medical,
    location,
    peopleEstimate,
    urgency,
    text: input,
  });

  const risks = buildRisks(category, urgency, medical);
  const actionIds = buildActionIds(category, medical, signals.groups, location);

  const uncertainties = buildUncertainties({
    category,
    location,
    signals: signals.groups,
    redactions: redaction.redactions,
  });

  const confidence = scoreBaselineConfidence({
    text: input,
    category,
    categoryScores,
    location,
    ambiguity: signals.groups.ambiguity,
  });

  return {
    category,
    categoryScores,
    urgency,
    intentPrimary: INTENT[category].primary,
    intentDescription: INTENT[category].description,
    vulnerableGroups,
    detectedLabels: signals.labels,
    medical,
    peopleEstimate,
    location,
    missingInformation,
    risks,
    actionIds,
    uncertainties,
    confidenceScore: confidence.score,
    confidenceDrivers: confidence.drivers,
    redactedPreview: redaction.text.slice(0, 500),
    redactions: redaction.redactions,
  };
}

function pickCategory(
  scores: Record<SituationCategory, number>,
  groups: Record<SignalGroup, number>,
): SituationCategory {
  // A second-hand claim about a hazard is a verification problem, not an
  // evacuation order. Checking the claim has to come before acting on it.
  if ((scores['public-safety'] ?? 0) >= 2 && (groups.claim ?? 0) >= 1) {
    return 'public-safety';
  }

  const hazardBest = (['flood', 'fire', 'traffic', 'public-safety'] as const)
    .map((category) => ({ category, score: scores[category] ?? 0 }))
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score)[0];

  if (hazardBest) return hazardBest.category;
  if ((scores['medical-info'] ?? 0) >= 2) return 'medical-info';
  if ((scores['elderly-care'] ?? 0) >= 2) return 'elderly-care';
  return 'other';
}

function pickUrgency(
  groups: Record<SignalGroup, number>,
  category: SituationCategory,
  hasVulnerable: boolean,
): UrgencyLevel {
  let level: UrgencyLevel;
  if (groups.criticalCue >= 3) level = 'critical';
  else if (groups.criticalCue >= 1) level = 'high';
  else if (groups.highCue >= 2) level = 'high';
  else if (category !== 'other' || groups.medical > 0) level = 'moderate';
  else if (groups.highCue > 0) level = 'moderate';
  else level = 'low';

  if (groups.injury >= 2 && urgencyRank(level) < urgencyRank('high')) {
    level = 'high';
  }

  // An active fire can double in size in under a minute and smoke disables people
  // in breaths, so a fire reading never sits below high, even for one short
  // sentence with no other cue. Floods stay moderate on purpose: "the road is
  // flooded" is often an inconvenience rather than an immediate danger.
  if (category === 'fire' && urgencyRank(level) < urgencyRank('high')) {
    level = 'high';
  }

  const hazardCategory = category === 'flood' || category === 'fire' || category === 'traffic';
  if (hasVulnerable && hazardCategory && level !== 'critical') {
    level = bumpUrgency(level);
  }
  if (category === 'public-safety' && groups.criticalCue < 3) {
    // A forwarded hazard claim is not an emergency on its own: verify first.
    // A stampede-level cue (>= 3) keeps its critical urgency.
    level = groups.flood + groups.fire > 0 ? 'moderate' : 'low';
  }
  return level;
}

const VULNERABLE_LABELS: ReadonlyArray<{ pattern: RegExp; label: VulnerableGroupName }> = [
  { pattern: /\b(elderly|older adult|grandmother|grandfather|grandma|grandpa|senior citizen)\b/iu, label: 'Older adult' },
  { pattern: /\b(child|children|baby|infant|toddler|kid|kids|newborn)\b/iu, label: 'Child' },
  { pattern: /\b(pregnant|pregnancy|expecting)\b/iu, label: 'Pregnant person' },
  { pattern: /\b(wheelchair|cannot walk|can't walk|bedridden|crutches|blind|deaf|disabled)\b/iu, label: 'Person with limited mobility' },
  { pattern: /\b(alone|lives alone|by myself)\b/iu, label: 'Person alone' },
  { pattern: /\b(dementia|alzheimer|confused|disoriented)\b/iu, label: 'Person with cognitive impairment' },
];

function collectVulnerableGroups(
  text: string,
  groups: Record<SignalGroup, number>,
): VulnerableGroupName[] {
  if (groups.vulnerable === 0) return [];
  const found: VulnerableGroupName[] = [];
  for (const { pattern, label } of VULNERABLE_LABELS) {
    if (pattern.test(text) && !found.includes(label)) found.push(label);
  }
  return found.slice(0, 6);
}

function estimatePeople(text: string): number | null {
  const numeric = /\b(\d{1,5})\s*(?:people|persons|of us|adults|children|kids|elderly|family members)\b/iu.exec(text);
  if (numeric && numeric[1]) {
    const value = Number(numeric[1]);
    if (Number.isInteger(value) && value > 0 && value < 100000) return value;
  }
  if (/\b(with me|my (grandmother|grandfather|mother|father|wife|husband|son|daughter|child|friend|family))\b/iu.test(text)) {
    return 2;
  }
  return null;
}

function buildMissingInformation(args: {
  category: SituationCategory;
  medical: boolean;
  location: { description: string | null; confidence: LocationConfidence };
  peopleEstimate: number | null;
  urgency: UrgencyLevel;
  text: string;
}): MissingInformation[] {
  const items: MissingInformation[] = [];
  const { category, medical, location, peopleEstimate, urgency, text } = args;

  if (!location.description) {
    items.push({
      field: 'location',
      question: 'What is the nearest landmark, road name or pin code?',
      why: 'Responders cannot be dispatched to an address they do not have.',
      priority: 3,
    });
  }
  if (peopleEstimate === null) {
    items.push({
      field: 'people',
      question: 'How many people are with you, and is anyone injured?',
      why: 'The number of people and injuries changes what responders send.',
      priority: 2,
    });
  }
  if (!/\b(\+?\d[\d\s-]{7,}\d)\b/u.test(text)) {
    items.push({
      field: 'callback',
      question: 'What number can a responder call back on?',
      why: 'A callback lets responders confirm details and guide you while they travel.',
      priority: 2,
    });
  }
  if (category === 'flood') {
    items.push({
      field: 'hazard-scale',
      question: 'How deep and fast is the water, and is it still rising?',
      why: 'Depth and current decide whether moving on foot is safer than staying put.',
      priority: 3,
    });
  }
  if (category === 'fire') {
    items.push({
      field: 'building',
      question: 'Which floor are you on, and is anyone still inside?',
      why: 'The fire service needs the floor and a headcount on arrival.',
      priority: 3,
    });
  }
  if (category === 'traffic') {
    items.push({
      field: 'road',
      question: 'Which road and direction is this, and is the lane still live?',
      why: 'Live traffic needs to be warned or diverted from a specific stretch.',
      priority: 3,
    });
  }
  if (category === 'public-safety') {
    items.push({
      field: 'claim-source',
      question: 'Who originally published this, and when?',
      why: 'A claim without a source and a date cannot be checked.',
      priority: 3,
    });
  }
  if (medical) {
    items.push({
      field: 'medical-status',
      question: 'Is the person conscious, breathing normally and able to speak?',
      why: 'These three observations are what a dispatcher asks for first.',
      priority: 3,
    });
  }
  if (urgency === 'critical' && !/\b(ambulance|112|108|100|101)\b/u.test(text)) {
    items.push({
      field: 'help-contacted',
      question: 'Has anyone already called emergency services?',
      why: 'If a call is already open, responders may be on the way and duplicate calls delay others.',
      priority: 2,
    });
  }
  if (!/\b(water|food|medicine|blanket|shelter)\b/iu.test(text) && category !== 'public-safety') {
    items.push({
      field: 'immediate-needs',
      question: 'Do you have water, medicine and shelter for the next few hours?',
      why: 'Immediate needs decide whether a relief item matters more than transport.',
      priority: 1,
    });
  }

  return items
    .sort((a, b) => b.priority - a.priority)
    .slice(0, MAX_MISSING_INFO);
}

const CATEGORY_RISKS: Record<SituationCategory, ReadonlyArray<{ name: string; mitigation: string; severity: UrgencyLevel }>> = {
  flood: [
    { name: 'Moving water can knock you over or hide open drains', severity: 'critical', mitigation: 'Move to higher ground along a route you can see; never wade through moving water.' },
    { name: 'Electrical lines and open drains are hidden under flood water', severity: 'high', mitigation: 'Assume any submerged wire is live and keep clear of poles and walls.' },
    { name: 'Drinking water may be contaminated', severity: 'moderate', mitigation: 'Drink sealed or boiled water until supplies are confirmed safe.' },
  ],
  fire: [
    { name: 'Smoke inhalation causes unconsciousness faster than flames', severity: 'critical', mitigation: 'Stay low, cover your nose, and leave the building before calling.' },
    { name: 'Re-entering for belongings is a common cause of death', severity: 'high', mitigation: 'Once outside, stay outside and tell responders what is still inside.' },
    { name: 'Gas cylinders and wiring can fail after the fire is out', severity: 'moderate', mitigation: 'Do not restore power or gas until responders confirm it is safe.' },
  ],
  traffic: [
    { name: 'Secondary collisions on a live carriageway', severity: 'critical', mitigation: 'Move behind a barrier, switch on hazard lights and keep others back.' },
    { name: 'Moving an injured person can worsen spinal injury', severity: 'high', mitigation: 'Only move someone if there is immediate danger such as fire or traffic.' },
    { name: 'Traffic queues hide the incident from approaching drivers', severity: 'moderate', mitigation: 'Have someone warn traffic from a safe distance if it can be done without risk.' },
  ],
  'public-safety': [
    { name: 'Acting on an unverified claim can create the harm it describes', severity: 'high', mitigation: 'Check a primary source and the date before changing plans or forwarding.' },
    { name: 'Forwarded images are often old or from another place', severity: 'high', mitigation: 'Reverse-search the image and look for a location and date.' },
    { name: 'Sharing personal details of a named person can cause harm', severity: 'moderate', mitigation: 'Do not forward names, numbers or photos of private individuals.' },
  ],
  'elderly-care': [
    { name: 'Older adults can deteriorate without obvious symptoms', severity: 'high', mitigation: 'Check breathing, alertness and medicine timing, and write down what you observe.' },
    { name: 'Confusion may be a medical emergency, not just age', severity: 'high', mitigation: 'Treat a sudden change in alertness as a reason to call a clinician.' },
    { name: 'Falls during evacuation cause fractures', severity: 'moderate', mitigation: 'Move slowly, use rails and carry a torch, and ask for help rather than rushing.' },
  ],
  'medical-info': [
    { name: 'An AI summary can be incomplete or wrong', severity: 'high', mitigation: 'Hand the written details to a clinician and let them confirm.' },
    { name: 'Changing a dose without advice can cause harm', severity: 'critical', mitigation: 'Never start, stop or change a medicine based on this app.' },
    { name: 'Missing allergy information is dangerous in an emergency', severity: 'high', mitigation: 'Add allergies and current medicines to the written summary.' },
  ],
  other: [
    { name: 'Acting before the situation is understood', severity: 'moderate', mitigation: 'Answer the missing-information questions before committing to a plan.' },
    { name: 'Help may take time to arrive', severity: 'moderate', mitigation: 'Tell one trusted person where you are and what you need.' },
  ],
};

function buildRisks(category: SituationCategory, urgency: UrgencyLevel, medical: boolean): Risk[] {
  const risks = CATEGORY_RISKS[category].map((risk) => ({ ...risk }));
  if (medical && category !== 'medical-info') {
    risks.unshift({
      name: 'A medical problem may be hidden behind the visible situation',
      severity: urgency === 'critical' ? 'critical' : 'high',
      mitigation: 'Say clearly if anyone is unwell, and ask for medical responders, not only transport.',
    });
  }
  return risks.slice(0, MAX_RISKS);
}

function buildActionIds(
  category: SituationCategory,
  medical: boolean,
  groups: Record<SignalGroup, number>,
  location: { description: string | null },
): string[] {
  const ids = defaultActionIdsFor(category, medical);
  if (groups.ambiguity > 0 || groups.claim > 0) ids.push('verify-claim-before-sharing');
  if (!location.description) ids.push('share-location');
  if (groups.highCue > 0) ids.push('contact-one-person');
  return Array.from(new Set(ids));
}

function buildUncertainties(args: {
  category: SituationCategory;
  location: { description: string | null; confidence: LocationConfidence };
  signals: Record<SignalGroup, number>;
  redactions: number;
}): string[] {
  const { category, location, signals, redactions } = args;
  const items: string[] = [];
  if (location.confidence !== 'stated') {
    items.push('The location was inferred from your wording, not from a device pin, so it may be imprecise.');
  }
  if (signals.ambiguity > 0) {
    items.push('You used uncertain wording, so some details may have been read differently from what you meant.');
  }
  if (category === 'public-safety') {
    items.push('This is a claim analysis, not a fact-check: no live news or official feed was queried.');
  }
  if (redactions > 0) {
    items.push('Identifying numbers in the preview were redacted; the full text was still used for analysis.');
  }
  items.push('No live weather, traffic or official alert feed is connected to this app.');
  return items.slice(0, 5);
}

function scoreBaselineConfidence(args: {
  text: string;
  category: SituationCategory;
  categoryScores: Record<SituationCategory, number>;
  location: { description: string | null; confidence: LocationConfidence };
  ambiguity: number;
}): { score: number; drivers: string[] } {
  const drivers: string[] = [];
  let score = 0.42;

  const categoryScore = args.categoryScores[args.category] ?? 0;
  if (categoryScore >= 5) {
    score += 0.14;
    drivers.push('Several independent words in the input point to the same situation.');
  } else if (categoryScore >= 2) {
    score += 0.07;
    drivers.push('The situation category is supported by more than one cue.');
  }

  if (args.location.confidence === 'stated') {
    score += 0.1;
    drivers.push('An exact coordinate pair was provided.');
  } else if (args.location.confidence === 'inferred') {
    score += 0.04;
    drivers.push('A landmark was mentioned, but it was not a full address.');
  }

  if (args.text.length >= 160) {
    score += 0.05;
    drivers.push('The description is detailed enough to extract concrete entities.');
  }

  if (args.ambiguity > 0) {
    score -= 0.12;
    drivers.push('Uncertain wording reduced confidence.');
  }
  if (args.category === 'other') {
    score -= 0.1;
    drivers.push('No strong hazard signal was found, so the category is generic.');
  }

  return { score: clamp(score, 0.3, 0.74), drivers };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Plain-language summary of a deterministic reading, used when no model text exists. */
export function defaultSummary(baseline: Baseline): string {
  const labels = baseline.detectedLabels.slice(0, 3);
  if (labels.length === 0) {
    return 'Not enough detail to classify the situation yet. The questions below are the fastest way to make this actionable.';
  }
  return `Your description points to ${labels.join(', ')}. The plan below is ordered to reduce immediate risk first.`;
}
