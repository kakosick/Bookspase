
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ======================================================
// BOOKSPACE — SUPABASE CONFIG
// ======================================================
// Вставь сюда свой SUPABASE PUBLISHABLE KEY.
// НЕ вставляй Secret key / service_role key в браузер.
const SUPABASE_URL = "https://hzijbnssxuyxkxtvwvrm.supabase.co";
const SUPABASE_KEY = "sb_publishable_iwhRSfjW31r--gVrWOmclQ_gOkJmm0U";
const BUCKET = "book-covers";
const SITE_URL = "https://kakosick.github.io/Bookspase/";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

// ======================================================
// STATE
// ======================================================
let currentUser = null;
let books = [];
let activeFilter = "all";
let coverFile = null;
let coverPreviewUrl = "";
let scannerStream = null;
let scanLoop = false;
let authMode = "login";
let authSubscription = null;
let booksRequestVersion = 0;
let authBusy = false;

const $ = id => document.getElementById(id);

const statusNames = {
  want: "Хочу прочитать",
  reading: "Читаю",
  read: "Прочитано"
};

// ======================================================
// SMALL HELPERS
// ======================================================
function requiredElement(id) {
  const element = $(id);
  if (!element) {
    throw new Error(`В HTML не найден элемент с id="${id}".`);
  }
  return element;
}

function toast(message) {
  const el = $("toast");
  if (!el) {
    console.log("[BookSpace]", message);
    return;
  }

  el.textContent = message;
  el.classList.add("show");
  window.setTimeout(() => el.classList.remove("show"), 2800);
}

function openModal(id) {
  const modal = $(id);
  if (modal) modal.classList.add("open");
}

function closeModal(id) {
  const modal = $(id);
  if (modal) modal.classList.remove("open");
}

function safe(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function setButtonLoading(button, loading, loadingText = "Подождите...") {
  if (!button) return;

  if (loading) {
    button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.textContent = loadingText;
  } else {
    button.disabled = false;

    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
}

function explainAuthError(error) {
  const message = String(error?.message || "");

  if (/invalid login credentials/i.test(message)) {
    return "Неверный Email или пароль. Проверь адрес и пароль. Если только что зарегистрировался — сначала подтверди Email по письму.";
  }

  if (/email not confirmed/i.test(message)) {
    return "Email ещё не подтверждён. Открой письмо от Supabase и перейди по ссылке.";
  }

  if (/user already registered/i.test(message)) {
    return "Этот Email уже зарегистрирован. Переключись на вкладку «Войти».";
  }

  if (/password should be at least/i.test(message)) {
    return "Пароль слишком короткий. Используй минимум 6 символов.";
  }

  if (/rate limit/i.test(message)) {
    return "Слишком много попыток. Подожди немного и попробуй снова.";
  }

  return message || "Произошла неизвестная ошибка.";
}

function showAuthMessage(message) {
  const el = $("authMessage");
  if (el) el.textContent = message;
}

function setUserState(message) {
  const el = $("user-state");
  if (el) el.textContent = message;
}

// ======================================================
// AUTH UI
// ======================================================
function showAuth() {
  const screen = $("authScreen");
  if (screen) screen.style.display = "flex";
  setUserState("Вход не выполнен");
}

function hideAuth() {
  const screen = $("authScreen");
  if (screen) screen.style.display = "none";
}

function setAuthMode(mode) {
  if (mode !== "login" && mode !== "register") return;

  authMode = mode;

  $("loginTab")?.classList.toggle("active", mode === "login");
  $("registerTab")?.classList.toggle("active", mode === "register");

  const button = $("authSubmit");

  if (button) {
    button.textContent = mode === "login"
      ? "Войти"
      : "Зарегистрироваться";
  }

  showAuthMessage("");
}

async function handleAuth(event) {
  event.preventDefault();

  if (authBusy) return;

  const email = normalizeEmail($("authEmail")?.value);
  const password = $("authPassword")?.value || "";
  const button = $("authSubmit");

  if (!email || !password) {
    showAuthMessage("Заполни Email и пароль.");
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthMessage("Введи корректный Email.");
    return;
  }

  if (password.length < 6) {
    showAuthMessage("Пароль должен содержать минимум 6 символов.");
    return;
  }

  authBusy = true;
  setButtonLoading(button, true, "Подождите...");

  try {
    if (authMode === "register") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: SITE_URL
        }
      });

      if (error) throw error;

      if (data.session) {
        showAuthMessage("Аккаунт создан. Выполняется вход...");
      } else {
        showAuthMessage(
          "Аккаунт создан! Открой письмо на почте и подтверди Email. Затем вернись сюда и войди."
        );
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      showAuthMessage("");
    }
  } catch (error) {
    console.error("Authentication error:", error);
    showAuthMessage(explainAuthError(error));
  } finally {
    authBusy = false;
    setButtonLoading(button, false);

    if (button) {
      button.textContent = authMode === "login"
        ? "Войти"
        : "Зарегистрироваться";
    }
  }
}

