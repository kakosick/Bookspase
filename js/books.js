const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const KEY = 'bookspace-v1';
const demo = () => {
  const b = (title, author, shelfId, w, h, color, extra = {}) => ({ id: uid(), title, author, genre: '', shelfId, w, h, rot: 0, color, mode: 'spine', status: 'unread', ...extra });
  return {
    shelves: [{ id: 's1', name: 'Классика' }, { id: 's2', name: 'На будущее' }],
    books: [
      b('Война и мир', 'Толстой', 's1', 58, 196, '#6e2436'), b('Идиот', 'Достоевский', 's1', 44, 180, '#24463a'),
      b('Мастер и Маргарита', 'Булгаков', 's1', 38, 188, '#1f2c4d'), b('Обломов', 'Гончаров', 's1', 40, 166, '#8a5a24', { mode: 'cover' }),
      b('Чистый код', 'Мартин', 's2', 46, 184, '#2d3436'), b('Дюна', 'Герберт', 's2', 52, 172, '#9a4f26', { rot: -7 })
    ]
  };
};
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || demo(); } catch { return demo(); }
}
function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
async function compressImage(file, maxSide = 600, upright = false) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Подойдут только JPG, PNG или WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Файл больше 10 МБ. Выберите фото поменьше.');
  const img = await createImageBitmap(file).catch(() => { throw new Error('Не удалось открыть фото.'); });
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  const turn = upright && img.width > img.height;
  const wide = Math.round(img.width * k), high = Math.round(img.height * k);
  c.width = turn ? high : wide;
  c.height = turn ? wide : high;
  const ctx = c.getContext('2d');
  if (turn) { ctx.translate(high, 0); ctx.rotate(Math.PI / 2); }
  ctx.drawImage(img, 0, 0, wide, high);
  return c.toDataURL('image/jpeg', 0.8);
}
function bookElement(book) {
  const el = document.createElement('button');
  el.className = `book ${book.mode}`;
  el.dataset.id = book.id;
  el.setAttribute('aria-label', `${book.title}, ${book.author}`);
  if (book.decor) return decorElement(el, book);
  el.style.cssText = `--w:${book.w}px;--h:${book.h}px;--r:${book.rot}deg;--c:${book.color}`;
  const image = book[book.mode];
  if (image) el.style.backgroundImage = `url("${image}")`;
  else {
    const t = document.createElement('span'), a = document.createElement('small');
    t.textContent = book.title;
    a.textContent = book.author;
    el.append(t, a);
  }
  return el;
}
