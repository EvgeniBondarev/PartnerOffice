import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import * as authApi from '../api/auth';
import type { LockedResponse } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { CODE_LENGTH, normalizeCode, validateCode, validateEmail } from '../lib/validation';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Informer } from '../ui/Informer';
import { CodeField } from '../ui/CodeField';
import { studio2SsoUrl } from '../config';
import { TextField } from '../ui/TextField';

const INVALID_CODE = 'Неверный или просроченный код';
/** Пауза перед повторной отправкой кода совпадает с серверной (Studio2, PartnerAuthService.ResendPause). */
const RESEND_PAUSE_SECONDS = 60;
const REMEMBERED_EMAIL_KEY = 'partner-office.email';

function rememberedEmail(): string {
  try { return localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? ''; } catch { return ''; }
}

function rememberEmail(email: string) {
  try { localStorage.setItem(REMEMBERED_EMAIL_KEY, email); } catch { /* Хранилище может быть недоступно. */ }
}

type Step = 'email' | 'code';

const parseUtc = (value?: string): number => {
  if (!value) return NaN;
  return new Date(value.endsWith('Z') ? value : `${value}Z`).getTime();
};

/** Время окончания блокировки в виде «15:42». Сервер отдаёт UTC, показываем местное время. */
function formatLockTime(lockedUntilUtc?: string): string | null {
  const at = parseUtc(lockedUntilUtc);
  return Number.isNaN(at) ? null : new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

/** Ссылка из приглашения: /login?email=…&code=…. Параметры читаем один раз и убираем из адресной строки. */
function readInvite(params: URLSearchParams): { email: string; code: string } | null {
  const email = (params.get('email') ?? '').trim();
  if (!email) return null;
  return { email, code: normalizeCode(params.get('code') ?? '') };
}

export function LoginPage() {
  const { status, signInWithCode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  // Приглашение читаем в начальном состоянии: после очистки адреса значения остаются в форме.
  const [invite] = useState(() => readInvite(searchParams));
  // Studio2 вернула сюда пользователя, который не администратор (кнопка «Войти через Studio2»).
  const [ssoForbidden] = useState(() => searchParams.get('sso') === 'forbidden');
  const fromInvite = Boolean(invite && validateEmail(invite.email) === null && invite.code.length === CODE_LENGTH);

  const [step, setStep] = useState<Step>(fromInvite ? 'code' : 'email');
  const [savedEmail] = useState(rememberedEmail);
  const [email, setEmail] = useState(invite?.email ?? savedEmail);
  const [code, setCode] = useState(fromInvite ? invite!.code : '');
  const [organization, setOrganization] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeRejected, setCodeRejected] = useState(false);
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<{ at: number; text: string | null } | null>(null);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // Код из ссылки отправляем один раз: в режиме разработки React запускает эффекты дважды, а код одноразовый.
  const inviteSubmitted = useRef(false);
  const signInRef = useRef<((value: string) => Promise<void>) | null>(null);

  useEffect(() => {
    if (invite || ssoForbidden) setSearchParams({}, { replace: true });
    // Один раз при открытии: убираем из адресной строки почту и код из ссылки.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Название партнёра показываем только на шаге подтверждения, когда код уже запрошен (или пришёл по ссылке):
  // при вводе почты оно не подсказывается, чтобы форма не выдавала, какие почты заведены.
  useEffect(() => {
    setOrganization(null);
    const trimmed = email.trim();
    if (step !== 'code' || validateEmail(trimmed) !== null) return;
    const controller = new AbortController();
    authApi
      .lookupOrganization(trimmed, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setOrganization(result?.name ?? null);
      })
      .catch(() => {
        // Название лишь подсказка: при любой ошибке (сеть, лимит) просто не показываем его.
      });
    return () => controller.abort();
  }, [email, step]);

  // Кнопка снова включается сама, когда блокировка на сервере закончилась.
  useEffect(() => {
    if (!lockedUntil) return;
    const rest = lockedUntil.at - Date.now();
    if (rest <= 0) {
      setLockedUntil(null);
      return;
    }
    const timer = window.setTimeout(() => setLockedUntil(null), rest);
    return () => window.clearTimeout(timer);
  }, [lockedUntil]);

  // Секундомер повторной отправки тикает только пока пауза не кончилась.
  useEffect(() => {
    if (resendAt === null || resendAt <= Date.now()) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step]);

  // Ссылка из приглашения уже содержит код: входим сразу, без лишнего нажатия.
  useEffect(() => {
    if (!fromInvite || inviteSubmitted.current) return;
    inviteSubmitted.current = true;
    void signInRef.current?.(invite!.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (status === 'authenticated') return <Navigate to={from} replace />;

  const resendSeconds = resendAt === null ? 0 : Math.max(0, Math.ceil((resendAt - now) / 1000));

  const resetServerFeedback = () => {
    setCodeRejected(false);
    setServerMessage(null);
  };

  const applyLock = (data: LockedResponse | null) => {
    const at = parseUtc(data?.lockedUntilUtc);
    setLockedUntil({ at: Number.isNaN(at) ? Date.now() + 60_000 : at, text: formatLockTime(data?.lockedUntilUtc) });
  };

  const startResendPause = (seconds = RESEND_PAUSE_SECONDS) => {
    setResendAt(Date.now() + seconds * 1000);
    setNow(Date.now());
  };

  const onEmailChange = (value: string) => {
    setEmail(value);
    resetServerFeedback();
    // Пока ошибка показана, проверяем на каждый символ: она пропадает сразу, как поле исправлено.
    if (emailError) setEmailError(validateEmail(value));
  };

  /** Просит отправить код. Возвращает true, если можно показывать ввод кода. */
  const sendCode = async (trimmed: string): Promise<boolean> => {
    try {
      await authApi.requestCode(trimmed);
      startResendPause();
      return true;
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setServerMessage('Не удалось отправить код. Попробуйте ещё раз.');
      } else if (error.status === 429) {
        const data = error.data as LockedResponse | null;
        if (data?.lockedUntilUtc) {
          applyLock(data);
        } else {
          // Код уже отправляли меньше минуты назад: он действует, показываем ввод и ждём паузу.
          startResendPause(data?.retryAfterSeconds ?? RESEND_PAUSE_SECONDS);
          return true;
        }
      } else {
        setServerMessage(error.message);
      }
      return false;
    }
  };

  const onEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || lockedUntil) return;

    const trimmed = email.trim();
    setEmail(trimmed);
    const error = validateEmail(trimmed);
    setEmailError(error);
    if (error) {
      emailRef.current?.focus();
      return;
    }

    setSubmitting(true);
    resetServerFeedback();
    try {
      if (await sendCode(trimmed)) {
        setCode('');
        setCodeError(null);
        setStep('code');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const signIn = async (value: string) => {
    if (submitting || lockedUntil) return;
    const error = validateCode(value);
    setCodeError(error);
    if (error) {
      codeRef.current?.focus();
      return;
    }

    setSubmitting(true);
    resetServerFeedback();
    try {
      await signInWithCode(email.trim(), value);
      rememberEmail(email.trim());
      navigate(from, { replace: true });
    } catch (caught) {
      // Кнопки «Войти» нет, поэтому после любой неудачи поле очищается и ждёт новый ввод.
      setCode('');
      if (!(caught instanceof ApiError)) {
        setServerMessage('Не удалось войти. Попробуйте ещё раз.');
      } else if (caught.status === 401) {
        setCodeRejected(true);
      } else if (caught.status === 429) {
        applyLock(caught.data as LockedResponse | null);
      } else {
        setServerMessage(caught.message);
      }
    } finally {
      setSubmitting(false);
      window.setTimeout(() => codeRef.current?.focus(), 0);
    }
  };

  signInRef.current = signIn;

  const onCodeChange = (value: string) => {
    const digits = normalizeCode(value);
    setCode(digits);
    resetServerFeedback();
    setCodeError(null);
    // Шесть цифр введены или вставлены целиком: отправляем без кнопки.
    if (digits.length === CODE_LENGTH) void signIn(digits);
  };

  const onCodeSubmit = (event: FormEvent) => {
    event.preventDefault();
    void signIn(code);
  };

  const onResend = async () => {
    if (resending || resendSeconds > 0 || lockedUntil) return;
    setResending(true);
    resetServerFeedback();
    try {
      await sendCode(email.trim());
      setCode('');
      setCodeError(null);
      codeRef.current?.focus();
    } finally {
      setResending(false);
    }
  };

  const changeEmail = () => {
    setStep('email');
    setCode('');
    setCodeError(null);
    setLockedUntil(null);
    resetServerFeedback();
    window.setTimeout(() => emailRef.current?.focus(), 0);
  };

  const organizationBadge = organization && (
    <div className="pa-org" role="status">
      <Icon name="ui-check" size={16} className="pa-org__icon" />
      <span>
        Партнёр: <strong>{organization}</strong>
      </span>
    </div>
  );

  return (
    <main className="pa-auth">
      <div className="pa-auth__shape pa-auth__shape--top" aria-hidden="true" />
      <div className="pa-auth__shape pa-auth__shape--bottom" aria-hidden="true" />

      <section className="pa-auth__card" aria-labelledby="login-title">
        <div className="pa-brand pa-brand--login">
          <img className="pa-brand__mark pa-brand__mark--login" src="/brand/partner-package-login-256.png" alt="" />
          <span className="pa-brand__name">PartnerOffice</span>
        </div>

        <h1 id="login-title" className="pa-auth__title ozi-heading-500">Вход в кабинет партнёра</h1>
        {step === 'email' ? (
          <p className="pa-auth__lead ozi-body-500">
            Введите почту, на которую владелец отправил приглашение. Мы пришлём на неё код для входа.
          </p>
        ) : (
          <div className="pa-auth__sent">
            <p className="pa-auth__lead ozi-body-500">
              {fromInvite && resendAt === null ? (
                <>Открываем кабинет для <strong>{email}</strong> по коду из приглашения.</>
              ) : (
                <>
                  Мы отправили код на <strong>{email}</strong>. Он действует 10 минут. Если письма нет, загляните в папку «Спам».
                </>
              )}
            </p>
            {!(fromInvite && resendAt === null) && <img className="pa-auth__sentIllustration" src="/illustrations/email-code-sent.png" alt="" />}
          </div>
        )}

        {lockedUntil && (
          <Informer kind="warning" title="Слишком много неверных кодов">
            {lockedUntil.text ? `Вход откроется в ${lockedUntil.text}.` : 'Подождите немного и попробуйте снова.'} Если почта указана неверно, попросите владельца исправить её.
          </Informer>
        )}
        {ssoForbidden && (
          <Informer kind="warning" title="Вход через Studio2 только для администраторов">
            Ваша учётная запись Studio2 не администратор. Войдите по почте партнёра или попросите администратора выдать доступ.
          </Informer>
        )}
        {serverMessage && <Informer kind="error" illustration="/illustrations/email-send-failed.png">{serverMessage}</Informer>}

        {step === 'email' ? (
          <form className="pa-auth__form" onSubmit={onEmailSubmit} noValidate>
            <TextField
              label="Почта"
              name="email"
              type="email"
              inputMode="email"
              value={email}
              inputRef={emailRef}
              onValueChange={onEmailChange}
              onBlur={() => {
                const trimmed = email.trim();
                if (trimmed !== email) setEmail(trimmed);
                if (email.length > 0 || emailError) setEmailError(validateEmail(trimmed));
              }}
              error={emailError}
              hint="Например, name@company.ru"
              autoComplete="email"
              list="remembered-email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              readOnly={submitting}
            />
            <datalist id="remembered-email">
              {savedEmail && <option value={savedEmail} />}
            </datalist>
            <Button type="submit" size={600} fill loading={submitting} disabled={Boolean(lockedUntil)}>
              Получить код
            </Button>
          </form>
        ) : (
          <form className="pa-auth__form" onSubmit={onCodeSubmit} noValidate>
            {organizationBadge}
            <CodeField
              label="Код из письма"
              value={code}
              inputRef={codeRef}
              onValueChange={onCodeChange}
              error={codeRejected ? INVALID_CODE : codeError}
              hint="Введите 6 цифр, вход выполнится сам"
              disabled={submitting || Boolean(lockedUntil)}
              autoFocus
            />
            <div className="pa-code__status ozi-body-500" role="status" aria-live="polite">
              {submitting && (
                <>
                  <span className="pa-spinner pa-code__spinner" aria-hidden="true" />
                  Проверяем код…
                </>
              )}
            </div>
          </form>
        )}

        {step === 'email' && (
          <div className="pa-auth__staff">
            <span className="pa-auth__divider ozi-body-400">или</span>
            <a className="po-button__button po-button__size-500 ozi-body-500-true po-button__secondary po-button__fill pa-auth__studio2" href={studio2SsoUrl()}>
              <span className="po-button__overlay" />
              <span className="po-button__content">
                <span className="po-truncate__truncate po-button__text">Войти через Studio2</span>
              </span>
            </a>
            <span className="pa-auth__staffHint ozi-body-400">Для администраторов Studio2: доступ ко всем партнёрам</span>
          </div>
        )}

        <div className="pa-auth__links">
          {step === 'code' && (
            <>
              <button type="button" className="pa-link" onClick={onResend} disabled={resending || resendSeconds > 0 || Boolean(lockedUntil)}>
                {resendSeconds > 0 ? `Отправить код ещё раз через ${resendSeconds} с` : 'Отправить код ещё раз'}
              </button>
              <button type="button" className="pa-link" onClick={changeEmail}>
                Изменить почту
              </button>
            </>
          )}
          <button
            type="button"
            className="pa-link"
            onClick={() => setShowHelp((value) => !value)}
            aria-expanded={showHelp}
            aria-controls="login-help"
          >
            Не могу войти
          </button>
        </div>

        {showHelp && (
          <div id="login-help">
            <Informer kind="info" title="Доступ выдаёт владелец">
              Партнёры не регистрируются сами: владелец кабинета заводит партнёра и отправляет приглашение на его почту. Если приглашения нет или код не приходит, проверьте, что почта указана верно, и попросите владельца отправить приглашение ещё раз.
            </Informer>
          </div>
        )}
      </section>

      <footer className="pa-auth__footer ozi-body-300">PartnerOffice · кабинет партнёра</footer>
    </main>
  );
}
