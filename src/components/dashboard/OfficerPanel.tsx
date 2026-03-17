import { Officer, OfficerStatus } from '@/types';
import { SignalLow, SignalMedium, SignalHigh, WifiOff, RotateCw } from 'lucide-react';
import { useState } from 'react';

interface OfficerPanelProps {
  officers: Officer[];
  mapMode: 'apartment' | 'city';
  isActive: boolean;
  onOverrideStatus: (id: string, status: OfficerStatus) => void;
  onRetryConnection: (id: string) => void;
}

const STATUS_LABELS: Record<OfficerStatus, { label: string; class: string }> = {
  IN_FIELD: { label: 'IN FIELD', class: 'bg-success/20 text-success' },
  ELEVATED_STRESS: { label: 'ELEVATED STRESS', class: 'bg-caution/20 text-caution' },
  MAYDAY: { label: 'MAYDAY', class: 'bg-destructive/20 text-destructive mayday-border border' },
  OFFLINE: { label: 'OFFLINE', class: 'bg-muted text-muted-foreground' },
  STANDBY: { label: 'STANDBY', class: 'bg-muted text-muted-foreground' },
};

const CAR_UNITS = [
  { id: 'Car1', team: 'Team A', status: 'PATROL' },
  { id: 'Car2', team: 'Team B', status: 'PATROL' },
  { id: 'Car3', team: 'Team C', status: 'PATROL' },
  { id: 'Car4', team: 'Team D', status: 'PATROL' },
  { id: 'Car5', team: 'Support', status: 'STANDBY' },
  { id: 'Car6', team: 'Support', status: 'STANDBY' },
] as const;

export function OfficerPanel({ officers, mapMode, isActive, onOverrideStatus, onRetryConnection }: OfficerPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [view, setView] = useState<'officers' | 'cars'>('officers');

  return (
    <div className="tactical-panel h-full flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wider text-muted-foreground">OFFICERS</span>
        <div className="inline-flex rounded border border-border overflow-hidden">
          <button
            className={`text-[10px] font-semibold px-2 py-1 ${view === 'officers' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            onClick={() => setView('officers')}
          >
            Officers
          </button>
          <button
            className={`text-[10px] font-semibold px-2 py-1 border-l border-border ${view === 'cars' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            onClick={() => setView('cars')}
          >
            Cars
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {view === 'officers' && officers.map(officer => {
          const status = STATUS_LABELS[officer.status];
          const expanded = expandedId === officer.id;

          return (
            <div
              key={officer.id}
              className={`rounded-md border border-border p-2 cursor-pointer transition-colors hover:bg-accent/30 ${
                officer.status === 'MAYDAY' ? 'mayday-border' : ''
              }`}
              onClick={() => setExpandedId(expanded ? null : officer.id)}
            >
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: officer.color }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{officer.callsign}</span>
                    <span className="text-xs text-muted-foreground truncate">{officer.name}</span>
                  </div>
                </div>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${status.class}`}>
                  {status.label}
                </span>
              </div>

              {isActive && officer.status !== 'OFFLINE' && (
                <div className="flex items-center gap-3 mt-1.5">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">HR</span>
                    <span className={`text-xs font-mono font-semibold ${
                      officer.heartRate > 110 ? 'text-destructive' :
                      officer.heartRate > 90 ? 'text-caution' : 'text-success'
                    }`}>
                      {officer.heartRate}
                    </span>
                    <svg width="40" height="12" className="ml-1">
                      {officer.heartRateHistory.map((hr, i, arr) => {
                        if (i === 0) return null;
                        const x1 = ((i - 1) / (arr.length - 1)) * 40;
                        const x2 = (i / (arr.length - 1)) * 40;
                        const y1 = 12 - ((arr[i - 1] - 60) / 80) * 12;
                        const y2 = 12 - ((hr - 60) / 80) * 12;
                        return (
                          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={officer.color} strokeWidth="1" opacity="0.7" />
                        );
                      })}
                    </svg>
                  </div>
                  <div className="flex items-center gap-0.5 text-muted-foreground">
                    {officer.connectionQuality >= 3 ? <SignalHigh className="w-3 h-3 text-success" /> :
                     officer.connectionQuality >= 2 ? <SignalMedium className="w-3 h-3 text-caution" /> :
                     officer.connectionQuality >= 1 ? <SignalLow className="w-3 h-3 text-destructive" /> :
                     <WifiOff className="w-3 h-3 text-destructive" />}
                  </div>
                </div>
              )}

              {expanded && (
                <div className="mt-2 pt-2 border-t border-border space-y-2">
                  <div className="text-[10px] text-muted-foreground font-mono">
                    GPS: {officer.gpsConnected ? `${officer.position.x.toFixed(1)}, ${officer.position.y.toFixed(1)}` : 'DISCONNECTED'}
                    {!officer.gpsConnected && (
                      <button
                        onClick={e => { e.stopPropagation(); onRetryConnection(officer.id); }}
                        className="ml-2 inline-flex items-center gap-1 text-primary hover:text-primary/80"
                      >
                        <RotateCw className="w-2.5 h-2.5" /> Retry
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground font-semibold">MANUAL OVERRIDE:</span>
                    <div className="flex flex-wrap gap-1">
                      {(['IN_FIELD', 'ELEVATED_STRESS', 'MAYDAY'] as OfficerStatus[]).map(s => (
                        <button
                          key={s}
                          onClick={e => { e.stopPropagation(); onOverrideStatus(officer.id, s); }}
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded transition-colors ${
                            officer.status === s ? 'ring-1 ring-primary' : ''
                          } ${STATUS_LABELS[s].class} hover:opacity-80`}
                        >
                          {STATUS_LABELS[s].label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {view === 'cars' && (
          mapMode === 'city' ? (
            CAR_UNITS.map((car) => (
              <div key={car.id} className="rounded-md border border-border p-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold">{car.id}</div>
                    <div className="text-[10px] text-muted-foreground">{car.team}</div>
                  </div>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/15 text-primary">{car.status}</span>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
              No cars deployed in apartment scenario.
            </div>
          )
        )}
      </div>
    </div>
  );
}
