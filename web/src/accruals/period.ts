import { fromIsoDate, toIsoDate } from '../lib/format';

/**
 * Период раздела «Начисления» в адресе: ?from=yyyy-MM-dd&to=yyyy-MM-dd&search=…
 * Без периода — текущий месяц (так же считает сервер). Быстрые периоды — вкладки над таблицей.
 */
export interface AccrualFilters {
  from: string;
  to: string;
  search: string;
}

export type PresetKey = 'yesterday' | 'week' | 'month' | 'prevMonth';

export interface Preset {
  key: PresetKey;
  label: string;
  range: (today: Date) => [Date, Date];
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const PRESETS: Preset[] = [
  { key: 'yesterday', label: 'Вчера', range: (t) => [addDays(t, -1), addDays(t, -1)] },
  { key: 'week', label: '7 дней', range: (t) => [addDays(t, -6), t] },
  { key: 'month', label: 'Этот месяц', range: (t) => [new Date(t.getFullYear(), t.getMonth(), 1), t] },
  { key: 'prevMonth', label: 'Прошлый месяц', range: (t) => [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)] }
];

export function presetRange(key: PresetKey, today: Date = new Date()): { from: string; to: string } {
  const preset = PRESETS.find((item) => item.key === key) ?? PRESETS[2];
  const [from, to] = preset.range(today);
  return { from: toIsoDate(from), to: toIsoDate(to) };
}

/** Какой быстрый период совпадает с выбранным; ручной период из календаря — ни один. */
export function activePreset(filters: Pick<AccrualFilters, 'from' | 'to'>, today: Date = new Date()): PresetKey | null {
  return PRESETS.find((item) => {
    const range = presetRange(item.key, today);
    return range.from === filters.from && range.to === filters.to;
  })?.key ?? null;
}

/** Из адреса: битая дата заменяется текущим месяцем, одна граница дополняется второй. */
export function readAccrualFilters(params: URLSearchParams, today: Date = new Date()): AccrualFilters {
  const month = presetRange('month', today);
  const from = fromIsoDate(params.get('from')) ? params.get('from')! : '';
  const to = fromIsoDate(params.get('to')) ? params.get('to')! : '';
  const search = (params.get('search') ?? '').trim().slice(0, 100);
  if (!from && !to) return { ...month, search };
  return { from: from || to, to: to || from, search };
}

/** В адрес: текущий месяц не пишем, чтобы ссылка на раздел оставалась короткой. */
export function writeAccrualParams(filters: AccrualFilters, today: Date = new Date()): URLSearchParams {
  const params = new URLSearchParams();
  if (activePreset(filters, today) !== 'month') {
    params.set('from', filters.from);
    params.set('to', filters.to);
  }
  if (filters.search.trim()) params.set('search', filters.search.trim());
  return params;
}
