import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PcmCaptureController, startPcm16Capture } from '@/lib/pcmCapture';

export interface TranslatorDevice {
  id: string;
  name: string;
  maxInputChannels: number;
  defaultSampleRate: number;
}

export interface TranslatorSegment {
  ts: string;
  text: string;
  language: string;
  is_foreign: boolean;
  translation?: string | null;
  speakerRole?: 'OFFICER' | 'SUSPECT';
  primaryLang?: 'en-US' | 'hi-IN';
  altLangs?: string[];
}

export type TranslatorSpeakerRole = 'OFFICER' | 'SUSPECT';

export interface TranslatorStatus {
  running: boolean;
  state: string;
  device?: string | null;
  session_id?: string | null;
  started_at?: string | null;
  stopped_at?: string | null;
  last_error?: string | null;
  last_transcript: string;
  last_language?: string | null;
  last_translation?: string | null;
  segments_total: number;
  foreign_segments_total: number;
  transcript_path?: string | null;
  foreign_path?: string | null;
  source?: string | null;
}

export type TranslatorMode = 'demo' | 'live';

export interface TranslatorAdvancedSettings {
  windowMs: number;
  stepMs: number;
  silenceMs: number;
  minChars: number;
  translateOnStopOnly: boolean;
}

function normalizeForDedup(value: string): string {
  return value.toLocaleLowerCase().trim().replace(/\s+/gu, ' ');
}

function getOverlapRatio(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const counts = new Map<string, number>();
  for (const token of a) counts.set(token, (counts.get(token) || 0) + 1);
  let overlap = 0;
  for (const token of b) {
    const count = counts.get(token) || 0;
    if (count > 0) {
      overlap += 1;
      counts.set(token, count - 1);
    }
  }
  return overlap / Math.max(a.length, b.length);
}

function appendWithDedup(previous: string, incoming: string): { text: string; appended: boolean; dropped: boolean } {
  const prevRaw = previous.trim();
  const nextRaw = incoming.trim();
  if (!nextRaw) return { text: prevRaw, appended: false, dropped: true };
  if (!prevRaw) return { text: nextRaw, appended: true, dropped: false };

  const prevNorm = normalizeForDedup(prevRaw);
  const nextNorm = normalizeForDedup(nextRaw);
  if (!nextNorm) return { text: prevRaw, appended: false, dropped: true };

  if (prevNorm === nextNorm || prevNorm.includes(nextNorm) || nextNorm.includes(prevNorm)) {
    return { text: prevRaw, appended: false, dropped: true };
  }

  const prevTokens = prevNorm.split(' ');
  const nextTokens = nextNorm.split(' ');
  const overlapRatio = getOverlapRatio(prevTokens, nextTokens);
  if (overlapRatio >= 0.7) {
    return { text: prevRaw, appended: false, dropped: true };
  }

  let overlapTokens = 0;
  const maxOverlap = Math.min(prevTokens.length, nextTokens.length);
  for (let size = maxOverlap; size >= 1; size -= 1) {
    const prevSlice = prevTokens.slice(prevTokens.length - size).join(' ');
    const nextSlice = nextTokens.slice(0, size).join(' ');
    if (prevSlice === nextSlice) {
      overlapTokens = size;
      break;
    }
  }

  if (overlapTokens >= nextTokens.length) {
    return { text: prevRaw, appended: false, dropped: true };
  }

  if (overlapTokens > 0) {
    const rawTokens = nextRaw.split(/\s+/u);
    const suffix = rawTokens.slice(overlapTokens).join(' ').trim();
    if (!suffix) return { text: prevRaw, appended: false, dropped: true };
    return { text: `${prevRaw} ${suffix}`.replace(/\s+/gu, ' ').trim(), appended: true, dropped: false };
  }

  return { text: `${prevRaw} ${nextRaw}`.replace(/\s+/gu, ' ').trim(), appended: true, dropped: false };
}

