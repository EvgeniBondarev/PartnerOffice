import { useState } from 'react';
import { useSectionKey } from './useSectionKey';

/**
 * Раскрыта ли боковая панель фильтров на широком экране. По умолчанию скрыта; выбор запоминается в браузере
 * для пользователя и раздела (useSectionKey).
 */
export function usePanelOpen(): [boolean, (open: boolean) => void] {
  const key = useSectionKey('filters-open');
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem(key) === '1'; } catch { return false; }
  });
  return [open, (next: boolean) => {
    setOpen(next);
    try { window.localStorage.setItem(key, next ? '1' : '0'); } catch { /* хранилище недоступно: выбор живёт до перезагрузки */ }
  }];
}
