/* =========================================================
   ReadNest — app.js
   WDLab04: JavaScript, DOM, Events & API
   Mỗi khối được đánh số theo BƯỚC trong tài liệu Instruction.
   ========================================================= */

/* ---------- BƯỚC 05 · Hằng số và trạng thái ứng dụng ---------- */
const DATA_URL = "data/books.json";              // nguồn dữ liệu (file JSON cục bộ)
const STORAGE_KEY = "readnest.books";            // khóa lưu trong localStorage
const THEME_KEY = "readnest.theme";              // F1: tùy chọn giao diện
const PAGE_SIZE = 8;                             // F6: số sách trên mỗi trang
const UNDO_TIME = 5000;                          // F7: thời gian cho phép hoàn tác (ms)
const API_TIMEOUT = 20000;                       // Open Library: chờ tối đa 20 giây
const STATUS_LABELS = { want: "Muốn đọc", reading: "Đang đọc", done: "Đã đọc" };
const STATUS_ORDER = ["want", "reading", "done"];
const COVER_COLORS = ["#b5562f", "#3d6bb3", "#4f7d4a", "#c98a1d", "#7a4f9a", "#2f7d78"];

const SEARCH_DELAY = 300;
let searchTimer;
let currentPage = 1;                             // F6: trang hiện tại
let undoSnapshot = null;                         // F7: cuốn vừa xóa + vị trí cũ
let undoTimer;                                   // F7: bộ đếm riêng, không phụ thuộc toast
let storageFailed = false;                       // true khi trình duyệt không cho lưu
let books = [];                                  // mảng các object sách — "nguồn sự thật"
const filters = {                                // object gom mọi điều kiện lọc
  keyword: "",
  status: "all",
  category: "all",
  collection: "all",
  sort: "newest",
};

/* ---------- BƯỚC 08 · Chọn phần tử DOM một lần, dùng nhiều lần ---------- */
const grid = document.querySelector("#book-grid");
const themeToggle = document.querySelector("#theme-toggle");
const pagination = document.querySelector("#pagination");
const pagePrev = document.querySelector("#page-prev");
const pageNext = document.querySelector("#page-next");
const pageSummary = document.querySelector("#page-summary");
const genreChart = document.querySelector("#genre-chart");
const stateBox = document.querySelector("#state-box");
const resultCount = document.querySelector("#result-count");
const collectionFilter = document.querySelector("#collection-filter");
const searchInput = document.querySelector("#search-input");
const statusFilter = document.querySelector("#status-filter");
const categoryFilter = document.querySelector("#category-filter");
const sortSelect = document.querySelector("#sort-select");
const form = document.querySelector("#book-form");
const formTitle = document.querySelector("#form-title");
const submitBtn = document.querySelector("#submit-btn");
const ratingInput = document.querySelector("#rating");
const ratingOutput = document.querySelector("#rating-output");
const descInput = document.querySelector("#description");
const descCount = document.querySelector("#desc-count");
const dialog = document.querySelector("#book-dialog");
const dialogBody = document.querySelector("#dialog-body");
const toastBox = document.querySelector("#toast");

