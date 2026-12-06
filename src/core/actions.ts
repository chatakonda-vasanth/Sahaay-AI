import type { ActionCategory, Action, SituationCategory, UrgencyLevel } from './schema';
import { getContact } from './contacts';
import { MAX_ACTIONS } from './limits';

/**
 * The ONLY actions the application can recommend. This is an allowlist, not a
 * generator: the model selects ids, the server materialises the objects and
 * attaches contacts from the static directory. Nothing here executes on its
 * own - every external effect needs an explicit user confirmation.
 */
export type ActionSpec = {
  id: string;
  title: string;
  detail: string;
  category: ActionCategory;
  basePriority: number;
  externalEffect: boolean;
  requiresConfirmation: boolean;
  contactIds: string[];
  /** Categories this action is relevant to, or 'any'. */
  appliesTo: SituationCategory[] | 'any';
  rationale: string;
};

const ANY = 'any' as const;

export const ACTION_CATALOG: readonly ActionSpec[] = [
  {
    id: 'call-emergency',
    title: 'Call the single emergency number',
    detail:
      'Dial 112 and say where you are, what has happened, how many people are with you and whether anyone is injured.',
    category: 'contact',
    basePriority: 10,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: ['emergency-112'],
    appliesTo: ANY,
    rationale: 'A voice call to emergency services is the fastest way to summon verified help.',
  },
  {
    id: 'move-to-higher-ground',
    title: 'Move to higher, dry ground now',
    detail:
      'Move away from the water to the highest safe place you can reach on foot. Do not walk or drive through moving water.',
    category: 'immediate-safety',
    basePriority: 10,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['flood'],
    rationale: 'Moving out of rising water prevents the most likely immediate injury.',
  },
  {
    id: 'avoid-wading',
    title: 'Do not wade or drive through flood water',
    detail:
      'Even shallow moving water can knock an adult over and hide open drains, live wires and debris. Turn back rather than cross.',
    category: 'immediate-safety',
    basePriority: 9,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['flood'],
    rationale: 'Most flood injuries happen while people are crossing water on foot or in a vehicle.',
  },
  {
    id: 'call-ambulance',
    title: 'Request an ambulance',
    detail:
      'Call 108 or 112 for medical transport. Describe the person\u2019s condition, age and exact location, and follow the dispatcher\u2019s instructions.',
    category: 'medical-caution',
    basePriority: 9,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: ['ambulance-108', 'emergency-112'],
    appliesTo: ANY,
    rationale: 'When someone is unwell enough to worry you, trained responders should assess them.',
  },
  {
    id: 'evacuate-building',
    title: 'Get everyone out and stay out',
    detail:
      'Leave by the nearest safe exit, stay low under smoke, and do not go back inside for belongings. Call 101 once you are outside.',
    category: 'immediate-safety',
    basePriority: 10,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['fire'],
    rationale: 'Smoke inhalation and re-entry are the main causes of harm in a building fire.',
  },
  {
    id: 'call-fire-brigade',
    title: 'Call the fire brigade',
    detail: 'Dial 101 or 112 and give the building address, floor and whether anyone is trapped inside.',
    category: 'contact',
    basePriority: 10,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: ['fire-101', 'emergency-112'],
    appliesTo: ['fire'],
    rationale: 'Only trained responders should attempt to control anything beyond a small, contained fire.',
  },
  {
    id: 'stop-and-secure',
    title: 'Stop safely and switch on hazard lights',
    detail:
      'Move to the shoulder if you can, switch on hazard lights and stay behind a barrier. Do not stand between vehicles on a live carriageway.',
    category: 'immediate-safety',
    basePriority: 9,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['traffic'],
    rationale: 'Secondary collisions are the biggest risk after a road incident.',
  },
  {
    id: 'report-road-hazard',
    title: 'Report the road hazard',
    detail:
      'Call 112 (or the local traffic police control room) with the road name, direction and what is blocking it.',
    category: 'contact',
    basePriority: 8,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: ['emergency-112', 'police-100'],
    appliesTo: ['traffic'],
    rationale: 'Reporting lets responders warn or divert other road users.',
  },
  {
    id: 'call-police',
    title: 'Call the police',
    detail: 'Dial 100 or 112, describe what you can see, and keep yourself at a safe distance.',
    category: 'contact',
    basePriority: 8,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: ['police-100', 'emergency-112'],
    appliesTo: ['public-safety', 'other'],
    rationale: 'A credible safety concern should be assessed by the police rather than handled alone.',
  },
  {
    id: 'check-official-alerts',
    title: 'Check an official alert source',
    detail:
      'Look at the state disaster management or meteorological department page for your district before you travel. This app has no live feed connected.',
    category: 'information',
    basePriority: 6,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: [],
    appliesTo: ['flood', 'fire', 'public-safety', 'traffic'],
    rationale: 'A local official alert is stronger evidence than a forwarded message.',
  },
  {
    id: 'verify-claim-before-sharing',
    title: 'Do not forward it yet',
    detail:
      'Check the original source, the date and whether at least one official or mainstream outlet reports the same claim. A screenshot alone is not verification.',
    category: 'information',
    basePriority: 7,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['public-safety'],
    rationale: 'Unverified forwards are the main way panic and false instructions spread.',
  },
  {
    id: 'share-location',
    title: 'Share your exact location',
    detail:
      'Send your live location or a landmark plus a pin to one trusted person and to the responder you speak to.',
    category: 'navigate',
    basePriority: 7,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: [],
    appliesTo: ANY,
    rationale: 'Responders cannot help quickly without a precise, shareable location.',
  },
  {
    id: 'find-safe-place',
    title: 'Agree on a safe meeting place',
    detail:
      'Pick one nearby, reachable place that everyone knows (a community hall, school or upper-floor neighbour) and tell the people with you.',
    category: 'navigate',
    basePriority: 7,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ANY,
    rationale: 'A named meeting point prevents separation and searching in a hazard zone.',
  },
  {
    id: 'contact-one-person',
    title: 'Message one trusted person',
    detail:
      'Send a short message with where you are, who is with you and what you need. Keep the phone battery for responder calls.',
    category: 'contact',
    basePriority: 6,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: [],
    appliesTo: ANY,
    rationale: 'A local helper often arrives before formal services and can raise the alarm if you cannot.',
  },
  {
    id: 'stay-put-and-signal',
    title: 'Stay visible and signal for help',
    detail:
      'If you cannot move safely, stay where you are, make noise, use a torch or bright cloth, and keep the phone dry.',
    category: 'immediate-safety',
    basePriority: 8,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['flood', 'fire', 'other'],
    rationale: 'Search teams find people who stay in one known place and make themselves visible.',
  },
  {
    id: 'elderly-comfort-check',
    title: 'Check on the older person directly',
    detail:
      'Ask about breathing, chest pain, confusion and whether any medicine is due. Note the answers so you can repeat them to a responder.',
    category: 'medical-caution',
    basePriority: 8,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['elderly-care', 'medical-info', 'flood', 'fire', 'other'],
    rationale: 'Older adults can deteriorate quietly; concrete observations help responders triage.',
  },
  {
    id: 'organise-medical-records',
    title: 'Write down the medical essentials',
    detail:
      'List conditions, medicines, allergies, the last dose and the doctor\u2019s number in one place you can hand over. Do not change any dose on your own.',
    category: 'information',
    basePriority: 5,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ['medical-info', 'elderly-care'],
    rationale: 'A clear summary reduces dangerous gaps when care is handed over.',
  },
  {
    id: 'consult-clinician',
    title: 'Speak to a clinician or pharmacist',
    detail:
      'Use a qualified professional for any question about symptoms, medicine or dosage. This app cannot diagnose or prescribe.',
    category: 'medical-caution',
    basePriority: 6,
    externalEffect: true,
    requiresConfirmation: true,
    contactIds: [],
    appliesTo: ['medical-info', 'elderly-care', 'other'],
    rationale: 'Only a qualified professional can safely assess a medical question.',
  },
  {
    id: 'prepare-go-bag',
    title: 'Pack the essentials you can carry',
    detail:
      'Water, any regular medicine, ID, phone charger, torch, a dry change of clothes and copies of key documents in one bag.',
    category: 'prepare',
    basePriority: 4,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ANY,
    rationale: 'Preparing before a situation worsens keeps options open.',
  },
  {
    id: 'document-situation',
    title: 'Capture a photo or note of what you see',
    detail:
      'One clear photo or a short note of the location and time helps responders and later claims. Do not put yourself in danger to take it.',
    category: 'information',
    basePriority: 3,
    externalEffect: false,
    requiresConfirmation: false,
    contactIds: [],
    appliesTo: ANY,
    rationale: 'Concrete evidence improves the quality of help and later follow-up.',
  },
];

