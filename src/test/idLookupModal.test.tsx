import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import { IDLookupModal } from '@/components/dashboard/IDLookupModal';
import { scanSwedishId } from '@/utils/id_scanner';
import { getExifOrientationRotation } from '@/utils/exif_orientation';

vi.mock('@/utils/id_scanner', () => ({
  scanSwedishId: vi.fn(),
}));

vi.mock('@/utils/exif_orientation', () => ({
  getExifOrientationRotation: vi.fn(async () => 0),
}));

describe('IDLookupModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getExifOrientationRotation).mockResolvedValue(0);

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:front-file-url'),
      revokeObjectURL: vi.fn(),
    });
  });

  it('uses non-demo registry labels and content', () => {
    render(<IDLookupModal open onOpenChange={() => undefined} onLoadLatestCompanionScan={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Load latest companion scan' })).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'See Registry' });
    expect(button).toBeInTheDocument();

    fireEvent.click(button);

    expect(screen.queryByText('Not real police data')).not.toBeInTheDocument();
    expect(screen.queryByText(/DEMO/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(demo\)/i)).not.toBeInTheDocument();
  });

  it('loads latest companion scan on demand from the modal button', () => {
    const onLoadLatestCompanionScan = vi.fn();
    render(<IDLookupModal open onOpenChange={() => undefined} onLoadLatestCompanionScan={onLoadLatestCompanionScan} />);

    fireEvent.click(screen.getByRole('button', { name: 'Load latest companion scan' }));

    expect(onLoadLatestCompanionScan).toHaveBeenCalledTimes(1);
  });

  it('prefills extracted profile and photo from latest phone scan payload', async () => {
    render(
      <IDLookupModal
        open
        onOpenChange={() => undefined}
        prefillScan={{
          id: 'scan-1',
          photoUrl: 'data:image/jpeg;base64,Zm9v',
          rawText: 'prefilled ocr',
          rotation: 90,
          fields: {
            surname: 'WIDMARK',
            givenNames: 'SIGVARD',
            personalNumber: '920808-0433',
          },
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('SIGVARD WIDMARK')).toBeInTheDocument();
    });

    expect(screen.getByText('Personal number: 920808-0433')).toBeInTheDocument();
    expect(screen.getByText(/Latest phone scan loaded/i)).toBeInTheDocument();
    expect(screen.getByText(/Rotation: Scanner 90° \+ EXIF 0° \+ Manual 0°/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Uploaded ID image' })).toBeInTheDocument();
  });

  it('shows full uploaded ID preview immediately after selecting an image', async () => {
    render(<IDLookupModal open onOpenChange={() => undefined} />);

    expect(screen.getByText('No photo uploaded yet')).toBeInTheDocument();

    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const frontInput = fileInputs[0] as HTMLInputElement;
    const frontFile = new File(['front'], 'front.jpg', { type: 'image/jpeg' });

    fireEvent.change(frontInput, { target: { files: [frontFile] } });

    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Uploaded ID image' })).toBeInTheDocument();
    });
  });

  it('revokes old local preview blob when replacing selected files', async () => {
    const revokeObjectURL = vi.fn();
    let counter = 0;

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => `blob:file-${++counter}`),
      revokeObjectURL,
    });

    render(<IDLookupModal open onOpenChange={() => undefined} />);

    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const frontInput = fileInputs[0] as HTMLInputElement;

    fireEvent.change(frontInput, { target: { files: [new File(['front'], 'front.jpg', { type: 'image/jpeg' })] } });
    fireEvent.change(frontInput, { target: { files: [new File(['front2'], 'front2.jpg', { type: 'image/jpeg' })] } });

    await waitFor(() => {
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:file-1');
    });
  });

  it('applies scanner rotation deterministically after scan', async () => {
    vi.mocked(scanSwedishId).mockResolvedValue({
      surname: 'ANDERSSON',
      givenNames: 'ANNA',
      nationality: 'Sweden',
      dateOfBirth: '1990-01-01',
      sex: 'Female',
      personalNumber: '900101-1234',
      issuer: 'TRANSPORTSTYRELSEN',
      dateIssued: '2020-01-01',
      dateExpiry: '2030-01-01',
      idReferenceNumber: 'REF-123',
      categories: 'B',
      licenseClasses: [],
      backTableRaw: [],
      photoBase64: null,
      rawText: 'ok',
      frontRotation: 270,
      backRotation: null,
    });

    render(<IDLookupModal open onOpenChange={() => undefined} />);

    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const frontInput = fileInputs[0] as HTMLInputElement;
    const frontFile = new File(['front'], 'front.jpg', { type: 'image/jpeg' });

    fireEvent.change(frontInput, { target: { files: [frontFile] } });
    fireEvent.click(screen.getByRole('button', { name: 'Run ID scan' }));

    await waitFor(() => {
      expect(screen.getByText(/Rotation: Scanner 270° \+ EXIF 0° \+ Manual 0°/)).toBeInTheDocument();
    });

    const image = screen.getByRole('img', { name: 'Uploaded ID image' });
    expect(image).toHaveStyle({ transform: 'rotate(270deg)' });
  });
});
