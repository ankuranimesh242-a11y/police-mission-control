import { Alert, FeedbackType, AlertType } from '@/types';
import { AlertTriangle, Check, CheckCheck, Eye, HeartPulse, Megaphone, PocketKnife, ShieldAlert, Siren, ThumbsDown, ThumbsUp, type LucideIcon } from 'lucide-react';

interface AlertsPanelProps {
  alerts: Alert[];
  isActive: boolean;
  onAcknowledge: (id: string) => void;
  onResolve: (id: string) => void;
  onFeedback: (id: string, fb: FeedbackType) => void;
}

const ALERT_ICONS: Record<AlertType, LucideIcon> = {
  GUNSHOT: Siren,
  SHOUTING: Megaphone,
  STRESS: HeartPulse,
  MAYDAY: ShieldAlert,
  WEAPON: PocketKnife,
  SUSPICIOUS: Eye,
};

function threatTone(alert: Alert) {
  const text = alert.description.toLowerCase();
  if (text.includes('weapon') || text.includes('knife') || text.includes('violence')) {
    return {
      severity: 'red',
      dotClassName: 'bg-destructive',
      badgeClassName: 'bg-destructive/20 text-destructive border border-destructive/40',
      shellClassName: 'border-destructive/55 bg-destructive/10',
    } as const;
  }
  if (text.includes('interpreter') || text.includes('ambulance') || text.includes('record')) {
    return {
      severity: 'blue',
      dotClassName: 'bg-primary',
      badgeClassName: 'bg-primary/20 text-primary border border-primary/40',
      shellClassName: 'border-primary/55 bg-primary/10',
    } as const;
  }
  return {
    severity: 'yellow',
    dotClassName: 'bg-yellow-400',
    badgeClassName: 'bg-yellow-400/20 text-yellow-300 border border-yellow-400/40',
    shellClassName: 'border-yellow-500/50 bg-yellow-500/10',
  } as const;
}

export function AlertsPanel({ alerts, isActive, onAcknowledge, onResolve, onFeedback }: AlertsPanelProps) {
  if (!isActive) {
    return (
      <div className="tactical-panel h-full flex items-center justify-center">
        <span className="text-muted-foreground text-sm">No active alerts</span>
      </div>
    );
  }

  return (
    <div className="tactical-panel h-full flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center gap-2">
        <span className="text-xs font-semibold tracking-wider text-muted-foreground">ALERTS & THREATS</span>
        <span className="text-[10px] bg-destructive/20 text-destructive px-1.5 py-0.5 rounded-full font-bold">
          {alerts.filter((a) => a.status === 'NEW').length}
        </span>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {alerts.map((alert) => {
          const source = alert.source ?? 'unknown';
          const isModelLike = source === 'model' || source === 'unknown';
          const isLowConf = isModelLike && alert.confidence < 70;
          const isNew = alert.status === 'NEW';
          const ageMs = Date.now() - alert.timestamp.getTime();
          const isUrgentNew = isNew && ageMs > 60_000;
          const tone = threatTone(alert);
          const sourceBadge =
            source === 'records'
              ? { label: 'Verified', className: 'bg-success/20 text-success' }
              : source === 'dispatch'
                ? { label: 'Dispatch', className: 'bg-primary/20 text-primary' }
                : source === 'model'
                  ? { label: 'Model', className: 'bg-muted text-muted-foreground' }
                  : { label: 'Source: unknown', className: 'bg-destructive/15 text-destructive' };

          const AlertIcon = ALERT_ICONS[alert.type];

          return (
            <div
              key={alert.id}
              className={`rounded-md border-l-[3px] p-2 text-xs transition-all ${tone.shellClassName} ${
                isUrgentNew
                  ? 'ring-1 ring-destructive/40'
                  : isNew
                    ? 'ring-1 ring-white/5'
                    : alert.status === 'ACKNOWLEDGED'
                      ? ''
                      : 'opacity-50'
              } ${isLowConf ? 'opacity-70' : ''}`}
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border/70 bg-secondary/60 text-muted-foreground">
                  <AlertIcon className="h-3 w-3" strokeWidth={1.8} />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${tone.dotClassName}`} aria-hidden="true" />
                    <span className="font-semibold">{alert.description}</span>
                    <span className={`text-[9px] px-1 py-0.5 rounded font-bold uppercase tracking-wide ${tone.badgeClassName}`}>{tone.severity}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="text-[10px] font-mono text-muted-foreground">{alert.timestamp.toLocaleTimeString('sv-SE')}</span>
                    <span className={`text-[10px] font-bold px-1 rounded ${sourceBadge.className}`}>{sourceBadge.label}</span>
                    {isModelLike && (
                      <span className={`text-[10px] font-mono font-bold ${isLowConf ? 'text-caution' : 'text-muted-foreground'}`}>
                        {isLowConf && <AlertTriangle className="w-2.5 h-2.5 inline mr-0.5" />}
                        {alert.confidence}% conf
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-1 rounded ${
                        isNew
                          ? 'bg-caution/20 text-caution'
                          : alert.status === 'ACKNOWLEDGED'
                            ? 'bg-primary/20 text-primary'
                            : 'bg-success/20 text-success'
                      }`}
                    >
                      {alert.status}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isNew && (
                    <button
                      onClick={() => onAcknowledge(alert.id)}
                      className="p-1 rounded hover:bg-primary/20 text-primary"
                      title="Acknowledge"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {alert.status === 'ACKNOWLEDGED' && (
                    <>
                      <button
                        onClick={() => onResolve(alert.id)}
                        className="p-1 rounded hover:bg-success/20 text-success"
                        title="Resolve"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                      </button>
                      {!alert.feedback && (
                        <>
                          <button
                            onClick={() => onFeedback(alert.id, 'CORRECT')}
                            className="p-1 rounded hover:bg-success/20 text-success"
                            title="Correct"
                          >
                            <ThumbsUp className="w-3 h-3" />
                          </button>
                          <button
                            onClick={() => onFeedback(alert.id, 'FALSE_ALARM')}
                            className="p-1 rounded hover:bg-destructive/20 text-destructive"
                            title="False alarm"
                          >
                            <ThumbsDown className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {alert.feedback && (
                        <span
                          className={`text-[9px] font-bold px-1 rounded ${
                            alert.feedback === 'CORRECT' ? 'text-success' : 'text-destructive'
                          }`}
                        >
                          {alert.feedback === 'CORRECT' ? '✓ CORRECT' : '✗ FALSE'}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
