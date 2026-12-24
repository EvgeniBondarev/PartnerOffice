import type { CSSProperties, ReactNode } from 'react';

export type StatusTone = 'success' | 'warning' | 'info' | 'negative' | 'neutral' | 'violet';

/**
 * Статус для чтения: тёмный текст на бледной подложке. Сплошной фон, крупное скругление и рамка — признаки кнопок,
 * поэтому здесь их нет. Если статус можно менять, StatusTag кладут внутрь кнопки с рамкой и стрелкой (ReturnMarkCell).
 * color — цвет «#rrggbb» из справочника Studio2: от него берётся только оттенок, читаемость задаёт statusColorStyle.
 */
export function StatusTag({ children, tone = 'neutral', color, title }: { children: ReactNode; tone?: StatusTone; color?: string | null; title?: string }) {
  return <span className={`pa-status pa-status--${tone}`} title={title} style={statusColorStyle(color)}>{children}</span>;
}

/** Бледный фон и тёмный текст того же оттенка. Серый остаётся серым; неизвестный формат цвета — undefined, тогда действует tone. */
export function statusColorStyle(color: string | null | undefined): CSSProperties | undefined {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color?.trim() ?? '');
  if (!match) return undefined;
  const hex = match[1].length === 3 ? [...match[1]].map((c) => c + c).join('') : match[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  const sum = max + Math.min(r, g, b);
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(sum - 1));
  const sector = delta === 0 ? 0 : max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  const hue = Math.round(sector * 60);
  const percent = (limit: number) => Math.round(Math.min(saturation, limit) * 100);
  return { backgroundColor: `hsl(${hue}, ${percent(0.85)}%, 93%)`, color: `hsl(${hue}, ${percent(0.8)}%, 25%)` };
}
