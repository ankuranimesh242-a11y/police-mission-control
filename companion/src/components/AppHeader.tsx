import { BatteryMedium, Shield, Wifi, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { badgeBattery, officerName, syncState } from '../data/mockData';
import { useCompanionSession } from '../context/CompanionSessionContext';

function SignalBars() {
  return (
    <span className="signal-bars" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

function BatteryIcon() {
  return (
    <span className="battery-icon" aria-hidden="true">
      <span className="battery-icon__body">
        <span className="battery-icon__level" />
      </span>
      <span className="battery-icon__cap" />
    </span>
  );
}

export function AppHeader() {
  const navigate = useNavigate();
  const { syncModalOpen, toggleSyncModal, setSyncModalOpen } = useCompanionSession();

  return (
    <>
      <header className="app-header">
        <div className="status-bar">
          <span>9:41</span>
          <div className="status-icons">
            <SignalBars />
            <Wifi size={16} strokeWidth={2.2} />
            <BatteryIcon />
          </div>
        </div>
        <div className="hero-row">
          <button className="officer-badge officer-badge--button" onClick={() => navigate('/dashboard')} aria-label="Open dashboard">
            <div className="officer-badge__inner">
              <Shield size={28} strokeWidth={2.2} />
              <span>P1</span>
              <span>Svensson</span>
            </div>
          </button>
          <button className="sync-pill" onClick={toggleSyncModal} aria-expanded={syncModalOpen} aria-controls="badge-sync-modal">
            <Wifi size={15} />
            <span>AIDA Sync: {syncState}</span>
            <span className="sync-dot" />
            <BatteryMedium size={15} />
            <span className="sync-battery">{badgeBattery}</span>
          </button>
        </div>
        <p className="officer-name">{officerName}</p>
      </header>

      {syncModalOpen ? (
        <div className="sync-modal-backdrop" onClick={() => setSyncModalOpen(false)}>
          <section
            id="badge-sync-modal"
            className="sync-modal card"
            role="dialog"
            aria-modal="true"
            aria-label="Badge sync status"
            onClick={(event) => event.stopPropagation()}
          >
            <button className="sync-modal__close" onClick={toggleSyncModal} aria-label="Close sync status">
              <X size={22} />
            </button>
            <div className="sync-modal__header">
              <span className="sync-dot sync-dot--large" />
              <div>
                <strong>AIDA Sync Active</strong>
                <p>All companion systems are connected and ready.</p>
              </div>
            </div>
            <div className="sync-modal__stats">
              <div>
                <span>Connection</span>
                <strong>{syncState}</strong>
              </div>
              <div>
                <span>Badge battery</span>
                <strong>{badgeBattery}</strong>
              </div>
            </div>
            <div className="sync-modal__actions">
              <button className="action-button action-button--secondary" onClick={toggleSyncModal}>Close</button>
              <button className="action-button action-button--primary" onClick={() => { setSyncModalOpen(false); navigate('/system-status'); }}>
                Open System Status
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
