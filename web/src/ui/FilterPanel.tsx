import type { ReactNode } from 'react';
import { toIsoDate } from '../lib/format';
import { Button } from './Button';
import { DateRangeField } from './DateRangeField';
import { FilterSection } from './FilterSection';
import { ReorderList } from './ReorderList';
import { useFilterOrder } from './useFilterOrder';

/** Блок панели фильтров. */
export interface FilterBlock {
  /** Постоянный код блока внутри раздела: по нему запоминается порядок, поэтому на разных вкладках у одного фильтра он один. */
  id: string;
  title: string;
  /** Есть выбранное значение: свёрнутый блок показывает точку. */
  active?: boolean;
  defaultOpen?: boolean;
  /** Без заголовка и сворачивания: одиночный чекбокс, который сам себя подписывает («Архив»). */
  plain?: boolean;
  content: ReactNode;
}

/**
 * Панель фильтров слева от списка (шаблон «список с панелью фильтров», брендбук). Блоки задаёт страница,
 * ненужные на текущей вкладке — false: все фильтры применяются сразу, без «Найти». Блоки можно менять местами,
 * порядок запоминается для пользователя (useFilterOrder).
 * Одно и то же содержимое показывается в колонке, в боковой панели планшета и в шторке телефона.
 */
export function FilterPanel({ activeCount, hideTitle, onClear, blocks }: { activeCount: number; /** В шторке и боковой панели заголовок «Фильтры» уже есть у окна. */ hideTitle?: boolean; onClear: () => void; blocks: Array<FilterBlock | false | null | undefined> }) {
  const shown = blocks.filter(block => !!block);
  const [order, saveOrder] = useFilterOrder(shown.map(block => block.id));
  const items = order.map(id => shown.find(block => block.id === id)!).map(({ id, title, active, defaultOpen, plain, content }) => ({
    id, title,
    content: plain ? <div className="pa-filter-section">{content}</div> : <FilterSection title={title} active={active} defaultOpen={defaultOpen}>{content}</FilterSection>
  }));
  return (
    <div className="pa-filters">
      <div className={`pa-filters__head${hideTitle ? ' pa-filters__head--end' : ''}`}>
        {!hideTitle && <h2 className="pa-filters__title ozi-heading-300">Фильтры</h2>}
        {!hideTitle && activeCount > 0 && <button type="button" className="pa-link ozi-body-400-true" onClick={onClear}>Сбросить</button>}
      </div>
      <ReorderList items={items} onReorder={saveOrder} />
    </div>
  );
}

const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
/** Быстрый выбор периода, включая сегодняшний день: 7 дней — это сегодня и шесть предыдущих. */
const QUICK_DATES = [{ label: 'Сегодня', days: 0 }, { label: '7 дней', days: 6 }, { label: '30 дней', days: 29 }];

/** Содержимое блока «Дата …»: период с календарём и быстрые кнопки. Значения — yyyy-MM-dd. */
export function DateFilter({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const todayIso = toIsoDate(new Date());
  return (
    <>
      <DateRangeField label="Период" from={from} to={to} onChange={onChange} floating />
      <div className="pa-filters__quick">
        {QUICK_DATES.map(item => {
          const start = toIsoDate(addDays(new Date(), -item.days));
          return <Button key={item.label} variant="secondary" size={400} aria-pressed={to === todayIso && from === start} onClick={() => onChange(start, todayIso)}>{item.label}</Button>;
        })}
      </div>
    </>
  );
}
