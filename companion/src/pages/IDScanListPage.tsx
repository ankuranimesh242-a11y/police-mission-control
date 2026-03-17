import { IdCard, ScanSearch } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActionButton, Card, ScreenTitle } from '../components/Cards';
import { SearchBar } from '../components/SearchBar';
import { useCompanionSession } from '../context/CompanionSessionContext';
import { useCompanionStateSync } from '../hooks/useCompanionUiSync';

function formatScanSubtitle(createdAt?: string, fallback?: string) {
  if (!createdAt) return fallback || 'State ID scan during routine stop';
  const stamp = new Date(createdAt);
  if (Number.isNaN(stamp.getTime())) return fallback || 'State ID scan during routine stop';
  return `${stamp.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} • ${stamp.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`;
}

export function IDScanListPage() {
  const [query, setQuery] = useState('');
  const { idScans, clearIdScan, requestIdScanCapture } = useCompanionSession();

  useCompanionStateSync({
    scope: 'idscan',
    state: { scanId: null, videoInfoOpen: false },
    applyState: () => {
      // Route sync handles navigation. This state packet marks detail section closed on list view.
    },
  });

  const liveScans = useMemo(() => idScans.map((scan) => ({
    id: scan.id,
    personName: scan.title || scan.fullName || 'ID Verification',
    subtitle: formatScanSubtitle(scan.createdAt, scan.subtitle),
    alert: scan.alert,
    status: scan.status || 'Clear',
  })), [idScans]);

  const filtered = useMemo(
    () => liveScans.filter((scan) => scan.personName.toLowerCase().includes(query.toLowerCase())),
    [query, liveScans],
  );

  return (
    <main className="page page--tight-bottom">
      <ScreenTitle icon={<ScanSearch size={28} strokeWidth={2.1} />} title="ID scan" />

      <section className="section-block compact-top">
        <ActionButton className="full-width" onClick={() => { void requestIdScanCapture(); }}>Check ID</ActionButton>
        <h2>Recent Activity</h2>
        <div className="stack-md">
          {filtered.length > 0 ? filtered.map((scan) => (
            <Link key={scan.id} to={`/id-scan/${scan.id}`} className="scan-list-card">
              <Card className="scan-list-card__inner">
                <div className="scan-list-card__icon"><IdCard size={22} strokeWidth={2.1} /></div>
                <div className="scan-list-card__content">
                  <strong>{scan.personName}</strong>
                  <p>{scan.subtitle}</p>
                </div>
                <button
                  type="button"
                  className={`scan-status ${scan.alert ? 'scan-status--alert' : 'scan-status--clear'}`}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    void clearIdScan(scan.id);
                  }}
                >
                  {scan.status}
                </button>
              </Card>
            </Link>
          )) : (
            <Card className="scan-list-card__inner">
              <div className="scan-list-card__icon"><IdCard size={22} strokeWidth={2.1} /></div>
              <div className="scan-list-card__content">
                <strong>No scans yet</strong>
                <p>Use Check ID to capture the first document during the demo.</p>
              </div>
            </Card>
          )}
        </div>
      </section>

      <section className="section-block search-section">
        <h2>Search Earlier ID Scans</h2>
        <SearchBar value={query} onChange={setQuery} />
      </section>
    </main>
  );
}
