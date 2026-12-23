import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { shipTransfer, type ReturnRow } from '../api/returns';
import { formatQuantity } from '../lib/format';
import { Button } from '../ui/Button';
import { Informer } from '../ui/Informer';
import { Overlay } from '../ui/Overlay';
import { TextField } from '../ui/TextField';

interface Props { row: ReturnRow; onClose: () => void; onShipped: () => void; onStale: () => void }

/** «Отправить»: чем и как едет товар. Получатель видит эти данные пометкой в своей строке. */
export function ShipTransferDialog({ row, onClose, onShipped, onStale }: Props) {
  const saved = row.decision?.shipment;
  const [track, setTrack] = useState(saved?.track ?? '');
  const [transport, setTransport] = useState(saved?.transport ?? '');
  const [comment, setComment] = useState(saved?.comment ?? '');
  const others = (row.decision?.positions ?? 1) - (row.units?.length || 1);
  // Правка одной позиции не должна молча переписать остальные, поэтому «весь документ» включён только при первой отправке.
  const [whole, setWhole] = useState(!saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const number = row.decision?.onec?.number;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const shipment = { track: track.trim(), transport: transport.trim(), comment: comment.trim() };
    if (!shipment.track && !shipment.transport && !shipment.comment) { setError('Заполните хотя бы одно поле.'); return; }
    setBusy(true); setError('');
    try {
      await shipTransfer(row.units?.length ? row.units.map(unit => unit.key!) : [row.key!], shipment, others > 0 && whole);
      onShipped();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить отправку.');
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) onStale();
    } finally { setBusy(false); }
  };
  return <Overlay kind="dialog" title={saved ? 'Изменить данные отправки' : 'Отправить на склад'} width={480} busy={busy} onClose={onClose}
    footer={<><Button type="submit" form="ship-transfer-form" loading={busy}>{saved ? 'Сохранить' : 'Отправить'}</Button><Button variant="action-secondary" disabled={busy} onClick={onClose}>Отмена</Button></>}>
    {error && <Informer kind="error">{error}</Informer>}
    <p>{row.name || 'Товар'}{row.offer_id ? ` · ${row.offer_id}` : ''} · {formatQuantity(row.qty)}</p>
    <p className="pa-sub">{number ? `Документ №${number}. ` : ''}Склад назначения: {row.decision?.warehouse || '—'}. Получатель увидит эти данные в своём кабинете.</p>
    <form id="ship-transfer-form" className="pa-ship-form" onSubmit={submit}>
      <TextField size={500} label="Трек-номер" value={track} onValueChange={setTrack} maxLength={100} autoComplete="off" />
      <TextField size={500} label="Машина или перевозчик" value={transport} onValueChange={setTransport} maxLength={200} autoComplete="off" hint="Например: Газель А123ВС, водитель Иван" />
      <TextField size={500} label="Комментарий" value={comment} onValueChange={setComment} maxLength={500} autoComplete="off" />
      {others > 0 && <label className="pa-ship-form__whole"><input type="checkbox" className="po-checkbox" checked={whole} onChange={e => setWhole(e.target.checked)} />
        <span>Применить ко всем позициям документа (ещё {others})</span></label>}
    </form>
  </Overlay>;
}
