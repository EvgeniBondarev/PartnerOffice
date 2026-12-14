import { useEffect, useState } from 'react';
import { getOrderFilters } from '../api/orders';
import { getReturnCounts } from '../api/returns';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import { lastOrderSectionPath } from '../orders/orderSection';
import ordersIllustration from '../assets/illustrations/hub-orders.webp';
import returnsIllustration from '../assets/illustrations/hub-returns.webp';
import accrualsIllustration from '../assets/illustrations/hub-accruals.webp';

export function HomePage() {
  const { partner } = useAuth();
  const [workCount, setWorkCount] = useState<number | null>(null);
  const [waitingCount, setWaitingCount] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setWorkCount(null); setWaitingCount(null);
    getOrderFilters(controller.signal, 'work').then(data => { if (!controller.signal.aborted) setWorkCount(data.groupCounts?.work ?? null); }).catch(() => {});
    if (hasPermission(partner, 'ViewReturns')) getReturnCounts(controller.signal).then(data => { if (!controller.signal.aborted) setWaitingCount(data.counts.waiting ?? null); }).catch(() => {});
    return () => controller.abort();
  }, [partner]);
  return (
    <div className="pa-home">
      <h1 className="po-page__title">Главная</h1>
      <h2 className="po-section-title">Разделы</h2>
      <div className="po-tiles" aria-label="Разделы кабинета">
        <Link className="po-tile pa-home__tile" to={lastOrderSectionPath()}>
          <span><span className="po-tile__title">Заказы</span>{workCount !== null && <span className="pa-home__metric">В работе: {workCount.toLocaleString('ru-RU')}</span>}</span>
          <span className="po-tile__art"><img src={ordersIllustration} alt="" width={104} height={100} decoding="async" /></span>
        </Link>
        {hasPermission(partner, 'ViewReturns') && (
          <Link className="po-tile pa-home__tile" to="/returns">
            <span><span className="po-tile__title">Возвраты</span>{waitingCount !== null && <span className="pa-home__metric">Ждут получения: {waitingCount.toLocaleString('ru-RU')}</span>}</span>
            <span className="po-tile__art"><img src={returnsIllustration} alt="" width={104} height={100} decoding="async" /></span>
          </Link>
        )}
        <Link className="po-tile pa-home__tile" to="/accruals">
          <span className="po-tile__title">Начисления</span>
          <span className="po-tile__art"><img src={accrualsIllustration} alt="" width={104} height={100} decoding="async" /></span>
        </Link>
      </div>
    </div>
  );
}
