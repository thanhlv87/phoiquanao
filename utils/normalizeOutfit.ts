import { Outfit } from '../types';
import { toDateId } from './dateUtils';

const DATE_ID = /^\d{4}-\d{2}-\d{2}$/;

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.length > 0) : [];

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/** Nhận chuỗi ngày, mốc mili giây hoặc Timestamp của Firestore. */
const toDateIdOrUndefined = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    if (DATE_ID.test(value)) return value;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : toDateId(parsed);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : toDateId(parsed);
  }
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    const parsed = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(parsed.getTime()) ? undefined : toDateId(parsed);
  }
  return undefined;
};

/**
 * Đưa bản ghi đọc từ Firestore về đúng kiểu Outfit.
 *
 * Bản ghi các đời trước lưu ngày ở những trường khác nhau (dateId, dateString,
 * date, timestamp, hoặc ngay trong id) và có thể thiếu mảng thẻ/ảnh. Chuẩn hoá
 * tại một chỗ để phần còn lại của app khỏi phải tự phòng thủ.
 */
export const normalizeOutfit = (id: string, data: Record<string, unknown>): Outfit => {
  const dateId =
    toDateIdOrUndefined(data.dateId) ??
    toDateIdOrUndefined(data.dateString) ??
    toDateIdOrUndefined(data.date) ??
    toDateIdOrUndefined(data.timestamp) ??
    toDateIdOrUndefined(id.slice(0, 10)) ??
    toDateId(new Date());
  const date =
    nonEmptyString(data.date) ??
    (typeof data.timestamp === 'number' ? new Date(data.timestamp).toISOString() : undefined) ??
    `${dateId}T00:00:00.000Z`;

  return {
    id,
    date,
    dateId,
    tops: stringList(data.tops),
    bottoms: stringList(data.bottoms),
    tags: stringList(data.tags),
    imageUrls: stringList(data.imageUrls),
    thumbUrls: stringList(data.thumbUrls),
  };
};
