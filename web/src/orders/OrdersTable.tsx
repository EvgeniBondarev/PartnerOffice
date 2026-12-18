import { useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { OrderListItem } from '../api/orders';
import { formatDateTime, formatDateTimeShort, formatMoney, formatQuantity, orderDate, orderStatusBadgeKind } from '../lib/format';
import { hasPermission } from '../lib/permissions';
import type { PartnerProfile } from '../api/auth';
import { Badge } from '../ui/Badge';
import { CopyValue } from '../ui/CopyValue';
import { Icon } from '../ui/Icon';
import { Skeleton } from '../ui/Skeleton';
import { ozonImage } from '../lib/images';
import { OrderRowActions, type ActionKind } from './OrderRowActions';
import { ShipDeadline } from './ShipDeadline';

interface OrdersTableProps {
  items: OrderListItem[];
  /** Первая загрузка набора: вместо строк скелетон. */
  loading: boolean;
  /** Подгрузка следующей порции: скелетон добавляется внизу. */
  loadingMore?: boolean;
  partner: PartnerProfile | null;
  /** false — без кнопок «Принять»/«Отгрузить» (раздел «Отправленные»). */
  statusActions?: boolean;
  busy: { id: number; kind: ActionKind } | null;
  onOpen: (order: OrderListItem) => void;
  /** Открыть просмотр фото товара. */
  onImage: (image: { url: string; alt: string }) => void;
  onStatus: (order: OrderListItem) => void;
  onPrint: (order: OrderListItem) => void;
  onReturn: (order: OrderListItem) => void;
}

const TH = 'po-table-cell-base__cell po-table-cell-base__th ozi-table-400-true po-table-cell-base__size-500 po-table-cell-base__vertical-align-top po-table-cell-base__bottomBorder';
const TD = 'po-table-cell-base__cell po-table-cell-base__td ozi-table-500 po-table-cell-base__size-500 po-table-cell-base__vertical-align-top po-table-cell-base__bottomBorder';
const align = (side: 'left' | 'right') => `po-table-cell-base__horizontal-align-${side}`;

/**
 * Картинка товара: в таблице миниатюра (c100/c200, а не оригинал), по клику открывается просмотр.
 * Нет картинки или она не загрузилась — нейтральная заглушка.
 */
/**
 * Возвраты на «Полке» с артикулом заказа: зелёным — сколько свободно, отдельно — сколько уже в резерве под заказ.
 * «Принят» резервирует свободные позиции под заказ; после отправки заказа они списываются с полки.
 */
/** Полка в новой вкладке: позиции нужного состояния («На полке» / «В резерве») и поиск по артикулу заказа. */
function shelfLink(article: string | null | undefined, stock: 'on_shelf' | 'reserved') {
  const params = new URLSearchParams({ stock });
  if (article?.trim()) params.set('search', article.trim());
  return `/returns/shelf?${params}`;
}

export function ShelfStock({ order }: { order: Pick<OrderListItem, 'shelf' | 'quantity'> & { article?: string | null } }) {
  const shelf = order.shelf;
  if (!shelf || (shelf.available <= 0 && shelf.reserved <= 0)) return null;
  const need = Math.max(1, order.quantity ?? 1);
  return <>
    {shelf.reserved > 0 && <div className="pa-sub pa-tone pa-tone--success pa-shelf-stock">
      <a className="pa-shelf-stock__link" href={shelfLink(order.article, 'reserved')} target="_blank" rel="noopener noreferrer"
        onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
        В резерве: {formatQuantity(shelf.reserved)}
      </a>
    </div>}
    {shelf.available > 0 && shelf.reserved < need && <div className="pa-sub pa-tone pa-tone--success pa-shelf-stock" title="Свободные возвраты на вашей полке с тем же артикулом">
      <a className="pa-shelf-stock__link" href={shelfLink(order.article, 'on_shelf')} target="_blank" rel="noopener noreferrer"
        onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
        На полке: {formatQuantity(shelf.available)}
      </a>
    </div>}
  </>;
}

export function ProductImage({ url, alt, size = 48, onOpen }: { url: string | null; alt: string; size?: number; onOpen?: (image: { url: string; alt: string }) => void }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (!url || failed) {
    return (
      <div className="pa-photo pa-photo--empty" style={style} role="img" aria-label="Нет фото">
        <Icon name="ui-package" size={size >= 48 ? 24 : 16} />
      </div>
    );
  }
  const thumb = ozonImage(url, size > 56 ? 200 : 100) ?? url;
  const image = (
    <img
      className="pa-photo"
      style={style}
      src={thumb}
      srcSet={thumb === url ? undefined : `${thumb} 1x, ${ozonImage(url, size > 56 ? 400 : 200)} 2x`}
      alt={alt}
      loading="lazy"
      onError={(event) => {
        // Уменьшенной версии нет: пробуем оригинал, и только потом показываем заглушку.
        if (event.currentTarget.src !== url && thumb !== url) {
          event.currentTarget.removeAttribute('srcset');
          event.currentTarget.src = url;
        } else setFailed(true);
      }}
    />
  );
  if (!onOpen) return image;
  return (
    <button
      type="button"
      className="pa-photo__button"
      style={style}
      onClick={(event) => {
        event.stopPropagation();
        onOpen({ url, alt });
      }}
      onKeyDown={(event) => event.stopPropagation()}
      aria-label={`Увеличить фото: ${alt}`}
      title="Посмотреть фото"
    >
      {image}
    </button>
  );
}

export function ozonStatusBadgeStyle(color: string | null | undefined): CSSProperties | undefined {
  const trimmed = color?.trim();
  if (!trimmed) return undefined;
  const hex = /^#[\da-f]{6}$/i.test(trimmed)
    ? trimmed
    : /^#[\da-f]{3}$/i.test(trimmed)
      ? `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`
      : null;
  if (!hex) return undefined;
  const brightness = (0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16)) / 255;
  const textColor = brightness > 0.72 ? '#020617' : brightness > 0.5 ? '#0f172a' : '#fff';
  return {
    backgroundColor: hex,
    color: textColor,
    '--ozi-badge-color-background': hex,
    '--ozi-badge-color-text': textColor,
  } as CSSProperties;
}

