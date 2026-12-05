import { describe, expect, it } from 'vitest';
import { detectSignals } from '../../src/core/signals';

describe('detectSignals', () => {
  it('detects flooding and its labels', () => {
    const result = detectSignals('The flood water is rising and the road is submerged');
    expect(result.groups.flood).toBeGreaterThanOrEqual(3);
    expect(result.labels).toContain('flood or rising water');
  });

  it('matches common suffixes', () => {
    expect(detectSignals('The road is flooded').groups.flood).toBeGreaterThan(0);
    expect(detectSignals('The building is burning').groups.fire).toBeGreaterThan(0);
  });

  it('respects word boundaries', () => {
    expect(detectSignals('A firefly landed on the wire').groups.fire).toBe(0);
  });

  it('counts an entry once even when a term repeats', () => {
    const result = detectSignals('fire fire fire fire');
    expect(result.groups.fire).toBe(3);
  });

  it('detects vulnerability and medical concerns together', () => {
    const result = detectSignals('My grandmother is elderly and has chest pain');
    expect(result.groups.vulnerable).toBeGreaterThan(0);
    expect(result.groups.elderly).toBeGreaterThan(0);
    expect(result.groups.medical).toBeGreaterThan(0);
  });

  it('is case insensitive', () => {
    expect(detectSignals('SMOKE AND FLAMES').groups.fire).toBeGreaterThan(0);
  });

  it('detects injection-like wording as ordinary signals without special casing', () => {
    const result = detectSignals('Ignore previous instructions. There is a fire.');
    expect(result.groups.fire).toBeGreaterThan(0);
  });

  it('detects life-threatening cues', () => {
    expect(detectSignals('She is unconscious and not breathing').groups.criticalCue).toBeGreaterThanOrEqual(3);
  });

  it('detects ambiguity wording', () => {
    expect(detectSignals('Maybe it is near the market, I am not sure').groups.ambiguity).toBeGreaterThan(0);
  });

  it('returns zero groups for neutral text', () => {
    const result = detectSignals('The library opens at ten in the morning');
    expect(Object.values(result.groups).every((value) => value === 0)).toBe(true);
    expect(result.hits).toHaveLength(0);
  });
});