const BY_ID = new Map(ACTION_CATALOG.map((spec) => [spec.id, spec]));

export function getActionSpec(id: string): ActionSpec | null {
  return BY_ID.get(id) ?? null;
}

export function isKnownActionId(id: string): boolean {
  return BY_ID.has(id);
}

export type MaterializeOptions = {
  actionIds: readonly string[];
  notes?: Record<string, string>;
  urgency: UrgencyLevel;
  vulnerableGroups?: readonly string[];
  /** When supplied, actions that do not apply to this category are dropped. */
  category?: SituationCategory;
  limit?: number;
};

const URGENCY_BOOST: Record<UrgencyLevel, number> = {
  critical: 2,
  high: 1,
  moderate: 0,
  low: -1,
};

/**
 * Turn allowlisted ids into full actions, dropping anything unknown. A safety
 * net guarantees a minimum set for hazard categories even if the model returns
 * nothing useful.
 */
export function materializeActions(options: MaterializeOptions): Action[] {
  const limit = options.limit ?? MAX_ACTIONS;
  const notes = options.notes ?? {};
  const seen = new Set<string>();
  const actions: Action[] = [];

  for (const id of options.actionIds) {
    const spec = getActionSpec(id);
    if (!spec || seen.has(spec.id)) continue;
    if (options.category && spec.appliesTo !== 'any' && !spec.appliesTo.includes(options.category)) {
      continue;
    }
    seen.add(spec.id);
    actions.push(toAction(spec, notes[spec.id], options));
  }

  actions.sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title));
  return actions.slice(0, limit);
}

