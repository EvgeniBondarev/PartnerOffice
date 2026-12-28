import { Link } from 'react-router-dom';
import { foundLinks, type FoundCounts, type FoundLink, type SearchPlace } from './sections';

interface Props {
  found: FoundCounts;
  search: string;
  /** Что открытый список показывает сам: на это ссылок нет. */
  shown: SearchPlace[];
  /** Сколько строк в открытом списке. */
  total: number;
  /** Включены фильтры, кроме поиска. */
  filtered: boolean;
}

const FoundLinks = ({ links }: { links: FoundLink[] }) => <ul className="pa-found__links">
  {links.map(link => <li key={link.id}><Link className="pa-link-inline" to={link.to}>{link.label} ({link.count.toLocaleString('ru-RU')})</Link></li>)}
</ul>;

/** Строка «Также есть в: …» под счётчиком списка или в пустом состоянии: где ещё нашёлся тот же запрос. */
export function FoundElsewhere({ found, search, shown, total, filtered }: Props) {
  const { elsewhere, here } = foundLinks(found, search, shown, total, filtered);
  if (elsewhere.length === 0 && !here) return null;
  return (
    <nav className="pa-found" aria-label="Найдено в других разделах">
      {here && <div className="pa-found__row"><span>Без фильтров здесь:</span><FoundLinks links={[here]} /></div>}
      {elsewhere.length > 0 && <div className="pa-found__row"><span>{total > 0 ? 'Также есть в:' : 'Есть в:'}</span><FoundLinks links={elsewhere} /></div>}
    </nav>
  );
}
