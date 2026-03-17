import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Mic, MicOff, Radio } from 'lucide-react';
import { HandsfreeConfig, HandsfreeStatus } from '@/types/handsfree';
import { AudioDeviceOption, AudioPermissionState } from '@/hooks/useAudioDevices';

interface HandsfreeDemoPanelProps {
  status: HandsfreeStatus;
  serverOnline: boolean;
  serverError: string | null;
  captureError: string | null;
  captureActive: boolean;
  speechRecognitionSupported: boolean;
  speechRecognitionState: 'unsupported' | 'idle' | 'starting' | 'listening' | 'error';
  speechRecognitionError: string | null;
  lastHeardTranscript: string;
  debugLog: string[];
  sttDebug: { lastTranscript: string; lastChunkBytes: number; lastChunkMs: number };
  playbackState: 'idle' | 'ready' | 'playing' | 'failed';
  playbackError: string | null;
  playbackReady: boolean;
  config: HandsfreeConfig;
  configSaving: boolean;
  configError: string | null;
  isActive: boolean;
  inputs: AudioDeviceOption[];
  outputs: AudioDeviceOption[];
  selectedInputId: string;
  selectedOutputId: string;
  permissionState: AudioPermissionState;
  secureContext: boolean;
  devicesError: string | null;
  refreshingDevices: boolean;
  onSelectInput: (id: string) => void;
  onSelectOutput: (id: string) => void;
  onRefreshDevices: () => void;
  onStart: () => void;
  onStop: () => void;
  onPlayRecording: () => void;
  onSaveConfig: (config: HandsfreeConfig) => void;
}

const STATUS_TONE: Record<HandsfreeStatus['state'], string> = {
  idle: 'text-muted-foreground border-muted',
  listening: 'text-primary border-primary',
  triggered: 'text-caution border-caution animate-pulse',
  transmitting: 'text-destructive border-destructive animate-pulse',
  ended: 'text-success border-success',
  error: 'text-destructive border-destructive',
};

const PERMISSION_LABEL: Record<AudioPermissionState, string> = {
  granted: 'granted',
  denied: 'denied',
  prompt: 'prompt',
  unsupported: 'unsupported',
  unknown: 'unknown',
};

