import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FeedbackType, OfficerStatus } from '@/types';
import { useDashboardState } from '@/hooks/useDashboardState';
import { usePythonIntegration } from '@/hooks/usePythonIntegration';
import { useHandsfreeDemo } from '@/hooks/useHandsfreeDemo';
import { useAudioDevices } from '@/hooks/useAudioDevices';
import { pickHandsfreeOfficerChannel } from '@/lib/handsfreeComms';
import { TopBar } from '@/components/dashboard/TopBar';
import { TacticalMap } from '@/components/dashboard/TacticalMap';
import { OfficerPanel } from '@/components/dashboard/OfficerPanel';
import { TranscriptionFeed } from '@/components/dashboard/TranscriptionFeed';
import { CommsPanel } from '@/components/dashboard/CommsPanel';
import { AlertsPanel } from '@/components/dashboard/AlertsPanel';
import { IncidentDialog } from '@/components/dashboard/IncidentDialog';
import { DebriefView } from '@/components/dashboard/DebriefView';
import { PanelExpand, ExpandButton } from '@/components/dashboard/PanelExpand';
import { PythonIntegrationPanel } from '@/components/dashboard/PythonIntegrationPanel';
import { IDLookupModal } from '@/components/dashboard/IDLookupModal';
import { CompanionDeviceEntry, DemoConfigMenu } from '@/components/dashboard/DemoConfigMenu';
import { HandsfreeDemoModal } from '@/components/dashboard/HandsfreeDemoModal';
import { TranslatorModal } from '@/components/dashboard/TranslatorModal';
import { CompanionCaptureModal } from '@/components/dashboard/CompanionCaptureModal';
import { useTranslator } from '@/hooks/useTranslator';

type PanelId = 'map' | 'officers' | 'transcription' | 'comms' | 'alerts' | null;

type LatestIdScanPayload = {
  id?: string;
  deviceId?: string | null;
  createdAt?: string;
  imageRef?: string | null;
  photoUrl?: string | null;
  rawText?: string | null;
  rotation?: number | null;
  fullName?: string | null;
  fields?: {
    surname?: string | null;
    givenNames?: string | null;
    dateOfBirth?: string | null;
    nationality?: string | null;
    sex?: string | null;
    dateIssued?: string | null;
    dateExpiry?: string | null;
    issuer?: string | null;
    idReference?: string | null;
    personalNumber?: string | null;
    categories?: string | null;
  };
};

const COMPANION_SESSION_ID = 'active';
const COMPANION_LATEST_ID_SCAN_URL = '/police-api/companion/id-scan/latest';
const COMPANION_SPEAKER_URL = '/police-api/companion/speaker';
const COMPANION_DEVICES_URL = `/police-api/companion/devices?sessionId=${COMPANION_SESSION_ID}`;
const COMPANION_DEVICE_RENAME_URL = '/police-api/companion/devices/rename';
const COMPANION_CAPTURE_REQUEST_URL = '/police-api/companion/capture/request';
const COMPANION_CLEAR_ID_SCAN_URL = `/police-api/companion/id-scan/clear?sessionId=${COMPANION_SESSION_ID}`;
const DEFAULT_CAPTURE_DEVICE_STORAGE_KEY = 'mission-control.default-capture-device.v1';
const OFFICER_ROSTER = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'] as const;
const APARTMENT_ACTIVE_IDS = new Set<string>(['P1', 'P2', 'P3']);

const SYNTHETIC_OFFICER_META: Record<string, { color: string; name: string; position: { x: number; y: number } }> = {
  P4: { color: '#FBBF24', name: 'Johansson', position: { x: 18, y: 86 } },
  P5: { color: '#A78BFA', name: 'Dahl', position: { x: 45, y: 58 } },
  P6: { color: '#22D3EE', name: 'Berg', position: { x: 52, y: 60 } },
  P7: { color: '#F472B6', name: 'Nyström', position: { x: 38, y: 67 } },
  P8: { color: '#F59E0B', name: 'Holm', position: { x: 58, y: 69 } },
};

