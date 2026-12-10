import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { studio2SsoUrl } from '../config';
import { Informer } from '../ui/Informer';

/** Тикет из адреса /sso#ticket=…. Фрагмент не уходит на сервер, поэтому тикет не попадает в журналы. */
export function readTicket(hash: string): string {
  return new URLSearchParams(hash.replace(/^#/, '')).get('ticket')?.trim() ?? '';
}

/**
 * Возврат из Studio2 после «Войти через Studio2»: обменивает одноразовый тикет на сессию кабинета.
 * Тикет читается один раз и сразу убирается из адресной строки и истории.
 */
export function StaffSsoPage() {
  const { signInWithStudio2 } = useAuth();
  const navigate = useNavigate();
  const [ticket] = useState(() => readTicket(window.location.hash));
  const [error, setError] = useState<string | null>(ticket ? null : 'В ссылке нет данных для входа. Откройте кабинет из Studio2 ещё раз.');
  // Тикет одноразовый: повторный запуск эффекта (StrictMode) не должен его тратить.
  const started = useRef(false);

  useEffect(() => {
    window.history.replaceState(window.history.state, '', window.location.pathname);
    if (!ticket || started.current) return;
    started.current = true;
    signInWithStudio2(ticket)
      .then(() => navigate('/', { replace: true }))
      .catch((reason: unknown) =>
        setError(reason instanceof ApiError ? reason.message : 'Не удалось войти через Studio2. Попробуйте ещё раз.')
      );
  }, [ticket, signInWithStudio2, navigate]);

  if (!error) {
    return (
      <div className="pa-splash" role="status" aria-live="polite">
        <img className="pa-splash__mark" src="/brand/partner-office-nav-64.png" alt="" />
        <span className="ozi-body-500">Входим через Studio2…</span>
      </div>
    );
  }

  return (
    <main className="pa-auth">
      <section className="pa-auth__card" aria-labelledby="sso-title">
        <h1 id="sso-title" className="pa-auth__title ozi-heading-500">Вход через Studio2</h1>
        <Informer kind="error">{error}</Informer>
        <div className="pa-auth__links">
          <a className="pa-link" href={studio2SsoUrl()}>
            Войти через Studio2 ещё раз
          </a>
          <Link className="pa-link" to="/login">
            Вход по почте
          </Link>
        </div>
      </section>
    </main>
  );
}
