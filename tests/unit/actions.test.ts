import { describe, expect, it } from 'vitest';
import {
  ACTION_CATALOG,
  defaultActionIdsFor,
  getActionSpec,
  isKnownActionId,
  materializeActions,
} from '../../src/core/actions';
import { isValidContactId } from '../../src/core/contacts';

describe('action catalogue', () => {
  it('gates every action that has an external effect', () => {
    const external = ACTION_CATALOG.filter((action) => action.externalEffect);
    expect(external.length).toBeGreaterThan(0);
    for (const action of external) {
      expect(action.requiresConfirmation, `${action.id} must require confirmation`).toBe(true);
    }
  });

  it('only references contacts that exist in the directory', () => {
    for (const action of ACTION_CATALOG) {
      for (const contactId of action.contactIds) {
        expect(isValidContactId(contactId), `${action.id} -> ${contactId}`).toBe(true);
      }
    }
  });

  it('has unique ids', () => {
    const ids = ACTION_CATALOG.map((action) => action.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('resolves known ids only', () => {
    expect(getActionSpec('call-emergency')?.title).toContain('emergency');
    expect(getActionSpec('not-a-real-action')).toBeNull();
    expect(isKnownActionId('not-a-real-action')).toBe(false);
  });
});

describe('materializeActions', () => {
  it('drops unknown ids and de-duplicates', () => {
    const actions = materializeActions({
      actionIds: ['call-emergency', 'call-emergency', 'orbital-strike'],
      urgency: 'high',
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.id).toBe('call-emergency');
  });

  it('attaches directory contacts, never model text', () => {
    const actions = materializeActions({ actionIds: ['call-emergency'], urgency: 'critical' });
    expect(actions[0]?.contacts[0]?.phone).toBe('112');
    expect(actions[0]?.requiresConfirmation).toBe(true);
    expect(actions[0]?.externalEffect).toBe(true);
  });

  it('sorts by priority and caps the list', () => {
    const actions = materializeActions({
      actionIds: ['document-situation', 'call-emergency', 'move-to-higher-ground', 'call-ambulance', 'avoid-wading', 'prepare-go-bag', 'contact-one-person'],
      urgency: 'critical',
      limit: 4,
    });
    expect(actions).toHaveLength(4);
    const priorities = actions.map((action) => action.priority);
    expect([...priorities].sort((a, b) => b - a)).toEqual(priorities);
    expect(actions[0]?.id).toBe('call-emergency');
  });

  it('filters actions that do not apply to the situation category', () => {
    const actions = materializeActions({
      actionIds: ['evacuate-building', 'move-to-higher-ground'],
      urgency: 'high',
      category: 'flood',
    });
    expect(actions.map((action) => action.id)).toEqual(['move-to-higher-ground']);
  });

  it('keeps category-agnostic actions', () => {
    const actions = materializeActions({
      actionIds: ['call-ambulance'],
      urgency: 'high',
      category: 'public-safety',
    });
    expect(actions).toHaveLength(1);
  });

  it('appends tailoring notes but only to allowlisted actions', () => {
    const actions = materializeActions({
      actionIds: ['call-emergency'],
      urgency: 'high',
      notes: { 'call-emergency': 'Mention the older adult with you.' },
    });
    expect(actions[0]?.detail).toContain('Mention the older adult with you.');
    expect(actions[0]?.detail.length).toBeLessThanOrEqual(600);
  });

  it('boosts safety and medical actions when a vulnerable person is present', () => {
    const plain = materializeActions({ actionIds: ['stay-put-and-signal'], urgency: 'moderate' });
    const boosted = materializeActions({
      actionIds: ['stay-put-and-signal'],
      urgency: 'moderate',
      vulnerableGroups: ['Older adult'],
    });
    expect(boosted[0]?.priority).toBeGreaterThan(plain[0]?.priority ?? 0);
  });
});

describe('defaultActionIdsFor', () => {
  it('puts ambulance first when medical content is present', () => {
    expect(defaultActionIdsFor('flood', true)[0]).toBe('call-ambulance');
  });

  it('gives every category at least two actions', () => {
    for (const category of ['flood', 'fire', 'traffic', 'public-safety', 'elderly-care', 'medical-info', 'other'] as const) {
      expect(defaultActionIdsFor(category, false).length).toBeGreaterThanOrEqual(2);
    }
  });
});
