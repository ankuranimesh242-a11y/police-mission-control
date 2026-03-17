import { AudioLines, FileText, IdCard, LayoutDashboard, Radio } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const items = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/live', label: 'Live', icon: Radio },
  { to: '/id-scan', label: 'ID scan', icon: IdCard },
  { to: '/recordings', label: 'Recordings', icon: AudioLines },
  { to: '/reports', label: 'Reports', icon: FileText },
];

export function BottomNav() {
  return (
    <nav className="bottom-nav">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <span className="nav-icon-wrap">
            <Icon size={24} strokeWidth={2.1} />
          </span>
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
