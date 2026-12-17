import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { order, ordersApi, PARTNER_FULL, renderApp } from './helpers';

describe('Боковая панель фильтров на широком экране', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  const open = async (path = '/orders', partner = PARTNER_FULL) => {
    ordersApi(partner, [order(1)]);
    renderApp(path);
    await screen.findByText('Товар 1');
  };
  const panel = () => screen.queryByRole('region', { name: 'Фильтры' });

  it('по умолчанию скрыта, кнопка раскрывает и скрывает', async () => {
    const user = userEvent.setup();
    await open();
    expect(panel()).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Фильтры' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    expect(panel()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Скрыть фильтры' }));
    expect(panel()).not.toBeInTheDocument();
  });

  it('выбор переживает перезагрузку и не переносится на другого пользователя', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Фильтры' }));
    cleanup();
    await open();
    expect(panel()).toBeInTheDocument();
    cleanup();
    await open('/orders', { ...PARTNER_FULL, id: 2 });
    expect(panel()).not.toBeInTheDocument();
  });

  it('у заказов, возвратов и начислений состояние своё, вкладки возвратов делят одно', async () => {
    const user = userEvent.setup();
    const partner = { ...PARTNER_FULL, permissions: [1, 2, 4] };
    const visit = async (path: string) => {
      cleanup();
      ordersApi(partner, [order(1)]);
      renderApp(path);
      return screen.findByRole('button', { name: /^(Фильтры|Скрыть фильтры)$/ });
    };
    await user.click(await visit('/orders'));
    expect(panel()).toBeInTheDocument();
    await visit('/accruals');
    expect(panel()).not.toBeInTheDocument();
    await user.click(await visit('/returns/waiting'));
    expect(panel()).toBeInTheDocument();
    await visit('/returns/received');
    expect(panel()).toBeInTheDocument();
    await visit('/accruals');
    expect(panel()).not.toBeInTheDocument();
    await user.click(await visit('/orders/sent'));
    expect(panel()).not.toBeInTheDocument();
    await visit('/returns/waiting');
    expect(panel()).toBeInTheDocument();
  });

  it('при скрытой панели видно число применённых фильтров и их теги', async () => {
    await open('/orders?warehouse=1');
    expect(panel()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Фильтры (1)' })).toHaveClass('pa-list__filters-button--active');
    expect(screen.getByRole('list', { name: 'Выбранные фильтры' })).toBeInTheDocument();
  });
});
