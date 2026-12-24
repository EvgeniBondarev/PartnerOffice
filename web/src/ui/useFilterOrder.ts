import { useState } from 'react';
import { mergeOrder, sortByOrder } from '../lib/filterOrder';
import { useSectionKey } from './useSectionKey';

function readOrder(key: string): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Порядок блоков панели фильтров. Запоминается в браузере для пользователя и раздела (useSectionKey).
 * `ids` — показываемые сейчас блоки в исходном порядке; возвращает их в выбранном порядке и функцию сохранения.
 */
export function useFilterOrder(ids: string[]): [string[], (visible: string[]) => void] {
  const key = useSectionKey('filters-order');
  const [saved, setSaved] = useState(() => readOrder(key));
  return [sortByOrder(saved, ids), (visible: string[]) => {
    const next = mergeOrder(saved, ids, visible);
    setSaved(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* хранилище недоступно: порядок живёт до перезагрузки */ }
  }];
}
