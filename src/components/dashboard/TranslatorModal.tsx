import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import type { TranslatorAdvancedSettings, TranslatorDevice, TranslatorMode, TranslatorSegment, TranslatorSession, TranslatorSpeakerRole, TranslatorStatus } from '@/hooks/useTranslator';

interface SttStatusPayload {
  stt_provider?: string;
  provider?: string;
  auth_mode: string;
  project_id: string | null;
  project_id_present?: boolean;
  credentials_source: string | null;
  last_stt_error?: { code?: string; message?: string } | null;
  last_error?: { code?: string; message?: string } | null;
  ok: boolean;
  message: string;
}

interface TranslatorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  devices: TranslatorDevice[];
  status: TranslatorStatus;
  segments: TranslatorSegment[];
  latestSession: TranslatorSession | null;
  speechSupported: boolean;
  loading: boolean;
  error: string | null;
  selectedDeviceId: string;
  captureActive: boolean;
  captureStartedAt: number | null;
  captureDebug: { lastTranscript: string; lastChunkBytes: number; lastChunkMs: number };
  onSelectDevice: (value: string) => void;
  onRefreshDevices: () => void;
  onLoadLatestSession: () => void;
  onDeleteLatestSession: () => void;
  onStart: () => void;
  onStop: () => void;
  onStartAudioCapture: () => void;
  onStopAudioCapture: () => void;
  onSubmitManualSegment: (text: string) => void;
  mode: TranslatorMode;
  onModeChange: (mode: TranslatorMode) => void;
  advancedSettings: TranslatorAdvancedSettings;
  onAdvancedSettingsChange: (settings: TranslatorAdvancedSettings) => void;
  currentRole: TranslatorSpeakerRole;
  onRoleChange: (role: TranslatorSpeakerRole) => void;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function TranslatorModal({
  open,
  onOpenChange,
  devices,
  status,
  segments,
  latestSession,
  speechSupported,
  loading,
  error,
  selectedDeviceId,
  captureActive,
  captureStartedAt,
  captureDebug,
  onSelectDevice,
  onRefreshDevices,
  onLoadLatestSession,
  onDeleteLatestSession,
  onStart,
  onStop,
  onStartAudioCapture,
  onStopAudioCapture,
  onSubmitManualSegment,
  mode,
  onModeChange,
  advancedSettings,
  onAdvancedSettingsChange,
  currentRole,
  onRoleChange,
}: TranslatorModalProps) {
  const [manualSegment, setManualSegment] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
  const [sttStatus, setSttStatus] = useState<SttStatusPayload | null>(null);
  const [sttLoading, setSttLoading] = useState(false);
  const [sttEndpointMissing, setSttEndpointMissing] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!captureActive) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [captureActive]);

  useEffect(() => {
    if (!open) return;
    setSttLoading(true);
    setSttEndpointMissing(false);
    fetch('/police-api/stt/status')
      .then(async (response) => {
        if (response.status === 404) {
          setSttEndpointMissing(true);
          setSttStatus(null);
          return;
        }
        if (!response.ok) throw new Error('Failed loading STT status');
        const payload = (await response.json()) as SttStatusPayload;
        setSttStatus(payload);
      })
      .catch(() => {
        setSttEndpointMissing(false);
        setSttStatus({
          provider: "google_speech_v2",
          auth_mode: "adc",
          project_id: null,
          credentials_source: null,
          last_stt_error: { code: "status_fetch_failed", message: "Could not fetch STT status from API." },
          ok: false,
          message: "Could not fetch STT status from API.",
        });
      })
      .finally(() => setSttLoading(false));
  }, [open]);

  const recordingTimer = useMemo(() => {
    if (!captureActive || !captureStartedAt) return '00:00';
    return formatDuration(nowMs - captureStartedAt);
  }, [captureActive, captureStartedAt, nowMs]);

  const updateNumberSetting = (key: keyof TranslatorAdvancedSettings, value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    onAdvancedSettingsChange({ ...advancedSettings, [key]: parsed });
  };

  const handleFeedScroll = () => {
    const container = feedRef.current;
    if (!container) return;
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    setAutoScrollEnabled(distanceFromBottom < 24);
  };

  useEffect(() => {
    if (!autoScrollEnabled) return;
    const container = feedRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [segments, latestSession, autoScrollEnabled]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl bg-card border-border text-foreground max-h-[90vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle className="text-sm tracking-wider uppercase text-muted-foreground">Translator</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Demo mode records until STOP and returns one clean transcript + translation. Live mode keeps advanced realtime tuning.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 min-h-0">
          <div className="space-y-3 rounded border border-border bg-secondary/30 p-3 text-xs overflow-y-auto max-h-[75vh]">
            <div className="font-semibold">Capture Controls</div>
            <label className="block">Mode
              <select
                className="mt-1 w-full rounded border border-border bg-background px-2 py-1.5"
                value={mode}
                onChange={(event) => onModeChange(event.target.value === 'live' ? 'live' : 'demo')}
              >
                <option value="demo">Demo (Clean)</option>
                <option value="live">Live (Advanced)</option>
              </select>
            </label>
            <select
              className="w-full rounded border border-border bg-background px-2 py-1.5"
              value={selectedDeviceId}
              onChange={(event) => onSelectDevice(event.target.value)}
            >
              <option value="">Default microphone</option>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>{device.name}</option>
              ))}
            </select>


            <div className="space-y-2 rounded border border-border bg-background/60 p-2">
              <div className="font-semibold">Speaker role</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={`rounded border px-3 py-3 text-sm font-bold tracking-wide ${currentRole === 'OFFICER' ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200' : 'border-border hover:bg-background'}`}
                  onClick={() => onRoleChange('OFFICER')}
                >
                  OFFICER
                </button>
                <button
                  type="button"
                  className={`rounded border px-3 py-3 text-sm font-bold tracking-wide ${currentRole === 'SUSPECT' ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-border hover:bg-background'}`}
                  onClick={() => onRoleChange('SUSPECT')}
                >
                  SUSPECT
                </button>
              </div>
              <div className="text-[11px] text-muted-foreground">Current role: <span className="text-foreground font-semibold">{currentRole}</span></div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="rounded border border-border px-2 py-1.5 hover:bg-background" onClick={onRefreshDevices}>
                Refresh devices
              </button>
              {!status.running ? (
                <button type="button" className="rounded border border-emerald-500/50 bg-emerald-500/10 px-2 py-1.5" onClick={onStart}>
                  Start Translator
                </button>
              ) : (
                <button type="button" className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1.5" onClick={onStop}>
                  STOP
                </button>
              )}
            </div>

            {status.running && mode === 'live' && (
              <div className="space-y-2 rounded border border-border bg-background/60 p-2">
                {!captureActive ? (
                  <button type="button" className="w-full rounded border border-emerald-500/50 bg-emerald-500/10 px-2 py-1.5" onClick={onStartAudioCapture}>
                    Record audio
                  </button>
                ) : (
                  <button type="button" className="w-full rounded border border-destructive/40 bg-destructive/10 px-2 py-1.5" onClick={onStopAudioCapture}>
                    Stop recording
                  </button>
                )}
                <div className="text-[11px] text-muted-foreground">
                  {captureActive ? `● Recording ${recordingTimer}` : 'Ready to record'}
                </div>
                <div className="text-[11px] text-amber-300">
                  Transcription is processed after you stop recording (more reliable audio upload).
                </div>
              </div>
            )}

            {mode === 'live' && (
              <div className="space-y-2 rounded border border-border bg-background/60 p-2">
                <div className="font-semibold">Advanced</div>
              <label className="block">STT windowMs
                <input className="mt-1 w-full rounded border border-border bg-background px-2 py-1" type="number" min={500} step={100} value={advancedSettings.windowMs} onChange={(e) => updateNumberSetting('windowMs', e.target.value)} />
              </label>
              <label className="block">STT stepMs
                <input className="mt-1 w-full rounded border border-border bg-background px-2 py-1" type="number" min={100} step={50} value={advancedSettings.stepMs} onChange={(e) => updateNumberSetting('stepMs', e.target.value)} />
              </label>
              <label className="block">Flush silenceMs
                <input className="mt-1 w-full rounded border border-border bg-background px-2 py-1" type="number" min={200} step={50} value={advancedSettings.silenceMs} onChange={(e) => updateNumberSetting('silenceMs', e.target.value)} />
              </label>
              <label className="block">Min chars before translate
                <input className="mt-1 w-full rounded border border-border bg-background px-2 py-1" type="number" min={1} step={1} value={advancedSettings.minChars} onChange={(e) => updateNumberSetting('minChars', e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-foreground">
                <input type="checkbox" checked={advancedSettings.translateOnStopOnly} onChange={(e) => onAdvancedSettingsChange({ ...advancedSettings, translateOnStopOnly: e.target.checked })} />
                Translate only on STOP
              </label>
              <div className="text-[11px] text-muted-foreground">
                Live mode recommended: window 2000ms, step 500ms, silence 900ms, min chars 20. Overlap in STT windows can repeat phrases; dedup now trims most repeats.
              </div>
              </div>
            )}


            <div className={`rounded border p-2 text-[11px] ${sttEndpointMissing ? 'border-amber-500/40 bg-amber-500/10' : sttStatus?.ok ? "border-emerald-500/40 bg-emerald-500/10" : "border-destructive/40 bg-destructive/10"}`}>
              <div className="font-semibold">
                STT: {sttLoading ? "Checking…" : sttEndpointMissing ? '● Endpoint missing' : sttStatus?.ok ? "● OK" : "● Misconfigured"}
              </div>
              {sttEndpointMissing ? (
                <div className="mt-1 space-y-1">
                  <div className="text-amber-300">STT status endpoint not installed.</div>
                  <div className="text-muted-foreground">Restart API after pulling latest backend changes to expose <code>/stt/status</code>.</div>
                </div>
              ) : sttStatus?.project_id ? (
                <div className="text-muted-foreground">Project: <span className="text-foreground">{sttStatus.project_id}</span></div>
              ) : (
                <div className="text-muted-foreground">Project: not set</div>
              )}
              {(sttStatus?.last_stt_error?.message || sttStatus?.last_error?.message) && !sttEndpointMissing && (
                <div className="text-destructive mt-1">Last STT error: {sttStatus?.last_stt_error?.message || sttStatus?.last_error?.message}</div>
              )}
              {!sttLoading && sttStatus && !sttStatus.ok && !sttEndpointMissing && (
                <div className="mt-2 space-y-1">
                  <div className="text-muted-foreground">Restart API with required env vars:</div>
                  <pre className="overflow-x-auto rounded border border-border bg-background p-2 text-[10px]">{`GOOGLE_APPLICATION_CREDENTIALS=~/.config/police-mission-control/glossy-cipher-489814-k7-318b10707991.json \
GOOGLE_CLOUD_PROJECT=glossy-cipher-489814-k7 GOOGLE_CLOUD_SPEECH_AUTH_MODE=adc \
handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003`}</pre>
                </div>
              )}
            </div>

            <div className="space-y-1 text-muted-foreground">
              <div>Last transcript: <span className="text-foreground">{captureDebug.lastTranscript || status.last_transcript || '—'}</span></div>
              <div>Last chunk: <span className="text-foreground">{captureDebug.lastChunkBytes || 0} bytes / {captureDebug.lastChunkMs || 0} ms</span></div>
            </div>

            <div className="space-y-1 text-muted-foreground">
              <div>Status: <span className="text-foreground capitalize">{status.state}</span></div>
              <div>Segments: {status.segments_total}</div>
              <div>Foreign segments: {status.foreign_segments_total}</div>
              {status.last_language && <div>Last language: {status.last_language}</div>}
            </div>

            {captureActive ? <Badge>Recording</Badge> : <Badge variant="secondary">Idle</Badge>}
            {!speechSupported && <div className="text-destructive">Browser audio capture unsupported on this client.</div>}
            {loading && <div className="text-muted-foreground">Loading translator…</div>}
            {error && <div className="text-destructive">{error}</div>}

            {status.running && mode === 'live' && (
              <div className="space-y-2 rounded border border-amber-500/40 bg-amber-500/10 p-2">
                <div className="text-amber-300">Text fallback mode: paste/type heard speech and submit segments.</div>
                <textarea
                  className="w-full min-h-20 rounded border border-border bg-background px-2 py-1.5 text-foreground"
                  placeholder="Type recognized speech segment…"
                  value={manualSegment}
                  onChange={(event) => setManualSegment(event.target.value)}
                />
                <button
                  type="button"
                  className="w-full rounded border border-border px-2 py-1.5 hover:bg-background"
                  onClick={() => {
                    const text = manualSegment.trim();
                    if (!text) return;
                    onSubmitManualSegment(text);
                    setManualSegment('');
                  }}
                >
                  Submit segment
                </button>
              </div>
            )}
            {status.last_error && <div className="text-destructive">{status.last_error}</div>}

            <div className="space-y-1 pt-2">
              <button type="button" className="block w-full rounded border border-border px-2 py-1.5 text-left hover:bg-background" onClick={onLoadLatestSession}>
                View latest transcript
              </button>
              <button type="button" className="block w-full rounded border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-left" onClick={onDeleteLatestSession}>
                Delete latest transcript
              </button>
              <a className="block underline text-primary" href="/police-api/translator/download/latest/transcript" target="_blank" rel="noreferrer">
                Download transcript.txt
              </a>
              <a className="block underline text-primary" href="/police-api/translator/download/latest/foreign" target="_blank" rel="noreferrer">
                Download foreign_segments.txt
              </a>
            </div>
          </div>

          <div className="rounded border border-border bg-secondary/30 p-3 min-h-0 flex flex-col">
            {(status.foreign_segments_total > 0 || segments.some((s) => s.is_foreign)) && (
              <div className="mb-2 rounded border border-destructive/40 bg-destructive/10 p-2 text-xs">
                <div className="font-semibold text-destructive">Alert: Foreign language detected (Hindi/Arabic)</div>
                <div className="text-muted-foreground">Translator auto-generated English fallback for flagged segments.</div>
              </div>
            )}
            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">{mode === 'demo' ? 'Final result' : 'Live feed'}</div>
            <div className="relative rounded border border-border bg-background/60 min-h-0 flex-1">
              <div ref={feedRef} className="max-h-[60vh] min-h-[16rem] overflow-y-auto overscroll-contain p-2" onScroll={handleFeedScroll}>
                <div className="space-y-2">
                  {segments.length === 0 && <div className="text-xs text-muted-foreground">{mode === 'demo' ? 'Record and press STOP to generate one clean result.' : 'No segments yet.'}</div>}
                  {mode === 'live' && segments.map((segment, index) => (
                    <div key={`${segment.ts}-${index}`} className="rounded border border-border px-2 py-1.5 text-xs">
                      <div className="text-muted-foreground">{new Date(segment.ts).toLocaleTimeString('sv-SE')} · {segment.speakerRole || 'OFFICER'} · {segment.language}{segment.primaryLang ? ` (primary ${segment.primaryLang})` : ''}</div>
                      <div>{segment.text}</div>
                      {segment.is_foreign && (
                        <div className="mt-1 text-emerald-300">EN: {segment.translation || '(translation unavailable)'}</div>
                      )}
                    </div>
                  ))}

                  {latestSession && (
                    <div className="mt-4 rounded border border-emerald-500/40 bg-emerald-500/10 p-2 text-xs whitespace-pre-wrap">
                      <div className="mb-1 font-semibold text-emerald-300">Latest saved transcript ({latestSession.sessionId})</div>
                      {latestSession.transcriptText || '(empty transcript)'}
                    </div>
                  )}
                </div>
              </div>
              {!autoScrollEnabled && (
                <button
                  type="button"
                  className="absolute bottom-2 right-2 rounded border border-border bg-background/90 px-2 py-1 text-[11px] hover:bg-background"
                  onClick={() => {
                    const container = feedRef.current;
                    if (container) container.scrollTop = container.scrollHeight;
                    setAutoScrollEnabled(true);
                  }}
                >
                  Jump to latest
                </button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
