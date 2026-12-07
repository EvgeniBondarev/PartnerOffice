import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isOverdue, orderDate, shipDeadlineLabel, shipStage, shipStageEnd } from '../lib/format';
import { clearOrdersCache } from '../orders/ordersCache';
import { clearShipTariffCache, describeTariffStep, stageAmounts } from '../orders/ShipDeadline';
import { json, order, ordersApi, PARTNER_FULL, renderApp } from './helpers';

const hm = (date: Date) => date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

describe('Срок отгрузки Ozon', () => {
  it('даты Ozon приходят в UTC без зоны: добавляем Z, у других маркетплейсов не трогаем', () => {
    expect(orderDate('2026-12-07T09:00:00', 'OZON')).toBe('2026-12-07T09:00:00Z');
    expect(orderDate('2026-12-07T09:00:00Z', 'OZON')).toBe('2026-12-07T09:00:00Z');
    expect(orderDate('2026-12-07T12:00:00+03:00', 'OZON')).toBe('2026-12-07T12:00:00+03:00');
    expect(orderDate('2026-12-07T09:00:00', 'YANDEX')).toBe('2026-12-07T09:00:00');
    expect(orderDate(null, 'OZON')).toBeNull();
  });

  it('59629388-0406-1: срок 09:00 UTC (12:00 МСК), в 09:56 МСК (06:56 UTC) ещё не просрочен', () => {
    const deadline = orderDate('2026-12-07T09:00:00', 'OZON');
    const now = new Date(Date.UTC(2026, 11, 7, 6, 56));
    expect(isOverdue(deadline, 'Ожидает упаковки', now)).toBe(false);
    expect(shipStage(deadline, now)).toBe(0);
    expect(shipDeadlineLabel(deadline, now)).toBe(`сегодня до ${hm(new Date(Date.UTC(2026, 11, 7, 9)))}`);
  });

  it('ступени тарифа идут по суткам после срока, последняя — «ещё позже»', () => {
    const deadline = '2026-12-07T09:00:00Z';
    const at = (h: number) => new Date(Date.UTC(2026, 11, 7, 9) + h * 3600_000);
    expect(shipStage(deadline, at(-1))).toBe(0);
    expect(shipStage(deadline, at(0))).toBe(1);
    expect(shipStage(deadline, at(23))).toBe(1);
    expect(shipStage(deadline, at(24))).toBe(2);
    expect(shipStage(deadline, at(48))).toBe(3);
    expect(shipStage(deadline, at(500))).toBe(3);
    expect(shipStageEnd(deadline, 1)?.toISOString()).toBe('2026-12-08T09:00:00.000Z');
    expect(shipStageEnd(deadline, 3)).toBeNull();
  });

  it('подпись ступени: скидка, без скидки, штраф', () => {
    const describe = (step: Parameters<typeof describeTariffStep>[0]) => describeTariffStep(step)?.replace(/\u00a0/g, ' ') ?? null;
    expect(describe({ type: 'discount', rate: 5, charge: 558, currency: 'RUB' })).toBe('Скидка 558 ₽');
    expect(describe({ type: 'surcharge', rate: 3, charge: 140, currency: 'RUB' })).toBe('Штраф 140 ₽');
    expect(describe({ type: '', rate: 0, charge: 0, currency: 'RUB' })).toBe('Без скидки');
    expect(describe(null)).toBeNull();
  });
});

describe('Штрафы ступеней', () => {
  const text = (amounts: ReturnType<typeof stageAmounts>) => amounts.map((amount) => amount?.text.replace(/\u00a0/g, ' ') ?? null);

  it('59629388-0406-1 на 13 962 ₽: скидка из Ozon, штрафы 140 ₽ и 279 ₽ по ставкам 1 % и 2 %', () => {
    const tariff = {
      shipmentDate: '2026-12-07T09:00:00Z',
      current: { type: 'discount', rate: 0, charge: 558, currency: 'RUB' },
      next: { type: 'no_discount', rate: 0, charge: null, currency: 'RUB' },
      nextStartsAt: '2026-12-07T09:00:01Z',
      postingPrice: 13962,
      postingCurrency: 'RUB'
    };
    const amounts = stageAmounts(tariff, 0, 13962, 'RUB');
    expect(text(amounts)).toEqual(['Скидка 558 ₽', 'Без скидки', 'Штраф 140 ₽', 'Штраф 279 ₽']);
    expect(amounts.map((amount) => amount?.estimated)).toEqual([false, false, true, true]);
  });

  it('сумма из Ozon важнее оценки, без цены штрафов нет', () => {
    const tariff = {
      shipmentDate: null,
      current: { type: 'surcharge', rate: 0, charge: 150, currency: 'RUB' },
      next: { type: 'surcharge', rate: 0, charge: 300, currency: 'RUB' },
      nextStartsAt: '2026-12-09T09:00:00Z'
    };
    expect(text(stageAmounts(tariff, 2, 13962))).toEqual([null, 'Без скидки', 'Штраф 150 ₽', 'Штраф 300 ₽']);
    expect(text(stageAmounts(null, 0, null))).toEqual([null, 'Без скидки', null, null]);
  });
});

describe('Срок отгрузки в списке заказов', () => {
  beforeEach(() => { clearOrdersCache(); clearShipTariffCache(); });
  afterEach(() => { cleanup(); clearOrdersCache(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('показывает срок и шкалу, по наведению грузит тариф из Ozon один раз', async () => {
    const tariff = vi.fn(() => json({
      shipmentDate: '2099-10-12T11:00:00Z',
      current: { type: 'discount', rate: 5, charge: 558, currency: 'RUB' },
      next: { type: '', rate: 0, charge: 0, currency: 'RUB' },
      nextStartsAt: '2099-10-12T11:00:00Z'
    }));
    ordersApi(PARTNER_FULL, [order(1, { shippingDate: '2099-10-12T11:00:00', ozonStatus: 'Ожидает упаковки' })], {
      '/partner-api/orders/1/ozon/tariff': tariff
    });
    renderApp('/orders');

    const r = await screen.findByRole('row', { name: /Заказ 0123-0001-1/ });
    const trigger = within(r).getByRole('img', { name: /Срок отгрузки: до 12 октября 2099/ });
    expect(within(r).queryByText('Просрочено')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.hover(trigger);
    const tip = await screen.findByRole('tooltip');
    expect(within(tip).getByText('При отгрузке заказа')).toBeInTheDocument();
    expect(await within(tip).findByText('Скидка 558 ₽')).toBeInTheDocument();
    expect(within(tip).getByText('Без скидки')).toBeInTheDocument();
    expect(within(tip).getByText('Ещё позже')).toBeInTheDocument();

    await user.unhover(trigger);
    await user.hover(trigger);
    expect(tariff).toHaveBeenCalledTimes(1);
  });

  it('у отгруженных заказов срока и шкалы нет', async () => {
    ordersApi(PARTNER_FULL, [order(1, { ozonStatus: 'Доставляется' })]);
    renderApp('/orders');
    const r = await screen.findByRole('row', { name: /Заказ 0123-0001-1/ });
    expect(within(r).queryByRole('img', { name: /Срок отгрузки/ })).not.toBeInTheDocument();
  });
});
