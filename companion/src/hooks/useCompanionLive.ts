import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCompanionDeviceId } from '../lib/deviceId';

export type CompanionLiveTurn = {
  ts: string;
  speaker: string;
  speakerRole?: 'OFFICER' | 'SUSPECT';
  sourceLang: string;
  targetLang: string;
  primaryLang?: string;
  altLangs?: string[];
  transcript: string;
  translation: string;
};

type CompanionFeedSnapshot<T> = {
  sessionId: string;
  turns: T[];
  status: string;
  lastUpdated: string | null;
};

const SESSION_ID = 'active';
const LIVE_SNAPSHOT_URL = `/police-api/companion/live/latest?sessionId=${SESSION_ID}`;

const DEFAULT_TRANSLATION_SNAPSHOT: CompanionFeedSnapshot<CompanionLiveTurn> = {
  sessionId: SESSION_ID,
  turns: [],
  status: 'idle',
  lastUpdated: null,
};

export function useCompanionLive() {
  const [translationSnapshot, setTranslationSnapshot] = useState(DEFAULT_TRANSLATION_SNAPSHOT);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const deviceIdRef = useRef<string>(getCompanionDeviceId());
  const isMirrorRef = useRef<boolean>(false);

  const applyTranslationSnapshot = useCallback((payload: Partial<CompanionFeedSnapshot<CompanionLiveTurn>> | null | undefined) => {
    if (!payload) return;
    setTranslationSnapshot((current) => ({
      sessionId: payload.sessionId || current.sessionId,
      turns: Array.isArray(payload.turns) ? payload.turns : current.turns,
      status: typeof payload.status === 'string' ? payload.status : current.status,
      lastUpdated: typeof payload.lastUpdated === 'string' || payload.lastUpdated === null ? payload.lastUpdated : current.lastUpdated,
    }));
  }, []);

  const loadLatest = useCallback(async () => {
    const translationResponse = await fetch(LIVE_SNAPSHOT_URL, { cache: 'no-store' });
    if (!translationResponse.ok) throw new Error('Failed loading live snapshot');

    const translationPayload = (await translationResponse.json()) as CompanionFeedSnapshot<CompanionLiveTurn>;
    applyTranslationSnapshot(translationPayload);
    return translationPayload;
  }, [applyTranslationSnapshot]);

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const disconnect = useCallback(() => {
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }
  }, []);

  const connect = useCallback(async () => {
    clearRetry();
    disconnect();
    setLoading(true);

    try {
      await loadLatest();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed loading live snapshot');
    }

    try {
      const clientType = isMirrorRef.current ? 'viewer' : 'phone';
      const source = new EventSource(
        `/police-api/companion/stream?sessionId=${SESSION_ID}&deviceId=${encodeURIComponent(deviceIdRef.current)}&clientType=${clientType}`,
      );
      sourceRef.current = source;

      source.addEventListener('open', () => {
        setConnected(true);
        setLoading(false);
        setError(null);
        void loadLatest().catch(() => undefined);
      });

      source.addEventListener('translator:update', (event) => {
        const payload = JSON.parse((event as MessageEvent).data) as CompanionFeedSnapshot<CompanionLiveTurn>;
        applyTranslationSnapshot(payload);
      });

      source.addEventListener('translator:status', (event) => {
        const payload = JSON.parse((event as MessageEvent).data) as CompanionFeedSnapshot<CompanionLiveTurn>;
        applyTranslationSnapshot(payload);
      });

      source.addEventListener('transcription:update', () => {
        // Intentionally ignored on companion. Phone live view only mirrors translator feed.
      });

      source.addEventListener('transcription:status', () => {
        // Intentionally ignored on companion. Phone live view only mirrors translator feed.
      });

      source.onerror = () => {
        setConnected(false);
        setLoading(false);
        setError('Disconnected');
        disconnect();
        clearRetry();
        retryTimerRef.current = window.setTimeout(() => {
          void connect();
        }, 3000);
      };
    } catch (err) {
      setConnected(false);
      setLoading(false);
      setError(err instanceof Error ? err.message : 'Disconnected');
    }
  }, [applyTranslationSnapshot, clearRetry, disconnect, loadLatest]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mirrorParam = (params.get('mirror') || '').trim().toLowerCase();
    isMirrorRef.current = mirrorParam === '1' || mirrorParam === 'true' || mirrorParam === 'yes';

    void connect();
    return () => {
      clearRetry();
      disconnect();
    };
  }, [clearRetry, connect, disconnect]);

  const retry = useCallback(() => {
    setError(null);
    void connect();
  }, [connect]);

  const status = translationSnapshot.status;
  const lastUpdated = translationSnapshot.lastUpdated;

  return useMemo(() => ({
    sessionId: translationSnapshot.sessionId,
    translationTurns: translationSnapshot.turns,
    transcriptionTurns: translationSnapshot.turns,
    status,
    lastUpdated,
    connected,
    loading,
    error,
    retry,
  }), [translationSnapshot, status, lastUpdated, connected, loading, error, retry]);
}
