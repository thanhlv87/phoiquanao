import { Outfit } from '../types';

/** Ảnh thay thế cho bản ghi không còn ảnh nào, để không hiện biểu tượng ảnh vỡ. */
export const PLACEHOLDER_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23f1f5f9'/%3E%3Ccircle cx='62' cy='40' r='6' fill='%23cbd5e1'/%3E%3Cpath d='M26 70l18-24 12 16 8-9 10 17z' fill='%23cbd5e1'/%3E%3C/svg%3E";

/** Ảnh đầy đủ ở vị trí `index`. */
export const imageAt = (outfit: Outfit, index = 0): string =>
  outfit.imageUrls?.[index] || PLACEHOLDER_IMAGE;

/**
 * Ảnh nhỏ ở vị trí `index`.
 *
 * Outfit tạo trước khi có thumbnail không có trường thumbUrls, khi đó rơi về ảnh
 * đầy đủ để không vỡ giao diện.
 */
export const thumbAt = (outfit: Outfit, index = 0): string =>
  outfit.thumbUrls?.[index] || outfit.imageUrls?.[index] || PLACEHOLDER_IMAGE;
