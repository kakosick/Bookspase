const DECOR = {
  plant: ['Растение', `<g class="sway"><path d="M31 70C12 66 2 48 6 34c16 4 26 18 25 36" fill="#4f7a3c"/><path d="M32 70C22 44 24 18 36 4c14 18 12 46-4 66" fill="#6c9a4c"/><path d="M33 70c2-24 14-36 27-34 0 20-10 32-27 34" fill="#3f6834"/><path d="M32 68C32 45 34 25 36 10" stroke="#b7d18c" fill="none"/></g><path d="M15 68h34l-5 28q-12 5-24 0z" fill="#b4603a"/><path d="M13 66h38v7H13z" fill="#cf7a4e"/>`],
  candle: ['Свеча', `<radialGradient id="glow"><stop stop-color="#ffcf6b" stop-opacity=".8"/><stop offset="1" stop-color="#ff9a2e" stop-opacity="0"/></radialGradient><circle class="glow" cx="32" cy="28" r="30" fill="url(#glow)"/><g class="flame"><path d="M32 12c11 14 10 26 0 28-10-2-11-14 0-28" fill="#ff9d2e"/><path d="M32 24c6 8 5 14 0 15-5-1-6-7 0-15" fill="#fff1ad"/></g><path d="M32 38v8" stroke="#2a1a10" stroke-width="2"/><path d="M21 46q11-5 22 0v46H21z" fill="#efe2bd"/><path d="M21 46q3 16 7 3V45z" fill="#fff6da"/><path d="M36 46h7v46h-7z" fill="#0002"/><ellipse cx="32" cy="93" rx="25" ry="5" fill="#b38b45"/>`],
  clock: ['Часы', `<path d="M14 88l-4 10h9l4-10M50 88l4 10h-9l-4-10" fill="#7a5a28"/><circle cx="32" cy="64" r="31" fill="#b38b45"/><circle cx="32" cy="64" r="26" fill="#f6edd6"/><path d="M32 41v5M32 82v5M9 64h5M50 64h5" stroke="#3a2a18" stroke-width="2"/><path class="hour" d="M32 64V50" stroke="#24150d" stroke-width="3.5"/><path class="minute" d="M32 64V44" stroke="#24150d" stroke-width="2"/><circle cx="32" cy="64" r="3" fill="#8b1e2d"/>`]
};
function decorElement(el, item) {
  const [name, shape] = DECOR[item.decor];
  el.className = 'book decor';
  el.setAttribute('aria-label', name);
  el.innerHTML = `<svg viewBox="0 0 64 98" overflow="visible">${shape}</svg>`;
  const now = new Date();
  el.querySelector('.hour')?.setAttribute('transform', `rotate(${(now.getHours() % 12) * 30 + now.getMinutes() / 2} 32 64)`);
  el.querySelector('.minute')?.setAttribute('transform', `rotate(${now.getMinutes() * 6} 32 64)`);
  return el;
}
