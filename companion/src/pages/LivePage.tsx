import { useMemo, useRef, useState } from 'react';
import { Radio } from 'lucide-react';
import { ActionButton, ScreenTitle, panelIcons } from '../components/Cards';
import { useCompanionLive, type CompanionLiveTurn } from '../hooks/useCompanionLive';
import { useCompanionScrollSync, useCompanionStateSync } from '../hooks/useCompanionUiSync';

const LANG_FLAGS: Record<string, string> = {
  en: '🇬🇧',
  sv: '🇸🇪',
  ar: '🇸🇦',
  hi: '🇮🇳',
};

type LiveMode = 'transcription' | 'translation' | 'both';

function formatTime(ts: string) {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function flagFor(lang?: string | null) {
  return LANG_FLAGS[(lang || '').toLowerCase()] || '🏳️';
}

function TranscriptTurn({ turn }: { turn: CompanionLiveTurn }) {
  const sourceLang = turn.sourceLang || null;

  return (
    <article className="live-turn">
      <div className="live-turn__meta">
        <span className="live-speaker">{turn.speaker || 'SUBJECT'}</span>
        {sourceLang ? <span className="live-lang">{flagFor(sourceLang)} {sourceLang.toUpperCase()}</span> : null}
        <span className="live-time">{formatTime(turn.ts)}</span>
      </div>
      <p>{turn.transcript || ''}</p>
    </article>
  );
}

function TranslationTurn({ turn }: { turn: CompanionLiveTurn }) {
  if ((turn.sourceLang || '').toLowerCase() === 'en') {
    return <article className="live-turn live-turn--muted"><p>&nbsp;</p></article>;
  }

  return (
    <article className="live-turn">
      <div className="live-turn__meta">
        <span className="live-speaker">{turn.speaker || 'SUBJECT'}</span>
        <span className="live-lang">{flagFor(turn.targetLang || 'en')} {(turn.targetLang || 'en').toUpperCase()}</span>
        <span className="live-time">{formatTime(turn.ts)}</span>
      </div>
      <p>{turn.translation || ''}</p>
    </article>
  );
}

function FeedPanel({
  title,
  subtitle,
  icon,
  emptyText,
  children,
  feedRef,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  emptyText: string;
  children: React.ReactNode;
  feedRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <section className="live-panel live-panel--feed">
      <div className="live-panel__header">
        <span className="live-panel__icon live-panel__icon--small">{icon}</span>
        <div>
          <strong>{title}</strong>
          <p>{subtitle}</p>
        </div>
      </div>
      <div className="live-feed" aria-live="polite" ref={feedRef}>{children || (
        <div className="live-empty">
          <span className="live-panel__icon">{icon}</span>
          <p>{emptyText}</p>
        </div>
      )}</div>
    </section>
  );
}

export function LivePage() {
  const live = useCompanionLive();
  // Default should be BOTH: left shows raw transcript always, right shows translation only for non-English.
  const [mode, setMode] = useState<LiveMode>('both');
  const transcriptionRef = useRef<HTMLDivElement | null>(null);
  const translationRef = useRef<HTMLDivElement | null>(null);

  useCompanionScrollSync({ containerId: 'live-transcription', elementRef: transcriptionRef });
  useCompanionScrollSync({ containerId: 'live-translation', elementRef: translationRef });
  useCompanionStateSync({
    scope: 'live',
    state: { mode },
    applyState: (state) => {
      const next = state.mode as LiveMode | undefined;
      if (next && next !== mode) setMode(next);
    },
  });

  const statusLabel = live.connected ? (live.status === 'processing' ? 'Processing' : live.status === 'listening' ? 'Connected' : 'Ready') : 'Disconnected';

  const showTranscription = mode === 'transcription' || mode === 'both';
  const showTranslation = mode === 'translation' || mode === 'both';
  // For iPhone demo UX: stack panels vertically even in BOTH mode.
  const gridClass = 'live-grid live-grid--single';

  const transcriptionContent = useMemo(() => {
    if (live.transcriptionTurns.length > 0) {
      return live.transcriptionTurns.map((turn, index) => <TranscriptTurn key={`${turn.ts}-${index}`} turn={turn} />);
    }

    return (
      <div className="live-empty">
        <span className="live-panel__icon">{panelIcons.mic}</span>
        <p>{live.loading ? 'Connecting to transcription feed…' : 'Transcript will appear here when speech is detected'}</p>
      </div>
    );
  }, [live.loading, live.transcriptionTurns]);

  const translationContent = useMemo(() => {
    const foreignTurns = live.translationTurns.filter((turn) => {
      const source = (turn.sourceLang || '').toLowerCase();
      const role = (turn.speakerRole || turn.speaker || '').toUpperCase();
      return role === 'SUSPECT' && source && source !== 'en' && Boolean(turn.translation?.trim());
    });

    if (foreignTurns.length > 0) {
      return foreignTurns.map((turn, index) => <TranslationTurn key={`${turn.ts}-tr-${index}`} turn={turn} />);
    }

    return (
      <div className="live-empty">
        <span className="live-panel__icon">{panelIcons.translate}</span>
        <p>{live.loading ? 'Connecting to translation feed…' : 'Translation will appear here when non-English speech is detected'}</p>
      </div>
    );
  }, [live.loading, live.translationTurns]);

  return (
    <main className="page page--tight-bottom">
      <ScreenTitle icon={<Radio size={28} strokeWidth={2.1} />} title="Live Transcription" />

      <div className="live-status-row">
        <span className={`live-status live-status--${live.connected ? 'connected' : 'disconnected'}`}>{statusLabel}</span>
        <div className="live-controls">
          <div className="live-mode-toggle" role="tablist" aria-label="Live view mode">
            <button type="button" className={`live-mode-toggle__button${mode === 'transcription' ? ' is-active' : ''}`} onClick={() => setMode('transcription')}>Transcription</button>
            <button type="button" className={`live-mode-toggle__button${mode === 'translation' ? ' is-active' : ''}`} onClick={() => setMode('translation')}>Translation</button>
            <button type="button" className={`live-mode-toggle__button${mode === 'both' ? ' is-active' : ''}`} onClick={() => setMode('both')}>Both</button>
          </div>
          {live.lastUpdated ? <span className="live-status-note">Updated {formatTime(live.lastUpdated)}</span> : null}
        </div>
      </div>

      <div className={gridClass}>
        {showTranscription ? (
          <FeedPanel
            title="Transcription"
            subtitle="Raw transcript from translator stream"
            icon={panelIcons.mic}
            emptyText="Transcript will appear here when recording starts"
            feedRef={transcriptionRef}
          >
            {transcriptionContent}
          </FeedPanel>
        ) : null}

        {showTranslation ? (
          <FeedPanel
            title="Translation"
            subtitle="Blank until non-English speech is detected"
            icon={panelIcons.translate}
            emptyText="Translation will appear here when recording starts"
            feedRef={translationRef}
          >
            {translationContent}
          </FeedPanel>
        ) : null}
      </div>

      {!live.connected ? (
        <div className="live-disconnected-card">
          <strong>Disconnected</strong>
          <p>{live.error || 'Unable to reach the live companion stream.'}</p>
          <ActionButton tone="secondary" onClick={live.retry}>Retry Live Feed</ActionButton>
        </div>
      ) : null}

      <ActionButton tone="danger" className="penalty-button">
        {panelIcons.alert}
        <span>Issue On-Spot Penalty</span>
      </ActionButton>
    </main>
  );
}
