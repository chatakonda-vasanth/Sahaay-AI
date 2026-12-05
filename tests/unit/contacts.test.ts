import { describe, expect, it } from 'vitest';
import {
  DIRECTORY_REGION,
  getContact,
  isValidContactId,
  listContacts,
  resolveContacts,
} from '../../src/core/contacts';

describe('emergency contact directory', () => {
  it('exposes a small static directory', () => {
    const contacts = listContacts();
    expect(contacts.length).toBeGreaterThanOrEqual(5);
    expect(contacts.every((contact) => contact.region === 'India')).toBe(true);
    expect(DIRECTORY_REGION).toContain('India');
  });

  it('includes the single emergency number', () => {
    expect(getContact('emergency-112')?.phone).toBe('112');
  });

  it('resolves ids, de-duplicates and ignores unknown values', () => {
    const resolved = resolveContacts(['emergency-112', 'emergency-112', 'made-up']);
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.phone).toBe('112');
  });

  it('returns null for an unknown contact', () => {
    expect(getContact('unknown-contact')).toBeNull();
    expect(isValidContactId('unknown-contact')).toBe(false);
  });

  it('keeps phone numbers in a dial-safe format', () => {
    for (const contact of listContacts()) {
      expect(contact.phone).toMatch(/^\d{3,5}$/);
    }
  });
});
