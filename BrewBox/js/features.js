/* =========================================================
   BrewBox — features.js
   Tính năng mở rộng: đồ uống hôm nay, đổi khẩu phần, có gì pha nấy,
   thực đơn, hẹn giờ, đánh giá, thống kê, ảnh từ máy, in, sao lưu JSON.
   Nạp sau app.js nên dùng được recipes, commit(), toast(), $…
   ========================================================= */
'use strict';

/* ---------- 1. Hằng số và trạng thái ---------- */
const MENU_KEY = 'brewbox-menus-v1';
const CHECK_KEY = 'brewbox-checked-v1';
const PANTRY_KEY = 'brewbox-pantry-v1';
const TODAY_KEY = 'brewbox-today-v1';
const OCCASIONS = ['Cuối tuần', 'Sinh nhật', 'Ngày Tết', 'Bữa sáng', 'Họp mặt', 'Khác'];
const MAX_SERVINGS = 30;
const IMAGE_WIDTH = 720; // ảnh tải lên được thu về rộng tối đa 720px
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const UNITS =
  'g|kg|ml|l|lít|túi|quả|trái|nhánh|lá|lát|hũ|củ|muỗng|thìa|thanh|miếng|viên|ly|cup|cups|oz|cl|tsp|tbsp|dash|shot|shots|part|parts';
const STAPLES = ['đá viên', 'nước lọc', 'nước nóng', 'nước ấm']; // coi như lúc nào cũng có
// Từ ghép dễ nhầm: có "chanh" không có nghĩa là có "chanh dây"
const COMPOUNDS = ['chanh dây', 'sữa chua', 'sữa đặc', 'dưa hấu'];

let menus = []; // [{ id, name, occasion, recipeIds }]
let pantry = new Set(); // nguyên liệu người dùng đang có
let editingMenuId = null;
let today = null; // { date, id } món của hôm nay
let detail = { id: null, servings: 1 }; // món đang mở và số ly đang chọn
let timer = null; // { name, total, remaining, endAt, tick }

function persistFeatures() {
  return [
    saveToStorage(MENU_KEY, menus),
    saveToStorage(CHECK_KEY, [...checked]),
    saveToStorage(PANTRY_KEY, [...pantry]),
  ].every(Boolean);
}

/* ---------- 2. Đồ uống hôm nay ---------- */
function getDateKey() {
  return new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD theo giờ máy
}

function isAlcoholFree(recipe) {
  return recipe.category !== 'Cocktail';
}

// Chọn ngẫu nhiên một món không cồn, khác món đang hiện
function pickDrinkOfDay() {
  const options = recipes.filter((recipe) => isAlcoholFree(recipe) && recipe.id !== today?.id);
  const pick = options[Math.floor(Math.random() * options.length)];
  if (pick) today = { date: getDateKey(), id: pick.id };
  saveToStorage(TODAY_KEY, today);
}

function renderSpotlight() {
  const current = findRecipe(today?.id);
  if (!current || !isAlcoholFree(current) || today.date !== getDateKey()) pickDrinkOfDay();
  const recipe = findRecipe(today?.id);
  if (!recipe) {
    $('#spotlight').innerHTML = '<p class="spotlight-empty">Thêm một món không cồn để nhận gợi ý mỗi ngày.</p>';
    return;
  }
  $('#spotlight').innerHTML = `
    ${createPhoto(recipe).replace('loading="lazy"', '')}
    <div class="spotlight-card">
      <p>Đồ uống hôm nay</p>
      <h2>${escapeHTML(recipe.name)}</h2>
      <p class="spotlight-text">Từ ${escapeHTML(recipe.ingredients.slice(0, 3).map(getIngredientName).join(', '))}. Pha trong ${formatTime(recipe.time)}.</p>
      <div><button type="button" class="btn gold" data-today="view">Xem chi tiết</button>
      <button type="button" class="btn ghost" data-today="change">${icon('shuffle')}Đổi món</button></div>
    </div>`;
}

