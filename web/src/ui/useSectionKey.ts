import { useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

/**
 * Ключ настройки в браузере: своя у каждого пользователя (партнёр или сотрудник Studio2) и у каждого раздела
 * (первая часть адреса: orders, returns, accruals). Вкладки внутри раздела делят одну настройку.
 */
export function useSectionKey(setting: string): string {
  const { partner } = useAuth();
  const section = useLocation().pathname.split('/')[1];
  return `partner-office.${setting}:${partner?.staff ? `staff:${partner.staff.name ?? ''}` : partner?.id ?? ''}:${section}`;
}
