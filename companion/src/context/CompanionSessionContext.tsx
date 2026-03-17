import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { reports as initialReports, type ReportRecord } from '../data/mockData';
import { getCompanionDeviceId } from '../lib/deviceId';

const SESSION_ID = 'active';
const HISTORY_URL = `/police-api/companion/id-scan/history?sessionId=${SESSION_ID}`;
const LATEST_URL = `/police-api/companion/id-scan/latest?sessionId=${SESSION_ID}`;
const UPLOAD_URL = `/police-api/companion/id-scan/photo?sessionId=${SESSION_ID}`;
const CLEAR_URL = `/police-api/companion/id-scan/clear?sessionId=${SESSION_ID}`;
const CAPTURE_REQUEST_URL = '/police-api/companion/capture/request';
const NAV_URL = '/police-api/companion/nav';
const UI_URL = '/police-api/companion/ui';

export interface CompanionIdScanRecord {
  id: string;
  scanId: string;
  sessionId: string;
  deviceId?: string | null;
  createdAt: string;
  status: string;
  alert: boolean;
  title: string;
  subtitle: string;
  fullName?: string | null;
  imageRef?: string | null;
  photoUrl?: string | null;
  fields: {
    surname?: string | null;
    givenNames?: string | null;
    dateOfBirth?: string | null;
    nationality?: string | null;
    sex?: string | null;
    dateIssued?: string | null;
    dateExpiry?: string | null;
    issuer?: string | null;
    idReference?: string | null;
    idReferenceNumber?: string | null;
    personalNumber?: string | null;
    categories?: string | null;
  };
}

export interface CompanionUiPayload {
  sessionId: string;
  deviceId?: string | null;
  kind: 'scroll' | 'state';
  route: string;
  containerId?: string | null;
  scrollTop?: number | null;
  state?: Record<string, unknown> | null;
  ts?: string;
}

interface CompanionSessionContextValue {
  reports: ReportRecord[];
  syncModalOpen: boolean;
  setSyncModalOpen: (open: boolean) => void;
  toggleSyncModal: () => void;
  updateReportSummary: (reportId: string, summaryBody: string) => void;
  approveReport: (reportId: string) => void;
  idScans: CompanionIdScanRecord[];
  latestIdScan: CompanionIdScanRecord | null;
  captureRequested: boolean;
  idScanBusy: boolean;
  idScanError: string | null;
  dismissCaptureRequest: () => void;
  requestIdScanCapture: () => Promise<void>;
  clearIdScan: (scanId?: string) => Promise<void>;
  uploadIdScanPhoto: (file: File) => Promise<CompanionIdScanRecord>;
  publishUiTelemetry: (payload: Omit<CompanionUiPayload, 'sessionId' | 'deviceId'>) => void;
  uiEvent: CompanionUiPayload | null;
}

const CompanionSessionContext = createContext<CompanionSessionContextValue | null>(null);

function mergeIdScanRecords(current: CompanionIdScanRecord[], incoming: CompanionIdScanRecord[]): CompanionIdScanRecord[] {
  const merged = new Map<string, CompanionIdScanRecord>();
  [...incoming, ...current].forEach((item) => {
    const key = item.id || item.scanId;
    if (!key) return;
    merged.set(key, item);
  });

  return [...merged.values()].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
}

