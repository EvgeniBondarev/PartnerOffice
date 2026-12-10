import type { AccrualFilterValue } from '../api/accruals';

/**
 * Выбор нескольких названий (чекбоксы checkbox.css, та же разметка, что CheckboxGroup). Значение — массив, а не строка
 * через запятую: в названиях клиентов и поставщиков бывают запятые. Выбранное значение, которого нет в периоде,
 * остаётся в списке с нулём, чтобы его можно было снять.
 */
export function NameCheckboxGroup({ value, options, onChange }: { value: string[]; options: AccrualFilterValue[]; onChange: (value: string[]) => void }) {
  const missing = value.filter((name) => !options.some((option) => option.name === name)).map((name) => ({ name, count: 0 }));
  return (
    <div className="pa-filter-options">
      {[...options, ...missing].map((option) => {
        const checked = value.includes(option.name);
        const dim = option.count === 0 && !checked;
        return (
          <label key={option.name} className={`pa-filter-option ozi-table-500${dim ? ' pa-filter-option--dim' : ''}`}>
            <input
              type="checkbox"
              className="po-checkbox"
              checked={checked}
              onChange={() => onChange(checked ? value.filter((name) => name !== option.name) : [...value, option.name])}
            />
            <span className="pa-filter-option__label">{option.name}</span>
            <span className="pa-filter-option__count">{option.count.toLocaleString('ru-RU')}</span>
          </label>
        );
      })}
    </div>
  );
}
