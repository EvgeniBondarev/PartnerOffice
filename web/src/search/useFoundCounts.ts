import { useEffect, useState } from 'react';
import { getOrderSearchCounts } from '../api/orders';
import { getReturnSearchCounts } from '../api/returns';
import { ordersCacheEpoch } from '../orders/ordersCache';
import { returnsCacheEpoch } from '../returns/returnsCache';
import type { FoundCounts } from './sections';

export const SEARCH_MIN = 2;
/** Переход по ссылке открывает другую вкладку с тем же поиском: ответ уже есть, второй раз не спрашиваем. */
const TTL_MS = 30_000;
const LIMIT = 30;
const cache = new Map<string, { at: number; found: FoundCounts }>();

const remember = (key: string, part: FoundCounts): FoundCounts => {
  const previous = cache.get(key);
  const found = { ...previous?.found, ...part };
  cache.delete(key);
  cache.set(key, { at: previous?.at ?? Date.now(), found });
  if (cache.size > LIMIT) cache.delete(cache.keys().next().value!);
  return found;
};
const read = (key: string): FoundCounts | undefined => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.found;
  cache.delete(key);
  return undefined;
};

/**
 * Где ещё есть то, что ищет партнёр. Запрашивается рядом со списком и его не задерживает: у заказов и возвратов свои
 * запросы, и отказ одного (старый сервер, сервис возвратов недоступен) не прячет ссылки другого.
 * `search` — уже применённый поиск, паузу ввода выдержала страница. Ответ на прежний запрос отменяется.
 */
export function useFoundCounts(partnerId: number, search: string, withReturns: boolean): FoundCounts {
  const active = search.length >= SEARCH_MIN;
  // Выход из кабинета меняет эпохи кэшей списков: прежние ответы становятся недоступны.
  const key = active ? [ordersCacheEpoch(), returnsCacheEpoch(), partnerId, withReturns, search].join('|') : '';
  const [state, setState] = useState<{ key: string; found: FoundCounts }>({ key: '', found: {} });
  useEffect(() => {
    if (!key) return;
    const known = read(key) ?? {};
    setState({ key, found: known });
    const controller = new AbortController();
    const add = (part: FoundCounts) => {
      if (!controller.signal.aborted) setState({ key, found: remember(key, part) });
    };
    if (!known.orders) getOrderSearchCounts(search, controller.signal).then(orders => orders && add({ orders })).catch(() => {});
    if (withReturns && !known.returns) getReturnSearchCounts(search, controller.signal).then(result => result?.counts && add({ returns: result.counts })).catch(() => {});
    return () => controller.abort();
  }, [key, search, withReturns]);
  return state.key === key ? state.found : {};
}
