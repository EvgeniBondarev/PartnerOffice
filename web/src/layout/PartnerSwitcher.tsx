import { useEffect, useMemo, useState } from 'react';
import * as authApi from '../api/auth';
import type { PartnerSwitchItem } from '../api/auth';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../ui/Icon';
import { usePopover } from '../ui/usePopover';

/** Поиск по названию и почте без учёта регистра и «ё». */
export function matchesPartner(item: PartnerSwitchItem, query: string): boolean {
  const norm = (value: string) => value.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
  const q = norm(query.trim());
  return !q || norm(item.name).includes(q) || norm(item.email ?? '').includes(q);
}

/**
 * Переключатель партнёров в шапке для администратора Studio2 (как выбор компании в кабинете Ozon).
 * После выбора сессия переходит на другого партнёра и кабинет показывает его заказы, возвраты и начисления.
 */
export function PartnerSwitcher() {
  const { partner, switchPartner } = useAuth();
  const popover = usePopover();
  const [items, setItems] = useState<PartnerSwitchItem[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [switchingTo, setSwitchingTo] = useState<number | null>(null);

  // Список грузим при каждом открытии: владелец мог завести партнёра, пока кабинет открыт.
  useEffect(() => {
    if (!popover.open) return;
    const controller = new AbortController();
    setError(null);
    authApi
      .fetchPartners(controller.signal)
      .then(setItems)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof ApiError ? reason.message : 'Не удалось загрузить партнёров.');
      });
    return () => controller.abort();
  }, [popover.open]);

  const visible = useMemo(() => (items ?? []).filter((item) => matchesPartner(item, query)), [items, query]);

  const choose = async (item: PartnerSwitchItem) => {
    if (item.id === partner?.id) {
      popover.close();
      return;
    }
    setSwitchingTo(item.id);
    try {
      await switchPartner(item.id);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'Не удалось переключиться на партнёра.');
      setSwitchingTo(null);
    }
  };

  return (
    <div className="pa-switcher" ref={popover.rootRef}>
      <button
        ref={popover.buttonRef}
        type="button"
        className={`pa-switcher__button${popover.open ? ' pa-switcher__button--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={popover.open}
        title="Сменить партнёра"
        onClick={() => {
          setQuery('');
          popover.setOpen(!popover.open);
        }}
      >
        <span className="pa-switcher__current">{partner?.name}</span>
        <Icon name="ui-chevron-down" className="pa-switcher__chevron" />
      </button>
      {popover.open && (
        <div className="po-dropdown po-dropdown--500 pa-popover pa-switcher__popover">
          <div className="pa-popover__search">
            <input
              className="pa-popover__searchInput"
              type="search"
              placeholder="Поиск партнёра"
              aria-label="Поиск партнёра"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
          </div>
          {error && <div className="pa-switcher__note pa-switcher__note--error" role="alert">{error}</div>}
          {items === null && !error && <div className="pa-switcher__note" role="status">Загружаем партнёров…</div>}
          {items !== null && visible.length === 0 && <div className="pa-switcher__note">Никого не нашли</div>}
          <ul className="pa-switcher__list" role="listbox" aria-label="Партнёры">
            {visible.map((item) => {
              const current = item.id === partner?.id;
              return (
                <li key={item.id} role="option" aria-selected={current}>
                  <button
                    type="button"
                    className={`pa-switcher__item${current ? ' pa-switcher__item--current' : ''}`}
                    disabled={switchingTo !== null}
                    onClick={() => void choose(item)}
                  >
                    <span className="pa-switcher__text">
                      <span className="pa-switcher__name">{item.name}</span>
                      <span className="pa-switcher__meta">
                        {item.email ?? 'Почта не указана'}
                        {!item.isActive && <span className="pa-switcher__off"> · отключён</span>}
                      </span>
                    </span>
                    {switchingTo === item.id ? (
                      <span className="pa-spinner" aria-label="Переключаем" />
                    ) : (
                      current && <Icon name="ui-check" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
