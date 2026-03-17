import { defaultMapScenarioConfig, type MapScenarioConfig } from '@/types/mapConfig';

const MAP_CONFIG_PATH = '/police-api/scenario';

async function readJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const responseText = (await res.text().catch(() => '')).trim();
    const detail = responseText ? ` · ${responseText.slice(0, 200)}` : '';
    throw new Error(`Map config server ${res.status}: ${res.statusText}${detail}`);
  }

  return res.json();
}

export async function fetchMapConfig(): Promise<MapScenarioConfig> {
  try {
    return await readJson<MapScenarioConfig>(MAP_CONFIG_PATH);
  } catch {
    return defaultMapScenarioConfig();
  }
}

export function saveMapConfig(config: MapScenarioConfig): Promise<MapScenarioConfig> {
  return readJson<MapScenarioConfig>(MAP_CONFIG_PATH, {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}
