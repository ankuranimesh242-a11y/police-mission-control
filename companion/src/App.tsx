import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './layout/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { LivePage } from './pages/LivePage';
import { IDScanListPage } from './pages/IDScanListPage';
import { IDScanDetailsPage } from './pages/IDScanDetailsPage';
import { RecordingsListPage } from './pages/RecordingsListPage';
import { RecordingDetailsPage } from './pages/RecordingDetailsPage';
import { ReportsListPage } from './pages/ReportsListPage';
import { ReportDetailsPage } from './pages/ReportDetailsPage';
import { SystemStatusPage } from './pages/SystemStatusPage';

function DashboardRedirect() {
  const location = useLocation();
  return <Navigate to={{ pathname: '/dashboard', search: location.search }} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/live" element={<LivePage />} />
        <Route path="/id-scan" element={<IDScanListPage />} />
        <Route path="/id-scan/:scanId" element={<IDScanDetailsPage />} />
        <Route path="/recordings" element={<RecordingsListPage />} />
        <Route path="/recordings/:recordId" element={<RecordingDetailsPage />} />
        <Route path="/reports" element={<ReportsListPage />} />
        <Route path="/reports/:reportId" element={<ReportDetailsPage />} />
        <Route path="/system-status" element={<SystemStatusPage />} />
      </Route>
      <Route path="*" element={<DashboardRedirect />} />
    </Routes>
  );
}
