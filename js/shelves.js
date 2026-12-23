function renderWall(wall, state) {
  wall.replaceChildren(...state.shelves.map(shelf => {
    const row = document.createElement('div');
    row.className = 'shelf';
    row.dataset.shelf = shelf.id;
    row.append(...state.books.filter(b => b.shelfId === shelf.id).map(b => {
      const el = bookElement(b);
      el.style.left = `${b.x / SHELF * 100}%`;
      return el;
    }));
    return row;
  }));
}
function enableDrag(wall, { onTap, onDrop }) {
  let d = null, dropped = 0;
  const start = () => {
    d.active = true;
    navigator.vibrate?.(20);
    const box = d.el.getBoundingClientRect();
    d.dx = d.x - box.left;
    d.dy = d.y - box.top;
    d.ghost = d.el.cloneNode(true);
    d.ghost.classList.add('ghost-book');
    document.body.append(d.ghost);
    d.el.style.opacity = '.3';
    move(d.x, d.y);
  };
  const move = (x, y) => { d.ghost.style.left = `${x - d.dx}px`; d.ghost.style.top = `${y - d.dy}px`; };
  const end = () => { clearTimeout(d.timer); d.ghost?.remove(); d.el.style.opacity = ''; d = null; };
  wall.addEventListener('pointerdown', e => {
    const el = e.target.closest('.book');
    if (!el || d || e.button !== 0) return;
    d = { el, x: e.clientX, y: e.clientY, pointer: e.pointerId, touch: e.pointerType !== 'mouse' };
    if (d.touch) d.timer = setTimeout(start, 220);
  });
  window.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.pointer) return;
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    if (!d.active && far) { if (d.touch) return end(); start(); }
    if (d.active) {
      move(e.clientX, e.clientY);
      if (e.clientY < 80) scrollBy(0, -12);
      if (e.clientY > innerHeight - 80) scrollBy(0, 12);
    }
  });
  window.addEventListener('pointerup', e => {
    if (!d || e.pointerId !== d.pointer) return;
    const { el, active, dx } = d;
    end();
    if (!active) return;
    dropped = Date.now();
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('.shelf');
    if (!row) return;
    const scale = row.getBoundingClientRect().width / SHELF;
    onDrop(el.dataset.id, row.dataset.shelf, (e.clientX - dx - row.getBoundingClientRect().left) / scale);
  });
  window.addEventListener('pointercancel', () => d && end());
  window.addEventListener('touchmove', e => d?.active && e.preventDefault(), { passive: false });
  wall.addEventListener('contextmenu', e => e.preventDefault());
  // клавиатура: Enter/пробел открывают книгу
  wall.addEventListener('click', e => { const el = e.target.closest('.book'); if (el && Date.now() - dropped > 300) onTap(el.dataset.id, el); });
}
