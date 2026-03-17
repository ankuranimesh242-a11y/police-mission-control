export interface SwedishLicenseClassRow {
  class: string;
  field10From: string | null;
  field11Until: string | null;
  field12Codes: string | null;
}

export interface SwedishIdScanResult {
  surname: string | null;
  givenNames: string | null;
  nationality: string | null;
  dateOfBirth: string | null;
  sex: 'Male' | 'Female' | null;
  personalNumber: string | null;
  issuer: string | null;
  dateIssued: string | null;
  dateExpiry: string | null;
  idReferenceNumber: string | null;
  categories: string | null;
  licenseClasses: SwedishLicenseClassRow[];
  backTableRaw: string[];
  photoBase64: string | null;
  rawText: string;
  frontRawText?: string;
  backRawText?: string;
  frontRotation?: number | null;
  backRotation?: number | null;
}

const SCAN_TIMEOUT_BASE_MS = 90_000;
const SCAN_TIMEOUT_MAX_MS = 90_000;
const SCAN_TIMEOUT_EXTRA_PER_MB_MS = 0;

function scannerBaseUrl() {
  return (import.meta.env.VITE_ID_SCANNER_URL || '').replace(/\/$/, '');
}

function scannerEndpoint(baseUrl: string): string {
  return baseUrl ? `${baseUrl}/id-scanner/scan` : '/id-scanner/scan';
}

function normalizeSex(value: unknown): 'Male' | 'Female' | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'male' || normalized === 'm') return 'Male';
  if (normalized === 'female' || normalized === 'f' || normalized === 'k') return 'Female';
  return null;
}

type SwedishIdScanInput = File | {
  file?: File | null;
  frontFile?: File | null;
  backFile?: File | null;
  sessionId?: string;
  deviceId?: string;
};

function normalizeRotation(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return null;
  return ((Math.round(parsed) % 360) + 360) % 360;
}

function collectFiles(input: SwedishIdScanInput): File[] {
  if (input instanceof File) {
    return [input];
  }

  return [input.file, input.frontFile, input.backFile].filter((file): file is File => Boolean(file));
}

function deriveTimeoutMs(input: SwedishIdScanInput): number {
  const totalBytes = collectFiles(input).reduce((sum, file) => sum + Math.max(file.size || 0, 0), 0);
  const totalMegaBytes = totalBytes / (1024 * 1024);
  const extraTimeoutMs = Math.ceil(totalMegaBytes) * SCAN_TIMEOUT_EXTRA_PER_MB_MS;

  return Math.min(SCAN_TIMEOUT_BASE_MS + extraTimeoutMs, SCAN_TIMEOUT_MAX_MS);
}

export async function scanSwedishId(input: SwedishIdScanInput, baseUrl = scannerBaseUrl()): Promise<SwedishIdScanResult> {
  const body = new FormData();

  if (input instanceof File) {
    body.append('file', input);
  } else {
    if (input.file) body.append('file', input.file);
    if (input.frontFile) body.append('front_file', input.frontFile);
    if (input.backFile) body.append('back_file', input.backFile);
    if (input.sessionId) body.append('sessionId', input.sessionId);
    if (input.deviceId) body.append('deviceId', input.deviceId);

    if (!input.file && !input.frontFile && !input.backFile) {
      throw new Error('Please provide at least one ID image (front or back).');
    }
  }

  const timeoutMs = deriveTimeoutMs(input);
  const timeoutSignal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(timeoutMs)
    : undefined;

  let response: Response;
  try {
    response = await fetch(scannerEndpoint(baseUrl), {
      method: 'POST',
      body,
      signal: timeoutSignal,
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new Error(`The scanner timed out after ${Math.round(timeoutMs / 1000)}s. OCR can take up to ~60s on some images — please retry.`);
    }

    throw error;
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload?.detail || `ID scanner request failed (${response.status})`);
  }

  return {
    surname: payload.surname ?? null,
    givenNames: payload.givenNames ?? null,
    nationality: payload.nationality ?? null,
    dateOfBirth: payload.dateOfBirth ?? null,
    sex: normalizeSex(payload.sex),
    personalNumber: payload.personalNumber ?? null,
    issuer: payload.issuer ?? payload.authority ?? null,
    dateIssued: payload.dateIssued ?? null,
    dateExpiry: payload.dateExpiry ?? null,
    idReferenceNumber: payload.idReferenceNumber ?? payload.referenceNumber ?? null,
    categories: payload.categories ?? payload.permissions ?? null,
    licenseClasses: Array.isArray(payload.licenseClasses) ? payload.licenseClasses : [],
    backTableRaw: Array.isArray(payload.backTableRaw) ? payload.backTableRaw : [],
    photoBase64: payload.photoBase64 ?? null,
    rawText: typeof payload.rawText === 'string' ? payload.rawText : '',
    frontRawText: typeof payload.frontRawText === 'string' ? payload.frontRawText : undefined,
    backRawText: typeof payload.backRawText === 'string' ? payload.backRawText : undefined,
    frontRotation: normalizeRotation(payload.frontRotation),
    backRotation: normalizeRotation(payload.backRotation),
  };
}
