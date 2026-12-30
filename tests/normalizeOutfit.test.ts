import { describe, it, expect } from 'vitest';
import { normalizeOutfit } from '../utils/normalizeOutfit';
import { imageAt, thumbAt, PLACEHOLDER_IMAGE } from '../utils/imageUrls';
import { toDateId } from '../utils/dateUtils';

describe('normalizeOutfit', () => {
  it('giữ nguyên bản ghi đúng chuẩn', () => {
    const data = { date: '2024-03-15T01:00:00.000Z', dateId: '2024-03-15', tops: ['Áo'], bottoms: [], tags: [], imageUrls: ['u'], thumbUrls: ['t'] };
    expect(normalizeOutfit('x', data)).toEqual({ id: 'x', ...data });
  });

  it('lấy ngày từ các trường đời cũ', () => {
    expect(normalizeOutfit('x', { dateString: '2024-03-15' }).dateId).toBe('2024-03-15');
    expect(normalizeOutfit('x', { timestamp: new Date(2024, 2, 15, 9).getTime() }).dateId).toBe('2024-03-15');
    expect(normalizeOutfit('x', { date: { toDate: () => new Date(2024, 2, 15) } }).dateId).toBe('2024-03-15');
    expect(normalizeOutfit('2024-03-15_abc', {}).dateId).toBe('2024-03-15');
  });

  it('bản ghi trống không làm sập, ảnh rơi về ảnh thay thế', () => {
    const outfit = normalizeOutfit('khong-co-ngay', { tops: 'sai kiểu', imageUrls: [null, ''] });
    expect(outfit.dateId).toBe(toDateId(new Date()));
    expect(outfit.tops).toEqual([]);
    expect(imageAt(outfit)).toBe(PLACEHOLDER_IMAGE);
    expect(thumbAt(outfit)).toBe(PLACEHOLDER_IMAGE);
  });
});
