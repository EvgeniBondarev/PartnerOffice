import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { downloadAccrualsExcel, fileNameFrom, getAccrualSummary, listAccruals, type AccrualSummary } from '../api/accruals';
import { json, mockApi, renderApp } from './helpers';

// Матчеры testing-library схлопывают пробелы, неразрывный в том числе: сверяем как обычный, сырой текст — отдельно.
const NBSP = ' ';

function summary(patch: Partial<AccrualSummary> = {}): AccrualSummary {
  return {
    enabled: true,
    formula: { percent: 5, lowThreshold: 5000, midThreshold: 20000, midFixed: 250, highFixed: 500, description: '5 % до 5 000 ₽ · 250 ₽ до 20 000 ₽ · 500 ₽ дороже' },
    from: '2026-12-01',
    to: '2026-12-10',
    period: { amount: 2577.9, count: 35 },
    yesterday: { amount: 873.05, count: 13 },
    month: { amount: 2577.9, count: 35 },
    total: { amount: 2577.9, count: 35 },
    days: [{ date: '2026-12-09', count: 13, amount: 873.05 }],
    ...patch
  };
}

const ME = { '/partner-api/auth/me': () => json({ id: 1, name: 'РБ', email: 'rb@example.ru', permissions: [] }) };

describe('Начисления в шапке', () => {
  it('показывает сумму за текущий месяц рядом с именем: 2 577,90 ₽', async () => {
    const calls = mockApi({ ...ME, '/partner-api/accruals/summary': () => json(summary()) });
    renderApp('/');

    const block = await screen.findByTestId('header-accruals');
    expect(block).toHaveTextContent(`За декабрь 2${NBSP}577,90${NBSP}₽`);
    // Сумма не переносится: в тысячах и перед ₽ неразрывные пробелы.
    expect(block.querySelector('.pa-header-accruals__amount')!.textContent).toBe('2\u00a0577,90\u00a0₽');
    expect(screen.getByRole('link', { name: /^Начислено за декабрь: 2\s577,90\s₽\. Открыть начисления$/ })).toHaveAttribute('href', '/accruals');
    // Сумма стоит в шапке перед именем партнёра.
    const header = block.closest('header')!;
    expect(header.textContent!.indexOf('577,90')).toBeLessThan(header.textContent!.indexOf('РБ'));
    expect(calls.some((c) => c.url === '/partner-api/accruals/summary')).toBe(true);
  });

  it('по наведению раскрывает месяц, вчера и всего', async () => {
    mockApi({ ...ME, '/partner-api/accruals/summary': () => json(summary({ total: { amount: 10500, count: 120 } })) });
    renderApp('/');
    const user = userEvent.setup();
    await user.hover(await screen.findByTestId('header-accruals'));
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('35 заказов');
    expect(tip).toHaveTextContent(`Вчера: 873,05${NBSP}₽ · 13 заказов`);
    expect(tip).toHaveTextContent(`Всего: 10${NBSP}500,00${NBSP}₽`);
    // Все три суммы в подсказке выделены зелёным.
    expect(tip.querySelectorAll('.pa-header-accruals__tip-amount')).toHaveLength(3);
  });

  it('нулевой месяц при включённых начислениях показывает 0,00 ₽', async () => {
    mockApi({ ...ME, '/partner-api/accruals/summary': () => json(summary({ month: { amount: 0, count: 0 }, total: { amount: 0, count: 0 } })) });
    renderApp('/');
    expect(await screen.findByTestId('header-accruals')).toHaveTextContent(`0,00${NBSP}₽`);
  });

  it('скрыта, если начисления выключены и их не было', async () => {
    mockApi({ ...ME, '/partner-api/accruals/summary': () => json(summary({ enabled: false, month: { amount: 0, count: 0 }, total: { amount: 0, count: 0 } })) });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Главная' });
    await waitFor(() => expect(screen.queryByTestId('header-accruals')).not.toBeInTheDocument());
  });

  it('ошибка сервера не ломает шапку', async () => {
    mockApi({ ...ME, '/partner-api/accruals/summary': () => json({ error: 'boom' }, 500) });
    renderApp('/');
    await screen.findByRole('heading', { name: 'Главная' });
    expect(screen.getByText('РБ')).toBeInTheDocument();
    expect(screen.queryByTestId('header-accruals')).not.toBeInTheDocument();
  });
});

describe('API начислений', () => {
  it('собирает адреса сводки и списка, пустые параметры не передаёт', async () => {
    const calls = mockApi({
      '/partner-api/accruals/summary?*': () => json(summary()),
      '/partner-api/accruals?*': () => json({ items: [], total: 0, page: 2, pageSize: 50, amount: 0, from: '2026-12-01', to: '2026-12-10' })
    });
    await getAccrualSummary({ from: '2026-12-01', to: '2026-12-10' });
    await listAccruals({ from: '2026-12-01', search: '  87ZB34 ', page: 2, pageSize: 50 });
    expect(calls.map((c) => c.url)).toEqual([
      '/partner-api/accruals/summary?from=2026-12-01&to=2026-12-10',
      '/partner-api/accruals?from=2026-12-01&search=87ZB34&page=2&pageSize=50'
    ]);
  });

  it('скачивает Excel и берёт имя файла из Content-Disposition', async () => {
    const name = 'Начисления_РБ_01.12.2026-10.12.2026.xlsx';
    const calls = mockApi({
      '/partner-api/accruals/excel?*': () => ({
        status: 200,
        file: new Uint8Array([80, 75, 3, 4]),
        headers: { 'Content-Disposition': `attachment; filename="file.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}` }
      })
    });
    const result = await downloadAccrualsExcel({ from: '2026-12-01', to: '2026-12-10' });
    expect(result.fileName).toBe(name);
    expect(calls[0].url).toBe('/partner-api/accruals/excel?from=2026-12-01&to=2026-12-10');
  });

  it('имя файла без заголовка — запасное', () => {
    expect(fileNameFrom(new Headers(), 'Начисления.xlsx')).toBe('Начисления.xlsx');
    expect(fileNameFrom(new Headers({ 'Content-Disposition': 'attachment; filename=a.xlsx' }), 'x')).toBe('a.xlsx');
  });
});
