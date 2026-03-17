import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AudioDeviceOption, AudioPermissionState } from '@/hooks/useAudioDevices';
import { useMemo, useState } from 'react';

export interface CompanionDeviceEntry {
  deviceId: string;
  nickname: string;
  userAgent?: string | null;
  lastSeen?: string | null;
  connected: boolean;
}

interface DemoConfigMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inputs: AudioDeviceOption[];
  outputs: AudioDeviceOption[];
  selectedInputId: string;
  selectedOutputId: string;
  permissionState: AudioPermissionState;
  secureContext: boolean;
  devicesError: string | null;
  refreshingDevices: boolean;
  companionDevices: CompanionDeviceEntry[];
  companionDevicesRefreshing: boolean;
  companionDevicesError: string | null;
  defaultCaptureDeviceId: string;
  playbackDelayMs: number;
  mapMode: 'apartment' | 'city';
  onSelectInput: (id: string) => void;
  onSelectOutput: (id: string) => void;
  onDefaultCaptureDeviceChange: (id: string) => void;
  onRenameCompanionDevice: (deviceId: string, nickname: string) => Promise<void>;
  onRefreshCompanionDevices: () => void;
  onPlaybackDelayChange: (ms: number) => void;
  onMapModeChange: (mode: 'apartment' | 'city') => void;
  onRefreshDevices: () => void;
}

