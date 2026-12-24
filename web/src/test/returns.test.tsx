import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toIsoDate } from '../lib/format';
import { json, mockApi, renderApp } from './helpers';

describe('Возвраты', () => {
  it('показывает только варианты, присутствующие на всей вкладке', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [{ id: 12, client_id: '1', name: 'Товар А', qty: 1 }], total: 100, page: 1, page_size: 50, snapshot_at: null, partial: false,
        cabinets: [{ id: 1, name: 'Кабинет А', ozonClientId: '1' }], suppliers: ['Поставщик А'],
        facets: { client_ids: ['1'], statuses: ['ReceivedBySeller'], marks: ['pending'], mark_subs: [], reviews: [] } })
    });
    renderApp('/returns/received');
    expect(await screen.findByLabelText('Кабинет А')).toBeInTheDocument();
    expect(screen.getByLabelText('Ожидает')).toBeInTheDocument();
    expect(screen.queryByLabelText('Принят')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('На разборе')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Кабинет А')).toBeInTheDocument();
    expect(screen.getByLabelText('Поставщик А')).toBeInTheDocument();
  });

  it('показывает разрешённый раздел и отправляет фильтр', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: 'a@example.test', permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [{ id: 12, client_id: '1', name: 'Товар А', status_name: 'В пути', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: true })
    });
    renderApp('/returns/waiting');
    expect(await screen.findByText('Товар А')).toBeInTheDocument();
    expect(screen.getByText(/Не все кабинеты обновились/)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Название пункта'), 'Минск');
    await waitFor(() => expect(calls.some(c => c.url.includes('pvz=%D0%9C%D0%B8%D0%BD%D1%81%D0%BA'))).toBe(true));
  });

  it('показывает миниатюру товара из Studio2', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [{ id: 12, client_id: '1', sku: 777, name: 'Товар А', image_url: 'https://cdn1.ozone.ru/s3/folder/pic.jpg', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/waiting');
    const image = await screen.findByRole('img', { name: 'Товар А' });
    expect(image).toHaveAttribute('src', 'https://ir.ozone.ru/s3/folder/c100/pic.jpg');
  });

  it('не запрашивает возвраты без разрешения', async () => {
    const calls = mockApi({ '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [] }) });
    renderApp('/returns/waiting');
    expect(await screen.findByText('Нет доступа')).toBeInTheDocument();
    expect(calls.some(c => c.url.startsWith('/partner-api/returns'))).toBe(false);
  });

  it('показывает FBO-коробку и её идентификатор', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [{ key: 'fbo:one', return_type: 'fbo', id: null, client_id: '1', box_id: 42, name: 'Товар FBO', status: 'ArrivedAtReturnPlace', status_name: 'В пункте выдачи', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/waiting');
    expect(await screen.findByText('Товар FBO')).toBeInTheDocument();
    expect(screen.getByText('boxId 42')).toBeInTheDocument();
    expect(screen.getByText('Коробка FBO')).toBeInTheDocument();
  });

  it('коробка пары FBS → FBO: одна строка со значком, отправлением возврата, поставщиком и историей', async () => {
    const box = { key: 'fbo:pair', return_type: 'fbo', id: null, client_id: '1', box_barcode: 'ii19021072836', name: 'Маховик LUK', offer_id: '415043910=LUK',
      status: 'ReceivedBySeller', status_name: 'Получена', qty: 1, mark: 'accepted', schema: ['FBS', 'FBO'], supplier: 'Фиктивно',
      pair: { schema: 'FBS', posting_number: '31464102-0734-1', reason: 'Покупатель отменил заказ', removal_id: '33391897', link: 'unique' },
      history: [
        { when: '30.08.2026 17:53', kind: 'ozon', text: '**Заказ отменён**: Покупатель отменил заказ. Создан возврат FBS по отправлению [[31464102-0734-1]]' },
        { when: '03.09.2026 → 27.10.2026', kind: 'fbo', text: '**Переход FBS → FBO.** Ozon оприходовал возврат в свой сток как «Доступно к продаже» на складе {{ПУШКИНО_2_РФЦ}}' },
      ] };
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [box], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/received');
    expect(await screen.findByText('Маховик LUK')).toBeInTheDocument();
    expect(screen.getByLabelText('Схема: FBS → FBO')).toBeInTheDocument();
    expect(screen.getByText('31464102-0734-1')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Фиктивно')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Поставщик' })).toBeInTheDocument();
    expect(screen.getByText('Покупатель отменил заказ')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'История позиции' }));
    const dialog = await screen.findByRole('dialog', { name: 'История позиции' });
    expect(within(dialog).getByText('03.09.2026 → 27.10.2026')).toBeInTheDocument();
    expect(within(dialog).getByText('Заказ отменён').tagName).toBe('B');
    expect(within(dialog).getByText('ПУШКИНО_2_РФЦ')).toHaveClass('pa-hist__place');
    expect(within(dialog).getByText('«Доступно к продаже»')).toHaveClass('pa-hist__status');
  });

  it('показывает штрихкод FBS рядом со связанной коробкой FBO', async () => {
    const box = { key: 'fbo:pair', return_type: 'fbo', id: null, client_id: '1', box_id: 20258129493,
      name: 'Кожух тормозного диска', status: 'ReceivedBySeller', status_name: 'Получена', qty: 1,
      schema: ['FBS', 'FBO'], pair: { schema: 'FBS', posting_number: '10956078-0845-1', barcode: 'ii11826954104', link: 'unique' } };
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [box], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/received');
    expect(await screen.findByText('ii11826954104')).toBeInTheDocument();
    expect(screen.getByText('boxId 20258129493')).toBeInTheDocument();
    expect(screen.getByText('10956078-0845-1')).toBeInTheDocument();
  });

  it('FBO-возврат повторной продажи: номер FBS для Studio2, FBO строкой ниже, история с обоими номерами у статуса', async () => {
    const row = { key: 'fbs:370459:1002139840', return_type: 'fbs', id: 1002139840, client_id: '370459', posting_number: '88010580-0320-1',
      name: 'Основная фара DEPO 21211H6LLDEM', offer_id: '21211H6LLDEM=DEP', status: 'ReceivedBySeller', status_name: 'Получен', qty: 1,
      mark: 'accepted', schema: ['FBS', 'FBO'], supplier: 'Юрал',
      pair: { schema: 'FBS', posting_number: '93696056-0024-2', reason: 'Покупатель отменил заказ', status_name: 'На складе Ozon',
              removal_id: '', resale_posting: '88010580-0320-1', link: 'resale' },
      history: [
        { when: '05.03.2026 10:37', kind: 'ozon', text: '**Заказ отменён**: Покупатель отменил заказ. Создан возврат FBS по отправлению [[93696056-0024-2]]' },
        { when: '07.03.2026 → 04.09.2026', kind: 'fbo', text: '**Переход FBS → FBO.** Возврат FBS по отправлению [[93696056-0024-2]] остался в остатках Ozon, товар продан повторно по FBO — отправление [[88010580-0320-1]]' },
      ] };
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ items: [row], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/received');
    expect(await screen.findByText('Основная фара DEPO 21211H6LLDEM')).toBeInTheDocument();
    // главный номер строки — FBS (по нему заказ в Studio2), с меткой FBS
    expect(screen.getByLabelText('Скопировать номер отправления FBS 93696056-0024-2')).toBeInTheDocument();
    expect(screen.getByText('93696056-0024-2')).toBeInTheDocument();
    expect(screen.getByText('FBS', { selector: '.pa-returns__side' })).toBeInTheDocument();
    expect(screen.getByLabelText('Скопировать номер отправления FBO 88010580-0320-1')).toBeInTheDocument();
    expect(screen.getByText('88010580-0320-1')).toBeInTheDocument();
    expect(screen.getByText('по заказу FBS')).toBeInTheDocument();
    expect(screen.getByText('повторная продажа')).toBeInTheDocument();
    // кнопка истории — рядом со статусом Ozon, не в колонке приёмки и не в товаре
    const history = screen.getByRole('button', { name: 'История позиции' });
    const statusBox = history.closest('.pa-returns__status-box');
    expect(statusBox).not.toBeNull();
    expect(within(statusBox as HTMLElement).getByText('Получен')).toBeInTheDocument();
    expect(history.closest('.pa-returns__mark-box')).toBeNull();
    expect(history.closest('.pa-returns__product')).toBeNull();
    await userEvent.click(history);
    const dialog = await screen.findByRole('dialog', { name: 'История позиции' });
    expect(within(dialog).getByText(/отправление FBS/)).toHaveTextContent('отправление FBS 93696056-0024-2 → FBO 88010580-0320-1');
    expect(within(dialog).getByText('07.03.2026 → 04.09.2026')).toBeInTheDocument();
  });

  it('пока жив поток событий, список не перечитывается по таймеру; поток упал — опрос возвращается', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const streams: { onopen: (() => void) | null; onerror: (() => void) | null }[] = [];
    vi.stubGlobal('EventSource', class {
      onopen: (() => void) | null = null; onerror: (() => void) | null = null;
      constructor() { streams.push(this); }
      addEventListener() { /* событий ревизии в этом тесте нет */ }
      close() { /* nothing */ }
    });
    try {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json({ items: [{ key: 'fbs:1:1', id: 1, client_id: '1', name: 'Товар А', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false, revision: 'r1' }),
        '/partner-api/returns/counts': () => json({ counts: { waiting: 1, received: 0, shelf: 0, supplier: 0, us: 0 } })
      });
      renderApp('/returns/waiting');
      expect(await screen.findByText('Товар А')).toBeInTheDocument();
      await waitFor(() => expect(streams.length).toBeGreaterThan(0));
      const lists = () => calls.filter(c => c.url.startsWith('/partner-api/returns?') && c.url.includes('pageSize=50')).length;
      act(() => streams.at(-1)!.onopen?.());
      const before = lists();
      await vi.advanceTimersByTimeAsync(31_000);
      expect(lists()).toBe(before);                       // поток жив — таймер молчит
      act(() => streams.at(-1)!.onerror?.());
      await vi.advanceTimersByTimeAsync(16_000);
      await waitFor(() => expect(lists()).toBeGreaterThan(before));
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('метки связи: «часть заказа» и «по очереди» с определением при наведении', async () => {
    const row = (key: string, link: string, posting: string) => ({ key, return_type: 'fbo', id: null, client_id: '1', box_barcode: key, name: `Товар ${link}`,
      status: 'ReceivedBySeller', status_name: 'Получена', qty: 1, mark: 'pending', schema: ['FBS', 'FBO'], pair: { schema: 'FBS', posting_number: posting, link } });
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [row('b1', 'posting', 'P-1'), row('b2', 'queue', 'P-2'), row('b3', 'unique', 'P-3')], total: 3, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/received');
    const part = await screen.findByText('часть заказа');
    expect(screen.getByText('по очереди')).toBeInTheDocument();
    expect(screen.getAllByText(/^(часть заказа|по очереди)$/)).toHaveLength(2);   // у однозначной пары метки нет
    await userEvent.hover(part);
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Часть заказа: в заказе было несколько штук');
    await userEvent.unhover(part);
    await userEvent.hover(screen.getByText('по очереди'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('По очереди: у этого товара в кабинете несколько возвратов из разных заказов');
  });

  it('на полке колонки «Статус Ozon» нет: кнопка истории остаётся в товаре', async () => {
    const row = { key: 'fbs:1:12', return_type: 'fbs', id: 12, client_id: '1', name: 'Шрус NAKAYAMA', posting_number: '0104848991-0347-1', qty: 1,
      decision: { outcome: 'shelf', status: 'on_shelf', status_name: 'На полке', warehouse: 'ГОМЕЛЬ — партнёр' },
      history: [{ when: '05.03.2026 10:37', kind: 'ozon', text: '**Заказ отменён**' }] };
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [row], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/shelf');
    expect(await screen.findByText('Шрус NAKAYAMA')).toBeInTheDocument();
    const history = screen.getByRole('button', { name: 'История позиции' });
    expect(history.closest('.pa-returns__product')).not.toBeNull();
    expect(history.closest('.pa-returns__status-box')).toBeNull();
  });

  it('«Возврат на склад»: в истории видны шаги перемещения', async () => {
    const row = { key: 'fbo:1:13', return_type: 'fbo', id: 13, client_id: '1', name: 'Трос STELLOX', qty: 1,
      decision: { outcome: 'us', status: 'transfer_accepted', status_name: 'Перемещение принято', warehouse: 'Основной склад M1' },
      history: [{ when: '23.12.2026 13:27', kind: 'transfer', text: '**Перемещение создано** [[№НФY1-005698]] на склад {{Основной склад M1}}' },
        { when: '23.12.2026 13:43', kind: 'transfer', text: '**Перемещение отправлено**: трек-номер [[T-1]]' }] };
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [row], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/warehouse');
    await userEvent.click(await screen.findByRole('button', { name: 'История позиции' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Перемещение')).toHaveClass('pa-hist--transfer');
    expect(within(dialog).getByText('Перемещение отправлено').closest('tr')).toHaveClass('pa-hist--transfer');
    expect(within(dialog).getByText('T-1')).toBeInTheDocument();
  });

  it('строка без новых полей показывается как раньше, без истории', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [{ id: 12, client_id: '1', name: 'Товар А', status_name: 'В пути', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/waiting');
    expect(await screen.findByText('Товар А')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'История позиции' })).not.toBeInTheDocument();
  });

  it('«Полка»: ссылка из заказов открывает список с готовым поиском по артикулу и фильтром «На полке»', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [], total: 0, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/shelf?stock=on_shelf&search=1091239%3DQKB');
    expect(await screen.findByRole('searchbox', { name: 'Поиск возвратов' })).toHaveValue('1091239=QKB');
    await waitFor(() => expect(calls.some(c => {
      const q = new URL(c.url, 'http://test').searchParams;
      return q.get('search') === '1091239=QKB' && q.get('stock') === 'on_shelf';
    })).toBe(true));
  });

  it('ищет при вводе и позволяет выбрать подсказку FBO клавиатурой', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ items: [{ key: 'fbo:one', return_type: 'fbo', id: null, client_id: '1', box_id: 424242, name: 'Фильтр', offer_id: 'FILTER-123', status: 'ArrivedAtReturnPlace', status_name: 'В пункте выдачи', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/waiting');
    await screen.findByText('boxId 424242');
    const user = userEvent.setup();
    const search = screen.getByRole('searchbox', { name: 'Поиск возвратов' });
    await user.type(search, 'FIL');
    const list = await screen.findByRole('listbox', { name: 'Подсказки по возвратам' });
    expect(within(list).getByRole('option')).toHaveTextContent('FILTER-123');
    expect(calls.some(c => c.url.includes('search=FIL'))).toBe(true);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(search).toHaveValue('FILTER-123');
    await waitFor(() => expect(calls.some(c => c.url.includes('search=FILTER-123'))).toBe(true));
    expect(screen.queryByRole('listbox', { name: 'Подсказки по возвратам' })).not.toBeInTheDocument();
    await user.clear(search);
    await waitFor(() => {
      const url = calls.filter(c => c.url.startsWith('/partner-api/returns?')).at(-1)?.url;
      expect(new URLSearchParams(url?.split('?')[1]).get('search')).toBe('');
    });
  });

  const received = (extra = {}) => ({ items: [{ key: 'fbs:1:12', return_type: 'fbs', id: 12, client_id: '1', name: 'Товар А', status: 'ReceivedBySeller', status_name: 'Получен', qty: 1, mark: 'pending', ...extra }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false });

  it('нет статуса «Принято в 1С» и фильтра «Учёт в 1С»: перемещённый на склад партнёра возврат приходит уже на «Полке»', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json(received({ mark: 'accepted', onec: { status: 'accepted', number: 'НФY1-005057', at: '2026-11-04T06:16:00' } }))
    });
    renderApp('/returns/received?onec=accepted');
    await screen.findByText('Товар А');
    const region = screen.getByRole('region', { name: 'Полученные возвраты' });
    expect(screen.queryByText('Принято в 1С')).not.toBeInTheDocument();
    expect(screen.queryByText('Оформляется в 1С')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Принято в 1С' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Ещё не принято' })).not.toBeInTheDocument();
    // старая ссылка с ?onec= на сервер не уходит
    expect(new URLSearchParams(calls.filter(c => c.url.startsWith('/partner-api/returns?')).at(-1)!.url.split('?')[1]).has('onec')).toBe(false);
    // возврат, перемещённый в 1С куда-то ещё, виден как обычный «Принят»; статус и «Брак»/«Пересорт» партнёр меняет
    expect(within(region).getByRole('button', { name: 'Статус приёмки: Принят' })).toBeInTheDocument();
  });

  it('в «Получено» фильтрует по поставщикам списком из доступных строк', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json({ ...received({ supplier: 'АвтоДеталь' }), items: [
        { key: 'fbs:1:12', return_type: 'fbs', id: 12, client_id: '1', name: 'Товар А', status_name: 'Получен', qty: 1, supplier: 'АвтоДеталь' },
        { key: 'fbs:1:13', return_type: 'fbs', id: 13, client_id: '1', name: 'Товар Б', status_name: 'Получен', qty: 1, supplier: 'Мотор' }
      ], total: 2, suppliers: ['АвтоДеталь', 'Мотор', 'Другой'], supplier_counts: { 'АвтоДеталь': 7, 'Мотор': 3, 'Другой': 1 } })
    });
    renderApp('/returns/received');
    await screen.findByText('Товар Б');
    const user = userEvent.setup();
    const group = screen.getByRole('group', { name: 'Поставщик' });
    expect(within(group).getByRole('checkbox', { name: /Другой/ })).toBeInTheDocument();
    // рядом с каждым поставщиком — сколько у него возвратов на вкладке
    expect(within(group).getByRole('checkbox', { name: /АвтоДеталь/ }).closest('label')).toHaveTextContent('АвтоДеталь7');
    expect(within(group).getByRole('checkbox', { name: /Мотор/ }).closest('label')).toHaveTextContent('Мотор3');
    await user.click(within(group).getByRole('checkbox', { name: /АвтоДеталь/ }));
    await waitFor(() => expect(calls.some(call => new URL(call.url, 'http://test').searchParams.get('supplier') === 'АвтоДеталь')).toBe(true));
    expect(screen.getByText('Поставщик: АвтоДеталь')).toBeInTheDocument();
  });

  it('принимает однозначный результат сканирования и выделяет строку', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received({ ii_code: 'ii15728645041' }), exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'accepted', defect: false, missort: false, comment: '' })
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    await screen.findByText('Товар А');
    expect(screen.queryByRole('button', { name: /сканер/i })).not.toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Поиск возвратов' });
    expect(search).toHaveFocus();
    await user.type(search, '2698515728645041{Enter}');
    expect(await screen.findByText('Принят: Товар А')).toBeInTheDocument();
    expect(search).toHaveValue('');
    expect(screen.queryByRole('listbox', { name: 'Подсказки по возвратам' })).not.toBeInTheDocument();
    expect(calls.find(c => c.method === 'POST')?.body).toEqual({ key: 'fbs:1:12', status: 'accepted', defect: false, missort: false });
    expect(calls.some(c => c.url.includes('exact=true'))).toBe(true);
  });

  it('скан после обычного поиска принимает только отсканированный код и показывает уведомление', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'accepted', review_submitted: true })
    });
    renderApp('/returns/received');
    const slow = userEvent.setup({ delay: 120 });
    const search = await screen.findByRole('searchbox', { name: 'Поиск возвратов' });
    await slow.type(search, 'товар');
    await waitFor(() => expect(calls.some(c => c.url.includes('search=%D1%82%D0%BE%D0%B2%D0%B0%D1%80'))).toBe(true));
    await new Promise(resolve => setTimeout(resolve, 400));
    await userEvent.setup().type(search, 'ii11826954104{Enter}');
    expect(await screen.findByText('Возврат отправлен на рассмотрение')).toBeInTheDocument();
    const exact = calls.find(c => c.url.includes('exact=true'));
    expect(new URL(exact!.url, 'http://test').searchParams.get('search')).toBe('ii11826954104');
    expect(calls.filter(c => c.method === 'POST')).toHaveLength(1);
  });

  it('повторный скан совпадающего с поиском кода без Enter выполняет приёмку', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'accepted', review_submitted: true })
    });
    renderApp('/returns/received');
    const search = await screen.findByRole('searchbox', { name: 'Поиск возвратов' });
    await userEvent.setup({ delay: 120 }).type(search, 'ii11826954104');
    await waitFor(() => expect(calls.some(c => c.url.includes('search=ii11826954104') && !c.url.includes('exact=true'))).toBe(true));
    const fast = userEvent.setup();
    await fast.clear(search);
    await fast.type(search, 'ii11826954104');
    expect(await screen.findByText('Возврат отправлен на рассмотрение')).toBeInTheDocument();
    expect(calls.filter(c => c.method === 'POST')).toHaveLength(1);
  });

  it('кнопка «Найти» выполняет только поиск и не принимает возврат', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), exact_search: true })
    });
    renderApp('/returns/received');
    const user = userEvent.setup({ delay: 120 });
    await user.type(await screen.findByRole('searchbox', { name: 'Поиск возвратов' }), '770158');
    await user.click(screen.getByRole('button', { name: 'Найти' }));
    await waitFor(() => expect(calls.some(c => c.url.includes('search=770158'))).toBe(true));
    expect(calls.some(c => c.method === 'POST' || c.url.includes('exact=true'))).toBe(false);
  });

  it('ручной ввод с Enter только ищет и ничего не принимает', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), exact_search: true })
    });
    renderApp('/returns/received');
    const user = userEvent.setup({ delay: 120 });
    await screen.findByText('Товар А');
    await user.type(screen.getByRole('searchbox', { name: 'Поиск возвратов' }), '770158{Enter}');
    await waitFor(() => expect(calls.some(c => c.url.includes('search=770158'))).toBe(true));
    expect(calls.some(c => c.method === 'POST' || c.url.includes('exact=true'))).toBe(false);
  });

  it('в подписях вкладок серым показано количество возвратов раздела без фильтров', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': (_init, url) => json({ ...received(), total: url?.includes('section=waiting') ? 28 : 603 })
    });
    renderApp('/returns/received');
    const waiting = await screen.findByRole('link', { name: /Ждёт получения/ });
    await waitFor(() => expect(waiting).toHaveTextContent('Ждёт получения28'));
    const done = screen.getByRole('link', { name: /Получено/ });
    await waitFor(() => expect(done).toHaveTextContent('Получено603'));
    expect(within(done).getByText('603')).toHaveClass('pa-returns__tab-count');
    expect(done).toHaveAttribute('aria-current', 'page');
    expect(calls.some(c => c.url.includes('section=waiting') && c.url.includes('pageSize=1') && !c.url.includes('search='))).toBe(true);
  });

  it('FBO-коробка «Получена» видна в «Получено», скан по коду коробки принимает её', async () => {
    const box = { key: 'fbo:abc:1', return_type: 'fbo', id: null, client_id: '1', box_id: 10230649418, box_barcode: 'ii14471039742', name: 'Подушка двигателя 11483 FEBI', offer_id: '11483=FEB', status: 'ReceivedBySeller', status_name: 'Получена', qty: 1, mark: 'pending' };
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ items: [box], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false, exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'accepted', defect: false, missort: false, comment: '' })
    });
    renderApp('/returns/received');
    expect(await screen.findByText('Подушка двигателя 11483 FEBI')).toBeInTheDocument();
    expect(screen.getByText('ii14471039742')).toBeInTheDocument();
    expect(screen.getByText('Получена')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Поиск возвратов' }), 'ii14471039742{Enter}');
    expect(await screen.findByText('Принят: Подушка двигателя 11483 FEBI')).toBeInTheDocument();
    expect(calls.find(c => c.method === 'POST')?.body).toEqual({ key: 'fbo:abc:1', status: 'accepted', defect: false, missort: false });
  });

  it('принимает позицию по быстро набранному коду и без Enter', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received({ ii_code: 'ii14471039743' }), exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'accepted', defect: false, missort: false, comment: '' })
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    await screen.findByText('Товар А');
    const search = screen.getByRole('searchbox', { name: 'Поиск возвратов' });
    await user.type(search, 'ii14471039743');
    expect(await screen.findByText('Принят: Товар А')).toBeInTheDocument();
    expect(search).toHaveValue('');
    expect(calls.find(c => c.method === 'POST')?.body).toEqual({ key: 'fbs:1:12', status: 'accepted', defect: false, missort: false });
    expect(calls.filter(c => c.url.includes('exact=true')).every(c => c.url.includes('search=ii14471039743'))).toBe(true);
  });

  it('скан с одной потерянной i принимается без Enter после точной проверки сервером', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received({ ii_code: 'ii11826954104' }), exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'accepted', review_submitted: true })
    });
    renderApp('/returns/received');
    await userEvent.setup().type(await screen.findByRole('searchbox', { name: 'Поиск возвратов' }), 'i11826954104');
    expect(await screen.findByText('Возврат отправлен на рассмотрение')).toBeInTheDocument();
    expect(calls.some(c => c.url.includes('exact=true') && c.url.includes('search=i11826954104'))).toBe(true);
    expect(calls.filter(c => c.method === 'POST')).toHaveLength(1);
  });

  it('медленно набранный номер не принимается сам: это обычный поиск', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), exact_search: true })
    });
    renderApp('/returns/received');
    const user = userEvent.setup({ delay: 150 });
    await screen.findByText('Товар А');
    await user.type(screen.getByRole('searchbox', { name: 'Поиск возвратов' }), 'ii14471039');
    await waitFor(() => expect(calls.some(c => c.url.includes('search=ii14471039'))).toBe(true), { timeout: 3000 });
    expect(calls.some(c => c.method === 'POST' || c.url.includes('exact=true'))).toBe(false);
  });

  it('код не найден: остаётся в поле выделенным, чтобы следующий скан его заменил', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': (_init, url) => url?.includes('exact=true')
        ? json({ ...received(), items: [], total: 0, exact_search: true })
        : url?.includes('search=8053379083565') ? json({ ...received(), items: [], total: 0 }) : json(received())
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    await screen.findByText('Товар А');
    const search = screen.getByRole('searchbox', { name: 'Поиск возвратов' }) as HTMLInputElement;
    await user.type(search, '8053379083565{Enter}');
    expect(await screen.findByText(/возврат не найден/)).toBeInTheDocument();
    await waitFor(() => expect(search).toHaveValue('8053379083565'));
    await waitFor(() => expect(search.selectionStart === 0 && search.selectionEnd === 13).toBe(true));
    expect(calls.some(c => c.method === 'POST')).toBe(false);
    await user.keyboard('2698514471039743');
    expect(search).toHaveValue('2698514471039743');
  });

  it('не сообщает, что возврат не найден, когда обычный поиск показал совпадение', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': (_init, url) => url?.includes('exact=true')
        ? json({ ...received(), items: [], total: 0, exact_search: true })
        : json(received({ ii_code: 'ii11826954104' }))
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    const search = await screen.findByRole('searchbox', { name: 'Поиск возвратов' });
    await user.type(search, '11826954104{Enter}');
    expect(await screen.findByText(/точное совпадение не найдено.*приёмка не выполнена/i)).toBeInTheDocument();
    expect(screen.getByText('Товар А')).toBeInTheDocument();
    expect(screen.queryByText(/возврат не найден/i)).not.toBeInTheDocument();
    expect(calls.some(c => c.method === 'POST')).toBe(false);
    await user.clear(search);
    expect(screen.queryByText(/точное совпадение не найдено/i)).not.toBeInTheDocument();
  });

  it('не показывает успешную приёмку, если сервер не подтвердил статус', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), exact_search: true }),
      'POST /partner-api/returns/mark': () => json({ mark: 'pending', review_submitted: false })
    });
    renderApp('/returns/received');
    await userEvent.setup().type(await screen.findByRole('searchbox', { name: 'Поиск возвратов' }), 'ii11826954104{Enter}');
    expect(await screen.findByText('Сервер не подтвердил приёмку возврата.')).toBeInTheDocument();
    expect(screen.queryByText('Возврат отправлен на рассмотрение')).not.toBeInTheDocument();
  });

  it('не принимает возвраты при нескольких совпадениях', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ ...received(), total: 2, exact_search: true })
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    await user.type(await screen.findByRole('searchbox', { name: 'Поиск возвратов' }), '770158{Enter}');
    expect(await screen.findByText(/найдено несколько позиций/)).toBeInTheDocument();
    expect(calls.some(c => c.method === 'POST')).toBe(false);
  });

  it('не принимает результат, если сервер не подтвердил точный поиск', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json(received())
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    await user.type(await screen.findByRole('searchbox', { name: 'Поиск возвратов' }), '770158{Enter}');
    expect(await screen.findByText(/Точный поиск недоступен/)).toBeInTheDocument();
    expect(calls.some(c => c.method === 'POST')).toBe(false);
  });

  it('в разделе «Получено» просит нужный раздел и без права приёмки не показывает кнопки', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json(received())
    });
    renderApp('/returns/received');
    expect(await screen.findByText('Товар А')).toBeInTheDocument();
    expect(calls.some(c => c.url.includes('section=received'))).toBe(true);
    expect(within(screen.getByRole('table')).getByText('Ожидает')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Статус приёмки/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Комментарий приёмки')).not.toBeInTheDocument();
  });

  it('принимает возврат и показывает ответ сервера', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json(received()),
      'POST /partner-api/returns/marks': () => json({ results: [{ key: 'fbs:1:12', ok: true, changes: { mark: 'accepted', defect: true, missort: false, comment: '', marked_by: 'partner:1' } }] })
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    expect(screen.queryByRole('button', { name: 'Принять' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Комментарий приёмки')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
    expect(await screen.findByRole('button', { name: 'Статус приёмки: Принят' })).toBeInTheDocument();
    // у «Принят» ниже раскрывается «Результат приёмки»
    expect(screen.getByRole('radio', { name: 'Брак' })).toHaveAttribute('aria-checked', 'true');
    expect(within(screen.getByRole('table')).getByRole('radio', { name: 'Брак', checked: true })).toBeInTheDocument();
    expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ keys: ['fbs:1:12'], status: 'accepted', defect: false, missort: false });
  });

  describe('приёмка: основной статус и подстатус', () => {
    const accepted = (extra = {}) => ({ mark: 'accepted', defect: false, missort: false, ...extra });
    const arrange = (row: Record<string, unknown>, reply: Record<string, unknown>) => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
        '/partner-api/returns?*': () => json(received(row)),
        '/partner-api/returns/photos?*': () => json([]),
        'POST /partner-api/returns/marks': () => json({ results: [{ key: 'fbs:1:12', ok: true, changes: { comment: '', ...reply } }] })
      });
      renderApp('/returns/received');
      return calls;
    };

    it('меню статуса из трёх пунктов; плашки «ОК / Брак / Пересорт» стоят правее статуса и только у «Принят»', async () => {
      arrange({}, accepted());
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Статус приёмки: Ожидает' }));
      expect(screen.getAllByRole('menuitemradio').map(item => item.textContent)).toEqual(['Ожидает', 'Принят', 'Не принят']);
      expect(screen.queryByRole('radiogroup', { name: 'Результат приёмки' })).not.toBeInTheDocument();
    });

    it('«Принят» одним кликом: результат ОК по умолчанию', async () => {
      const calls = arrange({}, accepted());
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
      await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ keys: ['fbs:1:12'], status: 'accepted', defect: false, missort: false }));
      expect(await screen.findByRole('button', { name: 'Статус приёмки: Принят' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'ОК', checked: true })).toBeInTheDocument();
    });

    it('«Принят»: раскрывается «Результат приёмки», по умолчанию ОК; брак сохраняется после заполнения формы и статус остаётся', async () => {
      const calls = arrange({ mark: 'accepted' }, accepted({ defect: true }));
      const user = userEvent.setup();
      expect(await screen.findByRole('radiogroup', { name: 'Результат приёмки' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'ОК' })).toHaveAttribute('aria-checked', 'true');
      await user.click(screen.getByRole('radio', { name: 'Брак' }));
      await user.type(screen.getByLabelText('Комментарий'), 'Повреждена упаковка');
      await user.click(screen.getByRole('button', { name: 'Сохранить' }));
      await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ keys: ['fbs:1:12'], status: 'accepted', defect: true, missort: false, comment: 'Повреждена упаковка' }));
      // основной статус по-прежнему «Принят», выбран «Брак»
      expect(await screen.findByRole('radio', { name: 'Брак', checked: true })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Статус приёмки: Принят' })).toBeInTheDocument();
    });

    it('повторное нажатие открывает сохранённый комментарий; отмена не меняет отметку', async () => {
      const calls = arrange({ mark: 'accepted', defect: true, comment: 'Скол' }, accepted({ defect: true, comment: 'Скол' }));
      const user = userEvent.setup();
      await user.click(await screen.findByRole('radio', { name: 'Брак', checked: true }));
      expect(screen.getByLabelText('Комментарий')).toHaveValue('Скол');
      await user.click(screen.getByRole('button', { name: 'Отмена' }));
      expect(calls.filter(c => c.method === 'POST')).toHaveLength(0);
    });

    it('фото загружается после отметки и повторно показывается в форме', async () => {
      const revoke = vi.fn();
      const NativeURL = URL;
      vi.stubGlobal('URL', class extends NativeURL { static createObjectURL = vi.fn(() => 'blob:preview'); static revokeObjectURL = revoke; });
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', permissions: [4, 5] }),
        '/partner-api/returns?*': () => json(received({ mark: 'accepted' })),
        '/partner-api/returns/photos?*': () => json([{ id: 'photo.jpg' }]),
        'POST /partner-api/returns/marks': () => json({ results: [{ key: 'fbs:1:12', ok: true, changes: accepted({ defect: true, comment: 'Скол' }) }] }),
        'PUT /partner-api/returns/photos/*': () => json({ id: 'new.jpg', created: true })
      });
      renderApp('/returns/received');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('radio', { name: 'Брак' }));
      expect(await screen.findByAltText('Фото возврата')).toBeInTheDocument();
      await user.type(screen.getByLabelText('Комментарий'), 'Скол');
      await user.upload(screen.getByLabelText('Фотографии возврата'), new File(['image'], 'return.jpg', { type: 'image/jpeg' }));
      const preview = screen.getByAltText('Выбранное фото: return.jpg');
      expect(preview).toHaveAttribute('src', 'blob:preview');
      await user.click(within(preview.closest('.pa-return-photos__item') as HTMLElement).getByRole('button', { name: 'Удалить' }));
      expect(screen.queryByAltText('Выбранное фото: return.jpg')).not.toBeInTheDocument();
      expect(revoke).toHaveBeenCalledWith('blob:preview');
      await user.upload(screen.getByLabelText('Фотографии возврата'), new File(['image'], 'return.jpg', { type: 'image/jpeg' }));
      await user.click(screen.getByRole('button', { name: 'Сохранить' }));
      await waitFor(() => expect(calls.find(c => c.method === 'PUT' && c.url.includes('/photos/'))?.body).toBeInstanceOf(FormData));
      expect(calls.filter(c => c.method === 'POST')[0].url).toContain('/marks');
      await waitFor(() => expect(revoke).toHaveBeenCalledTimes(2));
    });

    it('подстатусы взаимоисключающие; выбираются и с клавиатуры', async () => {
      const calls = arrange({ mark: 'accepted', defect: true }, accepted({ missort: true }));
      const user = userEvent.setup();
      expect(await screen.findByRole('radio', { name: 'Брак' })).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('radio', { name: 'Пересорт' })).toHaveAttribute('aria-checked', 'false');
      screen.getByRole('radio', { name: 'Пересорт' }).focus();
      await user.keyboard('{Enter}');
      await user.click(screen.getByRole('button', { name: 'Сохранить' }));
      await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ keys: ['fbs:1:12'], status: 'accepted', defect: false, missort: true }));
    });

    it('уход из «Принят» сбрасывает подстатус: «ОК / Брак / Пересорт» пропадают', async () => {
      const calls = arrange({ mark: 'accepted', defect: true }, { mark: 'rejected', defect: false, missort: false });
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Не принят' }));
      await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ keys: ['fbs:1:12'], status: 'rejected', defect: false, missort: false }));
      expect(await screen.findByRole('button', { name: 'Статус приёмки: Не принят' })).toBeInTheDocument();
      expect(screen.queryByRole('radiogroup', { name: 'Результат приёмки' })).not.toBeInTheDocument();
    });

    it('у «Ожидает» и «Не принят» бейджа подстатуса нет, даже если в данных остался старый флаг', async () => {
      arrange({ mark: 'pending', defect: true, missort: true }, accepted());
      await screen.findByRole('button', { name: 'Статус приёмки: Ожидает' });
      expect(screen.queryByRole('radio', { name: 'Брак' })).not.toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: 'Пересорт' })).not.toBeInTheDocument();
    });
  });

  it('подтягивает свежие данные при возврате на вкладку, не прячет таблицу', async () => {
    let status = 'pending';
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json(received({ mark: status }))
    });
    renderApp('/returns/received');
    await screen.findByRole('button', { name: 'Статус приёмки: Ожидает' });
    const before = calls.filter(c => c.url.startsWith('/partner-api/returns?')).length;
    status = 'accepted';
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByRole('button', { name: 'Статус приёмки: Принят' })).toBeInTheDocument();
    expect(calls.filter(c => c.url.startsWith('/partner-api/returns?')).length).toBeGreaterThan(before);
    expect(screen.queryByText('Загружаем возвраты…')).not.toBeInTheDocument();
  });

  describe('фоновое обновление во время видимой загрузки не оставляет вечные скелетоны', () => {
    const gate = () => { let open: () => void = () => undefined; const promise = new Promise<void>(resolve => { open = resolve; }); return { promise, open }; };
    const me = () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] });
    // /counts замокан: иначе 404 запускает запасные запросы списка по разделам и сбивает нумерацию ответов
    const noCounts = () => json({ counts: {} });
    const lists = (calls: ReturnType<typeof mockApi>) => calls.filter(c => c.url.startsWith('/partner-api/returns?') && !c.url.endsWith('pageSize=1'));

    it('фокус окна, пока первая порция ещё в пути: строки появляются', async () => {
      const first = gate();
      let requests = 0;
      const calls = mockApi({
        '/partner-api/auth/me': me,
        '/partner-api/returns/counts': noCounts,
        '/partner-api/returns?*': async () => { if (++requests === 1) await first.promise; return json(received()); }
      });
      renderApp('/returns/received');
      await waitFor(() => expect(lists(calls)).toHaveLength(1));
      act(() => { window.dispatchEvent(new Event('focus')); });
      await act(async () => first.open());
      expect(await screen.findByText('Товар А')).toBeInTheDocument();
      expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    });

    it('медленный ответ: таймер не перезапускает незавершённую загрузку', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const first = gate();
      try {
        const calls = mockApi({
          '/partner-api/auth/me': me,
          '/partner-api/returns/counts': noCounts,
          '/partner-api/returns?*': async () => { await first.promise; return json(received()); }
        });
        renderApp('/returns/received');
        await waitFor(() => expect(lists(calls)).toHaveLength(1));
        await act(() => vi.advanceTimersByTimeAsync(31_000));
        expect(lists(calls)).toHaveLength(1);
        await act(async () => first.open());
        expect(await screen.findByText('Товар А')).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    });

    it.each([
      ['строки появляются', 200, 'Товар А'],
      ['при сбое видна ошибка', 503, 'Не удалось загрузить возвраты']
    ])('отметка ответила после смены фильтра и перечитала список: %s', async (_name, status, expected) => {
      const save = gate(), filtered = gate();
      let requests = 0;
      const calls = mockApi({
        '/partner-api/auth/me': me,
        '/partner-api/returns/counts': noCounts,
        '/partner-api/returns?*': async () => {
          const request = ++requests;
          if (request === 1) return json(received());
          if (request === 2) await filtered.promise;   // загрузка по новому фильтру, её прервёт перечитывание
          return status === 200 ? json(received()) : json({ error: 'Сбой' }, status);
        },
        'POST /partner-api/returns/mark*': async () => { await save.promise; return json({ error: 'Возврат не найден.' }, 404); }
      });
      renderApp('/returns/received');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
      await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
      await user.click(within(screen.getByRole('group', { name: 'Приёмка' })).getByRole('checkbox', { name: 'Ожидает' }));
      await waitFor(() => expect(lists(calls)).toHaveLength(2));
      await act(async () => save.open());
      await waitFor(() => expect(lists(calls)).toHaveLength(3));
      await act(async () => filtered.open());
      expect(await screen.findByText(expected)).toBeInTheDocument();
      expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    });
  });

  it('список статуса открывается с клавиатуры и закрывается по Esc', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json(received()),
      'POST /partner-api/returns/marks': () => json({ results: [{ key: 'fbs:1:12', ok: true, changes: { mark: 'rejected', defect: false, missort: false } }] })
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', { name: 'Статус приёмки: Ожидает' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(await screen.findByRole('menu', { name: 'Статус приёмки' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}');
    await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toMatchObject({ keys: ['fbs:1:12'], status: 'rejected', defect: false, missort: false }));
  });

  it('штуки одного отправления показаны одной строкой: отметка на все, разбор показывает каждую', async () => {
    const unit = { client_id: '1', return_type: 'fbs', posting_number: 'P-1', name: 'Втулка', offer_id: 'AS200988', status_name: 'Получен', qty: 1, mark: 'pending' };
    const row = { ...unit, id: 1, key: 'fbs:1', qty: 2, image_url: 'https://cdn1.ozone.ru/s3/folder/pic.jpg', units: [{ ...unit, id: 1, key: 'fbs:1' }, { ...unit, id: 2, key: 'fbs:2' }] };
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      'POST /partner-api/returns/marks': () => json({ results: [
        { key: 'fbs:1', ok: true, changes: { mark: 'accepted', defect: false, missort: false, comment: '', marked_by: 'partner:1' } },
        { key: 'fbs:2', ok: true, changes: { mark: 'accepted', defect: false, missort: false, comment: '', marked_by: 'partner:1' } }
      ] }),
      '/partner-api/returns?*': () => json({ items: [row], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    expect(await screen.findAllByText('Втулка')).toHaveLength(1);
    const toggle = screen.getByRole('button', { name: '2 шт. · Разобрать по штукам' });

    await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
    expect(await screen.findByRole('button', { name: 'Статус приёмки: Принят' })).toBeInTheDocument();
    expect(calls.filter(c => c.method === 'POST').map(c => c.body)).toEqual([expect.objectContaining({ keys: ['fbs:1', 'fbs:2'], status: 'accepted', defect: false, missort: false })]);

    await user.click(toggle);
    expect(await screen.findAllByText('Втулка')).toHaveLength(2);
    expect(screen.getAllByRole('img', { name: 'Втулка' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Свернуть' })).toHaveLength(2);
    await user.click(screen.getAllByRole('button', { name: 'Свернуть' })[1]);
    expect(await screen.findAllByText('Втулка')).toHaveLength(1);
  });

  it('показывает ошибку, если отметка не сохранилась', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json(received()),
      'POST /partner-api/returns/marks': () => json({ error: 'Сервис возвратов временно недоступен.' }, 503)
    });
    renderApp('/returns/received');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
    expect(await screen.findByText('Сервис возвратов временно недоступен.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Статус приёмки: Ожидает' })).toBeInTheDocument();
  });

  const listing = (calls: ReturnType<typeof mockApi>) => calls.filter(c => c.url.startsWith('/partner-api/returns?') && !c.url.endsWith('pageSize=1')).at(-1)!;
  const param = (url: string, name: string) => new URLSearchParams(url.split('?')[1]).get(name);
  const cabinets = [{ id: 3, name: 'Interparts', ozonClientId: '1' }, { id: 4, name: 'Второй', ozonClientId: '2' }];
  const withFilters = (extra = {}) => ({ ...received(extra), cabinets });
  const setup = (path: string, permissions = [4]) => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions }),
      '/partner-api/returns?*': () => json(withFilters())
    });
    renderApp(path);
    return calls;
  };

  it('«Получено»: фильтры панели применяются сразу, без кнопки «Найти»', async () => {
    const calls = setup('/returns/received');
    await screen.findByText('Товар А');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Статус Ozon' })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(within(screen.getByRole('group', { name: 'Приёмка' })).getByRole('checkbox', { name: 'Принят' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('accepted'));
    expect(param(listing(calls).url, 'section')).toBe('received');
    await user.click(within(screen.getByRole('group', { name: 'Кабинет' })).getByRole('checkbox', { name: 'Второй' }));
    await waitFor(() => expect(param(listing(calls).url, 'clientId')).toBe('4'));
    await user.type(screen.getByLabelText('Название пункта'), 'Истра');
    await waitFor(() => expect(param(listing(calls).url, 'pvz')).toBe('Истра'));
  });

  it('в группе можно отметить несколько значений: уходят списком через запятую, у каждого свой тег', async () => {
    const calls = setup('/returns/received');
    await screen.findByText('Товар А');
    const user = userEvent.setup();
    const group = screen.getByRole('group', { name: 'Приёмка' });
    await user.click(within(group).getByRole('checkbox', { name: 'Ожидает' }));
    await user.click(within(group).getByRole('checkbox', { name: 'Принят' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('pending,accepted'));
    const chips = screen.getByRole('list', { name: 'Выбранные фильтры' });
    expect(within(chips).getByText('Приёмка: Ожидает')).toBeInTheDocument();
    expect(within(chips).getByText('Приёмка: Принят')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Убрать фильтр: Приёмка: Ожидает' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('accepted'));
    expect(within(group).getByRole('checkbox', { name: 'Принят' })).toBeChecked();
    expect(within(group).getByRole('checkbox', { name: 'Ожидает' })).not.toBeChecked();
  });

  it('фильтр «Приёмка»: уточнение ОК / Брак / Пересорт появляется только при «Принят»; в старой ссылке ?mark=defect — «Принят → Брак»', async () => {
    const calls = setup('/returns/received');
    await screen.findByText('Товар А');
    const user = userEvent.setup();
    const group = screen.getByRole('group', { name: 'Приёмка' });
    expect(screen.queryByRole('group', { name: 'Результат приёмки' })).not.toBeInTheDocument();
    await user.click(within(group).getByRole('checkbox', { name: 'Принят' }));
    const sub = await screen.findByRole('group', { name: 'Результат приёмки' });
    await user.click(within(sub).getByRole('checkbox', { name: 'Брак' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('defect'));
    expect(within(screen.getByRole('list', { name: 'Выбранные фильтры' })).getByText('Приёмка: Принят · Брак')).toBeInTheDocument();
    await user.click(within(sub).getByRole('checkbox', { name: 'Брак' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('accepted'));
    await user.click(within(group).getByRole('checkbox', { name: 'Принят' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe(''));
    expect(screen.queryByRole('group', { name: 'Результат приёмки' })).not.toBeInTheDocument();
    cleanup();
    const legacy = setup('/returns/received?mark=missort');
    await screen.findByText('Товар А');
    expect(param(listing(legacy).url, 'mark')).toBe('missort');
    expect(within(screen.getByRole('group', { name: 'Приёмка' })).getByRole('checkbox', { name: 'Принят' })).toBeChecked();
    expect(within(screen.getByRole('group', { name: 'Результат приёмки' })).getByRole('checkbox', { name: 'Пересорт' })).toBeChecked();
  });

  it('«Ждёт получения»: свои фильтры — статус Ozon, а не приёмка', async () => {
    const calls = setup('/returns/waiting');
    await screen.findByText('Товар А');
    expect(screen.queryByRole('group', { name: 'Приёмка' })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(within(screen.getByRole('group', { name: 'Статус Ozon' })).getByRole('checkbox', { name: 'В пункте выдачи' }));
    await waitFor(() => expect(param(listing(calls).url, 'status')).toBe('ArrivedAtReturnPlace'));
  });

  it('«В пути» запрашивает отдельный раздел и не показывает приёмку', async () => {
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
      '/partner-api/returns?*': () => json({ items: [{ key: 'fbs:1:12', id: 12, client_id: '1', name: 'Едет к вам', status: 'MovingToSeller', status_name: 'Едет к вам', qty: 1 }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false })
    });
    renderApp('/returns/transit');
    expect((await screen.findAllByText('Едет к вам')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('group', { name: 'Приёмка' })).not.toBeInTheDocument();
    expect(calls.some(call => new URL(call.url, 'http://test').searchParams.get('section') === 'transit')).toBe(true);
  });

  it('выбранные фильтры видны тегами: крестик убирает один, «Очистить всё» — все, кроме поиска', async () => {
    const calls = setup('/returns/received?mark=accepted&client=4&pvz=Истра');
    await screen.findByText('Товар А');
    const chips = screen.getByRole('list', { name: 'Выбранные фильтры' });
    expect(within(chips).getAllByRole('listitem')).toHaveLength(4);
    expect(within(chips).getByText('Приёмка: Принят')).toBeInTheDocument();
    expect(within(chips).getByText('Кабинет: Второй')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Фильтры/ })).not.toBeInTheDocument();
    expect(param(listing(calls).url, 'mark')).toBe('accepted');
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Поиск возвратов' }), 'фильтр');
    await waitFor(() => expect(param(listing(calls).url, 'search')).toBe('фильтр'));
    await user.click(screen.getByRole('button', { name: 'Убрать фильтр: Приёмка: Принят' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe(''));
    expect(param(listing(calls).url, 'clientId')).toBe('4');
    expect(screen.getByRole('checkbox', { name: 'Принят' })).not.toBeChecked();
    await user.click(within(chips).getByRole('button', { name: 'Очистить всё' }));
    await waitFor(() => expect(param(listing(calls).url, 'clientId')).toBe(''));
    expect(param(listing(calls).url, 'pvz')).toBe('');
    expect(param(listing(calls).url, 'search')).toBe('фильтр');
    expect(screen.queryByRole('list', { name: 'Выбранные фильтры' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Название пункта')).toHaveValue('');
  });

  it('состояние фильтров лежит в адресной строке: из ссылки читается, неизвестное отбрасывается', async () => {
    const calls = setup('/returns/received?mark=hacked&client=abc&from=2026-10-01&to=2026-10-31&pvz=Минск');
    await screen.findByText('Товар А');
    const url = listing(calls).url;
    expect([param(url, 'mark'), param(url, 'clientId'), param(url, 'dateFrom'), param(url, 'dateTo'), param(url, 'pvz')]).toEqual(['', '', '2026-10-01', '2026-10-31', 'Минск']);
    expect(screen.getByLabelText('Название пункта')).toHaveValue('Минск');
  });

  it('выбранное значение фильтра отмечено в панели', async () => {
    const calls = setup('/returns/received');
    await screen.findByText('Товар А');
    const user = userEvent.setup();
    await user.click(within(screen.getByRole('group', { name: 'Приёмка' })).getByRole('checkbox', { name: 'Не принят' }));
    await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('rejected'));
    expect(screen.getByRole('checkbox', { name: 'Не принят' })).toBeChecked();
  });

  it('быстрые даты задают период, включая сегодняшний день', async () => {
    const calls = setup('/returns/received');
    await screen.findByText('Товар А');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '7 дней' }));
    await waitFor(() => expect(param(listing(calls).url, 'dateTo')).toBe(toIsoDate(new Date())));
    const from = new Date(); from.setDate(from.getDate() - 6);
    expect(param(listing(calls).url, 'dateFrom')).toBe(toIsoDate(from));
    expect(screen.getByRole('button', { name: '7 дней' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('рядом с номером отправления, кодом этикетки и артикулом есть кнопки копирования', async () => {
    mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': () => json(received({ posting_number: '0123-0001-1', barcode: 'ii5001', offer_id: 'ART-7' }))
    });
    renderApp('/returns/received');
    await screen.findByText('Товар А');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Скопировать номер отправления 0123-0001-1' }));
    expect(await screen.findByText('Скопировано 0123-0001-1')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('0123-0001-1');
    await user.click(screen.getByRole('button', { name: 'Скопировать код этикетки ii5001' }));
    expect(await navigator.clipboard.readText()).toBe('ii5001');
    await user.click(screen.getByRole('button', { name: 'Скопировать артикул ART-7' }));
    expect(await navigator.clipboard.readText()).toBe('ART-7');
  });

  it('список подгружается при прокрутке: следующая порция с заглушками, без повторов; в конце — «Показаны все»', async () => {
    const watchers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
    vi.stubGlobal('IntersectionObserver', class { constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) { watchers.push(callback); } observe() {} disconnect() {} });
    const row = (id: number) => ({ key: `fbs:1:${id}`, return_type: 'fbs', id, client_id: '1', name: `Товар ${id}`, status: 'ReceivedBySeller', status_name: 'Получен', qty: 1, mark: 'pending' });
    let releaseSecond: () => void = () => undefined;
    const calls = mockApi({
      '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
      '/partner-api/returns?*': async (_init, url) => {
        const page = Number(new URLSearchParams(url?.split('?')[1]).get('page'));
        if (url?.includes('pageSize=1') && !url.includes('pageSize=50')) return json({ items: [], total: 51, page: 1, page_size: 1, snapshot_at: null, partial: false });
        if (page === 2) await new Promise<void>(resolve => { releaseSecond = resolve; });
        // вторая порция содержит и уже показанную запись: она не должна задвоиться
        const items = page === 1 ? Array.from({ length: 50 }, (_, i) => row(i + 1)) : [row(50), row(51)];
        return json({ items, total: 51, page, page_size: 50, snapshot_at: null, partial: false });
      }
    });
    renderApp('/returns/waiting');
    await screen.findByText('Товар 1');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(51);
    expect(screen.queryByRole('button', { name: 'Назад' })).not.toBeInTheDocument();
    act(() => watchers.at(-1)!([{ isIntersecting: true }]));
    await waitFor(() => expect(calls.some(c => c.url.includes('page=2'))).toBe(true));
    // пока порция грузится, под списком заглушки, а прежние строки на месте
    expect(document.querySelectorAll('tbody tr[aria-hidden="true"]')).toHaveLength(3);
    expect(screen.getByText('Товар 1')).toBeInTheDocument();
    await act(async () => releaseSecond());
    expect(await screen.findByText('Товар 51')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(52);
    expect(document.querySelectorAll('tbody tr[aria-hidden="true"]')).toHaveLength(0);
    expect(screen.getByText('Показаны все возвраты: 51')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('сканер: щелчок мышью по фильтру не забирает фокус у поиска', async () => {
    setup('/returns/received', [4, 5]);
    await screen.findByText('Товар А');
    const search = screen.getByRole('searchbox', { name: 'Поиск возвратов' });
    expect(search).toHaveFocus();
    expect(screen.queryByText('Сканер готов')).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Принят' }));
    expect(screen.getByRole('checkbox', { name: 'Принят' })).toBeChecked();
    expect(search).toHaveFocus();
  });

  it('раздел показывает общее число и объявляет его скринридеру', async () => {
    setup('/returns/received');
    const count = await screen.findByText('Найдено: 1');
    expect(count).toHaveAttribute('aria-live', 'polite');
  });

  describe('разбор после приёмки', () => {
    it('заказ, переданный на полку, показывает «На разборе» вместо приёмки', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
        '/partner-api/returns?*': () => json({ items: [
          { key: 'shelf-order:41', return_type: 'fbs', id: 41, client_id: '1', name: 'Переданный заказ', qty: 1, mark: 'accepted', review: 'queue' },
          { key: 'fbs:1:12', return_type: 'fbs', id: 12, client_id: '1', name: 'Другой возврат', qty: 1, mark: 'accepted', review: 'queue' }
        ], total: 2, page: 1, page_size: 50, snapshot_at: null, partial: false })
      });
      renderApp('/returns/received');
      await screen.findByText('Переданный заказ');
      const rows = within(screen.getByRole('region', { name: 'Полученные возвраты' })).getAllByRole('row');
      expect(within(rows[1]).getByText('На разборе')).toBeInTheDocument();
      expect(within(rows[1]).queryByText('Принят')).not.toBeInTheDocument();
      expect(within(rows[2]).getByText('Принят')).toBeInTheDocument();
    });

    it('«Получено»: у принятого возврата только «Принят», бейджа «На разборе» и отдельной колонки нет', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json({
          items: [
            { key: 'fbs:1:12', return_type: 'fbs', id: 12, client_id: '1', name: 'Товар А', qty: 1, mark: 'accepted', review: 'queue' },
            { key: 'fbs:1:13', return_type: 'fbs', id: 13, client_id: '1', name: 'Товар Б', qty: 1, mark: 'pending', review: null }
          ], total: 2, page: 1, page_size: 50, snapshot_at: null, partial: false
        })
      });
      renderApp('/returns/received');
      await screen.findByText('Товар А');
      expect(screen.queryByRole('columnheader', { name: 'Разбор' })).not.toBeInTheDocument();
      const rows = within(screen.getByRole('region', { name: 'Полученные возвраты' })).getAllByRole('row');
      expect(within(rows[1]).getByText('Принят')).toBeInTheDocument();
      expect(within(rows[1]).queryByText('На разборе')).not.toBeInTheDocument();
      expect(within(rows[2]).queryByText('На разборе')).not.toBeInTheDocument();
    });

    it('«Ждёт получения»: колонки и фильтра «Разбор» нет, параметр из адреса не уходит на сервер', async () => {
      const calls = setup('/returns/waiting?review=queue');
      await screen.findByText('Товар А');
      expect(screen.queryByRole('group', { name: 'Разбор' })).not.toBeInTheDocument();
      expect(param(listing(calls).url, 'review')).toBe('');
    });

    it('фильтр «Разбор» применяется сразу, без «Найти», и снимается тегом', async () => {
      const calls = setup('/returns/received');
      await screen.findByText('Товар А');
      expect(param(listing(calls).url, 'review')).toBe('');
      const user = userEvent.setup();
      await user.click(within(screen.getByRole('group', { name: 'Разбор' })).getByRole('checkbox', { name: 'На разборе' }));
      await waitFor(() => expect(param(listing(calls).url, 'review')).toBe('queue'));
      const chips = screen.getByRole('list', { name: 'Выбранные фильтры' });
      expect(within(chips).getByText('Разбор: На разборе')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Убрать фильтр: Разбор: На разборе' }));
      await waitFor(() => expect(param(listing(calls).url, 'review')).toBe(''));
    });

    it('показывает уведомление только после подтверждения постановки на разбор', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
        '/partner-api/returns?*': () => json(received()),
        'POST /partner-api/returns/marks': () => json({ results: [{ key: 'fbs:1:12', ok: true, changes: { mark: 'accepted', review_submitted: true } }] })
      });
      renderApp('/returns/received');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
      await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
      expect(await screen.findByText('Возврат отправлен на рассмотрение')).toBeInTheDocument();
    });

    it('отметка устаревшего возврата: понятное сообщение и обновление списка вместо «Возврат не найден»', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
        '/partner-api/returns?*': () => json(received()),
        'POST /partner-api/returns/mark': () => json({ error: 'Возврат не найден.' }, 404)
      });
      renderApp('/returns/received');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Принят' }));
      expect(await screen.findByText(/Возврат уже изменился или закрыт сотрудниками/)).toBeInTheDocument();
      expect(screen.queryByText('Возврат не найден.')).not.toBeInTheDocument();
      const before = calls.filter(c => c.url.startsWith('/partner-api/returns?')).length;
      await waitFor(() => expect(calls.filter(c => c.url.startsWith('/partner-api/returns?')).length).toBeGreaterThan(before - 1));
    });

    it('отметка возврата с решением: сообщение сервера и обновление списка', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
        '/partner-api/returns?*': () => json(received({ mark: 'accepted', review: 'queue' })),
        'POST /partner-api/returns/marks': () => json({ error: 'По возврату уже принято решение: отметку изменить нельзя.' }, 409)
      });
      renderApp('/returns/received');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /^Статус приёмки:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Не принят' }));
      expect(await screen.findByText('По возврату уже принято решение: отметку изменить нельзя.')).toBeInTheDocument();
    });

    it('из адреса принимается только известное значение фильтра «Разбор»', async () => {
      const calls = setup('/returns/received?review=shelf');
      await screen.findByText('Товар А');
      expect(param(listing(calls).url, 'review')).toBe('');
      expect(within(screen.getByRole('group', { name: 'Разбор' })).getByRole('checkbox', { name: 'На разборе' })).not.toBeChecked();
    });
  });

  describe('«Брак»', () => {
    const defectRow = (extra = {}) => ({ key: 'fbs:1:15', return_type: 'fbs', id: 15, client_id: '1', name: 'Сайлентблок STELLOX', offer_id: '7700201SX', posting_number: '0104848991-0347-2', qty: 1,
      mark: 'accepted', defect: true, comment: 'Трещина корпуса', ...extra,
      decision: { outcome: 'defect', status: 'defect', status_name: 'Брак', status_at: '2026-12-04T07:30:00Z', warehouse: null } });
    const defectPage = (rows = [defectRow()]) => ({ items: rows, total: rows.length, page: 1, page_size: 50, snapshot_at: null, partial: false, cabinets });
    const PHOTO = '0123456789abcdef0123456789abcdef.jpg';

    it('показывает подтверждённый брак: комментарий партнёра, миниатюры его фото и статус; фото открывается крупно', async () => {
      const user = userEvent.setup();
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns/photos?*': () => json([{ id: PHOTO }]),
        '/partner-api/returns/counts': () => json({ counts: { defect: 3 } }),
        '/partner-api/returns?*': () => json(defectPage())
      });
      renderApp('/returns/defect');
      await screen.findByText('Сайлентблок STELLOX');
      expect(param(listing(calls).url, 'section')).toBe('defect');
      const region = screen.getByRole('region', { name: 'Возвраты с браком' });
      for (const name of ['Ваш комментарий', 'Фото', 'Статус']) expect(within(region).getByRole('columnheader', { name })).toBeInTheDocument();
      for (const name of ['Приёмка', 'Статус Ozon', 'Пункт выдачи']) expect(within(region).queryByRole('columnheader', { name })).not.toBeInTheDocument();
      expect(within(region).getByText('Трещина корпуса')).toBeInTheDocument();
      expect(within(region).getByText('Брак')).toBeInTheDocument();
      const thumb = await within(region).findByRole('button', { name: 'Открыть фото брака 1' });
      expect(within(thumb).getByRole('img')).toHaveAttribute('src', expect.stringContaining(`/partner-api/returns/photos/${PHOTO}?key=fbs%3A1%3A15`));
      expect(calls.some(call => call.url.startsWith('/partner-api/returns/photos?key=fbs%3A1%3A15'))).toBe(true);
      await user.click(thumb);
      expect(await screen.findByRole('dialog', { name: 'Фото: Фото брака 1' })).toBeInTheDocument();
      const tab = screen.getByRole('link', { name: /Брак/ });
      expect(tab).toHaveAttribute('href', '/returns/defect');
      await waitFor(() => expect(tab).toHaveTextContent('3'));
    });

    it('фото по каждой штуке строки; без фото — подпись, ошибка загрузки не ломает строку', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns/photos?key=fbs%3A1%3A16': () => json([{ id: PHOTO }]),
        '/partner-api/returns/photos?key=fbs%3A1%3A17': () => json([{ id: PHOTO }]),
        '/partner-api/returns/photos?key=fbs%3A1%3A18': () => json({ error: 'down' }, 503),
        '/partner-api/returns/photos?*': () => json([]),
        '/partner-api/returns?*': () => json(defectPage([
          defectRow({ key: 'fbs:1:16', name: 'Две штуки', units: [{ key: 'fbs:1:16', id: 16, client_id: '1' }, { key: 'fbs:1:17', id: 17, client_id: '1' }] }),
          defectRow({ key: 'fbs:1:18', name: 'Ошибка фото' }),
          defectRow({ key: 'fbs:1:19', name: 'Позиция без снимков', comment: '' })]))
      });
      renderApp('/returns/defect');
      const region = await screen.findByRole('region', { name: 'Возвраты с браком' });
      const row = (name: string) => within(region).getByText(name).closest('tr')!;
      await waitFor(() => expect(within(row('Две штуки')).getAllByRole('button', { name: /Открыть фото брака/ })).toHaveLength(2));
      expect(await within(row('Ошибка фото')).findByText('Фото не загрузились')).toBeInTheDocument();
      expect(await within(row('Позиция без снимков')).findByText('Без фото')).toBeInTheDocument();
    });

    it('фото строки — карусель в одну строку; просмотр листается стрелками и клавишами ←/→ по кругу', async () => {
      const user = userEvent.setup();
      const ids = ['1', '2', '3'].map(n => n.repeat(32) + '.jpg');
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns/photos?*': () => json(ids.map(id => ({ id }))),
        '/partner-api/returns?*': () => json(defectPage())
      });
      renderApp('/returns/defect');
      const carousel = await screen.findByRole('group', { name: 'Фото брака: 3' });
      expect(within(carousel).getAllByRole('button', { name: /Открыть фото брака/ })).toHaveLength(3);
      expect(within(carousel).getByText('3 фото')).toBeInTheDocument();
      await user.click(within(carousel).getByRole('button', { name: 'Открыть фото брака 2' }));
      const viewer = await screen.findByRole('dialog', { name: 'Фото: Фото брака 2' });
      expect(within(viewer).getByText('2 из 3')).toBeInTheDocument();
      await user.click(within(viewer).getByRole('button', { name: 'Следующее фото' }));
      expect(within(viewer).getByText('3 из 3')).toBeInTheDocument();
      expect(within(viewer).getByRole('img', { name: 'Фото брака 3' })).toHaveAttribute('src', expect.stringContaining(ids[2]));
      await user.keyboard('{ArrowRight}');
      expect(within(viewer).getByText('1 из 3')).toBeInTheDocument();
      await user.keyboard('{ArrowLeft}');
      expect(within(viewer).getByText('3 из 3')).toBeInTheDocument();
      await user.click(within(viewer).getByRole('button', { name: 'Показать фото 2' }));
      expect(within(viewer).getByText('2 из 3')).toBeInTheDocument();
      expect(within(viewer).getByRole('button', { name: 'Показать фото 2' })).toHaveAttribute('aria-current', 'true');
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('последняя открытая вкладка «Брак» запоминается', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns/photos?*': () => json([]),
        '/partner-api/returns?*': () => json(defectPage())
      });
      renderApp('/returns/defect');
      await screen.findByText('Сайлентблок STELLOX');
      expect(window.localStorage.getItem('partner-office.returns-section')).toBe('defect');
    });
  });

  describe('«Полка»', () => {
    const shelfRow = (extra = {}) => ({ key: 'fbs:1:12', return_type: 'fbs', id: 12, client_id: '1', name: 'Шрус NAKAYAMA', offer_id: 'NJ8042NY', posting_number: '0104848991-0347-1', qty: 2,
      decision: { outcome: 'shelf', status: 'on_shelf', status_name: 'На полке', warehouse: 'ГОМЕЛЬ — партнёр', onec: { number: 'НФУ1-005072', at: '2026-11-10T10:45:12' }, partner_ack_at: null, ...extra } });
    const shelfPage = (rows = [shelfRow()]) => ({ items: rows, total: rows.length, page: 1, page_size: 50, snapshot_at: null, partial: false, cabinets });

    it('показывает позиции на полке: склад партнёра, документ 1С, статус и счётчик вкладки', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(shelfPage())
      });
      renderApp('/returns/shelf');
      await screen.findByText('Шрус NAKAYAMA');
      expect(param(listing(calls).url, 'section')).toBe('shelf');
      const region = screen.getByRole('region', { name: 'Возвраты на полке' });
      for (const text of ['ГОМЕЛЬ — партнёр', '№НФУ1-005072', 'На полке']) expect(within(region).getByText(text)).toBeInTheDocument();
      for (const name of ['Склад партнёра', 'Перемещено', 'Статус']) expect(within(region).getByRole('columnheader', { name })).toBeInTheDocument();
      expect(within(region).queryByRole('columnheader', { name: 'Отметка' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Положил на полку' })).not.toBeInTheDocument();
      expect(within(region).queryByRole('columnheader', { name: 'Приёмка' })).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Полка/ })).toHaveAttribute('href', '/returns/shelf');
    });

    it('резерв под заказ: бейдж «В резерве», заказ и количество; фильтр «Состояние» уходит на сервер и лежит в адресе', async () => {
      const user = userEvent.setup();
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(shelfPage([shelfRow({ status: 'reserved', status_name: 'В резерве',
          reservations: [{ order_id: 5, posting_number: '0123-0005-1', qty: 2, state: 'reserved', state_name: 'В резерве', at: '2026-11-26T07:30:00' }] })]))
      });
      renderApp('/returns/shelf?stock=reserved,lost');
      await screen.findByText('Шрус NAKAYAMA');
      expect(param(listing(calls).url, 'stock')).toBe('reserved');     // неизвестное значение из адреса отброшено
      const region = screen.getByRole('region', { name: 'Возвраты на полке' });
      expect(within(region).getByText('В резерве')).toBeInTheDocument();
      expect(within(region).getByText('Под заказ 0123-0005-1')).toBeInTheDocument();
      expect(within(region).getByText(/^2 шт\. · /)).toBeInTheDocument();
      const group = screen.getByRole('group', { name: 'Состояние' });
      expect(within(group).getByRole('checkbox', { name: 'В резерве' })).toBeChecked();
      await user.click(within(group).getByRole('checkbox', { name: 'Списан' }));
      await waitFor(() => expect(param(listing(calls).url, 'stock')).toBe('reserved,written_off'));
      expect(screen.getByRole('button', { name: /Состояние: Списан/ })).toBeInTheDocument();
    });

    it('списание по остатку 1С: «Списан по остатку 1С» без номера заказа', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(shelfPage([shelfRow({ status: 'written_off', status_name: 'Списан',
          reservations: [{ order_id: 0, posting_number: null, qty: 1, state: 'written_off', state_name: 'Списан', source: 'onec', at: '2026-11-26T09:30:00' }] })]))
      });
      renderApp('/returns/shelf?stock=written_off');
      await screen.findByText('Шрус NAKAYAMA');
      const region = screen.getByRole('region', { name: 'Возвраты на полке' });
      expect(within(region).getByText('Списан по остатку 1С')).toBeInTheDocument();
      expect(within(region).queryByText(/№0/)).not.toBeInTheDocument();
    });

    it('на «Полке» нет отметки «Положил на полку», колонки «Отметка» и её фильтра, даже с правом «Приём возвратов»', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4, 5] }),
        '/partner-api/returns?*': () => json(shelfPage())
      });
      renderApp('/returns/shelf?ack=no');
      await screen.findByText('Шрус NAKAYAMA');
      expect(screen.queryByRole('button', { name: 'Положил на полку' })).not.toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Отметка' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Название пункта')).not.toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Приёмка' })).not.toBeInTheDocument();
      expect(param(listing(calls).url, 'ack')).toBeNull();   // старая ссылка с ?ack= на сервер не уходит
    });

    it('возврат на уже открытую вкладку показывает прежний список сразу, без скелетона, и обновляет его в фоне', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': (_init, url) => json(url?.includes('section=shelf')
          ? { items: [{ key: 'fbs:1:50', return_type: 'fbs', id: 50, client_id: '1', name: 'Шрус на полке', qty: 1, decision: { outcome: 'shelf', status: 'on_shelf', status_name: 'На полке' } }], total: 1, page: 1, page_size: 50, snapshot_at: null, partial: false }
          : received())
      });
      renderApp('/returns/received');
      await screen.findByText('Товар А');
      const user = userEvent.setup();
      await user.click(screen.getByRole('link', { name: /^Полка/ }));
      await screen.findByText('Шрус на полке');
      // с этого момента любой скелетон — это перезагрузка списка, которой быть не должно
      let skeletons = 0;
      const observer = new MutationObserver(records => {
        for (const record of records) record.addedNodes.forEach(node => {
          if (node instanceof Element && (node.matches('.po-skeleton-common__skeleton') || node.querySelector('.po-skeleton-common__skeleton'))) skeletons += 1;
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
      const before = calls.filter(c => c.url.includes('section=received') && !c.url.includes('pageSize=1')).length;
      await user.click(screen.getByRole('link', { name: /^Получено/ }));
      // строки на месте в тот же момент, счётчик вкладки не обнулился
      expect(screen.getByText('Товар А')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Получено\s*1$/ })).toBeInTheDocument();
      await waitFor(() => expect(calls.filter(c => c.url.includes('section=received') && !c.url.includes('pageSize=1')).length).toBeGreaterThan(before));
      await user.click(screen.getByRole('link', { name: /^Полка/ }));
      expect(screen.getByText('Шрус на полке')).toBeInTheDocument();
      observer.disconnect();
      expect(skeletons).toBe(0);
    });

    it('счётчики вкладок: у «Ждёт получения» и «Получено» запрашивается и число на полке', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(received())
      });
      renderApp('/returns/waiting');
      await screen.findByText('Товар А');
      await waitFor(() => expect(calls.some(c => c.url.includes('section=shelf') && c.url.includes('pageSize=1'))).toBe(true));
      expect(calls.some(c => c.url.includes('section=received') && c.url.includes('pageSize=1'))).toBe(true);
    });
  });

  describe('«Возврат поставщику» и «Возврат на склад»', () => {
    const outboundRow = (extra = {}, decision = {}) => ({ key: 'fbo:9c1e:1', return_type: 'fbo', id: null, client_id: '1', name: 'NAKAYAMA NJ1694NY - Шрус', offer_id: 'NJ1694NY', box_barcode: 'ii15854304554', qty: 1,
      decision: { outcome: 'supplier', status: 'registered', status_name: 'Оформлен', warehouse: 'Минск — возвраты', doc_number: 'ВП-000214', ttn: { name: 'ТТН-214.pdf', size: 186368 }, ...decision }, ...extra });
    const outboundPage = (rows = [outboundRow()]) => ({ items: rows, total: rows.length, page: 1, page_size: 50, snapshot_at: null, partial: false, cabinets });

    it('«Возврат поставщику»: склад и документ, статус и кнопка «Скачать ТТН», без колонки «Кому»', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage())
      });
      renderApp('/returns/supplier');
      await screen.findByText('NAKAYAMA NJ1694NY - Шрус');
      expect([param(listing(calls).url, 'section'), param(listing(calls).url, 'to')]).toEqual(['outbound', 'supplier']);
      const region = screen.getByRole('region', { name: 'Возвраты поставщику' });
      for (const name of ['Склад и документ', 'ТТН', 'Статус']) expect(within(region).getByRole('columnheader', { name })).toBeInTheDocument();
      expect(within(region).queryByRole('columnheader', { name: 'Кому' })).not.toBeInTheDocument();
      const row = within(region).getAllByRole('row')[1];
      for (const text of ['Минск — возвраты', 'ВП-000214', 'Оформлен']) expect(within(row).getByText(text)).toBeInTheDocument();
      expect(within(row).getByRole('button', { name: 'Скачать ТТН' })).toBeInTheDocument();
    });

    it('«Возврат на склад»: наш склад и № 1С, статус, колонки ТТН нет', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage([
          outboundRow({ key: 'fbo:3d91:1', name: 'NAKAYAMA Q4225 - Диск тормозной' }, { outcome: 'us', status: 'transfer_created', status_name: 'Перемещение создано', warehouse: 'Основной склад M1', doc_number: null, ttn: null, onec: { number: 'НФУ1-005090', at: '2026-11-10T12:05:40' } })
        ]))
      });
      renderApp('/returns/warehouse');
      await screen.findByText('NAKAYAMA Q4225 - Диск тормозной');
      expect([param(listing(calls).url, 'section'), param(listing(calls).url, 'to')]).toEqual(['outbound', 'us']);
      const region = screen.getByRole('region', { name: 'Возвраты на склад' });
      for (const name of ['Склад и документ', 'Статус']) expect(within(region).getByRole('columnheader', { name })).toBeInTheDocument();
      for (const name of ['ТТН', 'Кому']) expect(within(region).queryByRole('columnheader', { name })).not.toBeInTheDocument();
      const row = within(region).getAllByRole('row')[1];
      for (const text of ['Основной склад M1', '№НФУ1-005090', 'Перемещение создано']) expect(within(row).getByText(text)).toBeInTheDocument();
      expect(within(row).queryByRole('button', { name: 'Скачать ТТН' })).not.toBeInTheDocument();
    });

    describe('приёмка перемещения на склад партнёра', () => {
      const incoming = (decision = {}) => outboundRow({ key: 'fbo:9:1', client_id: '999', name: 'Болт головки блока' }, { outcome: 'us', status: 'transfer_created', status_name: 'Перемещение создано',
        warehouse: 'Основной склад M1', doc_number: null, ttn: null, onec: { number: 'НФУ1-005695' }, incoming: true, can_accept: true, from: 'OZON BY', positions: 3, ...decision });
      const open = async (accept: () => ReturnType<typeof json>, permissions = [4, 5]) => {
        let row = incoming();
        const calls = mockApi({
          '/partner-api/auth/me': () => json({ id: 1, name: 'РФ', email: null, permissions }),
          'POST /partner-api/returns/accept-transfer': () => { const response = accept(); if (response.status === 200) row = incoming({ status: 'transfer_accepted', status_name: 'Перемещение принято', can_accept: false }); return response; },
          '/partner-api/returns?*': () => json(outboundPage([row]))
        });
        renderApp('/returns/warehouse');
        await screen.findByText('Болт головки блока');
        return calls;
      };

      it('«Принять»: подтверждение с числом позиций, запрос и новый статус', async () => {
        const calls = await open(() => json({ accepted: ['fbo:9:1'], numbers: ['НФУ1-005695'] }));
        expect(screen.getByText('Со склада «OZON BY»')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Принять' }));
        const dialog = await screen.findByRole('dialog', { name: 'Принять перемещение' });
        expect(within(dialog).getByText(/ещё 2/)).toBeInTheDocument();
        expect(calls.some(call => call.url.includes('accept-transfer'))).toBe(false);
        await userEvent.click(within(dialog).getByRole('button', { name: 'Принять' }));
        expect(await screen.findByText('Перемещение принято')).toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Принять' })).not.toBeInTheDocument();
        const call = calls.find(item => item.url.includes('accept-transfer'))!;
        expect(call.body).toEqual({ keys: ['fbo:9:1'] });
      });

      it('отказ 1С виден в окне, статус не меняется', async () => {
        await open(() => json({ error: '1С не провела перемещение: нет остатка' }, 409));
        await userEvent.click(screen.getByRole('button', { name: 'Принять' }));
        const dialog = await screen.findByRole('dialog', { name: 'Принять перемещение' });
        await userEvent.click(within(dialog).getByRole('button', { name: 'Принять' }));
        expect(await within(dialog).findByText('1С не провела перемещение: нет остатка')).toBeInTheDocument();
        expect(screen.getByText('Перемещение создано')).toBeInTheDocument();
      });

      it('без права «Приём возвратов» кнопки нет', async () => {
        await open(() => json({}), [4]);
        expect(screen.queryByRole('button', { name: 'Принять' })).not.toBeInTheDocument();
      });
    });

    describe('отправка перемещения', () => {
      const outgoing = (decision = {}) => outboundRow({ key: 'fbo:9:1', name: 'Болт головки блока' }, { outcome: 'us', status: 'transfer_created', status_name: 'Перемещение создано',
        warehouse: 'Основной склад M1', doc_number: null, ttn: null, onec: { number: 'НФУ1-005695' }, can_ship: true, positions: 3, ...decision });
      const shipment = { track: 'CDEK-1', transport: 'Газель А123', comment: null, at: '2026-12-23T10:00:00' };
      const open = async (row = outgoing(), permissions = [4, 5]) => {
        let current = row;
        const calls = mockApi({
          '/partner-api/auth/me': () => json({ id: 2, name: 'РБ', email: null, permissions }),
          'POST /partner-api/returns/ship-transfer': () => { current = outgoing({ shipment }); return json({ shipped: ['fbo:9:1'] }); },
          '/partner-api/returns?*': () => json(outboundPage([current]))
        });
        renderApp('/returns/warehouse');
        await screen.findByText('Болт головки блока');
        return calls;
      };

      it('форма: пустую не отправляет, данные уходят на весь документ и видны в строке', async () => {
        const calls = await open();
        await userEvent.click(screen.getByRole('button', { name: 'Отправить' }));
        const dialog = await screen.findByRole('dialog', { name: 'Отправить на склад' });
        await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить' }));
        expect(within(dialog).getByText('Заполните хотя бы одно поле.')).toBeInTheDocument();
        await userEvent.type(within(dialog).getByLabelText('Трек-номер'), ' CDEK-1');
        await userEvent.type(within(dialog).getByLabelText('Машина или перевозчик'), 'Газель А123');
        expect(within(dialog).getByRole('checkbox')).toBeChecked();
        await userEvent.click(within(dialog).getByRole('button', { name: 'Отправить' }));
        expect(await screen.findByText('Транспорт: Газель А123')).toBeInTheDocument();
        expect(screen.getByText('Перемещение отправлено').closest('.po-badge__badge')).toHaveClass('po-badge__warning');
        expect(screen.queryByText('Перемещение создано')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
        const sent = calls.filter(call => call.url.includes('ship-transfer'));
        expect(sent.map(call => call.body)).toEqual([{ keys: ['fbo:9:1'], track: 'CDEK-1', transport: 'Газель А123', comment: '', wholeDocument: true }]);
      });

      it('получатель видит пометку, но не кнопку отправки', async () => {
        await open(outgoing({ can_ship: null, incoming: true, can_accept: true, shipment }));
        expect(screen.getByText('Транспорт: Газель А123')).toBeInTheDocument();
        expect(screen.getByText(/CDEK-1/)).toBeInTheDocument();
        expect(screen.getByText('Перемещение отправлено')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Отправить|Изменить/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Принять' })).toBeInTheDocument();
      });

      it('после приёмки статус «Перемещение принято», пометка остаётся', async () => {
        await open(outgoing({ can_ship: null, status: 'transfer_accepted', status_name: 'Перемещение принято', shipment }));
        expect(screen.getByText('Перемещение принято')).toBeInTheDocument();
        expect(screen.queryByText('Перемещение отправлено')).not.toBeInTheDocument();
        expect(screen.getByText('Транспорт: Газель А123')).toBeInTheDocument();
      });

      it('при правке «весь документ» выключен; без права кнопки нет', async () => {
        await open(outgoing({ shipment }));
        await userEvent.click(screen.getByRole('button', { name: 'Изменить' }));
        const dialog = await screen.findByRole('dialog', { name: 'Изменить данные отправки' });
        expect(within(dialog).getByLabelText('Трек-номер')).toHaveValue('CDEK-1');
        expect(within(dialog).getByRole('checkbox')).not.toBeChecked();
        cleanup();
        await open(outgoing(), [4]);
        expect(screen.queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument();
      });
    });

    it('вкладки: В пути, Ждёт получения, Получено, Полка, Возврат поставщику, Возврат на склад; «К отправке» больше нет', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage())
      });
      renderApp('/returns/supplier');
      await screen.findByText('NAKAYAMA NJ1694NY - Шрус');
      const nav = screen.getByRole('navigation', { name: 'Разделы возвратов' });
      expect(within(nav).getAllByRole('link').map(link => [link.textContent?.replace(/\d[\d\s\u00a0]*$/, '').trim(), link.getAttribute('href')])).toEqual([
        ['В пути', '/returns/transit'], ['Ждёт получения', '/returns/waiting'], ['Получено', '/returns/received'], ['Полка', '/returns/shelf'],
        ['Возврат поставщику', '/returns/supplier'], ['Возврат на склад', '/returns/warehouse'], ['Брак', '/returns/defect']]);
      expect(within(nav).queryByText(/К отправке/)).not.toBeInTheDocument();
    });

    it('счётчики двух вкладок считаются по адресату: поставщику и на склад', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(received())
      });
      renderApp('/returns/received');
      await screen.findByText('Товар А');
      await waitFor(() => expect(calls.some(c => c.url.includes('section=outbound') && c.url.includes('to=supplier') && c.url.includes('pageSize=1'))).toBe(true));
      expect(calls.some(c => c.url.includes('section=outbound') && c.url.includes('to=us') && c.url.includes('pageSize=1'))).toBe(true);
    });

    it('если сервер отдаёт счётчики с разбивкой supplier/us, вкладки берут их оттуда без отдельных запросов', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns/counts': () => json({ counts: { waiting: 1, received: 2, shelf: 3, supplier: 4, us: 5, outbound: 9 } }),
        '/partner-api/returns?*': () => json(received())
      });
      renderApp('/returns/received');
      await screen.findByText('Товар А');
      expect(await screen.findByRole('link', { name: /^Возврат поставщику\s*4$/ })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /^Возврат на склад\s*5$/ })).toBeInTheDocument();
      expect(calls.some(c => c.url.includes('section=outbound') && c.url.includes('pageSize=1'))).toBe(false);
    });

    it('старая ссылка «К отправке» ведёт во «Возврат поставщику», а с dest=us — во «Возврат на склад»', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage())
      });
      renderApp('/returns/outbound');
      await screen.findByRole('region', { name: 'Возвраты поставщику' });
      expect(param(listing(calls).url, 'to')).toBe('supplier');
      cleanup();
      const other = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage())
      });
      renderApp('/returns/outbound?dest=us');
      await screen.findByRole('region', { name: 'Возвраты на склад' });
      expect(param(listing(other).url, 'to')).toBe('us');
    });

    it('«Скачать ТТН» запрашивает файл по ключу позиции и сохраняет его под своим именем', async () => {
      URL.createObjectURL = vi.fn(() => 'blob:ttn');
      URL.revokeObjectURL = vi.fn();
      const clicked: string[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download); });
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage()),
        '/partner-api/returns/ttn?*': () => ({ status: 200, file: new TextEncoder().encode('%PDF-1.4'), headers: { 'Content-Type': 'application/pdf' } })
      });
      renderApp('/returns/supplier');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Скачать ТТН' }));
      await waitFor(() => expect(clicked).toEqual(['ТТН-214.pdf']));
      const request = calls.find(c => c.url.startsWith('/partner-api/returns/ttn'))!;
      expect(request.url).toBe('/partner-api/returns/ttn?key=fbo%3A9c1e%3A1');
      expect(screen.queryByText('Не удалось скачать ТТН')).not.toBeInTheDocument();
      click.mockRestore();
    });

    it('файл недоступен или не найден: понятная ошибка вместо пустого скачивания', async () => {
      URL.createObjectURL = vi.fn(() => 'blob:ttn');
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage()),
        '/partner-api/returns/ttn?*': () => json({ error: 'ТТН не найдена.' }, 404)
      });
      renderApp('/returns/supplier');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Скачать ТТН' }));
      expect(await screen.findByText('Не удалось скачать ТТН')).toBeInTheDocument();
      expect(screen.getByText(/ТТН не найдена: возможно, позиция уже изменилась/)).toBeInTheDocument();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it('сбой сервиса при скачивании: сообщение «сейчас недоступен»', async () => {
      mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage()),
        '/partner-api/returns/ttn?*': () => json({ error: 'x' }, 503)
      });
      renderApp('/returns/supplier');
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Скачать ТТН' }));
      expect(await screen.findByText('Файл ТТН сейчас недоступен. Попробуйте позже.')).toBeInTheDocument();
    });

    it('в разделах нет фильтра «Кому» и поля пункта выдачи; параметр dest из адреса на сервер не уходит', async () => {
      const calls = mockApi({
        '/partner-api/auth/me': () => json({ id: 1, name: 'Партнёр', email: null, permissions: [4] }),
        '/partner-api/returns?*': () => json(outboundPage())
      });
      renderApp('/returns/supplier?dest=us');
      await screen.findByText('NAKAYAMA NJ1694NY - Шрус');
      expect(screen.queryByRole('group', { name: 'Кому' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Название пункта')).not.toBeInTheDocument();
      expect(param(listing(calls).url, 'to')).toBe('supplier');
    });
  });

  describe('узкие экраны', () => {
    const media = (matches: (query: string) => boolean) => vi.stubGlobal('matchMedia', (query: string) => ({
      matches: matches(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined
    }));
    afterEach(() => vi.unstubAllGlobals());

    it('планшет: панель скрыта, кнопка «Фильтры» открывает боковую панель, Esc закрывает и возвращает фокус', async () => {
      const calls = setup('/returns/received');
      media(query => query.includes('max-width: 767px') ? false : !query.includes('min-width: 1600px'));
      cleanup(); renderApp('/returns/received');
      await screen.findByText('Товар А');
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Название пункта')).not.toBeInTheDocument();
      const user = userEvent.setup();
      const button = screen.getByRole('button', { name: /^Фильтры/ });
      await user.click(button);
      const drawer = await screen.findByRole('complementary', { name: 'Фильтры' });
      await user.click(within(drawer).getByRole('checkbox', { name: 'Принят' }));
      await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('accepted'));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('complementary', { name: 'Фильтры' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Фильтры/ })).toHaveFocus();
    });

    it('телефон: вместо таблицы карточки, фильтры в шторке с кнопкой «Показать N»', async () => {
      media(query => query.includes('max-width: 767px'));
      const calls = setup('/returns/received');
      await screen.findByText('Товар А');
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(within(screen.getByRole('list', { name: 'Полученные возвраты' })).getByText('Товар А')).toBeInTheDocument();
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /^Фильтры/ }));
      const sheet = await screen.findByRole('complementary', { name: 'Фильтры' });
      await user.click(within(sheet).getByRole('checkbox', { name: 'Не принят' }));
      await waitFor(() => expect(param(listing(calls).url, 'mark')).toBe('rejected'));
      await user.click(within(sheet).getByRole('button', { name: 'Показать 1 возврат' }));
      expect(screen.queryByRole('complementary', { name: 'Фильтры' })).not.toBeInTheDocument();
    });
  });
});