/* ---------- BƯỚC 06 · Hàm tiện ích: toán tử, điều kiện, chuỗi ---------- */
// Chống chèn HTML: mọi dữ liệu người dùng nhập đều đi qua hàm này trước khi vào innerHTML
function escapeHTML(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// "Nhà giả kim" → "nha gia kim": tách dấu bằng NFD rồi bỏ dấu, đổi đ → d
function normalizeText(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replaceAll("đ", "d")
    .trim();
}

function getInitials(title) {
  return title
    .split(" ")
    .filter((word) => word.length > 0)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

function renderStars(rating) {
  if (rating === 0) return "Chưa chấm";
  return "★".repeat(rating) + "☆".repeat(5 - rating);
}

function getProgress(book) {
  if (book.status === "done") return 100;
  if (!book.pages) return 0;
  return Math.min(100, Math.round((book.pagesRead / book.pages) * 100));
}

// Bìa sách: có ảnh thì hiện ảnh; ảnh lỗi thì lớp chữ cái phía dưới lộ ra
function createCover(book) {
  const entry = Object.hasOwn(COVER_CATALOG, book.cover) ? COVER_CATALOG[book.cover] : null;
  const catalog = entry?.title === book.title ? entry : null;
  const source = catalog
    ? `https://covers.openlibrary.org/b/isbn/${catalog.isbn}-M.jpg?default=false`
    : book.cover;
  const image = source
    ? `<img src="${escapeHTML(source)}" alt="Bìa sách ${escapeHTML(book.title)}" loading="lazy" data-cover
        ${catalog ? `data-fallback="${escapeHTML(book.cover)}"` : ""}>`
    : "";
  return `
      <div class="cover" style="background:${escapeHTML(book.color)}">
        <span class="cover-initials">${escapeHTML(getInitials(book.title))}</span>
        ${image}
      </div>`;
}

// Bìa tham chiếu có thể thuộc bản dịch hoặc lần tái bản khác; không thay đổi dữ liệu đọc.
function coverCredit(book) {
  const entry = Object.hasOwn(COVER_CATALOG, book.cover) ? COVER_CATALOG[book.cover] : null;
  if (entry?.title === book.title) {
    return `<p class="cover-credit">Bìa tham chiếu: <a href="https://openlibrary.org/isbn/${entry.isbn}" target="_blank" rel="noopener noreferrer">Open Library · ISBN ${entry.isbn}</a>. Nếu ảnh không tải được, dùng bìa minh họa dự phòng.</p>`;
  }
  if (book.cover?.startsWith("https://covers.openlibrary.org/")) return '<p class="cover-credit">Bìa từ Open Library; quyền thuộc chủ sở hữu tương ứng.</p>';
  if (book.cover?.startsWith("data:image/")) return '<p class="cover-credit">Ảnh bìa do người dùng chọn.</p>';
  return "";
}

/* ---------- BƯỚC 09 · Tạo HTML cho MỘT cuốn sách (template literal) ---------- */
function createBookCard(book) {
  const progress = getProgress(book);
  return `
    <article class="book-card" data-id="${book.id}">
      ${createCover(book)}
      <div class="book-body">
        <span class="badge status-${book.status}">${STATUS_LABELS[book.status]}</span>
        <h3>${escapeHTML(book.title)}</h3>
        <p class="author">${escapeHTML(book.author)} · ${book.year || "—"}</p>
        <div class="meta">
          <span>${escapeHTML(book.category)}</span>
          <span class="stars" title="${book.rating}/5">${renderStars(book.rating)}</span>
        </div>
        <div class="progress" title="Tiến độ ${progress}%"><span style="width:${progress}%"></span></div>
        <span class="progress-caption">${book.pagesRead}/${book.pages} trang · ${progress}%</span>
      </div>
      ${book.status === "reading" ? createProgressForm(book) : ""}
      <div class="card-actions">
        <button type="button" data-action="detail">Chi tiết</button>
        <button type="button" data-action="status">Đổi trạng thái</button>
        <button type="button" data-action="edit">Sửa</button>
        <button type="button" data-action="delete">Xóa</button>
      </div>
    </article>`;
}

// Sách đang đọc: nhập đúng số trang, hoặc bấm +10 cho nhanh
function createProgressForm(book) {
  const title = escapeHTML(book.title);
  return `
      <form class="progress-form" novalidate>
        <label><input type="number" name="pagesRead" min="0" max="${book.pages}" step="1"
          value="${book.pagesRead}" inputmode="numeric" aria-label="Số trang đã đọc của ${title}"></label>
        <button type="submit">Lưu</button>
        <button type="button" data-action="progress" class="progress-action" aria-label="Đọc thêm 10 trang của ${title}">+10</button>
      </form>`;
}

/* ---------- BƯỚC 10 + 18 · Lọc, sắp xếp rồi render danh sách ---------- */
function getVisibleBooks() {
  const keyword = normalizeText(filters.keyword);

  const result = books.filter((book) => {
    const matchKeyword =
      normalizeText(book.title).includes(keyword) ||
      normalizeText(book.author).includes(keyword);
    const matchStatus = filters.status === "all" || book.status === filters.status;
    const matchCategory = filters.category === "all" || book.category === filters.category;
    const matchCollection = filters.collection === "all" || isInCollection(book.id, filters.collection);
    return matchKeyword && matchStatus && matchCategory && matchCollection;
  });

  // sort() sửa trực tiếp mảng → result là mảng mới từ filter() nên an toàn
  switch (filters.sort) {
    case "title":
      result.sort((a, b) => a.title.localeCompare(b.title, "vi"));
      break;
    case "rating":
      result.sort((a, b) => b.rating - a.rating);
      break;
    case "year":
      result.sort((a, b) => (b.year || 0) - (a.year || 0));
      break;
    default: // newest: id lớn hơn = thêm sau
      result.sort((a, b) => b.id - a.id);
  }
  return result;
}

/* F6 · Phân trang trên dữ liệu ĐÃ lọc/sắp xếp */
function renderBooks() {
  const visible = getVisibleBooks();
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(currentPage, 1), totalPages);
  resultCount.textContent = `${visible.length}/${books.length} cuốn`;

  if (visible.length === 0) {
    grid.innerHTML = "";
    pagination.hidden = true;
    showState("empty", "Không có cuốn sách nào khớp điều kiện lọc. Hãy thử lựa chọn khác.");
    return;
  }

  hideState();
  const start = (currentPage - 1) * PAGE_SIZE;
  grid.innerHTML = visible.slice(start, start + PAGE_SIZE).map(createBookCard).join("");
  pagination.hidden = false;
  pageSummary.textContent = `Trang ${currentPage}/${totalPages} · sách ${start + 1}–${Math.min(start + PAGE_SIZE, visible.length)}`;
  pagePrev.disabled = currentPage === 1;
  pageNext.disabled = currentPage === totalPages;
}

function resetPageAndRender() {
  currentPage = 1;
  renderBooks();
}

// Đưa mọi bộ lọc và ô nhập về mặc định (dùng khi khôi phục và sau khi thêm sách)
function clearFilters() {
  cancelSearch();
  Object.assign(filters, { keyword: "", status: "all", category: "all", collection: "all", sort: "newest" });
  currentPage = 1;
  searchInput.value = "";
  categoryFilter.value = "all";
  renderCategoryChart();
  collectionFilter.value = "all";
  sortSelect.value = "newest";
  statusFilter.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.status === "all");
  });
}