function renderMenuIndex() {
  $('#menu-index').innerHTML = CATEGORIES.slice(1)
    .map((category) => {
      const count = recipes.filter((recipe) => recipe.category === category).length;
      return `<li><button type="button" data-index="${escapeHTML(category)}">
        <span>${escapeHTML(category)}</span><i></i><span>${count} món</span></button></li>`;
    })
    .join('');
}

/* ---------- 3. Điều chỉnh khẩu phần ---------- */
// "1 1/2" → 1.5; "0,5" → 0.5; "3/4" → 0.75
function parseAmount(text) {
  return text
    .trim()
    .split(/\s+/)
    .reduce((sum, part) => {
      const [top, bottom = 1] = part.replace(',', '.').split('/').map(Number);
      return sum + top / bottom;
    }, 0);
}

function formatAmount(number) {
  return number.toLocaleString('vi-VN', { maximumFractionDigits: number < 10 ? 2 : 1 });
}

// Nhân các số ở đầu dòng với hệ số; dòng không có số ("Đá viên") giữ nguyên
function scaleIngredient(line, factor) {
  if (factor === 1) return line;
  const amount = String.raw`\d+(?:[.,]\d+)?(?:\/\d+)?(?:\s+\d+\/\d+)?`;
  const pattern = new RegExp(`^(${amount})(?:(\\s*[-–]\\s*)(${amount}))?`);
  return line.replace(pattern, (match, from, dash, to) => {
    const first = formatAmount(parseAmount(from) * factor);
    return to ? `${first}${dash}${formatAmount(parseAmount(to) * factor)}` : first;
  });
}

function renderServings() {
  const recipe = findRecipe(detail.id);
  const factor = detail.servings / recipe.servings;
  $('#serving-count').textContent = `${detail.servings} ly`;
  $('#detail-list').innerHTML = recipe.ingredients
    .map((line) => `<li>${escapeHTML(scaleIngredient(line, factor))}</li>`)
    .join('');
  $('[data-serving="-1"]').disabled = detail.servings <= 1;
  $('[data-serving="1"]').disabled = detail.servings >= MAX_SERVINGS;
}

/* ---------- 4. Có gì pha nấy ---------- */
// "30 ml siro đào" → "siro đào"
function getIngredientName(line) {
  const amount = new RegExp(`^[\\d.,/\\s–-]+(?:(?:${UNITS})(?=\\s))?\\s*`, 'i');
  return line.toLocaleLowerCase('vi').replace(amount, '').trim() || line.toLocaleLowerCase('vi');
}

// Gõ có dấu thì so có dấu (dứa ≠ dừa); gõ không dấu thì so không dấu
function hasIngredient(name, item) {
  const plain = normalizeText(item) === item;
  const clean = (text) => (plain ? normalizeText(text) : text);
  const bare = COMPOUNDS.filter((word) => !clean(item).includes(clean(word))).reduce(
    (text, word) => text.replaceAll(clean(word), ''),
    clean(name),
  );
  return ` ${bare} `.includes(` ${clean(item)} `);
}

function findByPantry() {
  return recipes
    .map((recipe) => {
      const needed = recipe.ingredients.map(getIngredientName).filter((name) => !STAPLES.includes(name));
      const missing = needed.filter((name) => ![...pantry].some((item) => hasIngredient(name, item)));
      return { recipe, missing, matched: needed.length - missing.length };
    })
    .filter(({ matched }) => matched > 0)
    .sort((a, b) => a.missing.length - b.missing.length || b.matched - a.matched)
    .slice(0, 6);
}

// Các nguyên liệu xuất hiện nhiều nhất trong sổ công thức
function getCommonIngredients() {
  const counts = recipes
    .flatMap((recipe) => recipe.ingredients.map(getIngredientName))
    .filter((name) => !STAPLES.includes(name))
    .reduce((map, name) => map.set(name, (map.get(name) ?? 0) + 1), new Map());
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([name]) => name);
}

