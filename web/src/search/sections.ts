import type { OrderGroup, OrderSearchCounts } from '../api/orders';
import type { ReturnSearchBucket, ReturnSearchCounts } from '../api/returns';
import type { ReturnsSection } from '../returns/useReturnsQuery';

export type SearchPlace = `orders:${OrderGroup}` | `returns:${ReturnSearchBucket}`;
/** Ответы двух сервисов. undefined — ещё не ответил, недоступен или нет права: его ссылок просто нет. */
export interface FoundCounts { orders?: OrderSearchCounts; returns?: ReturnSearchCounts['counts'] }

type Place = { id: SearchPlace; label: string; path: string; params?: Record<string, string> };
/** Порядок и названия как у вкладок. Списанное и архив — те же вкладки с фильтром: без него их строк не видно. */
const PLACES: Place[] = [
  { id: 'orders:work', label: 'Заказы · В работе', path: '/orders' },
  { id: 'orders:sent', label: 'Заказы · Отправлено', path: '/orders/sent' },
  { id: 'orders:ready', label: 'Заказы · Готовые', path: '/orders/ready' },
  { id: 'returns:transit', label: 'Возвраты · В пути', path: '/returns/transit' },
  { id: 'returns:waiting', label: 'Возвраты · Ждёт получения', path: '/returns/waiting' },
  { id: 'returns:received', label: 'Возвраты · Получено', path: '/returns/received' },
  { id: 'returns:shelf', label: 'Возвраты · Полка', path: '/returns/shelf' },
  { id: 'returns:shelf_written_off', label: 'Полка · Списанные', path: '/returns/shelf', params: { stock: 'written_off' } },
  { id: 'returns:supplier', label: 'Возврат поставщику', path: '/returns/supplier' },
  { id: 'returns:supplier_archived', label: 'Возврат поставщику · Архив', path: '/returns/supplier', params: { archived: 'true' } },
  { id: 'returns:us', label: 'Возврат на склад', path: '/returns/warehouse' },
  { id: 'returns:us_archived', label: 'Возврат на склад · Архив', path: '/returns/warehouse', params: { archived: 'true' } },
  { id: 'returns:defect', label: 'Возвраты · Брак', path: '/returns/defect' }
];

export interface FoundLink { id: SearchPlace; label: string; count: number; to: string }

const countOf = (found: FoundCounts, id: SearchPlace): number => {
  const [service, key] = id.split(':');
  const counts = (service === 'orders' ? found.orders : found.returns) as Record<string, number> | undefined;
  return counts?.[key] ?? 0;
};

/**
 * Куда ведут ссылки поиска: `elsewhere` — другие вкладки, где что-то нашлось; `here` — открытая вкладка без фильтров,
 * если фильтры скрывают часть найденного. `shown` — что открытый список показывает сам (без учёта остальных фильтров).
 */
export function foundLinks(found: FoundCounts, search: string, shown: SearchPlace[], total: number, filtered: boolean): { elsewhere: FoundLink[]; here: FoundLink | null } {
  const links = PLACES.map(({ id, label, path, params }) => ({ id, label, count: countOf(found, id), to: `${path}?${new URLSearchParams({ ...params, search })}` }))
    .filter(link => link.count > 0);
  // Ссылка снимает фильтры, поэтому ведёт на саму вкладку и обещает только её строки, без списанных и архива.
  const own = links.find(link => link.id === shown[0]);
  return { elsewhere: links.filter(link => !shown.includes(link.id)), here: filtered && own && own.count > total ? own : null };
}

/** Что показывает вкладка возвратов с её фильтрами «Состояние» и «Архив»; первой идёт сама вкладка. */
export function shownReturns(section: ReturnsSection, filters: { stock?: string; archived?: string }): SearchPlace[] {
  if (section === 'shelf') {
    const stock = (filters.stock ?? '').split(',').filter(Boolean);
    const onShelf = stock.length === 0 || stock.some(value => value !== 'written_off');
    return [...(onShelf ? ['returns:shelf' as const] : []), ...(stock.includes('written_off') ? ['returns:shelf_written_off' as const] : [])];
  }
  if (section === 'supplier') return filters.archived ? ['returns:supplier', 'returns:supplier_archived'] : ['returns:supplier'];
  if (section === 'warehouse') return filters.archived ? ['returns:us', 'returns:us_archived'] : ['returns:us'];
  return [`returns:${section}`];
}
