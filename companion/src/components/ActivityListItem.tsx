import { ChevronRight, FileText, IdCard, PenLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { RecentItem } from '../data/mockData';
import { AlertTag } from './Cards';

const iconMap = {
  report: FileText,
  recording: PenLine,
  scan: IdCard,
};

const classMap = {
  report: 'activity-item__icon activity-item__icon--report',
  recording: 'activity-item__icon activity-item__icon--recording',
  scan: 'activity-item__icon activity-item__icon--scan',
};

export function ActivityListItem({ item }: { item: RecentItem }) {
  const Icon = iconMap[item.type];
  const tone = item.tone === 'warning' ? 'warning' : item.tone === 'success' ? 'success' : 'neutral';

  return (
    <Link to={item.href} className="activity-item">
      <span className={classMap[item.type]}>
        <Icon size={22} strokeWidth={2.1} />
      </span>
      <span className="activity-item__content">
        <strong>{item.title}</strong>
        <span>{item.meta}</span>
      </span>
      <span className="activity-item__meta">
        <AlertTag tone={tone}>{item.status}</AlertTag>
        <ChevronRight size={20} />
      </span>
    </Link>
  );
}
