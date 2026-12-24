import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { joinList, splitList } from '../lib/multi';

export type ReturnsSection = 'waiting' | 'transit' | 'received' | 'shelf' | 'supplier' | 'warehouse' | 'defect';
export const RETURNS_SECTIONS: ReturnsSection[] = ['waiting', 'transit', 'received', 'shelf', 'supplier', 'warehouse', 'defect'];
export interface ReturnFilters { pvz: string; supplier: string; status: string; clientId: string; mark: string; review: string; stock: string; dateFrom: string; dateTo: string; archived: string }

export const NO_FILTERS: ReturnFilters = { pvz: '', supplier: '', status: '', clientId: '', mark: '', review: '', stock: '', dateFrom: '', dateTo: '', archived: '' };
/** На вкладке получения остаются только статусы, когда возврат уже можно забрать. */
export const STATUS_VALUES = ['ArrivedAtReturnPlace', 'CheckAtPickupPoint'];
export const MARK_VALUES = ['pending', 'accepted', 'rejected', 'ok', 'defect', 'missort'];
/** «Полка»: свободна, в резерве под заказ, списана (заказ отправлен). Без выбора списанные не показываются. */
export const STOCK_VALUES = ['on_shelf', 'reserved', 'written_off'];
export const PVZ_DELAY_MS = 350;

/** Имя параметра в адресной строке: ?mark=pending&client=3. Остальные имена совпадают с параметрами API. */
const URL_KEYS: Record<keyof ReturnFilters, string> = { pvz: 'pvz', supplier: 'supplier', status: 'status', clientId: 'client', mark: 'mark', review: 'review', stock: 'stock', dateFrom: 'from', dateTo: 'to', archived: 'archived' };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Значения из адресной строки приходят от кого угодно (ссылка от коллеги, закладка): неизвестное отбрасываем, а не отправляем на сервер. */
export function parseFilters(params: URLSearchParams, section: ReturnsSection): ReturnFilters {
  const get = (field: keyof ReturnFilters) => params.get(URL_KEYS[field]) ?? '';
  /** Несколько значений через запятую («mark=pending,accepted»): остаются только известные, без повторов. */
  const list = (field: keyof ReturnFilters, valid: (item: string) => boolean) => joinList([...new Set(splitList(get(field)).filter(valid))]);
  const date = (field: keyof ReturnFilters) => (ISO_DATE.test(get(field)) ? get(field) : '');
  return {
    pvz: get('pvz').trim().slice(0, 100),
    supplier: section === 'received' ? list('supplier', item => item.trim().length > 0 && item.trim().length <= 100) : '',
    clientId: list('clientId', item => /^\d{1,10}$/.test(item)),
    status: section === 'waiting' ? list('status', item => STATUS_VALUES.includes(item)) : '',
    mark: section === 'received' ? list('mark', item => MARK_VALUES.includes(item)) : '',
    review: section === 'received' ? list('review', item => item === 'queue') : '',
    stock: section === 'shelf' ? list('stock', item => STOCK_VALUES.includes(item)) : '',
    dateFrom: date('dateFrom'),
    dateTo: date('dateTo'),
    // не фильтр, а вид списка: архив есть только у «Возврата поставщику» и «Возврата на склад»
    archived: (section === 'supplier' || section === 'warehouse') && get('archived') === 'true' ? 'true' : ''
  };
}

/**
 * Фильтры возвратов, кроме поиска, живут в адресной строке: ссылку можно отправить коллеге, «Назад» возвращает
 * прошлый набор, обновление страницы фильтры не теряет. Пункт выдачи набирают текстом: он попадает в адрес после паузы.
 * Поиск в адрес не пишется: в него попадают коды со сканера, а «Очистить всё» поиск не трогает.
 */
export function useReturnsQuery(section: ReturnsSection) {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(params, section), [params, section]);
  const [pvzDraft, setPvzDraft] = useState(filters.pvz);
  // Какое значение «Пункта выдачи» страница сама записала в адрес: отличие от адреса значит, что сменили его снаружи («Назад»).
  const written = useRef(filters.pvz);

  const change = useCallback((values: Partial<ReturnFilters>, replace = false) => {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      for (const [field, value] of Object.entries(values) as [keyof ReturnFilters, string][]) {
        if (value) next.set(URL_KEYS[field], value); else next.delete(URL_KEYS[field]);
      }
      return next;
    }, { replace });
  }, [setParams]);

  const clear = useCallback(() => {
    written.current = '';
    setPvzDraft('');
    const { archived: _view, ...filtersOnly } = NO_FILTERS;   // «Очистить всё» не выводит из архива
    change(filtersOnly);
  }, [change]);

  useEffect(() => {
    const pvz = pvzDraft.trim();
    if (pvz === filters.pvz) return;
    const timer = window.setTimeout(() => { written.current = pvz; change({ pvz }, true); }, PVZ_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [pvzDraft, filters.pvz, change]);

  useEffect(() => {
    if (filters.pvz === written.current) return;
    written.current = filters.pvz;
    setPvzDraft(filters.pvz);
  }, [filters.pvz]);

  const activeCount = Object.entries(filters).filter(([name, value]) => name !== 'archived' && value).length;
  return { filters, pvzDraft, setPvzDraft, change, clear, activeCount };
}