function CompanionSessionProviderInner({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [reports, setReports] = useState<ReportRecord[]>(initialReports);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [idScans, setIdScans] = useState<CompanionIdScanRecord[]>([]);
  const [latestIdScan, setLatestIdScan] = useState<CompanionIdScanRecord | null>(null);
  const [captureRequested, setCaptureRequested] = useState(false);
  const [idScanBusy, setIdScanBusy] = useState(false);
  const [idScanError, setIdScanError] = useState<string | null>(null);
  const [uiEvent, setUiEvent] = useState<CompanionUiPayload | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const deviceIdRef = useRef<string>(getCompanionDeviceId());
  const initialParams = new URLSearchParams(window.location.search);
  const initialMirror = ((initialParams.get('mirror') || '').trim().toLowerCase());
  const isMirrorRef = useRef<boolean>(initialMirror === '1' || initialMirror === 'true' || initialMirror === 'yes');
  const initialTargetDeviceId = (initialParams.get('targetDeviceId') || '').trim()
    || (isMirrorRef.current ? (initialParams.get('deviceId') || '').trim() : '');
  const targetDeviceIdRef = useRef<string>(initialTargetDeviceId);
  const pathnameRef = useRef<string>(location.pathname);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const disconnectStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  const clearIdScanState = useCallback((scanId?: string) => {
    setIdScans((current) => {
      if (!scanId) return [];
      return current.filter((item) => item.id !== scanId && item.scanId !== scanId);
    });
    setLatestIdScan((current) => {
      if (!current) return null;
      if (!scanId) return null;
      return current.id === scanId || current.scanId === scanId ? null : current;
    });
    setCaptureRequested(false);
    setIdScanBusy(false);
    setIdScanError(null);
  }, []);

  const applyScanResult = useCallback((record: CompanionIdScanRecord | null | undefined, options?: { navigateToDetail?: boolean }) => {
    if (!record?.id) return;

    const sourceDeviceId = typeof record.deviceId === 'string' ? record.deviceId.trim() : '';
    const isSameDeviceResult = Boolean(sourceDeviceId) && sourceDeviceId === deviceIdRef.current;

    setLatestIdScan(record);
    setIdScans((current) => mergeIdScanRecords(current, [record]));
    if (isSameDeviceResult) {
      setCaptureRequested(false);
    }
    setIdScanBusy(false);
    setIdScanError(null);
    if (options?.navigateToDetail) {
      navigate(`/id-scan/${record.id}`);
    }
  }, [navigate]);

  const loadIdScans = useCallback(async () => {
    const [historyResponse, latestResponse] = await Promise.all([
      fetch(HISTORY_URL, { cache: 'no-store' }),
      fetch(LATEST_URL, { cache: 'no-store' }),
    ]);

    if (historyResponse.ok) {
      const historyPayload = await historyResponse.json() as { items?: CompanionIdScanRecord[] };
      if (Array.isArray(historyPayload.items)) {
        setIdScans(historyPayload.items);
      }
    }

    if (latestResponse.ok) {
      const latestPayload = await latestResponse.json() as CompanionIdScanRecord | { latest?: CompanionIdScanRecord | null };
      const latest = 'latest' in latestPayload ? (latestPayload.latest ?? null) : latestPayload;
      if (latest && 'id' in latest) {
        setLatestIdScan(latest);
        setIdScans((current) => mergeIdScanRecords(current, [latest]));
      }
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mirrorParam = (params.get('mirror') || '').trim().toLowerCase();
    isMirrorRef.current = mirrorParam === '1' || mirrorParam === 'true' || mirrorParam === 'yes';
    targetDeviceIdRef.current = (params.get('targetDeviceId') || '').trim()
      || (isMirrorRef.current ? (params.get('deviceId') || '').trim() : '');
  }, [location.search]);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    void loadIdScans();
  }, [loadIdScans]);

  useEffect(() => {
    const connect = () => {
      clearRetryTimer();
      disconnectStream();
      const clientType = isMirrorRef.current ? 'viewer' : 'phone';
      const source = new EventSource(
        `/police-api/companion/stream?sessionId=${SESSION_ID}&deviceId=${encodeURIComponent(deviceIdRef.current)}&clientType=${clientType}`,
      );
      eventSourceRef.current = source;

      source.addEventListener('capture:request', (event) => {
        const payload = JSON.parse((event as MessageEvent).data) as { deviceId?: string | null };
        const targetDeviceId = typeof payload.deviceId === 'string' ? payload.deviceId : '';
        if (targetDeviceId && targetDeviceId !== deviceIdRef.current) return;
        setCaptureRequested(true);
        setIdScanError(null);
      });

      source.addEventListener('idscan:result', (event) => {
        const payload = JSON.parse((event as MessageEvent).data) as CompanionIdScanRecord;
        // Shared wallboard: all devices update their scan list, but only the originating device auto-navigates.
        const shouldNavigate = Boolean(payload.deviceId) && payload.deviceId === deviceIdRef.current;
        applyScanResult(payload, { navigateToDetail: shouldNavigate });
      });

      source.addEventListener('idscan:cleared', (event) => {
        const payload = JSON.parse((event as MessageEvent).data) as { scanId?: string | null };
        clearIdScanState(payload.scanId ?? undefined);
        if (window.location.pathname.startsWith('/id-scan/')) {
          navigate('/id-scan');
        }
      });

      source.addEventListener('companion:nav', (event) => {
        if (!isMirrorRef.current) return;
        const payload = JSON.parse((event as MessageEvent).data) as { deviceId?: string | null; route?: string | null };
        const targetDeviceId = targetDeviceIdRef.current;
        if (!targetDeviceId) return;
        const fromDevice = typeof payload.deviceId === 'string' ? payload.deviceId.trim() : '';
        if (!fromDevice || fromDevice !== targetDeviceId) return;
        const route = typeof payload.route === 'string' ? payload.route.trim() : '';
        if (!route || route === pathnameRef.current) return;
        navigate({ pathname: route, search: location.search });
      });

      source.addEventListener('companion:ui', (event) => {
        if (!isMirrorRef.current) return;
        const payload = JSON.parse((event as MessageEvent).data) as CompanionUiPayload;
        const targetDeviceId = targetDeviceIdRef.current;
        if (!targetDeviceId) return;
        const fromDevice = typeof payload.deviceId === 'string' ? payload.deviceId.trim() : '';
        if (!fromDevice || fromDevice !== targetDeviceId) return;
        setUiEvent(payload);
      });

      source.onerror = () => {
        disconnectStream();
        clearRetryTimer();
        retryTimerRef.current = window.setTimeout(connect, 3000);
      };
    };

    connect();
    return () => {
      clearRetryTimer();
      disconnectStream();
    };
  }, [applyScanResult, clearIdScanState, clearRetryTimer, disconnectStream, navigate, location.search]);

  useEffect(() => {
    if (isMirrorRef.current) return;

    const tab = location.pathname.split('/').filter(Boolean)[0] ?? 'dashboard';
    void fetch(NAV_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: SESSION_ID,
        deviceId: deviceIdRef.current,
        route: location.pathname,
        tab,
      }),
    }).catch(() => {
      // no-op: mirror sync should never block local UX
    });
  }, [location.pathname]);

  const requestIdScanCapture = useCallback(async () => {
    setCaptureRequested(true);
    setIdScanError(null);

    try {
      const response = await fetch(CAPTURE_REQUEST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: SESSION_ID, kind: 'id_scan', deviceId: deviceIdRef.current }),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || 'Capture request failed');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Capture request failed';
      setCaptureRequested(false);
      setIdScanError(message);
      throw error;
    }
  }, []);

  const clearIdScan = useCallback(async (scanId?: string) => {
    setIdScanBusy(true);
    setIdScanError(null);

    try {
      const response = await fetch(CLEAR_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scanId ? { scanId } : {}),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || 'Clear failed');
      }

      clearIdScanState(scanId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Clear failed';
      setIdScanError(message);
      throw error;
    } finally {
      setIdScanBusy(false);
    }
  }, [clearIdScanState]);

  const uploadIdScanPhoto = useCallback(async (file: File) => {
    setIdScanBusy(true);
    setIdScanError(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const uploadUrl = `${UPLOAD_URL}&deviceId=${encodeURIComponent(deviceIdRef.current)}`;
      const response = await fetch(uploadUrl, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || 'Upload failed');
      }

      const payload = await response.json() as CompanionIdScanRecord;
      applyScanResult(payload, { navigateToDetail: true });
      return payload;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed';
      setIdScanBusy(false);
      setIdScanError(message);
      throw error;
    }
  }, [applyScanResult]);

  const publishUiTelemetry = useCallback((payload: Omit<CompanionUiPayload, 'sessionId' | 'deviceId'>) => {
    if (isMirrorRef.current) return;
    void fetch(UI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        sessionId: SESSION_ID,
        deviceId: deviceIdRef.current,
      }),
    }).catch(() => undefined);
  }, []);

  const value = useMemo<CompanionSessionContextValue>(() => ({
    reports,
    syncModalOpen,
    setSyncModalOpen,
    toggleSyncModal: () => setSyncModalOpen((open) => !open),
    updateReportSummary: (reportId, summaryBody) => {
      setReports((current) => current.map((report) => (
        report.id === reportId ? { ...report, summaryBody } : report
      )));
    },
    approveReport: (reportId) => {
      setReports((current) => current.map((report) => (
        report.id === reportId
          ? {
              ...report,
              status: 'Submitted',
              approvedLabel: 'Submitted',
              summaryTitle: 'Submitted AI Summarize',
            }
          : report
      )));
      setSyncModalOpen(false);
    },
    idScans,
    latestIdScan,
    captureRequested,
    idScanBusy,
    idScanError,
    dismissCaptureRequest: () => setCaptureRequested(false),
    requestIdScanCapture,
    clearIdScan,
    uploadIdScanPhoto,
    publishUiTelemetry,
    uiEvent,
  }), [reports, syncModalOpen, idScans, latestIdScan, captureRequested, idScanBusy, idScanError, requestIdScanCapture, clearIdScan, uploadIdScanPhoto, publishUiTelemetry, uiEvent]);

  return <CompanionSessionContext.Provider value={value}>{children}</CompanionSessionContext.Provider>;
}

export function CompanionSessionProvider({ children }: { children: ReactNode }) {
  return <CompanionSessionProviderInner>{children}</CompanionSessionProviderInner>;
}

export function useCompanionSession() {
  const context = useContext(CompanionSessionContext);
  if (!context) throw new Error('useCompanionSession must be used inside CompanionSessionProvider');
  return context;
}