const RETURN_OUTCOMES: Record<string, string> = { shelf: 'на полке', supplier: 'поставщику', us: 'на склад' };

/** Статус маркетплейса и статус Studio2; у заказа с оформленным возвратом — куда вернулась позиция. */
function Status({ order }: { order: OrderListItem }) {
  const ozonStyle = ozonStatusBadgeStyle(order.ozonStatusColor);
  return <div className="pa-orders-status">
    {order.marketplace?.toUpperCase() === 'OZON' && <div><span className="pa-muted">Ozon: </span>{order.ozonStatus ? <Badge kind="secondary neutral" title={order.ozonStatus} style={ozonStyle}>{order.ozonStatus}</Badge> : <span className="pa-muted">—</span>}</div>}
    <div><span className="pa-muted">Внутренний: </span>{order.status ? <Badge kind={orderStatusBadgeKind(order.status)} title={order.status}>{order.status}</Badge> : <span className="pa-muted">—</span>}</div>
    {order.returnOutcome && RETURN_OUTCOMES[order.returnOutcome] && <div className="pa-sub pa-tone pa-tone--success pa-return-outcome" title="Возврат принят сотрудниками, позиция учтена отдельно">
      Возврат оформлен: {RETURN_OUTCOMES[order.returnOutcome]}
    </div>}
  </div>;
}

function ShipBy({ order }: { order: OrderListItem }) {
  return (
    <>
      <div>{formatDateTime(orderDate(order.shippingDate, order.marketplace))}</div>
      <ShipDeadline order={order} />
      <div className="pa-sub">Принят: {formatDateTimeShort(orderDate(order.processingDate, order.marketplace))}</div>
    </>
  );
}


