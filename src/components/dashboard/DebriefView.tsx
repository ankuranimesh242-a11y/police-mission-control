import { Incident } from '@/types';

interface DebriefViewProps {
  incident: Incident;
  aiAccuracy: { correct: number; total: number };
  alertCount: number;
  transcriptCount: number;
  onNewIncident: () => void;
}

export function DebriefView({ incident, aiAccuracy, alertCount, transcriptCount, onNewIncident }: DebriefViewProps) {
  const duration = incident.startTime && incident.endTime
    ? Math.round((incident.endTime.getTime() - incident.startTime.getTime()) / 60000)
    : 0;
  const accuracyPct = aiAccuracy.total > 0 ? Math.round((aiAccuracy.correct / aiAccuracy.total) * 100) : 0;

  return (
    <div className="h-full flex items-center justify-center p-8">
      <div className="tactical-panel max-w-lg w-full p-8 space-y-6 text-center">
        <div className="inline-flex px-3 py-1 rounded-full bg-success/20 text-success text-sm font-bold">
          INCIDENT RESOLVED
        </div>
        <h1 className="text-2xl font-bold">{incident.name}</h1>
        <p className="text-muted-foreground">{incident.location}</p>

        <div className="grid grid-cols-3 gap-4 py-4 border-y border-border">
          <div>
            <div className="text-2xl font-bold font-mono">{duration}m</div>
            <div className="text-[10px] text-muted-foreground">DURATION</div>
          </div>
          <div>
            <div className="text-2xl font-bold font-mono">{alertCount}</div>
            <div className="text-[10px] text-muted-foreground">ALERTS</div>
          </div>
          <div>
            <div className="text-2xl font-bold font-mono">{transcriptCount}</div>
            <div className="text-[10px] text-muted-foreground">TRANSCRIPT LINES</div>
          </div>
        </div>

        <div className="text-sm">
          <span className="text-muted-foreground">AI Accuracy this session: </span>
          <span className="font-bold font-mono">{accuracyPct}%</span>
          <span className="text-muted-foreground"> ({aiAccuracy.correct}/{aiAccuracy.total})</span>
        </div>

        <button
          onClick={onNewIncident}
          className="px-6 py-2 rounded bg-primary/20 text-primary hover:bg-primary/30 font-semibold text-sm transition-colors"
        >
          Start New Incident
        </button>
      </div>
    </div>
  );
}
