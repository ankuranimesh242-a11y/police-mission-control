import { FileText, PenLine } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTag, Card, ScreenTitle } from '../components/Cards';
import { useCompanionSession } from '../context/CompanionSessionContext';
import { useCompanionStateSync } from '../hooks/useCompanionUiSync';

export function ReportsListPage() {
  const location = useLocation();
  const { reports } = useCompanionSession();

  useCompanionStateSync({
    scope: 'report',
    state: { reportId: null, detailOpen: false },
    applyState: () => {
      // Route sync handles navigation. This state packet only marks detail closed on list view.
    },
  });
  const actionNeeded = reports.filter((report) => report.status === 'Action Needed');
  const submitted = reports.filter((report) => report.status === 'Submitted');
  const submittedConfirmation = location.state && typeof location.state === 'object' && 'confirmation' in location.state;

  return (
    <main className="page page--tight-bottom">
      <ScreenTitle icon={<FileText size={28} strokeWidth={2.1} />} title="AI Reports" />

      {submittedConfirmation ? <div className="detail-confirmation-banner">Report approved and submitted.</div> : null}

      <Card className="report-group report-group--warning">
        <div className="report-group__header report-group__header--warning">Action Needed ({actionNeeded.length})</div>
        <div className="stack-md">
          {actionNeeded.map((report) => (
            <Link key={report.id} to={report.href} className="report-list-item report-list-item--warning">
              <div className="report-list-item__icon"><PenLine size={22} strokeWidth={2.1} /></div>
              <div className="report-list-item__content">
                <strong>{report.title}</strong>
                <p>{report.date}  •  {report.location}</p>
                <AlertTag tone="warning">Pending Approval</AlertTag>
              </div>
              <span className="review-chip">Review →</span>
            </Link>
          ))}
          {!actionNeeded.length ? <p className="empty-state">No reports waiting for approval.</p> : null}
        </div>
      </Card>

      <Card className="report-group report-group--success">
        <div className="report-group__header report-group__header--success">Submitted ({submitted.length})</div>
        <div className="stack-md">
          {submitted.map((report) => (
            <Link key={report.id} to={report.href} className="report-list-item report-list-item--success">
              <div className="report-list-item__icon report-list-item__icon--success"><FileText size={22} strokeWidth={2.1} /></div>
              <div className="report-list-item__content">
                <strong>{report.title}</strong>
                <p>{report.date}  •  {report.location}</p>
                {report.approvedLabel ? <AlertTag tone="success">{report.approvedLabel}</AlertTag> : null}
              </div>
            </Link>
          ))}
        </div>
      </Card>
    </main>
  );
}
