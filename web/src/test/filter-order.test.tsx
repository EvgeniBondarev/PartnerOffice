import { cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { completeOrder, dropIndex, mergeOrder, moveItem, sortByOrder } from '../lib/filterOrder';
import { clearReturnsCache } from '../returns/returnsCache';
import { json, mockApi, order, ordersApi, PARTNER_FULL, renderApp } from './helpers';

describe('Порядок блоков фильтров: расчёт', () => {
  it('новый блок встаёт рядом с исходным соседом', () => {
    expect(completeOrder([], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(completeOrder(['c', 'a'], ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
    expect(completeOrder(['c', 'b'], ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
    expect(sortByOrder(['x', 'c', 'a'], ['a', 'c'])).toEqual(['c', 'a']);
  });
  it('блоки других вкладок остаются на своих местах', () => {
    expect(mergeOrder(['mark', 'client', 'date'], ['client', 'date'], ['date', 'client'])).toEqual(['mark', 'date', 'client']);
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
  });
  it('место зависит от сдвига; у длинного соседа достаточно 48px', () => {
    const heights = [40, 60, 600];
    expect(dropIndex(heights, 0, 25)).toBe(0);
    expect(dropIndex(heights, 0, 35)).toBe(1);
    expect(dropIndex(heights, 0, 105)).toBe(1);
    expect(dropIndex(heights, 0, 110)).toBe(2);
    expect(dropIndex(heights, 2, -31)).toBe(1);
    expect(dropIndex(heights, 2, -81)).toBe(0);
    expect(dropIndex(heights, 1, 0)).toBe(1);
  });
});

describe('Перестановка блоков в панели фильтров', () => {
  afterEach(() => { window.localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  const handles = () => screen.getAllByRole('button', { name: /^Переместить блок/ });
  const titles = () => handles().map(handle => /«(.+)»/.exec(handle.getAttribute('aria-label')!)![1]);
  const handle = (title: string) => screen.getByRole('button', { name: `Переместить блок «${title}»` });
  const returns = async (section: string, id = 1) => {
    cleanup();
    clearReturnsCache();
    window.localStorage.setItem(`partner-office.filters-open:${id}:returns`, '1');
    mockApi({
      '/partner-api/auth/me': () => json({ id, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns/counts': () => json({ counts: {} }),
      '/partner-api/returns?*': () => json({ items: [], total: 0, page: 1, page_size: 50, snapshot_at: null, partial: false, cabinets: [{ id: 3, name: 'Кабинет 3' }] })
    });
    renderApp(`/returns/${section}`);
    await screen.findByRole('button', { name: 'Переместить блок «Кабинет»' });
  };
  const drag = (title: string, dy: number, end: () => void) => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ height: 100, top: 0, bottom: 1000 } as DOMRect);
    const node = handle(title);
    fireEvent.pointerDown(node, { button: 0, isPrimary: true, pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(node, { pointerId: 1, isPrimary: true, clientY: 500 + dy });
    end();
    fireEvent.pointerUp(node, { pointerId: 1, isPrimary: true, clientY: 500 + dy });
  };

  it('перетаскивание меняет порядок, он переживает перезагрузку и общий для вкладок возвратов', async () => {
    await returns('supplier');
    expect(titles()).toEqual(['Кабинет', 'Дата решения', 'Архив']);
    drag('Архив', -190, () => {});
    expect(titles()).toEqual(['Архив', 'Кабинет', 'Дата решения']);
    await returns('supplier');
    expect(titles()).toEqual(['Архив', 'Кабинет', 'Дата решения']);
    await returns('warehouse');
    expect(titles()).toEqual(['Архив', 'Кабинет', 'Дата решения']);
    // Перестановка на вкладке без «Архива» не сбивает его место.
    await returns('defect');
    drag('Дата решения', -90, () => {});
    expect(titles()).toEqual(['Дата решения', 'Кабинет']);
    await returns('supplier');
    expect(titles()).toEqual(['Архив', 'Дата решения', 'Кабинет']);
  });

  it('порядок одного пользователя не виден другому', async () => {
    await returns('supplier');
    drag('Архив', -190, () => {});
    await returns('supplier', 2);
    expect(titles()).toEqual(['Кабинет', 'Дата решения', 'Архив']);
  });

  it('Esc отменяет перетаскивание', async () => {
    await returns('supplier');
    drag('Архив', -190, () => fireEvent.keyDown(document.body, { key: 'Escape' }));
    expect(titles()).toEqual(['Кабинет', 'Дата решения', 'Архив']);
  });

  it('стрелки двигают блок, фокус остаётся на его ручке, выбранные фильтры не меняются', async () => {
    const user = userEvent.setup();
    ordersApi(PARTNER_FULL, [order(1)]);
    renderApp('/orders?warehouse=1');
    await screen.findByText('Товар 1');
    expect(titles()).toEqual(['Поставщик', 'Внутренний статус', 'Статус маркетплейса', 'Склад', 'Клиент', 'Дата заказа']);
    handle('Клиент').focus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(titles()).toEqual(['Поставщик', 'Внутренний статус', 'Клиент', 'Статус маркетплейса', 'Склад', 'Дата заказа']);
    expect(handle('Клиент')).toHaveFocus();
    expect(screen.getByText('Клиент: место 3 из 6')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Москва/ })).toBeChecked();
    handle('Поставщик').focus();
    await user.keyboard('{ArrowUp}');
    expect(titles()[0]).toBe('Поставщик');
  });

  it('повреждённое сохранённое значение не ломает панель', async () => {
    window.localStorage.setItem('partner-office.filters-order:1:returns', '{oops');
    await returns('supplier');
    expect(titles()).toEqual(['Кабинет', 'Дата решения', 'Архив']);
  });
});
