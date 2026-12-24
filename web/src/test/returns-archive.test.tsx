import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { clearReturnsCache } from '../returns/returnsCache';
import { json, mockApi, renderApp } from './helpers';

const row = (key: string, name: string, patch: object = {}, extra: object = {}) => ({
  key, return_type: 'fbs', id: 1, client_id: '1', name, posting_number: `P-${key}`, qty: 1,
  decision: { outcome: 'supplier', status: 'sent', status_name: 'Отправлен поставщику', warehouse: 'Склад', archivable: true, archived_at: null, ...patch },
  ...extra
});

/** Маленький сервер: список и архив по одному набору строк, как в ozon-returns. */
function setup({ path = '/returns/supplier', permissions = [4, 5], rows = [row('a', 'Фильтр'), row('b', 'Колодки'), row('c', 'Свеча', { status: 'registered', status_name: 'Оформлен', archivable: false })], refuse = false } = {}) {
  clearReturnsCache();
  const archived = new Set<string>();
  const list = (url: string) => {
    const inArchive = new URL(url, 'http://test').searchParams.get('archived') === 'true';
    const items = rows.filter(item => archived.has(item.key) === inArchive);
    return json({ items, total: items.length, page: 1, page_size: 50, snapshot_at: null, partial: false });
  };
  const calls = mockApi({
    '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions }),
    '/partner-api/returns/counts': () => json({ counts: { supplier: rows.length - archived.size } }),
    '/partner-api/returns?*': (_init, url) => list(url!),
    'POST /partner-api/returns/archive': init => {
      if (refuse) return json({ error: 'В архив можно убрать только завершённые возвраты. Обновите список.' }, 409);
      const body = JSON.parse(String(init!.body)) as { keys: string[]; archived: boolean };
      body.keys.forEach(key => body.archived ? archived.add(key) : archived.delete(key));
      return json(body);
    }
  });
  renderApp(path);
  const posts = () => calls.filter(call => call.method === 'POST').map(call => call.body);
  return { calls, posts };
}
const tab = () => screen.getByRole('link', { name: /Возврат поставщику/ });
const line = (name: string) => screen.getByText(name).closest('tr')!;

describe('Архив возвратов', () => {
  it('убирает строку из списка и счётчика, а из архива возвращает', async () => {
    const { posts, calls } = setup();
    const user = userEvent.setup();
    await screen.findByText('Фильтр');
    await waitFor(() => expect(tab()).toHaveTextContent('3'));
    expect(within(line('Свеча')).queryByRole('button', { name: 'В архив' })).not.toBeInTheDocument();
    expect(within(line('Свеча')).queryByRole('checkbox')).not.toBeInTheDocument();

    await user.click(within(line('Фильтр')).getByRole('button', { name: 'В архив' }));
    await waitFor(() => expect(screen.queryByText('Фильтр')).not.toBeInTheDocument());
    expect(posts()).toEqual([{ keys: ['a'], archived: true }]);
    await waitFor(() => expect(tab()).toHaveTextContent('2'));
    expect(screen.getByText('Убрано в архив: 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Архив' }));
    expect(await screen.findByText('Фильтр')).toBeInTheDocument();
    expect(screen.queryByText('Колодки')).not.toBeInTheDocument();
    expect(tab()).toHaveTextContent('2');   // число строк архива не становится счётчиком вкладки
    expect(calls.some(call => call.url.includes('archived=true'))).toBe(true);

    await user.click(within(line('Фильтр')).getByRole('button', { name: 'Вернуть' }));
    expect(await screen.findByText('Архив пуст')).toBeInTheDocument();
    expect(posts()[1]).toEqual({ keys: ['a'], archived: false });
    await waitFor(() => expect(tab()).toHaveTextContent('3'));

    await user.click(screen.getByRole('button', { name: '← К списку' }));
    expect(await screen.findByText('Фильтр')).toBeInTheDocument();
  });

  it('пачкой: выбираются только завершённые, штуки строки уходят вместе с ней', async () => {
    const units = { units: [{ key: 'b', client_id: '1', qty: 1 }, { key: 'b2', client_id: '1', qty: 1 }], qty: 2 };
    const { posts } = setup({ rows: [row('a', 'Фильтр'), row('b', 'Колодки', {}, units), row('c', 'Свеча', { archivable: false })] });
    const user = userEvent.setup();
    await screen.findByText('Фильтр');
    await user.click(screen.getByRole('checkbox', { name: 'Выбрать все' }));
    await user.click(screen.getByRole('button', { name: 'В архив (2)' }));
    await waitFor(() => expect(screen.queryByText('Колодки')).not.toBeInTheDocument());
    expect(screen.getByText('Свеча')).toBeInTheDocument();
    expect(posts()).toEqual([{ keys: ['a', 'b', 'b2'], archived: true }]);
  });

  it('отказ сервера: строка остаётся, причина видна', async () => {
    setup({ refuse: true });
    const user = userEvent.setup();
    await screen.findByText('Фильтр');
    await user.click(within(line('Фильтр')).getByRole('button', { name: 'В архив' }));
    expect(await screen.findByText(/только завершённые возвраты/)).toBeInTheDocument();
    expect(screen.getByText('Фильтр')).toBeInTheDocument();
  });

  it('без права «Приём возвратов» архив только смотрят', async () => {
    setup({ permissions: [4], path: '/returns/supplier' });
    await screen.findByText('Фильтр');
    expect(screen.queryByRole('button', { name: 'В архив' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Выбрать/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Архив' })).toBeInTheDocument();
  });

  it('старый сервис без признака архива: кнопок нет; на других вкладках архива нет', async () => {
    setup({ rows: [row('a', 'Фильтр', { archivable: undefined })] });
    await screen.findByText('Фильтр');
    expect(screen.queryByRole('button', { name: 'В архив' })).not.toBeInTheDocument();
  });

  it('на «Получено» переключателя архива нет и параметр из адреса не уходит', async () => {
    const { calls } = setup({ path: '/returns/received?archived=true' });
    await screen.findByText('Фильтр');
    expect(screen.queryByRole('button', { name: /Архив|К списку/ })).not.toBeInTheDocument();
    expect(calls.some(call => call.url.includes('archived='))).toBe(false);
  });
});
