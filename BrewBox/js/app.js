/* =========================================================
   BrewBox — app.js
   WDLab04 · Phần 2: sổ tay pha chế (thay cho RecipeBox)
   Phần lõi FR01–FR12. Tính năng mở rộng nằm ở features.js.
   Luồng chung: sự kiện → sửa dữ liệu (recipes / filters / selected)
                → lưu localStorage → render lại giao diện
   ========================================================= */
'use strict';

/* ---------- 1. Hằng số ---------- */
const DATA_URL = 'data/recipes.json';
const API_URL = 'https://www.thecocktaildb.com/api/json/v1/1/search.php?s=';
const KEY = 'brewbox-recipes-v1';
const SHOP_KEY = 'brewbox-shopping-v1';
const ALL = 'Tất cả';
const CATEGORIES = [ALL, 'Trà & cà phê', 'Nước trái cây', 'Mocktail', 'Cocktail'];
const CUISINES = ['Việt Nam', 'Châu Á', 'Âu Mỹ', 'Khác'];
const DIFFICULTIES = ['Dễ', 'Vừa', 'Khó'];
const MAX_API_RESULTS = 8;
const MAX_API_INGREDIENTS = 15;

/* ---------- 2. Trạng thái: nguồn dữ liệu duy nhất của giao diện ---------- */
let recipes = [];
let checked = new Set(); // nguyên liệu đã chuẩn bị xong trong checklist
let selected = new Set(); // id các món đang chọn để chuẩn bị nguyên liệu
let isLoaded = false; // chỉ cho ghi dữ liệu khi đã tải thành công
let apiDrinks = []; // kết quả tìm kiếm API gần nhất
let apiRequestId = 0; // số thứ tự lượt tìm, để bỏ qua phản hồi đến trễ
let toastTimer;
const filters = { search: '', category: ALL, difficulty: 'all', favorite: false, sort: 'new' };

/* ---------- 3. Hàm tiện ích ---------- */
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

// Mọi dữ liệu người dùng hoặc API phải đi qua hàm này trước khi vào innerHTML
function escapeHTML(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (char) => map[char]);
}

