import type { ReactNode } from 'react';

/** Нейтральный бейдж дизайн-системы (badge.css) для артикулов. Статусы показывает StatusTag. */
export function Badge({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <div className="po-badge__badge po-badge__size-400 ozi-body-400-true po-badge__secondary po-badge__neutral" title={title}>
      <div className="po-badge__overlay" />
      <div className="po-truncate__truncate po-badge__label">{children}</div>
    </div>
  );
}
