import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAST_PARTNER_KEY, reloadPage } from '../auth/AuthContext';
import { studio2SsoUrl } from '../config';
import { matchesPartner } from '../layout/PartnerSwitcher';
import { readTicket } from '../pages/StaffSsoPage';
import { json, mockApi, PARTNER_VIEW_ONLY, renderApp, type Handler } from './helpers';

const anonymous: Handler = () => ({ status: 401 });
const STAFF_ME = { ...PARTNER_VIEW_ONLY, staff: { name: 'boss' } };
const PARTNERS = [
  { id: 1, name: 'ООО Казань', email: 'kazan@example.ru', isActive: true },
  { id: 2, name: 'РБ', email: 'rb@example.ru', isActive: true },
  { id: 5, name: 'Ёлка', email: null, isActive: false }
];

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Вход через Studio2', () => {
  it('на странице входа есть кнопка-ссылка на Studio2', async () => {
    mockApi({ '/partner-api/auth/me': anonymous });
    renderApp('/login');

    const link = await screen.findByRole('link', { name: 'Войти через Studio2' });
    expect(link).toHaveAttribute('href', studio2SsoUrl());
    expect(studio2SsoUrl('https://studio2.example')).toBe('https://studio2.example/PartnerOffice/Sso/Start');
  });

  it('объясняет отказ, если в Studio2 вошёл не администратор', async () => {
    mockApi({ '/partner-api/auth/me': anonymous });
    renderApp('/login?sso=forbidden');

    expect(await screen.findByText('Вход через Studio2 только для администраторов')).toBeInTheDocument();
  });

  it('обменивает тикет из адреса на сессию, передаёт последнего партнёра и убирает тикет из адреса', async () => {
    localStorage.setItem(LAST_PARTNER_KEY, '2');
    window.history.replaceState(null, '', '/sso#ticket=t-123');
    let signedIn = false;
    const calls = mockApi({
      '/partner-api/auth/me': () => (signedIn ? json(STAFF_ME) : { status: 401 }),
      'POST /partner-api/auth/studio2/exchange': () => {
        signedIn = true;
        return json({ id: 2, name: 'РБ' });
      }
    });
    renderApp('/sso');

    expect(await screen.findByRole('button', { name: /ООО Казань/ })).toBeInTheDocument();
    const exchange = calls.filter((c) => c.url === '/partner-api/auth/studio2/exchange');
    expect(exchange).toHaveLength(1);
    expect(exchange[0].body).toEqual({ ticket: 't-123', partnerId: 2 });
    expect(window.location.hash).toBe('');
    expect(localStorage.getItem(LAST_PARTNER_KEY)).toBe('2');
  });

  it('показывает понятную ошибку, если тикет устарел', async () => {
    window.history.replaceState(null, '', '/sso#ticket=old');
    mockApi({
      '/partner-api/auth/me': anonymous,
      'POST /partner-api/auth/studio2/exchange': () => json({ error: 'Ссылка входа устарела или уже использована.' }, 401)
    });
    renderApp('/sso');

    expect(await screen.findByText('Ссылка входа устарела или уже использована.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Войти через Studio2 ещё раз' })).toHaveAttribute('href', studio2SsoUrl());
  });

  it('без тикета в адресе не ходит на сервер', async () => {
    const calls = mockApi({ '/partner-api/auth/me': anonymous });
    renderApp('/sso');

    expect(await screen.findByText(/В ссылке нет данных для входа/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('exchange'))).toBe(false);
  });
});

describe('Переключатель партнёров', () => {
  it('у обычного партнёра переключателя нет', async () => {
    mockApi({ '/partner-api/auth/me': () => json(PARTNER_VIEW_ONLY) });
    renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Главная' })).toBeInTheDocument();
    expect(screen.queryByTitle('Сменить партнёра')).not.toBeInTheDocument();
  });

  it('администратор видит всех партнёров, ищет и переключается', async () => {
    const user = userEvent.setup();
    const reload = vi.spyOn(reloadPage, 'run').mockImplementation(() => {});
    const calls = mockApi({
      '/partner-api/auth/me': () => json(STAFF_ME),
      '/partner-api/auth/partners': () => json(PARTNERS),
      'POST /partner-api/auth/switch': () => json({ id: 2, name: 'РБ' })
    });
    renderApp('/');

    await user.click(await screen.findByTitle('Сменить партнёра'));
    const list = await screen.findByRole('listbox', { name: 'Партнёры' });
    expect(within(list).getAllByRole('option')).toHaveLength(3);
    expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('ООО Казань');
    expect(within(list).getByText(/отключён/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Поиск партнёра'), 'rb@');
    expect(within(list).getAllByRole('option')).toHaveLength(1);

    await user.click(within(list).getByRole('button', { name: /РБ/ }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(calls.find((c) => c.url === '/partner-api/auth/switch')?.body).toEqual({ partnerId: 2 });
    expect(localStorage.getItem(LAST_PARTNER_KEY)).toBe('2');
  });

  it('в меню пользователя видно, что вошёл администратор', async () => {
    const user = userEvent.setup();
    mockApi({ '/partner-api/auth/me': () => json(STAFF_ME) });
    renderApp('/');

    await user.click(await screen.findByRole('button', { name: /boss/ }));
    expect(screen.getByText('Администратор Studio2 в кабинете «ООО Казань»')).toBeInTheDocument();
  });
});

describe('Вспомогательные функции', () => {
  it('читает тикет из фрагмента адреса', () => {
    expect(readTicket('#ticket=abc%2Bdef')).toBe('abc+def');
    expect(readTicket('')).toBe('');
  });

  it('ищет партнёра по названию и почте без учёта регистра и «ё»', () => {
    expect(matchesPartner(PARTNERS[2], 'елка')).toBe(true);
    expect(matchesPartner(PARTNERS[0], 'KAZAN')).toBe(true);
    expect(matchesPartner(PARTNERS[1], 'нет')).toBe(false);
    expect(matchesPartner(PARTNERS[1], '  ')).toBe(true);
  });
});
