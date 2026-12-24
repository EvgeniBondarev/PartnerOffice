import { statusColorStyle } from '../ui/StatusTag';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccrualItem, AccrualSummary } from '../api/accruals';
import { activePreset, NO_LIST_FILTERS, presetRange, readAccrualFilters, writeAccrualParams } from '../accruals/period';
import { json, mockApi, renderApp } from './helpers';

const ME = { '/partner-api/auth/me': () => json({ id: 1, name: 'РБ', email: 'rb@example.ru', permissions: [] }) };

function item(id: number, patch: Partial<AccrualItem> = {}): AccrualItem {
  return {
    id,
    orderId: 1000 + id,
    accrualDate: '2026-12-09',
    shippedAtUtc: '2026-12-09T11:00:00Z',
    shipmentNumber: `0130459687-083${id}-1`,
    imageUrl: null,
    productName: `HOSHI 87ZB34 Ремень ГРМ ${id}`,
    article: '87ZB34=HSH',
    brand: 'Hoshi',
    client: 'Interparts RU',
    ozonStatus: 'Доставляется',
    ozonStatusColor: '#2563eb',
    warehouse: 'B12',
    supplier: 'B2',
    quantity: 1,
    price: 351,
    amount: 17.55,
    explanation: '5.00% от 351.00 ₽ = 17.55 ₽ (заказ до 5000.00 ₽)',
    recalculated: false,
    ...patch
  };
}

function summary(from: string, to: string, patch: Partial<AccrualSummary> = {}): AccrualSummary {
  return {
    enabled: true,
    formula: { percent: 5, lowThreshold: 5000, midThreshold: 20000, midFixed: 250, highFixed: 500, description: '5 % до 5 000 ₽ · 250 ₽ до 20 000 ₽ · 500 ₽ дороже' },
    from,
    to,
    period: { amount: 2577.9, count: 35 },
    yesterday: { amount: 873.05, count: 13 },
    month: { amount: 2577.9, count: 35 },
    total: { amount: 2577.9, count: 35 },
    days: [{ date: '2026-12-09', count: 13, amount: 873.05 }, { date: '2026-12-08', count: 2, amount: 257.3 }],
    ...patch
  };
}

const page = (items: AccrualItem[], total = items.length, amount = items.reduce((sum, x) => sum + x.amount, 0)) =>
  json({ items, total, page: 1, pageSize: 100, amount, from: '2026-12-01', to: '2026-12-10' });

const month = presetRange('month');