const Index = () => {
  const state = useDashboardState();
  const applyPythonData = state.applyPythonData;
  const addTranscriptLine = state.addTranscriptLine;
  const python = usePythonIntegration();
  const handsfree = useHandsfreeDemo();
  const translator = useTranslator();
  const audioDevices = useAudioDevices();

  const [dialog, setDialog] = useState<'start' | 'end' | null>(null);
  const [expandedPanel, setExpandedPanel] = useState<PanelId>(null);
  const [showPython, setShowPython] = useState(false);
  const [showIdLookup, setShowIdLookup] = useState(false);
  const [showHandsfree, setShowHandsfree] = useState(false);
  const [showTranslator, setShowTranslator] = useState(false);
  const [showCaptureModal, setShowCaptureModal] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [latestIdScan, setLatestIdScan] = useState<LatestIdScanPayload | null>(null);
  const [currentSpeaker, setCurrentSpeaker] = useState<'OFFICER' | 'SUBJECT'>('SUBJECT');
  const [companionDevices, setCompanionDevices] = useState<CompanionDeviceEntry[]>([]);
  const [companionDevicesRefreshing, setCompanionDevicesRefreshing] = useState(false);
  const [companionDevicesError, setCompanionDevicesError] = useState<string | null>(null);
  const [captureModalDeviceId, setCaptureModalDeviceId] = useState('');
  const [captureModalLatestScan, setCaptureModalLatestScan] = useState<LatestIdScanPayload | null>(null);
  const [captureModalLoadingPreview, setCaptureModalLoadingPreview] = useState(false);
  const [captureModalRequesting, setCaptureModalRequesting] = useState(false);
  const [captureModalWaitingForDeviceId, setCaptureModalWaitingForDeviceId] = useState<string | null>(null);
  const [captureModalError, setCaptureModalError] = useState<string | null>(null);
  const [defaultCaptureDeviceId, setDefaultCaptureDeviceId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(DEFAULT_CAPTURE_DEVICE_STORAGE_KEY) || '';
  });

  const [activeChannel, setActiveChannel] = useState<string | null>(null);
  const [manualTransmitting, setManualTransmitting] = useState(false);
  const [mutedChannels, setMutedChannels] = useState<Set<string>>(new Set());
  const [inputDeviceId, setInputDeviceId] = useState('');
  const [outputDeviceId, setOutputDeviceId] = useState('');
  const [playbackDelayMs, setPlaybackDelayMs] = useState(500);
  const [translatorDeviceId, setTranslatorDeviceId] = useState('');
  const [mapMode, setMapMode] = useState<'apartment' | 'city'>('apartment');

  const scenarioOfficers = useMemo(() => {
    const baseById = new Map(state.officers.map((officer) => [officer.id, officer]));

    const ensureOfficer = (id: string) => {
      const existing = baseById.get(id);
      if (existing) return existing;

      const fallback = state.officers[0];
      const meta = SYNTHETIC_OFFICER_META[id] ?? {
        color: '#94A3B8',
        name: `Unit ${id}`,
        position: { x: 50, y: 50 },
      };

      return {
        id,
        callsign: id,
        name: meta.name,
        status: 'STANDBY' as OfficerStatus,
        heartRate: fallback?.heartRate ?? 82,
        heartRateHistory: fallback?.heartRateHistory?.slice(-10) ?? [82, 83, 82, 84, 83, 82, 84, 83, 82, 83],
        connectionQuality: 4,
        position: meta.position,
        positionHistory: [meta.position],
        color: meta.color,
        gpsConnected: true,
        audioConnected: true,
      };
    };

    const activeIds =
      mapMode === 'apartment' ? APARTMENT_ACTIVE_IDS : new Set<string>(OFFICER_ROSTER);

    return OFFICER_ROSTER.map(ensureOfficer).map((officer) => ({
      ...officer,
      status: activeIds.has(officer.id) ? ('IN_FIELD' as OfficerStatus) : ('STANDBY' as OfficerStatus),
    }));
  }, [mapMode, state.officers]);

  const activeOfficerIds = useMemo(
    () => new Set<string>(scenarioOfficers.filter((officer) => officer.status === 'IN_FIELD').map((officer) => officer.id)),
    [scenarioOfficers],
  );

  const activeOfficers = useMemo(
    () => scenarioOfficers.filter((officer) => activeOfficerIds.has(officer.id)),
    [scenarioOfficers, activeOfficerIds],
  );

  const transmitting = manualTransmitting || handsfree.transmitting;
  const setHandsfreeOutputDevice = handsfree.setOutputDevice;
  const previousHandsfreeState = useRef(handsfree.status.state);
  const lastHandledHandsfreeSummaryIdRef = useRef(0);
  const companionEventSourceRef = useRef<EventSource | null>(null);

  const syncCompanionSpeaker = useCallback(async (speaker: 'OFFICER' | 'SUBJECT') => {
    try {
      const response = await fetch(COMPANION_SPEAKER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: COMPANION_SESSION_ID, speaker }),
      });

      if (!response.ok) {
        throw new Error(`Speaker sync failed (${response.status})`);
      }

      setCurrentSpeaker(speaker);
    } catch (error) {
      console.error('Failed syncing companion speaker label', error);
    }
  }, []);

  const loadCompanionDevices = useCallback(async () => {
    setCompanionDevicesRefreshing(true);
    try {
      const response = await fetch(COMPANION_DEVICES_URL, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`Companion devices fetch failed (${response.status})`);
      }
      const payload = (await response.json()) as { devices?: CompanionDeviceEntry[] };
      const devices = Array.isArray(payload.devices) ? payload.devices : [];
      setCompanionDevices(devices);
      setCompanionDevicesError(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed loading companion devices';
      setCompanionDevicesError(message);
      console.error('Failed loading companion devices', error);
    } finally {
      setCompanionDevicesRefreshing(false);
    }
  }, []);

  const renameCompanionDevice = useCallback(async (deviceId: string, nickname: string) => {
    const response = await fetch(COMPANION_DEVICE_RENAME_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: COMPANION_SESSION_ID,
        deviceId,
        nickname,
      }),
    });
    if (!response.ok) {
      throw new Error(await response.text());
    }
    await loadCompanionDevices();
  }, [loadCompanionDevices]);

  const loadLatestCompanionIdScan = useCallback(async (options?: { openIdLookup?: boolean; deviceId?: string; forCaptureModal?: boolean }) => {
    const params = new URLSearchParams({ sessionId: COMPANION_SESSION_ID });
    if (options?.deviceId) {
      params.set('deviceId', options.deviceId);
    }
    try {
      const response = await fetch(`${COMPANION_LATEST_ID_SCAN_URL}?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`Latest ID scan fetch failed (${response.status})`);
      }

      const payload = (await response.json()) as LatestIdScanPayload | { latest?: LatestIdScanPayload | null };
      const latest = 'latest' in payload ? (payload.latest ?? null) : payload;
      if (options?.forCaptureModal) {
        setCaptureModalLatestScan(latest);
      } else {
        setLatestIdScan(latest);
      }
    } catch (error) {
      console.error('Failed loading latest ID scan for Mission Control prefill', error);
    } finally {
      if (options?.forCaptureModal) {
        setCaptureModalLoadingPreview(false);
      }
      if (options?.openIdLookup) {
        setShowIdLookup(true);
      }
    }
  }, []);

  const loadCaptureModalPreview = useCallback(async (deviceId: string) => {
    setCaptureModalLoadingPreview(true);
    await loadLatestCompanionIdScan({ deviceId, forCaptureModal: true });
  }, [loadLatestCompanionIdScan]);

  useEffect(() => {
    const source = new EventSource(`/police-api/companion/stream?sessionId=${COMPANION_SESSION_ID}`);
    companionEventSourceRef.current = source;

    source.addEventListener('idscan:result', (event) => {
      const payload = JSON.parse((event as MessageEvent).data) as LatestIdScanPayload;
      setLatestIdScan(payload);
      const eventDeviceId = typeof payload.deviceId === 'string' ? payload.deviceId : '';

      if (!captureModalDeviceId || captureModalDeviceId === eventDeviceId) {
        setCaptureModalLatestScan(payload);
      }

      if (captureModalWaitingForDeviceId === null || captureModalWaitingForDeviceId === eventDeviceId) {
        setCaptureModalWaitingForDeviceId('');
      }
    });

    source.addEventListener('idscan:cleared', () => {
      setLatestIdScan(null);
      setCaptureModalLatestScan(null);
      setCaptureModalWaitingForDeviceId('');
    });

    source.onerror = () => {
      console.warn('Mission Control companion stream disconnected');
      source.close();
      if (companionEventSourceRef.current === source) {
        companionEventSourceRef.current = null;
      }
    };

    return () => {
      source.close();
      if (companionEventSourceRef.current === source) {
        companionEventSourceRef.current = null;
      }
    };
  }, [captureModalDeviceId, captureModalWaitingForDeviceId]);

  useEffect(() => {
    void loadCompanionDevices();
  }, [loadCompanionDevices]);

  useEffect(() => {
    if (!showConfig) return;
    void loadCompanionDevices();
    const timer = window.setInterval(() => {
      void loadCompanionDevices();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadCompanionDevices, showConfig]);

  useEffect(() => {
    if (!showCaptureModal) return;
    setCaptureModalError(null);
    if (!captureModalDeviceId) {
      setCaptureModalLatestScan(null);
      setCaptureModalLoadingPreview(false);
      return;
    }
    void loadCaptureModalPreview(captureModalDeviceId);
  }, [captureModalDeviceId, loadCaptureModalPreview, showCaptureModal]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(DEFAULT_CAPTURE_DEVICE_STORAGE_KEY, defaultCaptureDeviceId);
  }, [defaultCaptureDeviceId]);

  useEffect(() => {
    if (!defaultCaptureDeviceId) return;
    if (!companionDevices.some((device) => device.deviceId === defaultCaptureDeviceId && device.connected)) {
      setDefaultCaptureDeviceId('');
    }
  }, [companionDevices, defaultCaptureDeviceId]);

  useEffect(() => {
    if (!captureModalDeviceId) return;
    if (!companionDevices.some((device) => device.deviceId === captureModalDeviceId && device.connected)) {
      setCaptureModalDeviceId('');
    }
  }, [captureModalDeviceId, companionDevices]);

  useEffect(() => {
    if (inputDeviceId && !audioDevices.inputs.some((device) => device.id === inputDeviceId)) {
      setInputDeviceId('');
    }
  }, [audioDevices.inputs, inputDeviceId]);

  useEffect(() => {
    if (outputDeviceId && !audioDevices.outputs.some((device) => device.id === outputDeviceId)) {
      setOutputDeviceId('');
    }
  }, [audioDevices.outputs, outputDeviceId]);

  useEffect(() => {
    setHandsfreeOutputDevice(outputDeviceId || undefined);
  }, [outputDeviceId, setHandsfreeOutputDevice]);

  useEffect(() => {
    return python.onData((data) => {
      applyPythonData(data);
    });
  }, [python, applyPythonData]);

  useEffect(() => {
    const becameTriggered =
      (handsfree.status.state === 'triggered' || handsfree.status.state === 'transmitting') &&
      !(previousHandsfreeState.current === 'triggered' || previousHandsfreeState.current === 'transmitting');

    if (becameTriggered) {
      const autoChannel = pickHandsfreeOfficerChannel(activeOfficers);
      if (autoChannel) {
        setActiveChannel(autoChannel);
      }
    }

    previousHandsfreeState.current = handsfree.status.state;
  }, [handsfree.status.state, activeOfficers]);

  useEffect(() => {
    void syncCompanionSpeaker('SUBJECT');
  }, [syncCompanionSpeaker, translator]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.shiftKey) return;
      if (event.repeat) return;

      // Use event.code so this works reliably across keyboard layouts.
      // Intentionally allow this even when focus is inside an input (demo hotkeys).
      if (event.code === 'KeyO') {
        event.preventDefault();
        translator.setCurrentRole('OFFICER');
        void syncCompanionSpeaker('OFFICER');
      }

      if (event.code === 'KeyS') {
        event.preventDefault();
        translator.setCurrentRole('SUSPECT');
        void syncCompanionSpeaker('SUBJECT');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [syncCompanionSpeaker]);

  useEffect(() => {
    if (!handsfree.completedSummary) return;
    if (handsfree.completedSummary.id <= lastHandledHandsfreeSummaryIdRef.current) return;

    lastHandledHandsfreeSummaryIdRef.current = handsfree.completedSummary.id;
    addTranscriptLine({
      officerId: 'Handsfree',
      text: handsfree.completedSummary.text,
      confidence: 90,
      isUrgent: false,
      keywords: ['handsfree', 'p22'],
    });
  }, [addTranscriptLine, handsfree.completedSummary]);

  const handleOverrideWithPython = (officerId: string, newStatus: OfficerStatus) => {
    state.overrideOfficerStatus(officerId, newStatus);
    if (python.status === 'connected') {
      python.sendCommand({
        type: 'status_override',
        payload: { officerId, newStatus },
        timestamp: new Date().toISOString(),
      });
    }
  };

  const handleAlertFeedbackWithPython = (alertId: string, feedback: FeedbackType) => {
    state.feedbackAlert(alertId, feedback);
    if (python.status === 'connected') {
      python.sendCommand({
        type: 'alert_feedback',
        payload: { alertId, feedback },
        timestamp: new Date().toISOString(),
      });
    }
  };

  const handleEndIncident = () => setDialog('end');

  const handleRequestIdCapture = useCallback(async () => {
    if (!captureModalDeviceId) {
      setCaptureModalError('Select a connected device first.');
      return;
    }

    setCaptureModalRequesting(true);
    setCaptureModalError(null);
    try {
      const response = await fetch(COMPANION_CAPTURE_REQUEST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: COMPANION_SESSION_ID,
          kind: 'id_scan',
          deviceId: captureModalDeviceId,
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || 'Capture request failed');
      }
      setCaptureModalWaitingForDeviceId(captureModalDeviceId);
      await loadCaptureModalPreview(captureModalDeviceId);
    } catch (error) {
      console.error('Failed requesting companion ID capture', error);
      const message = error instanceof Error ? error.message : 'Failed to request companion ID capture.';
      setCaptureModalError(message);
    } finally {
      setCaptureModalRequesting(false);
    }
  }, [captureModalDeviceId, loadCaptureModalPreview]);

  const handleClearLatestCapture = useCallback(async () => {
    setCaptureModalError(null);
    try {
      const response = await fetch(COMPANION_CLEAR_ID_SCAN_URL, { method: 'POST' });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || 'Clear latest failed');
      }
      setLatestIdScan(null);
      setCaptureModalLatestScan(null);
      setCaptureModalWaitingForDeviceId('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Clear latest failed';
      setCaptureModalError(message);
    }
  }, []);

  if (state.incident.status === 'RESOLVED') {
    return (
      <div className="h-screen flex flex-col bg-background">
        <TopBar
          incident={state.incident}
          systemHealth={state.systemHealth}
          aiConfidence={state.aiConfidence}
          monitoringMode={state.monitoringMode}
          onToggleMode={state.setMonitoringMode}
          onStartIncident={state.startIncident}
          onEndIncident={handleEndIncident}
          onOpenIdLookup={() => setShowIdLookup(true)}
          onRequestIdCapture={() => setShowCaptureModal(true)}
          onOpenHandsfree={() => setShowHandsfree(true)}
          onOpenTranslator={() => setShowTranslator(true)}
          translatorAlertCount={translator.foreignAlertCount}
          currentSpeaker={currentSpeaker}
          onOpenConfig={() => setShowConfig(true)}
          pythonStatus={python.status}
          onOpenPython={() => setShowPython(true)}
        />
        <DebriefView
          incident={state.incident}
          aiAccuracy={state.aiAccuracy}
          alertCount={state.alerts.length}
          transcriptCount={state.transcripts.length}
          onNewIncident={state.startIncident}
        />

        <IDLookupModal
          open={showIdLookup}
          onOpenChange={setShowIdLookup}
          prefillScan={latestIdScan}
          onLoadLatestCompanionScan={() => loadLatestCompanionIdScan({ openIdLookup: true })}
        />
        <CompanionCaptureModal
          open={showCaptureModal}
          onOpenChange={setShowCaptureModal}
          devices={companionDevices}
          selectedDeviceId={captureModalDeviceId}
          waiting={captureModalWaitingForDeviceId !== null && captureModalWaitingForDeviceId !== ''}
          requesting={captureModalRequesting}
          loadingPreview={captureModalLoadingPreview}
          latestScan={captureModalLatestScan}
          error={captureModalError}
          onSelectDevice={setCaptureModalDeviceId}
          onRequestCapture={() => {
            void handleRequestIdCapture();
          }}
          onClearLatest={() => {
            void handleClearLatestCapture();
          }}
        />
        <HandsfreeDemoModal
          open={showHandsfree}
          onOpenChange={setShowHandsfree}
          status={handsfree.status}
          serverOnline={handsfree.serverOnline}
          serverError={handsfree.serverError}
          captureError={handsfree.captureError}
          captureActive={handsfree.captureActive}
          speechRecognitionSupported={handsfree.speechRecognitionSupported}
          speechRecognitionState={handsfree.speechRecognitionState}
          speechRecognitionError={handsfree.speechRecognitionError}
          lastHeardTranscript={handsfree.lastHeardTranscript}
          debugLog={handsfree.debugLog}
          sttDebug={handsfree.sttDebug}
          playbackState={handsfree.playbackState}
          playbackError={handsfree.playbackError}
          playbackReady={handsfree.playbackReady}
          config={handsfree.config}
          configSaving={handsfree.configSaving}
          configError={handsfree.configError}
          isActive={state.isActive}
          inputs={audioDevices.inputs}
          outputs={audioDevices.outputs}
          selectedInputId={inputDeviceId}
          selectedOutputId={outputDeviceId}
          permissionState={audioDevices.permissionState}
          secureContext={audioDevices.secureContext}
          devicesError={audioDevices.error}
          refreshingDevices={audioDevices.requestInFlight}
          onSelectInput={setInputDeviceId}
          onSelectOutput={setOutputDeviceId}
          onRefreshDevices={() => {
            void audioDevices.refreshDevices();
          }}
          onStart={() => {
            void handsfree.start({ inputDeviceId: inputDeviceId || undefined, outputDeviceId: outputDeviceId || undefined });
          }}
          onStop={() => {
            void handsfree.stop();
          }}
          onPlayRecording={() => {
            void handsfree.playRecording();
          }}
          onSaveConfig={(config) => {
            void handsfree.saveConfig(config);
          }}
        />
        <TranslatorModal
          open={showTranslator}
          onOpenChange={setShowTranslator}
          devices={translator.devices}
          status={translator.status}
          segments={translator.segments}
          latestSession={translator.latestSession}
          speechSupported={translator.speechSupported}
          loading={translator.loading}
          error={translator.error}
          selectedDeviceId={translatorDeviceId}
          captureActive={translator.captureActive}
          captureStartedAt={translator.captureStartedAt}
          captureDebug={translator.captureDebug}
          mode={translator.mode}
          onModeChange={translator.setMode}
          advancedSettings={translator.advancedSettings}
          onAdvancedSettingsChange={translator.setAdvancedSettings}
          currentRole={translator.currentRole}
          onRoleChange={(role) => {
            translator.setCurrentRole(role);
            void syncCompanionSpeaker(role === 'OFFICER' ? 'OFFICER' : 'SUBJECT');
          }}
          onSelectDevice={setTranslatorDeviceId}
          onRefreshDevices={() => {
            void translator.refreshDevices();
          }}
          onLoadLatestSession={() => {
            void translator.loadLatestSession();
          }}
          onDeleteLatestSession={() => {
            void translator.deleteLatestSession();
          }}
          onStart={() => {
            void translator.start(translator.mode, translatorDeviceId || undefined);
          }}
          onStop={() => {
            void translator.stop(translator.mode);
          }}
          onStartAudioCapture={() => {
            void translator.startAudioCapture(translatorDeviceId || undefined);
          }}
          onStopAudioCapture={() => {
            void translator.stopAudioCapture();
          }}
          onSubmitManualSegment={(text) => {
            void translator.submitManualSegment(text);
          }}
        />
        <DemoConfigMenu
          open={showConfig}
          onOpenChange={setShowConfig}
          inputs={audioDevices.inputs}
          outputs={audioDevices.outputs}
          selectedInputId={inputDeviceId}
          selectedOutputId={outputDeviceId}
          permissionState={audioDevices.permissionState}
          secureContext={audioDevices.secureContext}
          devicesError={audioDevices.error}
          refreshingDevices={audioDevices.requestInFlight}
          companionDevices={companionDevices}
          companionDevicesRefreshing={companionDevicesRefreshing}
          companionDevicesError={companionDevicesError}
          defaultCaptureDeviceId={defaultCaptureDeviceId}
          playbackDelayMs={playbackDelayMs}
          mapMode={mapMode}
          onSelectInput={setInputDeviceId}
          onSelectOutput={setOutputDeviceId}
          onDefaultCaptureDeviceChange={setDefaultCaptureDeviceId}
          onRenameCompanionDevice={renameCompanionDevice}
          onRefreshCompanionDevices={() => {
            void loadCompanionDevices();
          }}
          onPlaybackDelayChange={setPlaybackDelayMs}
          onMapModeChange={setMapMode}
          onRefreshDevices={() => {
            void audioDevices.refreshDevices();
          }}
        />

        {showPython && (
          <PythonIntegrationPanel
            config={python.config}
            status={python.status}
            serverInfo={python.serverInfo}
            lastError={python.lastError}
            commandLog={python.commandLog}
            onUpdateConfig={python.updateConfig}
            onReconnect={python.reconnect}
            onClose={() => setShowPython(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      <TopBar
        incident={state.incident}
        systemHealth={state.systemHealth}
        aiConfidence={state.aiConfidence}
        monitoringMode={state.monitoringMode}
        onToggleMode={state.setMonitoringMode}
        onStartIncident={state.startIncident}
        onEndIncident={handleEndIncident}
        onOpenIdLookup={() => setShowIdLookup(true)}
        onRequestIdCapture={() => setShowCaptureModal(true)}
        onOpenHandsfree={() => setShowHandsfree(true)}
        onOpenTranslator={() => setShowTranslator(true)}
        translatorAlertCount={translator.foreignAlertCount}
        currentSpeaker={currentSpeaker}
        onOpenConfig={() => setShowConfig(true)}
        pythonStatus={python.status}
        onOpenPython={() => setShowPython(true)}
      />

      <div className="flex-1 min-h-0 p-2">
        <div className="grid h-full min-h-0 grid-cols-1 gap-2 md:grid-rows-[minmax(0,1fr)_300px]">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(220px,280px)_minmax(0,1fr)_minmax(220px,280px)] gap-2 min-h-0 min-w-0">
            <PanelWrapper onExpand={() => setExpandedPanel('officers')}>
              <OfficerPanel
                officers={scenarioOfficers}
                mapMode={mapMode}
                isActive={state.isActive}
                onOverrideStatus={handleOverrideWithPython}
                onRetryConnection={state.retryConnection}
              />
            </PanelWrapper>

            <div className="relative h-full min-w-0 min-h-[280px] md:min-h-0">
              <TacticalMap
                officers={scenarioOfficers}
                activeOfficerIds={activeOfficerIds}
                isActive={state.isActive}
                transmitting={transmitting}
                activeChannel={activeChannel}
                preferredMode={mapMode}
                onModeChange={setMapMode}
                onRequestExpand={() => setExpandedPanel('map')}
              />
            </div>

            <PanelWrapper onExpand={() => setExpandedPanel('transcription')}>
              <TranscriptionFeed transcripts={state.transcripts} isActive={state.isActive} />
            </PanelWrapper>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 min-h-0">
            <div className="h-[300px] md:h-full min-h-0 min-w-0">
              <PanelWrapper onExpand={() => setExpandedPanel('comms')}>
                <CommsPanel
                  officers={scenarioOfficers}
                  isActive={state.isActive}
                  activeChannel={activeChannel}
                  transmitting={transmitting}
                  mutedChannels={mutedChannels}
                  inputDeviceId={inputDeviceId}
                  outputDeviceId={outputDeviceId}
                  playbackDelayMs={playbackDelayMs}
                  onActiveChannelChange={setActiveChannel}
                  onTransmittingChange={setManualTransmitting}
                  onMutedChannelsChange={setMutedChannels}
                  onOpenConfig={() => setShowConfig(true)}
                />
              </PanelWrapper>
            </div>

            <div className="h-[300px] md:h-full min-h-0 min-w-0">
              <PanelWrapper onExpand={() => setExpandedPanel('alerts')}>
                <AlertsPanel
                  alerts={state.alerts}
                  isActive={state.isActive}
                  onAcknowledge={state.acknowledgeAlert}
                  onResolve={state.resolveAlert}
                  onFeedback={handleAlertFeedbackWithPython}
                />
              </PanelWrapper>
            </div>
          </div>
        </div>
      </div>

      <PanelExpand open={expandedPanel === 'map'} onClose={() => setExpandedPanel(null)} title="TACTICAL MAP">
        <TacticalMap
          officers={scenarioOfficers}
          activeOfficerIds={activeOfficerIds}
          isActive={state.isActive}
          transmitting={transmitting}
          activeChannel={activeChannel}
          preferredMode={mapMode}
          onModeChange={setMapMode}
        />
      </PanelExpand>
      <PanelExpand open={expandedPanel === 'officers'} onClose={() => setExpandedPanel(null)} title="OFFICERS">
        <OfficerPanel
          officers={scenarioOfficers}
          mapMode={mapMode}
          isActive={state.isActive}
          onOverrideStatus={handleOverrideWithPython}
          onRetryConnection={state.retryConnection}
        />
      </PanelExpand>
      <PanelExpand open={expandedPanel === 'transcription'} onClose={() => setExpandedPanel(null)} title="LIVE TRANSCRIPTION">
        <TranscriptionFeed transcripts={state.transcripts} isActive={state.isActive} />
      </PanelExpand>
      <PanelExpand open={expandedPanel === 'comms'} onClose={() => setExpandedPanel(null)} title="COMMUNICATIONS">
        <CommsPanel
          officers={scenarioOfficers}
          isActive={state.isActive}
          activeChannel={activeChannel}
          transmitting={transmitting}
          mutedChannels={mutedChannels}
          inputDeviceId={inputDeviceId}
          outputDeviceId={outputDeviceId}
          playbackDelayMs={playbackDelayMs}
          onActiveChannelChange={setActiveChannel}
          onTransmittingChange={setManualTransmitting}
          onMutedChannelsChange={setMutedChannels}
          onOpenConfig={() => setShowConfig(true)}
        />
      </PanelExpand>
      <PanelExpand open={expandedPanel === 'alerts'} onClose={() => setExpandedPanel(null)} title="ALERTS & THREATS">
        <AlertsPanel
          alerts={state.alerts}
          isActive={state.isActive}
          onAcknowledge={state.acknowledgeAlert}
          onResolve={state.resolveAlert}
          onFeedback={handleAlertFeedbackWithPython}
        />
      </PanelExpand>

      <IDLookupModal
        open={showIdLookup}
        onOpenChange={setShowIdLookup}
        prefillScan={latestIdScan}
        onLoadLatestCompanionScan={() => loadLatestCompanionIdScan({ openIdLookup: true })}
      />
      <CompanionCaptureModal
        open={showCaptureModal}
        onOpenChange={setShowCaptureModal}
        devices={companionDevices}
        devicesRefreshing={companionDevicesRefreshing}
        selectedDeviceId={captureModalDeviceId}
        waiting={captureModalWaitingForDeviceId !== null && captureModalWaitingForDeviceId !== ''}
        requesting={captureModalRequesting}
        loadingPreview={captureModalLoadingPreview}
        latestScan={captureModalLatestScan}
        error={captureModalError}
        onSelectDevice={setCaptureModalDeviceId}
        onRefreshDevices={() => {
          void loadCompanionDevices();
        }}
        onRequestCapture={() => {
          void handleRequestIdCapture();
        }}
        onClearLatest={() => {
          void handleClearLatestCapture();
        }}
      />
      <HandsfreeDemoModal
        open={showHandsfree}
        onOpenChange={setShowHandsfree}
        status={handsfree.status}
        serverOnline={handsfree.serverOnline}
        serverError={handsfree.serverError}
        captureError={handsfree.captureError}
        captureActive={handsfree.captureActive}
        speechRecognitionSupported={handsfree.speechRecognitionSupported}
        speechRecognitionState={handsfree.speechRecognitionState}
        speechRecognitionError={handsfree.speechRecognitionError}
        lastHeardTranscript={handsfree.lastHeardTranscript}
        debugLog={handsfree.debugLog}
        sttDebug={handsfree.sttDebug}
        playbackState={handsfree.playbackState}
        playbackError={handsfree.playbackError}
        playbackReady={handsfree.playbackReady}
        config={handsfree.config}
        configSaving={handsfree.configSaving}
        configError={handsfree.configError}
        isActive={state.isActive}
        inputs={audioDevices.inputs}
        outputs={audioDevices.outputs}
        selectedInputId={inputDeviceId}
        selectedOutputId={outputDeviceId}
        permissionState={audioDevices.permissionState}
        secureContext={audioDevices.secureContext}
        devicesError={audioDevices.error}
        refreshingDevices={audioDevices.requestInFlight}
        onSelectInput={setInputDeviceId}
        onSelectOutput={setOutputDeviceId}
        onRefreshDevices={() => {
          void audioDevices.refreshDevices();
        }}
        onStart={() => {
          void handsfree.start({ inputDeviceId: inputDeviceId || undefined, outputDeviceId: outputDeviceId || undefined });
        }}
        onStop={() => {
          void handsfree.stop();
        }}
        onPlayRecording={() => {
          void handsfree.playRecording();
        }}
        onSaveConfig={(config) => {
          void handsfree.saveConfig(config);
        }}
      />
      <TranslatorModal
        open={showTranslator}
        onOpenChange={setShowTranslator}
        devices={translator.devices}
        status={translator.status}
        segments={translator.segments}
        latestSession={translator.latestSession}
        speechSupported={translator.speechSupported}
        loading={translator.loading}
        error={translator.error}
        selectedDeviceId={translatorDeviceId}
        captureActive={translator.captureActive}
        captureStartedAt={translator.captureStartedAt}
        captureDebug={translator.captureDebug}
        mode={translator.mode}
        onModeChange={translator.setMode}
        advancedSettings={translator.advancedSettings}
        onAdvancedSettingsChange={translator.setAdvancedSettings}
        currentRole={translator.currentRole}
        onRoleChange={(role) => {
          translator.setCurrentRole(role);
          void syncCompanionSpeaker(role === 'OFFICER' ? 'OFFICER' : 'SUBJECT');
        }}
        onSelectDevice={setTranslatorDeviceId}
        onRefreshDevices={() => {
          void translator.refreshDevices();
        }}
        onLoadLatestSession={() => {
          void translator.loadLatestSession();
        }}
        onDeleteLatestSession={() => {
          void translator.deleteLatestSession();
        }}
        onStart={() => {
          void translator.start(translator.mode, translatorDeviceId || undefined);
        }}
        onStop={() => {
          void translator.stop(translator.mode);
        }}
        onStartAudioCapture={() => {
          void translator.startAudioCapture(translatorDeviceId || undefined);
        }}
        onStopAudioCapture={() => {
          void translator.stopAudioCapture();
        }}
        onSubmitManualSegment={(text) => {
          void translator.submitManualSegment(text);
        }}
      />
      <DemoConfigMenu
        open={showConfig}
        onOpenChange={setShowConfig}
        inputs={audioDevices.inputs}
        outputs={audioDevices.outputs}
        selectedInputId={inputDeviceId}
        selectedOutputId={outputDeviceId}
        permissionState={audioDevices.permissionState}
        secureContext={audioDevices.secureContext}
        devicesError={audioDevices.error}
        refreshingDevices={audioDevices.requestInFlight}
        companionDevices={companionDevices}
        companionDevicesRefreshing={companionDevicesRefreshing}
        companionDevicesError={companionDevicesError}
        defaultCaptureDeviceId={defaultCaptureDeviceId}
        playbackDelayMs={playbackDelayMs}
        mapMode={mapMode}
        onSelectInput={setInputDeviceId}
        onSelectOutput={setOutputDeviceId}
        onDefaultCaptureDeviceChange={setDefaultCaptureDeviceId}
        onRenameCompanionDevice={renameCompanionDevice}
        onRefreshCompanionDevices={() => {
          void loadCompanionDevices();
        }}
        onPlaybackDelayChange={setPlaybackDelayMs}
        onMapModeChange={setMapMode}
        onRefreshDevices={() => {
          void audioDevices.refreshDevices();
        }}
      />

      {showPython && (
        <PythonIntegrationPanel
          config={python.config}
          status={python.status}
          serverInfo={python.serverInfo}
          lastError={python.lastError}
          commandLog={python.commandLog}
          onUpdateConfig={python.updateConfig}
          onReconnect={python.reconnect}
          onClose={() => setShowPython(false)}
        />
      )}

      <IncidentDialog
        incident={state.incident}
        open={dialog !== null}
        onClose={() => setDialog(null)}
        onConfirm={dialog === 'start' ? state.startIncident : state.endIncident}
        type={dialog || 'start'}
      />
    </div>
  );
};

function PanelWrapper({ children, onExpand }: { children: ReactNode; onExpand: () => void }) {
  return (
    <div className="relative h-full min-h-0 min-w-0 group/panel">
      {children}
      <div className="absolute top-2 right-2 opacity-0 group-hover/panel:opacity-100 transition-opacity z-20">
        <ExpandButton onClick={onExpand} />
      </div>
    </div>
  );
}

export default Index;
