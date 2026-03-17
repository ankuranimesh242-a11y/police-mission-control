import { CheckCircle2, Mic, Globe, Volume2, Wifi } from 'lucide-react';
import { Card, ScreenTitle } from '../components/Cards';
import { syncState, systemChecks } from '../data/mockData';

const icons = [Mic, Wifi, Volume2, Globe];

export function SystemStatusPage() {
  return (
    <main className="page">
      <ScreenTitle icon={<CheckCircle2 size={28} strokeWidth={2.2} />} title="Checking System" />
      <Card className="status-card">
        <div className="status-checks">
          {systemChecks.map((check, index) => {
            const Icon = icons[index];
            return (
              <div key={check.label} className="status-toggle">
                <div className="status-toggle__label">
                  <Icon size={24} />
                  <span>{check.label}</span>
                </div>
                <div className="toggle toggle--on">
                  <span />
                </div>
              </div>
            );
          })}
        </div>

        <div className="status-footer">
          <CheckCircle2 size={48} />
          <span>AIDA Sync: {syncState}</span>
          <span className="sync-dot sync-dot--large" />
        </div>
      </Card>
    </main>
  );
}
