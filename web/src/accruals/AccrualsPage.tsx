import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { downloadAccrualsExcel } from '../api/accruals';
import { formatMoney, formatRange } from '../lib/format';
import { ozonImage } from '../lib/images';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { DateFilterSection, FilterPanel } from '../ui/FilterPanel';
import { FilterLayout } from '../ui/FilterLayout';
import { FilterSection } from '../ui/FilterSection';
import type { FilterChip } from '../ui/FilterChips';
import { Informer } from '../ui/Informer';
import { Lightbox } from '../ui/Lightbox';
import { Skeleton } from '../ui/Skeleton';
import emptyIllustration from '../assets/illustrations/orders-empty.webp';
import { AccrualsSearch } from './AccrualsSearch';
import { AccrualsTable, formatAccrual, formatDay } from './AccrualsTable';
import { NameCheckboxGroup } from './NameCheckboxGroup';
import { activePreset, LIST_FILTERS, NO_LIST_FILTERS, PRESETS, presetRange, readAccrualFilters, writeAccrualParams, type AccrualFilters } from './period';
import { useAccrualFilterOptions, useAccrualItems, useAccrualSummary } from './useAccruals';

/** За сколько пикселей до конца списка начинаем подгружать следующую порцию. */
const LOAD_AHEAD_PX = 400;

const ordersWord = (n: number) => {
  const tail = n % 100, last = n % 10;
  return tail >= 11 && tail <= 14 ? 'заказов' : last === 1 ? 'заказ' : last >= 2 && last <= 4 ? 'заказа' : 'заказов';
};
const orders = (n: number) => `${n.toLocaleString('ru-RU')} ${ordersWord(n)}`;

/** «Пн, 9 дек.» для плитки дня. */
const dayTitle = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
};

/**
 * Раздел «Начисления»: выплаты партнёру за заказы, которые Ozon принял. Шаблон списка брендбука
 * (как «Заказы» и «Возвраты»): вкладки периода и поиск сверху, панель фильтров с календарём, итоги, таблица, Excel.
 */
