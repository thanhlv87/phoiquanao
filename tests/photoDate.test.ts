import { describe, it, expect } from 'vitest';
import { extractExifDate, extractFilenameDate, readPhotoDate } from '../utils/photoDate';

const NOW = new Date(2026, 11, 30, 9, 0, 0);
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

/** Dựng khối TIFF có IFD0 (thẻ 0x0132) và Exif IFD (0x9003, 0x9004). */
const tiff = (
  dates: { modified?: string; original?: string; digitized?: string },
  little = true
): number[] => {
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (little ? [...u16(n & 0xffff), ...u16(n >>> 16)] : [...u16(n >>> 16), ...u16(n & 0xffff)]);
  const main: [number, string | null][] = [];
  if (dates.modified) main.push([0x0132, dates.modified]);
  main.push([0x8769, null]);
  const exif: [number, string][] = [];
  if (dates.original) exif.push([0x9003, dates.original]);
  if (dates.digitized) exif.push([0x9004, dates.digitized]);

  const exifAt = 8 + 2 + main.length * 12 + 4;
  let dataAt = exifAt + 2 + exif.length * 12 + 4;
  const data: number[] = [];
  const entry = (tag: number, value: string | null) => {
    if (value === null) return [...u16(tag), ...u16(4), ...u32(1), ...u32(exifAt)];
    const at = dataAt;
    data.push(...ascii(value), 0);
    dataAt += value.length + 1;
    return [...u16(tag), ...u16(2), ...u32(value.length + 1), ...u32(at)];
  };
  return [
    ...ascii(little ? 'II' : 'MM'), ...u16(42), ...u32(8),
    ...u16(main.length), ...main.flatMap(([t, v]) => entry(t, v)), ...u32(0),
    ...u16(exif.length), ...exif.flatMap(([t, v]) => entry(t, v)), ...u32(0),
    ...data,
  ];
};

const jpeg = (block: number[]) =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0, ...ascii('Exif\0\0'), ...block, 0xff, 0xd9]);

const fakeFile = (name: string, bytes: Uint8Array) => {
  let fullReads = 0;
  const file = {
    name,
    size: bytes.length,
    lastModified: 0,
    slice: (a: number, b: number) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }),
    arrayBuffer: async () => { fullReads++; return bytes.slice().buffer; },
  } as unknown as File;
  return { file, fullReads: () => fullReads };
};

describe('extractExifDate', () => {
  it.each([true, false])('đọc ngày chụp trong JPEG (little endian = %s)', little => {
    const date = extractExifDate(jpeg(tiff({ original: '2024:03:15 23:45:10' }, little)), NOW);
    expect(date).toEqual(new Date(2024, 2, 15, 23, 45, 10));
  });

  it('ưu tiên ngày chụp gốc hơn ngày sửa ảnh', () => {
    const block = tiff({ modified: '2025:01:01 00:00:00', original: '2024:03:15 08:00:00', digitized: '2024:03:16 08:00:00' });
    expect(extractExifDate(jpeg(block), NOW)).toEqual(new Date(2024, 2, 15, 8));
  });

  it('ngày gốc bị máy ghi 0000 thì lùi về thẻ kế tiếp', () => {
    const block = tiff({ original: '0000:00:00 00:00:00', digitized: '2024:03:16 08:00:00' });
    expect(extractExifDate(jpeg(block), NOW)).toEqual(new Date(2024, 2, 16, 8));
  });

  it('đọc được nhãn EXIF của PNG và WebP', () => {
    const block = tiff({ original: '2023:12:31 10:20:30' });
    const expected = new Date(2023, 11, 31, 10, 20, 30);
    expect(extractExifDate(new Uint8Array([1, 2, 3, 4, ...ascii('eXIf'), ...block]), NOW)).toEqual(expected);
    expect(extractExifDate(new Uint8Array([1, 2, ...ascii('EXIF'), 9, 9, 0, 0, ...block]), NOW)).toEqual(expected);
  });

  it.each(['2027:05:01 10:00:00', '1970:01:01 00:00:00', '2024:02:31 10:00:00', '    :  :     :  :  '])(
    'từ chối ngày vô lý "%s"',
    original => expect(extractExifDate(jpeg(tiff({ original })), NOW)).toBeNull()
  );

  it('EXIF bị cắt cụt hoặc file rỗng thì trả null, không ném lỗi', () => {
    const full = jpeg(tiff({ original: '2024:03:15 08:00:00' }));
    for (let n = 0; n < full.length - 24; n++) expect(extractExifDate(full.slice(0, n), NOW)).toBeNull();
  });
});

describe('extractFilenameDate', () => {
  it.each([
    ['IMG_20240315_143022.jpg', new Date(2024, 2, 15, 14, 30, 22)],
    ['PXL_20240315_143022123.jpg', new Date(2024, 2, 15, 14, 30, 22)],
    ['20240315143022.jpg', new Date(2024, 2, 15, 14, 30, 22)],
    ['Screenshot_2024-03-15-14-30-22-99.png', new Date(2024, 2, 15, 14, 30, 22)],
    ['Ảnh chụp 2024-03-15.jpg', new Date(2024, 2, 15, 12)],
    ['IMG-20240315-WA0007.jpg', new Date(2024, 2, 15, 12)],
  ])('%s', (name, expected) => expect(extractFilenameDate(name, NOW)).toEqual(expected));

  it.each(['IMG_1234.HEIC', 'z5234567890123_abcdef.jpg', 'FB_IMG_1712345678901.jpg', '20241345.jpg', '20230229.jpg', '120240315.jpg', ''])(
    'không đoán bừa từ "%s"',
    name => expect(extractFilenameDate(name, NOW)).toBeNull()
  );
});

describe('readPhotoDate', () => {
  const block = tiff({ original: '2024:03:15 08:00:00' });

  it('EXIF thắng tên file', async () => {
    const { file } = fakeFile('IMG_20200101_000000.jpg', jpeg(block));
    expect(await readPhotoDate(file, NOW)).toEqual({ takenAt: new Date(2024, 2, 15, 8), source: 'exif' });
  });

  it('không có EXIF thì dùng tên file, không có gì thì null', async () => {
    const empty = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    expect((await readPhotoDate(fakeFile('IMG_20240315_080000.jpg', empty).file, NOW))?.source).toBe('filename');
    expect(await readPhotoDate(fakeFile('zalo.jpg', empty).file, NOW)).toBeNull();
  });

  it('HEIC để EXIF ở cuối file vẫn đọc được', async () => {
    const bytes = new Uint8Array([...new Array(300 * 1024).fill(7), ...ascii('Exif\0\0'), ...block]);
    const { file, fullReads } = fakeFile('IMG_1.HEIC', bytes);
    expect((await readPhotoDate(file, NOW))?.source).toBe('exif');
    expect(fullReads()).toBe(1);
  });

  it('JPEG lớn không có EXIF thì không đọc cả file', async () => {
    const bytes = new Uint8Array(300 * 1024);
    bytes.set([0xff, 0xd8]);
    const { file, fullReads } = fakeFile('a.jpg', bytes);
    expect(await readPhotoDate(file, NOW)).toBeNull();
    expect(fullReads()).toBe(0);
  });
});
