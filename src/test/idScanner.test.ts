import { afterEach, describe, expect, it, vi } from 'vitest';

import { scanSwedishId } from '@/utils/id_scanner';

describe('scanSwedishId', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps renamed fields and normalizes sex/category values', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        surname: 'ANDERSSON',
        givenNames: 'ANNA',
        sex: 'F',
        nationality: 'Sweden',
        authority: 'TRANSPORTSTYRELSEN',
        referenceNumber: 'REF-123',
        permissions: 'AM, B',
      }),
    } as Response);

    const result = await scanSwedishId(new File(['x'], 'id.jpg', { type: 'image/jpeg' }), 'http://localhost:3002');

    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3002/id-scanner/scan', expect.objectContaining({ method: 'POST' }));
    expect(result.sex).toBe('Female');
    expect(result.issuer).toBe('TRANSPORTSTYRELSEN');
    expect(result.idReferenceNumber).toBe('REF-123');
    expect(result.categories).toBe('AM, B');
    expect((result as unknown as Record<string, unknown>).placeOfBirth).toBeUndefined();
    expect((result as unknown as Record<string, unknown>).restrictions).toBeUndefined();
  });

  it('supports dual upload payload (front_file + back_file)', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        givenNames: 'ANNA',
        surname: 'ANDERSSON',
        sex: 'Female',
      }),
    } as Response);

    const front = new File(['front'], 'front.jpg', { type: 'image/jpeg' });
    const back = new File(['back'], 'back.jpg', { type: 'image/jpeg' });

    await scanSwedishId({ frontFile: front, backFile: back }, 'http://localhost:3002');

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = request.body as FormData;

    expect(body.get('front_file')).toBe(front);
    expect(body.get('back_file')).toBe(back);
    expect(body.get('file')).toBeNull();
  });

  it('maps scanner rotation values for front/back images', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        surname: 'ANDERSSON',
        frontRotation: 270,
        backRotation: '90',
      }),
    } as Response);

    const result = await scanSwedishId(new File(['x'], 'id.jpg', { type: 'image/jpeg' }), 'http://localhost:3002');

    expect(result.frontRotation).toBe(270);
    expect(result.backRotation).toBe(90);
  });

  it('returns a helpful timeout message when scanner request exceeds timeout', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValue(new DOMException('operation timed out', 'TimeoutError'));

    await expect(
      scanSwedishId(new File(['x'], 'slow-id.jpg', { type: 'image/jpeg' }), 'http://localhost:3002'),
    ).rejects.toThrow(/timed out after \d+s/i);
  });
});