function renderFinder() {
  const options = [...new Set([...getCommonIngredients(), ...pantry])];
  $('#pantry').innerHTML = options
    .map(
      (name) => `<button type="button" class="chip ${pantry.has(name) ? 'active' : ''}"
        data-pantry="${escapeHTML(name)}" aria-pressed="${pantry.has(name)}">${escapeHTML(name)}</button>`,
    )
    .join('');
  $('#clear-pantry').disabled = pantry.size === 0;

  const results = findByPantry();
  const emptyText =
    pantry.size === 0
      ? 'Chọn ít nhất một nguyên liệu ở trên để xem món pha được.'
      : 'Chưa có món nào dùng những nguyên liệu này. Thử chọn thêm.';
  $('#finder-results').innerHTML =
    results
      .map(
        ({ recipe, missing }) => `
      <article class="${missing.length === 0 ? 'ready' : ''}" data-find="${recipe.id}">
        ${createPhoto(recipe)}
        <div><h3>${escapeHTML(recipe.name)}</h3>
          <p>${missing.length === 0 ? 'Đủ nguyên liệu, pha được ngay.' : `Còn thiếu: ${escapeHTML(missing.join(', '))}`}</p>
          <button type="button" class="mini" data-view>Xem công thức</button></div>
      </article>`,
      )
      .join('') || `<p class="muted">${emptyText}</p>`;
}

function addPantryItems(event) {
  event.preventDefault();
  const items = $('#pantry-input')
    .value.split(/[,;]/)
    .map((item) => item.trim().toLocaleLowerCase('vi'))
    .filter(Boolean);
  if (items.length === 0) return;
  pantry = new Set([...pantry, ...items]);
  $('#pantry-input').value = '';
  commit(`Đã thêm ${items.length} nguyên liệu đang có.`);
}

function togglePantry(name) {
  if (pantry.has(name)) pantry.delete(name);
  else pantry.add(name);
  persistFeatures();
  renderFinder();
  $$('[data-pantry]').find((button) => button.dataset.pantry === name)?.focus({ preventScroll: true });
}

/* ---------- 5. Thực đơn theo dịp ---------- */
function setMenuForm(menu = null) {
  editingMenuId = menu?.id ?? null;
  $('#menu-name').value = menu?.name ?? '';
  $('#menu-occasion').value = menu?.occasion ?? OCCASIONS[0];
  $('#menu-submit').textContent = menu ? 'Lưu thay đổi' : 'Tạo thực đơn';
  $('#menu-cancel').hidden = !menu;
  $('#menu-error').textContent = '';
}

function saveMenu(event) {
  event.preventDefault();
  const name = $('#menu-name').value.trim();
  const occasion = $('#menu-occasion').value;
  $('#menu-error').textContent = name.length < 2 ? 'Tên thực đơn cần ít nhất 2 ký tự.' : '';
  if (name.length < 2) {
    $('#menu-name').focus();
    return;
  }
  const current = menus.find((menu) => menu.id === editingMenuId);
  if (current) Object.assign(current, { name, occasion });
  else menus.push({ id: Date.now(), name, occasion, recipeIds: [] });
  setMenuForm();
  commit(current ? `Đã cập nhật thực đơn “${name}”.` : `Đã tạo thực đơn “${name}”.`);
}

