import { Officer } from '@/types';
import { Mic, MicOff, Radio, Settings2, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface CommsPanelProps {
  officers: Officer[];
  isActive: boolean;
  activeChannel: string | null;
  transmitting: boolean;
  mutedChannels: Set<string>;
  inputDeviceId: string;
  outputDeviceId: string;
  playbackDelayMs: number;
  onActiveChannelChange: (channel: string | null) => void;
  onTransmittingChange: (transmitting: boolean) => void;
  onMutedChannelsChange: (channels: Set<string>) => void;
  onOpenConfig: () => void;
}

type PttState = 'idle' | 'recording' | 'playback';

const WAVE_BARS = Array.from({ length: 16 }).map((_, idx) => idx);

export function CommsPanel({
  officers,
  isActive,
  activeChannel,
  transmitting,
  mutedChannels,
  inputDeviceId,
  outputDeviceId,
  playbackDelayMs,
  onActiveChannelChange,
  onTransmittingChange,
  onMutedChannelsChange,
  onOpenConfig,
}: CommsPanelProps) {
  const [pttState, setPttState] = useState<PttState>('idle');
  const [recordingMs, setRecordingMs] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const playbackUrlRef = useRef<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const meterIntervalRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const recordingStartedAtRef = useRef<number>(0);
  const holdToTalkRef = useRef(false);

  const resetIntervals = useCallback(() => {
    if (meterIntervalRef.current) window.clearInterval(meterIntervalRef.current);
    if (timerIntervalRef.current) window.clearInterval(timerIntervalRef.current);
    meterIntervalRef.current = null;
    timerIntervalRef.current = null;
  }, []);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;

    sourceRef.current?.disconnect();
    analyserRef.current?.disconnect();
    sourceRef.current = null;
    analyserRef.current = null;

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close();
    }
    audioContextRef.current = null;
  }, []);

  const setPlaybackArtifact = useCallback((nextUrl: string | null) => {
    const previousUrl = playbackUrlRef.current;
    if (previousUrl && previousUrl !== nextUrl) {
      URL.revokeObjectURL(previousUrl);
    }
    playbackUrlRef.current = nextUrl;
    setPlaybackUrl(nextUrl);
  }, []);

  const clearPlaybackUrl = useCallback(() => {
    setPlaybackArtifact(null);
  }, [setPlaybackArtifact]);

  useEffect(() => {
    return () => {
      resetIntervals();
      cleanupStream();
      clearPlaybackUrl();
    };
  }, [cleanupStream, clearPlaybackUrl, resetIntervals]);

  const toggleChannel = useCallback(
    (id: string) => {
      onActiveChannelChange(activeChannel === id ? null : id);
    },
    [activeChannel, onActiveChannelChange],
  );

  const availableOfficerCount = useMemo(
    () => officers.filter((officer) => officer.status !== 'OFFLINE' && officer.status !== 'STANDBY').length,
    [officers],
  );
  const canBroadcastAll = availableOfficerCount > 0;

  const toggleMute = useCallback(
    (id: string) => {
      const next = new Set(mutedChannels);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onMutedChannelsChange(next);
    },
    [mutedChannels, onMutedChannelsChange],
  );

  const stopRecording = useCallback(() => {
    holdToTalkRef.current = false;

    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state === 'inactive') return;

    recorder.stop();
    onTransmittingChange(false);
    resetIntervals();
  }, [onTransmittingChange, resetIntervals]);

  const playLastRecording = useCallback(async () => {
    if (!playbackUrl) return;

    setPlaybackError(null);

    try {
      const audio = new Audio(playbackUrl);

      if (outputDeviceId && 'setSinkId' in audio) {
        try {
          await (audio as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(outputDeviceId);
        } catch {
          // sink selection unavailable or denied; fallback to default output
        }
      }

      audio.onended = () => {
        setPttState('idle');
        setAudioLevel(0);
        clearPlaybackUrl();
      };

      await audio.play();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Playback failed';
      setPlaybackError(message);
      setPttState('idle');
      setAudioLevel(0);
      clearPlaybackUrl();
    }
  }, [clearPlaybackUrl, outputDeviceId, playbackUrl]);

  const clearLastRecording = useCallback(() => {
    if (!playbackUrlRef.current) return;
    clearPlaybackUrl();
    setPlaybackError(null);
    setPttState('idle');
    setAudioLevel(0);
  }, [clearPlaybackUrl]);

  const startRecording = useCallback(async () => {
    holdToTalkRef.current = true;

    if (!activeChannel || pttState === 'recording' || pttState === 'playback') return;

    try {
      const constraints: MediaStreamConstraints = {
        audio: inputDeviceId
          ? { deviceId: { exact: inputDeviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      const ctx = new AudioContext();
      audioContextRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;
      const source = ctx.createMediaStreamSource(stream);
      sourceRef.current = source;
      source.connect(analyser);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const recordedBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(recordedBlob);

        setPlaybackArtifact(url);
        setPlaybackError(null);
        setPttState('playback');

        cleanupStream();
      };

      recorder.onerror = () => {
        setPttState('idle');
        onTransmittingChange(false);
        cleanupStream();
        resetIntervals();
      };

      recorder.start(100);
      setPttState('recording');
      onTransmittingChange(true);
      recordingStartedAtRef.current = Date.now();

      timerIntervalRef.current = window.setInterval(() => {
        setRecordingMs(Date.now() - recordingStartedAtRef.current);
      }, 100);

      meterIntervalRef.current = window.setInterval(() => {
        const analyserNode = analyserRef.current;
        if (!analyserNode) return;

        const dataArray = new Uint8Array(analyserNode.frequencyBinCount);
        analyserNode.getByteFrequencyData(dataArray);
        const average = dataArray.reduce((sum, value) => sum + value, 0) / dataArray.length;
        setAudioLevel(Math.min(1, average / 90));
      }, 80);

      if (!holdToTalkRef.current) {
        recorder.stop();
      }
    } catch {
      setPttState('idle');
      onTransmittingChange(false);
      cleanupStream();
      resetIntervals();
    }
  }, [activeChannel, cleanupStream, inputDeviceId, onTransmittingChange, pttState, resetIntervals, setPlaybackArtifact]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      if ((event.target as HTMLElement)?.tagName === 'INPUT') return;
      event.preventDefault();
      void startRecording();
    };

    const up = (event: KeyboardEvent) => {
      if (event.code !== 'Space') return;
      event.preventDefault();
      stopRecording();
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [startRecording, stopRecording]);

  const displayTimer = useMemo(() => {
    const seconds = Math.floor(recordingMs / 1000);
    const millis = Math.floor((recordingMs % 1000) / 100);
    return `${seconds.toString().padStart(2, '0')}.${millis}`;
  }, [recordingMs]);

  if (!isActive) {
    return (
      <div className="tactical-panel h-full flex items-center justify-center">
        <span className="text-muted-foreground text-sm">Communications offline</span>
      </div>
    );
  }

  return (
    <div className="tactical-panel h-full flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wider text-muted-foreground">COMMUNICATIONS</span>
        <button
          onClick={onOpenConfig}
          className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          title="Demo audio config"
        >
          <Settings2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
        {pttState !== 'idle' && (
          <div className={`border rounded-md px-3 py-2 flex flex-col gap-1 ${pttState === 'recording' ? 'border-destructive/60 bg-destructive/15' : 'border-primary/60 bg-primary/10'}`}>
            <div className="flex items-center gap-2 text-xs">
              {pttState === 'recording' ? (
                <>
                  <div className="w-2 h-2 rounded-full bg-destructive animate-pulse" />
                  <span className="font-semibold text-destructive">REC</span>
                  <span className="font-mono text-muted-foreground">{displayTimer}s</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3 text-primary" />
                  <span className="font-semibold text-primary">PLAYBACK</span>
                  {playbackUrl ? (
                    <span className="font-mono text-muted-foreground">Ready</span>
                  ) : (
                    <span className="font-mono text-muted-foreground">Waiting…</span>
                  )}
                </>
              )}
            </div>

            {pttState === 'playback' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void playLastRecording();
                  }}
                  disabled={!playbackUrl}
                  className="rounded border border-border bg-secondary px-2 py-1 text-[11px] font-semibold uppercase tracking-wide hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Play
                </button>
                <button
                  type="button"
                  onClick={clearLastRecording}
                  className="rounded border border-border bg-secondary px-2 py-1 text-[11px] font-semibold uppercase tracking-wide hover:bg-accent"
                >
                  Clear
                </button>
                {playbackError && <span className="text-[11px] text-destructive">{playbackError}</span>}
              </div>
            )}

            <div className="h-8 rounded bg-background/70 border border-border px-1 flex items-end gap-1">
              {WAVE_BARS.map((bar) => {
                const phase = (bar + 1) / WAVE_BARS.length;
                const level = Math.max(0.08, Math.min(0.96, audioLevel * phase));
                return (
                  <div
                    key={bar}
                    className={`flex-1 rounded-sm ${pttState === 'recording' ? 'bg-destructive/80' : 'bg-primary/70'}`}
                    style={{ height: `${6 + level * 24}px` }}
                  />
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <div
            className={`relative rounded-md border px-2 py-1.5 text-[11px] ${
              !canBroadcastAll
                ? 'opacity-40 border-border bg-secondary/40'
                : activeChannel === 'ALL'
                  ? 'border-primary/70 bg-primary/10'
                  : 'border-border bg-secondary/60'
            }`}
          >
            {transmitting && activeChannel === 'ALL' && <div className="absolute inset-0 rounded-md ring-1 ring-destructive/70 animate-pulse" />}
            <button
              onClick={() => canBroadcastAll && toggleChannel('ALL')}
              disabled={!canBroadcastAll}
              className="w-full flex items-center gap-1.5 text-left"
            >
              <Radio className="w-3 h-3 text-primary" />
              <span className="font-semibold">All</span>
              {transmitting && activeChannel === 'ALL' && <span className="text-[10px] text-destructive font-semibold ml-auto">TX</span>}
            </button>
          </div>

          {officers.map((officer) => {
            const isChannelActive = activeChannel === officer.id;
            const isMuted = mutedChannels.has(officer.id);
            const isAvailable = officer.status !== 'OFFLINE' && officer.status !== 'STANDBY';
            const isSpeaking = transmitting && isChannelActive;

            return (
              <div
                key={officer.id}
                className={`relative rounded-md border px-2 py-1.5 text-[11px] ${
                  !isAvailable
                    ? 'opacity-40 border-border bg-secondary/40'
                    : isChannelActive
                      ? 'border-primary/70 bg-primary/10'
                      : 'border-border bg-secondary/60'
                }`}
              >
                {isSpeaking && <div className="absolute inset-0 rounded-md ring-1 ring-destructive/70 animate-pulse" />}
                <div className="flex items-center justify-between gap-1">
                  <button
                    onClick={() => isAvailable && toggleChannel(officer.id)}
                    disabled={!isAvailable}
                    className="flex-1 flex items-center gap-1.5 text-left min-w-0"
                  >
                    <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: officer.color }} />
                    <span className="font-semibold truncate">{officer.callsign}</span>
                    {isSpeaking && <Radio className="w-3 h-3 text-destructive animate-pulse shrink-0" />}
                  </button>

                  <button
                    onClick={() => toggleMute(officer.id)}
                    className="p-0.5 rounded hover:bg-accent text-muted-foreground"
                    title={isMuted ? 'Unmute channel' : 'Mute channel'}
                    disabled={!isAvailable}
                  >
                    {isMuted ? <MicOff className="w-3 h-3 text-destructive" /> : <Mic className="w-3 h-3 text-success" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <button
          onMouseDown={() => {
            void startRecording();
          }}
          onMouseUp={stopRecording}
          onMouseLeave={stopRecording}
          onTouchStart={() => {
            void startRecording();
          }}
          onTouchEnd={stopRecording}
          className={`mt-auto flex items-center justify-center gap-2 py-3 rounded-md font-bold text-xs tracking-wide whitespace-nowrap transition-all ${
            pttState === 'recording' ? 'bg-destructive text-destructive-foreground scale-[1.01]' : 'bg-secondary hover:bg-accent'
          } ${!activeChannel ? 'opacity-40 cursor-not-allowed' : ''}`}
          disabled={!activeChannel || pttState === 'playback'}
          aria-label="Primary push-to-talk control"
        >
          <Mic className="w-4 h-4" />
          {pttState === 'recording'
            ? 'TRANSMITTING… (HOLD)'
            : `PUSH TO TALK${activeChannel === 'ALL' ? ' · ALL' : ''} (HOLD)`}
        </button>
      </div>
    </div>
  );
}
