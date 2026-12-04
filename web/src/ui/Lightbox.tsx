import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useModal } from './Overlay';

/** Листание в просмотре: несколько картинок, текущая по номеру. */
export interface LightboxGallery {
  /** Все картинки галереи (миниатюры в полосе снизу). */
  images: { src: string; alt: string }[];
  index: number;
  onIndexChange: (index: number) => void;
}

interface LightboxProps {
  /** Крупная картинка. */
  src: string;
  /** Запасной адрес (оригинал), если уменьшенная версия не загрузилась. */
  fallbackSrc?: string;
  alt: string;
  onClose: () => void;
  /** Галерея: стрелки по бокам, ←/→ на клавиатуре, счётчик «3 из 10» и полоса миниатюр. */
  gallery?: LightboxGallery;
}

/**
 * Просмотр картинки поверх страницы: затемнение, картинка по центру, большой крестик справа сверху.
 * Закрывается Esc, кликом по затемнению или по картинке. С галереей листается стрелками и клавишами ←/→ (по кругу).
 */
export function Lightbox({ src, fallbackSrc, alt, onClose, gallery }: LightboxProps) {
  const windowRef = useModal(onClose);
  // Состояние загрузки относится к конкретной картинке: при листании сбрасывается.
  const [view, setView] = useState({ of: src, current: src, failed: false, loaded: false });
  if (view.of !== src) setView({ of: src, current: src, failed: false, loaded: false });
  const { current, failed, loaded } = view.of === src ? view : { current: src, failed: false, loaded: false };
  const count = gallery?.images.length ?? 0;
  const step = (delta: number) => { if (gallery && count > 1) gallery.onIndexChange((gallery.index + delta + count) % count); };

  // Соседние фото грузим заранее: листание показывает их сразу (браузер берёт из своего кэша).
  const neighbours = gallery && count > 1
    ? [...new Set([(gallery.index + 1) % count, (gallery.index - 1 + count) % count])].map(index => gallery.images[index].src) : [];
  const neighbourKey = neighbours.join('\n');
  useEffect(() => {
    if (!neighbourKey) return;
    // Не отменяем при листании: соседнее фото чаще всего и откроют следующим, начатая загрузка ему пригодится.
    neighbourKey.split('\n').forEach(url => { const image = new Image(); image.decoding = 'async'; image.src = url; });
  }, [neighbourKey]);

  useEffect(() => {
    if (!gallery || count < 2) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return createPortal(
    <>
      <div className="po-backdrop__backdrop pa-lightbox__backdrop" onMouseDown={onClose} aria-hidden="true" />
      <div className="po-window__root pa-overlay__root pa-lightbox__root" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
        <div ref={windowRef} className={`po-window__window po-dialog__dialog po-dialog__size-500 po-dialog__hasNoPaddingTop pa-lightbox${count > 1 ? ' pa-lightbox--gallery' : ''}`} role="dialog" aria-modal="true" aria-label={`Фото: ${alt}`} tabIndex={-1}>
          {failed ? (
            <div className="pa-lightbox__failed">Изображение не подгрузилось</div>
          ) : (
            <img
              className="pa-lightbox__image"
              style={loaded ? undefined : { position: 'absolute', opacity: 0 }}
              src={current}
              alt={alt}
              onClick={onClose}
              onLoad={() => setView(state => ({ ...state, loaded: true }))}
              onError={() => setView(state => fallbackSrc && state.current !== fallbackSrc ? { ...state, current: fallbackSrc } : { ...state, failed: true })}
            />
          )}
          {!failed && !loaded && <span className="pa-spinner pa-lightbox__spinner" role="status" aria-label="Загружаем фото" />}
          {gallery && count > 1 && <>
            <button type="button" className="pa-lightbox__nav pa-lightbox__nav--prev" onClick={() => step(-1)} aria-label="Предыдущее фото" title="Предыдущее (←)">
              <Icon name="ui-chevron-right" />
            </button>
            <button type="button" className="pa-lightbox__nav pa-lightbox__nav--next" onClick={() => step(1)} aria-label="Следующее фото" title="Следующее (→)">
              <Icon name="ui-chevron-right" />
            </button>
            <div className="pa-lightbox__strip">
              <span className="pa-lightbox__counter" aria-live="polite">{gallery.index + 1} из {count}</span>
              <div className="pa-lightbox__thumbs">{gallery.images.map((image, index) => (
                <button type="button" key={`${index}:${image.src}`} className={`pa-lightbox__thumb${index === gallery.index ? ' pa-lightbox__thumb--active' : ''}`}
                  aria-label={`Показать фото ${index + 1}`} aria-current={index === gallery.index ? 'true' : undefined} onClick={() => gallery.onIndexChange(index)}>
                  <img src={image.src} alt="" loading="lazy" />
                </button>
              ))}</div>
            </div>
          </>}
          <button type="button" className="pa-lightbox__close" onClick={onClose} aria-label="Закрыть просмотр" title="Закрыть">
            <Icon name="ui-close" />
          </button>
        </div>
      </div>
    </>,
    document.body
  );
}
