import { request, requestFile } from './client';

/**
 * Начисления партнёру за заказы, которые Ozon принял («Отгружен комиссионеру»).
 * Контракт: Studio2 `partner-api/accruals` (Swagger-документ `partner`). Только чтение своих начислений.
 * Период — дни начисления по Москве [from; to] включительно, «yyyy-MM-dd»; без периода — текущий месяц.
 */

const ROOT = '/partner-api/accruals';

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface AccrualAmount {
  amount: number;
  count: number;
}

/** Формула выплаты: до нижнего порога — процент от цены, до верхнего — фикс, дороже — второй фикс. */
export interface AccrualFormula {
  /** Проценты: 5 = 5 %. */
  percent: number;
  lowThreshold: number;
  midThreshold: number;
  midFixed: number;
  highFixed: number;
  /** «5 % до 5 000 ₽ · 250 ₽ до 20 000 ₽ · 500 ₽ дороже». */
  description: string;
}

export interface AccrualDay {
  date: string;
  count: number;
  amount: number;
}

export interface AccrualSummary {
  /** Идут ли новые начисления. Выключено — история видна, новых строк нет. */
  enabled: boolean;
  formula: AccrualFormula;
  from: string;
  to: string;
  /** За выбранный период. */
  period: AccrualAmount;
  yesterday: AccrualAmount;
  /** С первого числа текущего месяца. */
  month: AccrualAmount;
  total: AccrualAmount;
  /** Итоги по дням периода, новые сверху. */
  days: AccrualDay[];
}

/** Строка детализации: заказ, за который начислена выплата. */
export interface AccrualItem {
  id: number;
  orderId: number;
  /** День начисления, «yyyy-MM-dd» (Москва). */
  accrualDate: string;
  /** Когда Ozon принял заказ, UTC. */
  shippedAtUtc: string;
  shipmentNumber: string | null;
  imageUrl: string | null;
  productName: string | null;
  article: string | null;
  brand: string | null;
  /** Кабинет маркетплейса. */
  client: string | null;
  ozonStatus: string | null;
  ozonStatusColor: string | null;
  warehouse: string | null;
  supplier: string | null;
  quantity: number | null;
  price: number;
  amount: number;
  /** «5.00% от 351.00 ₽ = 17.55 ₽ (заказ до 5000.00 ₽)». */
  explanation: string;
  recalculated: boolean;
}

export interface AccrualPage {
  items: AccrualItem[];
  /** Строк в периоде с учётом поиска. */
  total: number;
  page: number;
  pageSize: number;
  /** Сумма по всем строкам периода с учётом поиска, а не по странице. */
  amount: number;
  from: string;
  to: string;
}

export interface AccrualPeriod {
  from?: string;
  to?: string;
}

/**
 * Фильтры по названиям, как их видит партнёр. Сервер принимает повторяющиеся параметры (status=…&status=…):
 * в названиях клиентов и поставщиков бывают запятые, поэтому не список через запятую.
 */
export interface AccrualSelection {
  search?: string;
  statuses?: string[];
  clients?: string[];
  warehouses?: string[];
  suppliers?: string[];
}

export interface AccrualQuery extends AccrualPeriod, AccrualSelection {
  page?: number;
  pageSize?: number;
}

export interface AccrualFilterValue {
  name: string;
  /** Сколько начислений за период с этим значением. */
  count: number;
}

/** Значения для фильтров за период. Статус — текущий статус Ozon заказа, остальное — снимок начисления. */
export interface AccrualFilterOptions {
  statuses: AccrualFilterValue[];
  clients: AccrualFilterValue[];
  warehouses: AccrualFilterValue[];
  suppliers: AccrualFilterValue[];
}

type QueryValue = string | number | string[] | undefined;

function query(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const item of value) if (item) search.append(key, item);
      continue;
    }
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

const selection = (s: AccrualSelection): Record<string, QueryValue> => ({
  search: s.search?.trim(),
  status: s.statuses,
  client: s.clients,
  warehouse: s.warehouses,
  supplier: s.suppliers
});

export function getAccrualSummary(period: AccrualPeriod = {}, signal?: AbortSignal): Promise<AccrualSummary> {
  return request<AccrualSummary>(`${ROOT}/summary${query({ from: period.from, to: period.to })}`, { signal });
}

export function listAccruals(params: AccrualQuery = {}, signal?: AbortSignal): Promise<AccrualPage> {
  const { from, to, page, pageSize } = params;
  return request<AccrualPage>(`${ROOT}${query({ from, to, ...selection(params), page, pageSize })}`, { signal });
}

export function getAccrualFilters(period: AccrualPeriod = {}, signal?: AbortSignal): Promise<AccrualFilterOptions> {
  return request<AccrualFilterOptions>(`${ROOT}/filters${query({ from: period.from, to: period.to })}`, { signal });
}

/** Имя из Content-Disposition (filename* в UTF-8 важнее простого filename). */
export function fileNameFrom(headers: Headers, fallback: string): string {
  const header = headers.get('Content-Disposition') ?? '';
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf) {
    try {
      return decodeURIComponent(utf[1].trim());
    } catch {
      // кривое кодирование — пробуем обычное имя
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : fallback;
}

/** Excel начислений за период: листы «Начисления» и «По дням», с теми же поиском и фильтрами, что список. */
export async function downloadAccrualsExcel(params: AccrualPeriod & AccrualSelection = {}, signal?: AbortSignal): Promise<{ blob: Blob; fileName: string }> {
  const { blob, headers } = await requestFile(`${ROOT}/excel${query({ from: params.from, to: params.to, ...selection(params) })}`, {
    signal,
    headers: { Accept: `${XLSX_TYPE}, application/json` }
  });
  return { blob, fileName: fileNameFrom(headers, 'Начисления.xlsx') };
}
