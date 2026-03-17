import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RotateCcw, RotateCw, Upload, UserSquare2 } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { scanSwedishId } from '@/utils/id_scanner';
import { getExifOrientationRotation } from '@/utils/exif_orientation';
import { pickRegistryRecords, REGISTRY_RECORDS } from '@/utils/registry';

interface SwedishIdData {
  surname: string;
  givenNames: string;
  nationality: string;
  sex: string;
  dateOfBirth: string;
  personalNumber: string;
  issuer: string;
  dateIssued: string;
  dateExpiry: string;
  idReferenceNumber: string;
  categories: string;
  photoUrl: string;
}

interface IDLookupPrefill {
  id?: string;
  fullName?: string | null;
  imageRef?: string | null;
  photoUrl?: string | null;
  rawText?: string | null;
  rotation?: number | null;
  fields?: {
    surname?: string | null;
    givenNames?: string | null;
    nationality?: string | null;
    sex?: string | null;
    dateOfBirth?: string | null;
    personalNumber?: string | null;
    issuer?: string | null;
    dateIssued?: string | null;
    dateExpiry?: string | null;
    idReference?: string | null;
    idReferenceNumber?: string | null;
    categories?: string | null;
  };
}

interface IDLookupModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefillScan?: IDLookupPrefill | null;
  onLoadLatestCompanionScan?: () => Promise<void> | void;
}

const EMPTY_VALUE = '—';

const EMPTY_DATA: SwedishIdData = {
  surname: EMPTY_VALUE,
  givenNames: EMPTY_VALUE,
  nationality: EMPTY_VALUE,
  sex: EMPTY_VALUE,
  dateOfBirth: EMPTY_VALUE,
  personalNumber: EMPTY_VALUE,
  issuer: EMPTY_VALUE,
  dateIssued: EMPTY_VALUE,
  dateExpiry: EMPTY_VALUE,
  idReferenceNumber: EMPTY_VALUE,
  categories: EMPTY_VALUE,
  photoUrl: '',
};

const fieldOrder: Array<{ label: string; key: keyof Omit<SwedishIdData, 'photoUrl'> }> = [
  { label: 'Surname (1)', key: 'surname' },
  { label: 'Given names (2)', key: 'givenNames' },
  { label: 'Date of birth (3)', key: 'dateOfBirth' },
  { label: 'Nationality / country (3)', key: 'nationality' },
  { label: 'Sex', key: 'sex' },
  { label: 'Date issued (4a)', key: 'dateIssued' },
  { label: 'Date expiry (4b)', key: 'dateExpiry' },
  { label: 'Issuer (4c)', key: 'issuer' },
  { label: 'ID reference number (4d)', key: 'idReferenceNumber' },
  { label: 'Personal number (5)', key: 'personalNumber' },
  { label: 'Categories (9)', key: 'categories' },
];

function normalizeRotationDegrees(value: number | null | undefined): number {
  const normalized = ((Math.round(value || 0) % 360) + 360) % 360;
  return normalized === 90 || normalized === 180 || normalized === 270 ? normalized : 0;
}

function normalizeFieldValue(value: string | null | undefined): string {
  return value && value.toString().trim() ? value : EMPTY_VALUE;
}

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File | null> {
  const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/);
  if (!match) return null;

  const mimeType = match[1] || 'image/jpeg';
  const body = match[3] || '';

  try {
    const binary = match[2] ? atob(body) : decodeURIComponent(body);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new File([bytes], filename, { type: mimeType });
  } catch {
    return null;
  }
}