async function requestPasswordReset() {
  const email = normalizeEmail($("authEmail")?.value);

  if (!email) {
    showAuthMessage("Сначала введи свой Email в поле выше.");
    $("authEmail")?.focus();
    return;
  }

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: SITE_URL
    });

    if (error) throw error;

    showAuthMessage(
      "Если для этого Email существует аккаунт, письмо для сброса пароля отправлено. Проверь входящие и папку «Спам»."
    );
  } catch (error) {
    console.error("Password reset error:", error);
    showAuthMessage(explainAuthError(error));
  }
}

async function finishPasswordRecovery() {
  // Supabase вернёт пользователя на SITE_URL с recovery-сессией.
  // После этого можно безопасно обновить пароль через updateUser.
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) return;

  const newPassword = window.prompt(
    "Введи новый пароль (минимум 6 символов):"
  );

  if (newPassword === null) return;

  if (newPassword.length < 6) {
    toast("Пароль должен содержать минимум 6 символов.");
    return;
  }

  try {
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword
    });

    if (updateError) throw updateError;

    toast("Пароль успешно изменён.");
  } catch (updateError) {
    console.error("Password update error:", updateError);
    toast(explainAuthError(updateError));
  }
}

async function logout() {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;

    currentUser = null;
    books = [];
    booksRequestVersion++;

    render();
    showAuth();
    toast("Ты вышел из аккаунта.");
  } catch (error) {
    console.error("Logout error:", error);
    toast("Не удалось выйти из аккаунта.");
  }
}

async function initAuth() {
  // Сначала подписываемся на изменения, затем читаем текущую сессию.
  // Асинхронную работу внутри callback запускаем через setTimeout,
  // чтобы не блокировать внутренний auth-lock Supabase.
  const { data: listenerData } = supabase.auth.onAuthStateChange(
    (event, session) => {
      window.setTimeout(async () => {
        const nextUser = session?.user || null;
        const previousUserId = currentUser?.id || null;

        currentUser = nextUser;

        if (nextUser) {
          hideAuth();
          setUserState(nextUser.email || "Аккаунт активен");

          if (
            previousUserId !== nextUser.id ||
            event === "SIGNED_IN" ||
            event === "TOKEN_REFRESHED" ||
            event === "USER_UPDATED"
          ) {
            await loadBooks();
          }
        } else {
          booksRequestVersion++;
          books = [];
          render();
          showAuth();
        }

        if (event === "PASSWORD_RECOVERY") {
          await finishPasswordRecovery();
        }
      }, 0);
    }
  );

  authSubscription = listenerData.subscription;

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;

    currentUser = data.session?.user || null;

    if (currentUser) {
      hideAuth();
      setUserState(currentUser.email || "Аккаунт активен");
      await loadBooks();
    } else {
      showAuth();
      render();
    }
  } catch (error) {
    console.error("Session initialization error:", error);
    currentUser = null;
    showAuth();
    toast("Не удалось проверить сессию. Попробуй обновить страницу.");
  }
}

// ======================================================
// BOOK FORM
// ======================================================
function resetForm() {
  ["titleInput", "authorInput", "pagesInput", "isbnInput"].forEach(id => {
    const element = $(id);
    if (element) element.value = "";
  });

  if ($("statusInput")) $("statusInput").value = "want";
  if ($("spineColor")) $("spineColor").value = "#7d3545";
  if ($("formMessage")) $("formMessage").textContent = "";

  coverFile = null;

  if (coverPreviewUrl) {
    URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = "";
  }

  if ($("coverPreview")) {
    $("coverPreview").innerHTML = "<span>ОБЛОЖКА</span>";
  }

  if ($("coverInput")) $("coverInput").value = "";
}

