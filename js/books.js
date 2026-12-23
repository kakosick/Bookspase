const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
// IndexedDB вмещает намного больше фото, чем localStorage
const idb = new Promise((ok, fail) => {
  const q = indexedDB.open('bookspace', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('data');
  q.onsuccess = () => ok(q.result);
  q.onerror = () => fail(q.error);
});
const request = async (mode, action) => {
  const db = await idb;
  return new Promise((ok, fail) => {
    const t = db.transaction('data', mode), q = action(t.objectStore('data'));
    t.oncomplete = () => ok(q.result);
    t.onerror = t.onabort = () => fail(t.error);
  });
};
async function load() {
  const saved = await request('readonly', s => s.get('state'));
  if (saved) return saved;
  let old;
  try { old = JSON.parse(localStorage.getItem('bookspace-v1')); } catch {}
  // из старой версии переносим только книги с вашими фото, демо-книги не нужны
  return { theme: old?.theme, shelves: old?.shelves || [], books: (old?.books || []).filter(b => b.cover || b.spine) };
}
const save = state => request('readwrite', s => s.put(state, 'state')).then(() => true, () => false);
async function compressImage(file, maxSide = 600, upright = false) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Подойдут только JPG, PNG или WebP.');
  if (file.size > 40 * 1024 * 1024) throw new Error('Файл больше 40 МБ. Выберите фото поменьше.');
  const img = await createImageBitmap(file, { resizeWidth: Math.round(maxSide * 1.3), imageOrientation: 'from-image' }).catch(() => { throw new Error('Не удалось открыть фото.'); });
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
