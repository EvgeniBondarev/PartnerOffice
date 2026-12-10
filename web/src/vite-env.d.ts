/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Адрес API Studio2 (без завершающего слэша). Пусто — тот же origin. */
  readonly VITE_API_BASE_URL?: string;
  /** Адрес Studio2 для входа администраторов (кнопка «Войти через Studio2»). По умолчанию https://studio2.mpsuper.ru. */
  readonly VITE_STUDIO2_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
