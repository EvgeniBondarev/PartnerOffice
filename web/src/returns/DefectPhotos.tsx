import { useCallback, useEffect, useRef, useState } from 'react';
import { listReturnPhotos, returnPhotoUrl } from '../api/returns';
import { Icon } from '../ui/Icon';
import { Lightbox } from '../ui/Lightbox';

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
 * Фото, которые партнёр приложил к отметке «Брак» (по каждой штуке строки), — карусель в одну строку: миниатюры
 * прокручиваются стрелками, сколько их всего — подписью. Щелчок открывает просмотр с листанием по всем фото строки.
 * Пока список грузится — подпись, при ошибке — короткий текст: строка таблицы от этого не ломается.
 */
export function DefectPhotos({ keys }: { keys: string[] }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const track = useRef<HTMLDivElement>(null);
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

  /** Стрелки активны, только когда есть куда прокручивать. */
  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 1, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 });
  }, []);
  useEffect(() => {
    measure();
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [photos, measure]);
  const scroll = (direction: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: direction * Math.max(el.clientWidth - 24, 56), behavior: 'smooth' });
  };

  if (failed) return <span className="pa-sub">Фото не загрузились</span>;
  if (photos === null) return <span className="pa-sub">Загружаем фото…</span>;
  if (!photos.length) return <span className="pa-sub">Без фото</span>;
  const images = photos.map((photo, index) => ({ src: returnPhotoUrl(photo.key, photo.id), alt: `Фото брака ${index + 1}` }));
  const scrollable = !(edges.start && edges.end);
  return <div className="pa-defect-carousel" role="group" aria-label={`Фото брака: ${photos.length}`}>
    <div className="pa-defect-carousel__row">
      {scrollable && <button type="button" className="pa-defect-carousel__arrow pa-defect-carousel__arrow--prev" disabled={edges.start} onClick={() => scroll(-1)} aria-label="Предыдущие фото">
        <Icon name="ui-chevron-right" size={16} />
      </button>}
      <div className="pa-defect-carousel__track" ref={track} onScroll={measure}>{images.map((image, index) =>
        <button type="button" key={`${photos[index].key}:${photos[index].id}`} className="pa-defect-carousel__item" aria-label={`Открыть ${image.alt.toLowerCase()}`} onClick={() => setOpen(index)}>
          <img src={image.src} alt={image.alt} loading="lazy" />
        </button>)}
      </div>
      {scrollable && <button type="button" className="pa-defect-carousel__arrow pa-defect-carousel__arrow--next" disabled={edges.end} onClick={() => scroll(1)} aria-label="Следующие фото">
        <Icon name="ui-chevron-right" size={16} />
      </button>}
    </div>
    {photos.length > 1 && <div className="pa-sub pa-defect-carousel__count">{photos.length} фото</div>}
    {open !== null && images[open] && <Lightbox src={images[open].src} alt={images[open].alt} onClose={() => setOpen(null)}
      gallery={{ images, index: open, onIndexChange: setOpen }} />}
  </div>;
}