export function HandsfreeDemoPanel({
  status,
  serverOnline,
  serverError,
  captureError,
  captureActive,
  speechRecognitionSupported,
  speechRecognitionState,
  speechRecognitionError,
  lastHeardTranscript,
  debugLog,
  sttDebug,
  playbackState,
  playbackError,
  playbackReady,
  config,
  configSaving,
  configError,
  isActive,
  inputs,
  outputs,
  selectedInputId,
  selectedOutputId,
  permissionState,
  secureContext,
  devicesError,
  refreshingDevices,
  onSelectInput,
  onSelectOutput,
  onRefreshDevices,
  onStart,
  onStop,
  onPlayRecording,
  onSaveConfig,
}: HandsfreeDemoPanelProps) {
  const statusLabel = useMemo(() => status.state.toUpperCase(), [status.state]);
  const bars = useMemo(() => Array.from({ length: 14 }).map((_, idx) => idx), []);
  const [startPhraseInput, setStartPhraseInput] = useState(config.startPhrase);
  const [endPhraseInput, setEndPhraseInput] = useState(config.endPhrase);

  useEffect(() => {
    setStartPhraseInput(config.startPhrase);
    setEndPhraseInput(config.endPhrase);
  }, [config.endPhrase, config.startPhrase]);

  const selectedInputLabel = useMemo(
    () => (selectedInputId ? inputs.find((d) => d.id === selectedInputId)?.label ?? 'Unknown device' : 'Default microphone'),
    [inputs, selectedInputId],
  );

  const selectedOutputLabel = useMemo(
    () => (selectedOutputId ? outputs.find((d) => d.id === selectedOutputId)?.label ?? 'Unknown device' : 'Default speaker'),
    [outputs, selectedOutputId],
  );

  const startDisabledReason = useMemo(() => {
    if (!isActive) return 'Start an incident first.';
    if (!secureContext) return 'Microphone capture requires HTTPS or localhost.';
    if (permissionState !== 'granted') return 'Grant microphone access before starting.';
    if (!serverOnline) return 'Handsfree companion server is offline.';
    if (status.listening) return 'Handsfree already listening.';
    return null;
  }, [isActive, secureContext, permissionState, serverOnline, status.listening]);

  const startDisabled = Boolean(startDisabledReason);

  const wakePhraseDisabled = !speechRecognitionSupported;
  const wakePhraseDisabledTitle =
    'Web Speech API is legacy-only. Phrase detection runs in Google STT mode; this transcript panel needs Web Speech support.';

  const configDirty = startPhraseInput.trim() !== config.startPhrase || endPhraseInput.trim() !== config.endPhrase;

  const handleSaveConfig = () => {
    onSaveConfig({
      startPhrase: startPhraseInput.trim(),
      endPhrase: endPhraseInput.trim(),
    });
  };

  return (
    <div className="tactical-panel h-full flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between gap-3">
        <span className="text-xs font-semibold tracking-wider text-muted-foreground">HANDSFREE VOICE DEMO</span>
        <span className={`text-[10px] px-2 py-0.5 rounded border font-bold tracking-widest ${STATUS_TONE[status.state]}`}>
          {statusLabel}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-2">
        <div className="rounded border border-border bg-secondary/40 px-2 py-2 space-y-1.5">
          <div className="text-[10px] text-muted-foreground tracking-wider">VOICE PHRASES</div>
          <div className="grid grid-cols-1 gap-1.5 text-[10px]">
            <label className="space-y-1">
              <span className="text-muted-foreground tracking-wide">START PHRASE</span>
              <input
                value={startPhraseInput}
                onChange={(event) => setStartPhraseInput(event.target.value)}
                className="w-full bg-secondary border border-border rounded px-2 py-1 text-xs font-mono"
                placeholder="police 22"
              />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground tracking-wide">END PHRASE</span>
              <input
                value={endPhraseInput}
                onChange={(event) => setEndPhraseInput(event.target.value)}
                className="w-full bg-secondary border border-border rounded px-2 py-1 text-xs font-mono"
                placeholder="police 22 over"
              />
            </label>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] text-muted-foreground truncate">
              Active: <span className="font-mono text-foreground">"{config.startPhrase}"</span> ·{' '}
              <span className="font-mono text-foreground">"{config.endPhrase}"</span>
            </div>
            <button
              onClick={handleSaveConfig}
              disabled={configSaving || !configDirty || !startPhraseInput.trim() || !endPhraseInput.trim()}
              className="text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-40"
            >
              {configSaving ? 'Saving…' : 'Save phrases'}
            </button>
          </div>
          {configError && <div className="text-[10px] text-destructive">{configError}</div>}
        </div>

        {(!serverOnline || serverError || status.error || captureError || speechRecognitionError) && (
          <div className="rounded border border-destructive/50 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
            <div className="font-semibold flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> Handsfree error
            </div>
            <div>{captureError || speechRecognitionError || status.error || serverError || 'Companion server offline.'}</div>
          </div>
        )}

        {!speechRecognitionSupported && (
          <div className="rounded border border-destructive/50 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
            <div className="font-semibold flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> Speech recognition unsupported
            </div>
            <div>
              Web Speech API is optional/legacy and only powers this local live-transcript panel. Wake phrase detection uses Google STT mode.
              On unsupported browsers (Firefox/Zen), use manual START/STOP and rely on backend trigger detection.
            </div>
          </div>
        )}

        {!secureContext && (
          <div className="rounded border border-destructive/50 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
            <div className="font-semibold flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> Insecure context: microphone blocked by browser
            </div>
            <div>Use HTTPS or localhost. For Tailscale, open the app over HTTPS to enable real devices.</div>
          </div>
        )}

        <div className="rounded border border-border bg-secondary/50 px-2 py-1.5 text-[10px] grid grid-cols-2 gap-x-3 gap-y-1">
          <div className="text-muted-foreground">Permission</div>
          <div className="font-mono text-foreground uppercase">{PERMISSION_LABEL[permissionState]}</div>
          <div className="text-muted-foreground">Secure context</div>
          <div className="font-mono text-foreground">{secureContext ? 'YES' : 'NO'}</div>
          <div className="text-muted-foreground">Selected input</div>
          <div className="font-mono text-foreground truncate">{selectedInputLabel}</div>
          <div className="text-muted-foreground">Selected output</div>
          <div className="font-mono text-foreground truncate">{selectedOutputLabel}</div>
          <div className="text-muted-foreground">Browser capture</div>
          <div className="font-mono text-foreground">{captureActive ? 'ACTIVE' : 'IDLE'}</div>
          <div className="text-muted-foreground">Speech API</div>
          <div className="font-mono text-foreground">{speechRecognitionSupported ? 'SUPPORTED' : 'UNSUPPORTED'}</div>
          <div className="text-muted-foreground">Recognition state</div>
          <div className="font-mono text-foreground uppercase">{speechRecognitionState}</div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <label className="space-y-1">
            <span className="text-muted-foreground tracking-wide">MICROPHONE</span>
            <select
              value={selectedInputId}
              onChange={(event) => onSelectInput(event.target.value)}
              className="w-full bg-secondary border border-border rounded px-2 py-1 text-xs"
            >
              <option value="">Default microphone</option>
              {inputs.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-muted-foreground tracking-wide">SPEAKER</span>
            <select
              value={selectedOutputId}
              onChange={(event) => onSelectOutput(event.target.value)}
              className="w-full bg-secondary border border-border rounded px-2 py-1 text-xs"
            >
              <option value="">Default speaker</option>
              {outputs.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          onClick={onRefreshDevices}
          className="self-start text-[10px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-40"
          disabled={refreshingDevices}
        >
          {refreshingDevices ? 'Requesting audio access…' : 'Refresh devices (request access)'}
        </button>

        {devicesError && <div className="text-[10px] text-destructive">{devicesError}</div>}

        <div className="flex items-center gap-2 text-xs">
          <Radio className="w-3 h-3 text-primary" />
          <span className="text-primary font-semibold">Demo Mode</span>
          <span className="text-muted-foreground">(local preview)</span>
        </div>

        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-300">
          Google STT is authoritative for wake phrase detection (1.2s window, 300ms step, LINEAR16 16kHz mono). Web Speech is legacy transcript assist only.
        </div>

        <div className="h-14 rounded bg-secondary border border-border px-2 flex items-end gap-1">
          {bars.map((bar) => {
            const animated = status.state === 'listening' || status.state === 'triggered' || status.state === 'transmitting';
            const base = 8 + ((bar * 5) % 18);
            const dynamic = Math.round(status.audio_level * 30);
            const height = animated ? Math.max(6, Math.min(46, base + dynamic)) : 7;

            return (
              <div
                key={bar}
                className={`flex-1 rounded-sm transition-all duration-200 ${status.state === 'transmitting' ? 'bg-destructive' : 'bg-primary'} ${
                  animated ? 'opacity-90' : 'opacity-30'
                }`}
                style={{ height }}
              />
            );
          })}
        </div>

        <div className="rounded border border-border bg-secondary/50 px-2 py-1.5 text-[10px] grid grid-cols-2 gap-x-3 gap-y-1">
          <div className="text-muted-foreground">Last STT transcript</div>
          <div className="font-mono text-foreground truncate">{sttDebug.lastTranscript || status.last_transcript || '—'}</div>
          <div className="text-muted-foreground">Last STT chunk</div>
          <div className="font-mono text-foreground">{sttDebug.lastChunkBytes || 0}B / {sttDebug.lastChunkMs || 0}ms</div>
        </div>

        <div className="rounded border border-border bg-secondary/50 px-2 py-1.5 text-[10px] space-y-2">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <div className="text-muted-foreground">Playback status</div>
            <div className="font-mono text-foreground uppercase">{playbackState}</div>
            <div className="text-muted-foreground">Recording ready</div>
            <div className="font-mono text-foreground">{playbackReady ? 'YES' : 'NO'}</div>
          </div>
          {playbackError && <div className="text-[10px] text-amber-300">{playbackError}</div>}
          <button
            onClick={onPlayRecording}
            disabled={!playbackReady}
            className="w-full px-3 py-2 rounded bg-primary/15 text-primary border border-primary/40 text-xs font-bold disabled:opacity-30 disabled:cursor-not-allowed"
          >
            Play recording
          </button>
        </div>

        <div
          className={`bg-secondary border border-border rounded px-2 py-1.5 min-h-[140px] max-h-[220px] flex flex-col text-xs ${wakePhraseDisabled ? 'opacity-50' : ''}`}
          title={wakePhraseDisabled ? wakePhraseDisabledTitle : undefined}
          aria-disabled={wakePhraseDisabled}
        >
          <div className="text-[10px] text-muted-foreground mb-1 tracking-wider">LIVE TRANSCRIPT</div>
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 text-foreground font-mono leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {lastHeardTranscript || status.last_transcript || (speechRecognitionSupported ? '— waiting for recognized speech —' : '— disabled: use Chrome/Chromium —')}
          </div>
        </div>

        {debugLog.length > 0 && (
          <div className="bg-secondary border border-border rounded px-2 py-1.5 text-[10px] font-mono">
            <div className="text-muted-foreground mb-1 tracking-wider">DEBUG</div>
            <div className="max-h-28 overflow-y-auto space-y-0.5 pr-1">
              {debugLog.map((line, idx) => (
                <div key={`${line}-${idx}`} className="break-all text-foreground/90">{line}</div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-border bg-background/95 backdrop-blur-sm p-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={onStart}
            title={startDisabledReason ?? 'Start handsfree listening'}
            disabled={startDisabled}
            className="px-3 py-2 rounded bg-success/20 text-success border border-success/40 text-xs font-bold disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Mic className="w-3 h-3 inline mr-1" /> START
          </button>
          <button
            onClick={onStop}
            disabled={!status.listening && !captureActive}
            className="px-3 py-2 rounded bg-destructive/20 text-destructive border border-destructive/40 text-xs font-bold disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <MicOff className="w-3 h-3 inline mr-1" /> STOP
          </button>
        </div>
      </div>
    </div>
  );
}
