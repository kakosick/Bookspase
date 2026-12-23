
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// SUPABASE CONFIGURATION
const SUPABASE_URL = "https://hzijbnssxuyxkxtvwvrm.supabase.co";
const SUPABASE_KEY = "sb_publishable_iwhRSfjW31r--gVrWOmclQ_gOkJmm0U";
const BUCKET = "book-covers";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let books = [];
let activeFilter = "all";
let coverFile = null;
let coverPreviewUrl = "";
let scannerStream = null;
let scanLoop = false;
let authMode = "login";

const $ = id => document.getElementById(id);

const statusNames = {
  want: "Хочу прочитать",
  reading: "Читаю",
  read: "Прочитано"
};

// ------------------------------
// NOTIFICATIONS
// ------------------------------

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

function openModal(id) {
  $(id).classList.add("open");
}

function closeModal(id) {
  $(id).classList.remove("open");
}

function safe(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// ------------------------------
// AUTHENTICATION
// ------------------------------

function showAuth() {
  $("authScreen").style.display = "flex";
  $("user-state").textContent = "Вход не выполнен";
  $("authMessage").textContent = "";
}

function hideAuth() {
  $("authScreen").style.display = "none";
}

function setAuthMode(mode) {
  authMode = mode;

  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");

  $("authSubmit").textContent =
    mode === "login" ? "Войти" : "Зарегистрироваться";

  $("authMessage").textContent = "";
}

async function handleAuth(event) {
  event.preventDefault();

  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;
  const button = $("authSubmit");
  const message = $("authMessage");
  const mode = authMode;

  if (!email || !password) {
    message.textContent = "Заполни все поля.";
    return;
  }

  if (password.length < 6) {
    message.textContent = "Пароль должен содержать минимум 6 символов.";
    return;
  }

  button.disabled = true;
  $("loginTab").disabled = true;
  $("registerTab").disabled = true;
  button.textContent = "Подождите...";
  message.textContent = "";

  try {
    if (mode === "register") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: "https://kakosick.github.io/Bookspase/"
        }
      });

      if (error) throw error;

      if (data.session) {
        message.textContent = "Аккаунт создан. Добро пожаловать!";
      } else {
        message.textContent =
          "Аккаунт создан! Открой письмо на почте и подтверди Email.";
      }

    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;
    }

  } catch (error) {
    console.error("Auth error:", error);

    if (error.message?.includes("Invalid login credentials")) {
      message.textContent =
        "Неверный Email или пароль. Проверь данные и подтверждение почты.";
    } else if (error.message?.includes("Email not confirmed")) {
      message.textContent =
        "Сначала подтверди Email по ссылке в письме.";
    } else if (error.message?.includes("User already registered")) {
      message.textContent =
        "Этот Email уже зарегистрирован. Переключись на вкладку «Вход».";
    } else {
      message.textContent = error.message || "Ошибка авторизации.";
    }

  } finally {
    button.disabled = false;
    $("loginTab").disabled = false;
    $("registerTab").disabled = false;
    button.textContent =
      authMode === "login" ? "Войти" : "Зарегистрироваться";
  }
}

async function logout() {
  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error(error);
    toast("Не удалось выйти из аккаунта");
    return;
  }

  currentUser = null;
  books = [];
  render();
  showAuth();
  toast("Ты вышел из аккаунта");
}

async function initAuth() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    console.error("Session error:", error);
    showAuth();
    return;
  }

  currentUser = data.session?.user || null;

  if (currentUser) {
    hideAuth();
    $("user-state").textContent =
      currentUser.email || "Аккаунт активен";
    await loadBooks();
  } else {
    showAuth();
    render();
  }

  supabase.auth.onAuthStateChange((event, session) => {
    setTimeout(async () => {
      currentUser = session?.user || null;

      if (currentUser) {
        hideAuth();
        $("user-state").textContent =
          currentUser.email || "Аккаунт активен";

        await loadBooks();
      } else {
        books = [];
        render();
        showAuth();
      }
    }, 0);
  });
}

// ------------------------------
// BOOK FORM
// ------------------------------

function resetForm() {
  ["titleInput", "authorInput", "pagesInput", "isbnInput"]
    .forEach(id => $(id).value = "");

  $("statusInput").value = "want";
  $("spineColor").value = "#7d3545";
  $("formMessage").textContent = "";

  coverFile = null;

  if (coverPreviewUrl) {
    URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = "";
  }

  $("coverPreview").innerHTML = "<span>ОБЛОЖКА</span>";
  $("coverInput").value = "";
}

function showAdd() {
  if (!currentUser) {
    showAuth();
    return;
  }

  resetForm();
  openModal("bookModal");
}

