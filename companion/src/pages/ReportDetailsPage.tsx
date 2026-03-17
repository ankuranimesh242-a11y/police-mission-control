import { ChevronDown, ChevronLeft, ChevronUp, FileText, CheckCircle2, Languages } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ActionButton, Card, ScreenTitle } from '../components/Cards';
import { useCompanionSession } from '../context/CompanionSessionContext';
import { useCompanionStateSync } from '../hooks/useCompanionUiSync';

export function ReportDetailsPage() {
  const navigate = useNavigate();
  const { reportId } = useParams();
  const { reports, updateReportSummary, approveReport } = useCompanionSession();
  const report = reports.find((item) => item.id === reportId);
  const [isEditing, setIsEditing] = useState(false);
  const [draftSummary, setDraftSummary] = useState(report?.summaryBody ?? '');
  const [showSubmittedBanner, setShowSubmittedBanner] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  useCompanionStateSync({
    scope: 'report',
    state: {
      reportId: reportId ?? null,
      detailOpen: true,
      isEditing,
      showTranscript,
      showSubmittedBanner,
    },
    applyState: (state) => {
      if (state.reportId && state.reportId !== reportId) return;
      if (typeof state.isEditing === 'boolean' && state.isEditing !== isEditing) setIsEditing(state.isEditing);
      if (typeof state.showTranscript === 'boolean' && state.showTranscript !== showTranscript) setShowTranscript(state.showTranscript);
      if (typeof state.showSubmittedBanner === 'boolean' && state.showSubmittedBanner !== showSubmittedBanner) setShowSubmittedBanner(state.showSubmittedBanner);
    },
  });

  if (!report) return <main className="page"><p>Report not found.</p></main>;

  const submitted = report.status === 'Submitted';
  const summaryBody = isEditing ? draftSummary : report.summaryBody;

  return (
    <main className="page page--tight-bottom">
      <ScreenTitle icon={<FileText size={28} strokeWidth={2.1} />} title={report.summaryTitle} />

      <Card className={`report-detail-shell ${submitted ? 'report-detail-shell--submitted' : ''}`}>
        <button className="back-chev" aria-label="Back" onClick={() => navigate('/reports')}>
          <ChevronLeft size={28} />
        </button>

        <div className="report-detail-head">
          <div className={`report-list-item__icon ${submitted ? 'report-list-item__icon--success' : ''}`} />
          <div>
            <strong>{report.title}</strong>
            <p>ID: {report.incidentId}</p>
            <p>{report.date}  •  {report.location}</p>
            {report.approvedLabel ? <span className="submitted-chip">{report.approvedLabel}</span> : null}
          </div>
        </div>

        {showSubmittedBanner ? (
          <div className="detail-confirmation-banner">
            <CheckCircle2 size={18} />
            <span>Report approved and submitted.</span>
          </div>
        ) : null}

        <h3 className="official-summary">OFFICIAL SUMMARY</h3>
        <div className={`official-summary-box ${submitted ? 'official-summary-box--submitted' : ''}`}>
          {isEditing ? (
            <textarea
              className="summary-editor"
              value={draftSummary}
              onChange={(event) => setDraftSummary(event.target.value)}
              aria-label="Edit official summary"
            />
          ) : (
            summaryBody.split('\n').map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))
          )}
        </div>

        {!submitted ? (
          <div className="report-actions">
            {isEditing ? (
              <>
                <ActionButton tone="secondary" onClick={() => { updateReportSummary(report.id, draftSummary); setIsEditing(false); }}>Save summary</ActionButton>
                <ActionButton tone="danger" onClick={() => { setDraftSummary(report.summaryBody); setIsEditing(false); }}>Cancel</ActionButton>
              </>
            ) : (
              <>
                <ActionButton tone="secondary" onClick={() => setIsEditing(true)}>Edit</ActionButton>
                <ActionButton tone="primary" onClick={() => {
                  if (draftSummary !== report.summaryBody) updateReportSummary(report.id, draftSummary);
                  approveReport(report.id);
                  setShowSubmittedBanner(true);
                  navigate('/reports', { replace: true, state: { confirmation: 'submitted' } });
                }}>
                  Approve &amp; Submit
                </ActionButton>
              </>
            )}
          </div>
        ) : null}

        <button
          className={`transcript-dropdown ${submitted ? 'transcript-dropdown--submitted' : ''}`}
          onClick={() => setShowTranscript((current) => !current)}
          type="button"
        >
          <span className="transcript-dropdown__label">
            <Languages size={18} />
            <span>Reference Transcript</span>
          </span>
          {showTranscript ? <ChevronUp size={22} /> : <ChevronDown size={22} />}
        </button>

        {showTranscript ? (
          <div className="report-transcript-panel">
            <div className="transcript-viewer transcript-viewer--report">
              {report.transcript.map((line, index) => (
                <p key={`${report.id}-${index}`}>
                  <span>Line {index + 1}</span>
                  {line}
                </p>
              ))}
            </div>
          </div>
        ) : null}

        {submitted ? (
          <ActionButton tone="danger" className="penalty-button">
            <span>⚠</span>
            <span>Issue On-Spot Penalty</span>
          </ActionButton>
        ) : null}
      </Card>
    </main>
  );
}