export function IDLookupModal({ open, onOpenChange, prefillScan, onLoadLatestCompanionScan }: IDLookupModalProps) {
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [selectedPhotoUrl, setSelectedPhotoUrl] = useState('');
  const [manualRotation, setManualRotation] = useState(0);
  const [frontExifRotation, setFrontExifRotation] = useState(0);
  const [backExifRotation, setBackExifRotation] = useState(0);
  const [scannerRotation, setScannerRotation] = useState<number | null>(null);
  const [data, setData] = useState<SwedishIdData>(EMPTY_DATA);
  const [rawText, setRawText] = useState('');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('Awaiting upload...');
  const [scanState, setScanState] = useState<'idle' | 'processing' | 'success' | 'error'>('idle');
  const [registryOpen, setRegistryOpen] = useState(false);
  const [registryRecords, setRegistryRecords] = useState(() => pickRegistryRecords(REGISTRY_RECORDS));

  useEffect(() => {
    return () => {
      if (data.photoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(data.photoUrl);
      }
    };
  }, [data.photoUrl]);

  useEffect(() => {
    const selectedFile = frontFile || backFile;
    if (!selectedFile) {
      setSelectedPhotoUrl('');
      return;
    }

    const localPhotoUrl = URL.createObjectURL(selectedFile);
    setSelectedPhotoUrl(localPhotoUrl);

    return () => {
      URL.revokeObjectURL(localPhotoUrl);
    };
  }, [frontFile, backFile]);

  useEffect(() => {
    if (!prefillScan?.id) return;

    const nextPhotoUrl = prefillScan.photoUrl || prefillScan.imageRef || '';
    const nextData: SwedishIdData = {
      surname: normalizeFieldValue(prefillScan.fields?.surname),
      givenNames: normalizeFieldValue(prefillScan.fields?.givenNames),
      nationality: normalizeFieldValue(prefillScan.fields?.nationality),
      sex: normalizeFieldValue(prefillScan.fields?.sex),
      dateOfBirth: normalizeFieldValue(prefillScan.fields?.dateOfBirth),
      personalNumber: normalizeFieldValue(prefillScan.fields?.personalNumber),
      issuer: normalizeFieldValue(prefillScan.fields?.issuer),
      dateIssued: normalizeFieldValue(prefillScan.fields?.dateIssued),
      dateExpiry: normalizeFieldValue(prefillScan.fields?.dateExpiry),
      idReferenceNumber: normalizeFieldValue(prefillScan.fields?.idReferenceNumber || prefillScan.fields?.idReference),
      categories: normalizeFieldValue(prefillScan.fields?.categories),
      photoUrl: nextPhotoUrl,
    };

    setData(nextData);
    setRawText(prefillScan.rawText || 'No OCR text returned by scanner.');
    setOcrProgress(100);
    setOcrStatus('Latest phone scan loaded');
    setScanState('success');
    setScannerRotation(normalizeRotationDegrees(prefillScan.rotation));
    setManualRotation(0);
    setFrontExifRotation(0);
    setBackExifRotation(0);
    setRegistryRecords(pickRegistryRecords(REGISTRY_RECORDS));

    if (nextPhotoUrl.startsWith('data:')) {
      void dataUrlToFile(nextPhotoUrl, `${prefillScan.id || 'id-scan'}-front.jpg`).then((file) => {
        if (!file) return;
        setFrontFile(file);
        setBackFile(null);
      });
    }
  }, [prefillScan]);

  const missingFieldCount = useMemo(
    () => fieldOrder.reduce((count, field) => count + (data[field.key] === EMPTY_VALUE ? 1 : 0), 0),
    [data],
  );

  const selectedExifRotation = frontFile ? frontExifRotation : backExifRotation;
  const previewRotation = normalizeRotationDegrees((scannerRotation || 0) + selectedExifRotation + manualRotation);

  const runPythonIdScanner = async () => {
    if (!frontFile && !backFile) {
      setScanState('error');
      setOcrStatus('Please select Front and/or Back image before scanning');
      return;
    }

    setScanState('processing');
    setOcrProgress(15);
    setOcrStatus('Uploading and starting OCR...');
    setRawText('');
    setScannerRotation(null);

    try {
      const scanResult = await scanSwedishId({ frontFile, backFile, sessionId: 'active' });
      setOcrProgress(80);

      const detectedScannerRotation = frontFile ? scanResult.frontRotation : scanResult.backRotation;
      setScannerRotation(detectedScannerRotation ?? 0);

      setData({
        surname: scanResult.surname || EMPTY_VALUE,
        givenNames: scanResult.givenNames || EMPTY_VALUE,
        nationality: scanResult.nationality || EMPTY_VALUE,
        sex: scanResult.sex || EMPTY_VALUE,
        dateOfBirth: scanResult.dateOfBirth || EMPTY_VALUE,
        personalNumber: scanResult.personalNumber || EMPTY_VALUE,
        issuer: scanResult.issuer || EMPTY_VALUE,
        dateIssued: scanResult.dateIssued || EMPTY_VALUE,
        dateExpiry: scanResult.dateExpiry || EMPTY_VALUE,
        idReferenceNumber: scanResult.idReferenceNumber || EMPTY_VALUE,
        categories: scanResult.categories || EMPTY_VALUE,
        photoUrl: selectedPhotoUrl,
      });

      setRawText(scanResult.rawText || 'No OCR text returned by scanner.');
      setOcrProgress(100);

      const hasAnyField = fieldOrder.some((field) => (scanResult[field.key] || '').toString().trim().length > 0);
      if (hasAnyField) {
        setScanState('success');
        setOcrStatus('Python scanner complete');
      } else {
        setScanState('error');
        setOcrStatus('Scanner completed, but no ID fields were extracted');
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown scanner error';
      const scannerTimedOut = /timed out/i.test(errorMessage);

      setScanState('error');
      setOcrStatus(scannerTimedOut ? 'Python scanner timed out' : 'Python scanner failed');
      setRawText(errorMessage);
      setData((previous) => ({ ...previous, photoUrl: '' }));
      setOcrProgress(100);
    }
  };

  const previewPhotoUrl = selectedPhotoUrl || data.photoUrl;

  const handleFrontFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setFrontFile(file);
    setData((previous) => ({ ...previous, photoUrl: '' }));
    setManualRotation(0);
    setScannerRotation(null);
    setFrontExifRotation(await getExifOrientationRotation(file));
  };

  const handleBackFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setBackFile(file);
    setData((previous) => ({ ...previous, photoUrl: '' }));
    setManualRotation(0);
    setScannerRotation(null);
    setBackExifRotation(await getExifOrientationRotation(file));
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl bg-card border-border text-foreground max-h-[90vh] overflow-hidden">
          <DialogHeader>
            <DialogTitle className="text-sm tracking-wider uppercase text-muted-foreground">ID Lookup — Swedish ID Scanner</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Upload front/back images to run OCR extraction using the local Python scanner service.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-4 mt-2 overflow-hidden">
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block rounded border border-dashed border-border p-4 bg-secondary/40 cursor-pointer hover:bg-secondary/70 transition-colors">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Upload className="w-4 h-4 text-primary" /> Front image
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Upload front side (optional)</p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    className="hidden"
                    onChange={handleFrontFileChange}
                  />
                </label>

                <label className="block rounded border border-dashed border-border p-4 bg-secondary/40 cursor-pointer hover:bg-secondary/70 transition-colors">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Upload className="w-4 h-4 text-primary" /> Back image
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Upload back side (optional)</p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    className="hidden"
                    onChange={handleBackFileChange}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 rounded border border-border bg-background/70 px-3 py-2 text-xs font-medium hover:bg-background disabled:opacity-50"
                  disabled={!frontFile && !backFile}
                  onClick={() => setManualRotation((prev) => normalizeRotationDegrees(prev - 90))}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Rotate left
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 rounded border border-border bg-background/70 px-3 py-2 text-xs font-medium hover:bg-background disabled:opacity-50"
                  disabled={!frontFile && !backFile}
                  onClick={() => setManualRotation((prev) => normalizeRotationDegrees(prev + 90))}
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate right
                </button>
              </div>

              <button
                type="button"
                className="w-full rounded border border-border bg-secondary/60 px-3 py-2 text-sm font-medium hover:bg-secondary/80 disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => {
                  void onLoadLatestCompanionScan?.();
                }}
                disabled={scanState === 'processing' || !onLoadLatestCompanionScan}
              >
                Load latest companion scan
              </button>

              <button
                type="button"
                className="w-full rounded border border-border bg-secondary/60 px-3 py-2 text-sm font-medium hover:bg-secondary/80 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={scanState === 'processing' || (!frontFile && !backFile)}
                onClick={runPythonIdScanner}
              >
                {scanState === 'error' ? 'Retry ID scan' : 'Run ID scan'}
              </button>

              <div className="rounded border border-border bg-secondary/40 p-3 text-xs space-y-2">
                <div className="font-semibold text-foreground">OCR Status</div>
                <div className="text-muted-foreground">Front: {frontFile?.name || 'Not selected'}</div>
                <div className="text-muted-foreground">Back: {backFile?.name || 'Not selected'}</div>
                <div className="text-muted-foreground capitalize">{ocrStatus}</div>
                <div className="text-muted-foreground">Rotation: Scanner {scannerRotation ?? 0}° + EXIF {selectedExifRotation}° + Manual {manualRotation}°</div>
                <Progress value={ocrProgress} className="h-2" />
                <div className="text-muted-foreground">Progress: {ocrProgress}%</div>

                {scanState === 'success' && (
                  <div className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-emerald-300">
                    Success: ID fields extracted from OCR.
                  </div>
                )}

                {scanState === 'error' && (
                  <div className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1 text-destructive-foreground">
                    Error: Could not fully extract ID fields. Review raw OCR text.
                  </div>
                )}
              </div>

              {rawText && (
                <div className="rounded border border-border bg-secondary/40 p-3">
                  <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Raw OCR text</div>
                  <ScrollArea className="h-36 rounded border border-border bg-background/70 p-2 text-xs whitespace-pre-wrap">
                    {rawText}
                  </ScrollArea>
                </div>
              )}
            </div>

            <div className="rounded border border-border bg-secondary/40 p-3 overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4">
                <div className="rounded border border-border bg-background/60 min-h-[220px] p-3 flex items-center justify-center">
                  {previewPhotoUrl ? (
                    <div className="h-[190px] w-[190px] overflow-hidden rounded-md border border-border bg-black/5">
                      <img src={previewPhotoUrl} alt="Uploaded ID image" className="h-full w-full object-contain" style={{ transform: `rotate(${previewRotation}deg)` }} />
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground text-center">No photo uploaded yet</div>
                  )}
                </div>

                <div>
                  <div className="text-xs text-muted-foreground uppercase tracking-wider">Extracted profile</div>
                  <div className="text-base font-semibold mt-1">
                    {[data.givenNames, data.surname].filter((part) => part && part !== EMPTY_VALUE).join(' ') || EMPTY_VALUE}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">Personal number: {data.personalNumber}</div>
                  {missingFieldCount > 0 && (
                    <div className="text-[11px] text-caution mt-1">{missingFieldCount} field(s) still missing</div>
                  )}

                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                    {fieldOrder.map((field) => (
                      <StaticField key={field.key} label={field.label} value={data[field.key]} />
                    ))}
                  </div>

                  <button
                    type="button"
                    className="mt-4 rounded border border-border bg-background/70 px-3 py-2 text-xs font-semibold hover:bg-background"
                    onClick={() => {
                      setRegistryRecords(pickRegistryRecords(REGISTRY_RECORDS));
                      setRegistryOpen(true);
                    }}
                  >
                    See Registry
                  </button>
                </div>
              </div>

              {scanState === 'processing' && (
                <div className="mt-3 text-[11px] text-muted-foreground animate-pulse">OCR in progress, OCR can take up to ~60 seconds on some IDs...</div>
              )}
            </div>
          </div>

          <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-1">
            <UserSquare2 className="w-3 h-3" />
            Privacy: OCR uses your local Python scanner service.
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={registryOpen} onOpenChange={setRegistryOpen}>
        <DialogContent className="max-w-xl bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm tracking-wider uppercase text-muted-foreground">Registry Lookup</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Review registry records linked to the scanned ID profile.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 space-y-2">
            {registryRecords.map((record) => (
              <div key={record.id} className="rounded border border-border bg-secondary/40 px-3 py-2 text-xs">
                <div className="font-semibold">{record.id}</div>
                <div className="text-muted-foreground">{record.offense}</div>
                <div className="text-muted-foreground">Status: {record.status} · Updated: {record.updatedAt}</div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function StaticField({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border bg-background/60 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-foreground font-medium break-words">{value}</div>
    </div>
  );
}