function createMenuCard(menu) {
  const items = menu.recipeIds.map(findRecipe).filter(Boolean);
  const rest = recipes.filter((recipe) => !menu.recipeIds.includes(recipe.id));
  const rows = items
    .map(
      (recipe) => `<li><span>${escapeHTML(recipe.name)}</span><i></i><span>${formatTime(recipe.time)}</span>
        <button type="button" data-menu-do="drop" data-recipe="${recipe.id}"
          aria-label="Bỏ ${escapeHTML(recipe.name)} khỏi thực đơn">${icon('close')}</button></li>`,
    )
    .join('');
  return `
    <article class="menu-card" data-menu="${menu.id}">
      <p class="occasion">${escapeHTML(menu.occasion)}</p>
      <h3>${escapeHTML(menu.name)}</h3>
      <ul>${rows || '<li class="muted">Chưa có món nào.</li>'}</ul>
      <select data-menu-add aria-label="Thêm món vào ${escapeHTML(menu.name)}">
        <option value="">Thêm món vào thực đơn…</option>
        ${rest.map((recipe) => `<option value="${recipe.id}">${escapeHTML(recipe.name)}</option>`).join('')}
      </select>
      <div class="menu-actions">
        <button type="button" class="mini" data-menu-do="shop" ${items.length ? '' : 'disabled'}>Mua nguyên liệu</button>
        <button type="button" class="mini" data-menu-do="edit">Sửa</button>
        <button type="button" class="mini danger" data-menu-do="delete">Xóa</button>
      </div>
    </article>`;
}

function renderMenus() {
  $('#menu-list').innerHTML =
    menus.map(createMenuCard).join('') ||
    '<p class="muted">Chưa có thực đơn. Đặt tên và chọn dịp ở trên để tạo thực đơn đầu tiên.</p>';
}

function handleMenuClick(event) {
  const button = event.target.closest('[data-menu-do]');
  if (!button) return;
  const menu = menus.find((item) => item.id === Number(button.closest('[data-menu]').dataset.menu));
  switch (button.dataset.menuDo) {
    case 'drop':
      menu.recipeIds = menu.recipeIds.filter((id) => id !== Number(button.dataset.recipe));
      commit(`Đã bỏ món khỏi “${menu.name}”.`);
      break;
    case 'shop':
      menu.recipeIds.forEach((id) => selected.add(id));
      commit(`Đã đưa ${menu.recipeIds.length} món vào danh sách mua.`);
      $('#shopping').scrollIntoView();
      break;
    case 'edit':
      setMenuForm(menu);
      $('#menu-name').focus();
      break;
    case 'delete':
      if (!confirm(`Xóa thực đơn “${menu.name}”? Công thức vẫn được giữ.`)) return;
      menus = menus.filter((item) => item !== menu);
      if (editingMenuId === menu.id) setMenuForm();
      commit(`Đã xóa thực đơn “${menu.name}”.`);
      break;
    default:
  }
}

function addToMenu(menuId, recipeId) {
  const menu = menus.find((item) => item.id === menuId);
  if (!menu || menu.recipeIds.includes(recipeId)) return;
  menu.recipeIds.push(recipeId);
  commit(`Đã thêm “${findRecipe(recipeId).name}” vào “${menu.name}”.`);
}

function createMenuPicker(recipe) {
  const options = menus
    .filter((menu) => !menu.recipeIds.includes(recipe.id))
    .map((menu) => `<option value="${menu.id}">${escapeHTML(menu.name)}</option>`)
    .join('');
  if (!options) return '';
  return `<div class="side-box"><h3>${icon('menu')}Thêm vào thực đơn</h3>
    <select id="detail-menu" aria-label="Chọn thực đơn"><option value="">Chọn thực đơn…</option>${options}</select></div>`;
}

