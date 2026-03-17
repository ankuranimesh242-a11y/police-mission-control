import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  connectHandsfreeEvents,
  fetchHandsfreeConfig,
  fetchHandsfreeStatus,
  processHandsfreeBrowserChunk,
  startHandsfree,
  startHandsfreeBrowserSession,
  stopHandsfree,
  stopHandsfreeBrowserSession,
  updateHandsfreeConfig,
} from '@/lib/handsfreeClient';
import { HandsfreeConfig, HandsfreeStatus } from '@/types/handsfree';
import { pcmBytesToBase64, Pcm16StreamController, startPcm16Stream } from '@/lib/pcm16Stream';

const DEFAULT_CONFIG: HandsfreeConfig = {
  startPhrase: 'p2',
  endPhrase: 'p22',
};

const EMPTY_STATUS: HandsfreeStatus = {
  state: 'idle',
  listening: false,
  transmitting: false,
  last_transcript: '',
  last_heard_at: null,
  last_state_change_at: null,
  error: null,
  started_at: null,
  stopped_at: null,
  audio_level: 0,
  ...DEFAULT_CONFIG,
};

const HANDSFREE_CAPTURE_MODE = (import.meta.env.VITE_HANDSFREE_CAPTURE_MODE || 'web-speech').toLowerCase();
const HANDSFREE_STT_LANGUAGE_HINTS = String(import.meta.env.VITE_HANDSFREE_STT_LANGUAGE_HINTS || 'en-US')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

type SpeechRecognitionState = 'unsupported' | 'idle' | 'starting' | 'listening' | 'error';
type PlaybackState = 'idle' | 'ready' | 'playing' | 'failed';
type SinkAudioElement = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string; message?: string }) => void) | null;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal?: boolean }>;
  }) => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

