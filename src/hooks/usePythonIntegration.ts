import { useState, useEffect, useCallback, useRef } from 'react';
import {
  PythonServerConfig, PythonConnectionStatus, PythonIncomingData,
  PythonOutgoingCommand, PythonStatusResponse
} from '@/types/python-integration';

const DEFAULT_CONFIG: PythonServerConfig = {
  url: 'http://localhost:5000',
  pollingInterval: 2000,
  enabled: false,
};

const STORAGE_KEY = 'baidge-python-config';

function getErrorMessage(err: unknown, fallback: string) {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string' && err.length > 0) return err;
  return fallback;
}

function loadConfig(): PythonServerConfig {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return { ...DEFAULT_CONFIG, ...JSON.parse(stored) };
  } catch {
    // ignore corrupted local storage and use defaults
  }
  return DEFAULT_CONFIG;
}

export function usePythonIntegration() {
  const [config, setConfig] = useState<PythonServerConfig>(loadConfig);
  const [status, setStatus] = useState<PythonConnectionStatus>('disconnected');
  const [serverInfo, setServerInfo] = useState<PythonStatusResponse | null>(null);
  const [lastData, setLastData] = useState<PythonIncomingData | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [commandLog, setCommandLog] = useState<{ ts: Date; cmd: string; ok: boolean }[]>([]);
  const pollRef = useRef<number | null>(null);
  const listenersRef = useRef<Set<(data: PythonIncomingData) => void>>(new Set());

  // Persist config
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  // Fetch helper
  const fetchPython = useCallback(async (path: string, options?: RequestInit) => {
    const url = `${config.url.replace(/\/$/, '')}${path}`;
    const res = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options?.headers },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    return res.json();
  }, [config.url]);

  // Check connection
  const checkConnection = useCallback(async () => {
    try {
      setStatus('connecting');
      const info: PythonStatusResponse = await fetchPython('/status');
      if (info.status === 'ok') {
        setStatus('connected');
        setServerInfo(info);
        setLastError(null);
        return true;
      }
      throw new Error('Server returned non-ok status');
    } catch (err: unknown) {
      setStatus('error');
      setLastError(getErrorMessage(err, 'Connection failed'));
      setServerInfo(null);
      return false;
    }
  }, [fetchPython]);

  // Poll for data
  const pollData = useCallback(async () => {
    if (status !== 'connected') return;
    try {
      const data: PythonIncomingData = await fetchPython('/data');
      setLastData(data);
      setLastError(null);
      listenersRef.current.forEach(fn => fn(data));
    } catch (err: unknown) {
      // Don't set error status on single poll failure
      setLastError(getErrorMessage(err, 'Failed to poll Python data'));
    }
  }, [status, fetchPython]);

  // Send command to Python
  const sendCommand = useCallback(async (command: PythonOutgoingCommand) => {
    try {
      await fetchPython('/command', {
        method: 'POST',
        body: JSON.stringify(command),
      });
      setCommandLog(prev => [{ ts: new Date(), cmd: command.type, ok: true }, ...prev].slice(0, 50));
      return true;
    } catch (err: unknown) {
      setCommandLog(prev => [{ ts: new Date(), cmd: command.type, ok: false }, ...prev].slice(0, 50));
      setLastError(getErrorMessage(err, 'Failed to send command'));
      return false;
    }
  }, [fetchPython]);

  // Start/stop polling
  useEffect(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }

    if (config.enabled) {
      checkConnection().then(ok => {
        if (ok) {
          pollRef.current = window.setInterval(pollData, config.pollingInterval);
        }
      });
    } else {
      setStatus('disconnected');
      setServerInfo(null);
      setLastData(null);
    }

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [config.enabled, config.url, config.pollingInterval, checkConnection, pollData]);

  // Subscribe to incoming data
  const onData = useCallback((callback: (data: PythonIncomingData) => void) => {
    listenersRef.current.add(callback);
    return () => { listenersRef.current.delete(callback); };
  }, []);

  const updateConfig = useCallback((updates: Partial<PythonServerConfig>) => {
    setConfig(prev => ({ ...prev, ...updates }));
  }, []);

  const reconnect = useCallback(async () => {
    setLastError(null);
    const ok = await checkConnection();
    if (ok && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = window.setInterval(pollData, config.pollingInterval);
    }
  }, [checkConnection, pollData, config.pollingInterval]);

  return {
    config, updateConfig,
    status, serverInfo, lastData, lastError,
    commandLog,
    sendCommand, reconnect, onData,
  };
}