pagePrev.addEventListener("click", () => {
  if (currentPage <= 1) return;
  currentPage -= 1;
  renderBooks();
  document.querySelector("#shelf").scrollIntoView({ block: "start" });
});

pageNext.addEventListener("click", () => {
  const totalPages = Math.ceil(getVisibleBooks().length / PAGE_SIZE);
  if (currentPage >= totalPages) return;
  currentPage += 1;
  renderBooks();
  document.querySelector("#shelf").scrollIntoView({ block: "start" });
});

function renderStats() {
  const total = books.length;
  const reading = books.filter((b) => b.status === "reading").length;
  const done = books.filter((b) => b.status === "done").length;
  const rated = books.filter((b) => b.rating > 0);
  const avg = rated.length
    ? rated.reduce((sum, b) => sum + b.rating, 0) / rated.length
    : 0;

  document.querySelector("#stat-total").textContent = total;
  document.querySelector("#stat-reading").textContent = reading;
  document.querySelector("#stat-done").textContent = done;
  document.querySelector("#stat-rating").textContent = avg.toFixed(1);
}

function renderCategoryOptions() {
  // Set loại bỏ phần tử trùng; [...new Set()] đổi lại thành mảng
  const categories = [...new Set(books.map((b) => b.category))].sort((a, b) => a.localeCompare(b, "vi"));
  // Thể loại đang lọc không còn cuốn nào → bỏ lọc, để select và danh sách khớp nhau
  if (!categories.includes(filters.category)) filters.category = "all";
  categoryFilter.innerHTML =
    `<option value="all">Mọi thể loại</option>` +
    categories.map((c) => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join("");
  categoryFilter.value = filters.category;
}

/* F9 · Biểu đồ theo thể loại: reduce → phần trăm → DOM */
function renderCategoryChart() {
  const counts = books.reduce((acc, book) => {
    acc[book.category] = (acc[book.category] || 0) + 1;
    return acc;
  }, {});
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"));
  if (entries.length === 0) {
    genreChart.textContent = "Tủ sách chưa có dữ liệu để thống kê.";
    return;
  }
  genreChart.innerHTML = entries.map(([category, count]) => {
    const percent = Math.round((count / books.length) * 100);
    return `<button type="button" class="genre-row" data-genre="${escapeHTML(category)}" aria-pressed="${filters.category === category}">
      <div class="genre-name"><strong>${escapeHTML(category)}</strong><span>${count} cuốn · ${percent}%</span></div>
      <div class="genre-track" role="img" aria-label="${escapeHTML(category)}: ${count} trên ${books.length} cuốn"><span style="width:${percent}%"></span></div>
    </button>`;
  }).join("");
}

// Gọi mỗi khi dữ liệu thay đổi: lưu + vẽ lại mọi phần phụ thuộc vào dữ liệu
function refresh() {
  saveBooks();
  renderCategoryOptions();
  renderStats();
  renderCategoryChart();
  renderFeatures();                           // các khối trong features.js
  renderBooks();
}

/* ---------- BƯỚC 12 · Hiển thị trạng thái: đang tải / lỗi / rỗng ---------- */
function showState(type, message) {
  stateBox.hidden = false;
  stateBox.className = `state ${type}`;
  if (type === "loading") {
    stateBox.innerHTML = `<div class="spinner"></div><p>${message}</p>`;
  } else if (type === "error") {
    stateBox.innerHTML = `<p>⚠ ${message}</p><button class="btn btn-primary" id="retry-btn" type="button">Thử tải lại</button>`;
    document.querySelector("#retry-btn").addEventListener("click", loadBooks);
  } else {
    stateBox.innerHTML = `<p>${message}</p>`;
  }
}

function hideState() {
  stateBox.hidden = true;
}

/* ---------- BƯỚC 13 · Fetch API: tải JSON bất đồng bộ ---------- */
async function fetchBooks() {
  const res = await fetch(DATA_URL);
  if (!res.ok) {                              // fetch không tự báo lỗi khi gặp 404
    throw new Error(`Máy chủ trả về mã ${res.status}`);
  }
  return res.json();
}

async function loadBooks() {
  showState("loading", "Đang tải tủ sách…");
  grid.innerHTML = "";
  pagination.hidden = true;
  try {
    books = (await fetchBooks()).map(normalizeBook);
    refresh();
    toast(`Đã tải ${books.length} cuốn sách từ ${DATA_URL}`);
  } catch (error) {
    console.error("Lỗi tải dữ liệu:", error);
    resultCount.textContent = "0 cuốn";
    showState("error", `Không tải được dữ liệu (${error.message}). Hãy mở trang bằng Live Server và kiểm tra đường dẫn file JSON.`);
  }
}

// Tải JSON thành công rồi mới thay dữ liệu: nếu lỗi, tủ sách hiện tại còn nguyên
async function resetBooks() {
  if (!confirm("Xóa mọi thay đổi (kể cả bộ sưu tập) và tải lại dữ liệu gốc từ books.json?")) return;
  try {
    const originalBooks = await fetchBooks();
    clearUndo();
    books = originalBooks.map(normalizeBook);
    collections = [];
    clearFilters();
    form.reset();
    refresh();
    toast(`Đã khôi phục ${books.length} cuốn sách gốc`);
  } catch (error) {
    console.error("Lỗi khôi phục:", error);
    toast(`Chưa khôi phục được (${error.message}). Tủ sách hiện tại vẫn giữ nguyên.`);
  }
}

/* ---------- BƯỚC 14 · localStorage: dữ liệu còn nguyên sau khi tải lại trang ---------- */
// setItem có thể ném lỗi khi bộ nhớ đầy hoặc bị chặn → trả về true/false
function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    console.warn("Không lưu được vào localStorage:", error);
    return false;
  }
}

