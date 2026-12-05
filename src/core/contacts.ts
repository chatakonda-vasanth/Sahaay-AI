import type { Contact } from './schema';

/**
 * A small, STATIC directory of emergency contacts.
 *
 * Security rationale: model output never supplies a phone number. Models can
 * only reference ids from this table, which prevents a prompt-injected or
 * hallucinated number from being dialled.
 *
 * Honesty rationale: this is not a live registry. The UI labels it as a static
 * directory and tells users outside India to use their local services.
 */
export const DIRECTORY_REGION = 'India (static directory)';
export const DIRECTORY_SOURCE_LABEL = 'Public emergency numbers, India (static)';
export const DIRECTORY_REVIEWED = '2026-12-05';

const CONTACTS: Contact[] = [
  {
    id: 'emergency-112',
    name: 'Emergency response (single number)',
    phone: '112',
    region: 'India',
    note: 'Single emergency number for police, fire and ambulance in most states.',
  },
  {
    id: 'ambulance-108',
    name: 'Ambulance',
    phone: '108',
    region: 'India',
    note: 'Emergency medical transport in most states and union territories.',
  },
  {
    id: 'police-100',
    name: 'Police',
    phone: '100',
    region: 'India',
    note: 'Police control room.',
  },
  {
    id: 'fire-101',
    name: 'Fire and rescue',
    phone: '101',
    region: 'India',
    note: 'Fire brigade control room.',
  },
  {
    id: 'disaster-1078',
    name: 'Disaster management helpline',
    phone: '1078',
    region: 'India',
    note: 'State/central disaster control room helpline. Verify the local number if it does not connect.',
  },
  {
    id: 'child-1098',
    name: 'Child helpline',
    phone: '1098',
    region: 'India',
    note: 'For a child in danger or alone.',
  },
];

const BY_ID = new Map(CONTACTS.map((contact) => [contact.id, contact]));

export function getContact(id: string): Contact | null {
  return BY_ID.get(id) ?? null;
}

export function resolveContacts(ids: readonly string[]): Contact[] {
  const seen = new Set<string>();
  const resolved: Contact[] = [];
  for (const id of ids) {
    const contact = BY_ID.get(id);
    if (contact && !seen.has(contact.id)) {
      seen.add(contact.id);
      resolved.push(contact);
    }
  }
  return resolved;
}

export function isValidContactId(id: string): boolean {
  return BY_ID.has(id);
}

export function listContacts(): readonly Contact[] {
  return CONTACTS;
}
