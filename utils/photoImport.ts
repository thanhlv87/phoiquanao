import { Outfit } from '../types';
import { parseDateString, toDateId } from './dateUtils';
import type { DateSource } from './photoDate';

export interface ImportPhoto {
  id: string;
  file: File;
  /** Thời điểm chụp tự nhận được. Giữ nguyên kể cả khi người dùng đổi ngày. */
  takenAt: Date | null;
  /** Ngày sẽ xếp vào trên lịch. null là chưa rõ, chưa lưu được. */
  dateId: string | null;
  source: DateSource | null;
  preview?: string;
  /** Trình duyệt không giải mã được ảnh này. */
  unreadable?: boolean;
}

export interface ImportGroup {
  dateId: string | null;
  photos: ImportPhoto[];
}

/** Khoá nhận diện file, để chọn trùng một ảnh hai lần thì chỉ tính một. */
export const fileKey = (file: File): string => `${file.name}|${file.size}|${file.lastModified}`;

/**
 * Gộp ảnh cùng ngày thành một nhóm (một bộ trang phục).
 *
 * Nhóm chưa rõ ngày đứng đầu vì cần người dùng xử lý, sau đó tới ngày mới nhất.
 * Trong một ngày thì ảnh chụp trước đứng trước, vì ảnh đầu là ảnh hiện trên lịch.
 */
export const groupByDate = (photos: ImportPhoto[]): ImportGroup[] => {
  const groups = new Map<string | null, ImportPhoto[]>();
  photos.forEach(photo => {
    const group = groups.get(photo.dateId);
    if (group) group.push(photo);
    else groups.set(photo.dateId, [photo]);
  });

  const time = (photo: ImportPhoto) => photo.takenAt?.getTime() ?? Infinity;
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : b.localeCompare(a)))
    .map(([dateId, items]) => ({
      dateId,
      // Hai ảnh cùng thiếu giờ: Infinity - Infinity là NaN, nên so sánh bằng trước.
      photos: [...items].sort((a, b) => (time(a) === time(b) ? 0 : time(a) - time(b))),
    }));
};

/**
 * Thời điểm ghi cho cả nhóm: giờ chụp thật của ảnh đầu tiên đúng ngày đó, hoặc
 * giữa trưa nếu ngày do người dùng tự chọn.
 */
export const groupTimestamp = (dateId: string, photos: ImportPhoto[]): string => {
  const matching = photos.find(p => p.takenAt && toDateId(p.takenAt) === dateId);
  if (matching?.takenAt) return matching.takenAt.toISOString();
  const noon = parseDateString(dateId);
  noon.setHours(12);
  return noon.toISOString();
};

/** Trong ngày đã có bộ ghi đúng giờ chụp của một ảnh ở đây: nhiều khả năng tải trùng. */
export const looksAlreadyImported = (photos: ImportPhoto[], existing: Outfit[]): boolean => {
  const recorded = new Set(existing.map(outfit => outfit.date));
  return photos.some(p => p.takenAt !== null && recorded.has(p.takenAt.toISOString()));
};
