import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOrdersCache } from '../orders/ordersCache';
import { foundLinks, shownReturns } from '../search/sections';
import { json, mockApi, order, renderApp, type Handler, type MockResponse } from './helpers';

const ME = { id: 1, name: 'Партнёр', email: null, permissions: [1, 4] };
const NO_RETURNS = { ...ME, permissions: [1] };
const FILTERS = { statuses: [], ozonStatuses: [], warehouses: [{ id: 7, name: 'Минск', count: 1 }], clients: [], suppliers: [] };
const param = (url: string, name: string) => new URL(url, 'http://test').searchParams.get(name);
const ordersPage = (count: number): Handler => () => json({ items: Array.from({ length: count }, (_, i) => order(i + 1)), total: count, page: 1, pageSize: 50 });
const returnsPage = (count: number) => json({ items: Array.from({ length: count }, (_, i) => ({ key: `fbs:1:${i}`, id: i, client_id: '1', name: `Возврат ${i}`, qty: 1 })), total: count, page: 1, page_size: 50, snapshot_at: null, partial: false });

const api = (patch: Record<string, Handler> = {}) => mockApi({
  '/partner-api/auth/me': () => json(ME),
  '/partner-api/orders/filters': () => json(FILTERS),
  '/partner-api/orders/revision': () => json({ revision: 'r' }),
  '/partner-api/orders/suggestions*': () => json([]),
  '/partner-api/orders/search-counts*': () => json({ work: 0, sent: 0, ready: 0 }),
  '/partner-api/returns/search-counts*': () => json({ counts: {} }),
  '/partner-api/returns/counts': () => json({ counts: {} }),
  '/partner-api/orders?*': ordersPage(0),
  '/partner-api/returns?*': () => returnsPage(0),
  ...patch
});
const strip = () => screen.findByRole('navigation', { name: 'Найдено в других разделах' });
const countCalls = (calls: { url: string }[]) => calls.filter(call => call.url.includes('/search-counts'));