export function AccrualsPage() {
  const [params, setParams] = useSearchParams();
  const paramsKey = params.toString();
  const applied = useMemo(() => readAccrualFilters(new URLSearchParams(paramsKey)), [paramsKey]);
  const [searchDraft, setSearchDraft] = useState(applied.search);
  useEffect(() => setSearchDraft(applied.search), [applied.search]);

  const items = useAccrualItems(applied);
  const { summary, error: summaryError, loading: summaryLoading } = useAccrualSummary(applied.from, applied.to);
  const options = useAccrualFilterOptions(applied.from, applied.to);
  const [image, setImage] = useState<{ url: string; alt: string } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const pick = useCallback((patch: Partial<AccrualFilters>) => setParams(writeAccrualParams({ ...applied, ...patch })), [applied, setParams]);
  const applySearch = useCallback((search: string) => pick({ search }), [pick]);
  const preset = activePreset(applied);
  const custom = preset !== 'month';
  const resetPeriod = () => pick(presetRange('month'));
  // «Очистить всё»: период — текущий месяц, фильтры панели сняты; поиск не трогаем, как у заказов.
  const clearFilters = () => pick({ ...presetRange('month'), ...NO_LIST_FILTERS });
  const listCount = LIST_FILTERS.filter(({ key }) => applied[key].length > 0).length;
  const activeCount = (custom ? 1 : 0) + listCount;
  const chips: FilterChip[] = [
    ...LIST_FILTERS.flatMap(({ key, title }) => applied[key].map((name) => ({
      id: `${key}:${name}`, label: `${title}: ${name}`, onRemove: () => pick({ [key]: applied[key].filter((value) => value !== name) })
    }))),
    ...(custom ? [{ id: 'period', label: `Период: ${formatRange(applied.from, applied.to)}`, onRemove: resetPeriod }] : [])
  ];

  const download = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const { blob, fileName } = await downloadAccrualsExcel(applied);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setDownloadError(error instanceof ApiError ? error.message : 'Не удалось скачать Excel. Попробуйте ещё раз.');
    } finally {
      setDownloading(false);
    }
  };

  // Подгрузка при прокрутке: метка в конце списка внутри прокручиваемой области.
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const observable = typeof IntersectionObserver !== 'undefined';
  const { loadMore, hasMore } = items;
  useEffect(() => {
    const root = scrollRef.current;
    const sentinel = sentinelRef.current;
    if (!observable || !root || !sentinel || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMore();
    }, { root, rootMargin: `0px 0px ${LOAD_AHEAD_PX}px 0px` });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [observable, hasMore, loadMore, items.items.length]);

  const empty = !items.loading && !items.error && items.items.length === 0;
  const searching = applied.search !== '' || listCount > 0;

  const panel = (hideTitle: boolean) => (
    <FilterPanel activeCount={activeCount} hideTitle={hideTitle} onClear={clearFilters}>
      {LIST_FILTERS.map(({ key, title }) => (options[key].length > 0 || applied[key].length > 0) && (
        <FilterSection key={key} title={title} active={applied[key].length > 0}>
          <NameCheckboxGroup value={applied[key]} options={options[key]} onChange={(value) => pick({ [key]: value })} />
        </FilterSection>
      ))}
      <DateFilterSection title="День начисления" from={applied.from} to={applied.to} onChange={(from, to) => pick(from || to ? { from: from || to, to: to || from } : presetRange('month'))} />
    </FilterPanel>
  );

  return (
    <div className="pa-orders pa-accruals pa-list">
      <FilterLayout
        heading={<h1 className="po-page__title">Начисления</h1>}
        top={(filtersButton) => <div className="pa-list__topbar">
          <nav className="po-tabs__tabs po-tabs__size-500 po-tabs__hug po-tabs__underline pa-returns__tabs" aria-label="Период начислений">
            {PRESETS.map((item) => {
              const active = preset === item.key;
              return (
                <button key={item.key} type="button" className="po-tab__tab pa-accruals__tab" aria-pressed={active} onClick={() => pick(presetRange(item.key))}>
                  <div className={`po-data-cell__dataCell po-tab-content__tabContent po-tab-content__size-500${active ? ' po-tab-content__active' : ''}`} style={{ '--columns': '1fr' } as CSSProperties}>
                    <div className="po-data-cell__content"><div className="po-data-content__dataContent po-data-content__size-500"><div className="po-data-content__label po-data-content__label-size-500 ozi-table-500">{item.label}</div></div></div>
                  </div>
                </button>
              );
            })}
          </nav>
          <div className="pa-list__search-group">
            {filtersButton}
            <AccrualsSearch from={applied.from} to={applied.to} value={searchDraft} onValueChange={setSearchDraft} applied={applied.search} onApply={applySearch} />
          </div>
        </div>}
        panel={panel}
        chips={chips}
        activeCount={activeCount}
        onClear={clearFilters}
        resultLabel={`Показать ${orders(items.total)}`}
      >
        <section className="pa-accruals__summary" aria-label="Итоги за период">
          <div className="pa-accruals__total">
            {summaryLoading && !summary ? (
              <Skeleton width={320} height={32} />
            ) : summary ? (
              <div className="pa-accruals__total-text" aria-live="polite">
                <span className="pa-muted">За {formatRange(summary.from, summary.to)}:</span>{' '}
                <span className="pa-accruals__total-amount pa-tone pa-tone--success">{formatAccrual(summary.period.amount)}</span>{' '}
                <span className="pa-muted">· {orders(summary.period.count)}</span>
              </div>
            ) : null}
            <Button variant="action-secondary" size={400} icon="ui-download" loading={downloading} onClick={download}>
              Скачать Excel
            </Button>
          </div>

          {summary && !summary.enabled && (
            <div className="pa-notice"><Informer kind="info" title="Новые начисления приостановлены">Прошлые начисления остаются здесь, новые заказы пока не начисляются.</Informer></div>
          )}
          {summaryError && <div className="pa-notice"><Informer kind="error" title="Не удалось загрузить итоги">{summaryError}</Informer></div>}
          {downloadError && <div className="pa-notice"><Informer kind="error" title="Не удалось скачать Excel" onClose={() => setDownloadError(null)}>{downloadError}</Informer></div>}

          {summary && summary.days.length > 0 && (
            <ul className="pa-accruals__days" aria-label="Начислено по дням">
              {summary.days.map((day) => {
                const selected = applied.from === day.date && applied.to === day.date;
                return (
                  <li key={day.date}>
                    <button type="button" className="pa-accruals__day" aria-pressed={selected}
                      title={selected ? 'Показан этот день' : `Показать только ${formatDay(day.date)}`}
                      onClick={() => pick({ from: day.date, to: day.date })}>
                      <span className="pa-accruals__day-date">{dayTitle(day.date)}</span>
                      <span className="pa-accruals__day-amount">{formatMoney(day.amount)}</span>
                      <span className="pa-accruals__day-count pa-muted">{orders(day.count)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {items.error && (
          <div className="pa-notice">
            <Informer kind="error" title="Не удалось загрузить начисления" action={<Button variant="action-secondary" size={400} onClick={items.reload}>Повторить</Button>}>
              {items.error}
            </Informer>
          </div>
        )}

        {items.loading && !items.error && <div className="po-page__count" role="status" aria-label="Загружаем начисления"><Skeleton width={110} height={24} /></div>}
        {!items.loading && !items.error && (
          <div className="po-page__count" aria-live="polite">
            Найдено: {items.total.toLocaleString('ru-RU')}
            {searching && items.total > 0 && <> на сумму <span className="pa-tone pa-tone--success">{formatAccrual(items.amount)}</span></>}
          </div>
        )}

        {empty ? (
          <EmptyState illustration={emptyIllustration} title={searching ? 'Ничего не найдено' : 'Начислений за период нет'}>
            {searching ? 'Попробуйте изменить запрос, фильтры или период.' : 'Начисления появляются, когда Ozon принимает ваши отгруженные заказы.'}
          </EmptyState>
        ) : (
          !items.error && (
            <div className="pa-scroll pa-scroll--orders" ref={scrollRef} tabIndex={0} role="region" aria-label="Таблица начислений">
              <AccrualsTable items={items.items} loading={items.loading} loadingMore={items.loadingMore} onImage={setImage} />
              <div ref={sentinelRef} className="pa-scroll__end" aria-hidden="true" />
              {items.moreError && (
                <div className="pa-scroll__footer">
                  <Informer kind="error" action={<Button variant="action-secondary" size={400} onClick={items.loadMore}>Повторить</Button>}>{items.moreError}</Informer>
                </div>
              )}
              {hasMore && !items.loadingMore && !items.moreError && !items.loading && (
                <div className="pa-scroll__footer"><Button variant="secondary" size={400} onClick={items.loadMore}>Показать ещё</Button></div>
              )}
              {!hasMore && !items.loading && items.items.length > 0 && (
                <div className="pa-scroll__footer pa-muted" role="status">Показаны все начисления: {items.items.length.toLocaleString('ru-RU')}</div>
              )}
            </div>
          )
        )}
      </FilterLayout>

      {image && <Lightbox src={ozonImage(image.url, 800) ?? image.url} fallbackSrc={image.url} alt={image.alt} onClose={() => setImage(null)} />}
    </div>
  );
}
