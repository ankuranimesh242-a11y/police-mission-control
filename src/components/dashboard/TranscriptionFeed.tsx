import { TranscriptLine } from '@/types';
import { OFFICER_HEX } from '@/data/mockData';
import { AlertTriangle, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface TranscriptionFeedProps {
  transcripts: TranscriptLine[];
  isActive: boolean;
}

export function TranscriptionFeed({ transcripts, isActive }: TranscriptionFeedProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcripts]);

  const filtered = filter
    ? transcripts.filter(t => t.text.toLowerCase().includes(filter.toLowerCase()) || t.officerId.toLowerCase().includes(filter.toLowerCase()))
    : transcripts;

  if (!isActive) {
    return (
      <div className="tactical-panel h-full flex items-center justify-center">
        <span className="text-muted-foreground text-sm">No active transcription</span>
      </div>
    );
  }

  return (
    <div className="tactical-panel h-full flex flex-col overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center gap-2">
        <span className="text-xs font-semibold tracking-wider text-muted-foreground">LIVE TRANSCRIPTION</span>
        <div className="flex-1" />
        <div className="relative">
          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Filter..."
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="text-[10px] bg-muted border-none rounded pl-6 pr-2 py-1 w-28 focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-2 space-y-1">
        {filtered.map(line => {
          const color = OFFICER_HEX[line.officerId] || '#6B7280';
          const hasConfidence = typeof line.confidence === 'number';
          const lowConf = hasConfidence && line.confidence < 70;

          return (
            <div
              key={line.id}
              className={`flex gap-2 text-xs py-1 px-2 rounded ${
                line.isUrgent ? 'border-l-2 border-l-destructive bg-destructive/5' : ''
              } ${lowConf ? 'opacity-50' : ''}`}
            >
              <span className="text-[10px] font-mono text-muted-foreground shrink-0 mt-0.5">
                {line.timestamp.toLocaleTimeString('sv-SE')}
              </span>
              <span className="font-bold shrink-0" style={{ color }}>
                {line.officerId}:
              </span>
              <span className={line.isUrgent ? 'font-semibold' : ''}>{line.text}</span>
              <span className={`text-[10px] font-mono shrink-0 mt-0.5 ${
                lowConf ? 'text-caution' : 'text-muted-foreground'
              }`}>
                {lowConf && <AlertTriangle className="w-2.5 h-2.5 inline mr-0.5 text-caution" />}
                {hasConfidence ? `${line.confidence}%` : '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
