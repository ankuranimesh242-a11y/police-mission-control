import { Outlet } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { CameraCaptureOverlay } from '../components/CameraCaptureOverlay';
import { useCompanionScrollSync } from '../hooks/useCompanionUiSync';

export function AppLayout() {
  useCompanionScrollSync({ containerId: 'window' });

  return (
    <div className="mobile-shell">
      <AppHeader />
      <Outlet />
      <BottomNav />
      <CameraCaptureOverlay />
    </div>
  );
}