export function DemoConfigMenu({
  open,
  onOpenChange,
  inputs,
  outputs,
  selectedInputId,
  selectedOutputId,
  permissionState,
  secureContext,
  devicesError,
  refreshingDevices,
  companionDevices,
  companionDevicesRefreshing,
  companionDevicesError,
  defaultCaptureDeviceId,
  playbackDelayMs,
  mapMode,
  onSelectInput,
  onSelectOutput,
  onDefaultCaptureDeviceChange,
  onRenameCompanionDevice,
  onRefreshCompanionDevices,
  onPlaybackDelayChange,
  onMapModeChange,
  onRefreshDevices,
}: DemoConfigMenuProps) {
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [renameSavingFor, setRenameSavingFor] = useState<string | null>(null);
  const selectedInputLabel = selectedInputId ? inputs.find((d) => d.id === selectedInputId)?.label ?? 'Unknown device' : 'Default microphone';
  const selectedOutputLabel = selectedOutputId ? outputs.find((d) => d.id === selectedOutputId)?.label ?? 'Unknown device' : 'Default speaker';
  const selectedCaptureDeviceLabel = useMemo(() => {
    if (!defaultCaptureDeviceId) return 'Any available device';
    const selected = companionDevices.find((device) => device.deviceId === defaultCaptureDeviceId);
    return selected?.nickname ?? 'Unknown device';
  }, [companionDevices, defaultCaptureDeviceId]);

  const formatLastSeen = (value?: string | null) => {
    if (!value) return 'Never';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleString('sv-SE');
  };

  const handleRename = async (deviceId: string, fallbackNickname: string) => {
    const nextNickname = (renameDrafts[deviceId] ?? fallbackNickname).trim();
    if (!nextNickname) return;
    setRenameSavingFor(deviceId);
    try {
      await onRenameCompanionDevice(deviceId, nextNickname);
    } catch (error) {
      console.error('Failed renaming companion device', error);
    } finally {
      setRenameSavingFor((current) => (current === deviceId ? null : current));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-sm uppercase tracking-wider text-muted-foreground">Demo Configuration</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          <div className="rounded border border-border bg-secondary/40 p-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
            <div className="text-muted-foreground">Permission</div>
            <div className="font-mono uppercase">{permissionState}</div>
            <div className="text-muted-foreground">Secure context</div>
            <div className="font-mono">{secureContext ? 'YES' : 'NO'}</div>
            <div className="text-muted-foreground">Selected input</div>
            <div className="font-mono truncate">{selectedInputLabel}</div>
            <div className="text-muted-foreground">Selected output</div>
            <div className="font-mono truncate">{selectedOutputLabel}</div>
            <div className="text-muted-foreground">Default ID capture</div>
            <div className="font-mono truncate">{selectedCaptureDeviceLabel}</div>
          </div>

          {!secureContext && (
            <div className="text-[11px] rounded border border-destructive/40 bg-destructive/10 text-destructive px-2 py-1.5">
              Browser blocks microphone on non-HTTPS pages. Open via HTTPS or localhost.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-muted-foreground uppercase tracking-wide">Audio input</span>
              <select
                value={selectedInputId}
                onChange={(event) => onSelectInput(event.target.value)}
                className="w-full bg-secondary border border-border rounded px-2 py-2"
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
              <span className="text-muted-foreground uppercase tracking-wide">Audio output</span>
              <select
                value={selectedOutputId}
                onChange={(event) => onSelectOutput(event.target.value)}
                className="w-full bg-secondary border border-border rounded px-2 py-2"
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
            disabled={refreshingDevices}
            className="text-[11px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-40"
          >
            {refreshingDevices ? 'Requesting audio access…' : 'Refresh connected audio devices'}
          </button>

          {devicesError && <div className="text-[11px] text-destructive">{devicesError}</div>}

          <div className="space-y-2 rounded border border-border bg-secondary/30 p-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground uppercase tracking-wide">Companion Devices</span>
              <button
                onClick={onRefreshCompanionDevices}
                disabled={companionDevicesRefreshing}
                className="text-[11px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-40"
              >
                {companionDevicesRefreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>

            <label className="space-y-1 block">
              <span className="text-muted-foreground uppercase tracking-wide">Default capture device</span>
              <select
                value={defaultCaptureDeviceId}
                onChange={(event) => onDefaultCaptureDeviceChange(event.target.value)}
                className="w-full bg-secondary border border-border rounded px-2 py-2"
              >
                <option value="">Any available device</option>
                {companionDevices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.nickname}
                  </option>
                ))}
              </select>
            </label>

            {companionDevices.length === 0 && (
              <div className="text-[11px] text-muted-foreground">No companion devices registered for this session yet.</div>
            )}

            <div className="space-y-2">
              {companionDevices.map((device) => (
                <div key={device.deviceId} className="rounded border border-border/70 bg-background/60 p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">{device.deviceId}</span>
                    <span className={`text-[10px] ${device.connected ? 'text-success' : 'text-muted-foreground'}`}>
                      {device.connected ? 'Connected' : 'Offline'}
                    </span>
                  </div>
                  <div className="mt-1 flex gap-2">
                    <input
                      value={renameDrafts[device.deviceId] ?? device.nickname}
                      onChange={(event) => {
                        const value = event.target.value;
                        setRenameDrafts((current) => ({ ...current, [device.deviceId]: value }));
                      }}
                      className="w-full bg-secondary border border-border rounded px-2 py-1.5"
                    />
                    <button
                      onClick={() => {
                        void handleRename(device.deviceId, device.nickname);
                      }}
                      disabled={renameSavingFor === device.deviceId}
                      className="text-[11px] px-2 py-1 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-40"
                    >
                      Rename
                    </button>
                  </div>
                  <div className="mt-1 text-[10px] text-muted-foreground">Last seen: {formatLastSeen(device.lastSeen)}</div>
                </div>
              ))}
            </div>

            {companionDevicesError && <div className="text-[11px] text-destructive">{companionDevicesError}</div>}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground uppercase tracking-wide">Playback delay</span>
              <span className="font-mono">{playbackDelayMs}ms</span>
            </div>
            <input
              type="range"
              min={150}
              max={2000}
              step={50}
              value={playbackDelayMs}
              onChange={(event) => onPlaybackDelayChange(Number(event.target.value))}
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <span className="text-muted-foreground uppercase tracking-wide">Demo mode</span>
            <div className="flex gap-2">
              <button
                onClick={() => onMapModeChange('apartment')}
                className={`px-3 py-1.5 rounded border ${
                  mapMode === 'apartment' ? 'bg-primary/20 border-primary/50 text-primary' : 'border-border text-muted-foreground'
                }`}
              >
                Apartment scenario
              </button>
              <button
                onClick={() => onMapModeChange('city')}
                className={`px-3 py-1.5 rounded border ${
                  mapMode === 'city' ? 'bg-primary/20 border-primary/50 text-primary' : 'border-border text-muted-foreground'
                }`}
              >
                City overview
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
