export type ScenarioMapKind = 'apartment' | 'city';
export type ScenarioEntityType = 'officer' | 'car';

export type ApartmentPoint = { kind: 'apartment'; xPct: number; yPct: number };
export type CityPoint = { kind: 'city'; lat: number; lng: number };
export type ScenarioPoint = ApartmentPoint | CityPoint;

export interface ScenarioEntity {
  id: string;
  type: ScenarioEntityType;
  label: string;
  color: string;
  position: ScenarioPoint;
  route: {
    enabled: boolean;
    a: ScenarioPoint | null;
    b: ScenarioPoint | null;
  };
  movement: {
    enabled: boolean;
    speed: number;
    direction: 'toA' | 'toB';
  };
}

export interface MapScenarioConfig {
  version: number;
  updatedAt: string;
  maps: {
    apartment: { entities: ScenarioEntity[] };
    city: { entities: ScenarioEntity[] };
  };
}

export function defaultMapScenarioConfig(): MapScenarioConfig {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    maps: {
      apartment: { entities: [] },
      city: { entities: [] },
    },
  };
}