/* ---------- 6. Hẹn giờ ---------- */
function formatClock(seconds) {
  const pad = (number) => String(number).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const rest = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

function createTimerBox(recipe) {
  return `<div class="side-box"><h3>${icon('timer')}Hẹn giờ pha chế</h3>
    <form id="timer-form" class="timer-form">
      <input id="timer-minutes" type="number" min="1" max="1440" step="1" value="${recipe.time}" aria-label="Số phút hẹn giờ">
      <span>phút</span><button type="submit" class="btn dark">Bắt đầu</button>
    </form><div id="timer-inline" class="timer-inline"></div></div>`;
}

function renderTimer() {
  const html = timer
    ? `<strong role="timer">${formatClock(timer.remaining)}</strong><span>${escapeHTML(timer.name)}</span>
      <button type="button" data-timer="toggle" aria-label="${timer.tick ? 'Tạm dừng' : 'Tiếp tục'}">${icon(timer.tick ? 'pause' : 'play')}</button>
      <button type="button" data-timer="stop" aria-label="Hủy hẹn giờ">${icon('close')}</button>`
    : '';
  $('#timer-float').innerHTML = html;
  $('#timer-float').hidden = !timer;
  if ($('#timer-inline')) $('#timer-inline').innerHTML = html;
}

// Tính theo mốc kết thúc thay vì trừ dần: thẻ trình duyệt bị làm chậm vẫn đúng giờ
function updateTimer() {
  timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  if (timer.remaining > 0) {
    $$('[role="timer"]').forEach((node) => {
      node.textContent = formatClock(timer.remaining);
    });
    return;
  }
  const { name } = timer;
  stopTimer();
  playBeep();
  toast(`Hết giờ: “${name}” đã xong.`);
}

function runTimer() {
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.tick = setInterval(updateTimer, 250);
  renderTimer();
}

function startTimer(event) {
  event.preventDefault();
  const minutes = Number($('#timer-minutes').value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    toast('Số phút hẹn giờ phải là số nguyên từ 1 đến 1440.');
    return;
  }
  stopTimer();
  timer = { name: findRecipe(detail.id).name, remaining: minutes * 60, endAt: 0, tick: null };
  runTimer();
  toast(`Bắt đầu đếm ngược ${formatTime(minutes)}.`);
}

function stopTimer() {
  clearInterval(timer?.tick);
  timer = null;
  renderTimer();
}

function handleTimerClick(event) {
  const button = event.target.closest('[data-timer]');
  if (!button || !timer) return;
  if (button.dataset.timer === 'stop') {
    stopTimer();
    return;
  }
  if (timer.tick) {
    clearInterval(timer.tick);
    timer.tick = null;
    renderTimer();
  } else {
    runTimer();
  }
}

function playBeep() {
  try {
    const audio = new AudioContext();
    const sound = audio.createOscillator();
    const volume = audio.createGain();
    volume.gain.value = 0.15;
    sound.connect(volume).connect(audio.destination);
    sound.start();
    sound.stop(audio.currentTime + 0.6);
    sound.addEventListener('ended', () => audio.close());
  } catch (error) {
    console.warn('Không phát được âm báo:', error); // vẫn còn thông báo chữ
  }
}

/* ---------- 7. Đánh giá ---------- */
function createReviewForm(recipe) {
  const { rating, note, tried } = recipe.review;
  // Xếp ngược 5→1 để CSS tô được các sao đứng trước sao đang chọn
  const stars = [5, 4, 3, 2, 1]
    .map(
      (value) => `<input type="radio" name="rating" id="star-${value}" value="${value}" ${rating === value ? 'checked' : ''}>
        <label for="star-${value}" title="${value} sao"><span class="sr-only">${value} sao</span>★</label>`,
    )
    .join('');
  return `<form class="side-box" id="review-form">
    <h3>${icon('pen')}Đánh giá của bạn</h3>
    <fieldset class="star-input"><legend class="sr-only">Chấm điểm</legend>${stars}</fieldset>
    <textarea name="note" rows="2" maxlength="300" aria-label="Cảm nhận" placeholder="Vị thế nào, lần sau nên chỉnh gì?">${escapeHTML(note)}</textarea>
    <label class="tried-check"><input type="checkbox" name="tried" ${tried ? 'checked' : ''}> Đã thử món này</label>
    <button type="submit" class="btn dark">Lưu đánh giá</button></form>`;
}

function saveReview(event) {
  event.preventDefault();
  const formData = new FormData(event.target);
  const recipe = findRecipe(detail.id);
  const rating = Number(formData.get('rating') ?? 0);
  const note = formData.get('note').trim();
  const tried = formData.has('tried') || rating > 0; // đã chấm sao nghĩa là đã thử
  recipe.review = { rating, note, tried };
  event.target.elements.tried.checked = tried;
  commit(`Đã lưu đánh giá “${recipe.name}”.`);
}

/* ---------- 8. Thống kê ---------- */
function getGroupStats() {
  return CATEGORIES.slice(1).map((category) => {
    const group = recipes.filter((recipe) => recipe.category === category);
    const time = group.reduce((sum, recipe) => sum + recipe.time, 0);
    return { category, count: group.length, average: group.length ? Math.round(time / group.length) : 0 };
  });
}

function renderInsights() {
  const groups = getGroupStats();
  const max = Math.max(1, ...groups.map((group) => group.count));
  const tried = recipes.filter((recipe) => recipe.review.tried);
  const rated = recipes.filter((recipe) => recipe.review.rating > 0).sort((a, b) => b.review.rating - a.review.rating);
  const favorites = recipes.filter((recipe) => recipe.favorite);
  const byTime = [...recipes].sort((a, b) => a.time - b.time);
  const percent = recipes.length ? Math.round((tried.length / recipes.length) * 100) : 0;
  const nameList = (list) => escapeHTML(list.map((recipe) => recipe.name).join(', '));

  $('#insights-content').innerHTML = `
    <div class="group-chart">
      <h3>Số món theo nhóm</h3>
      ${groups
        .map(
          ({ category, count, average }) => `<div class="bar-row"><span>${escapeHTML(category)}</span>
            <div class="track"><span style="width:${(count / max) * 100}%"></span></div>
            <strong>${count}</strong><small>${count ? `trung bình ${formatTime(average)}` : 'chưa có món'}</small></div>`,
        )
        .join('')}
    </div>
    <dl class="facts">
      <div><dt>Món đã thử</dt><dd id="tried-count">${tried.length}/${recipes.length}<small>${percent}% sổ tay</small></dd></div>
      <div><dt>Được chấm cao nhất</dt><dd>${rated[0] ? escapeHTML(rated[0].name) : 'Chưa chấm'}<small>${rated[0] ? `${rated[0].review.rating}/5 sao` : 'Mở một món để chấm sao'}</small></dd></div>
      <div><dt>Pha nhanh nhất</dt><dd>${byTime[0] ? escapeHTML(byTime[0].name) : 'Chưa có'}<small>${byTime[0] ? formatTime(byTime[0].time) : ''}</small></dd></div>
      <div><dt>Pha lâu nhất</dt><dd>${byTime.length ? escapeHTML(byTime.at(-1).name) : 'Chưa có'}<small>${byTime.length ? formatTime(byTime.at(-1).time) : ''}</small></dd></div>
      <div class="wide"><dt>Món yêu thích</dt><dd class="names">${nameList(favorites) || 'Chưa có. Bấm trái tim trên một món để đánh dấu.'}</dd></div>
    </dl>`;
}

/* ---------- 9. Ảnh từ máy ---------- */
function setUploadedImage(source) {
  $('#image-data').value = source;
  $('#image-status').textContent = 'Ảnh PNG, JPG hoặc WebP, tối đa 10 MB. Ảnh được thu nhỏ trước khi lưu.';
  renderImagePreview();
}

function renderImagePreview() {
  const source = $('#image-data').value || $('#image').value.trim();
  $('#upload-preview').innerHTML = source
    ? `<img src="${escapeHTML(source)}" alt="Ảnh đang chọn" data-emoji="🍹">`
    : icon('glass');
  $('#image-remove').disabled = source === '';
}

// Vẽ lại ảnh lên canvas nhỏ hơn để vừa giới hạn khoảng 5 MB của localStorage
async function resizeImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // nền trắng cho ảnh PNG trong suốt
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

async function chooseImage(event) {
  const [file] = event.target.files;
  event.target.value = ''; // chọn lại đúng file đó vẫn có sự kiện change
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > MAX_FILE_SIZE) {
    $('#image-status').textContent = 'Chỉ nhận file ảnh, tối đa 10 MB.';
    return;
  }
  try {
    setUploadedImage(await resizeImage(file));
    $('#image-status').textContent = `Đã chọn “${file.name}”.`;
  } catch {
    $('#image-status').textContent = 'Không đọc được ảnh này. Hãy thử file khác.';
  }
}

