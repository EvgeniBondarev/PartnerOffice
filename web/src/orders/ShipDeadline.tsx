import { useCallback, useState } from 'react';
import { getShipTariff, type OrderListItem, type ShipTariff, type ShipTariffStep } from '../api/orders';
import { ApiError } from '../api/client';
import { SHIP_STAGES, awaitsShipment, formatDateTime, orderDate, shipDeadlineLabel, shipStage, shipStageEnd } from '../lib/format';
import { Tooltip } from '../ui/Tooltip';

/** Тариф держим недолго: ступень меняется раз в сутки, а на строку наводят часто. Сервер тоже кэширует. */
const TTL_MS = 5 * 60 * 1000;
const tariffCache = new Map<number, { at: number; value: ShipTariff | null; error?: string }>();

/** Для тестов: сбросить кэш тарифов между прогонами. */
export function clearShipTariffCache() {
  tariffCache.clear();
}

type StageTone = 'success' | 'neutral' | 'warning' | 'negative';

/** Цвет ступени как в кабинете Ozon: скидка — зелёный, без скидки — серый, наценка — оранжевый, дальше — красный. */
const STAGE_TONES: StageTone[] = ['success', 'neutral', 'warning', 'negative'];

const CURRENCY: Record<string, string> = { RUB: '₽', BYN: 'BYN', KZT: '₸', USD: '$', EUR: '€', CNY: '¥' };

function money(value: number, currency: string | null): string {
  const text = value.toLocaleString('ru-RU', { maximumFractionDigits: 2 }).replace(/[   ]/g, ' ');
  const code = (currency ?? 'RUB').toUpperCase();
  return `${text} ${CURRENCY[code] ?? code}`;
}

/** «Скидка 558 ₽», «Без скидки», «Штраф 140 ₽» из ступени тарифа Ozon. */
export function describeTariffStep(step: ShipTariffStep | null | undefined): string | null {
  if (!step) return null;
  const type = (step.type ?? '').toLowerCase();
  const charge = step.charge ?? 0;
  if (!charge) return type || step.rate !== null ? 'Без скидки' : null;
  const amount = money(Math.abs(charge), step.currency);
  if (/surcharge|наценк|штраф|penalt/.test(type)) return `Штраф ${amount}`;
  if (/discount|скидк/.test(type)) return `Скидка ${amount}`;
  return charge < 0 ? `Штраф ${amount}` : `Скидка ${amount}`;
}

/** Суммы ступеней из ответа Ozon: он отдаёт текущую и следующую, остальные остаются без суммы. */
function stageAmounts(tariff: ShipTariff | null, stage: number): Array<string | null> {
  const amounts: Array<string | null> = Array.from({ length: SHIP_STAGES }, () => null);
  if (!tariff) return amounts;
  amounts[stage] = describeTariffStep(tariff.current);
  if (stage + 1 < SHIP_STAGES) amounts[stage + 1] = describeTariffStep(tariff.next);
  return amounts;
}

function useShipTariff(orderId: number) {
  const [state, setState] = useState(() => tariffCache.get(orderId));
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    const cached = tariffCache.get(orderId);
    if (cached && Date.now() - cached.at < TTL_MS) {
      setState(cached);
      return;
    }
    setLoading(true);
    getShipTariff(orderId)
      .then((value) => {
        const entry = { at: Date.now(), value };
        tariffCache.set(orderId, entry);
        setState(entry);
      })
      .catch((reason: unknown) => {
        // Ошибку не кэшируем надолго: при следующем наведении попробуем ещё раз.
        setState({ at: 0, value: null, error: reason instanceof ApiError ? reason.message : 'Ozon не отдал тариф отгрузки.' });
      })
      .finally(() => setLoading(false));
  }, [orderId]);

  return { tariff: state?.value ?? null, error: state?.error, loading, load };
}

/** Шкала из четырёх отрезков: закрашены пройденные ступени цветом текущей, как в кабинете Ozon. */
export function ShipStageBar({ stage }: { stage: number }) {
  const tone = STAGE_TONES[stage];
  return (
    <span className="pa-ship-bar" aria-hidden="true">
      {Array.from({ length: SHIP_STAGES }, (_, index) => (
        <span key={index} className={`pa-ship-bar__step${index <= stage ? ` pa-ship-bar__step--${tone}` : ''}`} />
      ))}
    </span>
  );
}

function TariffSchedule({ deadline, stage, tariff, error, loading }: { deadline: string; stage: number; tariff: ShipTariff | null; error?: string; loading: boolean }) {
  const amounts = stageAmounts(tariff, stage);
  return (
    <span className="pa-ship-tariff">
      <span className="pa-ship-tariff__title">При отгрузке заказа</span>
      {Array.from({ length: SHIP_STAGES }, (_, index) => {
        const end = shipStageEnd(deadline, index);
        return (
          <span key={index} className={`pa-ship-tariff__row${index === stage ? ' pa-ship-tariff__row--current' : ''}`}>
            <span className={`pa-ship-tariff__dot pa-ship-tariff__dot--${STAGE_TONES[index]}`} />
            <span>
              <span className="pa-ship-tariff__when">{end ? `до ${formatDateTime(end.toISOString())}` : 'Ещё позже'}</span>
              {amounts[index] && <span className="pa-ship-tariff__amount">{amounts[index]}</span>}
            </span>
          </span>
        );
      })}
      {loading && !tariff && <span className="pa-ship-tariff__note">Загружаем тариф из Ozon…</span>}
      {error && <span className="pa-ship-tariff__note">{error}</span>}
    </span>
  );
}

/**
 * Срок отгрузки заказа Ozon: «сегодня до 12:00» и шкала ступеней тарифа.
 * По наведению или фокусу — расписание ступеней, суммы скидки и штрафа берутся из Ozon через сервер.
 */
export function ShipDeadline({ order, now = new Date() }: { order: OrderListItem; now?: Date }) {
  const deadline = orderDate(order.shippingDate, order.marketplace);
  const { tariff, error, loading, load } = useShipTariff(order.id);
  const isOzon = order.marketplace?.toUpperCase() === 'OZON';
  if (!deadline || !isOzon || !awaitsShipment(order.ozonStatus)) return null;

  const stage = shipStage(deadline, now);
  const overdue = stage > 0;
  const label = overdue ? 'Просрочено' : shipDeadlineLabel(deadline, now);
  return (
    <div className="pa-ship-deadline" onClick={(event) => event.stopPropagation()}>
      <Tooltip
        text={`Срок отгрузки: ${label}. Ступени тарифа отгрузки`}
        content={<TariffSchedule deadline={deadline} stage={stage} tariff={tariff} error={error} loading={loading} />}
        onOpen={load}
        width={260}
      >
        <span className={`pa-sub pa-ship-deadline__label${overdue ? ' pa-tone pa-tone--negative' : ''}`}>
          {label}
        </span>
        <ShipStageBar stage={stage} />
      </Tooltip>
    </div>
  );
}
