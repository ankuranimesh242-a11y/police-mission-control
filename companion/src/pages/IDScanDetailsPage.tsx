import { ArrowLeft, ScanSearch, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ActionButton, AlertTag, Card, PersonDetailsCard, ScreenTitle } from '../components/Cards';
import { useCompanionSession } from '../context/CompanionSessionContext';
import { useCompanionStateSync } from '../hooks/useCompanionUiSync';
import { idScans as mockIdScans } from '../data/mockData';
import { pickRegistryRecords, REGISTRY_RECORDS } from '../../../src/utils/registry';

const EMPTY = '—';

export function IDScanDetailsPage() {
  const navigate = useNavigate();
  const { scanId } = useParams();
  const { idScans, clearIdScan } = useCompanionSession();
  const [registryRecords] = useState(() => pickRegistryRecords(REGISTRY_RECORDS));
  const [videoInfoOpen, setVideoInfoOpen] = useState(true);

  const liveScan = useMemo(() => idScans.find((item) => item.id === scanId), [idScans, scanId]);
  const mockScan = mockIdScans.find((item) => item.id === scanId);

  if (!liveScan && !mockScan) return <main className="page"><p>Scan not found.</p></main>;

  const fullName = liveScan?.fullName || (mockScan ? mockScan.extractedProfile.fullName : EMPTY);
  const personalNumber = liveScan?.fields.personalNumber || (mockScan ? mockScan.extractedProfile.personalNumber : EMPTY);
  const alert = liveScan?.alert ?? mockScan?.alert ?? false;

  const facts = {
    dateOfBirth: liveScan?.fields.dateOfBirth || mockScan?.summary.dateOfBirth || EMPTY,
    nationality: liveScan?.fields.nationality || mockScan?.summary.nationality || EMPTY,
    sex: liveScan?.fields.sex || mockScan?.summary.sex || EMPTY,
    personalNumber,
  };

  const fields = [
    { label: 'Last name', value: liveScan?.fields.surname || mockScan?.extractedProfile.surname || EMPTY },
    { label: 'First name(s)', value: liveScan?.fields.givenNames || mockScan?.extractedProfile.givenNames || EMPTY },
    { label: 'Date of birth', value: liveScan?.fields.dateOfBirth || mockScan?.extractedProfile.dateOfBirth || EMPTY },
    { label: 'Nationality', value: liveScan?.fields.nationality || mockScan?.extractedProfile.nationality || EMPTY },
    { label: 'Sex', value: liveScan?.fields.sex || mockScan?.extractedProfile.sex || EMPTY },
    { label: '4a Issue date', value: liveScan?.fields.dateIssued || mockScan?.extractedProfile.dateIssued || EMPTY },
    { label: '4b Expiry date', value: liveScan?.fields.dateExpiry || mockScan?.extractedProfile.dateExpiry || EMPTY },
    { label: '4c Issuing authority', value: liveScan?.fields.issuer || mockScan?.extractedProfile.issuer || EMPTY },
    {
      label: '4d License number / ID reference',
      value: liveScan?.fields.idReference || liveScan?.fields.idReferenceNumber || mockScan?.extractedProfile.idReferenceNumber || EMPTY,
    },
    { label: '5 Social security number / personal number', value: personalNumber },
    { label: 'Categories', value: liveScan?.fields.categories || mockScan?.extractedProfile.categories || EMPTY },
  ];

  const title = liveScan?.title || mockScan?.personName || 'ID scan';
  const subtitle = liveScan?.subtitle || mockScan?.subtitle || 'State ID scan during routine stop';
  const photoUrl = liveScan?.imageRef || liveScan?.photoUrl || null;

  useCompanionStateSync({
    scope: 'idscan',
    state: { scanId: scanId ?? null, videoInfoOpen },
    applyState: (state) => {
      if (state.scanId && state.scanId !== scanId) return;
      if (typeof state.videoInfoOpen === 'boolean' && state.videoInfoOpen !== videoInfoOpen) {
        setVideoInfoOpen(state.videoInfoOpen);
      }
    },
  });

  return (
    <main className="page page--tight-bottom">
      <ScreenTitle icon={<ScanSearch size={28} strokeWidth={2.1} />} title="ID scan" />
      <PersonDetailsCard>
        <button className="close-icon" aria-label="Close details" onClick={() => navigate('/id-scan')}><X size={30} /></button>
        <button className="detail-back-button" aria-label="Back to ID scans" onClick={() => navigate('/id-scan')}><ArrowLeft size={22} /></button>

        <div className="id-detail-card__header">
          <div className="scan-list-card__icon" />
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
        </div>

        <button
          className="transcript-dropdown"
          type="button"
          onClick={() => setVideoInfoOpen((current) => !current)}
        >
          <span className="transcript-dropdown__label">
            <span>Video information</span>
          </span>
          <span>{videoInfoOpen ? '▴' : '▾'}</span>
        </button>

        {videoInfoOpen ? (
          <section className="id-verification-panel">
            <div className="id-facts id-facts--compact">
              <p><span>Date of birth</span><strong>{facts.dateOfBirth}</strong></p>
              <p><span>Nationality</span><strong>{facts.nationality}</strong></p>
              <p><span>Sex</span><strong>{facts.sex}</strong></p>
              <p><span>Personal Number</span><strong>{facts.personalNumber}</strong></p>
            </div>

            <div className="id-fields-scroll" aria-label="Extracted ID fields">
              <div className="id-fields-grid">
                {fields.map((field) => (
                  <div key={field.label} className="id-field-item">
                    <span>{field.label}</span>
                    <strong>{field.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        <div className="id-action-row">
          <AlertTag tone={alert ? 'danger' : 'neutral'}>{alert ? 'Alert' : 'No alert'}</AlertTag>
          {liveScan ? (
            <ActionButton
              tone="secondary"
              className="id-action-row__clear"
              onClick={() => {
                void clearIdScan(liveScan.id).then(() => navigate('/id-scan'));
              }}
            >
              Clear
            </ActionButton>
          ) : null}
        </div>

        <Card className="prior-records-card">
          <h3>Prior Records</h3>
          <div className="stack-sm">
            {registryRecords.map((record) => (
              <div key={record.id} className="prior-record-entry">
                <strong>{record.id}</strong>
                <span>{record.offense}</span>
                <span>Status: {record.status} · Updated: {record.updatedAt}</span>
              </div>
            ))}
          </div>
        </Card>

        <section className="id-photo-card">
          <p className="extracted-profile__eyebrow">DOCUMENT PHOTO</p>
          <div className="id-photo-card__frame">
            {photoUrl ? (
              <img src={photoUrl} alt="Scanned ID document" className="id-photo-card__img" />
            ) : (
              <div className="id-photo-card__image" />
            )}
          </div>
        </section>
      </PersonDetailsCard>
    </main>
  );
}
