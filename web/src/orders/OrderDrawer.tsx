import { useEffect, useState, type ReactNode } from 'react';
import type { PartnerProfile } from '../api/auth';
import { ApiError } from '../api/client';
import { getOrder, type OrderDetails, type OrderListItem } from '../api/orders';
import { formatDateTime, formatMoney, formatQuantity, isOverdue, orderDate, orderStatusTone } from '../lib/format';
import { hasPermission } from '../lib/permissions';
import { Badge } from '../ui/Badge';
import { StatusTag } from '../ui/StatusTag';
import { CopyValue } from '../ui/CopyValue';
import { Informer } from '../ui/Informer';
import { Overlay } from '../ui/Overlay';
import { Skeleton } from '../ui/Skeleton';
import { OrderRowActions, type ActionKind } from './OrderRowActions';
import { ShipDeadline } from './ShipDeadline';
import { ProductImage, ShelfStock } from './OrdersTable';

interface OrderDrawerProps {
  order: OrderListItem;
  partner: PartnerProfile | null;
  /** Меняется после действия над заказом: карточка перечитывается, чтобы показать новый статус. */
  refreshKey: number;
  /** false — без кнопок «Принять»/«Отгрузить» (раздел «Отправленные»). */
  statusActions?: boolean;
  busy: { id: number; kind: ActionKind } | null;
  onClose: () => void;
  onImage: (image: { url: string; alt: string }) => void;
  onStatus: (order: OrderListItem) => void;
  onPrint: (order: OrderListItem) => void;
  onReturn: (order: OrderListItem) => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="pa-details__term">{label}</dt>
      <dd className="pa-details__value">{children}</dd>
    </>
  );
}

const dash = (value: string | null | undefined) => (value && value.trim() ? value : '—');

/** Карточка заказа в боковой панели (drawer.css): всё, что API отдаёт партнёру, и действия над заказом. */
export function OrderDrawer({ order, partner, statusActions = true, refreshKey, busy, onClose, onImage, onStatus, onPrint, onReturn }: OrderDrawerProps) {
  const [details, setDetails] = useState<OrderDetails | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getOrder(order.id, controller.signal)
      .then(setDetails)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof ApiError ? reason.message : 'Не удалось загрузить карточку заказа.');
      });
    return () => controller.abort();
  }, [order.id, refreshKey]);

  // Пока карточка грузится, показываем то, что уже есть в строке списка.
  const current = details?.order ?? order;
  const overdue = isOverdue(orderDate(current.shippingDate, current.marketplace), current.ozonStatus);
  const canChangeStatus = hasPermission(partner, 'Assemble');
  const canPrint = hasPermission(partner, 'LabelPrint');

  return (
    <Overlay
      kind="drawer"
      title={`Заказ ${current.shipmentNumber ?? current.id}`}
      onClose={onClose}
      width={520}
      footer={
        <OrderRowActions
          order={current}
          canChangeStatus={canChangeStatus}
          statusActions={statusActions}
          canPrint={canPrint}
          busy={busy?.id === current.id ? busy.kind : null}
          size={500}
          primary
          onStatus={onStatus}
          onPrint={onPrint} onReturn={onReturn}
        />
      }
    >
      <div className="pa-drawer__head">
        <ProductImage url={current.imageUrl} alt={current.productName ?? 'Товар'} size={96} onOpen={onImage} />
        <div className="pa-drawer__product">
          <div className="pa-product">{current.productName ?? '—'}</div>
          <div className="pa-tags">
            {current.article && <CopyValue value={current.article} label="артикул"><Badge>{current.article}</Badge></CopyValue>}
            {current.brand && <span className="pa-sub pa-sub--inline">{current.brand}</span>}
          </div>
          <div className="pa-drawer__status">
            {current.status && <StatusTag tone={orderStatusTone(current.status)}>{current.status}</StatusTag>}
            {overdue && <span className="pa-tone pa-tone--negative">Просрочено</span>}
          </div>
        </div>
      </div>

      {error && <Informer kind="error">{error}</Informer>}

      {!details && !error ? (
        <div className="pa-drawer__skeleton" aria-busy="true">
          <Skeleton width="100%" height={24} />
          <Skeleton width="100%" height={24} />
          <Skeleton width="70%" height={24} />
        </div>
      ) : (
        <dl className="pa-details">
          <Row label="Номер отправления"><CopyValue value={current.shipmentNumber} label="номер отправления">{dash(current.shipmentNumber)}</CopyValue></Row>
          <Row label="ScanIt">{details?.scanit ? <CopyValue value={details.scanit} label="код этикетки ScanIt"><span className="pa-mono">{details.scanit}</span></CopyValue> : <span className="pa-muted">Ozon ещё не отдал</span>}</Row>
          <Row label="Трек-номер"><CopyValue value={current.trackingNumber} label="трек-номер">{dash(current.trackingNumber)}</CopyValue></Row>
          <Row label="Штрихкод товара">{details?.barcode ? <CopyValue value={details.barcode} label="штрихкод товара"><span className="pa-mono">{details.barcode}</span></CopyValue> : '—'}</Row>
          <Row label="Количество">{formatQuantity(current.quantity)}<ShelfStock order={{ quantity: current.quantity, article: current.article, shelf: current.shelf ?? order.shelf }} /></Row>
          <Row label="Цена">{formatMoney(current.price)}</Row>
          <Row label="Склад">{dash(current.warehouse)}</Row>
          <Row label="Клиент">{dash(current.client)}</Row>
          <Row label="Поставщик">{dash(current.supplier)}</Row>
          <Row label="Статус Ozon">{current.ozonStatus ? <StatusTag color={current.ozonStatusColor}>{current.ozonStatus}</StatusTag> : dash(current.ozonStatus)}</Row>
          <Row label="Маркетплейс">{dash(current.marketplace)}</Row>
          <Row label="Город доставки">{dash(details?.deliveryCity)}</Row>
          <Row label="Принят">{formatDateTime(orderDate(current.processingDate, current.marketplace))}</Row>
          <Row label="Отгрузить до">{formatDateTime(orderDate(current.shippingDate, current.marketplace))}<ShipDeadline order={current} /></Row>
          <Row label="Статус изменён">{formatDateTime(details?.lastStatusChangeDate)}</Row>
          <Row label="Этикетка">{current.hasLabel ? 'Готова' : 'Ещё не получена'}</Row>
          {details?.comment && <Row label="Комментарий">{details.comment}</Row>}
        </dl>
      )}
    </Overlay>
  );
}