/* ---------- 10. In công thức ---------- */
function printRecipe() {
  const recipe = findRecipe(detail.id);
  const factor = detail.servings / recipe.servings;
  const lines = recipe.ingredients.map((line) => `<li>${escapeHTML(scaleIngredient(line, factor))}</li>`).join('');
  $('#print-area').innerHTML = `
    <h1>${escapeHTML(recipe.name)}</h1>
    <p>${escapeHTML(recipe.category)}, ${detail.servings} ly, ${formatTime(recipe.time)}, độ khó: ${escapeHTML(recipe.difficulty)}</p>
    <h2>Nguyên liệu</h2><ul>${lines}</ul>
    <h2>Cách pha</h2>${createSteps(recipe.instructions ?? '')}
    <footer>BrewBox, sổ tay pha chế tại nhà</footer>`;
  window.print();
}

/* ---------- 11. Xuất / nhập JSON ---------- */
function exportData() {
  const data = {
    app: 'BrewBox',
    version: 2,
    exportedAt: new Date().toISOString(),
    recipes,
    menus,
    shopping: [...selected],
    checked: [...checked],
    pantry: [...pantry],
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `brewbox-${getDateKey()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // giải phóng bộ nhớ sau khi đã tải
  toast(`Đã xuất ${recipes.length} công thức.`);
}

// Kiểm tra cả file trước; đúng hết mới thay dữ liệu đang có
function parseBackup(text) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.recipes;
  const isValid = (item) =>
    isRecipe(item) &&
    item.ingredients.every((line) => typeof line === 'string') &&
    Number.isInteger(item.servings) &&
    item.servings > 0 &&
    Object.keys(validateRecipe({ ...item, image: item.image ?? '' })).length === 0;
  if (!Array.isArray(list) || !list.every(isValid)) throw new Error('file không đúng cấu trúc công thức BrewBox');
  if (new Set(list.map((item) => item.id)).size !== list.length) throw new Error('file có mã công thức trùng nhau');
  const array = (value) => (Array.isArray(value) ? value : []);
  return {
    recipes: list.map(normalizeRecipe),
    menus: array(data.menus).filter(isMenu),
    shopping: array(data.shopping),
    checked: array(data.checked),
    pantry: array(data.pantry).filter((item) => typeof item === 'string'),
  };
}

function isMenu(value) {
  return typeof value?.name === 'string' && Number.isFinite(value.id) && Array.isArray(value.recipeIds);
}

async function importData(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    const backup = parseBackup(await file.text());
    if (!confirm(`Thay sổ tay hiện tại bằng ${backup.recipes.length} công thức trong “${file.name}”?`)) return;
    ({ recipes, menus } = backup);
    selected = new Set(backup.shopping.filter(findRecipe));
    checked = new Set(backup.checked);
    pantry = new Set(backup.pantry);
    isLoaded = true;
    $('#load-status').hidden = true;
    resetFilters();
    setMenuForm();
    commit(`Đã nhập ${recipes.length} công thức.`);
  } catch (error) {
    const reason = error instanceof SyntaxError ? 'file không phải JSON hợp lệ' : error.message;
    toast(`Chưa nhập được: ${reason}. Sổ tay hiện tại vẫn giữ nguyên.`);
  }
}

/* ---------- 12. Render chung và sự kiện ---------- */
// renderAll() trong app.js gọi hàm này sau mỗi thay đổi dữ liệu
function renderFeatures() {
  renderMenuIndex();
  if (isLoaded) renderSpotlight();
  renderFinder();
  renderMenus();
  renderInsights();
}

function openDetailFeatures(recipe) {
  detail = { id: recipe.id, servings: recipe.servings };
  renderServings();
  renderTimer();
}

function bindDetailEvents() {
  $('#detail-content').addEventListener('click', (event) => {
    const step = event.target.closest('[data-serving]');
    if (step) {
      detail.servings += Number(step.dataset.serving);
      renderServings();
    }
    if (event.target.closest('[data-print]')) printRecipe();
    handleTimerClick(event);
  });
  $('#detail-content').addEventListener('submit', (event) => {
    if (event.target.id === 'review-form') saveReview(event);
    if (event.target.id === 'timer-form') startTimer(event);
  });
  $('#detail-content').addEventListener('change', (event) => {
    if (event.target.id !== 'detail-menu' || event.target.value === '') return;
    addToMenu(Number(event.target.value), detail.id);
    event.target.selectedOptions[0].remove();
  });
  $('#timer-float').addEventListener('click', handleTimerClick);
}

function bindFeatureEvents() {
  $('#menu-occasion').innerHTML = OCCASIONS.map((name) => `<option>${name}</option>`).join('');
  $('#spotlight').addEventListener('click', (event) => {
    const action = event.target.closest('[data-today]')?.dataset.today;
    if (action === 'view') showDetail(today.id);
    if (action === 'change') {
      pickDrinkOfDay();
      renderSpotlight();
      $('[data-today="change"]')?.focus({ preventScroll: true });
    }
  });
  $('#menu-index').addEventListener('click', (event) => {
    const button = event.target.closest('[data-index]');
    if (!button) return;
    resetFilters();
    filters.category = button.dataset.index;
    renderCategories();
    renderList();
    $('#collection').scrollIntoView();
  });
  $('#pantry-form').addEventListener('submit', addPantryItems);
  $('#pantry').addEventListener('click', (event) => {
    const button = event.target.closest('[data-pantry]');
    if (button) togglePantry(button.dataset.pantry);
  });
  $('#clear-pantry').addEventListener('click', () => {
    pantry.clear();
    commit('Đã bỏ chọn nguyên liệu đang có.');
  });
  $('#finder-results').addEventListener('click', (event) => {
    if (event.target.closest('[data-view]')) showDetail(Number(event.target.closest('[data-find]').dataset.find));
  });
  $('#menu-form').addEventListener('submit', saveMenu);
  $('#menu-cancel').addEventListener('click', () => setMenuForm());
  $('#menu-list').addEventListener('click', handleMenuClick);
  $('#menu-list').addEventListener('change', (event) => {
    const select = event.target.closest('[data-menu-add]');
    if (select?.value) addToMenu(Number(select.closest('[data-menu]').dataset.menu), Number(select.value));
  });
  $('#image-file').addEventListener('change', chooseImage);
  $('#image-remove').addEventListener('click', () => {
    $('#image').value = '';
    setUploadedImage('');
  });
  $('#image').addEventListener('change', () => setUploadedImage(''));
  $('#export-data').addEventListener('click', exportData);
  $('#import-data').addEventListener('change', importData);
}

function loadFeatureData() {
  menus = (readArray(MENU_KEY) ?? []).filter(isMenu);
  checked = new Set(readArray(CHECK_KEY) ?? []);
  pantry = new Set((readArray(PANTRY_KEY) ?? []).filter((item) => typeof item === 'string'));
  try {
    today = JSON.parse(localStorage.getItem(TODAY_KEY));
  } catch {
    today = null;
  }
}

/* ---------- 13. Khởi động ---------- */
loadFeatureData();
bindEvents();
bindDetailEvents();
bindFeatureEvents();
setMenuForm();
loadRecipes();
