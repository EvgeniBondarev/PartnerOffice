import { render, screen } from '@testing-library/react';
import { StatusTag, statusColorStyle } from '../ui/StatusTag';

const parse = (value: unknown) => String(value).match(/[\d.]+/g)!.map(Number);
/** Относительная яркость hsl-цвета по WCAG. */
const luminance = ([h, s, l]: number[]) => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
};

describe('StatusTag', () => {
  it('рисует статус текстом, а не кнопкой', () => {
    render(<StatusTag tone="success">Отгружен</StatusTag>);
    expect(screen.getByText('Отгружен')).toHaveClass('pa-status--success');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('цвет сервера: бледный фон и тёмный текст читаются при любом оттенке', () => {
    const levels = ['00', '55', 'aa', 'ff'];
    for (const r of levels) for (const g of levels) for (const b of levels) {
      const style = statusColorStyle(`#${r}${g}${b}`)!;
      const contrast = (luminance(parse(style.backgroundColor)) + 0.05) / (luminance(parse(style.color)) + 0.05);
      expect(contrast, `#${r}${g}${b}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('сохраняет оттенок справочника, серый оставляет серым, непонятный цвет пропускает', () => {
    expect(parse(statusColorStyle('#DCFCE7')!.color)[0]).toBe(141);
    expect(statusColorStyle('#0f0')).toEqual(statusColorStyle('#00ff00'));
    expect(parse(statusColorStyle('#cccccc')!.color)[1]).toBe(0);
    expect(statusColorStyle('red')).toBeUndefined();
    expect(statusColorStyle(null)).toBeUndefined();
  });
});
