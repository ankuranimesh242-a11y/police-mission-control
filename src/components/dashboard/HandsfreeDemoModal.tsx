import { Dialog, DialogContent } from '@/components/ui/dialog';
import { AudioDeviceOption, AudioPermissionState } from '@/hooks/useAudioDevices';
import { HandsfreeDemoPanel } from '@/components/dashboard/HandsfreeDemoPanel';
import { HandsfreeConfig, HandsfreeStatus } from '@/types/handsfree';

interface HandsfreeDemoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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

export function HandsfreeDemoModal({
  open,
  onOpenChange,
  ...panelProps
}: HandsfreeDemoModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[92vh] p-0 bg-transparent border-0 shadow-none overflow-hidden">
        <div className="h-[560px] max-h-[92vh]">
          <HandsfreeDemoPanel {...panelProps} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