const TRANSLATOR_API_PREFIX = '/police-api/translator';
const translatorApi = (path: string) => `${TRANSLATOR_API_PREFIX}${path}`;
const TRANSLATOR_SETTINGS_KEY = 'translator.advanced.settings.v1';
const TRANSLATOR_MODE_KEY = 'translator.mode.v1';
const DEFAULT_ADVANCED_SETTINGS: TranslatorAdvancedSettings = {
  windowMs: 2000,
  stepMs: 500,
  silenceMs: 900,
  minChars: 20,
  translateOnStopOnly: false,
};

const EMPTY_STATUS: TranslatorStatus = {
  running: false,
  state: 'idle',
  last_transcript: '',
  segments_total: 0,
  foreign_segments_total: 0,
  source: 'browser',
};

const TRANSLATOR_STT_LANGUAGE_HINTS = String(import.meta.env.VITE_TRANSLATOR_STT_LANGUAGE_HINTS || 'en-US,hi-IN,ar-SA')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

export interface TranslatorSession {
  sessionId: string;
  transcriptPath: string;
  foreignPath: string;
  segments: number;
  foreignSegments: number;
  updatedAt: string;
  transcriptText: string;
  foreignText: string;
}

export interface TranslatorAudioChunkPayload {
  audioBase64: string;
  audio_chunk_base64?: string;
  mimeType?: string;
  mime_type?: string;
  encoding?: string;
  sampleRateHz?: number;
  sample_rate_hz?: number;
  languageHints?: string[];
  language_hints?: string[];
  languageCodes?: string[];
  language_codes?: string[];
  language?: string;
  languageCode?: string;
  language_code?: string;
  ts?: string;
}

type TranslatorProcessPayload = {
  text?: string;
  ts?: string;
  transcribeOnly?: boolean;
  finalize?: boolean;
  speakerRole?: TranslatorSpeakerRole;
  primaryLang?: 'en-US' | 'hi-IN';
  altLangs?: string[];
} & Partial<TranslatorAudioChunkPayload>;

const TRANSLATOR_ALT_LANGS: Array<'en-US' | 'hi-IN'> = ['en-US', 'hi-IN'];

function primaryLangForRole(role: TranslatorSpeakerRole): 'en-US' | 'hi-IN' {
  return role === 'SUSPECT' ? 'hi-IN' : 'en-US';
}

function parseMode(): TranslatorMode {
  if (typeof window === 'undefined') return 'demo';
  const raw = window.localStorage.getItem(TRANSLATOR_MODE_KEY);
  return raw === 'live' ? 'live' : 'demo';
}

function parseAdvancedSettings(): TranslatorAdvancedSettings {
  if (typeof window === 'undefined') return DEFAULT_ADVANCED_SETTINGS;
  try {
    const raw = window.localStorage.getItem(TRANSLATOR_SETTINGS_KEY);
    if (!raw) return DEFAULT_ADVANCED_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<TranslatorAdvancedSettings>;
    return {
      windowMs: Math.max(500, Number(parsed.windowMs || DEFAULT_ADVANCED_SETTINGS.windowMs)),
      stepMs: Math.max(100, Number(parsed.stepMs || DEFAULT_ADVANCED_SETTINGS.stepMs)),
      silenceMs: Math.max(200, Number(parsed.silenceMs || DEFAULT_ADVANCED_SETTINGS.silenceMs)),
      minChars: Math.max(1, Number(parsed.minChars || DEFAULT_ADVANCED_SETTINGS.minChars)),
      translateOnStopOnly: Boolean(parsed.translateOnStopOnly),
    };
  } catch {
    return DEFAULT_ADVANCED_SETTINGS;
  }
}

