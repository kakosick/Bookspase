
const $ = id => document.getElementById(id);
const state = load();
const form = $('form'), f = form.elements, dlg = $('dlg');
let editing = null;
let scanned = {};
setScale();
addEventListener('resize', setScale);
state.books.forEach(b => b.x == null && fit(state, b));

function update() {
  renderWall($('wall'), state, {
    onRename(shelf, name) { if (name) shelf.name = name; update(); },
    onRemove(shelf) {
      if (state.books.some(b => b.shelfId === shelf.id)) return alert('Сначала переставьте или удалите книги с этой полки.');
      state.shelves = state.shelves.filter(s => s !== shelf);
      update();
    }
  });
  const read = state.books.filter(b => !b.decor && b.status === 'read').length;
  $('stats').textContent = `Книг: ${state.books.filter(b => !b.decor).length}. Полок: ${state.shelves.length}. Прочитано: ${read}.`;
  if (!save(state)) alert('Не удалось сохранить: память браузера заполнена. Удалите часть фото.');
}

function openBook(id) {
  if (!state.shelves.length) return alert('Сначала создайте полку.');
  editing = state.books.find(b => b.id === id) || null;
  form.reset();
  scanned = {};
  $('preview').hidden = true;
  $('more').open = false;
  f.shelfId.replaceChildren(...state.shelves.map(s => new Option(s.name, s.id)));
  const v = editing || { title: '', author: '', genre: '', shelfId: state.shelves[0].id, mode: 'spine', status: 'unread', h: 180, w: 42, rot: 0 };
  for (const k of ['title', 'author', 'genre', 'shelfId', 'mode', 'status', 'h', 'w', 'rot']) f[k].value = v[k];
  $('formTitle').textContent = editing ? 'Изменить книгу' : 'Новая книга';
  $('del').hidden = !editing;
  $('error').textContent = '';
  dlg.showModal();
}

form.onsubmit = async e => {
  e.preventDefault();
  $('save').disabled = true;
  try {
    const book = { ...(editing || { id: uid(), color: ['#6e2436', '#24463a', '#1f2c4d', '#8a5a24'][state.books.length % 4] }) };
    for (const k of ['title', 'author', 'genre', 'shelfId', 'mode', 'status']) book[k] = f[k].value.trim();
    for (const k of ['h', 'w', 'rot']) book[k] = Number(f[k].value);
    for (const k of ['cover', 'spine']) if (f[k].files[0]) book[k] = await compressImage(f[k].files[0], 600, k === 'spine');
    Object.assign(book, scanned);
    book.title ||= 'Без названия';
    fit(state, book);
    if (editing) Object.assign(editing, book); else state.books.push(book);
    dlg.close();
    update();
  } catch (err) { $('error').textContent = err.message; }
  finally { $('save').disabled = false; }
};
$('cancel').onclick = () => dlg.close();
$('del').onclick = () => {
  if ($('del').textContent !== 'Точно удалить?') return ($('del').textContent = 'Точно удалить?');
  state.books = state.books.filter(b => b !== editing);
  dlg.close();
  update();
};
dlg.onclose = () => ($('del').textContent = 'Удалить книгу');
$('addBook').onclick = () => openBook();
$('addShelf').onclick = () => { state.shelves.push({ id: uid(), name: 'Новая полка' }); update(); };

function tap(id) {
  const item = state.books.find(b => b.id === id);
  if (!item.decor) return openBook(id);
  if (confirm('Убрать это украшение?')) { state.books = state.books.filter(b => b !== item); update(); }
}
$('decor').onchange = e => {
  if (!state.shelves.length) alert('Сначала создайте полку.');
  else {
    const item = { id: uid(), decor: e.target.value, shelfId: state.shelves[0].id };
    fit(state, item);
    state.books.push(item);
    $('style').close();
  }
  e.target.value = '';
  update();
};
$('theme').value = state.theme || 'classic';
document.body.dataset.theme = $('theme').value;
$('theme').onchange = e => { state.theme = document.body.dataset.theme = e.target.value; update(); };
enableDrag($('wall'), {
  onTap: tap,
  onDrop(id, shelfId, x) {
    const book = state.books.find(b => b.id === id);
    const free = freeX(state.books.filter(b => b !== book), { ...book, shelfId }, x);
    if (free == null) return alert('На этой полке нет места.');
    book.shelfId = shelfId;
    book.x = free;
    update();
  }
});

$('styleBtn').onclick = () => $('style').showModal();
$('styleClose').onclick = () => $('style').close();
$('scanBtn').onclick = () => {
  scanned = {};
  $('scanCover').value = $('scanSpine').value = '';
  $('scanText').textContent = 'Шаг 1 из 2. Снимите обложку прямо, чтобы она заняла весь кадр.';
  $('coverStep').hidden = false;
  $('spineStep').hidden = true;
  $('scan').showModal();
};
$('scanClose').onclick = () => $('scan').close();
let coverFile = null;
$('scanCover').onchange = async e => {
  coverFile = e.target.files[0];
  if (!coverFile) return;
  try {
    scanned.cover = await compressImage(coverFile);
    $('scanText').textContent = 'Шаг 2 из 2. Теперь корешок.';
    $('coverStep').hidden = true;
    $('spineStep').hidden = false;
  } catch (err) { $('scanText').textContent = err.message; }
};
async function finishScan() {
  const photos = { ...scanned };
  $('scan').close();
  openBook();
  scanned = photos;
  f.mode.value = photos.spine ? 'spine' : 'cover';
  $('preview').src = photos.cover;
  $('preview').hidden = false;
  const note = $('error');
  note.textContent = 'Читаю обложку… Можно не ждать и ввести название самому.';
  const session = scanned;
  try {
    const found = await readCover(await compressImage(coverFile, 1400));
    if (scanned !== session || !dlg.open) return;
    f.title.value ||= found.title;
    f.author.value ||= found.author;
    note.textContent = found.title ? 'Проверьте название и автора.' : 'Текст не распознан. Введите название вручную.';
  } catch {
    if (scanned === session) note.textContent = 'Распознавание недоступно (нужен интернет). Введите название вручную.';
  }
}
$('scanSpine').onchange = async e => {
  if (!e.target.files[0]) return;
  try { scanned.spine = await compressImage(e.target.files[0], 600, true); finishScan(); }
  catch (err) { $('scanText').textContent = err.message; }
};
$('skipSpine').onclick = finishScan;

update();
