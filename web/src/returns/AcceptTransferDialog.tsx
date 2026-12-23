import { useState } from 'react';
import { ApiError } from '../api/client';
import { acceptTransfer, type ReturnRow } from '../api/returns';
import { formatQuantity } from '../lib/format';
import { Button } from '../ui/Button';
import { Informer } from '../ui/Informer';
import { Overlay } from '../ui/Overlay';

interface Props { row: ReturnRow; onClose: () => void; onAccepted: (number: string) => void; onStale: () => void }

/** Подтверждение приёмки: документ 1С проводится целиком, поэтому показываем, сколько позиций он закроет. */
export function AcceptTransferDialog({ row, onClose, onAccepted, onStale }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decision = row.decision;
  const number = decision?.onec?.number || '';
  const others = (decision?.positions ?? 1) - (row.units?.length || 1);
  const accept = async () => {
    setBusy(true); setError('');
    try {
      await acceptTransfer(row.units?.length ? row.units.map(unit => unit.key!) : [row.key!]);
      onAccepted(number);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось принять перемещение.');
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) onStale();
    } finally { setBusy(false); }
  };
  return <Overlay kind="dialog" title="Принять перемещение" width={480} busy={busy} onClose={onClose}
    footer={<><Button loading={busy} onClick={accept}>Принять</Button><Button variant="action-secondary" disabled={busy} onClick={onClose}>Отмена</Button></>}>
    {error && <Informer kind="error">{error}</Informer>}
    <p>{row.name || 'Товар'}{row.offer_id ? ` · ${row.offer_id}` : ''} · {formatQuantity(row.qty)}</p>
    <p>{number ? `Документ №${number}. ` : ''}{decision?.from ? `Со склада «${decision.from}» на «${decision.warehouse}».` : `На склад «${decision?.warehouse}».`}</p>
    {others > 0 && <Informer kind="warning">В этом документе есть и другие позиции: ещё {others}. Они будут приняты вместе с этой.</Informer>}
    <p className="pa-sub">Документ будет проведён в 1С, статус станет «Перемещение принято». Отменить приёмку здесь нельзя.</p>
  </Overlay>;
}
