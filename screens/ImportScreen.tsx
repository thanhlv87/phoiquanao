import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOutfits } from '../hooks/useOutfits';
import { useToast } from '../hooks/useToast';
import { BottomSheet } from '../components/BottomSheet';
import { Icon } from '../components/Icon';
import type { StoredImage } from '../services/firebaseService';
import { formatDate, getTodayDateString, parseDateString, toDateId } from '../utils/dateUtils';
import { compressImage, createImageVariants } from '../utils/imageCompression';
import { DateSource, readPhotoDate } from '../utils/photoDate';
import {
  ImportPhoto,
  fileKey,
  groupByDate,
  groupTimestamp,
  looksAlreadyImported,
} from '../utils/photoImport';

const SOURCE_LABEL: Record<DateSource, string> = {
  exif: 'Lấy từ metadata ảnh',
  filename: 'Đoán theo tên file',
  file: 'Theo ngày của file',
  manual: 'Bạn tự chọn',
};

const Thumb: React.FC<{ photo: ImportPhoto }> = ({ photo }) =>
  photo.preview ? (
    <img src={photo.preview} alt="" className="w-full h-full object-cover" />
  ) : (
    <div className="w-full h-full bg-slate-200 animate-pulse" />
  );

/** Đổi ngày hoặc bỏ một ảnh / cả một nhóm ảnh. */
const DateEditor: React.FC<{
  photos: ImportPhoto[];
  onApply: (dateId: string) => void;
  onRemove: () => void;
}> = ({ photos, onApply, onRemove }) => {
  const [draft, setDraft] = useState(photos[0].dateId ?? '');
  const today = getTodayDateString();
  const isValid = /^20\d{2}-\d{2}-\d{2}$/.test(draft) && draft <= today;
  const single = photos.length === 1 ? photos[0] : null;

  return (
    <div>
      <div className="grid grid-cols-4 gap-2 mb-4">
        {photos.slice(0, 8).map(photo => (
          <div key={photo.id} className="aspect-square rounded-2xl overflow-hidden">
            <Thumb photo={photo} />
          </div>
        ))}
      </div>
      {single && (
        <p className="text-[11px] text-slate-500 font-medium mb-4 break-all">
          {single.file.name}
          {single.source && <> · {SOURCE_LABEL[single.source]}</>}
        </p>
      )}

      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2" htmlFor="import-date">
        Xếp vào ngày
      </label>
      <input
        id="import-date"
        type="date"
        max={today}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        className="w-full px-4 py-3 bg-white border border-slate-200 rounded-2xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
      {draft && !isValid && (
        <p className="text-[11px] text-red-500 font-bold mt-2">Ngày phải từ năm 2000 tới hôm nay.</p>
      )}

      <div className="flex gap-3 mt-5">
        <button
          type="button"
          disabled={!isValid}
          onClick={() => onApply(draft)}
          className="flex-1 bg-brand-600 text-white font-black py-4 rounded-2xl text-[10px] uppercase tracking-widest active:scale-95 transition-all disabled:opacity-40"
        >
          Áp dụng
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="bg-red-50 text-red-600 font-black py-4 px-5 rounded-2xl text-[10px] uppercase tracking-widest active:scale-95 transition-all"
        >
          Bỏ {single ? 'ảnh này' : `${photos.length} ảnh`}
        </button>
      </div>
    </div>
  );
};

