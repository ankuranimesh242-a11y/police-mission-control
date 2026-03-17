import { Incident } from '@/types';

interface IncidentDialogProps {
  incident: Incident;
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  type: 'start' | 'end';
}

export function IncidentDialog({ incident, open, onClose, onConfirm, type }: IncidentDialogProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <div className="tactical-panel w-full max-w-md p-6 space-y-4">
        <h2 className="text-lg font-bold">
          {type === 'start' ? 'Start Incident' : 'End Incident'}
        </h2>
        <p className="text-sm text-muted-foreground">
          {type === 'start'
            ? `Activate incident "${incident.name}" at ${incident.location}? This will enable all monitoring systems.`
            : `End incident "${incident.name}"? All systems will transition to resolved state.`
          }
        </p>
        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="text-sm px-4 py-2 rounded bg-muted hover:bg-accent transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => { onConfirm(); onClose(); }}
            className={`text-sm px-4 py-2 rounded font-semibold transition-colors ${
              type === 'start'
                ? 'bg-destructive/20 text-destructive hover:bg-destructive/30'
                : 'bg-success/20 text-success hover:bg-success/30'
            }`}
          >
            {type === 'start' ? 'Start Incident' : 'End & Debrief'}
          </button>
        </div>
      </div>
    </div>
  );
}