/** Строки-скелетоны на время загрузки: те же колонки, что у таблицы. */
function skeletonRows(count: number, showActions: boolean) {
  return Array.from({ length: count }, (_, row) => (
    <tr key={`skeleton-${row}`} className="po-table-row__row" aria-hidden="true">
      <td className={`${TD} ${align('left')} pa-col-product`}><div className="pa-returns__product pa-orders__product"><Skeleton width={48} height={48} /><div className="pa-returns__product-info"><Skeleton width="80%" height={20} /><div className="pa-skeleton-gap" /><Skeleton width={90} height={20} /></div></div></td>
      <td className={`${TD} ${align('left')} pa-col-posting`}><Skeleton width="90%" height={20} /></td>
      <td className={`${TD} ${align('left')} pa-col-status`}><Skeleton width="80%" height={24} /></td>
      <td className={`${TD} ${align('left')} pa-col-warehouse`}><Skeleton width="80%" height={20} /></td>
      <td className={`${TD} ${align('left')} pa-col-supplier`}><Skeleton width="70%" height={20} /></td>
      <td className={`${TD} ${align('left')} pa-col-date`}><Skeleton width="85%" height={20} /></td>
      <td className={`${TD} ${align('right')} pa-col-qty`}><Skeleton width={60} height={20} /></td>
      {showActions && <td className={`${TD} ${align('left')} pa-col-actions`}><Skeleton width={120} height={32} /></td>}
    </tr>
  ));
}

