import { useCallback, useEffect, useState } from 'react';
import { getShipTariff, type OrderListItem, type ShipTariff, type ShipTariffScheduleStep, type ShipTariffStep } from '../api/orders';
import { ApiError } from '../api/client';
import { awaitsShipment, formatDateTime, orderDate, parseDate, shipDeadlineLabel } from '../lib/format';
import { Tooltip } from '../ui/Tooltip';

/** Тариф держим недолго: ступень меняется по расписанию Ozon, а строки перерисовываются часто. Сервер тоже кэширует. */
const TTL_MS = 5 * 60 * 1000;
type CacheEntry = { at: number; value: ShipTariff | null; error?: string };
const tariffCache = new Map<number, CacheEntry>();
const inflight = new Map<number, Promise<CacheEntry>>();

/** Строк в списке до сотни: к Ozon через сервер ходим не больше чем по три запроса сразу. */
const MAX_PARALLEL = 3;
let active = 0;
const waiting: Array<() => void> = [];

function limited<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      active += 1;
      task().then(resolve, reject).finally(() => {
        active -= 1;
        waiting.shift()?.();
      });
    };
    if (active < MAX_PARALLEL) run();
    else waiting.push(run);
  });
}

/** Для тестов: сбросить кэш тарифов между прогонами. */
export function clearShipTariffCache() {
  tariffCache.clear();
  inflight.clear();
}

function fetchTariff(orderId: number): Promise<CacheEntry> {
  const pending = inflight.get(orderId);
  if (pending) return pending;
  const promise = limited(() => getShipTariff(orderId))
    .then((value): CacheEntry => ({ at: Date.now(), value }))
    // Ошибку держим коротко: через полминуты при следующем показе попробуем ещё раз.
    .catch((reason: unknown): CacheEntry => ({ at: Date.now() - TTL_MS + 30_000, value: null, error: reason instanceof ApiError ? reason.message : 'Ozon не отдал тариф отгрузки.' }))
    .then((entry) => {
      tariffCache.set(orderId, entry);
      inflight.delete(orderId);
      return entry;
    });
  inflight.set(orderId, promise);
  return promise;
}

function useShipTariff(orderId: number, enabled: boolean) {
  const [state, setState] = useState<CacheEntry | undefined>(() => tariffCache.get(orderId));
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    const cached = tariffCache.get(orderId);
    if (cached && Date.now() - cached.at < TTL_MS) {
      setState(cached);
      return () => undefined;
    }
    let alive = true;
    setLoading(true);
    void fetchTariff(orderId).then((entry) => {
      if (!alive) return;
      setState(entry);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [orderId]);

  // Шкала в строке нужна сразу, а не только по наведению.
  useEffect(() => (enabled ? load() : undefined), [enabled, load]);

  return { tariff: state?.value ?? null, error: state?.error, loading, load };
}

const CURRENCY: Record<string, string> = { RUB: '₽', BYN: 'BYN', KZT: '₸', USD: '$', EUR: '€', CNY: '¥' };

function money(value: number, currency: string | null): string {
  const text = value.toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/[   ]/g, ' ');
  const code = (currency ?? 'RUB').toUpperCase();
  return `${text} ${CURRENCY[code] ?? code}`;
}

type StepKind = 'discount' | 'none' | 'penalty';

/** Тип ступени Ozon: discount — скидка, no_discount — без скидки, commission (наценка) — штраф. */
function stepKind(type: string | null | undefined, charge: number | null | undefined): StepKind | null {
  const text = (type ?? '').trim().toLowerCase();
  if (/no_discount|без скидки/.test(text)) return 'none';
  if (/commission|surcharge|наценк|штраф|penalt/.test(text)) return 'penalty';
  if (/discount|скидк/.test(text)) return charge ? 'discount' : 'none';
  if (!text && (charge === null || charge === undefined)) return null;
  return charge ? (charge < 0 ? 'penalty' : 'discount') : 'none';
}

/** «Скидка 558 ₽», «Без скидки», «Штраф 140 ₽» из ступени тарифа Ozon. */
export function describeTariffStep(step: ShipTariffStep | ShipTariffScheduleStep | null | undefined): string | null {
  if (!step) return null;
  const kind = stepKind(step.type, step.charge);
  if (!kind) return null;
  if (kind === 'none' || !step.charge) return 'Без скидки';
  const amount = money(Math.abs(step.charge), step.currency);
  return kind === 'penalty' ? `Штраф ${amount}` : `Скидка ${amount}`;
}

type StepTone = 'success' | 'neutral' | 'warning' | 'negative';

export interface ScheduleRow {
  /** «до 7 декабря, 12:00» или «Ещё позже» у последней ступени без срока. */
  when: string;
  amount: string | null;
  tone: StepTone;
}

/** Цвета ступеней как в кабинете Ozon: скидка — зелёный, без скидки — серый, первый штраф — оранжевый, дальше — красный. */
function stepTones(steps: ShipTariffScheduleStep[]): StepTone[] {
  let penalties = 0;
  return steps.map((step) => {
    const kind = stepKind(step.type, step.charge);
    if (kind === 'discount') return 'success';
    if (kind === 'penalty') return penalties++ === 0 ? 'warning' : 'negative';
    return 'neutral';
  });
}

