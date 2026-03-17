const COMPANION_DEVICE_ID_KEY = 'companion.device.id.v1';

function createDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `device-${Date.now().toString(36)}-${randomPart}`;
}

export function getCompanionDeviceId(): string {
  if (typeof window === 'undefined') return 'server-device';

  const existing = window.localStorage.getItem(COMPANION_DEVICE_ID_KEY);
  if (existing && existing.trim()) return existing;

  const created = createDeviceId();
  window.localStorage.setItem(COMPANION_DEVICE_ID_KEY, created);
  return created;
}
