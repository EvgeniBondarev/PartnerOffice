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

  it('при скрытой панели видно число применённых фильтров и их теги', async () => {
    await open('/orders?warehouse=1');
    expect(panel()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Фильтры (1)' })).toHaveClass('pa-list__filters-button--active');
    expect(screen.getByRole('list', { name: 'Выбранные фильтры' })).toBeInTheDocument();
  });
});