function saveBooks() {
  storageFailed = !writeStorage(STORAGE_KEY, JSON.stringify(books));
}

function isBook(item) {
  return Boolean(item) && typeof item.title === "string" && typeof item.author === "string"
    && typeof item.category === "string" && Object.hasOwn(STATUS_LABELS, item.status);
}

// Bổ sung các trường mới cho dữ liệu lưu từ phiên bản cũ
function normalizeBook(book) {
  const journal = { start: "", finish: "", note: "", quote: "", ...book.journal };
  return { ...book, cover: book.cover ?? "", color: book.color ?? COVER_COLORS[0], journal };
}

function loadFromStorage() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === null) return false;           // chưa từng lưu
  try {
    const data = JSON.parse(saved);
    if (!Array.isArray(data) || !data.every(isBook)) return false;
    books = data.map(normalizeBook);
    return true;
  } catch {
    return false;                             // dữ liệu hỏng → tải lại từ JSON
  }
}

/* F1 · Dark mode dùng data-theme và localStorage */
function applyTheme(theme) {
  const dark = theme === "dark";
  document.body.dataset.theme = dark ? "dark" : "light";
  themeToggle.setAttribute("aria-pressed", String(dark));
  themeToggle.textContent = dark ? "Chế độ sáng" : "Chế độ tối";
  writeStorage(THEME_KEY, dark ? "dark" : "light");
}
themeToggle.addEventListener("click", () => {
  applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
});
applyTheme(localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light");

/* F3 · Phím tắt / và Esc; không can thiệp vào form / dialog */
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey || dialog.open) return;
  const el = event.target;
  const editing = el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
  if (event.key === "/" && !editing) {
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  } else if (event.key === "Escape" && searchInput.value && (el === searchInput || !editing)) {
    event.preventDefault();
    cancelSearch();
    searchInput.value = "";
    filters.keyword = "";
    resetPageAndRender();
    searchInput.blur();
  }
});

