const NBSP = ' ';

/** Сумма: неразрывный пробел в тысячах, запятая, знак ₽ (правило брендбука). */
export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  const text = value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // toLocaleString отдаёт узкий неразрывный пробел: приводим к обычному неразрывному, чтобы число не переносилось.
  return `${text.replace(/[   ]/g, NBSP)}${NBSP}₽`;
}

export function formatQuantity(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${value}${NBSP}шт.`;
}

/** Даты от сервера приходят без часового пояса (местное время склада): разбираем как местные. */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** «13 октября, 18:00». Год добавляем, если он не текущий. */
export function formatDateTime(value: string | null | undefined, now: Date = new Date()): string {
  const date = parseDate(value);
  if (!date) return '—';
  const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}

/** «12.10.2026, 08:23»: короткая запись для подстрочников таблицы, где «12 октября, 08:23» не помещается. */
export function formatDateTimeShort(value: string | null | undefined): string {
  const date = parseDate(value);
  if (!date) return '—';
  return `${date.toLocaleDateString('ru-RU')}, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Время выгрузки сервис возвратов отдаёт по UTC без зоны («2026-11-03T11:55:00»): показываем по местному времени. */
export function formatUtcDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return formatDateTimeShort(/(Z|[+-]\d\d:?\d\d)$/i.test(value) ? value : `${value.replace(' ', 'T')}Z`);
}

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value);
  return date ? date.toLocaleDateString('ru-RU') : '—';
}

/** Дата в виде yyyy-MM-dd по местному времени: так её ждёт API партнёра. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function fromIsoDate(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 ? date : null;
}

/** «12.04.2026 – 12.10.2026» для поля периода. Одна граница даёт «с …» или «по …». */
export function formatRange(from: string | null | undefined, to: string | null | undefined): string {
  const a = fromIsoDate(from);
  const b = fromIsoDate(to);
  const f = (d: Date) => d.toLocaleDateString('ru-RU');
  if (a && b) return `${f(a)} – ${f(b)}`;
  if (a) return `с ${f(a)}`;
  if (b) return `по ${f(b)}`;
  return '';
}

/**
 * Даты заказов Ozon (принят, отгрузить до) Studio2 хранит в UTC, как их отдаёт Ozon API, и сервер
 * отдаёт их без зоны. Без поправки «до 12:00 МСК» показывается как «09:00» и просрочка наступает на 3 часа раньше.
 * Даты других маркетплейсов оставляем местными.
 */
export function orderDate(value: string | null | undefined, marketplace: string | null | undefined): string | null {
  if (!value) return null;
  if (marketplace?.trim().toUpperCase() !== 'OZON' || /(Z|[+-]\d\d:?\d\d)$/i.test(value)) return value;
  return `${value.replace(' ', 'T')}Z`;
}

/** Статусы Ozon, в которых заказ ещё не собран и не отгружен: по ним считается просрочка. */
const NOT_SHIPPED = ['ожидает сборки', 'ожидает упаковки', 'ожидает отгрузки', 'ожидает комплектации', 'ожидает регистрации'];

/** Заказ ещё ждёт отгрузки в Ozon: для него показываем срок и тариф отгрузки. */
export function awaitsShipment(ozonStatus: string | null | undefined): boolean {
  return !!ozonStatus && NOT_SHIPPED.includes(ozonStatus.trim().toLowerCase());
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Ступеней тарифа отгрузки у Ozon четыре: до срока, сутки после, двое суток после и «ещё позже». */
export const SHIP_STAGES = 4;

/** Текущая ступень тарифа: 0 — до срока отгрузки, дальше по суткам после срока, не больше 3. */
export function shipStage(deadline: string | null | undefined, now: Date = new Date()): number {
  const date = parseDate(deadline);
  if (!date || now.getTime() < date.getTime()) return 0;
  return Math.min(SHIP_STAGES - 1, 1 + Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}

/** Граница ступени: срок отгрузки плюс столько суток. Последняя ступень границы не имеет. */
export function shipStageEnd(deadline: string | null | undefined, stage: number): Date | null {
  const date = parseDate(deadline);
  if (!date || stage >= SHIP_STAGES - 1) return null;
  return new Date(date.getTime() + stage * DAY_MS);
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** «сегодня до 12:00», «завтра до 12:00» или «до 9 декабря, 12:00», как в кабинете Ozon. */
export function shipDeadlineLabel(deadline: string | Date | null | undefined, now: Date = new Date()): string {
  const date = deadline instanceof Date ? deadline : parseDate(deadline);
  if (!date) return '—';
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (sameDay(date, now)) return `сегодня до ${time}`;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (sameDay(date, tomorrow)) return `завтра до ${time}`;
  return `до ${formatDateTime(date.toISOString(), now)}`;
}

export function isOverdue(shippingDate: string | null | undefined, ozonStatus: string | null | undefined, now: Date = new Date()): boolean {
  const date = parseDate(shippingDate);
  if (!date || !ozonStatus) return false;
  return date.getTime() < now.getTime() && awaitsShipment(ozonStatus);
}

export type Tone = 'negative' | 'success' | 'warning' | 'neutral';
export type StatusBadgeKind = 'primary negative' | 'primary success' | 'secondary warning' | 'secondary neutral';

/**
 * Цвет статуса Studio2 по группам: отгружен и доставлен — зелёный, отмена и утеря — красный,
 * принят и заказан (заказ в работе) — жёлтый, остальное — нейтральный. Всегда вместе с текстом.
 */
export function orderStatusTone(status: string | null | undefined): Tone {
  const text = (status ?? '').trim().toLowerCase();
  if (/отмен|утерян/.test(text)) return 'negative';
  if (/отгружен|доставлен/.test(text)) return 'success';
  if (/принят|заказан|на возврат/.test(text)) return 'warning';
  return 'neutral';
}

/** Семантический бейдж статуса Studio2. */
export function orderStatusBadgeKind(status: string | null | undefined): StatusBadgeKind {
  switch (orderStatusTone(status)) {
    case 'negative': return 'primary negative';
    case 'success': return 'primary success';
    case 'warning': return 'secondary warning';
    default: return 'secondary neutral';
  }
}
