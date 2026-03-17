import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CompanionDeviceEntry } from '@/components/dashboard/DemoConfigMenu';

interface LatestIdScanPreview {
  id?: string;
  deviceId?: string | null;
  photoUrl?: string | null;
  imageRef?: string | null;
  createdAt?: string;
  fullName?: string | null;
}

interface CompanionCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  devices: CompanionDeviceEntry[];
  devicesRefreshing: boolean;
  selectedDeviceId: string;
  waiting: boolean;
  requesting: boolean;
  loadingPreview: boolean;
  latestScan: LatestIdScanPreview | null;
  error: string | null;
  onSelectDevice: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onRequestCapture: () => void;
  onClearLatest: () => void;
}

export function CompanionCaptureModal({
  open,
  onOpenChange,
  devices,
  devicesRefreshing,
  selectedDeviceId,
  waiting,
  requesting,
  loadingPreview,
  latestScan,
  error,
  onSelectDevice,
  onRefreshDevices,
  onRequestCapture,
  onClearLatest,
}: CompanionCaptureModalProps) {
  const onlineDevices = devices.filter((device) => device.connected);
  const hasOnlineDevices = onlineDevices.length > 0;
  const selectedDevice = onlineDevices.find((device) => device.deviceId === selectedDeviceId) ?? null;
  const previewUrl = latestScan?.photoUrl || latestScan?.imageRef || null;
  const canRequestCapture = hasOnlineDevices && Boolean(selectedDeviceId) && !requesting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-sm uppercase tracking-wider text-muted-foreground">ID Capture Control</DialogTitle>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div className="flex items-end justify-between gap-2">
            <label className="space-y-1 block flex-1">
              <span className="text-muted-foreground uppercase tracking-wide">Target device</span>
              <select
                value={selectedDeviceId}
                onChange={(event) => onSelectDevice(event.target.value)}
                disabled={!hasOnlineDevices}
                className="w-full rounded border border-border bg-secondary px-2 py-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
              <option value="">{hasOnlineDevices ? 'Select device' : 'No devices connected'}</option>
              {onlineDevices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.nickname}
                </option>
              ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onRefreshDevices}
              disabled={devicesRefreshing}
              className="rounded border border-border bg-secondary px-2 py-2 text-[11px] font-semibold uppercase tracking-wide hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
              title="Refresh connected devices"
            >
              {devicesRefreshing ? '…' : 'Refresh'}
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRequestCapture}
              disabled={!canRequestCapture}
              className="rounded border border-border bg-secondary px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {requesting ? 'Requesting…' : 'Request capture'}
            </button>
            <button
              type="button"
              onClick={onClearLatest}
              className="rounded border border-border bg-secondary px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide hover:bg-accent"
            >
              Clear latest
            </button>
          </div>

          <div className="text-[11px] text-muted-foreground">
            {waiting && selectedDevice ? `Waiting for ${selectedDevice.nickname}…` : hasOnlineDevices ? `${onlineDevices.length} device${onlineDevices.length === 1 ? '' : 's'} connected` : 'No devices connected'}
          </div>
          {error && <div className="text-[11px] text-destructive">{error}</div>}

          <div className="rounded border border-border bg-secondary/30 p-2">
            <div className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Latest still image</div>
            {loadingPreview ? (
              <div className="text-[11px] text-muted-foreground">Loading preview…</div>
            ) : previewUrl ? (
              <div className="space-y-2">
                <img src={previewUrl} alt="Latest ID scan" className="max-h-64 w-full rounded object-contain bg-black/20" />
                {latestScan?.createdAt && <div className="text-[10px] text-muted-foreground">Uploaded {new Date(latestScan.createdAt).toLocaleString('sv-SE')}</div>}
              </div>
            ) : (
              <div className="text-[11px] text-muted-foreground">No image uploaded yet{selectedDevice ? ` for ${selectedDevice.nickname}` : ''}.</div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
