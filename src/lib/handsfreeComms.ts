import { Officer } from '@/types';

const isOfficerAvailable = (officer: Officer) => officer.status !== 'OFFLINE' && officer.status !== 'STANDBY';

export function pickHandsfreeOfficerChannel(officers: Officer[]): string | null {
  const preferred = officers.find((officer) => officer.callsign === 'P22' && isOfficerAvailable(officer));
  if (preferred) return preferred.id;

  const fallback = officers.find(isOfficerAvailable);
  return fallback?.id ?? null;
}
