/**
 * Tìm ngày chụp của một file ảnh: EXIF trước, tên file sau.
 *
 * Tự đọc EXIF thay vì thêm thư viện: chỉ cần đúng ba thẻ ngày. Khối EXIF bên
 * trong JPEG, HEIC, PNG và WebP đều là cùng một cấu trúc TIFF, nên chỉ cần tìm ra
 * chỗ nó bắt đầu là đọc được, không phải hiểu từng loại vỏ file.
 */

/** exif/filename: tự nhận. file: ngày của file. manual: người dùng tự chọn. */
export type DateSource = 'exif' | 'filename' | 'file' | 'manual';

export interface PhotoDate {
  takenAt: Date;
  source: DateSource;
}

const HEAD_BYTES = 256 * 1024;

const TAG_MODIFIED = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_ORIGINAL = 0x9003;
const TAG_DIGITIZED = 0x9004;

/**
 * Dựng Date theo giờ địa phương, từ chối giá trị vô lý.
 *
 * Máy ảnh chưa chỉnh giờ hay ghi 0000 hoặc 1970; ngày tương lai cũng chắc chắn
 * sai. Thà báo "chưa rõ ngày" còn hơn xếp nhầm ô trên lịch.
 */
const buildDate = (parts: number[], now: Date): Date | null => {
  const [year, month, day, hour = 12, minute = 0, second = 0] = parts;
  const date = new Date(year, month - 1, day, hour, minute, second);
  const isRealDay =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return isRealDay && year >= 2000 && date < endOfToday ? date : null;
};

const asciiAt = (bytes: Uint8Array, start: number, length: number): string =>
  start < 0 ? '' : String.fromCharCode(...bytes.subarray(start, start + length));

/** Chữ ký TIFF đứng ngay sau nhãn EXIF của JPEG/HEIC, PNG hoặc WebP. */
const isExifStart = (b: Uint8Array, i: number): boolean => {
  const little = b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 0x2a && b[i + 3] === 0;
  const big = b[i] === 0x4d && b[i + 1] === 0x4d && b[i + 2] === 0 && b[i + 3] === 0x2a;
  if (!little && !big) return false;
  return (
    asciiAt(b, i - 6, 6) === 'Exif\0\0' ||
    asciiAt(b, i - 4, 4) === 'eXIf' ||
    asciiAt(b, i - 8, 4) === 'EXIF'
  );
};

const readTiffDate = (bytes: Uint8Array, start: number, now: Date): Date | null => {
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start);
  const little = view.getUint8(0) === 0x49;

  const readIfd = (offset: number): Map<number, number> => {
    const entries = new Map<number, number>();
    const count = view.getUint16(offset, little);
    for (let i = 0; i < count; i++) {
      const entry = offset + 2 + i * 12;
      entries.set(view.getUint16(entry, little), view.getUint32(entry + 8, little));
    }
    return entries;
  };

  const dateFrom = (offset: number | undefined): Date | null => {
    if (offset === undefined) return null;
    const match = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(
      asciiAt(bytes, start + offset, 19)
    );
    return match && buildDate(match.slice(1).map(Number), now);
  };

  const main = readIfd(view.getUint32(4, little));
  const exifOffset = main.get(TAG_EXIF_IFD);
  const exif = exifOffset === undefined ? new Map<number, number>() : readIfd(exifOffset);

  return (
    dateFrom(exif.get(TAG_ORIGINAL)) ||
    dateFrom(exif.get(TAG_DIGITIZED)) ||
    dateFrom(main.get(TAG_MODIFIED))
  );
};

export const extractExifDate = (bytes: Uint8Array, now = new Date()): Date | null => {
  for (let i = 4; i < bytes.length - 8; i++) {
    if (!isExifStart(bytes, i)) continue;
    try {
      const date = readTiffDate(bytes, i, now);
      if (date) return date;
    } catch {
      // Khối EXIF hỏng hoặc bị cắt cụt: đọc quá biên thì DataView ném lỗi.
    }
  }
  return null;
};

/**
 * Ngày trong tên file: IMG_20240315_143022.jpg, PXL_…, Screenshot_2024-03-15-…,
 * IMG-20240315-WA0007.jpg. Không dùng lookbehind vì Safari trước 16.4 không hiểu.
 */
const FILENAME_DATE =
  /(?:^|\D)(20\d{2})([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?:[-_ T.]{0,3}([01]\d|2[0-3])[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)|(?!\d))/;

export const extractFilenameDate = (name: string, now = new Date()): Date | null => {
  const match = FILENAME_DATE.exec(name);
  if (!match) return null;
  const [, year, , month, day, hour, minute, second] = match;
  const time = hour === undefined ? [] : [hour, minute, second];
  return buildDate([year, month, day, ...time].map(Number), now);
};

export const readPhotoDate = async (file: File, now = new Date()): Promise<PhotoDate | null> => {
  try {
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
    let date = extractExifDate(head, now);
    // JPEG luôn để EXIF ở đầu. HEIC, PNG, WebP có thể để ở bất cứ đâu.
    const isJpeg = head[0] === 0xff && head[1] === 0xd8;
    if (!date && !isJpeg && file.size > HEAD_BYTES) {
      date = extractExifDate(new Uint8Array(await file.arrayBuffer()), now);
    }
    if (date) return { takenAt: date, source: 'exif' };
  } catch (e) {
    console.warn('Không đọc được metadata ảnh:', file.name, e);
  }

  const fromName = extractFilenameDate(file.name, now);
  return fromName && { takenAt: fromName, source: 'filename' };
};
