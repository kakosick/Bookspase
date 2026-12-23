import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/* 1. ВСТАВЬ СЮДА ДАННЫЕ ИЗ SUPABASE: Project Settings -> API */
const SUPABASE_URL = "https://hzijbnssxuyxkxtvwvrm.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_iwhRSfjW31r--gVrWOmclQ_gOkJmm0U";
const BUCKET = "book-covers";

const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("ВСТАВЬТЕ");
const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
let currentUser = null;
let books = [];
let activeFilter = "all";
let coverFile = null;
let coverPreviewUrl = "";
let scannerStream = null;
let scanLoop = false;
const $ = id => document.getElementById(id);
const statusNames = {want:"Хочу прочитать",reading:"Читаю",read:"Прочитано"};

function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function openModal(id){$(id).classList.add("open")}
function closeModal(id){$(id).classList.remove("open")}
function safe(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function resetForm(){
  ["titleInput","authorInput","pagesInput","isbnInput"].forEach(id=>$(id).value="");
  $("statusInput").value="want";$("spineColor").value="#7d3545";$("formMessage").textContent="";
  coverFile=null;coverPreviewUrl="";$("coverPreview").innerHTML="<span>ОБЛОЖКА</span>";$("coverInput").value="";
}
function showAdd(){resetForm();openModal("bookModal")}
function setCover(file){
  coverFile=file||null;
  if(!file)return;
  if(coverPreviewUrl)URL.revokeObjectURL(coverPreviewUrl);
  coverPreviewUrl=URL.createObjectURL(file);
  $("coverPreview").innerHTML=`<img src="${coverPreviewUrl}" alt="Предпросмотр обложки">`;
}
async function ensureAuth(){
  if(!supabase){$("user-state").textContent="Нужна настройка Supabase";return false}
  const {data:{session}}=await supabase.auth.getSession();
  if(session){currentUser=session.user}
  else{
    const {data,error}=await supabase.auth.signInAnonymously();
    if(error){console.error(error);$("user-state").textContent="Ошибка входа";toast("Не удалось войти в Supabase");return false}
    currentUser=data.user;
  }
  $("user-state").textContent="Синхронизация включена";
  return true;
}
async function loadBooks(){
  if(!supabase||!currentUser){books=[];render();return}
  const {data,error}=await supabase.from("books").select("*").order("created_at",{ascending:true});
  if(error){console.error(error);toast("Не удалось загрузить книги. Проверь SQL и RLS.");return}
  books=data||[];render();
}
async function uploadCover(){
  if(!coverFile)return "";
  const ext=(coverFile.name.split(".").pop()||"jpg").toLowerCase().replace(/[^a-z0-9]/g,"")||"jpg";
  const path=`${currentUser.id}/${crypto.randomUUID()}.${ext}`;
  const {error}=await supabase.storage.from(BUCKET).upload(path,coverFile,{upsert:false,contentType:coverFile.type||"image/jpeg"});
  if(error)throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
async function saveBook(){
  const title=$("titleInput").value.trim();
  if(!title){$("formMessage").textContent="Введи название книги.";return}
  if(!supabase||!currentUser){$("formMessage").textContent="Сначала настрой Supabase в script.js.";return}
  const btn=$("saveBookBtn");btn.disabled=true;btn.textContent="Сохраняем...";
  try{
    const cover_url=await uploadCover();
    const payload={user_id:currentUser.id,title,author:$("authorInput").value.trim(),pages:Number($("pagesInput").value)||null,current_page:$("statusInput").value==="read"?(Number($("pagesInput").value)||0):0,status:$("statusInput").value,spine_color:$("spineColor").value,cover_url,isbn:$("isbnInput").value.trim()};
    const {error}=await supabase.from("books").insert(payload);
    if(error)throw error;
    closeModal("bookModal");await loadBooks();toast("Книга добавлена на твою полку 📚");
  }catch(e){console.error(e);$("formMessage").textContent=e.message||"Ошибка сохранения"}
  finally{btn.disabled=false;btn.textContent="Добавить на полку"}
}
function bookCover(book,cls="book-cover"){
  if(book.cover_url)return `<div class="${cls}"><img src="${safe(book.cover_url)}" alt="${safe(book.title)}"></div>`;
  return `<div class="${cls}" style="background:${safe(book.spine_color||"#7d3545")}">${safe(book.title)}</div>`;
}
function renderShelf(status,title){
  const items=books.filter(b=>b.status===status);
  if(!items.length)return "";
  return `<div class="shelf-group"><div class="shelf-title">${title.toUpperCase()} · ${items.length}</div><div class="shelf-books">${items.map(b=>`<div class="spine" title="${safe(b.title)}" style="background:${safe(b.spine_color||"#7d3545")}" data-book="${b.id}"><span>${safe(b.title)}</span></div>`).join("")}</div></div>`;
}
function render(){
  $("totalCount").textContent=books.length;
  $("wantCount").textContent=books.filter(b=>b.status==="want").length;
  $("readingCount").textContent=books.filter(b=>b.status==="reading").length;
  $("readCount").textContent=books.filter(b=>b.status==="read").length;
  const shelf=renderShelf("want","Хочу прочитать")+renderShelf("reading","Читаю")+renderShelf("read","Прочитано");
  $("shelves").innerHTML=shelf||`<div class="empty-state"><div class="empty-icon">▤</div><h3>Твоя полка пока пуста</h3><p>Добавь первую книгу — и она появится здесь.</p><button class="add-btn" id="emptyAddBtn2">＋ Добавить первую книгу</button></div>`;
  if($("emptyAddBtn2"))$("emptyAddBtn2").onclick=showAdd;
  renderAll();renderStats();
}
function renderAll(){
  const q=$("searchInput").value.trim().toLowerCase();
  const filtered=books.filter(b=>(activeFilter==="all"||b.status===activeFilter)&&`${b.title} ${b.author||""}`.toLowerCase().includes(q));
  $("allBooks").innerHTML=filtered.length?filtered.map(b=>`<article class="book-card" data-book="${b.id}">${bookCover(b)}<h3>${safe(b.title)}</h3><p>${safe(b.author||"Автор не указан")}</p><span class="status-pill">${statusNames[b.status]}</span></article>`).join(""):`<div class="empty-state"><h3>Книги не найдены</h3><p>Попробуй изменить поиск или добавь новую книгу.</p></div>`;
}
function renderStats(){
  const total=books.length,read=books.filter(b=>b.status==="read").length,pages=books.reduce((n,b)=>n+(Number(b.current_page)||0),0);
  $("statsDetails").innerHTML=`<div class="stat-card"><span>ВСЕГО КНИГ</span><strong>${total}</strong><small>в личной библиотеке</small></div><div class="stat-card"><span>ПРОЧИТАНО</span><strong>${read}</strong><small>завершённых книг</small></div><div class="stat-card"><span>ПРОЧИТАННЫЕ СТРАНИЦЫ</span><strong>${pages}</strong><small>по заполненному прогрессу</small></div>`;
}
function showDetail(id){
  const b=books.find(x=>x.id===id);if(!b)return;
  $("detailContent").innerHTML=`<div class="detail-layout">${bookCover(b,"detail-cover")}<div class="detail-info"><div class="eyebrow">КНИГА ИЗ ТВОЕЙ БИБЛИОТЕКИ</div><h2>${safe(b.title)}</h2><p>${safe(b.author||"Автор не указан")}</p><p>${b.pages?`${b.pages} страниц`:"Количество страниц не указано"}</p><label>Статус чтения</label><select id="detailStatus"><option value="want" ${b.status==="want"?"selected":""}>Хочу прочитать</option><option value="reading" ${b.status==="reading"?"selected":""}>Читаю</option><option value="read" ${b.status==="read"?"selected":""}>Прочитано</option></select><label>Текущая страница</label><input id="detailPage" type="number" min="0" max="${b.pages||99999}" value="${b.current_page||0}" style="width:100%;padding:9px;border:1px solid #e7e0d5;border-radius:6px"></div></div><div class="detail-buttons"><button class="add-btn" id="updateBook">Сохранить изменения</button><button class="danger-btn" id="deleteBook">Удалить книгу</button></div>`;
  openModal("detailModal");
  $("updateBook").onclick=()=>updateBook(b.id);
  $("deleteBook").onclick=()=>deleteBook(b.id);
}
async function updateBook(id){
  const b=books.find(x=>x.id===id);if(!b)return;
  const status=$("detailStatus").value;let current_page=Number($("detailPage").value)||0;
  if(status==="read"&&b.pages)current_page=b.pages;
  const {error}=await supabase.from("books").update({status,current_page}).eq("id",id);
  if(error){toast("Не удалось обновить книгу");console.error(error);return}
  closeModal("detailModal");await loadBooks();toast("Изменения сохранены");
}
async function deleteBook(id){
  if(!confirm("Удалить эту книгу из библиотеки?"))return;
  const {error}=await supabase.from("books").delete().eq("id",id);
  if(error){toast("Не удалось удалить книгу");return}
  closeModal("detailModal");await loadBooks();toast("Книга удалена");
}
async function lookupISBN(isbn){
  isbn=isbn.replace(/[^0-9Xx]/g,"");
  if(!isbn){toast("Введи ISBN книги");return}
  $("formMessage").textContent="Ищем информацию о книге...";
  try{
    const response=await fetch(`https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbn)}`);
    const data=await response.json();const book=data.docs?.[0];
    if(!book){$("formMessage").textContent="Книга не найдена. Заполни данные вручную.";return}
    $("titleInput").value=book.title||"";
    $("authorInput").value=book.author_name?.[0]||"";
    $("pagesInput").value=book.number_of_pages_median||"";
    $("isbnInput").value=isbn;
    const key=book.cover_i;
    if(key){
      const imageUrl=`https://covers.openlibrary.org/b/id/${key}-L.jpg`;
      $("coverPreview").innerHTML=`<img src="${imageUrl}" alt="Обложка">`;
      // Загружаем найденную обложку как File, чтобы положить в своё хранилище Supabase.
      try{const blob=await (await fetch(imageUrl)).blob();coverFile=new File([blob],"openlibrary-cover.jpg",{type:blob.type||"image/jpeg"})}catch(e){console.warn("Не удалось скачать обложку",e)}
    }
    $("formMessage").textContent="Информация найдена. Проверь её и добавь книгу.";
  }catch(e){console.error(e);$("formMessage").textContent="Не удалось выполнить поиск. Проверь интернет."}
}
async function startScanner(){
  if(!("BarcodeDetector" in window)){toast("Сканер штрихкодов не поддерживается этим браузером. Введи ISBN вручную.");return}
  try{
    scannerStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});
    $("cameraVideo").srcObject=scannerStream;openModal("scannerModal");$("scannerStatus").textContent="Наведите камеру на штрихкод...";
    const detector=new BarcodeDetector({formats:["ean_13","ean_8","upc_a","upc_e"]});scanLoop=true;
    const tick=async()=>{
      if(!scanLoop)return;
      try{
        if($("cameraVideo").readyState>=2){
          const codes=await detector.detect($("cameraVideo"));
          if(codes.length){
            const code=codes[0].rawValue;stopScanner();$("isbnInput").value=code;await lookupISBN(code);openModal("bookModal");return;
          }
        }
      }catch(e){console.warn(e)}
      if(scanLoop)setTimeout(tick,450);
    };tick();
  }catch(e){console.error(e);toast("Не удалось открыть камеру. Проверь разрешение браузера.")}
}
function stopScanner(){scanLoop=false;if(scannerStream){scannerStream.getTracks().forEach(t=>t.stop());scannerStream=null} $("cameraVideo").srcObject=null;closeModal("scannerModal")}
function switchView(name){
  document.querySelectorAll(".view").forEach(v=>v.classList.remove("active"));
  $(`${name}View`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
}
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>closeModal(b.dataset.close)));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m){closeModal(m.id);if(m.id==="scannerModal")stopScanner()}}));
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>switchView(b.dataset.view)));
$("addTopBtn").onclick=showAdd;$("emptyAddBtn").onclick=showAdd;$("scanTopBtn").onclick=()=>{showAdd();startScanner()};
$("saveBookBtn").onclick=saveBook;$("coverInput").onchange=e=>setCover(e.target.files[0]);
$("openScanner").onclick=startScanner;$("stopScanner").onclick=stopScanner;
$("lookupIsbn").onclick=()=>lookupISBN($("isbnInput").value);
$("isbnInput").addEventListener("keydown",e=>{if(e.key==="Enter")lookupISBN(e.target.value)});
$("searchInput").addEventListener("input",()=>{renderAll();if(!$("allView").classList.contains("active"))switchView("all")});
document.querySelectorAll(".filter-chip").forEach(b=>b.onclick=()=>{activeFilter=b.dataset.filter;document.querySelectorAll(".filter-chip").forEach(x=>x.classList.toggle("active",x===b));renderAll()});
$("viewAllBtn").onclick=()=>switchView("all");
document.addEventListener("click",e=>{const item=e.target.closest("[data-book]");if(item)showDetail(item.dataset.book)});
async function init(){
  if(!configured){$("user-state").textContent="Добавь ключи Supabase";render();return}
  const ok=await ensureAuth();if(ok)await loadBooks();
}
init();
