export interface RegistryRecord {
  id: string;
  offense: string;
  status: string;
  updatedAt: string;
}

export const REGISTRY_RECORDS: RegistryRecord[] = [
  { id: 'CIV-1042', offense: 'Vehicle theft', status: 'Open', updatedAt: '2026-02-19' },
  { id: 'CIV-2277', offense: 'Fraud alert', status: 'Under review', updatedAt: '2026-02-25' },
  { id: 'CIV-2314', offense: 'Traffic offense history', status: 'Closed', updatedAt: '2026-01-11' },
];

export function pickRegistryRecords(records: RegistryRecord[], random = Math.random): RegistryRecord[] {
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const boundedCount = Math.min(records.length, Math.max(1, Math.floor(random() * 2) + 1));
  return records.slice(0, boundedCount);
}
