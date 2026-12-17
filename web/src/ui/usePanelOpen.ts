import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';

/**
 * Раскрыта ли боковая панель фильтров на широком экране. По умолчанию скрыта; выбор запоминается в браузере
 * отдельно для каждого пользователя (партнёр или сотрудник Studio2) и общий для всех страниц со списками.
 */
export function usePanelOpen(): [boolean, (open: boolean) => void] {
  const { partner } = useAuth();
  const key = `partner-office.filters-open:${partner?.staff ? `staff:${partner.staff.name ?? ''}` : partner?.id ?? ''}`;
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem(key) === '1'; } catch { return false; }
  });
  return [open, (next: boolean) => {
    setOpen(next);
    try { window.localStorage.setItem(key, next ? '1' : '0'); } catch { /* хранилище недоступно: выбор живёт до перезагрузки */ }
  }];
}
