import { describe, it, expect } from 'vitest';
import { ImportPhoto, fileKey, groupByDate, groupTimestamp, looksAlreadyImported } from '../utils/photoImport';
import { Outfit } from '../types';

const photo = (id: string, dateId: string | null, takenAt: Date | null = null): ImportPhoto => ({
  id, dateId, takenAt, file: {} as File, source: takenAt ? 'exif' : null,
});

describe('groupByDate', () => {
  it('gộp ảnh cùng ngày, nhóm chưa rõ ngày đứng đầu rồi tới ngày mới nhất', () => {
    const groups = groupByDate([
      photo('a', '2024-03-15'), photo('b', '2025-01-02'), photo('c', null), photo('d', '2024-03-15'),
    ]);
    expect(groups.map(g => [g.dateId, g.photos.map(p => p.id)])).toEqual([
      [null, ['c']], ['2025-01-02', ['b']], ['2024-03-15', ['a', 'd']],
    ]);
  });

  it('trong ngày xếp theo giờ chụp, ảnh thiếu giờ nằm cuối và giữ thứ tự chọn', () => {
    const day = '2024-03-15';
    const [group] = groupByDate([
      photo('x', day), photo('late', day, new Date(2024, 2, 15, 20)), photo('y', day), photo('early', day, new Date(2024, 2, 15, 7)),
    ]);
    expect(group.photos.map(p => p.id)).toEqual(['early', 'late', 'x', 'y']);
  });

  it('danh sách rỗng', () => expect(groupByDate([])).toEqual([]));
});

describe('groupTimestamp', () => {
  it('dùng giờ chụp thật', () => {
    const at = new Date(2024, 2, 15, 7, 30);
    expect(groupTimestamp('2024-03-15', [photo('a', '2024-03-15', at)])).toBe(at.toISOString());
  });

  it('người dùng đổi sang ngày khác thì lấy giữa trưa ngày đó', () => {
    const moved = photo('a', '2024-03-20', new Date(2024, 2, 15, 7));
    expect(groupTimestamp('2024-03-20', [moved])).toBe(new Date(2024, 2, 20, 12).toISOString());
  });
});

describe('looksAlreadyImported', () => {
  const at = new Date(2024, 2, 15, 7, 30);
  const outfit = (date: string) => ({ date }) as Outfit;

  it('nhận ra ảnh đã tải lên trước đó', () => {
    expect(looksAlreadyImported([photo('a', '2024-03-15', at)], [outfit(at.toISOString())])).toBe(true);
  });

  it('không báo nhầm khi khác giờ hoặc ảnh không có giờ', () => {
    expect(looksAlreadyImported([photo('a', '2024-03-15', at)], [outfit(new Date(2024, 2, 15, 8).toISOString())])).toBe(false);
    expect(looksAlreadyImported([photo('a', '2024-03-15')], [outfit(at.toISOString())])).toBe(false);
  });
});

it('fileKey phân biệt hai ảnh trùng tên', () => {
  const f = (size: number) => ({ name: 'image.jpg', size, lastModified: 1 }) as File;
  expect(fileKey(f(1))).not.toBe(fileKey(f(2)));
});