beforeEach(() => clearOrdersCache());
afterEach(() => { cleanup(); clearOrdersCache(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('«Также есть в»', () => {
  it('в заказах ничего нет: пустое состояние ведёт в возвраты с тем же поиском', async () => {
    const calls = api({ '/partner-api/returns/search-counts*': () => json({ counts: { waiting: 1, shelf_written_off: 2 } }) });
    renderApp('/orders?search=Q4161%3DNKM&warehouse=7');
    const nav = await strip();
    expect(nav).toHaveTextContent('Есть в:');
    expect(nav).not.toHaveTextContent('Также');
    expect(within(nav).getByRole('link', { name: 'Полка · Списанные (2)' })).toHaveAttribute('href', '/returns/shelf?stock=written_off&search=Q4161%3DNKM');
    await userEvent.setup().click(within(nav).getByRole('link', { name: 'Возвраты · Ждёт получения (1)' }));
    expect(await screen.findByRole('searchbox', { name: 'Поиск возвратов' })).toHaveValue('Q4161=NKM');
    await waitFor(() => expect(calls.some(call => call.url.startsWith('/partner-api/returns?') && param(call.url, 'section') === 'waiting' && param(call.url, 'search') === 'Q4161=NKM')).toBe(true));
    expect(countCalls(calls)).toHaveLength(2);   // открытая вкладка взяла готовый ответ
  });

  it('в заказах нашлось: строка над списком, своей вкладки в ней нет', async () => {
    api({
      '/partner-api/orders?*': ordersPage(2),
      '/partner-api/orders/search-counts*': () => json({ work: 2, sent: 0, ready: 3 }),
      '/partner-api/returns/search-counts*': () => json({ counts: { received: 1 } })
    });
    renderApp('/orders?search=Q4161');
    await waitFor(async () => expect(within(await strip()).getAllByRole('link').map(link => link.textContent)).toEqual(['Заказы · Готовые (3)', 'Возвраты · Получено (1)']));
    expect(await strip()).toHaveTextContent('Также есть в:');
  });

  it('фильтр скрыл найденное: ссылка открывает эту же вкладку без фильтров', async () => {
    const calls = api({
      '/partner-api/orders?*': (init, url) => param(url!, 'warehouseId') ? ordersPage(0)(init, url) : ordersPage(2)(init, url),
      '/partner-api/orders/search-counts*': () => json({ work: 2, sent: 0, ready: 0 })
    });
    renderApp('/orders?search=Q4161&warehouse=7');
    const nav = await strip();
    expect(nav).toHaveTextContent('Без фильтров здесь:');
    await userEvent.setup().click(within(nav).getByRole('link', { name: 'Заказы · В работе (2)' }));
    expect(await screen.findByText('Найдено: 2')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Найдено в других разделах' })).not.toBeInTheDocument();
    expect(countCalls(calls)).toHaveLength(2);
  });

  it('сбой возвратов не прячет ссылки на заказы, список работает', async () => {
    api({
      '/partner-api/orders?*': ordersPage(1),
      '/partner-api/orders/search-counts*': () => json({ work: 1, sent: 4, ready: 0 }),
      '/partner-api/returns/search-counts*': () => json({ error: 'Сервис возвратов временно недоступен.' }, 503)
    });
    renderApp('/orders?search=Q4161');
    expect(within(await strip()).getByRole('link', { name: 'Заказы · Отправлено (4)' })).toBeInTheDocument();
    expect(screen.getByText('Найдено: 1')).toBeInTheDocument();
    expect(screen.queryByText(/недоступен/)).not.toBeInTheDocument();
  });

  it('старый сервер без счётчиков: строки нет, страница прежняя', async () => {
    const calls = api({ '/partner-api/orders?*': ordersPage(1), '/partner-api/orders/search-counts*': () => ({ status: 404 }), '/partner-api/returns/search-counts*': () => ({ status: 404 }) });
    renderApp('/orders?search=Q4161');
    expect(await screen.findByText('Найдено: 1')).toBeInTheDocument();
    await waitFor(() => expect(countCalls(calls)).toHaveLength(2));
    expect(screen.queryByRole('navigation', { name: 'Найдено в других разделах' })).not.toBeInTheDocument();
  });

  it('без права на возвраты о них не спрашиваем; короткий поиск не ищет нигде', async () => {
    const calls = api({ '/partner-api/auth/me': () => json(NO_RETURNS), '/partner-api/orders?*': ordersPage(1) });
    renderApp('/orders?search=Q4161');
    await screen.findByText('Найдено: 1');
    await waitFor(() => expect(countCalls(calls).map(call => call.url)).toEqual(['/partner-api/orders/search-counts?search=Q4161']));
    cleanup();
    calls.length = 0;
    renderApp('/orders?search=Q');
    await screen.findByText('Найдено: 1');
    expect(countCalls(calls)).toHaveLength(0);
  });

  it('из возвратов ведёт в заказы; пока печатают, лишних запросов нет и прежний отменяется', async () => {
    const signals: AbortSignal[] = [];
    const calls = api({
      '/partner-api/returns?*': () => returnsPage(1),
      '/partner-api/orders/search-counts*': (init, url) => {
        signals.push(init!.signal!);
        return param(url!, 'search') === 'Q41' ? new Promise<MockResponse>(() => {}) : json({ work: 1, sent: 0, ready: 0 });
      }
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    const field = await screen.findByRole('searchbox', { name: 'Поиск возвратов' });
    await user.type(field, 'Q41');
    await waitFor(() => expect(countCalls(calls)).toHaveLength(2));
    await user.type(field, '61');
    expect(within(await strip()).getByRole('link', { name: 'Заказы · В работе (1)' })).toHaveAttribute('href', '/orders?search=Q4161');
    expect(countCalls(calls).map(call => param(call.url, 'search'))).toEqual(['Q41', 'Q41', 'Q4161', 'Q4161']);
    expect(signals[0].aborted).toBe(true);
  });

  it('поиск из ссылки сменили: он уходит из адреса, фильтры остаются', async () => {
    const calls = api({ '/partner-api/returns?*': () => returnsPage(1) });
    renderApp('/returns/shelf?stock=written_off&search=Q4161');
    const field = await screen.findByRole('searchbox', { name: 'Поиск возвратов' });
    expect(field).toHaveValue('Q4161');
    await userEvent.setup().clear(field);
    await waitFor(() => expect(calls.some(call => call.url.startsWith('/partner-api/returns?') && !param(call.url, 'search') && param(call.url, 'stock') === 'written_off')).toBe(true));
    await new Promise(resolve => setTimeout(resolve, 400));
    expect(field).toHaveValue('');
  });
});

describe('foundLinks и shownReturns', () => {
  it('открытая вкладка с «Архивом» показывает и убранные: ссылок на неё нет', () => {
    const found = { returns: { supplier: 1, supplier_archived: 5, us: 2 } };
    const labels = (archived: string) => foundLinks(found, 'x', shownReturns('supplier', { archived }), 1, !!archived).elsewhere.map(link => link.label);
    expect(labels('')).toEqual(['Возврат поставщику · Архив', 'Возврат на склад']);
    expect(labels('true')).toEqual(['Возврат на склад']);
  });

  it('«Полка» различает списанное и то, что ещё лежит', () => {
    expect(shownReturns('shelf', {})).toEqual(['returns:shelf']);
    expect(shownReturns('shelf', { stock: 'reserved' })).toEqual(['returns:shelf']);
    expect(shownReturns('shelf', { stock: 'written_off' })).toEqual(['returns:shelf_written_off']);
    expect(shownReturns('shelf', { stock: 'on_shelf,written_off' })).toEqual(['returns:shelf', 'returns:shelf_written_off']);
    expect(shownReturns('warehouse', { archived: 'true' })).toEqual(['returns:us', 'returns:us_archived']);
  });
});
