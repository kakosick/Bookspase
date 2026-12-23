const DECOR = {
  plant: ['Растение', '<path d="M30 68C8 60 4 36 10 30c14 4 20 20 20 34C28 34 34 12 40 6c10 14 6 40-8 60 4-18 16-30 26-30 0 18-12 30-28 32" fill="#5f8a4e"/><path d="M14 66h36l-6 32H20z" fill="#a95c3b"/>'],
  candle: ['Свеча', '<circle cx="32" cy="34" r="18" fill="#ffc25c" opacity=".25"/><path d="M32 22c10 12 6 20 0 20s-10-8 0-20" fill="#ffc25c"/><rect x="22" y="44" width="20" height="48" fill="#eadfbe"/><rect x="12" y="92" width="40" height="6" rx="3" fill="#b38b45"/>'],
  clock: ['Часы', '<circle cx="32" cy="66" r="30" fill="#b38b45"/><circle cx="32" cy="66" r="24" fill="#f2e8cf"/><path d="M32 48v18l12 7" stroke="#24150d" stroke-width="3" fill="none"/>']
};
function decorElement(el, item) {
  const [name, shape] = DECOR[item.decor];
  el.className = 'book decor';
  el.setAttribute('aria-label', name);
  el.innerHTML = `<svg viewBox="0 0 64 98" width="64" height="98">${shape}</svg>`;
  return el;
}
