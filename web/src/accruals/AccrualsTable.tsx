import type { AccrualItem } from '../api/accruals';
import { formatMoney, formatQuantity, formatUtcDateTime, fromIsoDate } from '../lib/format';
import { Badge } from '../ui/Badge';
import { CopyValue } from '../ui/CopyValue';
import { Skeleton } from '../ui/Skeleton';
import { ProductImage, ozonStatusBadgeStyle } from '../orders/OrdersTable';

interface AccrualsTableProps {
  items: AccrualItem[];
  loading: boolean;
  loadingMore?: boolean;
  onImage: (image: { url: string; alt: string }) => void;
}

const TH = 'po-table-cell-base__cell po-table-cell-base__th ozi-table-400-true po-table-cell-base__size-500 po-table-cell-base__vertical-align-top po-table-cell-base__bottomBorder';
const TD = 'po-table-cell-base__cell po-table-cell-base__td ozi-table-500 po-table-cell-base__size-500 po-table-cell-base__vertical-align-top po-table-cell-base__bottomBorder';
const align = (side: 'left' | 'right') => `po-table-cell-base__horizontal-align-${side}`;

/** День начисления приходит как «yyyy-MM-dd» (Москва): разбираем как календарную дату, без сдвига часового пояса. */
export const formatDay = (value: string) => fromIsoDate(value)?.toLocaleDateString('ru-RU') ?? '—';

/** «+17,55 ₽»: начисление — приход партнёру, поэтому зелёным и со знаком плюс. */
export const formatAccrual = (amount: number) => (amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount));

function skeletonRows(count: number) {
  return Array.from({ length: count }, (_, row) => (
    <tr key={`skeleton-${row}`} className="po-table-row__row" aria-hidden="true">
      <td className={`${TD} ${align('left')} pa-col-product`}><div className="pa-returns__product pa-orders__product"><Skeleton width={48} height={48} /><div className="pa-returns__product-info"><Skeleton width="80%" height={20} /><div className="pa-skeleton-gap" /><Skeleton width={90} height={20} /></div></div></td>
      <td className={`${TD} ${align('left')} pa-col-posting`}><Skeleton width="90%" height={20} /></td>
      <td className={`${TD} ${align('left')} pa-col-status`}><Skeleton width="80%" height={24} /></td>
      <td className={`${TD} ${align('left')} pa-col-warehouse`}><Skeleton width="80%" height={20} /></td>
      <td className={`${TD} ${align('left')} pa-col-date`}><Skeleton width="85%" height={20} /></td>
      <td className={`${TD} ${align('right')} pa-col-qty`}><Skeleton width={60} height={20} /></td>
      <td className={`${TD} ${align('right')} pa-col-accrual`}><Skeleton width={90} height={20} /></td>
    </tr>
  ));
}

/**
 * Позиции начислений по шаблону таблицы заказов (table.css): товар с миниатюрой, номер отправления, статус Ozon
 * цветом из справочника Studio2, склад и поставщик, день начисления, количество и цена, начислено — зелёным с «+».
 */
export function AccrualsTable({ items, loading, loadingMore = false, onImage }: AccrualsTableProps) {
  return (
    <div className="pa-table pa-table--orders" aria-busy={loading}>
      <table className="po-table__table pa-orders-table pa-accruals-table">
        <thead>
          <tr className="po-table-row__row">
            <th className={`${TH} ${align('left')} pa-col-product`}>
              Товар<div className="pa-sub">Артикул, бренд</div>
            </th>
            <th className={`${TH} ${align('left')} pa-col-posting`}>
              Номер отправления<div className="pa-sub">Клиент</div>
            </th>
            <th className={`${TH} ${align('left')} pa-col-status`}>Статус Ozon</th>
            <th className={`${TH} ${align('left')} pa-col-warehouse`}>
              Склад<div className="pa-sub">Поставщик</div>
            </th>
            <th className={`${TH} ${align('left')} pa-col-date`}>
              День начисления<div className="pa-sub">Принят Ozon</div>
            </th>
            <th className={`${TH} ${align('right')} pa-col-qty`}>
              Кол-во<div className="pa-sub">Цена</div>
            </th>
            <th className={`${TH} ${align('right')} pa-col-accrual`}>
              Начислено<div className="pa-sub">Как посчитано</div>
            </th>
          </tr>
        </thead>
        <tbody>
          {loading && items.length === 0
            ? skeletonRows(8)
            : items.map((item) => (
                <tr key={item.id} className="po-table-row__row po-table-row__hoverable">
                  <td className={`${TD} ${align('left')} pa-col-product`}>
                    <div className="pa-returns__product pa-orders__product">
                      <ProductImage url={item.imageUrl} alt={item.productName ?? 'Товар'} onOpen={onImage} />
                      <div className="pa-returns__product-info">
                        <div className="pa-product" title={item.productName ?? undefined}>{item.productName ?? '—'}</div>
                        <div className="pa-tags">
                          {item.article && <CopyValue value={item.article} label="артикул"><Badge kind="secondary neutral" size={400}>{item.article}</Badge></CopyValue>}
                          {item.brand && <span className="pa-sub pa-sub--inline">{item.brand}</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={`${TD} ${align('left')} pa-nowrap pa-col-posting`}>
                    <CopyValue value={item.shipmentNumber} label="номер отправления"><div className="pa-number">{item.shipmentNumber ?? '—'}</div></CopyValue>
                    <div className="pa-sub">{item.client ?? '—'}</div>
                  </td>
                  <td className={`${TD} ${align('left')} pa-col-status`}>
                    {item.ozonStatus
                      ? <Badge kind="secondary neutral" title={item.ozonStatus} style={ozonStatusBadgeStyle(item.ozonStatusColor)}>{item.ozonStatus}</Badge>
                      : <span className="pa-muted">—</span>}
                  </td>
                  <td className={`${TD} ${align('left')} pa-col-warehouse`}>
                    <div>{item.warehouse ?? '—'}</div>
                    <div className="pa-sub" title={item.supplier ?? undefined}>{item.supplier ?? '—'}</div>
                  </td>
                  <td className={`${TD} ${align('left')} pa-col-date`}>
                    <div>{formatDay(item.accrualDate)}</div>
                    <div className="pa-sub">{formatUtcDateTime(item.shippedAtUtc)}</div>
                  </td>
                  <td className={`${TD} ${align('right')} pa-nowrap pa-col-qty`}>
                    <div>{formatQuantity(item.quantity)}</div>
                    <div className="pa-sub">{formatMoney(item.price)}</div>
                  </td>
                  <td className={`${TD} ${align('right')} pa-col-accrual`}>
                    <div className="pa-accrual-amount pa-tone pa-tone--success">{formatAccrual(item.amount)}</div>
                    <div className="pa-sub pa-accrual-explain" title={item.explanation}>{item.explanation}</div>
                    {item.recalculated && <div className="pa-sub">Пересчитано по новой формуле</div>}
                  </td>
                </tr>
              ))}
          {loadingMore && skeletonRows(3)}
        </tbody>
      </table>
    </div>
  );
}