function setCover(file) {
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    toast("Выбери изображение");
    return;
  }

  coverFile = file;

  if (coverPreviewUrl) {
    URL.revokeObjectURL(coverPreviewUrl);
  }

  coverPreviewUrl = URL.createObjectURL(file);

  $("coverPreview").innerHTML =
    `<img src="${coverPreviewUrl}" alt="Предпросмотр обложки">`;
}

// ------------------------------
// DATABASE
// ------------------------------

async function loadBooks() {
  if (!currentUser) {
    books = [];
    render();
    return;
  }

  const { data, error } = await supabase
    .from("books")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Load books:", error);
    toast("Ошибка загрузки книг");
    return;
  }

  books = data || [];
  render();
}

async function uploadCover() {
  if (!coverFile) return "";

  const ext = (coverFile.name.split(".").pop() || "jpg")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "jpg";

  const path =
    `${currentUser.id}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, coverFile, {
      upsert: false,
      contentType: coverFile.type || "image/jpeg"
    });

  if (error) throw error;

  return supabase.storage
    .from(BUCKET)
    .getPublicUrl(path).data.publicUrl;
}

async function saveBook() {
  const title = $("titleInput").value.trim();

  if (!title) {
    $("formMessage").textContent = "Введи название книги.";
    return;
  }

  if (!currentUser) {
    $("formMessage").textContent = "Сначала войди в аккаунт.";
    return;
  }

  const btn = $("saveBookBtn");
  btn.disabled = true;
  btn.textContent = "Сохраняем...";

  try {
    const cover_url = await uploadCover();

    const payload = {
      user_id: currentUser.id,
      title,
      author: $("authorInput").value.trim(),
      pages: Number($("pagesInput").value) || null,
      current_page: 0,
      status: $("statusInput").value,
      spine_color: $("spineColor").value,
      cover_url,
      isbn: $("isbnInput").value.trim()
    };

    const { error } = await supabase
      .from("books")
      .insert(payload);

    if (error) throw error;

    closeModal("bookModal");
    await loadBooks();
    toast("Книга добавлена на полку 📚");

  } catch (error) {
    console.error(error);
    $("formMessage").textContent =
      error.message || "Ошибка сохранения";
  } finally {
    btn.disabled = false;
    btn.textContent = "Добавить на полку";
  }
}

// ------------------------------
// BOOK DISPLAY
// ------------------------------

function bookCover(book, cls = "book-cover") {
  if (book.cover_url) {
    return `<div class="${cls}">
      <img src="${safe(book.cover_url)}" alt="${safe(book.title)}">
    </div>`;
  }

  return `<div class="${cls}"
    style="background:${safe(book.spine_color || "#7d3545")}">
    ${safe(book.title)}
  </div>`;
}

function renderShelf(status, title) {
  const items = books.filter(b => b.status === status);

  if (!items.length) return "";

  return `
    <div class="shelf-group">
      <div class="shelf-title">
        ${title.toUpperCase()} · ${items.length}
      </div>
      <div class="shelf-books">
        ${items.map(b => `
          <div class="spine"
            title="${safe(b.title)}"
            style="background:${safe(b.spine_color || "#7d3545")}"
            data-book="${b.id}">
            <span>${safe(b.title)}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

function render() {
  $("totalCount").textContent = books.length;

  $("wantCount").textContent =
    books.filter(b => b.status === "want").length;

  $("readingCount").textContent =
    books.filter(b => b.status === "reading").length;

  $("readCount").textContent =
    books.filter(b => b.status === "read").length;

  const shelf =
    renderShelf("want", "Хочу прочитать") +
    renderShelf("reading", "Читаю") +
    renderShelf("read", "Прочитано");

  $("shelves").innerHTML = shelf || `
    <div class="empty-state">
      <div class="empty-icon">▤</div>
      <h3>Твоя полка пока пуста</h3>
      <p>Добавь первую книгу — и она появится здесь.</p>
      <button class="add-btn" id="emptyAddBtn2">
        ＋ Добавить первую книгу
      </button>
    </div>
  `;

  if ($("emptyAddBtn2")) {
    $("emptyAddBtn2").onclick = showAdd;
  }

  renderAll();
  renderStats();
}

function renderAll() {
  const q = $("searchInput").value.trim().toLowerCase();

  const filtered = books.filter(b =>
    (activeFilter === "all" || b.status === activeFilter) &&
    `${b.title} ${b.author || ""}`.toLowerCase().includes(q)
  );

  $("allBooks").innerHTML = filtered.length
    ? filtered.map(b => `
      <article class="book-card" data-book="${b.id}">
        ${bookCover(b)}
        <h3>${safe(b.title)}</h3>
        <p>${safe(b.author || "Автор не указан")}</p>
        <span class="status-pill">
          ${statusNames[b.status] || "Неизвестно"}
        </span>
      </article>
    `).join("")
    : `
      <div class="empty-state">
        <h3>Книги не найдены</h3>
        <p>Попробуй изменить поиск или добавь новую книгу.</p>
      </div>
    `;
}

function renderStats() {
  const total = books.length;
  const read = books.filter(b => b.status === "read").length;

  const pages = books.reduce(
    (n, b) => n + (Number(b.current_page) || 0), 0
  );

  $("statsDetails").innerHTML = `
    <div class="stat-card">
      <span>ВСЕГО КНИГ</span>
      <strong>${total}</strong>
      <small>в личной библиотеке</small>
    </div>
    <div class="stat-card">
      <span>ПРОЧИТАНО</span>
      <strong>${read}</strong>
      <small>завершённых книг</small>
    </div>
    <div class="stat-card">
      <span>ПРОЧИТАННЫЕ СТРАНИЦЫ</span>
      <strong>${pages}</strong>
      <small>по заполненному прогрессу</small>
    </div>
  `;
}

// ------------------------------
// BOOK DETAILS
// ------------------------------

function showDetail(id) {
  const b = books.find(x => x.id === id);
  if (!b) return;

  $("detailContent").innerHTML = `
    <div class="detail-layout">
      ${bookCover(b, "detail-cover")}

      <div class="detail-info">
        <div class="eyebrow">КНИГА ИЗ ТВОЕЙ БИБЛИОТЕКИ</div>
        <h2>${safe(b.title)}</h2>
        <p>${safe(b.author || "Автор не указан")}</p>
        <p>${b.pages ? `${b.pages} страниц` : "Количество страниц не указано"}</p>

        <label>Статус чтения</label>
        <select id="detailStatus">
          <option value="want" ${b.status === "want" ? "selected" : ""}>Хочу прочитать</option>
          <option value="reading" ${b.status === "reading" ? "selected" : ""}>Читаю</option>
          <option value="read" ${b.status === "read" ? "selected" : ""}>Прочитано</option>
        </select>

        <label>Текущая страница</label>
        <input id="detailPage" type="number"
          min="0" max="${b.pages || 99999}"
          value="${b.current_page || 0}"
          style="width:100%;padding:9px;border:1px solid #e7e0d5;border-radius:6px">
      </div>
    </div>

    <div class="detail-buttons">
      <button class="add-btn" id="updateBook">Сохранить изменения</button>
      <button class="danger-btn" id="deleteBook">Удалить книгу</button>
    </div>
  `;

  openModal("detailModal");

  $("updateBook").onclick = () => updateBook(b.id);
  $("deleteBook").onclick = () => deleteBook(b.id);
}

async function updateBook(id) {
  if (!currentUser) return;

  const b = books.find(x => x.id === id);
  if (!b) return;

  const status = $("detailStatus").value;
  let current_page = Number($("detailPage").value) || 0;

  if (b.pages) {
    current_page = Math.min(current_page, b.pages);
  }

  if (status === "read" && b.pages) {
    current_page = b.pages;
  }

  const { error } = await supabase
    .from("books")
    .update({ status, current_page })
    .eq("id", id);

  if (error) {
    console.error(error);
    toast("Не удалось обновить книгу");
    return;
  }

  closeModal("detailModal");
  await loadBooks();
  toast("Изменения сохранены");
}

async function deleteBook(id) {
  if (!currentUser) return;

  if (!confirm("Удалить эту книгу из библиотеки?")) return;

  const { error } = await supabase
    .from("books")
    .delete()
    .eq("id", id);

  if (error) {
    console.error(error);
    toast("Не удалось удалить книгу");
    return;
  }

  closeModal("detailModal");
  await loadBooks();
  toast("Книга удалена");
}

// ------------------------------
// ISBN LOOKUP
// ------------------------------

async function lookupISBN(isbn) {
  isbn = isbn.replace(/[^0-9Xx]/g, "");

  if (!isbn) {
    toast("Введи ISBN книги");
    return;
  }

  $("formMessage").textContent = "Ищем информацию о книге...";

  try {
    const response = await fetch(
      `https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbn)}`
    );

    if (!response.ok) throw new Error("Ошибка поиска");

    const data = await response.json();
    const book = data.docs?.[0];

    if (!book) {
      $("formMessage").textContent =
        "Книга не найдена. Заполни данные вручную.";
      return;
    }

    $("titleInput").value = book.title || "";
    $("authorInput").value = book.author_name?.[0] || "";
    $("pagesInput").value = book.number_of_pages_median || "";
    $("isbnInput").value = isbn;

    if (book.cover_i) {
      const imageUrl =
        `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg`;

      $("coverPreview").innerHTML =
        `<img src="${imageUrl}" alt="Обложка">`;

      try {
        const result = await fetch(imageUrl);
        if (!result.ok) throw new Error("Обложка недоступна");

        const blob = await result.blob();
        coverFile = new File(
          [blob],
          "openlibrary-cover.jpg",
          { type: blob.type || "image/jpeg" }
        );
      } catch (error) {
        console.warn("Обложка не скачана:", error);
      }
    }

    $("formMessage").textContent =
      "Информация найдена. Проверь её и добавь книгу.";

  } catch (error) {
    console.error(error);
    $("formMessage").textContent =
      "Не удалось выполнить поиск. Проверь интернет.";
  }
}

// ------------------------------
// ISBN SCANNER
// ------------------------------

async function startScanner() {
  if (!("BarcodeDetector" in window)) {
    toast("Сканер не поддерживается. Введи ISBN вручную.");
    return;
  }

  try {
    scannerStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });

    $("cameraVideo").srcObject = scannerStream;
    openModal("scannerModal");

    $("scannerStatus").textContent =
      "Наведите камеру на штрихкод...";

    const detector = new BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e"]
    });

    scanLoop = true;

    const tick = async () => {
      if (!scanLoop) return;

      try {
        if ($("cameraVideo").readyState >= 2) {
          const codes = await detector.detect($("cameraVideo"));

          if (codes.length) {
            const code = codes[0].rawValue;

            stopScanner();
            $("isbnInput").value = code;
            await lookupISBN(code);
            openModal("bookModal");
            return;
          }
        }
      } catch (error) {
        console.warn(error);
      }

      if (scanLoop) setTimeout(tick, 450);
    };

    tick();

  } catch (error) {
    console.error(error);
    toast("Не удалось открыть камеру. Проверь разрешения.");
  }
}

function stopScanner() {
  scanLoop = false;

  if (scannerStream) {
    scannerStream.getTracks().forEach(track => track.stop());
    scannerStream = null;
  }

  $("cameraVideo").srcObject = null;
  closeModal("scannerModal");
}

// ------------------------------
// NAVIGATION
// ------------------------------

function switchView(name) {
  document.querySelectorAll(".view").forEach(v =>
    v.classList.remove("active")
  );

  $(`${name}View`).classList.add("active");

  document.querySelectorAll(".nav-item").forEach(b =>
    b.classList.toggle("active", b.dataset.view === name)
  );
}

// ------------------------------
// EVENT LISTENERS
// ------------------------------

$("authForm").addEventListener("submit", handleAuth);

$("loginTab").onclick = () => setAuthMode("login");
$("registerTab").onclick = () => setAuthMode("register");

$("logoutBtn").onclick = logout;

document.querySelectorAll("[data-close]").forEach(b => {
  b.addEventListener("click", () => closeModal(b.dataset.close));
});

document.querySelectorAll(".modal-backdrop").forEach(m => {
  m.addEventListener("click", e => {
    if (e.target === m) {
      closeModal(m.id);
      if (m.id === "scannerModal") stopScanner();
    }
  });
});

document.querySelectorAll(".nav-item").forEach(b => {
  b.addEventListener("click", () => switchView(b.dataset.view));
});

$("addTopBtn").onclick = showAdd;
$("emptyAddBtn").onclick = showAdd;
$("scanTopBtn").onclick = () => {
  showAdd();
  startScanner();
};

$("saveBookBtn").onclick = saveBook;
$("coverInput").onchange = e => setCover(e.target.files[0]);
$("openScanner").onclick = startScanner;
$("stopScanner").onclick = stopScanner;

$("lookupIsbn").onclick = () =>
  lookupISBN($("isbnInput").value);

$("isbnInput").addEventListener("keydown", e => {
  if (e.key === "Enter") lookupISBN(e.target.value);
});

$("searchInput").addEventListener("input", () => {
  renderAll();
  if (!$("allView").classList.contains("active")) {
    switchView("all");
  }
});

document.querySelectorAll(".filter-chip").forEach(b => {
  b.onclick = () => {
    activeFilter = b.dataset.filter;

    document.querySelectorAll(".filter-chip").forEach(x =>
      x.classList.toggle("active", x === b)
    );

    renderAll();
  };
});

$("viewAllBtn").onclick = () => switchView("all");

document.addEventListener("click", e => {
  const item = e.target.closest("[data-book]");
  if (item) showDetail(item.dataset.book);
});

// ------------------------------
// START APPLICATION
// ------------------------------

async function init() {
  render();
  setAuthMode("login");
  await initAuth();
}

init();
