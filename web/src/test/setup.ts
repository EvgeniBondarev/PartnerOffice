import '@testing-library/jest-dom/vitest';

import { afterEach, beforeEach } from 'vitest';
import { clearReturnsCache } from '../returns/ReturnsPage';

// Кэш списков возвратов живёт между переходами по вкладкам; между тестами его очищаем.
afterEach(() => clearReturnsCache());

// Панель фильтров по умолчанию скрыта; тесты страниц работают с раскрытой (партнёр из helpers, id 1).
// Само скрытие и запоминание проверяет filter-panel.test.tsx.
beforeEach(() => window.localStorage.setItem('partner-office.filters-open:1', '1'));
