import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { MarkPatch, ReturnPage, ReturnRow } from '../api/returns';
import { ozonImage } from '../lib/images';
import { formatDate, formatQuantity, formatUtcDateTime } from '../lib/format';
import { Button } from '../ui/Button';
import { CopyValue } from '../ui/CopyValue';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';
import { StatusTag, type StatusTone } from '../ui/StatusTag';
import { Informer } from '../ui/Informer';
import { Lightbox } from '../ui/Lightbox';
import { ProductImage } from '../orders/OrdersTable';
import { HistoryButton, LinkTag, SchemaBadge } from './ReturnHistory';
import { ReturnMarkCell } from './ReturnMarkCell';
import { displayedRows, isResale, rowKey } from './returnsModel';
import type { ScanResult } from './useReturnActions';
import type { ReturnsSection } from './useReturnsQuery';
import { GiveoutDialog, GiveoutThumbnail, useGiveouts } from './Giveout';
import { DefectPhotos } from './DefectPhotos';
import { AcceptTransferDialog } from './AcceptTransferDialog';
import { ShipTransferDialog } from './ShipTransferDialog';
import emptyIllustration from '../assets/illustrations/returns-empty.webp';

const TH = 'po-table-cell-base__cell po-table-cell-base__th ozi-table-400-true po-table-cell-base__size-500 po-table-cell-base__vertical-align-top po-table-cell-base__bottomBorder po-table-cell-base__horizontal-align-left';
const TD = 'po-table-cell-base__cell po-table-cell-base__td ozi-table-500 po-table-cell-base__size-500 po-table-cell-base__vertical-align-top po-table-cell-base__bottomBorder po-table-cell-base__horizontal-align-left';
/** Колонка таблицы возвратов: ключ даёт класс `pa-returns__col--<key>` ячейкам, по нему CSS задаёт ширину. */
type Column = readonly [key: string, label: string];
const col = (key: string) => `pa-returns__col--${key}`;
const PRODUCT: Column = ['product', 'Товар'];
const POSTING: Column = ['posting', 'Отправление / коробка'];
const SHELF_COLUMNS: Column[] = [PRODUCT, POSTING, ['warehouse', 'Склад партнёра'], ['moved', 'Перемещено'], ['status', 'Статус']];
const SUPPLIER_COLUMNS: Column[] = [PRODUCT, POSTING, ['doc', 'Склад и документ'], ['ttn', 'ТТН'], ['status', 'Статус']];
const WAREHOUSE_COLUMNS: Column[] = [PRODUCT, POSTING, ['doc', 'Склад и документ'], ['status', 'Статус']];
const DEFECT_COLUMNS: Column[] = [PRODUCT, POSTING, ['comment', 'Ваш комментарий'], ['photos', 'Фото'], ['status', 'Статус']];
const mainColumns = (waiting: boolean, hasMark: boolean): Column[] => [PRODUCT, POSTING, ['supplier', 'Поставщик'], ['ozon-status', 'Статус Ozon'], ['place', 'Пункт выдачи'],
  ...(waiting ? [['giveout', 'Штрихкод получения'] as const] : []), ['date', 'Дата'], ['qty', 'Кол-во'], ...(hasMark ? [['mark', 'Приёмка'] as const] : [])];
/** Статусы решений «К отправке»: «Оформлен» ждёт отправки, остальные — движение товара уже произошло. */
const OUTBOUND_STATUS_TONES: Record<string, StatusTone> = { registered: 'warning', sent: 'success', transfer_created: 'info', transfer_accepted: 'success', received: 'success' };

