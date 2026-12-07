import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShipTariffScheduleStep } from '../api/orders';
import { isOverdue, orderDate, shipDeadlineLabel } from '../lib/format';
import { clearOrdersCache } from '../orders/ordersCache';
import { clearShipTariffCache, currentStepIndex, describeTariffStep, scheduleRows } from '../orders/ShipDeadline';
import { json, order, ordersApi, PARTNER_FULL, renderApp } from './helpers';

const hm = (date: Date) => date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const plain = (text: string | null | undefined) => text?.replace(/ /g, ' ') ?? null;

/** Расписание 59629388-0406-1 (13 962 ₽) в виде tariffication_steps, как его показывает кабинет Ozon. */
const STEPS: ShipTariffScheduleStep[] = [
  { deadlineAt: '2026-12-07T09:00:00Z', type: 'discount', rate: 4, charge: 558, minCharge: null, currency: 'RUB' },
  { deadlineAt: '2026-12-08T09:00:00Z', type: 'no_discount', rate: 0, charge: 0, minCharge: null, currency: 'RUB' },
  { deadlineAt: '2026-12-09T09:00:00Z', type: 'commission', rate: 1, charge: 140, minCharge: 50, currency: 'RUB' },
  // Так Ozon отдаёт последнюю ступень: срок 9999-12-31, то есть «Ещё позже».
  { deadlineAt: '9999-12-31T23:59:59.9999999Z', type: 'commission', rate: 2, charge: 279, minCharge: 100, currency: 'RUB' }
];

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
    expect(shipDeadlineLabel(deadline, now)).toBe(`сегодня до ${hm(new Date(Date.UTC(2026, 11, 7, 9)))}`);
  });

  it('подпись ступени по типу Ozon: discount, no_discount, commission', () => {
    expect(plain(describeTariffStep(STEPS[0]))).toBe('Скидка 558 ₽');
    expect(plain(describeTariffStep(STEPS[1]))).toBe('Без скидки');
    expect(plain(describeTariffStep(STEPS[2]))).toBe('Штраф 140 ₽');
    expect(plain(describeTariffStep({ type: 'no_discount', rate: 0, charge: null, currency: 'RUB' }))).toBe('Без скидки');
    expect(describeTariffStep(null)).toBeNull();
  });

  it('расписание берётся из tariffication_steps как есть: сроки, суммы и цвета', () => {
    const now = new Date(Date.UTC(2026, 11, 7, 6, 56));
    const rows = scheduleRows(STEPS, now);
    expect(rows.map((row) => plain(row.amount))).toEqual(['Скидка 558 ₽', 'Без скидки', 'Штраф 140 ₽', 'Штраф 279 ₽']);
    expect(rows.map((row) => row.tone)).toEqual(['success', 'neutral', 'warning', 'negative']);
    expect(rows[3].when).toBe('Ещё позже');
    expect(rows[1].when).toMatch(/^до 8 декабря, /);
  });

  it('текущая ступень — первая с непрошедшим сроком', () => {
    expect(currentStepIndex(STEPS, new Date(Date.UTC(2026, 11, 7, 6)))).toBe(0);
    expect(currentStepIndex(STEPS, new Date(Date.UTC(2026, 11, 7, 10)))).toBe(1);
    expect(currentStepIndex(STEPS, new Date(Date.UTC(2026, 11, 8, 12)))).toBe(2);
    expect(currentStepIndex(STEPS, new Date(Date.UTC(2026, 11, 20)))).toBe(3);
    expect(currentStepIndex([], new Date())).toBe(-1);
  });
});

describe('Срок отгрузки в списке заказов', () => {
  beforeEach(() => { clearOrdersCache(); clearShipTariffCache(); });
  afterEach(() => { cleanup(); clearOrdersCache(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z');

  it('шкала и расписание из Ozon: суммы всех ступеней, тариф загружается один раз', async () => {
    const tariff = vi.fn(() => json({
      shipmentDate: future(1),
      current: { type: 'discount', rate: 4, charge: 558, currency: 'RUB' },
      next: { type: 'no_discount', rate: 0, charge: null, currency: 'RUB' },
      nextStartsAt: future(1),
      steps: [
        { ...STEPS[0], deadlineAt: future(1) },
        { ...STEPS[1], deadlineAt: future(2) },
        { ...STEPS[2], deadlineAt: future(3) },
        STEPS[3]
      ]
    }));
    ordersApi(PARTNER_FULL, [order(1, { shippingDate: future(1).replace('Z', ''), ozonStatus: 'Ожидает упаковки' })], {
      '/partner-api/orders/1/ozon/tariff': tariff
    });
    renderApp('/orders');

    const r = await screen.findByRole('row', { name: /Заказ 0123-0001-1/ });
    const trigger = await within(r).findByRole('img', { name: /Срок отгрузки: .*Сейчас: Скидка 558/ });
    expect(within(r).queryByText('Просрочено')).not.toBeInTheDocument();
    expect(r.querySelectorAll('.pa-ship-bar__step')).toHaveLength(4);
    expect(r.querySelectorAll('.pa-ship-bar__step--success')).toHaveLength(1);

    const user = userEvent.setup();
    await user.hover(trigger);
    const tip = await screen.findByRole('tooltip');
    expect(within(tip).getByText('При отгрузке заказа')).toBeInTheDocument();
    expect(within(tip).getByText('Скидка 558 ₽')).toBeInTheDocument();
    expect(within(tip).getByText('Без скидки')).toBeInTheDocument();
    expect(within(tip).getByText('Штраф 140 ₽')).toBeInTheDocument();
    expect(within(tip).getByText('Штраф 279 ₽')).toBeInTheDocument();
    expect(within(tip).getByText('Ещё позже')).toBeInTheDocument();

    await user.unhover(trigger);
    await user.hover(trigger);
    expect(tariff).toHaveBeenCalledTimes(1);
  });

  it('у отгруженных заказов срока и шкалы нет и тариф не запрашивается', async () => {
    const calls = ordersApi(PARTNER_FULL, [order(1, { ozonStatus: 'Доставляется' })]);
    renderApp('/orders');
    const r = await screen.findByRole('row', { name: /Заказ 0123-0001-1/ });
    expect(within(r).queryByRole('img', { name: /Срок отгрузки/ })).not.toBeInTheDocument();
    expect(calls.some((call) => call.url.includes('/ozon/tariff'))).toBe(false);
  });
});
