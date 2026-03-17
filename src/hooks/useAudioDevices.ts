import { useCallback, useEffect, useMemo, useState } from 'react';

export interface AudioDeviceOption {
  id: string;
  label: string;
  kind: MediaDeviceKind;
}

export type AudioPermissionState = PermissionState | 'unsupported' | 'unknown';

async function readMicrophonePermission(): Promise<AudioPermissionState> {
  if (!navigator.permissions?.query) return 'unknown';

  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return status.state;
  } catch {
    return 'unsupported';
  }
}

async function requestMicrophoneAccess(): Promise<boolean> {
  if (!navigator.mediaDevices?.getUserMedia) return false;

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream.getTracks().forEach((track) => track.stop());
  return true;
}

export function useAudioDevices() {
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<AudioPermissionState>('unknown');
  const [requestInFlight, setRequestInFlight] = useState(false);

  const secureContext = window.isSecureContext;

  const refreshDevices = useCallback(async (opts?: { requestPermission?: boolean }) => {
    const shouldRequestPermission = opts?.requestPermission ?? true;

    try {
      if (!navigator.mediaDevices?.enumerateDevices) {
        setError('Audio device enumeration is not supported in this browser.');
        return;
      }

      if (!secureContext) {
        setError('Microphone access requires HTTPS or localhost. Open this app over HTTPS/Tailscale HTTPS to use handsfree audio.');
        setPermissionState('denied');
        return;
      }

      if (shouldRequestPermission) {
        setRequestInFlight(true);
        try {
          await requestMicrophoneAccess();
        } finally {
          setRequestInFlight(false);
        }
      }

      setPermissionState(await readMicrophonePermission());

      const discovered = await navigator.mediaDevices.enumerateDevices();
      setDevices(
        discovered
          .filter((d) => d.kind === 'audioinput' || d.kind === 'audiooutput')
          .map((d, index) => ({
            id: d.deviceId,
            kind: d.kind,
            label: d.label || `${d.kind === 'audioinput' ? 'Microphone' : 'Speaker'} ${index + 1}`,
          })),
      );
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not enumerate devices';
      setError(message);
      setPermissionState(await readMicrophonePermission());
    } finally {
      setRequestInFlight(false);
    }
  }, [secureContext]);

  useEffect(() => {
    void refreshDevices({ requestPermission: false });

    const onChange = () => {
      void refreshDevices({ requestPermission: false });
    };

    navigator.mediaDevices?.addEventListener?.('devicechange', onChange);

    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onChange);
    };
  }, [refreshDevices]);

  useEffect(() => {
    let mounted = true;
    let permissionStatus: PermissionStatus | null = null;

    const bindPermission = async () => {
      if (!navigator.permissions?.query) return;
      try {
        permissionStatus = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (mounted) {
          setPermissionState(permissionStatus.state);
        }
        permissionStatus.onchange = () => {
          setPermissionState(permissionStatus?.state ?? 'unknown');
          void refreshDevices({ requestPermission: false });
        };
      } catch {
        if (mounted) setPermissionState('unsupported');
      }
    };

    void bindPermission();

    return () => {
      mounted = false;
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, [refreshDevices]);

  const inputs = useMemo(() => devices.filter((d) => d.kind === 'audioinput'), [devices]);
  const outputs = useMemo(() => devices.filter((d) => d.kind === 'audiooutput'), [devices]);

  return {
    devices,
    inputs,
    outputs,
    error,
    permissionState,
    secureContext,
    requestInFlight,
    refreshDevices,
  };
}
