import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Officer,
  TranscriptLine,
  Alert,
  Incident,
  SystemHealth,
  AlertStatus,
  FeedbackType,
  OfficerStatus,
} from '@/types';
import { PythonIncomingData } from '@/types/python-integration';
import {
  initialOfficers,
  initialTranscripts,
  initialAlerts,
  defaultIncident,
  defaultSystemHealth,
  mockTranscriptPool,
  mockAlertPool,
} from '@/data/mockData';

let transcriptCounter = 100;
let alertCounter = 100;

const PATROL_ROUTES: Record<string, Array<{ x: number; y: number }>> = {
  P1: [
    { x: 36, y: 53 },
    { x: 40, y: 46 },
    { x: 45, y: 40 },
    { x: 48, y: 35 },
    { x: 44, y: 39 },
    { x: 39, y: 45 },
  ],
  P2: [
    { x: 66, y: 52 },
    { x: 62, y: 44 },
    { x: 58, y: 38 },
    { x: 60, y: 48 },
    { x: 64, y: 56 },
  ],
  P3: [
    { x: 28, y: 76 },
    { x: 31, y: 72 },
    { x: 35, y: 68 },
    { x: 33, y: 73 },
  ],
};

const routeIndexes: Record<string, number> = { P1: 0, P2: 0, P3: 0 };