export const ImportScreen: React.FC = () => {
  const navigate = useNavigate();
  const { state, addOrUpdateOutfit } = useOutfits();
  const { showError, showSuccess } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [photos, setPhotos] = useState<ImportPhoto[]>([]);
  const [reading, setReading] = useState<{ done: number; total: number } | null>(null);
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
  const [editingIds, setEditingIds] = useState<string[]>([]);

  // Hộp chọn file trả kết quả sau, lúc đó cần danh sách mới nhất để lọc ảnh trùng.
  const photosRef = useRef(photos);
  photosRef.current = photos;
  // Ảnh đã gỡ hoặc đã lưu xong, vòng tạo ảnh xem trước khỏi tốn công giải mã.
  const droppedRef = useRef(new Set<string>());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Đang tải lên mà lỡ đóng tab thì trình duyệt hỏi lại.
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saving]);

  const patch = useCallback((ids: string[], change: Partial<ImportPhoto>) => {
    setPhotos(prev => prev.map(p => (ids.includes(p.id) ? { ...p, ...change } : p)));
  }, []);
  const remove = useCallback((ids: string[]) => {
    ids.forEach(id => droppedRef.current.add(id));
    setPhotos(prev => prev.filter(p => !ids.includes(p.id)));
  }, []);
  const closeEditor = useCallback(() => setEditingIds([]), []);

  const readable = useMemo(() => photos.filter(p => !p.unreadable), [photos]);
  const unreadable = useMemo(() => photos.filter(p => p.unreadable), [photos]);
  const groups = useMemo(() => groupByDate(readable), [readable]);
  const undated = useMemo(() => readable.filter(p => !p.dateId), [readable]);
  const editing = useMemo(() => readable.filter(p => editingIds.includes(p.id)), [readable, editingIds]);

  const datedDays = groups.filter(g => g.dateId).length;
  const datedPhotos = readable.length - undated.length;

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const known = new Set(photosRef.current.map(p => p.id));
    const files = Array.from(e.target.files || []).filter(file => {
      const key = fileKey(file);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
    // Xoá giá trị để chọn lại đúng file vừa bỏ vẫn kích hoạt onChange.
    e.target.value = '';
    if (files.length === 0) return;

    // Tuần tự chứ không Promise.all: HEIC phải đọc cả file, trăm ảnh một lúc sẽ
    // làm trình duyệt điện thoại hết bộ nhớ.
    const added: ImportPhoto[] = [];
    for (const [i, file] of files.entries()) {
      setReading({ done: i, total: files.length });
      const found = await readPhotoDate(file);
      droppedRef.current.delete(fileKey(file));
      added.push({
        id: fileKey(file),
        file,
        takenAt: found?.takenAt ?? null,
        dateId: found ? toDateId(found.takenAt) : null,
        source: found?.source ?? null,
      });
    }
    if (!mountedRef.current) return;
    setPhotos(prev => [...prev, ...added]);
    setReading(null);

    for (const photo of added) {
      if (!mountedRef.current) return;
      if (droppedRef.current.has(photo.id)) continue;
      try {
        const preview = await compressImage(photo.file, { maxWidth: 240, quality: 0.6, mimeType: 'image/jpeg' });
        patch([photo.id], { preview });
      } catch {
        patch([photo.id], { unreadable: true });
      }
    }
  };

  const applyFileDates = () => {
    const today = getTodayDateString();
    undated.forEach(p => {
      const dateId = toDateId(new Date(p.file.lastModified));
      // File hỏng ngày (thường là 1970) thì để nguyên cho người dùng tự chọn.
      if (dateId >= '2000-01-01' && dateId <= today) patch([p.id], { dateId, source: 'file' });
    });
  };

  const handleSave = async () => {
    if (!navigator.onLine) {
      showError('Đang mất mạng. Kết nối lại rồi lưu.');
      return;
    }

    const ready = groups.filter(g => g.dateId);
    let savedDays = 0;
    let failedDays = 0;
    let newestDateId: string | null = null;

    // Từng ngày một: nén ảnh 12MP rất tốn bộ nhớ, và ngày nào xong thì gỡ khỏi danh
    // sách ngay, nên lỡ hỏng giữa chừng bấm lưu lại cũng không bị trùng.
    for (const [i, group] of ready.entries()) {
      const dateId = group.dateId as string;
      setSaving({ done: i, total: ready.length });
      try {
        const newImages: StoredImage[] = [];
        const included: ImportPhoto[] = [];
        for (const photo of group.photos) {
          try {
            newImages.push(await createImageVariants(photo.file));
            included.push(photo);
          } catch {
            patch([photo.id], { unreadable: true });
          }
        }
        if (included.length === 0) continue;

        await addOrUpdateOutfit({
          id: '',
          date: groupTimestamp(dateId, included),
          dateId,
          tops: [],
          bottoms: [],
          tags: [],
          keptImages: [],
          newImages,
          removedImages: [],
        });
        savedDays++;
        newestDateId ??= dateId;
        remove(included.map(p => p.id));
      } catch (error) {
        console.error('Không lưu được ngày', dateId, error);
        failedDays++;
        if (!navigator.onLine) break;
      }
    }

    setSaving(null);
    if (savedDays > 0) showSuccess(`Đã xếp ảnh vào ${savedDays} ngày trên lịch.`);
    if (failedDays > 0) {
      showError('Có ngày chưa lưu được, vẫn còn trong danh sách. Bấm lưu để thử lại.');
    } else if (newestDateId && undated.length === 0 && mountedRef.current) {
      // Mở lịch đúng tháng vừa thêm; mặc định lịch mở tháng này nên sẽ không thấy gì.
      navigate('/calendar', { replace: true, state: { dateId: newestDateId } });
    }
  };

  return (
    <div className="p-4 md:p-6 pb-0 bg-slate-50 min-h-screen">
      <header className="flex items-center justify-between mb-6 pt-[env(safe-area-inset-top)]">
        <button type="button" aria-label="Quay lại" onClick={() => navigate(-1)} className="p-2 rounded-2xl bg-white shadow-sm border border-slate-100 active:scale-90 transition-all">
          <Icon name="back" className="w-5 h-5 text-slate-700" />
        </button>
        <h1 className="text-xl font-black text-slate-800 tracking-tight">Tải nhiều ảnh</h1>
        <div className="w-10"></div>
      </header>

      <input type="file" accept="image/*" multiple ref={fileInputRef} onChange={handleFiles} aria-label="Chọn ảnh từ máy" className="hidden" />

      <button
        type="button"
        disabled={!!reading}
        onClick={() => fileInputRef.current?.click()}
        className={`w-full bg-white rounded-[2rem] border-2 border-dashed border-slate-200 text-center active:scale-[0.98] transition-all disabled:opacity-60 ${photos.length ? 'p-4' : 'p-8'}`}
      >
        <span className="flex items-center justify-center gap-2 text-brand-600 font-black text-[11px] uppercase tracking-widest">
          <Icon name="images" className="w-5 h-5" />
          {reading
            ? `Đang đọc ngày chụp ${reading.done + 1}/${reading.total}`
            : photos.length ? 'Chọn thêm ảnh' : 'Chọn ảnh từ máy'}
        </span>
        {photos.length === 0 && !reading && (
          <span className="block text-[11px] text-slate-500 font-medium leading-relaxed mt-3">
            Chọn nhiều ảnh cùng lúc. App đọc ngày chụp trong ảnh rồi xếp vào đúng ngày trên lịch,
            ảnh cùng ngày gộp thành một bộ. Bạn xem lại trước khi lưu.
          </span>
        )}
      </button>

      {unreadable.length > 0 && (
        <div className="bg-red-50 rounded-2xl p-4 mt-4 text-[11px] text-red-600 font-medium">
          <p className="font-black mb-1">{unreadable.length} ảnh không mở được, sẽ không lưu</p>
          <p className="break-all">{unreadable.map(p => p.file.name).join(', ')}</p>
          <p className="mt-1">Nếu là ảnh HEIC của iPhone, hãy tải lên từ chính iPhone hoặc đổi sang JPG.</p>
          <button type="button" onClick={() => remove(unreadable.map(p => p.id))} className="mt-2 font-black underline underline-offset-4">
            Ẩn thông báo
          </button>
        </div>
      )}

      <main className="space-y-4 mt-4">
        {groups.map(({ dateId, photos: items }) => {
          const existing = dateId ? state.outfitsByDate[dateId] || [] : [];
          const guessed = items.some(p => p.source === 'filename' || p.source === 'file');
          return (
            <section
              key={dateId ?? 'undated'}
              className={`rounded-[2rem] p-4 border shadow-sm ${dateId ? 'bg-white border-slate-100' : 'bg-amber-50 border-amber-200'}`}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-slate-800 tracking-tight">
                    {dateId ? formatDate(parseDateString(dateId)) : 'Chưa rõ ngày chụp'}
                  </h2>
                  <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                    {items.length} ảnh{guessed && ' · ngày đoán theo file, nên kiểm tra lại'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingIds(items.map(p => p.id))}
                  className="flex-shrink-0 bg-slate-100 text-slate-600 font-black px-3 py-2 rounded-xl text-[10px] active:scale-95 transition-all"
                >
                  {dateId ? 'Đổi ngày' : 'Chọn ngày'}
                </button>
              </div>

              {!dateId && (
                <div className="text-[11px] text-amber-800 font-medium leading-relaxed mb-3">
                  Ảnh gửi qua Zalo, Messenger hay ảnh chụp màn hình thường mất ngày chụp. Bấm vào từng ảnh để chọn ngày, hoặc{' '}
                  <button type="button" onClick={applyFileDates} className="font-black underline underline-offset-2">
                    dùng ngày của file
                  </button>{' '}
                  (thường là ngày tải về máy).
                </div>
              )}
              {existing.length > 0 && (
                <p className="text-[11px] text-amber-700 font-bold mb-3">
                  {looksAlreadyImported(items, existing)
                    ? 'Có vẻ ảnh ngày này đã được tải lên trước đó.'
                    : `Ngày này đã có ${existing.length} bộ, ảnh sẽ thành một bộ mới.`}
                </p>
              )}

              <div className="grid grid-cols-4 gap-2">
                {items.map(photo => (
                  <button
                    type="button"
                    key={photo.id}
                    aria-label={`Sửa ngày ảnh ${photo.file.name}`}
                    onClick={() => setEditingIds([photo.id])}
                    className="aspect-square rounded-2xl overflow-hidden active:scale-95 transition-all"
                  >
                    <Thumb photo={photo} />
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </main>

      {readable.length > 0 && (
        <div className="sticky bottom-[calc(4.5rem_+_env(safe-area-inset-bottom))] mt-6 z-10">
          <button
            type="button"
            disabled={datedDays === 0 || !!reading || !!saving}
            onClick={handleSave}
            className="w-full bg-brand-600 text-white font-black py-4 rounded-2xl shadow-xl active:scale-95 transition-all disabled:bg-slate-300"
          >
            {datedDays === 0 ? 'CHỌN NGÀY ĐỂ LƯU' : `LƯU ${datedPhotos} ẢNH VÀO ${datedDays} NGÀY`}
          </button>
        </div>
      )}

      <BottomSheet
        open={editing.length > 0}
        title={editing.length > 1 ? `Ngày của ${editing.length} ảnh` : 'Ngày của ảnh'}
        onClose={closeEditor}
      >
        {editing.length > 0 && (
          <DateEditor
            key={editingIds.join()}
            photos={editing}
            onApply={dateId => { patch(editingIds, { dateId, source: 'manual' }); closeEditor(); }}
            onRemove={() => { remove(editingIds); closeEditor(); }}
          />
        )}
      </BottomSheet>

      {saving && (
        <div role="status" className="fixed inset-0 z-[130] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in">
          <div className="bg-white rounded-[2rem] p-8 w-full max-w-xs text-center">
            <p className="text-sm font-black text-slate-800 mb-4">Đang lưu ngày {saving.done + 1}/{saving.total}</p>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-brand-600 transition-all" style={{ width: `${(saving.done / saving.total) * 100}%` }} />
            </div>
            <p className="text-[11px] text-slate-400 font-medium mt-4">Giữ app mở tới khi xong.</p>
          </div>
        </div>
      )}
    </div>
  );
};
