import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TacticalMap } from '@/components/dashboard/TacticalMap';
import type { Officer } from '@/types';

const officers: Officer[] = [
  {
    id: 'P1',
    callsign: 'P1',
    name: 'Unit One',
    status: 'IN_FIELD',
    heartRate: 88,
    heartRateHistory: [84, 86, 88],
    connectionQuality: 4,
    position: { x: 42, y: 56 },
    positionHistory: [{ x: 38, y: 52 }, { x: 40, y: 54 }],
    color: '#22c55e',
    gpsConnected: true,
    audioConnected: true,
  },
];

describe('TacticalMap police icon parity', () => {
  it('uses same icon structure in city and apartment views', () => {
    const city = render(
      <TacticalMap
        officers={officers}
        isActive
        transmitting={false}
        activeChannel={null}
        preferredMode="city"
      />,
    );

    const cityIcon = city.container.querySelector('[data-police-icon="unit"]');
    expect(cityIcon).toBeTruthy();

    const apartment = render(
      <TacticalMap
        officers={officers}
        isActive
        transmitting={false}
        activeChannel={null}
        preferredMode="apartment"
      />,
    );

    const apartmentIcon = apartment.container.querySelector('[data-police-icon="unit"]');
    expect(apartmentIcon).toBeTruthy();

    expect(apartmentIcon?.className).toBe(cityIcon?.className);
  });
});