// "Trà Đào" → "tra dao": gõ có dấu hay không dấu đều tìm được
function normalizeText(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd');
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function formatTime(minutes) {
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} giờ` : `${hours} giờ ${rest} phút`;
}

// Date.now() có thể trùng khi thêm nhanh liên tiếp → luôn lớn hơn id lớn nhất đang có
function createId() {
  return recipes.reduce((max, recipe) => Math.max(max, recipe.id + 1), Date.now());
}

function findRecipe(id) {
  return recipes.find((recipe) => recipe.id === id);
}

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  // popover nằm ở lớp trên cùng nên vẫn thấy khi một <dialog> đang mở
  if (node.matches(':popover-open')) node.hidePopover();
  node.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.hidePopover(), 3500);
}

/* ---------- 4. localStorage ---------- */
// Trả về false khi trình duyệt không cho lưu (đầy bộ nhớ, chế độ riêng tư…)
function saveToStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn('Không ghi được localStorage:', error);
    return false;
  }
}

function readArray(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return Array.isArray(data) ? data : null;
  } catch {
    return null; // chuỗi JSON hỏng → coi như chưa có dữ liệu
  }
}

function persist() {
  return saveToStorage(KEY, recipes);
}

function persistShopping() {
  return saveToStorage(SHOP_KEY, [...selected]);
}

// Dùng sau mỗi thay đổi: lưu, vẽ lại, rồi báo đúng kết quả cho người dùng
function commit(message) {
  const saved = [persist(), persistShopping(), persistFeatures()].every(Boolean);
  renderAll();
  toast(saved ? message : 'Đã thay đổi nhưng trình duyệt không lưu được; dữ liệu sẽ mất khi tải lại trang.');
}

/* ---------- 5. Tải dữ liệu ban đầu ---------- */
function setLoading(message, retry = false) {
  const status = $('#load-status');
  status.hidden = false;
  status.textContent = message;
  if (!retry) {
    // Khung xương giữ chỗ trong lúc chờ dữ liệu
    $('#recipe-grid').innerHTML = '<div class="skeleton" aria-hidden="true"></div>'.repeat(5);
    return;
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mini';
  button.textContent = 'Thử lại';
  button.addEventListener('click', loadRecipes);
  status.append(button);
}

async function fetchStarterRecipes() {
  const res = await fetch(DATA_URL);
  if (!res.ok) throw new Error(`Không tải được JSON (HTTP ${res.status})`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Dữ liệu JSON không hợp lệ');
  return data;
}

function isRecipe(value) {
  return typeof value?.name === 'string' && Number.isFinite(value.id) && Array.isArray(value.ingredients);
}

// Dữ liệu lưu từ phiên bản cũ chưa có đánh giá → bổ sung giá trị mặc định
function normalizeRecipe(recipe) {
  return { ...recipe, review: { rating: 0, note: '', tried: false, ...recipe.review } };
}

async function loadRecipes() {
  setLoading('Đang tải công thức...');
  try {
    const stored = readArray(KEY)?.filter(isRecipe);
    recipes = (stored ?? (await fetchStarterRecipes())).map(normalizeRecipe);
    // Bỏ các id đã chọn mà công thức không còn tồn tại
    selected = new Set((readArray(SHOP_KEY) ?? []).filter((id) => findRecipe(id)));
    isLoaded = true;
    persist();
    $('#load-status').hidden = true;
  } catch (error) {
    console.error('Lỗi tải dữ liệu:', error);
    setLoading(`Lỗi tải dữ liệu: ${error.message}.`, true);
  }
  renderAll();
}

// Tải JSON xong mới thay dữ liệu cũ: nếu lỗi, công thức của người dùng còn nguyên
async function resetRecipes() {
  if (!confirm('Khôi phục công thức mẫu? Các thay đổi cá nhân sẽ bị xóa.')) return;
  try {
    recipes = (await fetchStarterRecipes()).map(normalizeRecipe);
    selected.clear();
    checked.clear();
    menus.forEach((menu) => {
      menu.recipeIds = menu.recipeIds.filter(findRecipe);
    });
    isLoaded = true;
    $('#load-status').hidden = true;
    commit('Đã khôi phục dữ liệu mẫu.');
  } catch (error) {
    toast(`Chưa khôi phục được: ${error.message}. Dữ liệu hiện tại vẫn được giữ.`);
  }
}

/* ---------- 6. Lọc và sắp xếp ---------- */
function filteredRecipes() {
  const query = normalizeText(filters.search);
  const result = recipes.filter((recipe) => {
    const searchable = normalizeText(`${recipe.name} ${recipe.ingredients.join(' ')}`);
    return (
      searchable.includes(query) &&
      (filters.category === ALL || recipe.category === filters.category) &&
      (filters.difficulty === 'all' || recipe.difficulty === filters.difficulty) &&
      (!filters.favorite || recipe.favorite)
    );
  });

  // filter() đã tạo mảng mới nên sort() không làm đổi thứ tự của recipes
  switch (filters.sort) {
    case 'name':
      return result.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    case 'time':
      return result.sort((a, b) => a.time - b.time);
    default:
      return result.sort((a, b) => b.id - a.id);
  }
}

function resetFilters() {
  Object.assign(filters, { search: '', category: ALL, difficulty: 'all', favorite: false });
  $('#search').value = '';
  $('#difficulty').value = 'all';
  $('#only-favorites').checked = false;
}

/* ---------- 7. Render ---------- */
function renderStats() {
  const favorite = recipes.filter((recipe) => recipe.favorite).length;
  const quick = recipes.filter((recipe) => recipe.time <= 30).length;
  const totalTime = recipes.reduce((sum, recipe) => sum + recipe.time, 0);
  const average = recipes.length === 0 ? 0 : Math.round(totalTime / recipes.length);
  const values = [
    ['Công thức', recipes.length, 'trong sổ tay'],
    ['Yêu thích', favorite, 'đã đánh dấu'],
    ['Pha nhanh', quick, '≤ 30 phút'],
    ['Trung bình', formatTime(average), 'mỗi công thức'],
  ];
  $('#stats').innerHTML = values
    .map(
      ([label, value, detail]) => `
      <div class="stat"><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`,
    )
    .join('');
}

function renderCategories() {
  $('#categories').innerHTML = CATEGORIES.map((category) => {
    const active = filters.category === category;
    return `<button type="button" class="chip ${active ? 'active' : ''}"
      data-category="${escapeHTML(category)}" aria-pressed="${active}">${escapeHTML(category)}</button>`;
  }).join('');
}

// Ảnh hỏng được thay bằng emoji ở handleImageError()
function createPhoto(recipe) {
  const emoji = escapeHTML(recipe.emoji || '🍹');
  if (!recipe.image) return `<span class="drink-illustration">${emoji}</span>`;
  return `<img src="${escapeHTML(recipe.image)}" alt="${escapeHTML(recipe.name)}" loading="lazy" data-emoji="${emoji}">`;
}

// Nhãn phụ trên ảnh: mỗi món có nhiều nhất một nhãn, xét theo thứ tự ưu tiên
function getBadge(recipe) {
  if (recipe.review.rating >= 4) return 'Best Choice';
  if (recipe.difficulty === 'Khó') return 'Premium';
  if (recipe.difficulty === 'Dễ' && recipe.time <= 10) return 'Easy Mix';
  return '';
}

function renderStars(rating) {
  return `<span class="stars" role="img" aria-label="${rating} trên 5 sao">${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</span>`;
}

function createCard(recipe) {
  const inList = selected.has(recipe.id);
  const name = escapeHTML(recipe.name);
  const badge = getBadge(recipe);
  return `
    <article class="recipe-card" data-id="${recipe.id}">
      <div class="card-image" data-action="open">
        ${createPhoto(recipe)}
        <span class="tag ${recipe.category === 'Cocktail' ? 'strong' : ''}">${escapeHTML(recipe.category)}</span>
        ${badge && `<span class="badge">${badge}</span>`}
        <button type="button" class="heart ${recipe.favorite ? 'active' : ''}" data-action="favorite"
          aria-label="Yêu thích ${name}" aria-pressed="${recipe.favorite}">${icon('heart')}</button>
      </div>
      <div class="card-body">
        <h3>${name}</h3>
        <div class="meta">
          <span>${icon('clock')}${formatTime(recipe.time)}</span>
          <span>${icon('gauge')}${escapeHTML(recipe.difficulty)}</span>
          <span>${icon('leaf')}${recipe.ingredients.length} nguyên liệu</span>
        </div>
        <p>${escapeHTML(recipe.cuisine)}, ${recipe.servings} ly
          ${recipe.review.rating ? renderStars(recipe.review.rating) : recipe.review.tried ? '<span class="tried">Đã thử</span>' : ''}</p>
        <div class="card-bottom">
          <button type="button" class="btn dark" data-action="detail">Xem công thức</button>
          <button type="button" class="mini ${inList ? 'selected' : ''}" data-action="shopping"
            aria-pressed="${inList}">${inList ? 'Đã chọn' : 'Mua nguyên liệu'}</button>
          <button type="button" class="mini square" data-action="edit" aria-label="Sửa ${name}" title="Sửa">${icon('pen')}</button>
          <button type="button" class="mini square danger" data-action="delete" aria-label="Xóa ${name}" title="Xóa">${icon('trash')}</button>
        </div>
      </div>
    </article>`;
}

function renderList() {
  const result = filteredRecipes();
  $('#recipe-grid').innerHTML = result.map(createCard).join('');
  $('#result-count').textContent = `Hiển thị ${result.length}/${recipes.length} công thức`;
  $('#empty').hidden = !isLoaded || result.length > 0;
}

// Gộp các dòng nguyên liệu giống nhau và đếm số lần xuất hiện
function countIngredients(chosen) {
  const lines = chosen.flatMap((recipe) => recipe.ingredients);
  const counts = lines.reduce((map, label) => {
    const key = label.toLocaleLowerCase('vi');
    const item = map.get(key) ?? { label, count: 0 };
    return map.set(key, { ...item, count: item.count + 1 });
  }, new Map());
  return [...counts.values()];
}

function renderShopping() {
  const chosen = recipes.filter((recipe) => selected.has(recipe.id));
  const items = countIngredients(chosen);
  // Bỏ dấu tích của nguyên liệu không còn trong danh sách
  const keys = items.map(({ label }) => label.toLocaleLowerCase('vi'));
  checked = new Set([...checked].filter((key) => keys.includes(key)));
  const percent = items.length === 0 ? 0 : Math.round((checked.size / items.length) * 100);

  const chosenHTML = chosen
    .map(
      (recipe) =>
        `<label><input type="checkbox" data-shop-id="${recipe.id}" checked> ${escapeHTML(recipe.name)}</label>`,
    )
    .join('');
  const itemsHTML = items
    .map(({ label, count }, i) => {
      const note = count > 1 ? ` <small>(xuất hiện ${count} lần)</small>` : '';
      return `<li><label><input type="checkbox" data-buy="${escapeHTML(keys[i])}"
        ${checked.has(keys[i]) ? 'checked' : ''}><span>${escapeHTML(label)}${note}</span></label></li>`;
    })
    .join('');

  $('#shopping-list').innerHTML = `
    <div class="shopping-box">
      <h3>Đồ uống sẽ pha (${chosen.length})</h3>
      ${chosenHTML || '<p>Chưa chọn đồ uống. Bấm “Mua nguyên liệu” trên một món để bắt đầu.</p>'}
    </div>
    <div class="shopping-box receipt">
      <h3>Nguyên liệu cần chuẩn bị (${items.length})</h3>
      <div class="buy-progress"><div class="track" role="progressbar" aria-label="Tiến độ chuẩn bị"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div>
        <strong>${checked.size}/${items.length}</strong></div>
      ${itemsHTML ? `<ul>${itemsHTML}</ul>` : '<p>Danh sách đang trống.</p>'}
      ${items.length > 0 && percent === 100 ? '<p class="done">Đã đủ nguyên liệu, bắt đầu pha thôi.</p>' : ''}
      <small>Đơn vị được giữ theo công thức gốc; hãy cộng số lượng thực tế khi mua.</small>
    </div>`;
  $('#clear-shopping').disabled = chosen.length === 0;
}

function toggleBought(key, isBought) {
  if (isBought) checked.add(key);
  else checked.delete(key);
  commit(`Đã chuẩn bị ${checked.size} nguyên liệu.`);
  // Danh sách vừa vẽ lại → trả focus về đúng ô vừa tích
  $$('[data-buy]').find((box) => box.dataset.buy === key)?.focus({ preventScroll: true });
}

function renderAll() {
  renderStats();
  renderCategories();
  renderList();
  renderShopping();
  renderFeatures(); // các khối trong features.js
}

// Tách phần hướng dẫn thành từng bước theo câu
function createSteps(text) {
  const steps = text.split(/(?<=[.!?])\s+|\n+/).filter((step) => step.trim() !== '');
  if (steps.length === 0) return '<p class="instructions">Chưa có hướng dẫn. Bấm Sửa để bổ sung.</p>';
  return `<ol class="instructions">${steps.map((step) => `<li>${escapeHTML(step)}</li>`).join('')}</ol>`;
}

// Ghi rõ nguồn ảnh và giới hạn dữ liệu API trong chi tiết, không gắn giấy phép chưa xác minh.
function recipeSource(recipe) {
  if (recipe.apiId) {
    const id = encodeURIComponent(String(recipe.apiId));
    return `<p class="recipe-source"><a href="https://www.thecocktaildb.com/api/json/v1/1/lookup.php?i=${id}" target="_blank" rel="noopener noreferrer">Nguồn công thức: TheCocktailDB · ${escapeHTML(recipe.apiId)}</a>. Thời gian, độ khó và số ly là giá trị khởi tạo ước lượng, có thể sửa.</p>`;
  }
  return '';
}
function imageSource(recipe) {
  const source = recipe.image || '';
  if (/^assets\/drinks\//.test(source)) return 'Ảnh minh họa được tạo bằng công cụ AI, không phải ảnh chụp.';
  if (source.startsWith('data:image/')) return 'Ảnh do người dùng chọn từ máy.';
  if (source.startsWith('https://www.thecocktaildb.com/') || source.startsWith('https://thecocktaildb.com/')) return 'Ảnh do TheCocktailDB cung cấp; không mặc định là ảnh giấy phép tự do.';
  if (/^https?:\/\//.test(source)) return 'Ảnh liên kết do người dùng cung cấp; cần kiểm tra quyền sử dụng.';
  return source ? 'Ảnh cục bộ do người dùng cung cấp.' : 'Chưa có ảnh.';
}

function showDetail(id) {
  const recipe = findRecipe(id);
  if (!recipe) return;
  $('#detail-content').innerHTML = `
    <div class="detail-img">${createPhoto(recipe)}</div>
    <div class="detail-head">
      <span class="tag">${escapeHTML(recipe.category)}</span>
      <h2 id="detail-title">${escapeHTML(recipe.name)}</h2>
      <div class="detail-info">
        <span>${icon('clock')}${formatTime(recipe.time)}</span>
        <span>${icon('gauge')}Độ khó: ${escapeHTML(recipe.difficulty)}</span>
        <span>${icon('globe')}${escapeHTML(recipe.cuisine)}</span>
      </div>
      <p class="recipe-source">${escapeHTML(imageSource(recipe))}</p>
      ${recipeSource(recipe)}
      <div class="detail-actions">
        <button type="button" class="btn dark" data-detail-shop="${recipe.id}">${icon('cart')}
          ${selected.has(recipe.id) ? 'Bỏ khỏi danh sách mua' : 'Mua nguyên liệu'}</button>
        <button type="button" class="btn light" data-print>${icon('print')}In công thức</button>
      </div>
    </div>
    <section class="detail-ingredients">
      <h3>Nguyên liệu</h3>
      <div class="stepper" role="group" aria-label="Số ly cần pha">
        <button type="button" data-serving="-1" aria-label="Bớt một ly">${icon('minus')}</button>
        <output id="serving-count"></output>
        <button type="button" data-serving="1" aria-label="Thêm một ly">${icon('plus')}</button>
      </div>
      <ul class="detail-list" id="detail-list"></ul>
    </section>
    <section class="detail-steps">
      <h3>Cách pha</h3>
      ${createSteps(recipe.instructions ?? '')}
    </section>
    <aside class="detail-side">
      ${createTimerBox(recipe)}
      ${createMenuPicker(recipe)}
      ${createReviewForm(recipe)}
    </aside>`;
  openDetailFeatures(recipe);
  if (!$('#detail-dialog').open) $('#detail-dialog').showModal();
  $('#detail-dialog').scrollTop = 0;
}

/* ---------- 8. Form thêm / sửa ---------- */
function showErrors(errors) {
  $$('#recipe-form .error').forEach((node) => {
    const key = node.dataset.error;
    const field = $('#recipe-form').elements.namedItem(key);
    node.textContent = errors[key] ?? '';
    field.classList.toggle('invalid', key in errors);
    field.setAttribute('aria-invalid', String(key in errors));
  });
}

function openForm(id = null) {
  if (!isLoaded) {
    toast('Hãy tải được dữ liệu trước khi thêm công thức.');
    return;
  }
  const form = $('#recipe-form');
  form.reset();
  showErrors({});
  $('#recipe-id').value = ''; // reset() không xóa giá trị của ô ẩn
  $('#form-title').textContent = 'Thêm công thức';

  let uploaded = '';
  const recipe = id === null ? null : findRecipe(id);
  if (recipe) {
    $('#form-title').textContent = 'Chỉnh sửa công thức';
    ['id', 'name', 'category', 'cuisine', 'time', 'difficulty', 'servings', 'instructions', 'image'].forEach(
      (key) => {
        form.elements.namedItem(key).value = recipe[key] ?? '';
      },
    );
    $('#ingredients').value = recipe.ingredients.join('\n');
    // Ảnh tải từ máy là chuỗi data: rất dài → giữ ở ô ẩn, không đưa vào ô đường dẫn
    if (recipe.image?.startsWith('data:')) {
      uploaded = recipe.image;
      $('#image').value = '';
    }
  }
  setUploadedImage(uploaded);
  $('#servings-output').textContent = $('#servings').value;
  $('#form-dialog').showModal();
}

function readForm() {
  const formData = new FormData($('#recipe-form'));
  const text = (key) => String(formData.get(key) ?? '').trim();
  return {
    id: text('id') === '' ? null : Number(text('id')),
    name: text('name'),
    category: text('category'),
    cuisine: text('cuisine'),
    time: Number(text('time')),
    difficulty: text('difficulty'),
    servings: Number(text('servings')),
    ingredients: text('ingredients')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    instructions: text('instructions'),
    image: text('imageData') || text('image'),
  };
}

function validateRecipe(data) {
  const errors = {};
  if (data.name.length < 2) errors.name = 'Tên phải có ít nhất 2 ký tự.';
  if (!CATEGORIES.slice(1).includes(data.category)) errors.category = 'Hãy chọn loại đồ uống.';
  if (!CUISINES.includes(data.cuisine)) errors.cuisine = 'Hãy chọn phong cách.';
  if (!Number.isInteger(data.time) || data.time < 1 || data.time > 1440) {
    errors.time = 'Thời gian phải là số nguyên từ 1 đến 1440 phút.';
  }
  if (!DIFFICULTIES.includes(data.difficulty)) errors.difficulty = 'Hãy chọn độ khó.';
  if (!Number.isInteger(data.servings) || data.servings < 1 || data.servings > 10) errors.servings = 'Số ly phải từ 1 đến 10.';
  if (data.ingredients.length === 0) errors.ingredients = 'Nhập ít nhất một nguyên liệu.';
  if (data.image !== '' && !/^(https?:\/\/|assets\/|data:image\/)/.test(data.image)) {
    errors.image = 'Đường dẫn phải bắt đầu bằng http://, https:// hoặc assets/.';
  }
  return errors;
}

function saveRecipe(event) {
  event.preventDefault();
  const data = readForm();
  const errors = validateRecipe(data);
  if (!errors.name && recipes.some((recipe) => recipe.id !== data.id && normalizeText(recipe.name) === normalizeText(data.name))) {
    errors.name = 'Sổ tay đã có đồ uống trùng tên.';
  }
  showErrors(errors);
  if (Object.keys(errors).length > 0) {
    $('#recipe-form .invalid').focus(); // đưa con trỏ tới ô sai đầu tiên
    return;
  }

  $('#form-dialog').close();
  if (data.id === null) {
    recipes.push(normalizeRecipe({ ...data, id: createId(), favorite: false, emoji: '🍹' }));
    resetFilters(); // tránh trường hợp món mới bị bộ lọc cũ che mất
    commit(`Đã thêm “${data.name}”.`);
  } else {
    Object.assign(findRecipe(data.id), data); // favorite, emoji, apiId được giữ nguyên
    commit(`Đã cập nhật “${data.name}”.`);
  }
}

/* ---------- 9. Thao tác trên từng công thức ---------- */
function deleteRecipe(id) {
  const recipe = findRecipe(id);
  if (!recipe || !confirm(`Xóa “${recipe.name}” khỏi sổ tay?`)) return;
  recipes = recipes.filter((item) => item.id !== id);
  selected.delete(id);
  menus.forEach((menu) => {
    menu.recipeIds = menu.recipeIds.filter((item) => item !== id);
  });
  commit(`Đã xóa “${recipe.name}”.`);
}

function toggleFavorite(id) {
  const recipe = findRecipe(id);
  recipe.favorite = !recipe.favorite;
  commit(recipe.favorite ? `Đã thích “${recipe.name}”.` : `Đã bỏ thích “${recipe.name}”.`);
}

function toggleShopping(id) {
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  commit('Đã cập nhật danh sách mua.');
}

// Event delegation: một listener trên grid xử lý mọi nút của mọi card
function handleCardClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = Number(button.closest('[data-id]').dataset.id); // dataset luôn là chuỗi
  const { action } = button.dataset;

  switch (action) {
    case 'favorite':
      toggleFavorite(id);
      break;
    case 'shopping':
      toggleShopping(id);
      break;
    case 'detail':
    case 'open':
      showDetail(id);
      return;
    case 'edit':
      openForm(id);
      return;
    case 'delete':
      deleteRecipe(id);
      return;
    default:
      return;
  }
  // Card vừa được vẽ lại → trả focus về đúng nút cho người dùng bàn phím
  $(`[data-id="${id}"] [data-action="${action}"]`)?.focus({ preventScroll: true });
}

// Sự kiện error của ảnh không nổi bọt nên được bắt ở pha capture
function handleImageError(event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.dataset.emoji) return;
  const fallback = document.createElement('span');
  fallback.className = 'drink-illustration';
  fallback.textContent = image.dataset.emoji;
  image.replaceWith(fallback);
}

/* ---------- 10. Public API: TheCocktailDB ---------- */
// API trả strIngredient1…15 và strMeasure1…15 thành từng thuộc tính rời
function getDrinkIngredients(drink) {
  return Array.from({ length: MAX_API_INGREDIENTS }, (_, i) => {
    const name = (drink[`strIngredient${i + 1}`] ?? '').trim();
    const measure = (drink[`strMeasure${i + 1}`] ?? '').trim();
    return name && `${measure} ${name}`.trim();
  }).filter(Boolean);
}

// Đổi một kết quả API về đúng cấu trúc công thức của BrewBox
function convertCocktail(drink) {
  const ingredients = getDrinkIngredients(drink);
  return {
    id: createId(),
    apiId: drink.idDrink,
    name: drink.strDrink,
    // "Optional alcohol" vẫn xếp vào Cocktail để không gợi ý nhầm món có cồn
    category: drink.strAlcoholic === 'Non alcoholic' ? 'Mocktail' : 'Cocktail',
    cuisine: 'Khác', // API không cho biết quốc gia
    time: 15, // API không có thời gian, độ khó, số ly → giá trị ước lượng, sửa được
    difficulty: ingredients.length > 5 ? 'Vừa' : 'Dễ',
    servings: 1,
    favorite: false,
    ingredients,
    instructions: drink.strInstructions ?? '',
    image: drink.strDrinkThumb ?? '',
    emoji: '🍹',
  };
}

function createApiCard(drink) {
  const imported = recipes.some((recipe) => recipe.apiId === drink.idDrink);
  const image = drink.strDrinkThumb && `${drink.strDrinkThumb}/preview`; // bản ảnh nhỏ
  return `
    <article class="api-card">
      <div class="api-photo">${createPhoto({ name: drink.strDrink, image })}</div>
      <div class="api-body">
        <h3>${escapeHTML(drink.strDrink)}</h3>
        <p>${escapeHTML(drink.strCategory)}, ${escapeHTML(drink.strAlcoholic)}<br>
          ${getDrinkIngredients(drink).length} nguyên liệu</p>
        <button type="button" class="btn dark" data-import="${escapeHTML(drink.idDrink)}"
          ${imported ? 'disabled' : ''}>${imported ? 'Đã thêm' : 'Thêm vào BrewBox'}</button>
      </div>
    </article>`;
}

function renderApiResults() {
  $('#api-results').innerHTML = apiDrinks.map(createApiCard).join('');
}

async function searchAPI(event) {
  event.preventDefault();
  const query = $('#api-query').value.trim();
  if (query === '') return;

  apiRequestId += 1;
  const requestId = apiRequestId;
  const status = $('#api-status');
  status.textContent = 'Đang tìm đồ uống...';
  apiDrinks = [];
  $('#api-results').innerHTML = '<div class="skeleton" aria-hidden="true"></div>'.repeat(4);

  try {
    const res = await fetch(API_URL + encodeURIComponent(query));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (requestId !== apiRequestId) return; // đã có lượt tìm mới hơn

    // Không có kết quả: { "drinks": null }
    apiDrinks = Array.isArray(data.drinks) ? data.drinks.slice(0, MAX_API_RESULTS) : [];
    status.textContent =
      apiDrinks.length === 0
        ? `Không có kết quả cho “${query}”. Hãy thử từ khóa tiếng Anh khác.`
        : `Hiển thị ${apiDrinks.length} công thức cho “${query}”.`;
    renderApiResults();
  } catch (error) {
    if (requestId !== apiRequestId) return;
    console.warn('Lỗi gọi TheCocktailDB:', error);
    renderApiResults(); // xóa khung chờ
    status.innerHTML = `Không tải được dữ liệu trực tuyến (${escapeHTML(error.message)}).
      Kiểm tra Internet rồi thử lại. <button type="button" class="mini" data-retry>Thử lại</button>`;
  }
}

function importDrink(id) {
  const drink = apiDrinks.find((item) => item.idDrink === id);
  if (!drink || !isLoaded) return;
  recipes.push(normalizeRecipe(convertCocktail(drink)));
  commit(`Đã thêm “${drink.strDrink}” vào BrewBox.`);
  renderApiResults(); // nút chuyển thành "Đã thêm"
}

/* ---------- 11. Đăng ký sự kiện ---------- */
function bindFilterEvents() {
  $('#search').addEventListener('input', (event) => {
    filters.search = event.target.value.trim();
    renderList();
  });
  $('#difficulty').addEventListener('change', (event) => {
    filters.difficulty = event.target.value;
    renderList();
  });
  $('#sort').addEventListener('change', (event) => {
    filters.sort = event.target.value;
    renderList();
  });
  $('#only-favorites').addEventListener('change', (event) => {
    filters.favorite = event.target.checked;
    renderList();
  });
  $('#categories').addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    filters.category = button.dataset.category;
    renderCategories();
    renderList();
    $('#categories .active').focus();
  });
  $('#clear-filters').addEventListener('click', () => {
    resetFilters();
    renderCategories();
    renderList();
    $('#search').focus();
  });
}

function bindFormEvents() {
  $('#open-form').addEventListener('click', () => openForm());
  $('#recipe-form').addEventListener('submit', saveRecipe);
  // Sửa ô nào thì lỗi của riêng ô đó biến mất
  $('#recipe-form').addEventListener('input', (event) => {
    const field = event.target;
    const error = $(`[data-error="${field.name}"]`);
    if (!error) return;
    error.textContent = '';
    field.classList.remove('invalid');
    field.setAttribute('aria-invalid', 'false');
  });
  $('#servings').addEventListener('input', (event) => {
    $('#servings-output').textContent = event.target.value;
  });
}

function bindEvents() {
  bindFilterEvents();
  bindFormEvents();
  $('#recipe-grid').addEventListener('click', handleCardClick);
  $('#reset-data').addEventListener('click', resetRecipes);
  document.addEventListener('error', handleImageError, true);

  $('#detail-content').addEventListener('click', (event) => {
    const button = event.target.closest('[data-detail-shop]');
    if (!button) return;
    $('#detail-dialog').close();
    toggleShopping(Number(button.dataset.detailShop));
  });
  $('#shopping-list').addEventListener('change', (event) => {
    const { shopId, buy } = event.target.dataset;
    if (buy === undefined) toggleShopping(Number(shopId));
    else toggleBought(buy, event.target.checked);
  });
  $('#clear-shopping').addEventListener('click', () => {
    selected.clear();
    commit('Đã bỏ chọn tất cả.');
  });

  $('#api-form').addEventListener('submit', searchAPI);
  $('#api-status').addEventListener('click', (event) => {
    if (event.target.closest('[data-retry]')) $('#api-form').requestSubmit();
  });
  $('#api-results').addEventListener('click', (event) => {
    const button = event.target.closest('[data-import]');
    if (button) importDrink(button.dataset.import);
  });

  // Phím Esc do <dialog> tự xử lý; ở đây thêm nút × / Hủy và bấm ra vùng nền
  $$('[data-close]').forEach((button) => {
    button.addEventListener('click', () => button.closest('dialog').close());
  });
  $('#detail-dialog').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });

  // Phím / đưa con trỏ vào ô tìm kiếm, trừ khi đang gõ hoặc đang mở hộp thoại
  document.addEventListener('keydown', (event) => {
    const isBusy = event.target.closest('input, textarea, select') || $('dialog[open]');
    if (event.key !== '/' || isBusy) return;
    event.preventDefault();
    $('#search').focus();
  });
}