/* F4 · Debounce: đợi 300 ms sau lần nhập cuối trước khi render. */
function cancelSearch() {
  clearTimeout(searchTimer);
  document.querySelector("#search-feedback").hidden = true;
}
searchInput.addEventListener("input", () => {
  cancelSearch();
  const feedback = document.querySelector("#search-feedback");
  feedback.hidden = false;
  searchTimer = setTimeout(() => {
    filters.keyword = searchInput.value;
    resetPageAndRender();
    feedback.hidden = true;
  }, SEARCH_DELAY);
});

/* ---------- BƯỚC 16 · Sự kiện click trên nhóm nút lọc (event delegation) ---------- */
statusFilter.addEventListener("click", (event) => {
  const chip = event.target.closest(".chip");
  if (!chip) return;                          // bấm vào khoảng trống giữa các nút

  statusFilter.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  filters.status = chip.dataset.status;       // đọc data-status
  resetPageAndRender();
});

/* ---------- BƯỚC 17 · Sự kiện change trên select ---------- */
categoryFilter.addEventListener("change", () => {
  filters.category = categoryFilter.value;
  renderCategoryChart();
  resetPageAndRender();
});

// F9: biểu đồ cũng là bộ lọc, giữ đồng bộ với select thể loại.
genreChart.addEventListener("click", (event) => {
  const row = event.target.closest("button[data-genre]");
  if (!row) return;
  filters.category = filters.category === row.dataset.genre ? "all" : row.dataset.genre;
  categoryFilter.value = filters.category;
  renderCategoryChart();
  resetPageAndRender();
  document.querySelector("#shelf").scrollIntoView({ block: "start" });
});

sortSelect.addEventListener("change", () => {
  filters.sort = sortSelect.value;
  resetPageAndRender();
});

/* ---------- BƯỚC 19 · Một listener cho mọi nút trong mọi card ---------- */
grid.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const card = button.closest(".book-card");
  const id = Number(card.dataset.id);
  const book = books.find((b) => b.id === id);
  if (!book) return;

  const action = button.dataset.action;
  if (action === "detail") openDetail(book);
  else if (action === "status") cycleStatus(book);
  else if (action === "edit") startEdit(book);
  else if (action === "delete") deleteBook(book);
  else if (action === "progress") addReadingProgress(book);

  // Card vừa được vẽ lại nên nút cũ đã mất → trả focus cho người dùng bàn phím
  if (action === "status" || action === "progress") {
    const newCard = grid.querySelector(`[data-id="${id}"]`);
    const target = newCard?.querySelector(`[data-action="${action}"]`) ?? newCard?.querySelector('[data-action="status"]');
    target?.focus({ preventScroll: true });
  }
});

/* ---------- BƯỚC 20 · Cập nhật và xóa phần tử trong mảng ---------- */
// Ngày theo giờ máy, dạng YYYY-MM-DD để dùng được với input type="date"
function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Tự ghi ngày bắt đầu / hoàn thành khi trạng thái đổi; ngày người dùng đã nhập được giữ
function updateDates(book) {
  if (book.status === "want") return;
  book.journal.start ||= today();
  if (book.status === "done") book.journal.finish ||= today();
  else book.journal.finish = "";
}

function cycleStatus(book) {
  const next = STATUS_ORDER[(STATUS_ORDER.indexOf(book.status) + 1) % STATUS_ORDER.length];
  book.status = next;
  if (next === "done") book.pagesRead = book.pages;
  if (next === "want") Object.assign(book, { pagesRead: 0, journal: { ...book.journal, start: "", finish: "" } });
  if (next === "reading" && book.pagesRead >= book.pages) book.pagesRead = 0;
  updateDates(book);
  refresh();
  toast(`“${book.title}” → ${STATUS_LABELS[next]}`);
}

/* F2 · Ghi số trang đã đọc; đọc hết thì tự đổi sang done */
function setPagesRead(book, pages) {
  book.pagesRead = Math.min(book.pages, Math.max(0, pages));
  if (book.pagesRead >= book.pages) book.status = "done";
  updateDates(book);
  refresh();
  toast(book.status === "done" ? `Đã đọc xong “${book.title}”` : `“${book.title}”: ${book.pagesRead}/${book.pages} trang`);
}

function addReadingProgress(book) {
  if (book.status !== "reading") return;
  setPagesRead(book, book.pagesRead + 10);
}

