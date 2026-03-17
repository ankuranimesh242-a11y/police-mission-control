import { AudioLines, FileText, IdCard, Languages, PlayCircle, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, AlertTag, ScreenTitle } from '../components/Cards';
import { SearchBar } from '../components/SearchBar';
import { recordings, type RecordingRecord } from '../data/mockData';

type RecordingIconType = 'video' | 'audio' | 'transcription' | 'report' | 'scan';

const recordingIconMap = {
  video: PlayCircle,
  audio: AudioLines,
  transcription: Languages,
  report: FileText,
  scan: IdCard,
} satisfies Record<RecordingIconType, LucideIcon>;

function getRecordIconType(record: RecordingRecord): RecordingIconType {
  const tags = record.tags.map((tag) => tag.toLowerCase());
  if (record.href.startsWith('/reports/')) return 'report';
  if (record.href.startsWith('/id-scan/')) return 'scan';
  if (tags.includes('video')) return 'video';
  if (tags.includes('audio')) return 'audio';
  if (tags.includes('transcribed') || tags.includes('transcription')) return 'transcription';
  return 'audio';
}

export function RecordingsListPage() {
  const [query, setQuery] = useState('');
  const filtered = useMemo(
    () => recordings.filter((record) => `${record.title} ${record.location}`.toLowerCase().includes(query.toLowerCase())),
    [query],
  );

  return (
    <main className="page">
      <ScreenTitle icon={<AudioLines size={28} strokeWidth={2.1} />} title="All Records" />
      <SearchBar value={query} onChange={setQuery} placeholder="Search Activity.." />
      <div className="stack-md recording-list">
        {filtered.map((record) => {
          const iconType = getRecordIconType(record);
          const Icon = recordingIconMap[iconType];

          return (
            <Link key={record.id} to={record.href} className={`record-card-link record-card-link--${record.tone}`}>
              <Card className={`record-card record-card--${record.tone}`}>
                <div className={`record-card__icon record-card__icon--${iconType}`}>
                  <Icon size={22} strokeWidth={2.1} />
                </div>
                <div className="record-card__content">
                  <strong>{record.title}</strong>
                  <p>{record.date}  •  {record.location}</p>
                  <div className="record-tags">
                    {record.tags.map((tag, index) => (
                      <AlertTag key={tag + index} tone={record.tone === 'warning' ? 'warning' : record.tone === 'primary' ? 'neutral' : 'success'}>{tag}</AlertTag>
                    ))}
                  </div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
