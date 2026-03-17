import { HandsfreeConfig, HandsfreeEvent, HandsfreeStatus } from '@/types/handsfree';

const HANDSFREE_API_PREFIX = '/police-api/handsfree';
const DEFAULT_BASE_URL = '';

function baseUrl() {
  const configured = import.meta.env.VITE_HANDSFREE_SERVER_URL?.trim();
  if (!configured) {
    return DEFAULT_BASE_URL;
  }

  return configured.replace(/\/$/, '');
}

async function readJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    signal: AbortSignal.timeout(4000),
  });

  if (!res.ok) {
    throw new Error(`Handsfree server ${res.status}: ${res.statusText}`);
  }

  return res.json();
}

export function fetchHandsfreeStatus() {
  return readJson<HandsfreeStatus>(`${HANDSFREE_API_PREFIX}/status`);
}

export function startHandsfree() {
  return readJson<HandsfreeStatus>(`${HANDSFREE_API_PREFIX}/start`, { method: 'POST' });
}

export function stopHandsfree() {
  return readJson<HandsfreeStatus>(`${HANDSFREE_API_PREFIX}/stop`, { method: 'POST' });
}

export function startHandsfreeBrowserSession() {
  return readJson<Record<string, unknown>>(`${HANDSFREE_API_PREFIX}/browser/start`, { method: 'POST' });
}

export function processHandsfreeBrowserChunk(payload: Record<string, unknown>) {
  return readJson<Record<string, unknown>>(`${HANDSFREE_API_PREFIX}/browser/process`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function stopHandsfreeBrowserSession() {
  return readJson<Record<string, unknown>>(`${HANDSFREE_API_PREFIX}/browser/stop`, { method: 'POST' });
}

export function fetchHandsfreeConfig() {
  return readJson<HandsfreeConfig>(`${HANDSFREE_API_PREFIX}/config`);
}

export function updateHandsfreeConfig(config: HandsfreeConfig) {
  return readJson<HandsfreeConfig>(`${HANDSFREE_API_PREFIX}/config`, {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export function connectHandsfreeEvents(onEvent: (evt: HandsfreeEvent) => void, onError: (err: string) => void) {
  const source = new EventSource(`${baseUrl()}${HANDSFREE_API_PREFIX}/events`);

  source.onmessage = (message) => {
    try {
      const parsed = JSON.parse(message.data) as HandsfreeEvent;
      onEvent(parsed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to parse handsfree event');
    }
  };

  source.onerror = () => {
    onError('Disconnected from local handsfree companion server');
  };

  return () => source.close();
}
