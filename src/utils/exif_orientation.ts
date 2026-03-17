export async function getExifOrientationRotation(file: File | null): Promise<number> {
  if (!file || file.type !== 'image/jpeg') return 0;

  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);

  if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) return 0;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;

    if (marker === 0xffda || marker === 0xffd9) break;
    if ((marker & 0xff00) !== 0xff00 || offset + 2 > view.byteLength) break;

    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > view.byteLength) break;

    if (marker === 0xffe1 && segmentLength >= 10) {
      const tiffOffset = offset + 2;
      const exifHeader = String.fromCharCode(
        view.getUint8(tiffOffset),
        view.getUint8(tiffOffset + 1),
        view.getUint8(tiffOffset + 2),
        view.getUint8(tiffOffset + 3),
      );

      if (exifHeader === 'Exif') {
        const byteOrderOffset = tiffOffset + 6;
        const littleEndian = view.getUint16(byteOrderOffset, false) === 0x4949;
        const firstIfdOffset = view.getUint32(byteOrderOffset + 4, littleEndian);
        let ifdOffset = byteOrderOffset + firstIfdOffset;

        if (ifdOffset + 2 > view.byteLength) return 0;

        const entries = view.getUint16(ifdOffset, littleEndian);
        ifdOffset += 2;

        for (let i = 0; i < entries; i += 1) {
          const entryOffset = ifdOffset + i * 12;
          if (entryOffset + 12 > view.byteLength) return 0;

          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag !== 0x0112) continue;

          const orientation = view.getUint16(entryOffset + 8, littleEndian);
          if (orientation === 6) return 90;
          if (orientation === 3) return 180;
          if (orientation === 8) return 270;
          return 0;
        }
      }
    }

    offset += segmentLength;
  }

  return 0;
}
