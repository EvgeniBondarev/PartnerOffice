import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAccrualSummary, type AccrualSummary } from '../api/accruals';
import { formatMoney } from '../lib/format';
import { Tooltip } from '../ui/Tooltip';

/** Как часто перечитывать сумму, пока вкладка открыта: начисления появляются раз в сутки, но джоб может прийти в любой момент. */
const REFRESH_MS = 5 * 60_000;

/** При возврате на вкладку перечитываем не чаще раза в минуту. */
const FOCUS_REFRESH_MS = 60_000;

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const orders = (n: number) => `${n.toLocaleString('ru-RU')} ${plural(n, 'заказ', 'заказа', 'заказов')}`;

/** «декабрь» из «2026-12-01»; сервер отдаёт период текущего месяца по Москве. */
function monthOf(day: string): string {
  const month = Number(day.slice(5, 7));
  return MONTHS[month - 1] ?? 'месяц';
}

/**
 * Начислено партнёру за текущий месяц — в шапке рядом с именем, перед разделителем (брендбук, раздел 5:
 * …spacer · значки · разделитель · пользователь). Нажатие открывает раздел «Начисления». Нет начислений и они выключены, сервер старый или недоступен —
 * блока нет: шапка не должна ломаться из-за дополнительной цифры.
 */
export function HeaderAccruals() {
  const [summary, setSummary] = useState<AccrualSummary | null>(null);
  const loadedAt = useRef(0);

  useEffect(() => {
    let controller: AbortController | null = null;

    const load = () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      loadedAt.current = Date.now();
      getAccrualSummary({}, current.signal)
        .then((data) => {
          if (!current.signal.aborted) setSummary(data);
        })
        .catch(() => {
          // Сумма в шапке необязательна: ошибку не показываем, остаётся прошлое значение или ничего.
        });
    };

    const onFocus = () => {
      if (Date.now() - loadedAt.current >= FOCUS_REFRESH_MS) load();
    };

    load();
    const timer = window.setInterval(load, REFRESH_MS);
    window.addEventListener('focus', onFocus);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  if (!summary || (!summary.enabled && summary.total.count === 0)) return null;

  const month = monthOf(summary.from);
  const label = `Начислено за ${month}: ${formatMoney(summary.month.amount)}`;
  const details = (
    <span className="pa-header-accruals__tip">
      <span className="pa-header-accruals__tip-title">Начислено за {month}</span>
      <span>
        <span className="pa-header-accruals__tip-amount">{formatMoney(summary.month.amount)}</span> · {orders(summary.month.count)}
      </span>
      <span>
        Вчера: <span className="pa-header-accruals__tip-amount">{formatMoney(summary.yesterday.amount)}</span> · {orders(summary.yesterday.count)}
      </span>
      <span>Всего: <span className="pa-header-accruals__tip-amount">{formatMoney(summary.total.amount)}</span></span>
      {!summary.enabled && <span>Новые начисления приостановлены</span>}
    </span>
  );

  return (
    <>
      <Tooltip text={label} content={details} width={280} interactive>
        <Link className="pa-header-accruals" to="/accruals" aria-label={`${label}. Открыть начисления`} data-testid="header-accruals">
          <span className="pa-header-accruals__label">За {month}</span>{' '}
          <span className="pa-header-accruals__amount">{formatMoney(summary.month.amount)}</span>
        </Link>
      </Tooltip>
      <span className="po-header__sep" aria-hidden="true" />
    </>
  );
}
