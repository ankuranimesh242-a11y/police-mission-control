import { describe, expect, it } from 'vitest';
import { pickHandsfreeOfficerChannel } from '@/lib/handsfreeComms';
import { Officer } from '@/types';

const mkOfficer = (overrides: Partial<Officer>): Officer => ({
  id: 'x',
  callsign: 'PX',
  name: 'Officer',
  status: 'IN_FIELD',
  heartRate: 80,
  heartRateHistory: [80],
  connectionQuality: 4,
  position: { x: 0, y: 0 },
  positionHistory: [],
  color: '#fff',
  gpsConnected: true,
  audioConnected: true,
  ...overrides,
});

describe('pickHandsfreeOfficerChannel', () => {
  it('prefers P22 when available', () => {
    const officers = [
      mkOfficer({ id: 'p1', callsign: 'P1' }),
      mkOfficer({ id: 'p22', callsign: 'P22' }),
    ];

    expect(pickHandsfreeOfficerChannel(officers)).toBe('p22');
  });

  it('falls back to first available active officer', () => {
    const officers = [
      mkOfficer({ id: 'standby', callsign: 'P3', status: 'STANDBY' }),
      mkOfficer({ id: 'p1', callsign: 'P1', status: 'IN_FIELD' }),
      mkOfficer({ id: 'p2', callsign: 'P2', status: 'ELEVATED_STRESS' }),
    ];

    expect(pickHandsfreeOfficerChannel(officers)).toBe('p1');
  });

  it('returns null when no officer is available', () => {
    const officers = [
      mkOfficer({ id: 'off-1', callsign: 'P3', status: 'STANDBY' }),
      mkOfficer({ id: 'off-2', callsign: 'P4', status: 'OFFLINE' }),
    ];

    expect(pickHandsfreeOfficerChannel(officers)).toBeNull();
  });
});
