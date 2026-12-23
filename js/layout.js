// Позиции хранятся в условных единицах: ширина полки всегда 340, на любом экране расстановка одинакова
const SHELF = 340;
const widthOf = b => b.decor ? 66 : b.mode === 'cover' ? Math.round(b.h * .66) : b.w;
function freeX(items, item, wanted) {
  const w = widthOf(item), others = items.filter(o => o !== item && o.shelfId === item.shelfId && o.x != null);
  const spots = [wanted, 0, SHELF - w, ...others.flatMap(o => [o.x - w, o.x + widthOf(o)])]
    .map(x => Math.max(0, Math.min(SHELF - w, x)))
    .filter(x => others.every(o => x + w <= o.x + .5 || x >= o.x + widthOf(o) - .5));
  return spots.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0] ?? null;
}
function fit(state, item) {
  const wanted = item.x ?? 0;
  for (const id of [item.shelfId, ...state.shelves.map(s => s.id)]) {
    item.shelfId = id;
    const x = freeX(state.books, item, wanted);
    if (x != null) return void (item.x = x);
  }
  item.shelfId = uid();
  item.x = 0;
  state.shelves.push({ id: item.shelfId, name: 'Новая полка' });
}
function setScale() {
  document.documentElement.style.setProperty('--s', Math.min(1.3, (Math.min(innerWidth, 1000) - 24) / SHELF));
}