function saveProgress(event) {
  event.preventDefault();
  const id = Number(event.target.closest(".book-card").dataset.id);
  const book = books.find((b) => b.id === id);
  const input = event.target.elements.pagesRead;
  const pages = Number(input.value);
  if (input.value === "" || !Number.isInteger(pages) || pages < 0 || pages > book.pages) {
    input.classList.add("invalid");
    input.focus();
    toast(`Số trang phải là số nguyên từ 0 đến ${book.pages}.`);
    return;
  }
  setPagesRead(book, pages);
  grid.querySelector(`[data-id="${id}"] [name=pagesRead]`)?.focus({ preventScroll: true });
}
grid.addEventListener("submit", saveProgress);

/* F7 · Xóa có hoàn tác trong 5 giây, lưu cả vị trí bản ghi */
function deleteBook(book) {
  if (!confirm(`Xóa “${book.title}” khỏi tủ sách?`)) return;
  const index = books.findIndex((b) => b.id === book.id);
  if (index < 0) return;
  clearUndo();                                // chỉ hoàn tác được cuốn xóa gần nhất
  undoSnapshot = { book: { ...book }, index };
  undoTimer = setTimeout(clearUndo, UNDO_TIME);
  books.splice(index, 1);
  if (Number(form.elements.id.value) === book.id) form.reset();   // đang sửa đúng cuốn vừa xóa
  refresh();
  toast(`Đã xóa “${book.title}”`);
}

function undoDelete() {
  if (!undoSnapshot) return;
  const { book, index } = undoSnapshot;
  clearUndo();
  books.splice(Math.min(index, books.length), 0, book);
  refresh();
  toast(`Đã khôi phục “${book.title}”`);
}

function clearUndo() {
  clearTimeout(undoTimer);
  undoSnapshot = null;
  toastBox.querySelector(".toast-action")?.remove();
}

/* ---------- BƯỚC 21 · Hộp thoại chi tiết với <dialog> ---------- */
function renderDetail(book) {
  dialogBody.dataset.id = book.id;
  dialogBody.innerHTML = `
    <div class="detail-top">
      ${createCover(book)}
      <div>
        <h2 id="dialog-title">${escapeHTML(book.title)}</h2>
        <dl>
          <dt>Tác giả</dt><dd>${escapeHTML(book.author)}</dd>
          <dt>Thể loại</dt><dd>${escapeHTML(book.category)}</dd>
          <dt>Năm xuất bản</dt><dd>${book.year || "—"}</dd>
          <dt>Trạng thái</dt><dd><span class="badge status-${book.status}">${STATUS_LABELS[book.status]}</span></dd>
          <dt>Tiến độ</dt><dd>${book.pagesRead}/${book.pages} trang (${getProgress(book)}%)</dd>
          <dt>Đánh giá</dt><dd class="stars">${renderStars(book.rating)}</dd>
        </dl>
        <p>${escapeHTML(book.description || "Chưa có ghi chú.")}</p>
        ${coverCredit(book)}
      </div>
    </div>
    ${createCollectionPicker(book)}
    ${createJournalForm(book)}`;
}

function openDetail(book) {
  renderDetail(book);
  dialog.showModal();                         // Esc tự đóng; backdrop xử lý bên dưới
  dialog.scrollTop = 0;
}

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close(); // bấm ra ngoài vùng nội dung
});

/* ---------- BƯỚC 23 · Phản hồi trực tiếp khi nhập: range + bộ đếm ký tự ---------- */
ratingInput.addEventListener("input", () => {
  ratingOutput.textContent = ratingInput.value;
});

descInput.addEventListener("input", () => {
  descCount.textContent = descInput.value.length;
});

/* ---------- BƯỚC 25 · Kiểm tra dữ liệu form ---------- */
function validate(data) {
  const errors = {};
  const currentYear = new Date().getFullYear();

  if (data.title.length < 2) errors.title = "Tên sách cần ít nhất 2 ký tự.";
  if (data.author === "") errors.author = "Vui lòng nhập tác giả.";
  if (data.category === "") errors.category = "Hãy chọn một thể loại.";
  if (data.year !== null && (!Number.isInteger(data.year) || data.year < 1000 || data.year > currentYear)) {
    errors.year = `Năm phải là số nguyên từ 1000 đến ${currentYear}.`;
  }
  if (!Number.isInteger(data.pages) || data.pages <= 0) {
    errors.pages = "Số trang phải là số nguyên dương.";
  }
  return errors;
}

function showErrors(errors) {
  form.querySelectorAll(".error").forEach((el) => {
    const field = el.dataset.errorFor;
    el.textContent = errors[field] || "";
    form.elements[field].classList.toggle("invalid", Boolean(errors[field]));
  });
}

