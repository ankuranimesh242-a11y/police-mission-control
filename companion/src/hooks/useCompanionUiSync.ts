import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { useCompanionSession, type CompanionUiPayload } from '../context/CompanionSessionContext';

function useIsMirror(search: string) {
  return useMemo(() => {
    const params = new URLSearchParams(search);
    const mirrorParam = (params.get('mirror') || '').trim().toLowerCase();
    return mirrorParam === '1' || mirrorParam === 'true' || mirrorParam === 'yes';
  }, [search]);
}

type ScrollSyncOptions = {
  containerId: string;
  elementRef?: RefObject<HTMLElement>;
  enabled?: boolean;
  throttleMs?: number;
};

export function useCompanionScrollSync({
  containerId,
  elementRef,
  enabled = true,
  throttleMs = 80,
}: ScrollSyncOptions) {
  const { publishUiTelemetry, uiEvent } = useCompanionSession();
  const location = useLocation();
  const isMirror = useIsMirror(location.search);
  const latestScrollRef = useRef<number>(0);
  const lastSentRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || isMirror) return;
    const element = elementRef?.current ?? null;
    const target: EventTarget = element ?? window;

    const getScrollTop = () => {
      if (element) return element.scrollTop;
      return window.scrollY || document.documentElement.scrollTop || 0;
    };

    const send = (scrollTop: number) => {
      publishUiTelemetry({
        kind: 'scroll',
        route: location.pathname,
        containerId,
        scrollTop,
      });
    };

    const onScroll = () => {
      const now = Date.now();
      latestScrollRef.current = getScrollTop();
      const elapsed = now - lastSentRef.current;
      if (elapsed >= throttleMs) {
        lastSentRef.current = now;
        send(latestScrollRef.current);
        return;
      }
      if (timerRef.current === null) {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          lastSentRef.current = Date.now();
          send(latestScrollRef.current);
        }, throttleMs - elapsed);
      }
    };

    target.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      target.removeEventListener('scroll', onScroll as EventListener);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [containerId, elementRef, enabled, isMirror, location.pathname, publishUiTelemetry, throttleMs]);

  useEffect(() => {
    if (!enabled || !isMirror) return;
    if (!uiEvent || uiEvent.kind !== 'scroll') return;
    if (uiEvent.route !== location.pathname) return;
    if ((uiEvent.containerId || '') !== containerId) return;
    const scrollTop = typeof uiEvent.scrollTop === 'number' ? uiEvent.scrollTop : null;
    if (scrollTop === null) return;

    const element = elementRef?.current ?? null;
    if (element) {
      element.scrollTop = scrollTop;
    } else {
      window.scrollTo({ top: scrollTop });
    }
  }, [containerId, elementRef, enabled, isMirror, location.pathname, uiEvent]);
}

type StateSyncOptions<T extends Record<string, unknown>> = {
  scope: string;
  state: T;
  applyState: (state: T) => void;
  enabled?: boolean;
};

export function useCompanionStateSync<T extends Record<string, unknown>>({
  scope,
  state,
  applyState,
  enabled = true,
}: StateSyncOptions<T>) {
  const { publishUiTelemetry, uiEvent } = useCompanionSession();
  const location = useLocation();
  const isMirror = useIsMirror(location.search);
  const lastSentRef = useRef<string>('');

  useEffect(() => {
    if (!enabled || isMirror) return;
    const payloadState = { scope, ...state } as Record<string, unknown>;
    const serialized = JSON.stringify(payloadState);
    if (serialized === lastSentRef.current) return;
    lastSentRef.current = serialized;
    publishUiTelemetry({
      kind: 'state',
      route: location.pathname,
      state: payloadState,
    });
  }, [applyState, enabled, isMirror, location.pathname, publishUiTelemetry, scope, state]);

  useEffect(() => {
    if (!enabled || !isMirror) return;
    if (!uiEvent || uiEvent.kind !== 'state') return;
    if (uiEvent.route !== location.pathname) return;
    const payloadState = uiEvent.state as Record<string, unknown> | null | undefined;
    if (!payloadState || payloadState.scope !== scope) return;
    applyState(payloadState as T);
  }, [applyState, enabled, isMirror, location.pathname, scope, uiEvent]);
}

export type { CompanionUiPayload };