/** Срок ступени. У последней Ozon ставит 9999-12-31: срока нет, это «Ещё позже». */
function stepDeadline(step: ShipTariffScheduleStep): Date | null {
  const date = parseDate(step.deadlineAt);
  return date && date.getUTCFullYear() < 9000 ? date : null;
}

/** Расписание из tariffication_steps как есть: срок, тип и сумма каждой ступени — из Ozon. */
export function scheduleRows(steps: ShipTariffScheduleStep[] | null | undefined, now: Date = new Date()): ScheduleRow[] {
  if (!steps?.length) return [];
  const tones = stepTones(steps);
  return steps.map((step, index) => {
    const deadline = stepDeadline(step);
    return {
      when: deadline ? `до ${formatDateTime(deadline.toISOString(), now)}` : 'Ещё позже',
      amount: describeTariffStep(step),
      tone: tones[index]
    };
  });
}

/** Текущая ступень: первая, срок которой ещё не прошёл; все прошли — последняя. */
export function currentStepIndex(steps: ShipTariffScheduleStep[] | null | undefined, now: Date = new Date()): number {
  if (!steps?.length) return -1;
  const index = steps.findIndex((step) => {
    const deadline = stepDeadline(step);
    return !deadline || deadline.getTime() > now.getTime();
  });
  return index < 0 ? steps.length - 1 : index;
}

/** Шкала ступеней Ozon: закрашены пройденные и текущая цветом текущей, как в кабинете Ozon. */
export function ShipStageBar({ count, current, tone }: { count: number; current: number; tone: StepTone }) {
  return (
    <span className="pa-ship-bar" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className={`pa-ship-bar__step${index <= current ? ` pa-ship-bar__step--${tone}` : ''}`} />
      ))}
    </span>
  );
}

function TariffSchedule({ rows, current, tariff, error, loading }: { rows: ScheduleRow[]; current: number; tariff: ShipTariff | null; error?: string; loading: boolean }) {
  // Ozon не отдал расписание: показываем текущую и следующую ступень из tariffication.
  const now = !rows.length && tariff ? describeTariffStep(tariff.current) : null;
  const next = !rows.length && tariff?.nextStartsAt ? describeTariffStep(tariff.next) : null;
  return (
    <span className="pa-ship-tariff">
      <span className="pa-ship-tariff__title">При отгрузке заказа</span>
      {rows.map((row, index) => (
        <span key={index} className={`pa-ship-tariff__row${index === current ? ' pa-ship-tariff__row--current' : ''}`}>
          <span className={`pa-ship-tariff__dot pa-ship-tariff__dot--${row.tone}`} />
          <span>
            <span className="pa-ship-tariff__when">{row.when}</span>
            {row.amount && <span className="pa-ship-tariff__amount">{row.amount}</span>}
          </span>
        </span>
      ))}
      {now && <span className="pa-ship-tariff__amount">Сейчас: {now}</span>}
      {next && <span className="pa-ship-tariff__amount">С {formatDateTime(tariff!.nextStartsAt)}: {next}</span>}
      {loading && !tariff && <span className="pa-ship-tariff__note">Загружаем тариф из Ozon…</span>}
      {error && <span className="pa-ship-tariff__note">{error}</span>}
    </span>
  );
}

/**
 * Срок отгрузки заказа Ozon: «сегодня до 12:00» и шкала ступеней тарифа.
 * Ступени, их сроки и суммы — из Ozon (tariffication_steps) через сервер; ничего не рассчитывается.
 */
export function ShipDeadline({ order, now = new Date() }: { order: OrderListItem; now?: Date }) {
  const deadline = orderDate(order.shippingDate, order.marketplace);
  const isOzon = order.marketplace?.toUpperCase() === 'OZON';
  const visible = !!deadline && isOzon && awaitsShipment(order.ozonStatus);
  const { tariff, error, loading, load } = useShipTariff(order.id, visible);
  if (!visible) return null;

  const deadlineDate = parseDate(deadline);
  const overdue = !!deadlineDate && deadlineDate.getTime() <= now.getTime();
  const label = overdue ? 'Просрочено' : shipDeadlineLabel(deadline, now);
  const rows = scheduleRows(tariff?.steps, now);
  const current = currentStepIndex(tariff?.steps, now);
  const currentRow = rows[current];
  return (
    <div className="pa-ship-deadline" onClick={(event) => event.stopPropagation()}>
      <Tooltip
        text={`Срок отгрузки: ${label}${currentRow?.amount ? `. Сейчас: ${currentRow.amount}` : ''}. Ступени тарифа отгрузки`}
        content={<TariffSchedule rows={rows} current={current} tariff={tariff} error={error} loading={loading} />}
        onOpen={() => { load(); }}
        width={260}
      >
        <span className={`pa-sub pa-ship-deadline__label${overdue ? ' pa-tone pa-tone--negative' : ''}`}>{label}</span>
        {currentRow && <ShipStageBar count={rows.length} current={current} tone={currentRow.tone} />}
      </Tooltip>
    </div>
  );
}
