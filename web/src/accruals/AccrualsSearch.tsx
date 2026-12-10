import { useEffect, useState, type FormEvent } from 'react';
import { listAccruals, type AccrualItem } from '../api/accruals';
import { Button } from '../ui/Button';
import { SearchField } from '../ui/SearchField';

interface AccrualsSearchProps {
  from: string;
  to: string;
  /** Текст в поле: он может опережать применённый поиск на время паузы. */
  value: string;
  onValueChange: (value: string) => void;
  applied: string;
  onApply: (value: string) => void;
}

const SUGGESTIONS = 8;
const label = (item: AccrualItem) => item.shipmentNumber ?? item.article ?? item.productName ?? 'Заказ';
const details = (item: AccrualItem) => [item.productName, item.article].filter(Boolean).join(' · ');

/**
 * Поиск по начислениям (правила проекта, AGENTS.md): применяется при вводе с паузой, по Enter и «Найти»;
 * подсказки — из своих начислений за выбранный период, выбор подсказки применяет поиск.
 */
export function AccrualsSearch({ from, to, value, onValueChange, applied, onApply }: AccrualsSearchProps) {
  const [suggestions, setSuggestions] = useState<AccrualItem[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const search = value.trim();
    if (search === applied) return;
    const timer = window.setTimeout(() => onApply(search), 350);
    return () => window.clearTimeout(timer);
  }, [value, applied, onApply]);

  useEffect(() => {
    const search = value.trim();
    setSuggestions([]);
    if (search.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      listAccruals({ from, to, search, page: 1, pageSize: SUGGESTIONS }, controller.signal)
        .then((page) => {
          if (controller.signal.aborted) return;
          setSuggestions(page.items);
          setActive(-1);
        })
        .catch(() => !controller.signal.aborted && setSuggestions([]));
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, from, to]);

  const pick = (item: AccrualItem) => {
    onValueChange(label(item));
    onApply(label(item));
    setOpen(false);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setOpen(false);
    onApply(value.trim());
  };

  const shown = open && suggestions.length > 0;

  return (
    <form className="pa-list__search" role="search" aria-label="Поиск начислений" onSubmit={onSubmit}>
      <div className="pa-list__search-field">
        <SearchField
          label="Поиск по начислениям"
          placeholder="Номер отправления, товар, артикул или бренд"
          value={value}
          onValueChange={(next) => {
            onValueChange(next);
            setOpen(true);
          }}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          aria-autocomplete="list"
          aria-controls={shown ? 'accruals-suggestions' : undefined}
          aria-activedescendant={shown && active >= 0 ? `accrual-suggestion-${active}` : undefined}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { setOpen(false); setActive(-1); }
            else if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); setOpen(true); setActive((index) => Math.min(index + 1, suggestions.length - 1)); }
            else if (event.key === 'ArrowUp' && shown) { event.preventDefault(); setActive((index) => Math.max(index - 1, 0)); }
            else if (event.key === 'Enter' && shown && active >= 0) { event.preventDefault(); pick(suggestions[active]); }
          }}
          maxLength={100}
        />
        {shown && (
          <div className="po-dropdown po-dropdown--500 pa-popover pa-order-suggestions">
            <div className="po-dropdown__scroll">
              <div id="accruals-suggestions" className="po-dropdown__list" role="listbox" aria-label="Подсказки по начислениям">
                {suggestions.map((item, index) => (
                  <div
                    id={`accrual-suggestion-${index}`}
                    key={item.id}
                    role="option"
                    aria-selected={active === index}
                    className={`po-dropdown-item${active === index ? ' po-dropdown-item--focused' : ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(item)}
                  >
                    <div className="po-dropdown-item__block pa-order-suggestions__block">
                      <span className="po-dropdown-item__text pa-order-suggestions__title">{label(item)}</span>
                      {details(item) && <span className="pa-order-suggestions__detail">{details(item)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <Button type="submit" variant="primary" size={500}>
        Найти
      </Button>
    </form>
  );
}