export function useTranslator() {
  const speechSupported = typeof window !== 'undefined'
    && Boolean(window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    && Boolean(navigator.mediaDevices?.getUserMedia);

  const [devices, setDevices] = useState<TranslatorDevice[]>([]);
  const [status, setStatus] = useState<TranslatorStatus>(EMPTY_STATUS);
  const [segments, setSegments] = useState<TranslatorSegment[]>([]);
  const [latestSession, setLatestSession] = useState<TranslatorSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captureActive, setCaptureActive] = useState(false);
  const [captureStartedAt, setCaptureStartedAt] = useState<number | null>(null);
  const [advancedSettings, setAdvancedSettingsState] = useState<TranslatorAdvancedSettings>(parseAdvancedSettings);
  const [mode, setModeState] = useState<TranslatorMode>(parseMode);
  const [captureDebug, setCaptureDebug] = useState<{ lastTranscript: string; lastChunkBytes: number; lastChunkMs: number }>({
    lastTranscript: '',
    lastChunkBytes: 0,
    lastChunkMs: 0,
  });

  const esRef = useRef<EventSource | null>(null);
  const runningRef = useRef(false);
  const lastSubmittedRef = useRef('');
  const streamRef = useRef<MediaStream | null>(null);
  const pcmControllerRef = useRef<PcmCaptureController | null>(null);
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());
  const settingsRef = useRef<TranslatorAdvancedSettings>(advancedSettings);
  const aggregateTextRef = useRef('');
  const flushTimerRef = useRef<number | null>(null);
  const pendingTsRef = useRef<string | undefined>(undefined);
  const languageBuffersRef = useRef<Record<string, { transcript: string; translation: string }>>({});
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const demoBlobPartsRef = useRef<Blob[]>([]);
  const demoSegmentsQueueRef = useRef<Array<{ blob: Blob; ts: string; speakerRole: TranslatorSpeakerRole }>>([]);
  const demoCurrentSegmentTsRef = useRef<string>(new Date().toISOString());
  const demoCurrentSegmentRoleRef = useRef<TranslatorSpeakerRole>('OFFICER');
  const demoPendingRoleRef = useRef<TranslatorSpeakerRole | null>(null);
  const demoFinalizingRef = useRef(false);
  const demoStopResolverRef = useRef<(() => void) | null>(null);
  const [currentRole, setCurrentRoleState] = useState<TranslatorSpeakerRole>('OFFICER');
  const currentRoleRef = useRef<TranslatorSpeakerRole>('OFFICER');

  useEffect(() => {
    settingsRef.current = advancedSettings;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TRANSLATOR_SETTINGS_KEY, JSON.stringify(advancedSettings));
    }
  }, [advancedSettings]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TRANSLATOR_MODE_KEY, mode);
    }
  }, [mode]);

  const setCurrentRole = useCallback((role: TranslatorSpeakerRole) => {
    const normalized: TranslatorSpeakerRole = role === 'SUSPECT' ? 'SUSPECT' : 'OFFICER';
    currentRoleRef.current = normalized;
    setCurrentRoleState(normalized);
    if (captureActive && mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      demoPendingRoleRef.current = normalized;
      mediaRecorderRef.current.stop();
      return;
    }
    demoCurrentSegmentRoleRef.current = normalized;
  }, [captureActive]);

  const setMode = useCallback((next: TranslatorMode) => {
    setModeState(next === 'live' ? 'live' : 'demo');
  }, []);

  const setAdvancedSettings = useCallback((next: TranslatorAdvancedSettings) => {
    const normalized: TranslatorAdvancedSettings = {
      windowMs: Math.max(500, Math.round(next.windowMs)),
      stepMs: Math.max(100, Math.round(next.stepMs)),
      silenceMs: Math.max(200, Math.round(next.silenceMs)),
      minChars: Math.max(1, Math.round(next.minChars)),
      translateOnStopOnly: Boolean(next.translateOnStopOnly),
    };
    setAdvancedSettingsState(normalized);
  }, []);

  const fetchDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setDevices([]);
      return;
    }

    const listed = await navigator.mediaDevices.enumerateDevices();
    const inputs = listed.filter((d) => d.kind === 'audioinput');
    setDevices(
      inputs.map((d, i) => ({
        id: d.deviceId,
        name: d.label || `Microphone ${i + 1}`,
        maxInputChannels: 1,
        defaultSampleRate: 0,
      })),
    );
  }, []);

  const fetchStatus = useCallback(async () => {
    const response = await fetch(translatorApi('/status'));
    if (!response.ok) throw new Error('Failed loading translator status');
    const payload = await response.json();
    setStatus({ ...EMPTY_STATUS, ...payload });
  }, []);

  const fetchLatestSession = useCallback(async () => {
    const response = await fetch(translatorApi('/sessions/latest'));
    if (response.status === 404) {
      setLatestSession(null);
      return;
    }
    if (!response.ok) throw new Error('Failed loading latest transcript session');
    const payload = await response.json();
    setLatestSession(payload as TranslatorSession);
  }, []);

  const sendSegment = useCallback(async (payload: TranslatorProcessPayload) => {
    const normalizedText = payload.text?.trim() || '';
    const audioBase64 = payload.audioBase64?.trim() || payload.audio_chunk_base64?.trim() || '';
    if (!normalizedText && !audioBase64) return;
    if (!payload.transcribeOnly && normalizedText && normalizedText === lastSubmittedRef.current) return;

    if (!payload.transcribeOnly && normalizedText) {
      lastSubmittedRef.current = normalizedText;
    }

    const languageHints = payload.languageHints
      ?? payload.language_hints
      ?? payload.languageCodes
      ?? payload.language_codes
      ?? (audioBase64 ? TRANSLATOR_STT_LANGUAGE_HINTS : undefined);

    const speakerRole = payload.speakerRole || currentRoleRef.current;
    const primaryLang = payload.primaryLang || primaryLangForRole(speakerRole);
    const altLangs = payload.altLangs || [...TRANSLATOR_ALT_LANGS];

    const requestPayload: TranslatorProcessPayload = {
      ...payload,
      text: normalizedText || undefined,
      speakerRole,
      primaryLang,
      altLangs,
      languageHints: [primaryLang, ...altLangs.filter((lang) => lang !== primaryLang)],
      language_hints: [primaryLang, ...altLangs.filter((lang) => lang !== primaryLang)],
      languageCodes: [primaryLang, ...altLangs.filter((lang) => lang !== primaryLang)],
      language_codes: [primaryLang, ...altLangs.filter((lang) => lang !== primaryLang)],
      language: primaryLang,
      languageCode: primaryLang,
      language_code: primaryLang,
      ts: payload.ts || new Date().toISOString(),
    };

    const response = await fetch(translatorApi('/browser/process'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestPayload),
    });
    if (!response.ok) {
      throw new Error('Failed to process transcript segment');
    }
    return response.json() as Promise<Record<string, unknown>>;
  }, []);

  const clearFlushTimer = useCallback(() => {
    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  const flushAggregate = useCallback(async (force = false) => {
    clearFlushTimer();
    const text = aggregateTextRef.current.trim();
    if (!text) return;

    const { minChars } = settingsRef.current;
    if (!force && text.length < minChars) return;

    aggregateTextRef.current = '';
    const ts = pendingTsRef.current;
    pendingTsRef.current = undefined;
    await sendSegment({ text, ts });
  }, [clearFlushTimer, sendSegment]);

  const scheduleFlush = useCallback(() => {
    clearFlushTimer();
    const { silenceMs, translateOnStopOnly } = settingsRef.current;
    if (translateOnStopOnly) return;
    flushTimerRef.current = window.setTimeout(() => {
      sendQueueRef.current = sendQueueRef.current.then(() => flushAggregate(false));
    }, silenceMs);
  }, [clearFlushTimer, flushAggregate]);

  const blobToBase64 = useCallback(async (blob: Blob): Promise<string> => {
    const arrayBuffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }, []);

  const stopDemoAudioCapture = useCallback(async () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      demoFinalizingRef.current = true;
      await new Promise<void>((resolve) => {
        demoStopResolverRef.current = resolve;
        recorder.stop();
      });
    }
    mediaRecorderRef.current = null;

    const stream = streamRef.current;
    if (stream) stream.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCaptureActive(false);
    setCaptureStartedAt(null);

    const queued = [...demoSegmentsQueueRef.current];
    demoSegmentsQueueRef.current = [];
    for (const [index, item] of queued.entries()) {
      if (!item.blob || item.blob.size === 0) continue;
      const audioBase64 = await blobToBase64(item.blob);
      const primaryLang = primaryLangForRole(item.speakerRole);
      await sendSegment({
        audioBase64,
        mimeType: item.blob.type || 'audio/webm',
        finalize: index === queued.length - 1,
        ts: item.ts,
        speakerRole: item.speakerRole,
        primaryLang,
        altLangs: [...TRANSLATOR_ALT_LANGS],
        languageHints: [primaryLang, ...TRANSLATOR_ALT_LANGS.filter((lang) => lang !== primaryLang)],
      });
    }
    demoFinalizingRef.current = false;
  }, [blobToBase64, sendSegment]);

  const startDemoAudioCapture = useCallback(async (deviceId?: string) => {
    if (captureActive || !runningRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Browser microphone capture is unavailable (getUserMedia missing).');

    const constraints: MediaStreamConstraints = {
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    demoBlobPartsRef.current = [];
    demoSegmentsQueueRef.current = [];
    demoCurrentSegmentTsRef.current = new Date().toISOString();
    demoCurrentSegmentRoleRef.current = currentRoleRef.current;
    demoPendingRoleRef.current = null;
    demoFinalizingRef.current = false;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) demoBlobPartsRef.current.push(event.data);
    };
    recorder.onstop = () => {
      const segmentBlob = new Blob(demoBlobPartsRef.current, { type: recorder.mimeType || 'audio/webm' });
      demoBlobPartsRef.current = [];
      demoSegmentsQueueRef.current.push({
        blob: segmentBlob,
        ts: demoCurrentSegmentTsRef.current,
        speakerRole: demoCurrentSegmentRoleRef.current,
      });

      if (demoFinalizingRef.current || !runningRef.current) {
        demoStopResolverRef.current?.();
        demoStopResolverRef.current = null;
        return;
      }

      const nextRole = demoPendingRoleRef.current || currentRoleRef.current;
      demoPendingRoleRef.current = null;
      demoCurrentSegmentRoleRef.current = nextRole;
      demoCurrentSegmentTsRef.current = new Date().toISOString();
      recorder.start();
    };
    recorder.onerror = () => {
      demoStopResolverRef.current?.();
      demoStopResolverRef.current = null;
    };
    recorder.start();
    mediaRecorderRef.current = recorder;
    streamRef.current = stream;
    setCaptureActive(true);
    setCaptureStartedAt(Date.now());
    setStatus((prev) => ({ ...prev, running: true, state: 'recording' }));
  }, [captureActive]);

  const stopAudioCapture = useCallback(async () => {
    const controller = pcmControllerRef.current;
    pcmControllerRef.current = null;
    if (controller) {
      await controller.stop();
    }

    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    streamRef.current = null;

    await sendQueueRef.current;
    await flushAggregate(true);
    clearFlushTimer();
    setCaptureActive(false);
    setCaptureStartedAt(null);
  }, [clearFlushTimer, flushAggregate]);

  const startAudioCapture = useCallback(async (deviceId?: string) => {
    if (captureActive || !runningRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Browser microphone capture is unavailable (getUserMedia missing).');
    }

    const constraints: MediaStreamConstraints = {
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const tracks = stream.getAudioTracks();
    if (!tracks.length || tracks.every((track) => track.readyState !== 'live')) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error('No live audio track from selected microphone.');
    }
    stream.getTracks().forEach((track) => track.stop());

    const controller = await startPcm16Capture({
      deviceId,
      targetSampleRate: 16_000,
      windowMs: settingsRef.current.windowMs,
      stepMs: settingsRef.current.stepMs,
      onChunk: async (chunkPayload) => {
        sendQueueRef.current = sendQueueRef.current.then(async () => {
          const response = await sendSegment({ ...chunkPayload, transcribeOnly: true }) as Record<string, unknown> | undefined;
          const transcript = String((response?.transcript || response?.text || '')).trim();
          if (transcript) {
            const detectedLanguage = String(
              response?.language
              || response?.language_code
              || response?.detected_language
              || chunkPayload.language
              || chunkPayload.languageCode
              || chunkPayload.language_code
              || 'und',
            );
            const existingBuffer = languageBuffersRef.current[detectedLanguage] || { transcript: '', translation: '' };
            const merged = appendWithDedup(existingBuffer.transcript, transcript);
            languageBuffersRef.current[detectedLanguage] = {
              ...existingBuffer,
              transcript: merged.text,
            };
            if (merged.appended) {
              const normalizedExisting = normalizeForDedup(existingBuffer.transcript);
              const normalizedMerged = normalizeForDedup(merged.text);
              let delta = transcript;
              if (normalizedExisting && normalizedMerged.startsWith(normalizedExisting)) {
                delta = merged.text.slice(existingBuffer.transcript.length).trim() || transcript;
              }
              const existing = aggregateTextRef.current.trim();
              aggregateTextRef.current = existing ? `${existing} ${delta}`.replace(/\s+/gu, ' ').trim() : delta;
            }
            pendingTsRef.current = chunkPayload.ts;
            scheduleFlush();
          }
          setCaptureDebug((prev) => ({
            lastTranscript: transcript || prev.lastTranscript,
            lastChunkBytes: chunkPayload.chunkBytes || prev.lastChunkBytes,
            lastChunkMs: chunkPayload.chunkDurationMs || prev.lastChunkMs,
          }));
        });
        await sendQueueRef.current;
      },
      onError: (err) => {
        setError(err.message);
      },
    });

    streamRef.current = null;
    pcmControllerRef.current = controller;
    setCaptureActive(true);
    setCaptureStartedAt(Date.now());
    setStatus((prev) => ({ ...prev, running: true, state: 'recording' }));
  }, [captureActive, scheduleFlush, sendSegment]);

  const connectEvents = useCallback(() => {
    if (esRef.current) esRef.current.close();
    const source = new EventSource(translatorApi('/events'));
    esRef.current = source;

    source.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data);
        if (event.type === 'translator_status' && event.payload) {
          setStatus((prev) => ({ ...prev, ...event.payload }));
          return;
        }
        if (event.type === 'translator_segment' && event.payload) {
          setSegments((prev) => {
            const next = event.payload as TranslatorSegment;
            const langKey = next.language || 'und';
            const previousBuffer = languageBuffersRef.current[langKey] || { transcript: '', translation: '' };
            const dedupedText = appendWithDedup(previousBuffer.transcript, next.text || '');
            const dedupedTranslation = appendWithDedup(previousBuffer.translation, next.translation || '');

            if (!dedupedText.appended && !dedupedTranslation.appended) {
              return prev;
            }

            languageBuffersRef.current[langKey] = {
              transcript: dedupedText.text,
              translation: dedupedTranslation.text,
            };

            const normalizedNext: TranslatorSegment = {
              ...next,
              text: dedupedText.text || next.text,
              translation: dedupedTranslation.text || next.translation,
            };

            return [...prev.slice(-199), normalizedNext];
          });
        }
      } catch {
        // ignore malformed event
      }
    };

    source.onerror = () => {
      setError('Translator event stream disconnected');
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchDevices(), fetchStatus(), fetchLatestSession()])
      .then(() => {
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Translator unavailable');
      })
      .finally(() => {
        setLoading(false);
      });

    connectEvents();

    return () => {
      if (esRef.current) esRef.current.close();
      runningRef.current = false;
      void stopAudioCapture();
      void stopDemoAudioCapture();
    };
  }, [connectEvents, fetchDevices, fetchStatus, fetchLatestSession, stopAudioCapture, stopDemoAudioCapture]);

  const start = useCallback(async (selectedMode?: TranslatorMode, deviceId?: string) => {
    setError(null);
    setSegments([]);
    lastSubmittedRef.current = '';
    aggregateTextRef.current = '';
    languageBuffersRef.current = {};
    pendingTsRef.current = undefined;
    // Preserve currently selected role across session start.
    // Previous behavior forced OFFICER on every start and caused SUSPECT turns
    // to be mislabeled until the operator toggled role again.
    clearFlushTimer();

    const startResponse = await fetch(translatorApi('/browser/start'), { method: 'POST' });
    if (!startResponse.ok) throw new Error('Failed starting browser translator session');
    const startPayload = await startResponse.json();

    runningRef.current = true;
    setStatus((prev) => ({ ...prev, ...EMPTY_STATUS, ...startPayload, running: true, state: 'listening' }));
    setCaptureDebug({ lastTranscript: '', lastChunkBytes: 0, lastChunkMs: 0 });

    const effectiveMode: TranslatorMode = selectedMode || mode;
    if (!speechSupported) {
      setError('Browser audio capture unsupported on this client. Manual text input mode is active.');
      return;
    }
    if (effectiveMode === 'demo') {
      await startDemoAudioCapture(deviceId);
    }
  }, [clearFlushTimer, mode, speechSupported, startDemoAudioCapture]);

  const submitManualSegment = useCallback(async (text: string) => {
    const speakerRole = currentRoleRef.current;
    const primaryLang = primaryLangForRole(speakerRole);
    await sendSegment({ text, speakerRole, primaryLang, altLangs: [...TRANSLATOR_ALT_LANGS] });
  }, [sendSegment]);

  const submitAudioChunk = useCallback(async (payload: TranslatorAudioChunkPayload) => {
    await sendSegment(payload);
  }, [sendSegment]);

  const stop = useCallback(async (selectedMode?: TranslatorMode) => {
    runningRef.current = false;
    if ((selectedMode || mode) === 'demo') {
      await stopDemoAudioCapture();
    } else {
      await stopAudioCapture();
    }

    const response = await fetch(translatorApi('/browser/stop'), { method: 'POST' });
    if (!response.ok) throw new Error('Failed stopping translator');
    const payload = await response.json();
    setStatus((prev) => ({ ...prev, ...payload, running: false, state: 'idle' }));
    await fetchLatestSession();
  }, [fetchLatestSession, mode, stopAudioCapture, stopDemoAudioCapture]);

  const loadLatestSession = useCallback(async () => {
    await fetchLatestSession();
  }, [fetchLatestSession]);

  const deleteLatestSession = useCallback(async () => {
    const response = await fetch(translatorApi('/sessions/latest'), { method: 'DELETE' });
    if (!response.ok) throw new Error('Failed deleting latest session');
    setLatestSession(null);
  }, []);

  const foreignAlertCount = (status.foreign_segments_total || 0) + (latestSession?.foreignSegments || 0);

  return useMemo(
    () => ({
      devices,
      status,
      segments,
      latestSession,
      loading,
      error,
      speechSupported,
      captureActive,
      captureStartedAt,
      foreignAlertCount,
      captureDebug,
      currentRole,
      setCurrentRole,
      mode,
      setMode,
      advancedSettings,
      setAdvancedSettings,
      refreshDevices: fetchDevices,
      loadLatestSession,
      deleteLatestSession,
      start,
      stop,
      startAudioCapture,
      stopAudioCapture,
      submitManualSegment,
      submitAudioChunk,
    }),
    [
      devices,
      status,
      segments,
      latestSession,
      loading,
      error,
      speechSupported,
      captureActive,
      captureStartedAt,
      foreignAlertCount,
      captureDebug,
      currentRole,
      setCurrentRole,
      mode,
      setMode,
      advancedSettings,
      setAdvancedSettings,
      fetchDevices,
      loadLatestSession,
      deleteLatestSession,
      start,
      stop,
      startAudioCapture,
      stopAudioCapture,
      submitManualSegment,
      submitAudioChunk,
    ],
  );
}