function showAdd() {
  if (!currentUser) {
    showAuth();
    toast("Сначала войди в аккаунт.");
    return;
  }

  resetForm();
  openModal("bookModal");
}

function setCover(file) {
  if (!file) return;

  if (!file.type || !file.type.startsWith("image/")) {
    toast("Выбери файл изображения.");
    return;
  }

  const maxSize = 5 * 1024 * 1024;

  if (file.size > maxSize) {
    toast("Максимальный размер обложки — 5 МБ.");
    if ($("coverInput")) $("coverInput").value = "";
    return;
  }

  coverFile = file;

  if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
  coverPreviewUrl = URL.createObjectURL(file);

  const preview = $("coverPreview");

  if (preview) {
    preview.innerHTML = "";

    const image = document.createElement("img");
    image.src = coverPreviewUrl;
    image.alt = "Предпросмотр обложки";

    preview.appendChild(image);
  }
}

// ======================================================
// DATABASE
// ======================================================
async function loadBooks() {
  const requestVersion = ++booksRequestVersion;

  if (!currentUser) {
    books = [];
    render();
    return;
  }

  const userId = currentUser.id;

  try {
    const { data, error } = await supabase
      .from("books")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    // Не применяем устаревший ответ, если пользователь уже сменился.
    if (
      requestVersion !== booksRequestVersion ||
      !currentUser ||
      currentUser.id !== userId
    ) {
      return;
    }

    books = Array.isArray(data) ? data : [];
    render();
  } catch (error) {
    console.error("Load books error:", error);
    toast("Не удалось загрузить книги. Проверь подключение и RLS.");
  }
}

