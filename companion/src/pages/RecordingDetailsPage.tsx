import { AudioLines, ChevronDown, ChevronUp, Languages, PlayCircle, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ActionButton, Card, ScreenTitle } from '../components/Cards';
import { recordings } from '../data/mockData';
import { useCompanionStateSync } from '../hooks/useCompanionUiSync';

export function RecordingDetailsPage() {
  const { recordId } = useParams();
  const record = recordings.find((item) => item.id === recordId);
  const [activePanel, setActivePanel] = useState<'video' | 'audio' | 'transcript' | null>(null);

  useCompanionStateSync({
    scope: 'recording',
    state: { recordId: recordId ?? null, activePanel },
    applyState: (state) => {
      if (state.recordId && state.recordId !== recordId) return;
      const next = state.activePanel as typeof activePanel;
      if (next !== activePanel) setActivePanel(next ?? null);
    },
  });

  if (!record) return <main className="page"><p>Recording not found.</p></main>;

  const togglePanel = (panel: 'video' | 'audio' | 'transcript') => {
    setActivePanel((current) => (current === panel ? null : panel));
  };

  return (
    <main className="page">
      <ScreenTitle icon={<AudioLines size={28} strokeWidth={2.1} />} title={record.detailTitle} />
      <Card className="recording-detail-shell">
        {record.approvalText ? <div className="approval-banner">{record.approvalText}</div> : null}

        <button type="button" className="media-tile media-tile--video media-button" onClick={() => togglePanel('video')}>
          <div className="rec-pill">REC</div>
          <span className="media-tile__open-indicator">
            <PlayCircle size={22} />
            {activePanel === 'video' ? 'Hide player' : 'Open player'}
          </span>
          <div className="media-tile__footer">
            <strong>{record.videoLabel}</strong>
            <span>{record.date}</span>
          </div>
        </button>

        {activePanel === 'video' && record.videoSrc ? (
          <div className="media-panel">
            <video className="embedded-media-player" controls playsInline preload="metadata">
              <source src={record.videoSrc} type="video/mp4" />
              Your browser does not support the demo video.
            </video>
            <p className="media-panel__caption">Demo traffic stop clip streamed from local companion assets.</p>
          </div>
        ) : null}

        <button type="button" className="media-tile media-tile--audio media-button" onClick={() => togglePanel('audio')}>
          <span className="media-tile__center-icon"><Volume2 size={34} /></span>
          <span className="media-tile__open-indicator media-tile__open-indicator--light">
            <AudioLines size={20} />
            {activePanel === 'audio' ? 'Hide player' : 'Play audio'}
          </span>
          <div className="media-tile__footer media-tile__footer--light">
            <strong>{record.audioLabel}</strong>
            <span>{record.date}</span>
          </div>
        </button>

        {activePanel === 'audio' && record.audioSrc ? (
          <div className="media-panel media-panel--audio">
            <audio className="embedded-audio-player" controls preload="metadata">
              <source src={record.audioSrc} type="audio/mpeg" />
              Your browser does not support the demo audio.
            </audio>
            <p className="media-panel__caption">Companion audio clip linked to this recording.</p>
          </div>
        ) : null}

        <button type="button" className="media-tile media-tile--audio media-button" onClick={() => togglePanel('transcript')}>
          <span className="media-tile__center-icon"><Languages size={34} /></span>
          <span className="media-tile__open-indicator media-tile__open-indicator--light">
            {activePanel === 'transcript' ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            {activePanel === 'transcript' ? 'Hide transcript' : 'Open transcript'}
          </span>
          <div className="media-tile__footer media-tile__footer--light">
            <strong>{record.transcriptLabel}</strong>
            <span>{record.date}</span>
          </div>
        </button>

        {activePanel === 'transcript' ? (
          <div className="media-panel media-panel--transcript">
            <div className="transcript-viewer">
              {record.transcript.map((line, index) => (
                <p key={`${record.id}-${index}`}>
                  <span>T+0{index + 1}</span>
                  {line}
                </p>
              ))}
            </div>
          </div>
        ) : null}

        <ActionButton tone="danger" className="penalty-button">
          <span>⚠</span>
          <span>Issue On-Spot Penalty</span>
        </ActionButton>
      </Card>
    </main>
  );
}