/** Таблица заказов по брендбуку (table.css): шапка, строки с подстрочником, hover и клик по строке открывают карточку. */
export function OrdersTable({ items, loading, loadingMore = false, partner, statusActions = true, busy, onOpen, onImage, onStatus, onPrint, onReturn }: OrdersTableProps) {
  const [sort, setSort] = useState<{ field: 'shippingDate' | 'processingDate'; desc: boolean }>({ field: 'shippingDate', desc: true });
  const canChangeStatus = hasPermission(partner, 'Assemble');
  const canPrint = hasPermission(partner, 'LabelPrint');
  const showActions = canChangeStatus || canPrint || items.some(item => item.canReturnToShelf);
  const sortedItems = useMemo(() => [...items].sort((a, b) => {
    const left = new Date(orderDate(a[sort.field], a.marketplace) ?? 0).getTime();
    const right = new Date(orderDate(b[sort.field], b.marketplace) ?? 0).getTime();
    return sort.desc ? right - left : left - right;
  }), [items, sort]);
  const toggleSort = (field: 'shippingDate' | 'processingDate') =>
    setSort((current) => current.field === field ? { field, desc: !current.desc } : { field, desc: true });

  const onRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, order: OrderListItem) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(order);
    }
  };

  return (
    <div className="pa-table pa-table--orders" aria-busy={loading}>
      <table className={`po-table__table pa-orders-table${showActions ? ' pa-orders-table--actions' : ''}`}>
        <thead>
          <tr className="po-table-row__row">
            <th className={`${TH} ${align('left')} pa-col-product`}>
              Товар<div className="pa-sub">Артикул, бренд</div>
            </th>
            <th className={`${TH} ${align('left')} pa-col-posting`}>
              Номер отправления<div className="pa-sub">ScanIt</div>
            </th>
            <th className={`${TH} ${align('left')} pa-col-status`}>
              Статус
            </th>
            <th className={`${TH} ${align('left')} pa-col-warehouse`}>
              Склад<div className="pa-sub">Клиент</div>
            </th>
            <th className={`${TH} ${align('left')} pa-col-supplier`}>
              Поставщик
            </th>
            <th className={`${TH} ${align('left')} pa-col-date`}>
              <button type="button" className="pa-sort" onClick={() => toggleSort('shippingDate')} aria-label="Сортировать по дате отгрузки">
                Отгрузить до <span aria-hidden="true">{sort.field === 'shippingDate' ? (sort.desc ? '↓' : '↑') : '↕'}</span>
              </button>
              <button type="button" className="pa-sort pa-sub" onClick={() => toggleSort('processingDate')} aria-label="Сортировать по дате принятия">
                Принят <span aria-hidden="true">{sort.field === 'processingDate' ? (sort.desc ? '↓' : '↑') : '↕'}</span>
              </button>
            </th>
            <th className={`${TH} ${align('right')} pa-col-qty`}>
              Кол-во<div className="pa-sub">Цена</div>
            </th>
            {showActions && <th className={`${TH} ${align('left')} pa-col-actions`}><span className="pa-visually-hidden">Действия</span></th>}
          </tr>
        </thead>
        <tbody>
          {loading && items.length === 0
            ? skeletonRows(8, showActions)
            : sortedItems.map((order) => (
                <tr
                  key={order.id}
                  className="po-table-row__row po-table-row__hoverable po-table-row__pointer"
                  tabIndex={0}
                  onClick={() => onOpen(order)}
                  onKeyDown={(event) => onRowKeyDown(event, order)}
                  aria-label={`Заказ ${order.shipmentNumber ?? order.id}: открыть карточку`}
                >
                  <td className={`${TD} ${align('left')} pa-col-product`}>
                    <div className="pa-returns__product pa-orders__product">
                      <ProductImage url={order.imageUrl} alt={order.productName ?? 'Товар'} onOpen={onImage} />
                      <div className="pa-returns__product-info">
                        <div className="pa-product" title={order.productName ?? undefined}>{order.productName ?? '—'}</div>
                        <div className="pa-tags">
                          {order.article && <CopyValue value={order.article} label="артикул"><Badge kind="secondary neutral" size={400}>{order.article}</Badge></CopyValue>}
                          {order.brand && <span className="pa-sub pa-sub--inline">{order.brand}</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={`${TD} ${align('left')} pa-nowrap pa-col-posting`}>
                    <CopyValue value={order.shipmentNumber} label="номер отправления"><div className="pa-number">{order.shipmentNumber ?? '—'}</div></CopyValue>
                    <div className="pa-sub">{order.scanit ? <CopyValue value={order.scanit} label="код этикетки ScanIt" /> : 'ScanIt ещё не получен'}</div>
                  </td>
                  <td className={`${TD} ${align('left')} pa-col-status`}><Status order={order} /></td>
                  <td className={`${TD} ${align('left')} pa-col-warehouse`}>
                    <div>{order.warehouse ?? '—'}</div>
                    <div className="pa-sub">{order.client ?? '—'}</div>
                    {/* На узкой таблице колонка «Поставщик» скрыта: поставщик — третьей строкой здесь. */}
                    {order.supplier && <div className="pa-sub pa-supplier-inline">Поставщик: {order.supplier}</div>}
                  </td>
                  <td className={`${TD} ${align('left')} pa-col-supplier`}>
                    {order.supplier ? <div title={order.supplier}>{order.supplier}</div> : <span className="pa-sub">—</span>}
                  </td>
                  <td className={`${TD} ${align('left')} pa-col-date`}><ShipBy order={order} /></td>
                  <td className={`${TD} ${align('right')} pa-nowrap pa-col-qty`}>
                    <div>{formatQuantity(order.quantity)}</div>
                    <div className="pa-sub">{formatMoney(order.price)}</div>
                    <ShelfStock order={order} />
                  </td>
                  {showActions && (
                    <td className={`${TD} ${align('left')} pa-col-actions`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                      <OrderRowActions order={order} canChangeStatus={canChangeStatus} statusActions={statusActions} canPrint={canPrint} busy={busy?.id === order.id ? busy.kind : null} onStatus={onStatus} onPrint={onPrint} onReturn={onReturn} />
                    </td>
                  )}
                </tr>
              ))}
          {loadingMore && skeletonRows(3, showActions)}
        </tbody>
      </table>
    </div>
  );
}