function api(extra: Record<string, Parameters<typeof mockApi>[0][string]> = {}) {
  return mockApi({
    ...ME,
    '/partner-api/accruals/summary?*': (_init, url) => {
      const params = new URLSearchParams(url!.split('?')[1]);
      return json(summary(params.get('from') ?? month.from, params.get('to') ?? month.to));
    },
    '/partner-api/accruals/summary': () => json(summary(month.from, month.to)),
    '/partner-api/accruals/filters?*': () => json({
      statuses: [{ name: 'Доставлен', count: 1 }, { name: 'Доставляется', count: 1 }],
      clients: [{ name: 'Interparts RU', count: 2 }],
      warehouses: [{ name: 'B12', count: 2 }],
      suppliers: [{ name: 'B2', count: 1 }, { name: 'Поставщик, ООО', count: 1 }]
    }),
    '/partner-api/accruals?*': () => page([item(1), item(2, { ozonStatus: 'Доставлен', ozonStatusColor: '#22c55e', price: 25000, amount: 500, explanation: 'Фиксированная выплата 500.00 ₽ (стоимость 25000.00 ₽, свыше 20000.00 ₽)' })]),
    ...extra
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('Раздел «Начисления»', () => {
  it('пункт меню с иконкой ведёт в раздел', async () => {
    api();
    renderApp('/');
    const nav = await screen.findByRole('navigation', { name: 'Разделы кабинета' });
    const link = within(nav).getByRole('link', { name: 'Начисления' });
    expect(link).toHaveAttribute('href', '/accruals');
    expect(link.querySelector('use')?.getAttribute('href')).toMatch(/#nav-accruals$/);
  });

  it('плитка «Начисления» на главной ведёт в раздел', async () => {
    api();
    renderApp('/');
    const tiles = await screen.findByLabelText('Разделы кабинета', { selector: '.po-tiles' });
    expect(within(tiles).getByRole('link', { name: 'Начисления' })).toHaveAttribute('href', '/accruals');
  });

  it('нажатие на сумму в шапке открывает раздел', async () => {
    api();
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('header-accruals'));
    expect(await screen.findByRole('heading', { name: 'Начисления' })).toBeInTheDocument();
  });

  it('показывает итог периода, дни и позиции: зелёный «+», статус цветом, номер, как посчитано', async () => {
    const calls = api();
    renderApp('/accruals');

    expect(await screen.findByText('+2 577,90 ₽', { normalizer: (t) => t.replace(/\s/g, ' ') })).toHaveClass('pa-tone--success');
    expect(screen.queryByText(/Формула:/)).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Начислено по дням' }).querySelectorAll('li')).toHaveLength(2);

    const table = await screen.findByRole('region', { name: 'Таблица начислений' });
    await within(table).findByText('0130459687-0831-1');
    const amounts = Array.from(table.querySelectorAll('.pa-accrual-amount')).map((el) => el.textContent!.replace(/\s/g, ' '));
    expect(amounts).toEqual(['+17,55 ₽', '+500,00 ₽']);
    expect(table.querySelector('.pa-accrual-amount')).toHaveClass('pa-tone--success');
    const delivered = within(table).getByText('Доставлен');
    expect(delivered).toHaveClass('pa-status');
    expect(delivered).toHaveStyle(statusColorStyle('#22c55e') as Record<string, string>);
    expect(within(table).getAllByText('Interparts RU')).toHaveLength(2);
    expect(within(table).getByText(/5\.00% от 351\.00 ₽/, { selector: '.pa-accrual-explain' })).toBeInTheDocument();
    expect(within(table).getAllByText('09.12.2026')).toHaveLength(2);
    expect(screen.getByText(/^Найдено: 2/)).toBeInTheDocument();

    // Без периода в адресе — текущий месяц: сервер получает его явно.
    expect(calls.some((c) => c.url === `/partner-api/accruals?from=${month.from}&to=${month.to}&page=1&pageSize=100`)).toBe(true);
  });

  it('вкладка «Прошлый месяц» и плитка дня меняют период запроса', async () => {
    const calls = api();
    renderApp('/accruals');
    const user = userEvent.setup();
    await screen.findByRole('region', { name: 'Таблица начислений' });

    await user.click(screen.getByRole('button', { name: 'Прошлый месяц' }));
    const prev = presetRange('prevMonth');
    await waitFor(() => expect(calls.some((c) => c.url === `/partner-api/accruals?from=${prev.from}&to=${prev.to}&page=1&pageSize=100`)).toBe(true));
    expect(screen.getByRole('button', { name: 'Прошлый месяц' })).toHaveAttribute('aria-pressed', 'true');

    const days = await screen.findByRole('list', { name: 'Начислено по дням' });
    await user.click(within(days).getAllByRole('button')[0]);
    await waitFor(() => expect(calls.some((c) => c.url === '/partner-api/accruals?from=2026-12-09&to=2026-12-09&page=1&pageSize=100')).toBe(true));
  });

  it('поиск применяется при вводе и считает сумму найденного', async () => {
    const calls = api({
      '/partner-api/accruals?*': (_init, url) => url!.includes('search=') ? page([item(7)], 1, 17.55) : page([item(1), item(2)])
    });
    renderApp('/accruals');
    const user = userEvent.setup();
    await screen.findByRole('region', { name: 'Таблица начислений' });
    await user.type(screen.getByRole('searchbox', { name: 'Поиск по начислениям' }), '87ZB34');
    await waitFor(() => expect(calls.some((c) => c.url.includes('search=87ZB34&page=1&pageSize=100'))).toBe(true), { timeout: 2000 });
    expect(await screen.findByText(/^Найдено: 1/)).toHaveTextContent('на сумму +17,55 ₽'.replace(/ /g, ' '));
  });

  it('фильтры в панели: статус Ozon, склад, клиент, поставщик — в запросе, адресе и чипах; запятая в названии не ломает', async () => {
    const calls = api();
    renderApp('/accruals');
    const user = userEvent.setup();
    await screen.findByRole('region', { name: 'Таблица начислений' });

    // Панель стоит сбоку на широком экране и открывается шторкой на узком: берём ту, что есть.
    const button = screen.queryByRole('button', { name: /^Фильтры/ });
    if (button) await user.click(button);
    const panel = await screen.findByRole(button ? 'dialog' : 'region', { name: 'Фильтры' });
    await within(panel).findByText('Статус Ozon');
    for (const title of ['Статус Ozon', 'Склад', 'Клиент', 'Поставщик']) expect(within(panel).getByText(title)).toBeInTheDocument();

    await user.click(within(panel).getByRole('checkbox', { name: /Доставлен\b/ }));
    await user.click(within(panel).getByRole('checkbox', { name: /Поставщик, ООО/ }));
    const expected = `/partner-api/accruals?from=${month.from}&to=${month.to}&status=%D0%94%D0%BE%D1%81%D1%82%D0%B0%D0%B2%D0%BB%D0%B5%D0%BD&supplier=%D0%9F%D0%BE%D1%81%D1%82%D0%B0%D0%B2%D1%89%D0%B8%D0%BA%2C+%D0%9E%D0%9E%D0%9E&page=1&pageSize=100`;
    await waitFor(() => expect(calls.some((c) => c.url === expected)).toBe(true));
    expect(screen.getByText('Статус Ozon: Доставлен')).toBeInTheDocument();
    expect(screen.getByText('Поставщик: Поставщик, ООО')).toBeInTheDocument();
  });

  it('фильтры читаются из адреса и уходят в Excel', async () => {
    const calls = api({ '/partner-api/accruals/excel?*': () => ({ status: 200, file: new Uint8Array([80, 75]), headers: {} }) });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
    renderApp('/accruals?warehouse=B12&client=Interparts+RU');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Скачать Excel' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(calls.some((c) => c.url === `/partner-api/accruals/excel?from=${month.from}&to=${month.to}&client=Interparts+RU&warehouse=B12`)).toBe(true);
    click.mockRestore();
  });

  it('«Скачать Excel» запрашивает файл за выбранный период', async () => {
    const createObjectURL = vi.fn(() => 'blob:accruals');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const calls = api({
      '/partner-api/accruals/excel?*': () => ({ status: 200, file: new Uint8Array([80, 75, 3, 4]), headers: { 'Content-Disposition': "attachment; filename*=UTF-8''%D0%9D%D0%B0%D1%87%D0%B8%D1%81%D0%BB%D0%B5%D0%BD%D0%B8%D1%8F.xlsx" } })
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/accruals');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Скачать Excel' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(calls.some((c) => c.url === `/partner-api/accruals/excel?from=${month.from}&to=${month.to}`)).toBe(true);
    expect(createObjectURL).toHaveBeenCalled();
    click.mockRestore();
  });

  it('пустой период — понятное пустое состояние', async () => {
    api({ '/partner-api/accruals?*': () => page([]) });
    renderApp('/accruals');
    expect(await screen.findByText('Начислений за период нет')).toBeInTheDocument();
  });
});

describe('Период начислений', () => {
  const today = new Date(2026, 11, 10);

  it('быстрые периоды', () => {
    expect(presetRange('yesterday', today)).toEqual({ from: '2026-12-09', to: '2026-12-09' });
    expect(presetRange('week', today)).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(presetRange('month', today)).toEqual({ from: '2026-12-01', to: '2026-12-10' });
    expect(presetRange('prevMonth', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(activePreset({ from: '2026-11-01', to: '2026-11-30' }, today)).toBe('prevMonth');
    expect(activePreset({ from: '2026-11-02', to: '2026-11-30' }, today)).toBeNull();
  });

  it('адрес: текущий месяц не пишется, битая дата — текущий месяц, одна граница дополняется', () => {
    expect(writeAccrualParams({ from: '2026-12-01', to: '2026-12-10', search: '', ...NO_LIST_FILTERS }, today).toString()).toBe('');
    expect(writeAccrualParams({ from: '2026-11-01', to: '2026-11-30', search: ' 87ZB ', ...NO_LIST_FILTERS, suppliers: ['Поставщик, ООО'] }, today).toString()).toBe('from=2026-11-01&to=2026-11-30&search=87ZB&supplier=%D0%9F%D0%BE%D1%81%D1%82%D0%B0%D0%B2%D1%89%D0%B8%D0%BA%2C+%D0%9E%D0%9E%D0%9E');
    expect(readAccrualFilters(new URLSearchParams('from=bad'), today)).toEqual({ from: '2026-12-01', to: '2026-12-10', search: '', ...NO_LIST_FILTERS });
    expect(readAccrualFilters(new URLSearchParams('from=2026-12-05'), today)).toEqual({ from: '2026-12-05', to: '2026-12-05', search: '', ...NO_LIST_FILTERS });
    expect(readAccrualFilters(new URLSearchParams('status=A&status=A&status=&client=X%2C+Y'), today)).toMatchObject({ statuses: ['A'], clients: ['X, Y'] });
  });
});

describe('Порядок блоков фильтров на странице начислений', () => {
  afterEach(() => { window.localStorage.clear(); vi.unstubAllGlobals(); });
  it('меняется и сохраняется после перезагрузки', async () => {
    const user = userEvent.setup();
    const titles = () => screen.getAllByRole('button', { name: /^Переместить блок/ }).map(node => node.getAttribute('aria-label'));
    api();
    const view = renderApp('/accruals');
    await waitFor(() => expect(titles()).toHaveLength(5));
    const last = titles()[4];
    expect(last).toBe('Переместить блок «День начисления»');
    screen.getByRole('button', { name: last! }).focus();
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}');
    const moved = titles();
    expect(moved[0]).toBe(last);
    view.unmount();
    renderApp('/accruals');
    await waitFor(() => expect(titles()).toEqual(moved));
  });
});
