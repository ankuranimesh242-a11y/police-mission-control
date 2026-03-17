import { ReactNode } from 'react';
import { AlertTriangle, ChevronDown, Languages, Mic, PenLine, PlayCircle, ShieldAlert } from 'lucide-react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`.trim()}>{children}</section>;
}

export function ScreenTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="screen-title">
      <span className="screen-title__icon">{icon}</span>
      <h1>{title}</h1>
    </div>
  );
}

export function SearchBarShell({ children }: { children: ReactNode }) {
  return <div className="search-shell">{children}</div>;
}

export function AlertTag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warning' | 'danger' | 'success' }) {
  return <span className={`alert-tag alert-tag--${tone}`}>{children}</span>;
}

export function ActionButton({
  children,
  tone = 'primary',
  className = '',
  onClick,
  type = 'button',
}: {
  children: ReactNode;
  tone?: 'primary' | 'secondary' | 'danger';
  className?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
}) {
  return <button type={type} onClick={onClick} className={`action-button action-button--${tone} ${className}`.trim()}>{children}</button>;
}

export function PersonDetailsCard({ children }: { children: ReactNode }) {
  return <Card className="person-card">{children}</Card>;
}

export function SummaryCard({ label, children, className = '' }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={`summary-card ${className}`.trim()}>
      {label ? <p className="summary-card__label">{label}</p> : null}
      {children}
    </Card>
  );
}

export function TranscriptionPanel({ title, body, accent = 'mint' }: { title: string; body: string; accent?: 'mint' | 'sand' }) {
  return (
    <Card className={`transcription-panel transcription-panel--${accent}`}>
      <h3>{title}</h3>
      <p>{body}</p>
    </Card>
  );
}

export const panelIcons = {
  mic: <Mic size={42} strokeWidth={1.8} />,
  translate: <Languages size={42} strokeWidth={1.8} />,
  video: <PlayCircle size={38} strokeWidth={1.8} />,
  pen: <PenLine size={38} strokeWidth={1.8} />,
  alert: <AlertTriangle size={24} strokeWidth={1.8} />,
  shield: <ShieldAlert size={24} strokeWidth={1.8} />,
  chevronDown: <ChevronDown size={24} strokeWidth={1.8} />,
};
