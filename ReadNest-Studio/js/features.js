/* =========================================================
   ReadNest — features.js
   Tính năng mở rộng đợt 2: ảnh bìa, mục tiêu đọc, gợi ý sách,
   bộ sưu tập, thống kê nâng cao, nhật ký, sao lưu JSON.
   Nạp sau app.js nên dùng được books, form, refresh(), toast()…
   ========================================================= */

const COLLECTIONS_KEY = "readnest.collections";
const GOAL_KEY = "readnest.goal";
const COVER_WIDTH = 400;                         // ảnh tải lên được thu về rộng tối đa 400px
const MAX_FILE_SIZE = 10 * 1024 * 1024;          // 10 MB
const DEFAULT_GOAL = 12;

let collections = [];                            // [{ id, name, bookIds: [] }]
let goalTarget = DEFAULT_GOAL;
let editingCollectionId = null;
let coverRequestId = 0;

const byId = (id) => document.getElementById(id);

function readStorage(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;                                 // JSON hỏng → coi như chưa lưu
  }
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function formatDate(value) {
  return value ? value.split("-").reverse().join("/") : "—";
}

/* ---------- 1. Ảnh bìa: chọn từ máy hoặc lấy từ Open Library ---------- */
function setCover(source) {
  form.elements.cover.value = source;
  byId("cover-preview").innerHTML = source
    ? `<img src="${escapeHTML(source)}" alt="Ảnh bìa đang chọn">`
    : `${icon("image")}<span>Chưa có ảnh</span>`;
  byId("cover-remove").disabled = source === "";
  byId("cover-options").innerHTML = "";
}

// Vẽ lại ảnh lên canvas với kích thước nhỏ hơn: ảnh 5 MB còn khoảng 30–60 KB
async function resizeImage(file, maxWidth) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";                    // nền trắng cho ảnh PNG trong suốt
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

async function chooseCoverFile(event) {
  const file = event.target.files[0];
  event.target.value = "";                       // để chọn lại đúng file đó vẫn có sự kiện change
  if (!file) return;
  const status = byId("cover-status");
  if (!file.type.startsWith("image/") || file.size > MAX_FILE_SIZE) {
    status.textContent = "Chỉ nhận file ảnh, tối đa 10 MB.";
    return;
  }
  try {
    setCover(await resizeImage(file, COVER_WIDTH));
    status.textContent = `Đã chọn “${file.name}”.`;
  } catch {
    status.textContent = "Không đọc được ảnh này. Hãy thử file khác.";
  }
}

