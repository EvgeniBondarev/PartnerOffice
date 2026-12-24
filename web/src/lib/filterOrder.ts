/**
 * Дополняет сохранённый порядок блоками, которых в нём ещё нет: новый блок встаёт после своего соседа из исходного
 * порядка (первый — перед следующим известным), поэтому появление нового фильтра не сбивает выбранный порядок.
 */
export function completeOrder(saved: string[], ids: string[]): string[] {
  const order = [...new Set(saved)];
  ids.forEach((id, index) => {
    if (order.includes(id)) return;
    if (index > 0) { order.splice(order.indexOf(ids[index - 1]) + 1, 0, id); return; }
    const next = ids.find(other => order.includes(other));
    order.splice(next === undefined ? order.length : order.indexOf(next), 0, id);
  });
  return order;
}

/** Показываемые блоки в сохранённом порядке. */
export const sortByOrder = (saved: string[], ids: string[]) => completeOrder(saved, ids).filter(id => ids.includes(id));

/**
 * Новый полный порядок после перестановки показываемых блоков. Блоки, которых сейчас нет на экране (фильтры других
 * вкладок раздела), остаются на своих местах: показываемые занимают прежние места показываемых.
 */
export function mergeOrder(saved: string[], ids: string[], visible: string[]): string[] {
  const rest = [...visible];
  return completeOrder(saved, ids).map(id => (visible.includes(id) ? rest.shift()! : id));
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Насколько нужно зайти на соседний блок, чтобы поменяться с ним местами: половина блока, но не больше 48px (блоки бывают длинными). */
const swapDistance = (height: number) => Math.min(height / 2, 48);

/** Место, на которое встанет блок `from`, если его сдвинуть на `dy` пикселей. */
export function dropIndex(heights: number[], from: number, dy: number): number {
  let to = from, passed = 0;
  const step = dy > 0 ? 1 : -1;
  while (heights[to + step] !== undefined && Math.abs(dy) > passed + swapDistance(heights[to + step])) {
    to += step;
    passed += heights[to];
  }
  return to;
}
