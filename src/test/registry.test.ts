import { describe, expect, it } from 'vitest';

import { pickRegistryRecords } from '@/utils/registry';

const records = [
  { id: '1', offense: 'A', status: 'Open', updatedAt: '2026-01-01' },
  { id: '2', offense: 'B', status: 'Open', updatedAt: '2026-01-02' },
  { id: '3', offense: 'C', status: 'Open', updatedAt: '2026-01-03' },
];

describe('pickRegistryRecords', () => {
  it('always returns between 1 and 2 records', () => {
    for (let i = 0; i < 100; i += 1) {
      const picked = pickRegistryRecords(records, () => i / 100);
      expect(picked.length).toBeGreaterThanOrEqual(1);
      expect(picked.length).toBeLessThanOrEqual(2);
    }
  });

  it('returns one record for low random value and two for high random value', () => {
    expect(pickRegistryRecords(records, () => 0).length).toBe(1);
    expect(pickRegistryRecords(records, () => 0.99).length).toBe(2);
  });
});
