import { useEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { FilterChips, type FilterChip } from './FilterChips';
import { FilterDrawer } from './FilterDrawer';
import { Icon } from './Icon';
import { useElementWidth } from './useElementWidth';
import { useMediaQuery } from './useMediaQuery';
import { usePanelOpen } from './usePanelOpen';

/** Панель слева (280px + зазор 24px) по умолчанию скрыта и раскрывается кнопкой «Фильтры». Встать в колонку она может, только если рядом с ней таблице остаётся около 1180px: считаем по ширине самой
 *  страницы, а не окна, потому что развёрнутое меню забирает ещё 160px. На ноутбуке (1280–1512px) панель открывается по кнопке
 *  поверх, а таблица получает всю ширину; на телефоне — шторкой снизу. */
export const PANEL_MIN_WIDTH = 1480;
const PANEL_MEDIA = '(min-width: 1600px)', PHONE_MEDIA = '(max-width: 767px)';

interface FilterLayoutProps {
  /** Заголовок страницы: в левой колонке над панелью. */
  heading: ReactNode;
  /** Во всю ширину над панелью и списком: вкладки разделов и поиск. Кнопку фильтров (аргумент) страница ставит в строку поиска, перед полем. */
  top: (filtersButton: ReactNode) => ReactNode;
  /** Поиск: в правой колонке над списком. Можно не задавать, если поиск стоит в `top`. */
  search?: ReactNode;
  /** Содержимое панели; в шторке и боковой панели заголовок «Фильтры» убирают. */
  panel: (hideTitle: boolean) => ReactNode;
  chips: FilterChip[];
  activeCount: number;
  onClear: () => void;
  /** Подпись кнопки шторки: «Показать 962 возврата». */
  resultLabel: string;
  /** Например, чтобы щелчок по фильтру не забирал фокус у поиска со сканера. */
  onMouseDown?: MouseEventHandler<HTMLElement>;
  children: ReactNode;
}

/**
 * Шаблон «список с панелью фильтров»: слева заголовок и панель, справа поиск, теги выбранного и список (children).
 * Общий для всех страниц со списками: ширина экрана, кнопка «Фильтры (N)» / «Скрыть фильтры», боковая панель и шторка решаются здесь.
 */
export function FilterLayout({ heading, top, search, panel, chips, activeCount, onClear, resultLabel, onMouseDown, children }: FilterLayoutProps) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const wideWindow = useMediaQuery(PANEL_MEDIA), phone = useMediaQuery(PHONE_MEDIA, false);
  const docked = width === null ? wideWindow : width >= PANEL_MIN_WIDTH;
  const [panelOpen, setPanelOpen] = usePanelOpen();
  const showPanel = docked && panelOpen;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const expanded = docked ? panelOpen : drawerOpen;
  useEffect(() => { if (docked) setDrawerOpen(false); }, [docked]);
  return (
    <>
      <div className="pa-list__heading">{heading}</div>
      <div className="pa-list__top">{top(
        <button type="button" className={`pa-list__filters-button ozi-body-500-true${activeCount > 0 ? ' pa-list__filters-button--active' : ''}`} aria-expanded={expanded}
          onMouseDown={onMouseDown} onClick={() => (docked ? setPanelOpen(!panelOpen) : setDrawerOpen(true))}>
          <Icon name="ui-filter" size={20} />
          {showPanel ? 'Скрыть фильтры' : activeCount > 0 ? `Фильтры (${activeCount})` : 'Фильтры'}
        </button>
      )}</div>
      <div ref={ref} className={`pa-list__layout${showPanel ? ' pa-list__layout--panel' : ''}`}>
        <div className="pa-list__left">
          {showPanel && <section className="pa-list__aside" aria-label="Фильтры" onMouseDown={onMouseDown}>{panel(false)}</section>}
        </div>
        <div className="pa-list__right">
          {search}
          <div className="pa-list__main">
            <div className="pa-list__bar" onMouseDown={onMouseDown}>
              <FilterChips chips={chips} onClear={onClear} />
            </div>
            {children}
          </div>
        </div>
      </div>
      {drawerOpen && !docked && <FilterDrawer sheet={phone} resultLabel={resultLabel} onClear={onClear} activeCount={activeCount} onClose={() => setDrawerOpen(false)}>{panel(true)}</FilterDrawer>}
    </>
  );
}