/** Строки-заглушки по форме настоящих: таблица не прыгает, когда приходят данные. */
const skeletonRows = (count: number, hasMark: boolean) => Array.from({ length: count }, (_, i) => <tr key={`sk-${i}`} className="po-table-row__row" aria-hidden="true">
  <td className={`${TD} pa-col-product`}><div className="pa-returns__product"><Skeleton width={40} height={40} /><div className="pa-skeleton-stack"><Skeleton width="75%" height={16} /><Skeleton width="45%" height={12} /></div></div></td>
  <td className={TD}><div className="pa-skeleton-stack"><Skeleton width={130} height={16} /><Skeleton width={80} height={12} /></div></td>
  <td className={TD}><Skeleton width={90} height={16} /></td>
  <td className={TD}><Skeleton width={110} height={20} radius={4} /></td>
  <td className={TD}><div className="pa-skeleton-stack"><Skeleton width={110} height={16} /><Skeleton width={90} height={12} /></div></td>
  <td className={TD}><Skeleton width={80} height={16} /></td>
  <td className={TD}><Skeleton width={36} height={16} /></td>
  {hasMark && <td className={TD}><Skeleton width={84} height={20} radius={4} /></td>}
</tr>);
const skeletonCards = (count: number) => Array.from({ length: count }, (_, i) => <li key={`sk-${i}`} className="pa-returns-card" aria-hidden="true">
  <div className="pa-returns__product"><Skeleton width={40} height={40} /><div className="pa-skeleton-stack"><Skeleton width="70%" height={16} /><Skeleton width="40%" height={12} /></div></div>
  <div className="pa-skeleton-stack"><Skeleton width="90%" height={14} /><Skeleton width="60%" height={14} /><Skeleton width="75%" height={14} /></div>
</li>);