async function uploadCover() {
  if (!coverFile) return "";

  if (!currentUser) {
    throw new Error("Сессия завершена. Войди в аккаунт снова.");
  }

  const extensionFromName =
    (coverFile.name.split(".").pop() || "").toLowerCase();

  const safeExtension = extensionFromName.replace(/[^a-z0-9]/g, "");
  const extension = safeExtension || "jpg";
  const path = `${currentUser.id}/${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, coverFile, {
      upsert: false,
      contentType: coverFile.type || "image/jpeg"
    });

  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

async function saveBook() {
  const title = $("titleInput")?.value.trim() || "";
  const message = $("formMessage");
  const button = $("saveBookBtn");

  if (!title) {
    if (message) message.textContent = "Введи название книги.";
    return;
  }

  if (!currentUser) {
    if (message) message.textContent = "Сначала войди в аккаунт.";
    showAuth();
    return;
  }

  const pagesValue = Number($("pagesInput")?.value);

  const pages = Number.isFinite(pagesValue) && pagesValue > 0
    ? Math.floor(pagesValue)
    : null;

  const status = $("statusInput")?.value || "want";

  if (!Object.hasOwn(statusNames, status)) {
    if (message) message.textContent = "Выбран неизвестный статус книги.";
    return;
  }

  setButtonLoading(button, true, "Сохраняем...");

  if (message) message.textContent = "";

  let uploadedCoverUrl = "";

  try {
    uploadedCoverUrl = await uploadCover();

    const payload = {
      user_id: currentUser.id,
      title,
      author: $("authorInput")?.value.trim() || "",
      pages,
      current_page: status === "read" && pages ? pages : 0,
      status,
      spine_color: $("spineColor")?.value || "#7d3545",
      cover_url: uploadedCoverUrl,
      isbn: $("isbnInput")?.value.trim() || ""
    };

    const { error } = await supabase.from("books").insert(payload);
    if (error) throw error;

    closeModal("bookModal");
    resetForm();

    await loadBooks();
    toast("Книга добавлена на твою полку 📚");
  } catch (error) {
    console.error("Save book error:", error);

    // Если файл обложки загрузился, а строка книги — нет,
    // удаляем загруженный файл, чтобы не оставлять мусор в Storage.
    if (uploadedCoverUrl) {
      await deleteCoverByPublicUrl(uploadedCoverUrl).catch(console.warn);
    }

    if (message) {
      message.textContent = error.message || "Не удалось сохранить книгу.";
    }
  } finally {
    setButtonLoading(button, false);

    if (button) {
      button.textContent = "Добавить на полку";
    }
  }
}

async function deleteCoverByPublicUrl(publicUrl) {
  if (!publicUrl) return;

  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const index = publicUrl.indexOf(marker);

  if (index === -1) return;

  const objectPath = decodeURIComponent(
    publicUrl.slice(index + marker.length)
  );

  if (!objectPath) return;

  const { error } = await supabase.storage.from(BUCKET).remove([objectPath]);
  if (error) throw error;
}

// ======================================================
// BOOK DISPLAY
// ======================================================
function bookCover(book, cls = "book-cover") {
  if (book.cover_url) {
    return `<div class="${safe(cls)}">
      <img src="${safe(book.cover_url)}" alt="${safe(book.title)}" loading="lazy">
    </div>`;
  }

  return `<div class="${safe(cls)}"
    style="background:${safe(book.spine_color || "#7d3545")}">
    ${safe(book.title)}
  </div>`;
}

// ======================================================
// SHELF DESIGN
// ======================================================
function installShelfStyles() {
  if (document.getElementById("bookspaceShelfStyles")) return;

  const style = document.createElement("style");
  style.id = "bookspaceShelfStyles";

  style.textContent = `
    .bs-library-section {
      margin: 28px 0 38px;
      padding: 0 0 8px;
    }

    .bs-section-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
      color: var(--text, #eee8df);
      font-size: 15px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .bs-book-count {
      color: var(--muted, #a69a8b);
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0;
      text-transform: none;
    }

    .bs-shelf-room {
      position: relative;
      min-height: 190px;
      padding: 24px 22px 0;
      overflow: hidden;
      border-radius: 14px 14px 5px 5px;
      background: linear-gradient(
        180deg,
        rgba(28,25,23,.22),
        rgba(10,9,8,.12)
      );
      border: 1px solid rgba(190,155,112,.12);
    }

    .bs-shelf-decorations {
      position: absolute;
      inset: 8px 15px auto;
      height: 48px;
      pointer-events: none;
    }

    .bs-decoration {
      position: absolute;
      z-index: 1;
      font-size: 27px;
      line-height: 1;
      filter: drop-shadow(0 4px 5px rgba(0,0,0,.35));
      opacity: .9;
    }

    .bs-plant {
      left: 3%;
      top: 3px;
    }

    .bs-lamp {
      right: 5%;
      top: 2px;
    }

    .bs-clock {
      left: 4%;
      top: 1px;
    }

    .bs-frame {
      right: 5%;
      top: 0;
    }

    .bs-candle {
      right: 16%;
      top: 8px;
      font-size: 23px;
    }

    .bs-books-row {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: flex-end;
      gap: 5px;
      min-height: 142px;
      padding: 8px 10px 0;
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: thin;
      scrollbar-color: rgba(160,119,77,.55) transparent;
    }

    .bs-book {
      flex: 0 0 auto;
      width: var(--book-width, 30px);
      height: var(--book-height, 120px);
      cursor: pointer;
      transform-origin: bottom center;
      transition: transform .2s ease, filter .2s ease;
    }

    .bs-book:hover {
      transform: translateY(-9px) rotate(-2deg);
      filter: brightness(1.18);
    }

    .bs-book-spine {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      padding: 9px 4px;
      overflow: hidden;
      border: 1px solid rgba(255,255,255,.16);
      border-radius: 4px 4px 1px 1px;

      background:
        linear-gradient(
          90deg,
          rgba(0,0,0,.35),
          transparent 25%,
          rgba(255,255,255,.12) 50%,
          transparent 78%,
          rgba(0,0,0,.22)
        ),
        var(--book-color, #754b3b);

      box-shadow:
        inset 2px 0 rgba(255,255,255,.08),
        3px 3px 7px rgba(0,0,0,.25);
    }

    .bs-book-spine span {
      max-height: 100%;
      overflow: hidden;
      color: rgba(255,245,225,.94);
      font-family: Georgia, serif;
      font-size: 10px;
      line-height: 1.25;
      text-align: center;
      writing-mode: vertical-rl;
      text-overflow: ellipsis;
    }

    .bs-wood-shelf {
      position: relative;
      z-index: 3;
      height: 15px;
      margin: 0 -22px;
      background: linear-gradient(
        180deg,
        #8b6040,
        #593a29 48%,
        #38251d
      );
      border-top: 2px solid rgba(219,174,123,.5);
      box-shadow: 0 7px 12px rgba(0,0,0,.35);
    }

    .bs-shelf-front {
      height: 5px;
      background: linear-gradient(
        90deg,
        rgba(255,255,255,.12),
        transparent 35%,
        rgba(0,0,0,.18)
      );
    }

    @media (max-width: 600px) {
      .bs-shelf-room {
        padding-right: 12px;
        padding-left: 12px;
      }

      .bs-wood-shelf {
        margin-right: -12px;
        margin-left: -12px;
      }

      .bs-books-row {
        gap: 4px;
        padding-right: 5px;
        padding-left: 5px;
      }

      .bs-decoration {
        font-size: 23px;
      }
    }
  `;

  document.head.appendChild(style);
}

function renderShelf(status, title) {
  const items = books.filter(book => book.status === status);

  if (!items.length) return "";

  const decorations = {
    want: `
      <div class="bs-decoration bs-plant">🌿</div>
      <div class="bs-decoration bs-lamp">🏮</div>
    `,

    reading: `
      <div class="bs-decoration bs-clock">🕰️</div>
      <div class="bs-decoration bs-plant">🪴</div>
    `,

    read: `
      <div class="bs-decoration bs-frame">🖼️</div>
      <div class="bs-decoration bs-candle">🕯️</div>
    `
  };

  return `
    <section class="bs-library-section">
      <div class="bs-section-heading">
        <span>${safe(title)}</span>
        <span class="bs-book-count">${items.length} книг</span>
      </div>

      <div class="bs-shelf-room">
        <div class="bs-shelf-decorations">
          ${decorations[status] || ""}
        </div>

        <div class="bs-books-row">
          ${items.map((book, index) => `
            <div
              class="bs-book"
              data-book="${safe(book.id)}"
              title="${safe(book.title)}"
              style="
                --book-color: ${safe(book.spine_color || "#754b3b")};
                --book-height: ${105 + (index % 4) * 13}px;
                --book-width: ${25 + (index % 3) * 5}px;
              "
            >
              <div class="bs-book-spine">
                <span>${safe(book.title)}</span>
              </div>
            </div>
          `).join("")}
        </div>

        <div class="bs-wood-shelf">
          <div class="bs-shelf-front"></div>
        </div>
      </div>
    </section>
  `;
}

// ======================================================
// MAIN RENDER
// ======================================================
function render() {
  if ($("totalCount")) $("totalCount").textContent = books.length;

  if ($("wantCount")) {
    $("wantCount").textContent =
      books.filter(book => book.status === "want").length;
  }

  if ($("readingCount")) {
    $("readingCount").textContent =
      books.filter(book => book.status === "reading").length;
  }

  if ($("readCount")) {
    $("readCount").textContent =
      books.filter(book => book.status === "read").length;
  }

  const shelf =
    renderShelf("want", "Хочу прочитать") +
    renderShelf("reading", "Читаю") +
    renderShelf("read", "Прочитано");

  const shelves = $("shelves");

  if (shelves) {
    shelves.innerHTML = shelf || `
      <div class="empty-state">
        <div class="empty-icon">▤</div>
        <h3>Твоя полка пока пуста</h3>
        <p>Добавь первую книгу — и она появится здесь.</p>
        <button class="add-btn" id="emptyAddBtn2">
          ＋ Добавить первую книгу
        </button>
      </div>
    `;

    $("emptyAddBtn2")?.addEventListener("click", showAdd);
  }

  renderAll();
  renderStats();
}

function renderAll() {
  const container = $("allBooks");
  if (!container) return;

  const query = $("searchInput")?.value.trim().toLowerCase() || "";

  const filtered = books.filter(book =>
    (activeFilter === "all" || book.status === activeFilter) &&
    `${book.title || ""} ${book.author || ""}`.toLowerCase().includes(query)
  );

  container.innerHTML = filtered.length
    ? filtered.map(book => `
      <article class="book-card" data-book="${safe(book.id)}">
        ${bookCover(book)}
        <h3>${safe(book.title)}</h3>
        <p>${safe(book.author || "Автор не указан")}</p>
        <span class="status-pill">
          ${safe(statusNames[book.status] || "Неизвестно")}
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
  const container = $("statsDetails");
  if (!container) return;

  const total = books.length;
  const read = books.filter(book => book.status === "read").length;

  const pages = books.reduce(
    (sum, book) => sum + (Number(book.current_page) || 0),
    0
  );

  container.innerHTML = `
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

// ======================================================
// BOOK DETAILS
// ======================================================
function showDetail(id) {
  const book = books.find(item => String(item.id) === String(id));
  if (!book) return;

  const detail = $("detailContent");
  if (!detail) return;

  detail.innerHTML = `
    <div class="detail-layout">
      ${bookCover(book, "detail-cover")}

      <div class="detail-info">
        <div class="eyebrow">КНИГА ИЗ ТВОЕЙ БИБЛИОТЕКИ</div>

        <h2>${safe(book.title)}</h2>
        <p>${safe(book.author || "Автор не указан")}</p>

        <p>
          ${book.pages
            ? `${Number(book.pages)} страниц`
            : "Количество страниц не указано"}
        </p>

        <label for="detailStatus">Статус чтения</label>

        <select id="detailStatus">
          <option value="want" ${book.status === "want" ? "selected" : ""}>
            Хочу прочитать
          </option>

          <option value="reading" ${book.status === "reading" ? "selected" : ""}>
            Читаю
          </option>

          <option value="read" ${book.status === "read" ? "selected" : ""}>
            Прочитано
          </option>
        </select>

        <label for="detailPage">Текущая страница</label>

        <input
          id="detailPage"
          type="number"
          min="0"
          max="${Number(book.pages) || 999999}"
          value="${Number(book.current_page) || 0}"
          style="width:100%;padding:9px;border:1px solid #e7e0d5;border-radius:6px"
        >
      </div>
    </div>

    <div class="detail-buttons">
      <button class="add-btn" id="updateBook">
        Сохранить изменения
      </button>

      <button class="danger-btn" id="deleteBook">
        Удалить книгу
      </button>
    </div>
  `;

  openModal("detailModal");

  $("updateBook")?.addEventListener("click", () => updateBook(book.id));
  $("deleteBook")?.addEventListener("click", () => deleteBook(book.id));
}

async function updateBook(id) {
  if (!currentUser) return;

  const book = books.find(item => String(item.id) === String(id));
  if (!book) return;

  const status = $("detailStatus")?.value;

  if (!Object.hasOwn(statusNames, status)) {
    toast("Выбран неизвестный статус.");
    return;
  }

  const rawPage = Number($("detailPage")?.value);

  let currentPage = Number.isFinite(rawPage)
    ? Math.floor(rawPage)
    : 0;

  currentPage = Math.max(0, currentPage);

  if (book.pages) {
    currentPage = Math.min(currentPage, Number(book.pages));
  }

  if (status === "read" && book.pages) {
    currentPage = Number(book.pages);
  }

  try {
    const { error } = await supabase
      .from("books")
      .update({
        status,
        current_page: currentPage
      })
      .eq("id", id)
      .eq("user_id", currentUser.id);

    if (error) throw error;

    closeModal("detailModal");
    await loadBooks();
    toast("Изменения сохранены.");
  } catch (error) {
    console.error("Update book error:", error);
    toast("Не удалось обновить книгу.");
  }
}

async function deleteBook(id) {
  if (!currentUser) return;

  if (!window.confirm("Удалить эту книгу из библиотеки?")) return;

  const book = books.find(item => String(item.id) === String(id));
  if (!book) return;

  try {
    const { error } = await supabase
      .from("books")
      .delete()
      .eq("id", id)
      .eq("user_id", currentUser.id);

    if (error) throw error;

    closeModal("detailModal");
    await loadBooks();

    // Удаление обложки — дополнительная операция.
    // Если она не получится, сама запись книги уже удалена.
    if (book.cover_url) {
      try {
        await deleteCoverByPublicUrl(book.cover_url);
      } catch (storageError) {
        console.warn("Cover cleanup failed:", storageError);
      }
    }

    toast("Книга удалена.");
  } catch (error) {
    console.error("Delete book error:", error);
    toast("Не удалось удалить книгу.");
  }
}

// ======================================================
// ISBN LOOKUP
// ======================================================
async function lookupISBN(value) {
  const isbn = String(value || "").replace(/[^0-9Xx]/g, "");

  if (!isbn) {
    toast("Введи ISBN книги.");
    return;
  }

  const message = $("formMessage");

  if (message) {
    message.textContent = "Ищем информацию о книге...";
  }

  try {
    const response = await fetch(
      `https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbn)}`
    );

    if (!response.ok) {
      throw new Error(`Open Library: HTTP ${response.status}`);
    }

    const data = await response.json();
    const book = data.docs?.[0];

    if (!book) {
      if (message) {
        message.textContent = "Книга не найдена. Заполни данные вручную.";
      }
      return;
    }

    $("titleInput").value = book.title || "";
    $("authorInput").value = book.author_name?.[0] || "";
    $("pagesInput").value = book.number_of_pages_median || "";
    $("isbnInput").value = isbn;

    if (coverPreviewUrl) {
      URL.revokeObjectURL(coverPreviewUrl);
      coverPreviewUrl = "";
    }

    coverFile = null;

    if (book.cover_i) {
      const imageUrl =
        `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg`;

      const preview = $("coverPreview");

      if (preview) {
        preview.innerHTML = "";

        const image = document.createElement("img");
        image.src = imageUrl;
        image.alt = "Обложка книги";

        preview.appendChild(image);
      }

      // Если Open Library не разрешит CORS, обложка останется
      // только в предпросмотре. Это не мешает сохранить книгу без неё.
      try {
        const imageResponse = await fetch(imageUrl, { mode: "cors" });

        if (!imageResponse.ok) {
          throw new Error("Обложка недоступна");
        }

        const blob = await imageResponse.blob();

        if (!blob.type.startsWith("image/")) {
          throw new Error("Ответ не является изображением");
        }

        coverFile = new File(
          [blob],
          `openlibrary-${book.cover_i}.jpg`,
          { type: blob.type || "image/jpeg" }
        );

        coverPreviewUrl = URL.createObjectURL(coverFile);

        if (preview) {
          preview.innerHTML = "";

          const localImage = document.createElement("img");
          localImage.src = coverPreviewUrl;
          localImage.alt = "Предпросмотр обложки";

          preview.appendChild(localImage);
        }
      } catch (coverError) {
        console.warn("Не удалось загрузить обложку в Storage:", coverError);
        coverFile = null;
      }
    }

    if (message) {
      message.textContent =
        "Информация найдена. Проверь данные и добавь книгу.";
    }
  } catch (error) {
    console.error("ISBN lookup error:", error);

    if (message) {
      message.textContent =
        "Не удалось выполнить поиск. Проверь интернет и попробуй ещё раз.";
    }
  }
}

// ======================================================
// ISBN BARCODE SCANNER
// ======================================================
async function startScanner() {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast("Браузер не поддерживает доступ к камере. Введи ISBN вручную.");
    return;
  }

  if (!("BarcodeDetector" in window)) {
    toast("В этом браузере нет встроенного сканера. Введи ISBN вручную.");
    return;
  }

  if (scannerStream) stopScanner();

  try {
    const supported = await BarcodeDetector.getSupportedFormats();

    const formats = ["ean_13", "ean_8", "upc_a", "upc_e"]
      .filter(format => supported.includes(format));

    if (!formats.length) {
      toast("Этот браузер не поддерживает форматы книжных штрихкодов.");
      return;
    }

    scannerStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });

    const video = $("cameraVideo");

    video.srcObject = scannerStream;
    await video.play();

    openModal("scannerModal");

    if ($("scannerStatus")) {
      $("scannerStatus").textContent = "Наведите камеру на штрихкод...";
    }

    const detector = new BarcodeDetector({ formats });
    scanLoop = true;

    const tick = async () => {
      if (!scanLoop || !scannerStream) return;

      try {
        if (video.readyState >= 2) {
          const codes = await detector.detect(video);

          if (codes.length > 0) {
            const code = codes[0].rawValue;

            stopScanner();

            $("isbnInput").value = code;
            await lookupISBN(code);
            openModal("bookModal");

            return;
          }
        }
      } catch (error) {
        console.warn("Barcode scan error:", error);
      }

      if (scanLoop) {
        window.setTimeout(tick, 400);
      }
    };

    tick();
  } catch (error) {
    console.error("Camera error:", error);
    stopScanner();

    toast(
      "Не удалось открыть камеру. Проверь разрешение сайта на использование камеры."
    );
  }
}

function stopScanner() {
  scanLoop = false;

  if (scannerStream) {
    scannerStream.getTracks().forEach(track => track.stop());
    scannerStream = null;
  }

  const video = $("cameraVideo");

  if (video) {
    video.pause();
    video.srcObject = null;
  }

  closeModal("scannerModal");
}

// ======================================================
// NAVIGATION
// ======================================================
function switchView(name) {
  const target = $(`${name}View`);

  if (!target) {
    console.warn(`View "${name}View" not found.`);
    return;
  }

  document.querySelectorAll(".view").forEach(view => {
    view.classList.remove("active");
  });

  target.classList.add("active");

  document.querySelectorAll(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.view === name);
  });
}

// ======================================================
// EVENT LISTENERS
// ======================================================
function bindEvents() {
  $("authForm")?.addEventListener("submit", handleAuth);

  $("loginTab")?.addEventListener("click", () => {
    setAuthMode("login");
  });

  $("registerTab")?.addEventListener("click", () => {
    setAuthMode("register");
  });

  // Кнопка восстановления пароля добавляется в существующий auth-блок,
  // поэтому менять HTML вручную для неё не обязательно.
  const forgotButton = document.createElement("button");

  forgotButton.type = "button";
  forgotButton.id = "forgotPasswordBtn";
  forgotButton.className = "forgot-password-btn";
  forgotButton.textContent = "Забыли пароль?";

  forgotButton.addEventListener("click", requestPasswordReset);

  $("authForm")?.appendChild(forgotButton);

  $("logoutBtn")?.addEventListener("click", logout);

  document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => {
      const modalId = button.dataset.close;

      closeModal(modalId);

      if (modalId === "scannerModal") {
        stopScanner();
      }
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach(modal => {
    modal.addEventListener("click", event => {
      if (event.target === modal) {
        closeModal(modal.id);

        if (modal.id === "scannerModal") {
          stopScanner();
        }
      }
    });
  });

  document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
      switchView(button.dataset.view);
    });
  });

  $("addTopBtn")?.addEventListener("click", showAdd);
  $("emptyAddBtn")?.addEventListener("click", showAdd);

  $("scanTopBtn")?.addEventListener("click", () => {
    showAdd();

    if (currentUser) {
      startScanner();
    }
  });

  $("saveBookBtn")?.addEventListener("click", saveBook);

  $("coverInput")?.addEventListener("change", event => {
    setCover(event.target.files?.[0]);
  });

  $("openScanner")?.addEventListener("click", startScanner);
  $("stopScanner")?.addEventListener("click", stopScanner);

  $("lookupIsbn")?.addEventListener("click", () => {
    lookupISBN($("isbnInput")?.value);
  });

  $("isbnInput")?.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      lookupISBN(event.target.value);
    }
  });

  $("searchInput")?.addEventListener("input", () => {
    renderAll();

    if (!$("allView")?.classList.contains("active")) {
      switchView("all");
    }
  });

  document.querySelectorAll(".filter-chip").forEach(button => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter || "all";

      document.querySelectorAll(".filter-chip").forEach(chip => {
        chip.classList.toggle("active", chip === button);
      });

      renderAll();
    });
  });

  $("viewAllBtn")?.addEventListener("click", () => {
    switchView("all");
  });

  // Делегирование клика работает и для карточек, созданных после render().
  document.addEventListener("click", event => {
    const item = event.target.closest("[data-book]");

    if (item) {
      showDetail(item.dataset.book);
    }
  });

  // Останавливаем камеру при закрытии вкладки.
  window.addEventListener("pagehide", stopScanner);
}

// ======================================================
// START
// ======================================================
async function init() {
  try {
    if (!SUPABASE_KEY || SUPABASE_KEY.includes("sb_publishable_iwhRSfjW31r--gVrWOmclQ_gOkJmm0U")) {
      showAuth();
      showAuthMessage(
        "Сначала вставь Publishable key Supabase в script.js."
      );

      console.error("BookSpace: Supabase Publishable key is not configured.");
      return;
    }

    bindEvents();
    installShelfStyles();
    render();
    setAuthMode("login");

    await initAuth();
  } catch (error) {
    console.error("BookSpace initialization error:", error);
    toast("Не удалось запустить сайт. Открой консоль браузера (F12).");
  }
}

init();
