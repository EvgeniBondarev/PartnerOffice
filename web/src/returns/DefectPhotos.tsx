import { useEffect, useState } from 'react';
import { listReturnPhotos, returnPhotoUrl } from '../api/returns';

interface Photo { key: string; id: string }
const MAX_PARALLEL = 3;
let running = 0;
const waiting: (() => void)[] = [];

/** Не больше MAX_PARALLEL списков фото одновременно: на странице до 50 строк, каждая — запрос в Studio2. */
async function queued<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>(resolve => waiting.push(resolve));
  running++;
  try { return await task(); }
  finally { running--; waiting.shift()?.(); }
}

/**
 * Миниатюры фото, которые партнёр приложил к отметке «Брак» (по каждой штуке строки). Щелчок открывает фото крупно.
 * Пока список грузится — подпись, при ошибке — короткий текст: строка таблицы от этого не ломается.
 */
export function DefectPhotos({ keys, onOpen }: { keys: string[]; onOpen: (image: { url: string; alt: string }) => void }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const keyList = JSON.stringify(keys);
  useEffect(() => {
    const controller = new AbortController();
    setPhotos(null); setFailed(false);
    const load = async () => {
      try {
        const all = await queued(() => Promise.all((JSON.parse(keyList) as string[]).map(async key =>
          (await listReturnPhotos(key, controller.signal)).map(item => ({ key, id: item.id })))));
        if (!controller.signal.aborted) setPhotos(all.flat());
      } catch { if (!controller.signal.aborted) setFailed(true); }
    };
    void load();
    return () => controller.abort();
  }, [keyList]);
  if (failed) return <span className="pa-sub">Фото не загрузились</span>;
  if (photos === null) return <span className="pa-sub">Загружаем фото…</span>;
  if (!photos.length) return <span className="pa-sub">Без фото</span>;
  return <div className="pa-defect-photos">{photos.map((photo, index) => {
    const url = returnPhotoUrl(photo.key, photo.id);
    const alt = `Фото брака ${index + 1}`;
    return <button type="button" key={`${photo.key}:${photo.id}`} className="pa-defect-photos__item" aria-label={`Открыть ${alt.toLowerCase()}`} onClick={() => onOpen({ url, alt })}>
      <img src={url} alt={alt} loading="lazy" />
    </button>;
  })}</div>;
}