type Props = {
  section: ReturnsSection; canWork: boolean; phone: boolean; data: ReturnPage | null; items: ReturnRow[];
  loading: boolean; error: string; retryList: () => void; scanResult: ScanResult;
  ttnError: string; markError: string; saving: string[]; ttnBusy: string[];
  downloadTtn: (row: ReturnRow) => Promise<void>; mark: (row: ReturnRow, patch: MarkPatch, operationId?: string) => Promise<boolean>;
  highlighted: string | null; searching: boolean; loadingMore: boolean; moreError: string;
  /** Тост о результате приёмки: показывается, только когда сервер подтвердил постановку на разбор. */
  reviewNotice: string;
  /** Поиск, по которому показан список: нужен для уточнения сообщения сканера. */
  loadedSearch: string; onClearSearch: () => void;
  /** Ссылки «Также есть в»: под счётчиком списка, а если он пуст — в пустом состоянии. */
  foundElsewhere: ReactNode;
  hasMore: boolean; observable: boolean; scrollRef: RefObject<HTMLDivElement | null>;
  sentinelRef: RefObject<HTMLDivElement | null>; loadMore: () => void;
  onTransferAccepted: (number: string) => void; onTransferShipped: () => void; refresh: () => void;
  /** Показан архив вкладки «Возврат поставщику» / «Возврат на склад». */
  archive: (rows: ReturnRow[], archived: boolean) => Promise<boolean>; archiving: boolean; archiveError: string;
  /** Раздел и фильтры: при их смене выбранные строки сбрасываются. */
  selectionScope: string;
};
export function ReturnsResults({ section, canWork, phone, data, items, loading, error, retryList, scanResult, ttnError, markError, saving, ttnBusy, downloadTtn, mark, highlighted, searching, loadingMore, moreError, reviewNotice, loadedSearch, foundElsewhere, onClearSearch, hasMore, observable, scrollRef, sentinelRef, loadMore, onTransferAccepted, onTransferShipped, refresh, archive, archiving, archiveError, selectionScope }: Props) {
  const [shipping, setShipping] = useState<ReturnRow | null>(null);
  const [accepting, setAccepting] = useState<ReturnRow | null>(null);
  const [image, setImage] = useState<{ url: string; alt: string } | null>(null);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(new Set());
  const toggleUnits = (key: string) => setExpandedUnits(previous => {
    const next = new Set(previous);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const highlightedRow = useRef<HTMLTableRowElement>(null);
  const highlightedCard = useRef<HTMLLIElement>(null);
  useEffect(() => { if (highlighted) (highlightedRow.current ?? highlightedCard.current)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [highlighted, items]);
  const received = section === 'received';
  const pickable = section === 'waiting' || received;
  const shelf = section === 'shelf';
  const supplier = section === 'supplier';
  const warehouse = section === 'warehouse';
  const outbound = supplier || warehouse;
  const defect = section === 'defect';
  const cabinets = data?.cabinets ?? [];
  /** Убранная строка: видна только с фильтром «Архив», вместе с остальными. */
  const inArchive = (row: ReturnRow) => outbound && !!row.decision?.archived_at;
  /** Строка целиком (не отдельная штука), которую партнёр может убрать в архив или вернуть из него. */
  const canPick = (row: ReturnRow) => outbound && canWork && !!row.key && !row.unitOf && row.decision?.archivable != null
    && (row.decision.archivable || inArchive(row));
  const pickableRows = items.filter(canPick);
  const [selection, setSelection] = useState<{ scope: string; keys: Set<string> }>({ scope: selectionScope, keys: new Set() });
  // выбранными остаются только те, что всё ещё показаны в этом же списке
  const selected = pickableRows.filter(row => selection.scope === selectionScope && selection.keys.has(row.key!));
  const selectedKeys = new Set(selected.map(row => row.key!));
  const select = (keys: Set<string>) => setSelection({ scope: selectionScope, keys });
  const toggleRow = (key: string) => { const next = new Set(selectedKeys); if (!next.delete(key)) next.add(key); select(next); };
  const withSelect = pickableRows.length > 0;
  const changeArchive = async (rows: ReturnRow[], archived: boolean) => { if (await archive(rows, archived)) select(new Set()); };
  const toArchive = selected.filter(row => !inArchive(row));
  const toRestore = selected.filter(inArchive);
  const checkbox = (row: ReturnRow) => canPick(row) ? <input type="checkbox" className="po-checkbox" checked={selectedKeys.has(row.key!)} disabled={archiving}
    aria-label={`Выбрать: ${row.name || row.posting_number || 'возврат'}`} onChange={() => toggleRow(row.key!)} /> : null;
  const archiveButton = (row: ReturnRow) => canPick(row) ? <div className="pa-returns__accept"><Button variant="action-secondary" size={400} disabled={archiving}
    onClick={() => changeArchive([row], !inArchive(row))}>{inArchive(row) ? 'Вернуть' : 'В архив'}</Button></div> : null;
  const cabinetName = (row: ReturnRow) => cabinets.find(c => c.ozonClientId === row.client_id)?.name || '—';
  const rows = displayedRows(items, expandedUnits);
  const giveoutIds = section === 'waiting' ? cabinets.filter(c => items.some(row => row.client_id === c.ozonClientId)).map(c => c.id) : [];
  const giveouts = useGiveouts(giveoutIds);
  const [giveoutId, setGiveoutId] = useState<number | null>(null);
  const giveoutCell = (row: ReturnRow) => {
    const cabinet = cabinets.find(c => c.ozonClientId === row.client_id);
    return cabinet ? <GiveoutThumbnail data={giveouts.items[cabinet.id]} onClick={() => setGiveoutId(cabinet.id)} /> : <span className="pa-sub">—</span>;
  };
  const hasMark = pickable && (canWork || received);
  /** Колонка «Статус Ozon» есть в «Ждёт получения» и «Получено»; на полке и в отправке её нет. */
  const hasOzonStatus = !shelf && !outbound && !defect;
  /** Кнопка «История позиции»: рядом со статусом Ozon, а где такой колонки нет (полка, отправка) — в товаре. */
  const historyButton = (row: ReturnRow) => <HistoryButton title={row.name || 'Товар'} history={row.history} schema={row.schema}
    posting={row.pair?.posting_number || (row.return_type === 'fbo' ? null : row.posting_number)} resalePosting={isResale(row) ? row.posting_number : null}
    box={row.return_type === 'fbo' ? (row.box_barcode || (row.box_id ? `bx${row.box_id}` : null)) : null} />;
  const productCell = (row: ReturnRow) => <div className="pa-returns__product">
    <ProductImage url={row.image_url ?? null} alt={row.name || 'Товар'} onOpen={setImage} />
    <div className="pa-returns__product-info"><div className="pa-product" title={row.name || undefined}>{row.name || '—'}</div><div className="pa-sub pa-returns__sub"><SchemaBadge schema={row.schema} resale={isResale(row)} />{row.offer_id ? <CopyValue value={row.offer_id} label="артикул" /> : '—'}{cabinets.length > 1 && cabinetName(row) !== '—' ? ` · ${cabinetName(row)}` : ''}
        <LinkTag link={row.pair?.link} />
        {!hasOzonStatus && historyButton(row)}</div>
      {(row.units?.length || row.unitOf) && <button type="button" className="pa-link pa-returns__units-toggle" onClick={() => toggleUnits((row.unitOf || row.key)!)}>{row.unitOf ? 'Свернуть' : `${row.units!.length} шт. · Разобрать по штукам`}</button>}</div></div>;
  const barcodeLines = (row: ReturnRow) => {
    const alreadyShown = new Set([row.box_barcode, row.return_type === 'fbo' ? null : row.barcode].filter(Boolean));
    const codes = [...new Set([row.ii_code, row.pair?.barcode].filter((value): value is string => !!value && !alreadyShown.has(value)))];
    return codes.map(code => <div className="pa-sub" key={code}><CopyValue value={code} label="штрихкод возврата" /></div>);
  };
  const postingCell = (row: ReturnRow) => {
    if (isResale(row) && row.pair?.posting_number) return <>
      <CopyValue value={row.pair.posting_number} label="номер отправления FBS"><span className="pa-returns__side">FBS</span>{row.pair.posting_number}</CopyValue>
      <div className="pa-sub">FBO · {row.posting_number ? <CopyValue value={row.posting_number} label="номер отправления FBO" /> : '—'}</div>{barcodeLines(row)}</>;
    const main = row.return_type === 'fbo' ? (row.box_barcode || (row.box_id ? `boxId ${row.box_id}` : 'Коробка FBO')) : (row.posting_number || '—');
    const copyable = row.return_type === 'fbo' ? (row.box_barcode || (row.box_id ? String(row.box_id) : null)) : row.posting_number;
    return <><CopyValue value={copyable} label={row.return_type === 'fbo' ? 'код коробки' : 'номер отправления'}>{main}</CopyValue>
      <div className="pa-sub">{row.return_type === 'fbo'
        ? (row.pair?.posting_number ? <>{row.pair.schema || 'FBS'} · <CopyValue value={row.pair.posting_number} label="номер отправления" /></> : 'Коробка FBO')
        : row.barcode ? <CopyValue value={row.barcode} label="код этикетки" /> : 'Возврат'}</div>{barcodeLines(row)}</>;
  };
  const supplierCell = (row: ReturnRow) => row.supplier ? <>{row.supplier}{isResale(row) ? <div className="pa-sub">по заказу FBS</div> : row.return_type === 'fbo' && row.pair ? <div className="pa-sub">по заказу возврата</div> : null}</> : <span className="pa-sub">—</span>;
  const pairReason = (row: ReturnRow) => row.pair?.reason ? <div className="pa-sub" title={row.pair.reason}>{row.pair.reason}</div> : null;
  const statusBadge = (row: ReturnRow) => <div className="pa-returns__status-box"><StatusTag tone={row.status === 'ArrivedAtReturnPlace' ? 'success' : 'info'}>{row.status_name || '—'}</StatusTag>{historyButton(row)}</div>;
  const placeCell = (row: ReturnRow) => <>{row.target_place || '—'}<div className="pa-sub">{row.target_place_addr}</div></>;
  const outboundDoc = (row: ReturnRow) => {
    const doc = row.decision?.outcome === 'us' ? (row.decision?.onec?.number ? `№${row.decision.onec.number}` : '') : row.decision?.doc_number || '';
    return <>{row.decision?.warehouse || '—'}<div className="pa-sub">{doc ? <CopyValue value={doc} label="номер документа">{doc}</CopyValue> : ''}</div>{row.decision?.incoming && row.decision.from ? <div className="pa-sub">Со склада «{row.decision.from}»</div> : null}</>;
  };
  const outboundTtn = (row: ReturnRow) => row.decision?.ttn
    ? <Button variant="secondary" size={400} disabled={!!row.key && ttnBusy.includes(row.key)} onClick={() => downloadTtn(row)}>Скачать ТТН</Button>
    : <span className="pa-sub">—</span>;
  /** Как едет товар: пометка отправителя, её видят обе стороны перемещения. */
  const shipmentNote = (row: ReturnRow) => {
    const shipment = row.decision?.shipment;
    return shipment ? <div className="pa-ship-note">
      <div>Отправлено{shipment.at ? ` ${formatUtcDateTime(shipment.at)}` : ''}</div>
      {shipment.track && <div>Трек-номер: <CopyValue value={shipment.track} label="трек-номер" /></div>}
      {shipment.transport && <div>Транспорт: {shipment.transport}</div>}
      {shipment.comment && <div>{shipment.comment}</div>}
    </div> : null;
  };
  /** Под статусом — пометка строки: так видно, что возврат разобран системой, а не сотрудником. */
  /** Отправленное, но ещё не принятое перемещение. Своего статуса у решения нет: признак — данные отправки. */
  const isShipped = (row: ReturnRow) => row.decision?.status === 'transfer_created' && Boolean(row.decision.shipment);
  const outboundStatus = (row: ReturnRow) => <>{isShipped(row) ? <StatusTag tone="warning">Перемещение отправлено</StatusTag>
    : <StatusTag tone={OUTBOUND_STATUS_TONES[row.decision?.status ?? ''] ?? 'neutral'}>{row.decision?.status_name || '—'}</StatusTag>}
    {row.comment ? <div className="pa-sub">{row.comment}</div> : null}
    {warehouse && shipmentNote(row)}
    {inArchive(row) ? <div className="pa-sub">В архиве с {formatUtcDateTime(row.decision!.archived_at!)}</div> : null}
    {archiveButton(row)}
    {warehouse && canWork && row.decision?.can_ship && row.key && !row.unitOf ? <div className="pa-returns__accept"><Button variant={row.decision.shipment ? 'action-secondary' : undefined} size={400} onClick={() => setShipping(row)}>{row.decision.shipment ? 'Изменить' : 'Отправить'}</Button></div> : null}
    {warehouse && canWork && row.decision?.can_accept && row.key && !row.unitOf ? <div className="pa-returns__accept"><Button size={400} onClick={() => setAccepting(row)}>Принять</Button></div> : null}</>;
  const shelfWarehouse = (row: ReturnRow) => row.decision?.warehouse || '—';
  const shelfMoved = (row: ReturnRow) => <>{row.decision?.onec?.number ? <CopyValue value={row.decision.onec.number} label="номер документа 1С">{`№${row.decision.onec.number}`}</CopyValue> : '—'}
    <div className="pa-sub">{row.decision?.onec?.at ? formatUtcDateTime(row.decision.onec.at) : ''}</div></>;
  // «Полка»: позиция свободна, в резерве под заказ партнёра или списана, когда заказ отправлен. Под статусом — заказы резерва.
  const SHELF_TONES: Record<string, StatusTone> = { reserved: 'warning', written_off: 'neutral' };
  const shelfStatus = (row: ReturnRow) => <>
    <StatusTag tone={SHELF_TONES[row.decision?.status ?? ''] ?? 'success'}>{row.decision?.status_name || 'На полке'}</StatusTag>
    {(row.decision?.reservations ?? []).map(reservation => <div className="pa-sub pa-shelf-reservation" key={`${reservation.order_id}:${reservation.state}:${reservation.source ?? ''}:${reservation.at ?? ''}`}>
      <div>{reservation.source === 'onec' ? 'Списан по остатку 1С'
        : <>{reservation.state === 'written_off' ? 'Списан по заказу' : 'Под заказ'} {reservation.posting_number || `№${reservation.order_id}`}</>}</div>
      <div>{formatQuantity(reservation.qty)}{reservation.at ? ` · ${formatUtcDateTime(reservation.at)}` : ''}</div>
    </div>)}
  </>;
  // «Брак»: комментарий и фото, которые партнёр приложил при приёмке; статус — решение сотрудника и его дата.
  const defectComment = (row: ReturnRow) => row.comment ? <span className="pa-defect-comment">{row.comment}</span> : <span className="pa-sub">—</span>;
  const defectPhotos = (row: ReturnRow) => <DefectPhotos keys={row.units?.length ? row.units.map(unit => unit.key!).filter(Boolean) : row.key ? [row.key] : []} />;
  const defectStatus = (row: ReturnRow) => <><StatusTag tone="negative">{row.decision?.status_name || 'Брак'}</StatusTag>
    <div className="pa-sub">{row.decision?.status_at ? formatUtcDateTime(row.decision.status_at) : ''}</div></>;
  const markCell = (row: ReturnRow) => received && row.key?.startsWith('shelf-order:') && row.review === 'queue'
    ? <StatusTag tone="warning">На разборе</StatusTag>
    : <ReturnMarkCell row={row} canWork={canWork} busy={!!row.key && saving.includes(row.key)} onChange={(patch, operationId) => mark(row, patch, operationId)} />;
  const listLabel = supplier ? 'Возвраты поставщику' : warehouse ? 'Возвраты на склад' : shelf ? 'Возвраты на полке' : defect ? 'Возвраты с браком'
    : received ? 'Полученные возвраты' : 'Возвраты, ожидающие получения';
  const listEnd = <>
    <div ref={sentinelRef} className="pa-scroll__end" aria-hidden="true" />
    {moreError && <div className="pa-scroll__footer"><Informer kind="error" action={<Button variant="action-secondary" size={400} onClick={loadMore}>Повторить</Button>}>{moreError}</Informer></div>}
    {/* Запасной путь без автоподгрузки: клавиатура, старые браузеры. Обычно до этой кнопки не доходят. */}
    {hasMore && !loadingMore && !moreError && !loading && !observable && <div className="pa-scroll__footer"><Button variant="secondary" size={400} onClick={loadMore}>Показать ещё</Button></div>}
    {!hasMore && !loading && !error && items.length > 0 && data && data.total > data.page_size && <div className="pa-scroll__footer pa-muted" role="status">Показаны все возвраты: {data.total.toLocaleString('ru-RU')}</div>}
  </>;
  return <>
    {reviewNotice && <div className="pa-copy-toast" role="status"><span aria-hidden="true">✓</span> {reviewNotice}</div>}
    {received && !canWork && <Informer kind="info">Для изменения приёмки попросите владельца включить право «Приём возвратов».</Informer>}
        {error && <div className="pa-notice"><Informer kind="error" title="Не удалось загрузить возвраты" action={<Button variant="action-secondary" size={400} onClick={() => retryList()}>Повторить</Button>}>{error}</Informer></div>}
        {scanResult && <div className="pa-notice"><Informer kind={scanResult.kind}>{scanResult.notFoundCode && loadedSearch === scanResult.notFoundCode && (data?.total ?? 0) > 0
          ? `Код ${scanResult.notFoundCode}: точное совпадение не найдено. Проверьте найденные позиции вручную — приёмка не выполнена.`
          : scanResult.text}</Informer></div>}
        {ttnError && <div className="pa-notice"><Informer kind="error" title="Не удалось скачать ТТН">{ttnError}</Informer></div>}
        {archiveError && <div className="pa-notice"><Informer kind="error" title="Архив не изменён">{archiveError}</Informer></div>}
        {markError && <div className="pa-notice"><Informer kind="error" title="Отметка не сохранена">{markError}</Informer></div>}
        {data?.partial && !error && <div className="pa-notice"><Informer kind="warning">Не все кабинеты обновились. Некоторые данные могут быть устаревшими.</Informer></div>}
        {loading && !data && !error && <div className="pa-list__summary" role="status" aria-label="Загружаем возвраты"><Skeleton width={110} height={24} /><Skeleton width={190} height={16} /></div>}
        {data && !error && <div className="pa-list__summary"><div className="po-page__count" role="status" aria-live="polite">Найдено: {data.total.toLocaleString('ru-RU')}</div><span>Время выгрузки: {formatUtcDateTime(data.snapshot_at)}{data.fbo_snapshot_at ? ` · FBO: ${formatUtcDateTime(data.fbo_snapshot_at)}` : ''}</span></div>}
        {!loading && !error && items.length > 0 && foundElsewhere}
        {withSelect && !error && !loading && <div className="pa-returns__bulk">
          <label className="pa-filter-option ozi-table-500">
            <input type="checkbox" className="po-checkbox" disabled={archiving} checked={selected.length === pickableRows.length}
              ref={node => { if (node) node.indeterminate = selected.length > 0 && selected.length < pickableRows.length; }}
              onChange={event => select(event.target.checked ? new Set(pickableRows.map(row => row.key!)) : new Set())} />
            <span className="pa-filter-option__label">{hasMore ? 'Выбрать все загруженные' : 'Выбрать все'}</span>
          </label>
          {toArchive.length > 0 && <Button size={400} loading={archiving} onClick={() => changeArchive(toArchive, true)}>В архив ({toArchive.length})</Button>}
          {toRestore.length > 0 && <Button variant="secondary" size={400} loading={archiving} onClick={() => changeArchive(toRestore, false)}>Вернуть из архива ({toRestore.length})</Button>}
        </div>}
        {!loading && !error && data && items.length === 0 && <EmptyState illustration={emptyIllustration} action={foundElsewhere} title={searching ? 'По выбранным условиям ничего не найдено' : ({ waiting: 'Нет возвратов, ожидающих получения', transit: 'Нет возвратов в пути', received: 'Нет полученных возвратов', shelf: 'Нет возвратов на полке', supplier: 'Нет возвратов поставщику', warehouse: 'Нет возвратов на склад', defect: 'Нет возвратов с браком' } as const)[section]}>{searching ? <button type="button" className="pa-link" onClick={onClearSearch}>Сбросить поиск и фильтры</button> : 'Здесь появятся возвраты для этой вкладки.'}</EmptyState>}
        {!error && (loading || items.length > 0) && (
          phone
            ? <ul className="pa-returns-cards" aria-label={listLabel} aria-busy={loading}>{loading ? skeletonCards(6) : [...rows.map(row => <li ref={row.key === highlighted ? highlightedCard : undefined} className={`pa-returns-card${row.key === highlighted ? ' pa-returns__row--highlight' : ''}`} key={rowKey(row)}>
                {withSelect && checkbox(row)}
                {productCell(row)}
                <dl className="pa-returns-card__details">
                  <dt>Отправление / коробка</dt><dd>{postingCell(row)}</dd>
                  {defect ? <>
                    <dt>Ваш комментарий</dt><dd>{defectComment(row)}</dd>
                    <dt>Фото</dt><dd>{defectPhotos(row)}</dd>
                    <dt>Статус</dt><dd>{defectStatus(row)}</dd>
                    <dt>Кабинет</dt><dd>{cabinetName(row)}</dd>
                    <dt>Количество</dt><dd>{formatQuantity(row.qty)}</dd>
                  </> : outbound ? <>
                    <dt>Склад и документ</dt><dd>{outboundDoc(row)}</dd>
                    <dt>Статус</dt><dd>{outboundStatus(row)}</dd>
                    <dt>Кабинет</dt><dd>{cabinetName(row)}</dd>
                    <dt>Количество</dt><dd>{formatQuantity(row.qty)}</dd>
                  </> : shelf ? <>
                    <dt>Склад партнёра</dt><dd>{shelfWarehouse(row)}</dd>
                    <dt>Перемещено</dt><dd>{shelfMoved(row)}</dd>
                    <dt>Статус</dt><dd>{shelfStatus(row)}</dd>
                    <dt>Кабинет</dt><dd>{cabinetName(row)}</dd>
                    <dt>Количество</dt><dd>{formatQuantity(row.qty)}</dd>
                  </> : <>
                  <dt>Поставщик</dt><dd>{supplierCell(row)}</dd>
                  <dt>Статус Ozon</dt><dd>{statusBadge(row)}{pairReason(row)}</dd>
                  <dt>Пункт выдачи</dt><dd>{placeCell(row)}</dd>
                  {section === 'waiting' && <><dt>Штрихкод получения</dt><dd>{giveoutCell(row)}</dd></>}
                  <dt>Кабинет</dt><dd>{cabinetName(row)}</dd>
                  <dt>Дата возврата</dt><dd>{formatDate(row.return_date)}</dd>
                  <dt>Количество</dt><dd>{formatQuantity(row.qty)}</dd></>}
                </dl>
                {supplier && <div className="pa-returns__mark-box pa-returns-card__mark">{outboundTtn(row)}</div>}
                {hasMark && <div className="pa-returns__mark-box pa-returns-card__mark">{markCell(row)}</div>}
              </li>), ...(loadingMore ? skeletonCards(3) : [])]}</ul>
            : <div className="pa-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label={listLabel}><div className={`pa-table${outbound ? ` pa-table--outbound pa-table--${section}` : shelf ? ' pa-table--shelf' : defect ? ' pa-table--defect' : ` pa-table--main pa-table--${section}`}`}><table className="po-table__table"><thead><tr className="po-table-row__row">{withSelect && <th className={`${TH} ${col('select')}`}><span className="pa-visually-hidden">Выбор</span></th>}{(supplier ? SUPPLIER_COLUMNS : warehouse ? WAREHOUSE_COLUMNS : shelf ? SHELF_COLUMNS : defect ? DEFECT_COLUMNS : mainColumns(section === 'waiting', hasMark)).map(([key, label]) => <th className={`${TH} ${col(key)}`} key={key}>{label}</th>)}</tr></thead>
              <tbody>{loading ? skeletonRows(8, hasMark) : [...rows.map(row => <tr ref={row.key === highlighted ? highlightedRow : undefined} className={`po-table-row__row${row.key === highlighted ? ' pa-returns__row--highlight' : ''}`} key={rowKey(row)}>
                {withSelect && <td className={`${TD} ${col('select')}`}>{checkbox(row)}</td>}
                <td className={`${TD} pa-col-product ${col('product')}`}>{productCell(row)}</td>
                <td className={`${TD} ${col('posting')}`}>{postingCell(row)}</td>
                {defect ? <>
                  <td className={`${TD} ${col('comment')}`}>{defectComment(row)}<div className="pa-sub">{formatQuantity(row.qty)}</div></td>
                  <td className={`${TD} ${col('photos')}`}>{defectPhotos(row)}</td>
                  <td className={`${TD} ${col('status')}`}>{defectStatus(row)}</td>
                </> : outbound ? <>
                  <td className={`${TD} ${col('doc')}`}>{outboundDoc(row)}</td>
                  {supplier && <td className={`${TD} ${col('ttn')}`}>{outboundTtn(row)}</td>}
                  <td className={`${TD} ${col('status')}`}>{outboundStatus(row)}</td>
                </> : shelf ? <>
                  <td className={`${TD} ${col('warehouse')}`}>{shelfWarehouse(row)}<div className="pa-sub">{formatQuantity(row.qty)}</div></td>
                  <td className={`${TD} ${col('moved')}`}>{shelfMoved(row)}</td>
                  <td className={`${TD} ${col('status')}`}>{shelfStatus(row)}</td>
                </> : <>
                <td className={`${TD} ${col('supplier')}`}>{supplierCell(row)}</td>
                <td className={`${TD} ${col('ozon-status')}`}>{statusBadge(row)}{pairReason(row)}</td>
                <td className={`${TD} ${col('place')}`}>{placeCell(row)}</td>
                {section === 'waiting' && <td className={`${TD} ${col('giveout')}`}>{giveoutCell(row)}</td>}
                <td className={`${TD} ${col('date')}`}>{formatDate(row.return_date)}</td><td className={`${TD} ${col('qty')}`}>{formatQuantity(row.qty)}</td>
                {hasMark && <td className={`${TD} pa-returns__mark ${col('mark')}`}>{markCell(row)}</td>}
                </>}
              </tr>), ...(loadingMore ? skeletonRows(3, hasMark) : [])]}</tbody></table></div>{listEnd}</div>)}
        {phone && !loading && items.length > 0 && listEnd}
    {giveoutId !== null && giveouts.items[giveoutId]?.enabled && <GiveoutDialog id={giveoutId} name={cabinets.find(c => c.id === giveoutId)?.name ?? 'Ozon'} data={giveouts.items[giveoutId]!} canWork={canWork} reload={giveouts.reload} onClose={() => setGiveoutId(null)} />}
    {shipping && <ShipTransferDialog row={shipping} onClose={() => setShipping(null)} onStale={refresh}
      onShipped={() => { setShipping(null); onTransferShipped(); }} />}
    {accepting && <AcceptTransferDialog row={accepting} onClose={() => setAccepting(null)} onStale={refresh}
      onAccepted={number => { setAccepting(null); onTransferAccepted(number); }} />}
    {image && <Lightbox src={ozonImage(image.url, 800) ?? image.url} fallbackSrc={image.url} alt={image.alt} onClose={() => setImage(null)} />}
  </>;
}
