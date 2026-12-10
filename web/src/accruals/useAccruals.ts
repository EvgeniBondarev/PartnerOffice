import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { getAccrualFilters, getAccrualSummary, listAccruals, type AccrualFilterOptions, type AccrualItem, type AccrualSummary } from '../api/accruals';
import type { AccrualFilters } from './period';

/** Строк за один запрос: сервер отдаёт до 500, таблица подгружает по мере прокрутки. */
export const ACCRUALS_PAGE_SIZE = 100;

const messageOf = (error: unknown, fallback: string) => (error instanceof ApiError ? error.message : fallback);

interface ListState {
  key: string;
  items: AccrualItem[];
  total: number;
  /** Сумма по всем строкам периода с учётом поиска (считает сервер), а не по загруженным. */
  amount: number;
  pages: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  moreError: string | null;
}

/** Запрос из ключа: фильтры сравниваются по значению, а не по ссылке на массивы. */
const query = (key: string) => {
  const [from, to, search, statuses, clients, warehouses, suppliers] = JSON.parse(key) as [string, string, string, string[], string[], string[], string[]];
  return { from, to, search, statuses, clients, warehouses, suppliers };
};

const initial = (key: string): ListState => ({ key, items: [], total: 0, amount: 0, pages: 0, loading: true, loadingMore: false, error: null, moreError: null });

/**
 * Позиции начислений: первая порция при смене периода или поиска, следующие — при прокрутке.
 * Устаревший ответ не перезаписывает свежий, повторно пришедшие строки не дублируются.
 */
export function useAccrualItems(filters: AccrualFilters) {
  const key = JSON.stringify([filters.from, filters.to, filters.search, filters.statuses, filters.clients, filters.warehouses, filters.suppliers]);
  const [stored, setState] = useState<ListState>(() => initial(key));
  const state = stored.key === key ? stored : initial(key);
  const [reloadKey, setReloadKey] = useState(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const generation = useRef(0);
  const moreController = useRef<AbortController | null>(null);

  useEffect(() => {
    moreController.current?.abort();
    const controller = new AbortController();
    const current = ++generation.current;
    setState(initial(key));
    listAccruals({ ...query(key), page: 1, pageSize: ACCRUALS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted || generation.current !== current) return;
        setState({ ...initial(key), items: page.items, total: page.total, amount: page.amount, pages: 1, loading: false });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || generation.current !== current) return;
        setState({ ...initial(key), loading: false, error: messageOf(error, 'Не удалось загрузить начисления. Попробуйте ещё раз.') });
      });
    return () => controller.abort();
    // Все поля фильтров входят в key: отдельные зависимости не нужны.
  }, [key, reloadKey]);

  const loadMore = useCallback(() => {
    const now = stateRef.current;
    if (now.loading || now.loadingMore || now.items.length >= now.total) return;
    const current = generation.current;
    const controller = new AbortController();
    moreController.current = controller;
    setState((prev) => ({ ...prev, loadingMore: true, moreError: null }));
    listAccruals({ ...query(key), page: now.pages + 1, pageSize: ACCRUALS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted || generation.current !== current) return;
        setState((prev) => {
          const seen = new Set(prev.items.map((item) => item.id));
          return { ...prev, items: [...prev.items, ...page.items.filter((item) => !seen.has(item.id))], total: page.total, amount: page.amount, pages: prev.pages + 1, loadingMore: false };
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || generation.current !== current) return;
        setState((prev) => ({ ...prev, loadingMore: false, moreError: messageOf(error, 'Не удалось загрузить следующие начисления.') }));
      });
  }, [key]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  return { ...state, hasMore: state.items.length < state.total, loadMore, reload };
}

/** Сводка за период: итог, дни, формула. Поиск сюда не входит — это итог периода целиком. */
export function useAccrualSummary(from: string, to: string) {
  const [summary, setSummary] = useState<AccrualSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    getAccrualSummary({ from, to }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setSummary(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(messageOf(err, 'Не удалось загрузить итоги.'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [from, to]);

  return { summary, error, loading };
}

const NO_OPTIONS: AccrualFilterOptions = { statuses: [], clients: [], warehouses: [], suppliers: [] };

/**
 * Значения для фильтров за период. Старый сервер метода не знает — тогда фильтров просто нет,
 * раздел работает как раньше.
 */
export function useAccrualFilterOptions(from: string, to: string) {
  const [options, setOptions] = useState<AccrualFilterOptions>(NO_OPTIONS);
  useEffect(() => {
    const controller = new AbortController();
    getAccrualFilters({ from, to }, controller.signal)
      .then((data) => !controller.signal.aborted && setOptions({ ...NO_OPTIONS, ...data }))
      .catch(() => !controller.signal.aborted && setOptions(NO_OPTIONS));
    return () => controller.abort();
  }, [from, to]);
  return options;
}