function normalizeTranscript(value: string): { spaced: string; compact: string } {
  const spaced = value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  return {
    spaced,
    compact: spaced.replace(/\s+/g, ''),
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function phraseInNormalizedText(normalizedText: string, phrase: string): boolean {
  const normalizedPhrase = normalizeTranscript(phrase).spaced;
  if (!normalizedText || !normalizedPhrase) return false;
  return new RegExp(`\\b${escapeRegex(normalizedPhrase)}\\b`, 'i').test(normalizedText);
}

function compactHandsfreeSummary(raw: string): string | null {
  const withoutTriggers = raw
    .replace(/\bp\s*22\s*over\b/gi, ' ')
    .replace(/\bp22over\b/gi, ' ')
    .replace(/\bp\s*22\b/gi, ' ')
    .replace(/\bp22\b/gi, ' ')
    .replace(/\bp\s*2\b/gi, ' ')
    .replace(/\bp2\b/gi, ' ');

  const noFillers = withoutTriggers
    .replace(/\b(uh|um|er|ah|like|you know)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!noFillers) return null;

  const clauses = noFillers
    .split(/[.!?;,]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 2);

  const base = (clauses.join(', ') || noFillers).replace(/\s+/g, ' ').trim();
  if (!base) return null;

  const maxBody = 155;
  const body = base.length > maxBody ? `${base.slice(0, maxBody - 1).trimEnd()}…` : base;
  return `P22: ${body}`;
}

export function useHandsfreeDemo() {
  const [status, setStatus] = useState<HandsfreeStatus>(EMPTY_STATUS);
  const [serverOnline, setServerOnline] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureActive, setCaptureActive] = useState(false);
  const [debugLog, setDebugLog] = useState<string[]>([]);
  const [speechRecognitionState, setSpeechRecognitionState] = useState<SpeechRecognitionState>('idle');
  const [speechRecognitionError, setSpeechRecognitionError] = useState<string | null>(null);
  const [lastHeardTranscript, setLastHeardTranscript] = useState('');
  const [completedSummary, setCompletedSummary] = useState<{ id: number; text: string } | null>(null);
  const [sttDebug, setSttDebug] = useState<{ lastTranscript: string; lastChunkBytes: number; lastChunkMs: number }>({
    lastTranscript: '',
    lastChunkBytes: 0,
    lastChunkMs: 0,
  });
  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [playbackReady, setPlaybackReady] = useState(false);

  const [config, setConfig] = useState<HandsfreeConfig>(DEFAULT_CONFIG);
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const configRef = useRef<HandsfreeConfig>(DEFAULT_CONFIG);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognitionStopRequestedRef = useRef(false);
  const recognitionPauseRequestedRef = useRef(false);
  const recognitionResumeAfterPauseRef = useRef(false);
  const phraseCooldownUntilRef = useRef(0);
  const listeningRef = useRef(false);
  const captureActiveRef = useRef(false);
  const inputDeviceIdRef = useRef<string | undefined>(undefined);
  const outputDeviceIdRef = useRef<string | undefined>(undefined);
  const pendingChunksRef = useRef<Blob[]>([]);
  const captureTranscriptRef = useRef('');
  const completedSummaryIdRef = useRef(0);
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const googleCaptureControllerRef = useRef<Pcm16StreamController | null>(null);
  const transmittingRef = useRef(false);
  const playbackUrlRef = useRef<string | null>(null);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);

  const speechRecognitionSupported = useMemo(() => (
    HANDSFREE_CAPTURE_MODE === 'web-speech'
      && typeof window !== 'undefined'
      && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  ), []);

  const pushDebug = useCallback((line: string) => {
    const stamped = `${new Date().toISOString()} ${line}`;
    setDebugLog((prev) => [...prev.slice(-11), stamped]);
  }, []);

  const clearPlaybackArtifact = useCallback(() => {
    playbackAudioRef.current?.pause();
    playbackAudioRef.current = null;
    if (playbackUrlRef.current) {
      URL.revokeObjectURL(playbackUrlRef.current);
      playbackUrlRef.current = null;
    }
    setPlaybackReady(false);
    setPlaybackError(null);
    setPlaybackState('idle');
  }, []);

  const createPlaybackArtifact = useCallback(() => {
    const chunks = pendingChunksRef.current;
    if (!chunks.length) {
      clearPlaybackArtifact();
      pushDebug('Playback skipped: no recorded chunks');
      return null;
    }

    clearPlaybackArtifact();
    const blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' });
    const url = URL.createObjectURL(blob);
    playbackUrlRef.current = url;
    setPlaybackReady(true);
    setPlaybackError(null);
    setPlaybackState('ready');
    pushDebug(`Playback ready (${chunks.length} chunk${chunks.length === 1 ? '' : 's'})`);
    return url;
  }, [clearPlaybackArtifact, pushDebug]);

  const attemptPlayback = useCallback(async (sourceUrl?: string | null) => {
    const url = sourceUrl || playbackUrlRef.current;
    if (!url) {
      setPlaybackReady(false);
      setPlaybackState('failed');
      setPlaybackError('Recording unavailable for playback.');
      return false;
    }

    const audio = new Audio(url) as SinkAudioElement;
    audio.preload = 'auto';
    playbackAudioRef.current = audio;
    setPlaybackError(null);

    try {
      if (outputDeviceIdRef.current && typeof audio.setSinkId === 'function') {
        try {
          await audio.setSinkId(outputDeviceIdRef.current);
          pushDebug(`Playback sink set: ${outputDeviceIdRef.current}`);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'setSinkId failed';
          pushDebug(`Playback sink selection failed, using default output (${message})`);
        }
      }

      const finished = new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('Playback failed'));
      });

      setPlaybackState('playing');
      await audio.play();
      await finished;

      setPlaybackState('ready');
      setPlaybackError(null);
      return true;
    } catch (err) {
      const isAutoplayBlock = err instanceof DOMException && err.name === 'NotAllowedError';
      const message = isAutoplayBlock
        ? 'Autoplay blocked by browser. Click "Play recording" to listen.'
        : (err instanceof Error ? err.message : 'Playback failed');
      setPlaybackState('failed');
      setPlaybackError(message);
      pushDebug(`Playback failed/autoplay blocked: ${message}`);
      return false;
    }
  }, [pushDebug]);

  const playRecording = useCallback(async () => {
    if (!playbackUrlRef.current) {
      setPlaybackState('failed');
      setPlaybackError('No recording ready to play.');
      return false;
    }
    return attemptPlayback(playbackUrlRef.current);
  }, [attemptPlayback]);

  const loadStatus = useCallback(async () => {
    try {
      const latest = await fetchHandsfreeStatus();
      setStatus(latest);
      if (latest.startPhrase && latest.endPhrase) {
        setConfig({ startPhrase: latest.startPhrase, endPhrase: latest.endPhrase });
      }
      setServerOnline(true);
      setServerError(null);
      return latest;
    } catch (err) {
      setServerOnline(false);
      setServerError(err instanceof Error ? err.message : 'Handsfree server unavailable');
      return null;
    }
  }, []);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    listeningRef.current = status.listening;
  }, [status.listening]);

  useEffect(() => {
    captureActiveRef.current = captureActive;
  }, [captureActive]);

  useEffect(() => {
    transmittingRef.current = status.transmitting;
  }, [status.transmitting]);

  const pauseRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition || recognitionPauseRequestedRef.current) return;

    recognitionPauseRequestedRef.current = true;
    recognitionResumeAfterPauseRef.current = true;
    pushDebug('SpeechRecognition paused for playback');
    try {
      recognition.stop();
    } catch {
      recognition.abort?.();
    }
  }, [pushDebug]);

  const resumeRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition || !recognitionResumeAfterPauseRef.current) return;

    recognitionPauseRequestedRef.current = false;
    recognitionResumeAfterPauseRef.current = false;
    setSpeechRecognitionState('starting');

    window.setTimeout(() => {
      try {
        recognition.start();
        pushDebug('SpeechRecognition resumed after playback');
      } catch {
        // no-op; onend restart guard handles overlap edge cases.
      }
    }, 250);
  }, [pushDebug]);

  const startRecordingFromStream = useCallback(async (stream: MediaStream, opts?: { manageStatus?: boolean }) => {
    if (captureActiveRef.current) return false;

    const tracks = stream.getAudioTracks();
    pushDebug(`Record stream tracks=${tracks.length} active=${stream.active}`);

    if (!tracks.length || tracks.every((track) => track.readyState !== 'live')) {
      throw new Error('No live audio tracks available from selected microphone.');
    }

    const recorder = new MediaRecorder(stream);
    pendingChunksRef.current = [];
    captureTranscriptRef.current = '';
    clearPlaybackArtifact();

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        pendingChunksRef.current.push(event.data);
      }
    };

    recorder.onstart = () => {
      pushDebug(`MediaRecorder state=${recorder.state} (onstart)`);
      setCaptureActive(true);
      if (opts?.manageStatus !== false) {
        setStatus((prev) => ({ ...prev, state: 'transmitting', transmitting: true, listening: true }));
      }
    };

    recorder.onerror = () => {
      pushDebug(`MediaRecorder state=${recorder.state} (onerror)`);
      setCaptureActive(false);
      setPlaybackState('failed');
      setPlaybackError('Recording failed before playback.');
      if (opts?.manageStatus !== false) {
        setStatus((prev) => ({ ...prev, state: 'error', transmitting: false }));
      }
    };

    recorder.start(250);
    pushDebug(`MediaRecorder state=${recorder.state} (after start)`);
    recorderRef.current = recorder;
    return true;
  }, [clearPlaybackArtifact, pushDebug]);

  const startGoogleSttCapture = useCallback(async (inputDeviceId?: string) => {
    if (captureActiveRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Browser does not support microphone capture.');

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: inputDeviceId ? { deviceId: { exact: inputDeviceId } } : true,
    });
    const tracks = stream.getAudioTracks();
    if (!tracks.length || tracks.every((track) => track.readyState !== 'live')) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error('No live audio tracks available from selected microphone.');
    }

    streamRef.current = stream;

    const controller = await startPcm16Stream({
      stream,
      targetSampleRateHz: 16_000,
      // Lower chunk window to reduce wake-phrase-to-TX latency.
      windowMs: 800,
      stepMs: 200,
      onChunk: async ({ pcmBytes, sampleRateHz, durationMs }) => {
        const audioBase64 = pcmBytesToBase64(pcmBytes);
        sendQueueRef.current = sendQueueRef.current
          .then(async () => {
            const response = await processHandsfreeBrowserChunk({
              audioBase64,
              audio_chunk_base64: audioBase64,
              encoding: 'LINEAR16',
              sampleRateHz: sampleRateHz,
              sample_rate_hz: sampleRateHz,
              mimeType: 'audio/l16',
              mime_type: 'audio/l16',
              languageHints: HANDSFREE_STT_LANGUAGE_HINTS,
              language_hints: HANDSFREE_STT_LANGUAGE_HINTS,
              language: HANDSFREE_STT_LANGUAGE_HINTS[0] || 'en-US',
              ts: new Date().toISOString(),
            });
            const transcript = String(response?.transcript || '').trim();
            setSttDebug((prev) => ({
              lastTranscript: transcript || prev.lastTranscript,
              lastChunkBytes: pcmBytes.length,
              lastChunkMs: durationMs,
            }));
            if (transcript) {
              pushDebug(`STT "${transcript}" (${pcmBytes.length}B/${durationMs}ms)`);
            }
          })
          .catch((err) => {
            const message = err instanceof Error ? err.message : 'Failed sending PCM chunk';
            setCaptureError(message);
            pushDebug(`Google STT PCM chunk failed: ${message}`);
          });
        await sendQueueRef.current;
      },
      onError: (err) => {
        setCaptureError(err.message || 'PCM capture pipeline failed');
      },
    });

    googleCaptureControllerRef.current = controller;
    pushDebug('Google STT PCM capture started (LINEAR16 16kHz mono)');
  }, [pushDebug]);

  const releaseCapture = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    recorderRef.current = null;

    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    streamRef.current = null;

    const googleController = googleCaptureControllerRef.current;
    googleCaptureControllerRef.current = null;
    if (googleController) {
      void googleController.stop();
    }

    pendingChunksRef.current = [];
    captureTranscriptRef.current = '';
    setCaptureActive(false);
    clearPlaybackArtifact();
  }, [clearPlaybackArtifact]);

  const stopGoogleSttCapture = useCallback(async () => {
    const controller = googleCaptureControllerRef.current;
    googleCaptureControllerRef.current = null;
    if (controller) {
      await controller.stop();
      await sendQueueRef.current;
      pushDebug('Google STT PCM capture stopped');
    }

    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => {
          pushDebug(`MediaRecorder state=${recorder.state} (onstop)`);
          resolve();
        };
        recorder.stop();
      });
    }
    recorderRef.current = null;
    setCaptureActive(false);
  }, [pushDebug]);

  const startRecording = useCallback(async () => {
    if (captureActiveRef.current) return false;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser does not support microphone capture (getUserMedia unavailable).');
    }

    const constraints: MediaStreamConstraints = {
      audio: inputDeviceIdRef.current ? { deviceId: { exact: inputDeviceIdRef.current } } : true,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    streamRef.current = stream;
    return startRecordingFromStream(stream, { manageStatus: true });
  }, [startRecordingFromStream]);

  const stopRecording = useCallback(async ({ playback }: { playback: boolean }) => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      setCaptureActive(false);
      if (playback) {
        setStatus((prev) => ({ ...prev, state: 'listening', transmitting: false, listening: true }));
      } else {
        setStatus((prev) => ({ ...prev, state: 'idle', transmitting: false, listening: false }));
      }
      return;
    }

    await new Promise<void>((resolve) => {
      recorder.onstop = () => {
        pushDebug(`MediaRecorder state=${recorder.state} (onstop)`);
        resolve();
      };
      recorder.stop();
    });

    const stream = streamRef.current;
    if (stream && HANDSFREE_CAPTURE_MODE !== 'google-stt') {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setCaptureActive(false);

    if (playback) {
      setStatus((prev) => ({ ...prev, state: 'ended', transmitting: false, listening: true }));
      pauseRecognition();
      const playbackUrl = createPlaybackArtifact();
      if (playbackUrl) {
        await attemptPlayback(playbackUrl);
      }
      resumeRecognition();
      setStatus((prev) => ({ ...prev, state: 'listening', transmitting: false, listening: true }));
      return;
    }

    pendingChunksRef.current = [];
    captureTranscriptRef.current = '';
    clearPlaybackArtifact();
    setStatus((prev) => ({ ...prev, state: 'idle', transmitting: false, listening: false }));
  }, [attemptPlayback, clearPlaybackArtifact, createPlaybackArtifact, pauseRecognition, pushDebug, resumeRecognition]);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let reconnectTimer: number | null = null;
    let fallbackPollTimer: number | null = null;

    const clearFallbackPolling = () => {
      if (fallbackPollTimer) {
        window.clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
    };

    const startFallbackPolling = () => {
      if (fallbackPollTimer) return;
      fallbackPollTimer = window.setInterval(() => {
        void loadStatus();
      }, 3500);
    };

    const connect = async () => {
      await loadStatus();
      try {
        const latestConfig = await fetchHandsfreeConfig();
        setConfig(latestConfig);
        setConfigError(null);
      } catch (err) {
        setConfigError(err instanceof Error ? err.message : 'Failed to load phrase config');
      }

      unsubscribe = connectHandsfreeEvents(
        (evt) => {
          if (evt.type === 'status') {
            clearFallbackPolling();
            const wasTransmitting = transmittingRef.current;
            const isTransmitting = Boolean(evt.payload.transmitting);

            if (HANDSFREE_CAPTURE_MODE === 'google-stt') {
              if (!wasTransmitting && isTransmitting && streamRef.current) {
                void startRecordingFromStream(streamRef.current, { manageStatus: false }).catch((err) => {
                  const message = err instanceof Error ? err.message : 'Failed to start local playback capture';
                  setCaptureError(message);
                  pushDebug(`Google STT local record failed: ${message}`);
                });
              }

              if (wasTransmitting && !isTransmitting && recorderRef.current && recorderRef.current.state !== 'inactive') {
                void stopRecording({ playback: true }).catch((err) => {
                  const message = err instanceof Error ? err.message : 'Failed to stop recording/playback';
                  setCaptureError(message);
                  pushDebug(`Google STT playback flow failed: ${message}`);
                });
              }
            }

            setStatus((prev) => ({ ...prev, ...evt.payload }));
            if (evt.payload.startPhrase && evt.payload.endPhrase) {
              setConfig({ startPhrase: evt.payload.startPhrase, endPhrase: evt.payload.endPhrase });
            }
            setServerOnline(true);
            setServerError(null);
          }
        },
        (err) => {
          setServerOnline(false);
          setServerError(err);
          startFallbackPolling();
          if (reconnectTimer) window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(connect, 1500);
        },
      );
    };

    void connect();

    return () => {
      if (unsubscribe) unsubscribe();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      clearFallbackPolling();
    };
  }, [loadStatus, pushDebug, startRecordingFromStream, stopRecording]);

  useEffect(() => {
    if (HANDSFREE_CAPTURE_MODE !== 'web-speech') {
      setSpeechRecognitionState('idle');
      setSpeechRecognitionError(null);
      return;
    }

    if (!speechRecognitionSupported) {
      setSpeechRecognitionState('unsupported');
      return;
    }

    if (!status.listening) {
      setSpeechRecognitionState('idle');
      setSpeechRecognitionError(null);
      return;
    }

    const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      setSpeechRecognitionState('unsupported');
      return;
    }

    const recognition = new RecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onstart = () => {
      setSpeechRecognitionState('listening');
      setSpeechRecognitionError(null);
      pushDebug('SpeechRecognition listening');
    };

    recognition.onresult = (event) => {
      if (recognitionPauseRequestedRef.current || !listeningRef.current) return;

      const text = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();

      if (!text) return;

      if (captureActiveRef.current) {
        captureTranscriptRef.current = text;
      }

      setLastHeardTranscript(text);
      setStatus((prev) => ({ ...prev, last_transcript: text }));
      const normalized = normalizeTranscript(text);
      const activeStartPhrase = configRef.current.startPhrase;
      const activeEndPhrase = configRef.current.endPhrase;
      const hasStartPhrase = phraseInNormalizedText(normalized.spaced, activeStartPhrase);
      const hasEndPhrase = phraseInNormalizedText(normalized.spaced, activeEndPhrase);
      const now = Date.now();

      if (now < phraseCooldownUntilRef.current) return;

      if (hasEndPhrase && captureActiveRef.current) {
        phraseCooldownUntilRef.current = now + 1000;
        pushDebug(`Wake phrase END detected: ${activeEndPhrase}`);

        const summary = compactHandsfreeSummary(captureTranscriptRef.current || text);
        if (summary) {
          completedSummaryIdRef.current += 1;
          setCompletedSummary({ id: completedSummaryIdRef.current, text: summary });
        }

        void stopRecording({ playback: true }).catch((err) => {
          const message = err instanceof Error ? err.message : 'Failed to stop recording/playback';
          setCaptureError(message);
          pushDebug(`END phrase flow failed: ${message}`);
        });
        return;
      }

      if (hasStartPhrase && !hasEndPhrase && listeningRef.current && !captureActiveRef.current) {
        phraseCooldownUntilRef.current = now + 1000;
        pushDebug(`Wake phrase START detected: ${activeStartPhrase}`);
        void startRecording().catch((err) => {
          const message = err instanceof Error ? err.message : 'Failed to start recording';
          setCaptureError(message);
          pushDebug(`START phrase record failed: ${message}`);
        });
      }
    };

    recognition.onerror = (event) => {
      const message = event?.error || event?.message || 'speech recognition error';
      setSpeechRecognitionState('error');
      setSpeechRecognitionError(message);
      pushDebug(`SpeechRecognition error: ${message}`);
    };

    recognition.onend = () => {
      if (recognitionStopRequestedRef.current || !listeningRef.current) {
        setSpeechRecognitionState('idle');
        return;
      }

      if (recognitionPauseRequestedRef.current) {
        setSpeechRecognitionState('idle');
        return;
      }

      setSpeechRecognitionState('starting');
      window.setTimeout(() => {
        try {
          recognition.start();
        } catch {
          // Browser can throw if start() overlaps with internal state transitions.
        }
      }, 250);
    };

    recognitionRef.current = recognition;
    recognitionStopRequestedRef.current = false;
    recognitionPauseRequestedRef.current = false;
    recognitionResumeAfterPauseRef.current = false;
    setSpeechRecognitionState('starting');

    try {
      recognition.start();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start speech recognition';
      setSpeechRecognitionState('error');
      setSpeechRecognitionError(message);
      pushDebug(`SpeechRecognition failed to start: ${message}`);
    }

    return () => {
      recognitionStopRequestedRef.current = true;
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      try {
        recognition.stop();
      } catch {
        recognition.abort?.();
      }
      recognitionRef.current = null;
      setSpeechRecognitionState('idle');
    };
  }, [pushDebug, speechRecognitionSupported, startRecording, status.listening, stopRecording]);

  const start = useCallback(async (opts?: { inputDeviceId?: string; outputDeviceId?: string }) => {
    try {
      setCaptureError(null);
      inputDeviceIdRef.current = opts?.inputDeviceId;
      outputDeviceIdRef.current = opts?.outputDeviceId;
      clearPlaybackArtifact();

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser does not support microphone capture (getUserMedia unavailable).');
      }

      const constraints: MediaStreamConstraints = {
        audio: opts?.inputDeviceId ? { deviceId: { exact: opts.inputDeviceId } } : true,
      };

      pushDebug(`START arm preflight getUserMedia input=${opts?.inputDeviceId || 'default'}`);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      const tracks = stream.getAudioTracks();
      pushDebug(`Arm preflight tracks=${tracks.length} active=${stream.active}`);

      if (!tracks.length || tracks.every((track) => track.readyState !== 'live')) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('No live audio tracks available from selected microphone.');
      }

      stream.getTracks().forEach((track) => track.stop());

      if (HANDSFREE_CAPTURE_MODE === 'google-stt') {
        const browserPayload = await startHandsfreeBrowserSession();
        await startGoogleSttCapture(opts?.inputDeviceId);
        setStatus((prev) => ({ ...prev, ...(browserPayload as Partial<HandsfreeStatus>), state: 'listening', listening: true, transmitting: false }));
        pushDebug('START armed in google-stt mode');
      } else {
        const latest = await startHandsfree();
        setStatus({ ...latest, state: 'listening', listening: true, transmitting: false });
        pushDebug('START armed (web-speech mode)');
      }
      setServerOnline(true);
      setServerError(null);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start handsfree';
      setServerOnline(false);
      setServerError(message);
      setCaptureError(message);
      pushDebug(`START failed: ${message}`);
      releaseCapture();
      return false;
    }
  }, [clearPlaybackArtifact, pushDebug, releaseCapture, startGoogleSttCapture]);

  const setOutputDevice = useCallback((outputDeviceId?: string) => {
    outputDeviceIdRef.current = outputDeviceId;
  }, []);

  const stop = useCallback(async () => {
    try {
      if (HANDSFREE_CAPTURE_MODE === 'google-stt') {
        await stopGoogleSttCapture();
        const payload = await stopHandsfreeBrowserSession();
        setStatus((prev) => ({ ...prev, ...(payload as Partial<HandsfreeStatus>), state: 'idle', listening: false, transmitting: false }));
      } else {
        await stopRecording({ playback: false });
        const latest = await stopHandsfree();
        setStatus({ ...latest, state: 'idle', listening: false, transmitting: false });
      }
      setServerOnline(true);
      setServerError(null);
      setCaptureError(null);
      pushDebug('STOP ok (manual disarm)');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to stop handsfree';
      setServerOnline(false);
      setServerError(message);
      setCaptureError(message);
      pushDebug(`STOP failed: ${message}`);
      return false;
    }
  }, [pushDebug, stopGoogleSttCapture, stopRecording]);

  const saveConfig = useCallback(async (nextConfig: HandsfreeConfig) => {
    try {
      setConfigSaving(true);
      setConfigError(null);
      const updated = await updateHandsfreeConfig(nextConfig);
      setConfig(updated);
      setStatus((prev) => ({ ...prev, ...updated }));
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save phrase config';
      setConfigError(message);
      return false;
    } finally {
      setConfigSaving(false);
    }
  }, []);

  useEffect(() => () => {
    releaseCapture();
    clearPlaybackArtifact();
  }, [clearPlaybackArtifact, releaseCapture]);

  const transmitting = useMemo(() => status.state === 'triggered' || status.state === 'transmitting', [status.state]);

  return {
    status,
    serverOnline,
    serverError,
    captureError,
    captureActive,
    debugLog,
    config,
    configSaving,
    configError,
    speechRecognitionSupported,
    speechRecognitionState,
    speechRecognitionError,
    lastHeardTranscript,
    completedSummary,
    sttDebug,
    playbackState,
    playbackError,
    playbackReady,
    start,
    stop,
    saveConfig,
    refresh: loadStatus,
    transmitting,
    playRecording,
    setOutputDevice,
  };
}
