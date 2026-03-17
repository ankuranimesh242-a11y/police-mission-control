import { Incident, SystemHealth } from '@/types';
import { PythonConnectionStatus } from '@/types/python-integration';
import { FileSearch, Languages, Mic, PlugZap, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';

interface TopBarProps {
  incident: Incident;
  systemHealth: SystemHealth;
  aiConfidence: number;
  monitoringMode: boolean;
  onToggleMode: (v: boolean) => void;
  onStartIncident: () => void;
  onEndIncident: () => void;
  onOpenIdLookup: () => void;
  onRequestIdCapture: () => void;
  onOpenHandsfree: () => void;
  onOpenTranslator: () => void;
  translatorAlertCount?: number;
  currentSpeaker?: 'OFFICER' | 'SUBJECT';
  onOpenConfig: () => void;
  pythonStatus?: PythonConnectionStatus;
  onOpenPython?: () => void;
}

export function TopBar({
  incident,
  systemHealth: _systemHealth,
  aiConfidence: _aiConfidence,
  monitoringMode,
  onToggleMode,
  onStartIncident,
  onEndIncident,
  onOpenIdLookup,
  onRequestIdCapture,
  onOpenHandsfree,
  onOpenTranslator,
  translatorAlertCount = 0,
  currentSpeaker = 'SUBJECT',
  onOpenConfig,
  pythonStatus,
  onOpenPython,
}: TopBarProps) {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const intervalId = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(intervalId);
  }, []);

  const statusClass =
    incident.status === 'ACTIVE'
      ? 'status-active'
      : incident.status === 'CONTAINED'
        ? 'status-contained'
        : incident.status === 'RESOLVED'
          ? 'status-resolved'
          : 'bg-muted text-muted-foreground';

  const canToggleMode = incident.status !== 'NONE' && incident.status !== 'RESOLVED';
  const modeLabel = canToggleMode ? (monitoringMode ? 'MONITORING' : incident.status) : incident.status;
  const modeClass = monitoringMode ? 'bg-muted text-muted-foreground border border-border' : statusClass;

  return (
    <div className="min-h-14 flex flex-wrap items-center gap-y-2 px-3 py-2 md:grid md:h-14 md:grid-cols-[minmax(0,max-content)_minmax(0,1fr)_auto] md:items-center md:px-4 md:py-0 bg-card border-b border-border shrink-0">
      <div className="order-1 flex min-w-0 flex-1 items-center gap-2 sm:gap-3 md:col-start-1 md:overflow-hidden">
        <span className="text-sm font-semibold text-[#8ca8c7] tracking-[0.22em]">AIDA</span>
        <span className="hidden sm:inline text-[#7ec6ff] font-bold text-sm tracking-[0.2em]">COMMAND</span>
        <div className="hidden sm:block w-px h-7 bg-border mx-1" />

        {incident.status !== 'NONE' ? (
          <>
            <button
              type="button"
              onClick={() => {
                if (canToggleMode) onToggleMode(!monitoringMode);
              }}
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-colors ${modeClass} ${
                canToggleMode ? 'cursor-pointer hover:bg-accent/30' : 'cursor-default'
              }`}
              title={canToggleMode ? 'Toggle monitoring mode' : undefined}
            >
              {modeLabel}
            </button>
            <span className="hidden md:inline text-sm font-semibold truncate max-w-[14rem] lg:max-w-none">{incident.name}</span>
            <span className="text-xs text-muted-foreground hidden xl:block">{incident.location}</span>

            <button
              onClick={onOpenIdLookup}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors ml-1 px-2 py-1 rounded bg-secondary hover:bg-accent"
              title="ID Lookup"
            >
              <FileSearch className="w-3 h-3" />
              <span className="hidden sm:inline">ID Lookup</span>
            </button>

            <button
              onClick={onRequestIdCapture}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded bg-secondary hover:bg-accent"
              title="Request phone ID capture"
            >
              <FileSearch className="w-3 h-3" />
              <span className="hidden sm:inline">Request ID Capture</span>
            </button>

            <button
              onClick={onOpenHandsfree}
              className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded bg-secondary hover:bg-accent"
              title="Handsfree voice demo"
            >
              <Mic className="w-3 h-3" />
              <span className="hidden sm:inline">Handsfree</span>
            </button>

            <span
              className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.06em] ${
                currentSpeaker === 'OFFICER'
                  ? 'border-sky-400/40 bg-sky-500/10 text-sky-200'
                  : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
              }`}
              title="Current live speaker (Shift+O / Shift+S)"
            >
              {currentSpeaker}
            </span>

            <button
              onClick={onOpenTranslator}
              className="relative flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded bg-secondary hover:bg-accent"
              title="Live translator"
            >
              <Languages className="w-3 h-3" />
              <span className="hidden sm:inline">Translator</span>
              {translatorAlertCount > 0 && (
                <span className="ml-1 inline-flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white">
                  {translatorAlertCount}
                </span>
              )}
            </button>
          </>
        ) : (
          <span className="hidden sm:inline text-sm text-muted-foreground">No active incident</span>
        )}
      </div>

      <div className="order-3 flex w-full items-center justify-end gap-2 md:hidden">
        <span className="font-mono text-base font-semibold tracking-wider text-[#dce9f7]">{time.toLocaleTimeString('sv-SE')}</span>
      </div>

      {/* Desktop clock: centered only in the middle grid column between left and right groups */}
      <div className="pointer-events-none hidden min-w-0 items-center justify-center px-2 md:order-2 md:col-start-2 md:flex">
        <span className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap font-mono text-lg font-semibold tracking-wider text-[#dce9f7]">
          {time.toLocaleTimeString('sv-SE')}
        </span>
      </div>

      <div className="order-2 ml-auto flex items-center gap-2 md:order-3 md:col-start-3 md:ml-0 md:justify-self-end md:gap-3">
        <button
          onClick={onOpenConfig}
          className="p-1.5 rounded bg-secondary text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          title="Demo configuration"
        >
          <Settings2 className="w-3.5 h-3.5" />
        </button>

        {onOpenPython && (
          <button
            onClick={onOpenPython}
            className={`flex items-center gap-1 text-[10px] px-2 py-0.5 rounded transition-colors ${
              pythonStatus === 'connected'
                ? 'bg-success/20 text-success'
                : pythonStatus === 'error'
                  ? 'bg-destructive/20 text-destructive'
                  : 'bg-muted text-muted-foreground hover:bg-accent'
            }`}
            title="Python integration"
          >
            <PlugZap className="w-3 h-3" />
            <span className="hidden md:inline">Python</span>
          </button>
        )}

        <div className="hidden md:block w-px h-7 bg-border" />

        {incident.status === 'NONE' && (
          <button
            onClick={onStartIncident}
            className="text-xs font-bold px-2 md:px-3 py-1 rounded bg-destructive/20 text-destructive hover:bg-destructive/30 transition-colors"
          >
            START INCIDENT
          </button>
        )}
        {(incident.status === 'ACTIVE' || incident.status === 'CONTAINED') && (
          <button
            onClick={onEndIncident}
            className="text-xs font-bold px-2 md:px-3 py-1 rounded bg-success/20 text-success hover:bg-success/30 transition-colors"
          >
            END INCIDENT
          </button>
        )}
        {incident.status === 'RESOLVED' && (
          <button
            onClick={onStartIncident}
            className="text-xs font-bold px-2 md:px-3 py-1 rounded bg-primary/20 text-primary hover:bg-primary/30 transition-colors"
          >
            NEW INCIDENT
          </button>
        )}
      </div>
    </div>
  );
}