function toAction(
  spec: ActionSpec,
  note: string | undefined,
  options: MaterializeOptions,
): Action {
  const contacts = spec.contactIds
    .map((id) => getContact(id))
    .filter((contact): contact is NonNullable<typeof contact> => contact !== null);

  const vulnerabilityBoost =
    options.vulnerableGroups && options.vulnerableGroups.length > 0
      ? spec.category === 'immediate-safety' || spec.category === 'medical-caution'
        ? 1
        : 0
      : 0;

  const priority = clampPriority(
    spec.basePriority + URGENCY_BOOST[options.urgency] + vulnerabilityBoost,
  );

  const tailored = note?.trim();
  return {
    id: spec.id,
    title: spec.title,
    detail: tailored ? `${spec.detail} ${tailored}`.slice(0, 600) : spec.detail,
    category: spec.category,
    priority,
    rationale: spec.rationale,
    contacts,
    requiresConfirmation: spec.requiresConfirmation,
    externalEffect: spec.externalEffect,
  };
}

function clampPriority(value: number): number {
  return Math.max(1, Math.min(10, value));
}

/** Fallback ordering per category, ordered by how much immediate risk is removed. */
const DEFAULT_ACTION_IDS: Record<SituationCategory, readonly string[]> = {
  flood: ['move-to-higher-ground', 'call-emergency', 'avoid-wading', 'stay-put-and-signal', 'share-location', 'prepare-go-bag'],
  fire: ['evacuate-building', 'call-fire-brigade', 'call-emergency', 'stay-put-and-signal', 'prepare-go-bag'],
  traffic: ['stop-and-secure', 'call-emergency', 'report-road-hazard', 'document-situation', 'share-location'],
  'public-safety': ['verify-claim-before-sharing', 'check-official-alerts', 'call-police', 'document-situation'],
  'elderly-care': ['elderly-comfort-check', 'call-emergency', 'find-safe-place', 'contact-one-person', 'prepare-go-bag'],
  'medical-info': ['call-ambulance', 'consult-clinician', 'organise-medical-records', 'contact-one-person'],
  other: ['call-emergency', 'find-safe-place', 'contact-one-person', 'share-location', 'prepare-go-bag'],
};

/**
 * Fallback ordering used by the deterministic engine and as a floor for model
 * output.
 */
export function defaultActionIdsFor(category: SituationCategory, medical: boolean): string[] {
  const ids = [...DEFAULT_ACTION_IDS[category]];
  if (medical) ids.unshift('call-ambulance');
  return Array.from(new Set(ids));
}