// Người dùng sửa lại ô đang báo lỗi → xóa thông báo lỗi của riêng ô đó
form.addEventListener("input", (event) => {
  const field = event.target.name;
  const errorEl = form.querySelector(`[data-error-for="${field}"]`);
  if (errorEl) {
    errorEl.textContent = "";
    event.target.classList.remove("invalid");
  }
});

/* ---------- BƯỚC 24 + 26 · Sự kiện submit: thêm mới hoặc cập nhật ---------- */
form.addEventListener("submit", (event) => {
  event.preventDefault();                     // chặn tải lại trang mặc định

  const fd = new FormData(form);
  const data = {
    title: fd.get("title").trim(),
    author: fd.get("author").trim(),
    category: fd.get("category"),
    year: fd.get("year") === "" ? null : Number(fd.get("year")),
    pages: Number(fd.get("pages")),
    rating: Number(fd.get("rating")),
    status: fd.get("status"),
    description: fd.get("description").trim(),
    cover: fd.get("cover"),
  };

  const errors = validate(data);
  showErrors(errors);
  if (Object.keys(errors).length > 0) {
    form.querySelector(".invalid").focus();
    return;
  }

  const editingId = Number(fd.get("id"));
  if (editingId) {
    const book = books.find((b) => b.id === editingId);
    const wasDone = book.status === "done";
    Object.assign(book, data);                // ghi đè các thuộc tính đã sửa
    if (wasDone && book.status === "reading") book.pagesRead = 0;   // đọc lại từ đầu
    if (book.status === "want") Object.assign(book.journal, { start: "", finish: "" });
    if (book.status === "reading" && book.pagesRead >= book.pages) book.status = "done";
    if (book.status === "done") book.pagesRead = book.pages;
    if (book.status === "want") book.pagesRead = 0;
    updateDates(book);
    refresh();
    toast(`Đã cập nhật “${book.title}”`);
  } else {
    const newBook = normalizeBook({
      id: Date.now(),                         // id đơn giản, không trùng
      ...data,
      pagesRead: data.status === "done" ? data.pages : 0,
      color: COVER_COLORS[books.length % COVER_COLORS.length],
    });
    updateDates(newBook);
    books.push(newBook);
    clearFilters();                           // để sách mới không bị bộ lọc cũ che mất
    refresh();
    toast(`Đã thêm “${newBook.title}” vào tủ sách`);
  }

  form.reset();                               // kích hoạt luôn sự kiện reset bên dưới
  document.querySelector("#shelf").scrollIntoView();
});

function startEdit(book) {
  form.elements.id.value = book.id;
  form.elements.title.value = book.title;
  form.elements.author.value = book.author;
  form.elements.category.value = book.category;
  form.elements.year.value = book.year ?? "";
  form.elements.pages.value = book.pages;
  form.elements.rating.value = book.rating;
  form.elements.status.value = book.status;   // RadioNodeList: chọn đúng radio
  form.elements.description.value = book.description || "";
  setCover(book.cover);
  ratingOutput.textContent = book.rating;
  descCount.textContent = descInput.value.length;

  formTitle.textContent = `Sửa sách: ${book.title}`;
  submitBtn.textContent = "✓ Lưu thay đổi";
  showErrors({});
  document.querySelector("#book-form-section").scrollIntoView();
  form.elements.title.focus();
}

// Nút "Làm mới form" (type=reset) → quay về chế độ thêm mới
form.addEventListener("reset", () => {
  // reset chạy TRƯỚC khi trình duyệt xóa giá trị → chờ một nhịp rồi mới cập nhật
  setTimeout(() => {
    form.elements.id.value = "";
    setCover("");
    formTitle.textContent = "Thêm sách mới";
    submitBtn.textContent = "＋ Thêm vào tủ sách";
    ratingOutput.textContent = ratingInput.value;
    descCount.textContent = descInput.value.length;
    showErrors({});
  });
});

/* ---------- BƯỚC 27 · Thông báo toast tự ẩn ---------- */
let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  toastBox.textContent = storageFailed ? `${message} (trình duyệt không lưu được dữ liệu)` : message;

  // Còn hoàn tác được thì thông báo nào cũng kèm nút, kể cả khi đã làm thao tác khác
  if (undoSnapshot) {
    const action = document.createElement("button");
    action.type = "button";
    action.className = "toast-action";
    action.textContent = "Hoàn tác xóa";
    action.addEventListener("click", undoDelete);
    toastBox.append(action);
  }
  toastBox.hidden = false;
  if (toastBox.matches(":popover-open")) toastBox.hidePopover();
  toastBox.showPopover();                     // popover nằm trên cả <dialog> đang mở
  toastTimer = setTimeout(() => { toastBox.hidden = true; }, undoSnapshot ? UNDO_TIME : 2500);
}

