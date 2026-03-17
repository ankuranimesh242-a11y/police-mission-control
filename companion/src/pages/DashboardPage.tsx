import { ChevronRight, Clock3, FileText, Home, Video } from 'lucide-react';
import { ActivityListItem } from '../components/ActivityListItem';
import { Card, ScreenTitle } from '../components/Cards';
import { dashboardActions, recentActivity } from '../data/mockData';
import { Link } from 'react-router-dom';

const iconMap = {
  pending: Clock3,
  records: Video,
};

export function DashboardPage() {
  return (
    <main className="page">
      <ScreenTitle icon={<Home size={28} strokeWidth={2.1} />} title="Active AIDA Overview" />

      <div className="stack-lg">
        {dashboardActions.map((action) => {
          const Icon = iconMap[action.id as keyof typeof iconMap] ?? FileText;
          return (
            <Link key={action.id} to={action.href} className={`overview-card overview-card--${action.tone}`}>
              <div className="overview-card__top">
                <span className="overview-card__mini"><Icon size={24} /></span>
                <span className="overview-card__eyebrow">{action.eyebrow}</span>
                <span className="overview-card__clock"><Clock3 size={28} /></span>
              </div>
              <p className="overview-card__title">{action.title}</p>
              <div className="overview-card__cta">
                <span>{action.description}</span>
                <ChevronRight size={22} />
              </div>
            </Link>
          );
        })}
      </div>

      <section className="section-block">
        <h2>Recent Activity</h2>
        <Card className="activity-list-card plain-card">
          {recentActivity.map((item) => (
            <ActivityListItem key={item.id} item={item} />
          ))}
        </Card>
      </section>
    </main>
  );
}
