/**
 * Адрес API Studio2. Пусто — запросы идут на тот же origin (в разработке их проксирует Vite на локальную Studio2).
 * Задаётся переменной VITE_API_BASE_URL: .env.development, .env.production или .env.local.
 */
export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

/**
 * Адрес Studio2 для входа администраторов. Studio2 проверяет, что пользователь — администратор, и возвращает
 * в кабинет с одноразовым тикетом (страница /sso). Задаётся VITE_STUDIO2_URL.
 */
export const STUDIO2_URL: string = (import.meta.env.VITE_STUDIO2_URL ?? 'https://studio2.mpsuper.ru').trim().replace(/\/+$/, '');

/** Адрес, с которого начинается вход через Studio2. */
export const studio2SsoUrl = (base: string = STUDIO2_URL): string => `${base}/PartnerOffice/Sso/Start`;

/** Полный адрес метода API. База передаётся параметром, чтобы функцию можно было проверить без переменных окружения. */
export const apiUrl = (path: string, base: string = API_BASE_URL): string => `${base}${path}`;
