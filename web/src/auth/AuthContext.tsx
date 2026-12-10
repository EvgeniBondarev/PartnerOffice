import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, setUnauthorizedHandler } from '../api/client';
import * as authApi from '../api/auth';
import type { PartnerProfile } from '../api/auth';
import { clearReturnsCache } from '../returns/returnsCache';
import { clearOrdersCache } from '../orders/ordersCache';

type Status = 'loading' | 'anonymous' | 'authenticated';

interface AuthState {
  status: Status;
  partner: PartnerProfile | null;
  /** Входит по почте и коду из письма. При ошибке бросает ApiError: 401 — неверный или просроченный код, 429 — временная блокировка. */
  signInWithCode: (email: string, code: string) => Promise<void>;
  /** Вход администратора Studio2 по одноразовому тикету. При ошибке бросает ApiError (401 — тикет устарел или уже использован). */
  signInWithStudio2: (ticket: string) => Promise<void>;
  /** Администратор Studio2 переключается на другого партнёра: кэши прежнего партнёра сбрасываются, приложение перезагружается. */
  switchPartner: (partnerId: number) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Последний партнёр, выбранный администратором Studio2: с него начинается следующий вход через Studio2. */
export const LAST_PARTNER_KEY = 'partner-office.staff-partner';

function lastPartnerId(): number | null {
  try {
    const value = Number(window.localStorage.getItem(LAST_PARTNER_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function rememberPartner(id: number) {
  try {
    window.localStorage.setItem(LAST_PARTNER_KEY, String(id));
  } catch {
    // Хранилище недоступно: следующий вход начнётся с первого партнёра.
  }
}

/** Перезагрузка страницы после смены партнёра: у страниц много своего состояния (фильтры, выбранные строки), чище начать заново. */
export const reloadPage = { run: () => window.location.reload() };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [partner, setPartner] = useState<PartnerProfile | null>(null);

  // При открытии приложения выясняем, жива ли сессия: cookie браузер хранит сам.
  useEffect(() => {
    let cancelled = false;
    authApi
      .fetchMe()
      .then((me) => {
        if (cancelled) return;
        setPartner(me);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        setPartner(null);
        setStatus('anonymous');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Сессия закончилась посреди работы (любой метод API ответил 401): показываем форму входа.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Кэши списков принадлежат закончившейся сессии: очищаем до показа формы входа
      clearReturnsCache();
      clearOrdersCache();
      setPartner(null);
      setStatus('anonymous');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const signInWithCode = useCallback(async (email: string, code: string) => {
    await authApi.verifyCode(email, code);
    // Профиль берём отдельным запросом: в нём есть возможности партнёра.
    const me = await authApi.fetchMe();
    setPartner(me);
    setStatus('authenticated');
  }, []);

  const signInWithStudio2 = useCallback(async (ticket: string) => {
    const signed = await authApi.exchangeStudio2Ticket(ticket, lastPartnerId());
    rememberPartner(signed.id);
    clearReturnsCache();
    clearOrdersCache();
    const me = await authApi.fetchMe();
    setPartner(me);
    setStatus('authenticated');
  }, []);

  const switchPartner = useCallback(async (partnerId: number) => {
    await authApi.switchPartner(partnerId);
    rememberPartner(partnerId);
    clearReturnsCache();
    clearOrdersCache();
    reloadPage.run();
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error) {
      // Сессия уже могла истечь: тогда выходить не из чего, а локально выйти всё равно нужно.
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
    clearReturnsCache();
    clearOrdersCache();
    setPartner(null);
    setStatus('anonymous');
  }, []);

  const value = useMemo(
    () => ({ status, partner, signInWithCode, signInWithStudio2, switchPartner, signOut }),
    [status, partner, signInWithCode, signInWithStudio2, switchPartner, signOut]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth нужно вызывать внутри AuthProvider');
  return context;
}