/* ---------- BƯỚC 28 + 29 · Gọi Public API: Open Library ---------- */
const exploreForm = document.querySelector("#explore-form");
const exploreInput = document.querySelector("#explore-input");
const exploreState = document.querySelector("#explore-state");
const exploreList = document.querySelector("#explore-list");
let exploreResults = [];
let exploreRequestId = 0;                    // đánh số lượt tìm để bỏ phản hồi cũ về trễ

function isOnShelf(item) {
  const key = (b) => normalizeText(`${b.title}|${b.author}`);
  return books.some((b) => key(b) === key(item));
}

function renderExploreResults() {
  exploreList.innerHTML = exploreResults.map((item, index) => {
    const added = isOnShelf(item);
    return `
      <li>
        ${item.coverId
          ? `<img src="https://covers.openlibrary.org/b/id/${item.coverId}-S.jpg" alt="Bìa ${escapeHTML(item.title)}" loading="lazy">`
          : `<span class="no-cover">📖</span>`}
        <div class="info">
          <strong>${escapeHTML(item.title)}</strong>
          <span>${escapeHTML(item.author)} · ${item.year ?? "—"}</span>
        </div>
        <button class="btn btn-ghost btn-small" type="button" data-index="${index}" ${added ? "disabled" : ""}>${added ? "✓ Đã có" : "＋ Thêm"}</button>
      </li>`;
  }).join("");
}

// Ảnh bìa trong kết quả tìm kiếm không tải được → thay bằng biểu tượng (sự kiện error không nổi bọt nên dùng capture)
exploreList.addEventListener("error", (event) => {
  if (event.target.tagName !== "IMG") return;
  const icon = document.createElement("span");
  icon.className = "no-cover";
  icon.textContent = "📖";
  event.target.replaceWith(icon);
}, true);

exploreForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const keyword = exploreInput.value.trim();
  if (!keyword) return;
  exploreRequestId += 1;
  const requestId = exploreRequestId;

  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(keyword)}&limit=8&fields=key,title,author_name,first_publish_year,number_of_pages_median,cover_i`;
  exploreList.innerHTML = "";
  exploreState.hidden = false;
  exploreState.className = "state loading";
  exploreState.innerHTML = `<div class="spinner"></div><p>Đang gọi Open Library…</p>`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(API_TIMEOUT) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();           // { numFound, docs: [...] }
    if (requestId !== exploreRequestId) return;   // đã có lượt tìm mới hơn

    exploreResults = json.docs.map((doc) => ({
      title: doc.title,
      author: doc.author_name ? doc.author_name[0] : "Không rõ",
      year: doc.first_publish_year ?? null,
      pages: doc.number_of_pages_median ?? 200,
      coverId: doc.cover_i,
    }));

    if (exploreResults.length === 0) {
      exploreState.className = "state";
      exploreState.innerHTML = `<p>Không tìm thấy sách nào cho “${escapeHTML(keyword)}”.</p>`;
      return;
    }
    exploreState.hidden = true;
    renderExploreResults();
  } catch (error) {
    if (requestId !== exploreRequestId) return;
    const reason = error.name === "TimeoutError" ? "máy chủ phản hồi quá lâu" : error.message;
    exploreState.className = "state error";
    exploreState.innerHTML = `<p>⚠ Không gọi được API (${escapeHTML(reason)}). Kiểm tra kết nối Internet rồi thử lại.</p>`;
  }
});

exploreList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-index]");
  if (!button) return;
  const item = exploreResults[Number(button.dataset.index)];

  books.push(normalizeBook({
    id: Date.now(),
    title: item.title,
    author: item.author,
    category: "Khác",                        // API không trả thể loại → người dùng tự chọn khi Sửa
    year: item.year,
    pages: item.pages,
    pagesRead: 0,
    status: "want",
    rating: 0,
    color: COVER_COLORS[books.length % COVER_COLORS.length],
    description: "Thêm từ Open Library.",
    cover: item.coverId ? `https://covers.openlibrary.org/b/id/${item.coverId}-M.jpg` : "",
  }));
  refresh();
  renderExploreResults();                     // đổi nút thành “✓ Đã có”
  toast(`Đã thêm “${item.title}” vào tủ sách. Bấm Sửa để chọn thể loại.`);
});

/* ---------- Khôi phục dữ liệu gốc ---------- */
document.querySelector("#reset-data").addEventListener("click", resetBooks);
