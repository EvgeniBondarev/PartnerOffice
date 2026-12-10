import { request } from './client';

export interface PartnerProfile {
  id: number;
  name: string;
  /** Почта, на которую приходят коды входа. */
  email: string | null;
  /** Коды возможностей, которые включил владелец (LabelPrint, Assemble, TrackNumber). Просмотр заказов доступен всегда. */
  permissions?: Array<number | string>;
  /** Не null, если кабинет открыл администратор Studio2: он может переключаться между партнёрами. */
  staff?: { name: string | null } | null;
}

/** Партнёр в переключателе администратора Studio2. */
export interface PartnerSwitchItem {
  id: number;
  name: string;
  email: string | null;
  isActive: boolean;
}

/** Тело ответа 429: блокировка после неверных кодов (lockedUntilUtc) или слишком частый запрос кода (retryAfterSeconds). */
export interface LockedResponse {
  error: string;
  lockedUntilUtc?: string;
  retryAfterSeconds?: number;
}

const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body), signal });

/** Название организации по точной почте партнёра. Для незнакомой почты name = null. */
export const lookupOrganization = (email: string, signal?: AbortSignal) =>
  post<{ name: string | null }>('/partner-api/auth/lookup', { email: email.trim() }, signal);

/** Просит сервер отправить код на почту. Ответ 202 одинаков для любой почты. */
export const requestCode = (email: string) => post<null>('/partner-api/auth/code/request', { email: email.trim() });

/** Входит по коду из письма. Пробелы в коде сервер игнорирует. */
export const verifyCode = (email: string, code: string) =>
  post<{ id: number; name: string; email: string }>('/partner-api/auth/code/verify', { email: email.trim(), code });

export const logout = () => request<null>('/partner-api/auth/logout', { method: 'POST' });

export const fetchMe = () => request<PartnerProfile>('/partner-api/auth/me');

/** Обменивает одноразовый тикет из Studio2 на сессию кабинета. partnerId — последний выбранный партнёр, если он есть. */
export const exchangeStudio2Ticket = (ticket: string, partnerId?: number | null) =>
  post<{ id: number; name: string }>('/partner-api/auth/studio2/exchange', { ticket, partnerId: partnerId ?? null });

/** Все партнёры для переключателя (только для администратора Studio2). */
export const fetchPartners = (signal?: AbortSignal) => request<PartnerSwitchItem[]>('/partner-api/auth/partners', { signal });

/** Переключает администратора Studio2 в кабинет другого партнёра. */
export const switchPartner = (partnerId: number) => post<{ id: number; name: string }>('/partner-api/auth/switch', { partnerId });