export function useDashboardState() {
  const [incident, setIncident] = useState<Incident>({ ...defaultIncident, status: 'ACTIVE', startTime: new Date() });
  const [officers, setOfficers] = useState<Officer[]>(initialOfficers);
  const [transcripts, setTranscripts] = useState<TranscriptLine[]>(initialTranscripts);
  const [alerts, setAlerts] = useState<Alert[]>(initialAlerts);
  const [systemHealth, setSystemHealth] = useState<SystemHealth>(defaultSystemHealth);
  const [aiAccuracy, setAiAccuracy] = useState({ correct: 7, total: 8 });
  const [aiConfidence, setAiConfidence] = useState(89);
  const [monitoringMode, setMonitoringMode] = useState(false);
  const intervalRefs = useRef<number[]>([]);

  const isActive = incident.status === 'ACTIVE' || incident.status === 'CONTAINED';

  const startIncident = useCallback(() => {
    setIncident((prev) => ({ ...prev, status: 'ACTIVE', startTime: new Date(), endTime: null }));
    setOfficers(initialOfficers.map((o) => (o.id === 'P1' || o.id === 'P2' ? { ...o, status: 'IN_FIELD' as OfficerStatus } : o)));
    setTranscripts(initialTranscripts);
    setAlerts(initialAlerts);
    setAiAccuracy({ correct: 7, total: 8 });
  }, []);

  const endIncident = useCallback(() => {
    setIncident((prev) => ({ ...prev, status: 'RESOLVED', endTime: new Date() }));
  }, []);

  useEffect(() => {
    if (!isActive || monitoringMode) {
      intervalRefs.current.forEach(clearInterval);
      intervalRefs.current = [];
      return;
    }

    const moveInterval = window.setInterval(() => {
      setOfficers((prev) =>
        prev.map((officer) => {
          if (officer.status === 'OFFLINE') return officer;

          const route = PATROL_ROUTES[officer.id];
          if (!route || route.length === 0) return officer;

          routeIndexes[officer.id] = (routeIndexes[officer.id] + 1) % route.length;
          const nextPosition = route[routeIndexes[officer.id]];

          const heartRateDelta = officer.status === 'ELEVATED_STRESS' ? 2 : 1;
          const trend = Math.random() > 0.5 ? heartRateDelta : -heartRateDelta;
          const nextHeartRate = Math.max(66, Math.min(132, officer.heartRate + trend));

          return {
            ...officer,
            position: nextPosition,
            positionHistory: [...officer.positionHistory.slice(-10), officer.position],
            heartRate: nextHeartRate,
            heartRateHistory: [...officer.heartRateHistory.slice(-9), nextHeartRate],
          };
        }),
      );
    }, 5000);

    const transcriptInterval = window.setInterval(() => {
      const line = mockTranscriptPool[Math.floor(Math.random() * mockTranscriptPool.length)];
      const officerId = Math.random() > 0.45 ? 'P1' : 'P2';
      const newLine: TranscriptLine = {
        id: `t${++transcriptCounter}`,
        timestamp: new Date(),
        officerId,
        text: line.text,
        isUrgent: line.isUrgent,
        confidence: Math.max(62, Math.min(99, line.confidence + Math.floor((Math.random() - 0.5) * 6))),
        keywords: line.keywords,
      };

      setTranscripts((prev) => [...prev, newLine].slice(-80));
    }, 55_000);

    const alertInterval = window.setInterval(() => {
      if (Math.random() > 0.45) return;

      const alert = mockAlertPool[Math.floor(Math.random() * mockAlertPool.length)];
      const officerId = Math.random() > 0.5 ? 'P1' : 'P2';
      const newAlert: Alert = {
        id: `a${++alertCounter}`,
        timestamp: new Date(),
        type: alert.type,
        description: alert.description,
        confidence: Math.max(60, Math.min(99, alert.confidence + Math.floor((Math.random() - 0.5) * 8))),
        source: alert.source,
        status: 'NEW',
        officerId,
        feedback: null,
      };

      setAlerts((prev) => [newAlert, ...prev].slice(0, 20));
    }, 70_000);

    const confInterval = window.setInterval(() => {
      setAiConfidence((prev) => Math.max(72, Math.min(97, prev + Math.floor((Math.random() - 0.5) * 4))));
    }, 12_000);

    intervalRefs.current = [moveInterval, transcriptInterval, alertInterval, confInterval];

    return () => {
      intervalRefs.current.forEach(clearInterval);
      intervalRefs.current = [];
    };
  }, [isActive, monitoringMode]);

  const acknowledgeAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status: 'ACKNOWLEDGED' as AlertStatus } : a)));
  }, []);

  const resolveAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status: 'RESOLVED' as AlertStatus } : a)));
  }, []);

  const feedbackAlert = useCallback((alertId: string, feedback: FeedbackType) => {
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, feedback } : a)));
    if (feedback === 'CORRECT') {
      setAiAccuracy((prev) => ({ correct: prev.correct + 1, total: prev.total + 1 }));
    } else if (feedback === 'FALSE_ALARM') {
      setAiAccuracy((prev) => ({ ...prev, total: prev.total + 1 }));
    }
  }, []);

  const overrideOfficerStatus = useCallback((officerId: string, newStatus: OfficerStatus) => {
    setOfficers((prev) => prev.map((o) => (o.id === officerId ? { ...o, status: newStatus } : o)));
    const override: Alert = {
      id: `a${++alertCounter}`,
      timestamp: new Date(),
      type: 'SUSPICIOUS',
      description: `Operator override: ${officerId} status changed to ${newStatus.replace('_', ' ')}`,
      confidence: 100,
      source: 'dispatch',
      status: 'ACKNOWLEDGED',
      officerId,
      feedback: null,
    };
    setAlerts((prev) => [override, ...prev].slice(0, 20));
  }, []);

  const retryConnection = useCallback((officerId: string) => {
    setOfficers((prev) =>
      prev.map((o) =>
        o.id === officerId ? { ...o, gpsConnected: true, audioConnected: true, connectionQuality: 3 } : o,
      ),
    );
  }, []);

  const addTranscriptLine = useCallback((line: { officerId: string; text: string; confidence?: number; isUrgent?: boolean; keywords?: string[] }) => {
    const next: TranscriptLine = {
      id: `t${++transcriptCounter}`,
      timestamp: new Date(),
      officerId: line.officerId,
      text: line.text,
      isUrgent: line.isUrgent ?? false,
      confidence: line.confidence ?? 88,
      keywords: line.keywords ?? [],
    };

    setTranscripts((prev) => [...prev, next].slice(-80));
  }, []);

  const applyPythonData = useCallback((data: PythonIncomingData) => {
    if (data.officers?.length) {
      setOfficers((prev) =>
        prev.map((officer) => {
          const update = data.officers?.find((candidate) => candidate.id === officer.id);
          if (!update) return officer;

          const nextPosition = update.position ?? officer.position;
          const nextHeartRate = update.heartRate ?? officer.heartRate;

          return {
            ...officer,
            heartRate: nextHeartRate,
            heartRateHistory: update.heartRate
              ? [...officer.heartRateHistory.slice(-9), nextHeartRate]
              : officer.heartRateHistory,
            position: nextPosition,
            positionHistory: update.position
              ? [...officer.positionHistory.slice(-10), officer.position]
              : officer.positionHistory,
            status: update.status ?? officer.status,
            connectionQuality: update.connectionQuality ?? officer.connectionQuality,
            gpsConnected: update.gpsConnected ?? officer.gpsConnected,
            audioConnected: update.audioConnected ?? officer.audioConnected,
          };
        }),
      );
    }

    if (data.transcripts?.length) {
      const incomingLines: TranscriptLine[] = data.transcripts.map((entry) => ({
        id: `py-t${++transcriptCounter}`,
        timestamp: new Date(),
        officerId: entry.officerId,
        text: entry.text,
        isUrgent: entry.isUrgent ?? false,
        confidence: entry.confidence ?? 80,
        keywords: entry.keywords ?? [],
      }));

      setTranscripts((prev) => [...prev, ...incomingLines].slice(-80));
    }

    if (data.alerts?.length) {
      const incomingAlerts: Alert[] = data.alerts.map((entry) => ({
        id: `py-a${++alertCounter}`,
        timestamp: new Date(),
        type: entry.type,
        description: entry.description,
        confidence: entry.confidence,
        source: entry.source ?? 'unknown',
        status: 'NEW',
        officerId: entry.officerId,
        feedback: null,
      }));

      setAlerts((prev) => [...incomingAlerts, ...prev].slice(0, 20));
    }

    if (data.systemHealth) {
      setSystemHealth((prev) => ({
        ...prev,
        gps: data.systemHealth?.gps ?? prev.gps,
        audio: data.systemHealth?.audio ?? prev.audio,
        aiTranscription: data.systemHealth?.aiTranscription ?? prev.aiTranscription,
      }));
    }
  }, []);

  return {
    incident,
    officers,
    transcripts,
    alerts,
    systemHealth,
    aiAccuracy,
    aiConfidence,
    monitoringMode,
    isActive,
    startIncident,
    endIncident,
    setMonitoringMode,
    acknowledgeAlert,
    resolveAlert,
    feedbackAlert,
    overrideOfficerStatus,
    retryConnection,
    addTranscriptLine,
    setIncident,
    applyPythonData,
  };
}
