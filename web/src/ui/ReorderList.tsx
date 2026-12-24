import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { dropIndex, moveItem } from '../lib/filterOrder';
import { Icon } from './Icon';

export interface ReorderItem { id: string; title: string; content: ReactNode }

interface Drag { id: string; from: number; to: number; dy: number; heights: number[]; ids: string[] }
interface Grip { startY: number; pointerY: number; startScroll: number; scroller: HTMLElement | null }

/** Зона у края прокручиваемой панели, в которой она сама прокручивается вслед за блоком, и шаг за кадр. */
const EDGE_PX = 48, SCROLL_STEP_PX = 8;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}

/**
 * Блоки, которые можно менять местами: перетаскиванием за ручку справа (мышь, палец, перо) или стрелками ↑ ↓ на ручке.
 * Esc отменяет перетаскивание. Пока блок тянут, порядок в DOM не меняется: блоки только сдвигаются, новый порядок
 * отдаётся в onReorder при отпускании.
 */
export function ReorderList({ items, onReorder }: { items: ReorderItem[]; onReorder: (ids: string[]) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [message, setMessage] = useState('');
  /** Перестановка в DOM снимает фокус с ручки: после перемещения стрелкой возвращаем его. */
  const refocus = useRef<string | null>(null);
  const ids = items.map(item => item.id);

  useLayoutEffect(() => {
    const id = refocus.current;
    refocus.current = null;
    if (id !== null) listRef.current?.children[ids.indexOf(id)]?.querySelector<HTMLElement>('.pa-reorder__handle')?.focus();
  });

  const commit = (from: number, to: number) => {
    if (from === to) return;
    onReorder(moveItem(ids, from, to));
    setMessage(`${items[from].title}: место ${to + 1} из ${items.length}`);
  };

  const follow = () => {
    const state = grip.current;
    if (!state) return;
    const raw = state.pointerY - state.startY + (state.scroller ? state.scroller.scrollTop - state.startScroll : 0);
    setDrag(current => {
      if (!current) return current;
      // Блок не выходит за список: иначе сдвиг увеличивал бы прокручиваемую область без конца.
      const dy = Math.max(-sum(current.heights.slice(0, current.from)), Math.min(sum(current.heights.slice(current.from + 1)), raw));
      return { ...current, dy, to: dropIndex(current.heights, current.from, dy) };
    });
  };

  const stop = () => { grip.current = null; setDrag(null); };

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    // Перехват на window: в шторке Esc иначе закрыл бы её вместо отмены перетаскивания.
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      stop();
    };
    let frame = 0;
    const autoScroll = () => {
      const state = grip.current;
      if (state?.scroller) {
        const box = state.scroller.getBoundingClientRect(), before = state.scroller.scrollTop;
        if (state.pointerY < box.top + EDGE_PX) state.scroller.scrollTop -= SCROLL_STEP_PX;
        else if (state.pointerY > box.bottom - EDGE_PX) state.scroller.scrollTop += SCROLL_STEP_PX;
        if (state.scroller.scrollTop !== before) follow();
      }
      frame = requestAnimationFrame(autoScroll);
    };
    frame = requestAnimationFrame(autoScroll);
    window.addEventListener('keydown', onKeyDown, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', onKeyDown, true); };
  }, [dragging]);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, index: number) => {
    if (event.button !== 0 || !event.isPrimary || !listRef.current) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const scroller = scrollParent(listRef.current);
    grip.current = { startY: event.clientY, pointerY: event.clientY, scroller, startScroll: scroller?.scrollTop ?? 0 };
    setDrag({ id: ids[index], from: index, to: index, dy: 0, ids, heights: Array.from(listRef.current.children, node => node.getBoundingClientRect().height) });
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!grip.current) return;
    grip.current.pointerY = event.clientY;
    follow();
  };
  const onPointerUp = () => {
    // Пока блок тянули, набор фильтров мог смениться (подгрузились данные): тогда места уже не те, ничего не меняем.
    if (grip.current && drag && drag.ids.join() === ids.join()) commit(drag.from, drag.to);
    stop();
  };
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const to = event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : null;
    if (to === null || dragging) return;
    event.preventDefault();
    if (to < 0 || to >= items.length) return;
    refocus.current = ids[index];
    commit(index, to);
  };

  const shift = (index: number) => {
    if (!drag) return 0;
    if (index === drag.from) return drag.dy;
    if (index > drag.from && index <= drag.to) return -drag.heights[drag.from];
    if (index < drag.from && index >= drag.to) return drag.heights[drag.from];
    return 0;
  };

  return (
    <>
      <div ref={listRef} className={`pa-reorder${drag ? ' pa-reorder--dragging' : ''}`}>
        {items.map((item, index) => (
          <div key={item.id} className={`pa-reorder__item${drag?.id === item.id ? ' pa-reorder__item--dragged' : ''}`}
            style={shift(index) ? { transform: `translateY(${shift(index)}px)` } : undefined}>
            {item.content}
            {items.length > 1 && <button type="button" className="pa-reorder__handle" aria-label={`Переместить блок «${item.title}»`} title="Перетащите, чтобы поменять местами (или стрелки ↑ ↓)"
              onPointerDown={event => onPointerDown(event, index)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={stop}
              onKeyDown={event => onKeyDown(event, index)}>
              <Icon name="ui-drag" size={20} />
            </button>}
          </div>
        ))}
      </div>
      <span className="pa-visually-hidden" role="status">{message}</span>
    </>
  );
}