async function searchCovers() {
  const status = byId("cover-status");
  const title = form.elements.title.value.trim();
  if (title === "") {
    status.textContent = "Hãy nhập tên sách trước khi tìm bìa.";
    form.elements.title.focus();
    return;
  }
  coverRequestId += 1;
  const requestId = coverRequestId;
  byId("cover-options").innerHTML = "";
  status.textContent = "Đang tìm bìa trên Open Library…";
  try {
    const query = encodeURIComponent(`${title} ${form.elements.author.value.trim()}`.trim());
    const res = await fetch(`https://openlibrary.org/search.json?q=${query}&limit=12&fields=title,cover_i`,
      { signal: AbortSignal.timeout(API_TIMEOUT) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { docs } = await res.json();
    if (requestId !== coverRequestId) return;
    const found = docs.filter((doc) => doc.cover_i).slice(0, 6);
    byId("cover-options").innerHTML = found.map((doc) => `
      <button type="button" data-cover-id="${doc.cover_i}" title="${escapeHTML(doc.title)}">
        <img src="https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg" alt="Bìa ${escapeHTML(doc.title)}"></button>`).join("");
    status.textContent = found.length ? "Bấm vào bìa muốn dùng." : "Không có bìa cho tên sách này.";
  } catch (error) {
    if (requestId !== coverRequestId) return;
    status.textContent = `Không tìm được bìa (${error.name === "TimeoutError" ? "máy chủ phản hồi quá lâu" : error.message}). Hãy thử lại hoặc chọn ảnh từ máy.`;
  }
}

/* ---------- 2. Mục tiêu đọc trong năm ---------- */
function countFinishedThisYear() {
  const year = today().slice(0, 4);
  return books.filter((b) => b.status === "done" && b.journal.finish.startsWith(year)).length;
}

function renderGoal() {
  const done = countFinishedThisYear();
  const percent = Math.min(100, Math.round((done / goalTarget) * 100));
  byId("goal-year").textContent = today().slice(0, 4);
  byId("goal-done").textContent = done;
  byId("goal-target").textContent = goalTarget;
  byId("goal-percent").textContent = `${percent}%`;
  byId("goal-track").setAttribute("aria-valuenow", percent);
  byId("goal-track").firstElementChild.style.width = `${percent}%`;
  byId("goal-message").textContent = done >= goalTarget
    ? "Bạn đã đạt mục tiêu năm nay."
    : `Còn ${goalTarget - done} cuốn nữa là đạt mục tiêu.`;
  byId("goal-input").value = goalTarget;
}

function saveGoal(event) {
  event.preventDefault();
  const target = Number(byId("goal-input").value);
  const valid = Number.isInteger(target) && target >= 1 && target <= 365;
  byId("goal-error").textContent = valid ? "" : "Mục tiêu phải là số nguyên từ 1 đến 365.";
  if (!valid) return;
  goalTarget = target;
  writeStorage(GOAL_KEY, JSON.stringify(goalTarget));
  renderGoal();
  toast(`Mục tiêu mới: ${target} cuốn trong năm`);
}

/* ---------- 3. Gợi ý sách theo thể loại yêu thích ---------- */
// Điểm thể loại: đã đọc +2, đang đọc +1, chấm từ 4 sao trở lên +2
function getCategoryScores() {
  return books.reduce((scores, book) => {
    const points = { want: 0, reading: 1, done: 2 }[book.status] + (book.rating >= 4 ? 2 : 0);
    return { ...scores, [book.category]: (scores[book.category] ?? 0) + points };
  }, {});
}

function getRecommendations() {
  const scores = getCategoryScores();
  return books
    .filter((book) => book.status === "want")
    .sort((a, b) => scores[b.category] - scores[a.category] || a.title.localeCompare(b.title, "vi"))
    .slice(0, 3);
}

function renderRecommendations() {
  const picks = getRecommendations();
  const scores = getCategoryScores();
  const [favorite] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0] ?? [];
  byId("recommend-reason").textContent = picks.length
    ? `Chọn từ sách Muốn đọc, ưu tiên thể loại bạn đọc nhiều và chấm cao. Hiện là ${favorite}.`
    : "Chưa có cuốn nào ở trạng thái Muốn đọc. Thêm sách để nhận gợi ý.";
  byId("recommend-list").innerHTML = picks.map((book) => `
    <article data-id="${book.id}">
      ${createCover(book)}
      <div><h3>${escapeHTML(book.title)}</h3><p>${escapeHTML(book.author)} · ${escapeHTML(book.category)}</p>
      <button type="button" class="btn btn-ghost btn-small" data-start>Bắt đầu đọc</button></div>
    </article>`).join("");
}

function startReading(event) {
  const button = event.target.closest("[data-start]");
  if (!button) return;
  const id = Number(button.closest("[data-id]").dataset.id);
  const book = books.find((b) => b.id === id);
  book.status = "reading";
  updateDates(book);
  refresh();
  toast(`Bắt đầu đọc “${book.title}”`);
}

/* ---------- 4. Bộ sưu tập ---------- */
function saveCollections() {
  storageFailed = !writeStorage(COLLECTIONS_KEY, JSON.stringify(collections)) || storageFailed;
}

function isInCollection(bookId, collectionId) {
  return collections.some((c) => String(c.id) === collectionId && c.bookIds.includes(bookId));
}

function booksOf(collection) {
  return books.filter((book) => collection.bookIds.includes(book.id));
}

function renderCollections() {
  const exists = collections.some((c) => String(c.id) === filters.collection);
  if (!exists) filters.collection = "all";
  collectionFilter.innerHTML = `<option value="all">Mọi bộ sưu tập</option>` +
    collections.map((c) => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join("");
  collectionFilter.value = filters.collection;

  byId("collection-list").innerHTML = collections.map((collection) => {
    const items = booksOf(collection);
    return `
      <article class="collection-card" data-collection="${collection.id}">
        <div class="cover-stack">${items.slice(0, 3).map(createCover).join("") || icon("folder")}</div>
        <div><h3>${escapeHTML(collection.name)}</h3><p>${items.length} cuốn</p>
          <div class="row-actions">
            <button type="button" data-do="view" ${items.length ? "" : "disabled"}>Xem sách</button>
            <button type="button" data-do="rename">Đổi tên</button>
            <button type="button" data-do="remove">Xóa</button>
          </div></div>
      </article>`;
  }).join("") || `<p class="muted">Chưa có bộ sưu tập nào. Đặt tên và bấm Tạo để bắt đầu.</p>`;
}

function setCollectionForm(collection) {
  editingCollectionId = collection?.id ?? null;
  byId("collection-name").value = collection?.name ?? "";
  byId("collection-label").textContent = collection ? "Đổi tên bộ sưu tập" : "Tên bộ sưu tập mới";
  byId("collection-submit").textContent = collection ? "Lưu tên" : "Tạo bộ sưu tập";
  byId("collection-cancel").hidden = !collection;
  byId("collection-error").textContent = "";
}

function saveCollection(event) {
  event.preventDefault();
  const name = byId("collection-name").value.trim();
  const duplicated = collections.some((c) => c.id !== editingCollectionId && normalizeText(c.name) === normalizeText(name));
  const error = name === "" ? "Hãy nhập tên bộ sưu tập." : duplicated ? "Đã có bộ sưu tập trùng tên." : "";
  byId("collection-error").textContent = error;
  if (error) return;

  const current = collections.find((c) => c.id === editingCollectionId);
  if (current) current.name = name;
  else collections.push({ id: Date.now(), name, bookIds: [] });
  setCollectionForm(null);
  refresh();
  toast(current ? `Đã đổi tên thành “${name}”` : `Đã tạo bộ sưu tập “${name}”`);
}

function handleCollectionClick(event) {
  const button = event.target.closest("[data-do]");
  if (!button) return;
  const id = Number(button.closest("[data-collection]").dataset.collection);
  const collection = collections.find((c) => c.id === id);
  switch (button.dataset.do) {
    case "view":
      clearFilters();
      filters.collection = String(id);
      collectionFilter.value = filters.collection;
      renderBooks();
      byId("shelf").scrollIntoView();
      break;
    case "rename":
      setCollectionForm(collection);
      byId("collection-name").focus();
      break;
    case "remove":
      if (!confirm(`Xóa bộ sưu tập “${collection.name}”? Sách bên trong vẫn được giữ.`)) return;
      collections = collections.filter((c) => c.id !== id);
      if (editingCollectionId === id) setCollectionForm(null);
      refresh();
      toast(`Đã xóa bộ sưu tập “${collection.name}”`);
      break;
    default:
  }
}

function createCollectionPicker(book) {
  const options = collections.map((c) => `
    <label class="pick"><input type="checkbox" data-pick="${c.id}" ${c.bookIds.includes(book.id) ? "checked" : ""}> ${escapeHTML(c.name)}</label>`).join("");
  return `<section class="detail-block"><h3>Bộ sưu tập</h3>
    <div class="picks">${options || `<p class="muted">Chưa có bộ sưu tập. Hãy tạo ở mục Bộ sưu tập của tôi.</p>`}</div></section>`;
}

function toggleBookInCollection(event) {
  const box = event.target.closest("[data-pick]");
  if (!box) return;
  const bookId = Number(dialogBody.dataset.id);
  const collection = collections.find((c) => c.id === Number(box.dataset.pick));
  collection.bookIds = box.checked
    ? [...collection.bookIds, bookId]
    : collection.bookIds.filter((id) => id !== bookId);
  refresh();
  toast(box.checked ? `Đã thêm vào “${collection.name}”` : `Đã bỏ khỏi “${collection.name}”`);
}

/* ---------- 5. Thống kê nâng cao ---------- */
function renderReadingStats() {
  const pagesRead = books.reduce((sum, b) => sum + b.pagesRead, 0);
  const totalPages = books.reduce((sum, b) => sum + b.pages, 0);
  const done = books.filter((b) => b.status === "done");
  const finishedByCategory = done.reduce((acc, b) => ({ ...acc, [b.category]: (acc[b.category] ?? 0) + 1 }), {});
  const [topCategory, topCount] = Object.entries(finishedByCategory).sort((a, b) => b[1] - a[1])[0] ?? ["Chưa có", 0];
  const rate = books.length ? Math.round((done.length / books.length) * 100) : 0;
  const pageRate = totalPages ? Math.round((pagesRead / totalPages) * 100) : 0;
  const items = [
    ["Trang đã đọc", pagesRead.toLocaleString("vi-VN"), `${pageRate}% tổng số trang trên kệ`],
    ["Tỷ lệ hoàn thành", `${rate}%`, `${done.length} trên ${books.length} cuốn`],
    ["Đọc nhiều nhất", escapeHTML(topCategory), `${topCount} cuốn đã đọc xong`],
  ];
  byId("reading-stats").innerHTML = items
    .map(([label, value, note]) => `<div><dt>${label}</dt><dd>${value}<small>${note}</small></dd></div>`).join("");
}

/* ---------- 6. Nhật ký đọc sách ---------- */
function createJournalForm(book) {
  const { start, finish, note, quote } = book.journal;
  return `
    <form class="detail-block" id="journal-form" novalidate>
      <h3>Nhật ký đọc</h3>
      <div class="journal-dates">
        <label>Ngày bắt đầu <input type="date" name="start" value="${escapeHTML(start)}" max="${today()}"></label>
        <label>Ngày hoàn thành <input type="date" name="finish" value="${escapeHTML(finish)}" max="${today()}"></label>
      </div>
      <label>Cảm nhận <textarea name="note" rows="3" maxlength="600">${escapeHTML(note)}</textarea></label>
      <label>Câu trích dẫn yêu thích <textarea name="quote" rows="2" maxlength="300">${escapeHTML(quote)}</textarea></label>
      <small class="error" id="journal-error" role="alert"></small>
      <button class="btn btn-primary" type="submit">Lưu nhật ký</button>
    </form>`;
}

function saveJournal(event) {
  if (event.target.id !== "journal-form") return;
  event.preventDefault();
  const fd = new FormData(event.target);
  const entry = Object.fromEntries([...fd].map(([key, value]) => [key, value.trim()]));
  const book = books.find((b) => b.id === Number(dialogBody.dataset.id));

  let error = "";
  if (entry.start > today() || entry.finish > today()) error = "Ngày đọc không được ở tương lai.";
  else if (entry.finish && entry.start > entry.finish) error = "Ngày hoàn thành phải sau ngày bắt đầu.";
  else if (entry.finish && book.status !== "done") error = "Sách chưa đọc xong nên chưa có ngày hoàn thành.";
  byId("journal-error").textContent = error;
  if (error) return;

  book.journal = entry;
  refresh();
  toast(`Đã lưu nhật ký “${book.title}”`);
}

function renderJournal() {
  const entries = books
    .filter((b) => b.journal.note || b.journal.quote)
    .sort((a, b) => (b.journal.finish || b.journal.start).localeCompare(a.journal.finish || a.journal.start));
  byId("journal-list").innerHTML = entries.map((book) => `
    <article data-id="${book.id}">
      ${createCover(book)}
      <div><h3>${escapeHTML(book.title)}</h3>
        <p class="muted">${formatDate(book.journal.start)} → ${book.status === "done" ? formatDate(book.journal.finish) : "đang đọc"}</p>
        ${book.journal.note ? `<p>${escapeHTML(book.journal.note)}</p>` : ""}
        ${book.journal.quote ? `<blockquote>${escapeHTML(book.journal.quote)}</blockquote>` : ""}
        <button type="button" class="btn btn-ghost btn-small" data-journal>Viết tiếp</button></div>
    </article>`).join("") || `<p class="muted">Chưa có ghi chép. Mở Chi tiết của một cuốn sách để viết nhật ký.</p>`;
}

/* ---------- 7. Xuất / nhập JSON ---------- */
function exportData() {
  const data = { app: "ReadNest", version: 2, exportedAt: new Date().toISOString(), goal: goalTarget, books, collections };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `readnest-${today()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);   // giải phóng bộ nhớ sau khi đã tải
  toast(`Đã xuất ${books.length} cuốn sách`);
}

// Kiểm tra toàn bộ file trước, đúng hết mới thay dữ liệu đang có
function parseBackup(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.books;
  const validBook = (b) => isBook(b) && Number.isFinite(b.id) && Number.isInteger(b.pages) && b.pages > 0
    && Number.isInteger(b.pagesRead) && Number.isInteger(b.rating) && b.rating >= 0 && b.rating <= 5;
  if (!Array.isArray(list) || !list.every(validBook)) throw new Error("file không đúng cấu trúc tủ sách ReadNest");
  if (new Set(list.map((b) => b.id)).size !== list.length) throw new Error("file có mã sách trùng nhau");
  const groups = (Array.isArray(data.collections) ? data.collections : [])
    .filter((c) => c && Number.isFinite(c.id) && typeof c.name === "string" && Array.isArray(c.bookIds));
  const goal = Number.isInteger(data.goal) && data.goal > 0 ? data.goal : goalTarget;
  return { books: list.map(normalizeBook), collections: groups, goal };
}

async function importData(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const backup = parseBackup(await file.text());
    if (!confirm(`Thay tủ sách hiện tại bằng ${backup.books.length} cuốn trong “${file.name}”?`)) return;
    clearUndo();
    books = backup.books;
    collections = backup.collections;
    goalTarget = backup.goal;
    writeStorage(GOAL_KEY, JSON.stringify(goalTarget));
    clearFilters();
    form.reset();
    refresh();
    toast(`Đã nhập ${books.length} cuốn sách`);
  } catch (error) {
    const reason = error instanceof SyntaxError ? "file không phải JSON hợp lệ" : error.message;
    toast(`Chưa nhập được: ${reason}. Tủ sách hiện tại vẫn giữ nguyên.`);
  }
}

/* ---------- 8. Render chung và đăng ký sự kiện ---------- */
// refresh() trong app.js gọi hàm này sau mỗi thay đổi dữ liệu
function renderFeatures() {
  saveCollections();
  renderGoal();
  renderRecommendations();
  renderCollections();
  renderReadingStats();
  renderJournal();
}

function bindFeatureEvents() {
  byId("cover-file").addEventListener("change", chooseCoverFile);
  byId("cover-search").addEventListener("click", searchCovers);
  byId("cover-remove").addEventListener("click", () => setCover(""));
  byId("cover-options").addEventListener("click", (event) => {
    const button = event.target.closest("[data-cover-id]");
    if (!button) return;
    setCover(`https://covers.openlibrary.org/b/id/${button.dataset.coverId}-M.jpg`);
    byId("cover-status").textContent = "Đã chọn bìa từ Open Library.";
  });
  byId("goal-form").addEventListener("submit", saveGoal);
  byId("recommend-list").addEventListener("click", startReading);
  byId("collection-form").addEventListener("submit", saveCollection);
  byId("collection-cancel").addEventListener("click", () => setCollectionForm(null));
  byId("collection-list").addEventListener("click", handleCollectionClick);
  collectionFilter.addEventListener("change", () => {
    filters.collection = collectionFilter.value;
    resetPageAndRender();
  });
  dialogBody.addEventListener("change", toggleBookInCollection);
  dialogBody.addEventListener("submit", saveJournal);
  byId("journal-list").addEventListener("click", (event) => {
    if (!event.target.closest("[data-journal]")) return;
    const id = Number(event.target.closest("[data-id]").dataset.id);
    openDetail(books.find((b) => b.id === id));
  });
  byId("export-data").addEventListener("click", exportData);
  byId("import-data").addEventListener("change", importData);
  // Ảnh bìa lỗi thì gỡ thẻ img để lộ chữ cái đầu; error không nổi bọt nên dùng capture
  document.addEventListener("error", (event) => {
    const image = event.target;
    if (!image.matches?.("img[data-cover]")) return;
    if (image.dataset.fallback) {
      const fallback = image.dataset.fallback;
      delete image.dataset.fallback;
      image.src = fallback;
    } else image.remove();
  }, true);
}

// Dữ liệu lưu từ bản 10 cuốn chưa có bìa → lấy bìa của sách mẫu trùng tên
async function addMissingCovers() {
  if (books.every((b) => b.cover)) return;
  try {
    const samples = await fetchBooks();
    books.forEach((book) => {
      book.cover ||= samples.find((s) => s.id === book.id && s.title === book.title)?.cover ?? "";
    });
    refresh();
  } catch (error) {
    console.warn("Chưa bổ sung được ảnh bìa:", error);
  }
}

/* ---------- Khởi động ứng dụng ---------- */
const savedGoal = readStorage(GOAL_KEY);
if (Number.isInteger(savedGoal) && savedGoal > 0) goalTarget = savedGoal;
const savedCollections = readStorage(COLLECTIONS_KEY);
if (Array.isArray(savedCollections)) {
  collections = savedCollections.filter((c) => c && typeof c.name === "string" && Array.isArray(c.bookIds));
}
bindFeatureEvents();
setCover("");
renderGoal();
if (loadFromStorage()) {
  refresh();
  addMissingCovers();
} else {
  loadBooks();
}
