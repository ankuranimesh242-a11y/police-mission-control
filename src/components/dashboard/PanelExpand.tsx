import { X, Maximize2 } from 'lucide-react';
import { ReactNode } from 'react';

interface PanelExpandProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

export function PanelExpand({ open, onClose, title, children }: PanelExpandProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-stretch bg-[#060c15]/88 backdrop-blur-sm p-3">
      <div className="tactical-panel flex-1 flex flex-col overflow-hidden">
        <div className="px-4 py-2 border-b border-border flex items-center justify-between shrink-0 bg-[#0f1a2a]">
          <span className="text-xs font-semibold tracking-wider text-muted-foreground">{title}</span>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent transition-colors">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>
        <div className="flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
}

export function ExpandButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="h-6 w-6 inline-flex items-center justify-center rounded border border-border/80 bg-card/80 text-muted-foreground hover:text-foreground hover:bg-accent transition-all"
      title="Expand panel"
    >
      <Maximize2 className="w-3 h-3" />
    </button>
  );
}
