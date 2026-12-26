/* Kiểm thử tự động BrewBox bằng trình duyệt Chromium thật qua HTTP.
   1) cd BrewBox && python -m http.server 5500
   2) (cửa sổ khác) npm i playwright && npx playwright install chromium
   3) node kiem-thu/brewbox.test.js
   Không giả lập localStorage. Chỉ các ca lỗi 404 / mất mạng / phản hồi chậm mới chặn request có chủ đích. */
const { chromium } = require('playwright');
const URL_APP = process.env.APP_URL || 'http://localhost:5500/';
const KEY = 'brewbox-recipes-v1';
const cards = (p) => p.locator('.recipe-card');
const stat = (p, i) => p.locator('.stat strong').nth(i).innerText();
const names = (p) => p.locator('.recipe-card h3').allInnerTexts();
const is = (actual, expected) => {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`nhận ${a}, mong đợi ${b}`);
};
async function fillForm(p, data = {}) {
  const d = { name: 'Trà chanh', category: 'Trà & cà phê', cuisine: 'Việt Nam', time: '90', difficulty: 'Dễ', ingredients: '1 quả chanh\n\n  Đá viên  ', ...data };
  await p.click('#open-form');
  await p.fill('#name', d.name);
  await p.selectOption('#category', d.category);
  await p.selectOption('#cuisine', d.cuisine);
  await p.fill('#time', d.time);
  await p.selectOption('#difficulty-input', d.difficulty);
  await p.fill('#ingredients', d.ingredients);
}
const submit = (p) => p.click('#recipe-form [type=submit]');
const searchApi = async (p, q) => { await p.fill('#api-query', q); await p.press('#api-query', 'Enter'); };
const status = (p, text) => p.locator('#api-status', { hasText: text }).waitFor({ timeout: 20000 });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const recipe = (p, id) => p.evaluate(([k, i]) => JSON.parse(localStorage.getItem(k)).find((r) => r.id === i), [KEY, id]);
const open = (p, id) => p.click(`[data-id="${id}"] [data-action=detail]`);
const list = (p) => p.locator('.detail-list li').allInnerTexts();
const pantry = async (p, items) => { await p.fill('#pantry-input', items); await p.click('#pantry-form button'); };
const found = (p, name) => p.locator('#finder-results article', { hasText: name }).locator('p').innerText();
async function newMenu(p, name) { await p.fill('#menu-name', name); await p.click('#menu-submit'); }
const importText = (p, text) => p.setInputFiles('#import-data', { name: 'sao-luu.json', mimeType: 'application/json', buffer: Buffer.from(text) });

const tests = [
  ['FR01', 'Mở trang lần đầu: recipes.json trả 200, hiện 16 card', async (p) => { is(p.jsonStatus, 200); is(await cards(p).count(), 16); }],
  ['FR01', 'JSON lỗi 404 → báo lỗi; bấm Thử lại → đủ 16 card', async (p) => {
    await p.evaluate(() => localStorage.clear());
    await p.route('**/recipes.json', (r) => r.fulfill({ status: 404 })); await p.reload();
    await p.locator('#load-status', { hasText: 'HTTP 404' }).waitFor(); is(await cards(p).count(), 0);
    await p.unroute('**/recipes.json'); await p.click('#load-status button'); await cards(p).first().waitFor(); is(await cards(p).count(), 16);
  }],
  ['FR01', 'localStorage hỏng → tự tải lại JSON, không treo', async (p) => { await p.evaluate((k) => localStorage.setItem(k, '{bad'), KEY); await p.reload(); await cards(p).first().waitFor(); is(await cards(p).count(), 16); }],
  ['FR02', 'formatTime: 45, 60, 90 phút', async (p) => is(await p.evaluate(() => [45, 60, 90].map(formatTime)), ['45 phút', '1 giờ', '1 giờ 30 phút'])],
  ['FR03', 'Thống kê: 16 món, 4 yêu thích, 16 pha nhanh, 12 phút', async (p) => is(await p.locator('.stat strong').allInnerTexts(), ['16', '4', '16', '12 phút'])],
  ['FR04', 'Tìm theo tên "matcha"', async (p) => { await p.fill('#search', 'matcha'); is(await names(p), ['Matcha latte']); }],
  ['FR04', 'Tìm theo nguyên liệu "tequila"', async (p) => { await p.fill('#search', 'tequila'); is(await names(p), ['Margarita']); }],
  ['FR04', 'Tìm không dấu "tra dao"', async (p) => { await p.fill('#search', 'tra dao'); is(await names(p), ['Trà đào cam sả']); }],
  ['FR05', 'Kết hợp Mocktail + Dễ + Yêu thích', async (p) => { await p.click('[data-category=Mocktail]'); await p.selectOption('#difficulty', 'Dễ'); await p.check('#only-favorites'); is(await names(p), ['Virgin Mojito']); }],
  ['FR05', 'Không có kết quả → thông báo rỗng, Xóa bộ lọc → 16 card', async (p) => { await p.fill('#search', 'zzz'); is(await p.isVisible('#empty'), true); await p.click('#clear-filters'); is(await cards(p).count(), 16); is(await p.isVisible('#empty'), false); }],
  ['FR06', 'Sắp xếp nhanh nhất / A–Z / mới thêm', async (p) => {
    await p.selectOption('#sort', 'time'); is((await names(p))[0], 'Nước ép dưa hấu');
    await p.selectOption('#sort', 'name'); is((await names(p))[0], 'Blueberry Lemonade');
    await p.selectOption('#sort', 'new'); is((await names(p))[0], 'Cacao nóng quế');
  }],
  ['FR07', 'Bật ♥ → thống kê 4 thành 5, focus giữ ở nút ♥', async (p) => { await p.click('[data-id="12"] .heart'); is(await stat(p, 1), '5'); is(await p.evaluate(() => document.activeElement.dataset.action), 'favorite'); }],
  ['FR08', 'Hộp thoại chi tiết có <ul> đủ nguyên liệu; Esc đóng', async (p) => { await p.click('[data-id="1"] [data-action=detail]'); is(await p.locator('.detail-list li').count(), 5); await p.keyboard.press('Escape'); is(await p.isVisible('#detail-dialog'), false); }],
  ['FR09', 'Thêm món khi đang lọc nhóm khác → vẫn thấy món mới, bỏ dòng trống', async (p) => {
    await p.click('[data-category=Cocktail]'); await fillForm(p); await submit(p);
    is((await names(p))[0], 'Trà chanh'); is(await stat(p, 0), '17'); is(await p.locator('.recipe-card').first().locator('.meta').innerText().then((t) => t.includes('1 giờ 30 phút') && t.includes('2 nguyên liệu')), true);
  }],
  ['FR09', 'Thanh trượt số ly hiển thị giá trị', async (p) => { await p.click('#open-form'); await p.locator('#servings').fill('7'); is(await p.innerText('#servings-output'), '7'); }],
  ['FR10', 'Form rỗng: 6 lỗi, focus ô Tên; sửa ô nào mất lỗi ô đó', async (p) => {
    await p.click('#open-form'); await submit(p); is(await p.locator('.error:not(:empty)').count(), 6); is(await p.evaluate(() => document.activeElement.id), 'name');
    await p.fill('#name', 'ab'); is(await p.locator('.error:not(:empty)').count(), 5);
  }],
  ['FR10', 'Từ chối thời gian 0; 1,5; 1441 và ảnh sai đường dẫn', async (p) => { for (const time of ['0', '1.5', '1441']) { await fillForm(p, { time }); await submit(p); is(await p.locator('#error-time:not(:empty)').count(), 1); await p.keyboard.press('Escape'); } await fillForm(p); await p.fill('#image', 'abc'); await submit(p); is(await p.locator('#error-image:not(:empty)').count(), 1); }],
  ['FR11', 'Sửa tên → F5 vẫn còn, giữ trạng thái yêu thích', async (p) => { await p.click('[data-id="1"] [data-action=edit]'); await p.fill('#name', 'Trà đào mới'); await submit(p); await p.reload(); await cards(p).first().waitFor(); is(await p.innerText('[data-id="1"] h3'), 'Trà đào mới'); is(await stat(p, 1), '4'); }],
  ['FR11', 'Xóa có xác nhận → F5 vẫn 15 món', async (p) => { await p.click('[data-id="1"] [data-action=delete]'); await p.reload(); await cards(p).first().waitFor(); is(await cards(p).count(), 15); }],
  ['FR11', 'Khôi phục dữ liệu gốc', async (p) => { await p.click('[data-id="1"] [data-action=delete]'); await p.click('#reset-data'); await p.locator('[data-id="1"]').waitFor(); is(await cards(p).count(), 16); }],
  ['FR11', 'Khôi phục khi JSON lỗi → không mất dữ liệu đang có', async (p) => { await p.click('[data-id="1"] [data-action=delete]'); await p.route('**/recipes.json', (r) => r.fulfill({ status: 404 })); await p.click('#reset-data'); await p.locator('#toast', { hasText: 'HTTP 404' }).waitFor(); is(await cards(p).count(), 15); is(await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).length, KEY), 15); }],
  ['FR12', 'API thật "mojito" → có kết quả; thêm 1 món; F5 vẫn còn', async (p) => {
    await searchApi(p, 'mojito'); await status(p, 'Hiển thị'); const n = await p.locator('.api-card').count(); is(n >= 1 && n <= 8, true);
    await p.click('[data-import] >> nth=0'); is(await stat(p, 0), '17'); is(await p.locator('[data-import]').first().isDisabled(), true); await p.reload(); await cards(p).first().waitFor(); is(await cards(p).count(), 17);
  }],
  ['FR12', 'API thật "zzzzqq" → báo không có kết quả', async (p) => { await searchApi(p, 'zzzzqq'); await status(p, 'Không có kết quả'); is(await p.locator('.api-card').count(), 0); }],
  ['FR12', 'Mất mạng → báo lỗi, app vẫn dùng được', async (p) => { await p.route('**/search.php*', (r) => r.abort()); await searchApi(p, 'gin'); await status(p, 'Không tải được'); await p.fill('#search', 'matcha'); is(await cards(p).count(), 1); }],
  ['FR12', 'Tìm liên tiếp: phản hồi cũ đến trễ không đè kết quả mới', async (p) => {
    await p.route('**/search.php*', async (r) => { const q = new URL(r.request().url()).searchParams.get('s'); await new Promise((z) => setTimeout(z, q === 'cham' ? 800 : 50)); await r.fulfill({ json: { drinks: [{ idDrink: q, strDrink: q }] } }); });
    await searchApi(p, 'cham'); await searchApi(p, 'nhanh'); await p.waitForTimeout(1200); is(await p.locator('.api-card h3').allInnerTexts(), ['nhanh']);
  }],
  ['Mở rộng', 'Chọn 2 món → gộp dòng trùng "Đá viên"', async (p) => { await p.click('[data-id="1"] [data-action=shopping]'); await p.click('[data-id="2"] [data-action=shopping]'); is(await p.locator('#shopping-list li', { hasText: 'Đá viên' }).innerText(), 'Đá viên (xuất hiện 2 lần)'); is(await p.locator('#shopping-list li').count(), 7); }],
  ['Dữ liệu', '16 món, 14 món không cồn, ảnh nào cũng tải được', async (p) => is(await p.evaluate(async () => [recipes.length, recipes.filter(isAlcoholFree).length, (await Promise.all(recipes.map((r) => fetch(r.image)))).filter((r) => r.ok).length]), [16, 14, 16])],
  ['Dữ liệu', 'Dữ liệu cũ chưa có trường đánh giá → vẫn mở được', async (p) => { await p.evaluate((k) => localStorage.setItem(k, JSON.stringify(recipes.slice(0, 12).map(({ review, ...r }) => r))), KEY); await p.reload(); await cards(p).first().waitFor(); is(await cards(p).count(), 12); }],
  ['Ảnh', 'Chọn ảnh từ máy → xem trước, lưu, F5 vẫn còn', async (p) => { await fillForm(p); await p.setInputFiles('#image-file', { name: 'ly.png', mimeType: 'image/png', buffer: PNG }); await p.locator('#upload-preview img').waitFor(); await submit(p); await p.reload(); is((await cards(p).first().locator('.card-image img').getAttribute('src')).slice(0, 15), 'data:image/jpeg'); }],
  ['Ảnh', 'Sửa món có ảnh tải lên → ảnh giữ nguyên; Bỏ ảnh → hiện biểu tượng', async (p) => { await p.evaluate(() => { findRecipe(1).image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='; commit('x'); }); await p.click('[data-id="1"] [data-action=edit]'); is(await p.inputValue('#image'), ''); await submit(p); is((await recipe(p, 1)).image.slice(0, 10), 'data:image'); await p.click('[data-id="1"] [data-action=edit]'); await p.click('#image-remove'); await submit(p); is((await recipe(p, 1)).image, ''); is(await p.locator('[data-id="1"] .drink-illustration').count(), 1); }],
  ['Ảnh', 'File không phải ảnh → báo lỗi', async (p) => { await p.click('#open-form'); await p.setInputFiles('#image-file', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); is(await p.innerText('#image-status'), 'Chỉ nhận file ảnh, tối đa 10 MB.'); }],
  ['Khẩu phần', 'Virgin Mojito 1 → 3 ly: mọi định lượng nhân 3, "Đá viên" giữ nguyên', async (p) => { await open(p, 6); await p.click('[data-serving="1"]'); await p.click('[data-serving="1"]'); is(await list(p), ['3 quả chanh', '24 lá bạc hà', '450 ml soda', '45 ml siro đường', 'Đá viên']); is((await recipe(p, 6)).ingredients[0], '1 quả chanh'); }],
  ['Khẩu phần', 'Phân số, hỗn số, số thập phân, khoảng', async (p) => is(await p.evaluate(() => ['1/2 oz gin', '1 1/2 oz rum', '0,5 kg dứa', '2-3 lá bạc hà', 'Muối'].map((x) => scaleIngredient(x, 2))), ['1 oz gin', '3 oz rum', '1 kg dứa', '4-6 lá bạc hà', 'Muối'])],
  ['Có gì pha nấy', 'Đủ chanh, bạc hà, soda, siro đường → Virgin Mojito pha được ngay', async (p) => { await pantry(p, 'chanh, bạc hà, soda, siro đường'); is(await p.innerText('#finder-results h3 >> nth=0'), 'Virgin Mojito'); is(await found(p, 'Virgin Mojito'), 'Đủ nguyên liệu, pha được ngay.'); is(await found(p, 'Soda chanh dây'), 'Còn thiếu: chanh dây'); }],
  ['Có gì pha nấy', '"dứa" không bị nhầm với "dừa", "dưa hấu"; F5 vẫn nhớ', async (p) => { await pantry(p, 'dứa'); is(await p.locator('#finder-results h3').allInnerTexts(), ['Virgin Piña Colada']); is((await found(p, 'Virgin')).includes('nước cốt dừa'), true); await p.reload(); await cards(p).first().waitFor(); is(await p.locator('#finder-results article').count(), 1); }],
  ['Thực đơn', 'Tạo, thêm 2 món, đưa vào danh sách mua; F5 vẫn còn', async (p) => { await newMenu(p, 'Tiệc'); await p.selectOption('[data-menu-add]', '6'); await p.selectOption('[data-menu-add]', '15'); await p.click('[data-menu-do=shop]'); await p.reload(); await cards(p).first().waitFor(); is(await p.locator('.menu-card li').count(), 2); is(await p.locator('[data-shop-id]').count(), 2); }],
  ['Thực đơn', 'Chặn tên trống; xóa công thức → món rời khỏi thực đơn; xóa thực đơn', async (p) => { await p.click('#menu-submit'); is(await p.locator('#menu-error:not(:empty)').count(), 1); await newMenu(p, 'Tiệc'); await p.selectOption('[data-menu-add]', '6'); await p.click('[data-id="6"] [data-action=delete]'); is(await p.locator('.menu-card li').innerText(), 'Chưa có món nào.'); await p.click('[data-menu-do=delete]'); is(await p.locator('.menu-card').count(), 0); }],
  ['Checklist', 'Tích 1/5 → 20%; tích hết → báo đủ; F5 vẫn nhớ', async (p) => { await p.click('[data-id="6"] [data-action=shopping]'); await p.check('[data-buy] >> nth=0'); is(await p.innerText('.buy-progress strong'), '1/5'); is(await p.getAttribute('.buy-progress .track', 'aria-valuenow'), '20'); for (let i = 1; i < 5; i += 1) await p.check(`[data-buy] >> nth=${i}`); is(await p.locator('.done').count(), 1); await p.reload(); await cards(p).first().waitFor(); is(await p.innerText('.buy-progress strong'), '5/5'); }],
  ['Đánh giá', 'Chấm 5 sao, ghi cảm nhận → tự đánh dấu đã thử, nhãn Best Choice, F5 vẫn còn', async (p) => { await open(p, 6); await p.click('label[for=star-5]'); await p.fill('#review-form textarea', 'Mát'); await p.click('#review-form [type=submit]'); await p.reload(); await cards(p).first().waitFor(); is((await recipe(p, 6)).review, { rating: 5, note: 'Mát', tried: true }); is(await p.innerText('[data-id="6"] .badge'), 'Best Choice'); is((await p.innerText('#tried-count')).startsWith('1/16'), true); }],
  ['Hôm nay', 'Luôn là món không cồn; Đổi món 20 lần không lặp món liền trước; F5 giữ món', async (p) => { let last = await p.innerText('#spotlight h2'); for (let i = 0; i < 20; i += 1) { await p.click('[data-today=change]'); const now = await p.innerText('#spotlight h2'); is(now === last, false); is(['Margarita', 'Espresso Martini'].includes(now), false); last = now; } await p.reload(); await cards(p).first().waitFor(); is(await p.innerText('#spotlight h2'), last); }],
  ['Hẹn giờ', 'Đếm ngược, tạm dừng, tiếp tục; hết giờ có thông báo', async (p) => { await p.clock.install(); await p.reload(); await cards(p).first().waitFor(); await open(p, 6); await p.fill('#timer-minutes', '1'); await p.click('#timer-form button'); await p.clock.runFor(10000); is(await p.innerText('#timer-inline strong'), '00:50'); await p.click('#timer-inline [data-timer=toggle]'); await p.clock.runFor(5000); is(await p.innerText('#timer-inline strong'), '00:50'); await p.click('#timer-inline [data-timer=toggle]'); await p.keyboard.press('Escape'); is(await p.isVisible('#timer-float'), true); await p.clock.runFor(50500); is(await p.innerText('#toast'), 'Hết giờ: “Virgin Mojito” đã xong.'); is(await p.isVisible('#timer-float'), false); }],
  ['Thống kê', 'Số món theo nhóm 6/3/5/2, nhanh nhất, lâu nhất', async (p) => { is(await p.locator('.bar-row strong').allInnerTexts(), ['6', '3', '5', '2']); const t = await p.innerText('.facts'); is(['0/16', 'Nước ép dưa hấu', 'Cold Brew cam'].every((x) => t.includes(x)), true); }],
  ['In', 'Bản in chỉ còn công thức, đúng số ly đang chọn', async (p) => { await p.evaluate(() => { window.print = () => { window.printed = true; }; }); await open(p, 6); await p.click('[data-serving="1"]'); await p.click('[data-print]'); await p.emulateMedia({ media: 'print' }); is(await p.evaluate(() => window.printed), true); is((await p.innerText('#print-area')).includes('2 quả chanh'), true); is(await p.isVisible('.top'), false); is(await p.isVisible('#detail-dialog'), false); }],
  ['Sao lưu', 'Xuất JSON → xóa món, thực đơn → nhập lại: khôi phục đủ', async (p) => { await newMenu(p, 'Tiệc'); const before = await p.evaluate((k) => localStorage.getItem(k), KEY); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export-data')]); const text = require('fs').readFileSync(await d.path(), 'utf8'); await p.click('[data-id="6"] [data-action=delete]'); await p.click('[data-menu-do=delete]'); await importText(p, text); await p.locator('#toast', { hasText: 'Đã nhập 16' }).waitFor(); is(await p.evaluate((k) => localStorage.getItem(k), KEY), before); is(await p.innerText('.menu-card h3'), 'Tiệc'); }],
  ...[['{bad', 'không phải JSON hợp lệ'], ['{"recipes":[{"name":"x"}]}', 'không đúng cấu trúc']].map(([v, m]) => ['Sao lưu', `Nhập file sai (${m}) → báo lỗi, giữ nguyên sổ tay`, async (p) => { await importText(p, v); await p.locator('#toast', { hasText: m }).waitFor(); is(await cards(p).count(), 16); }]),
  ['An toàn', 'Tên chứa thẻ HTML được hiện như chữ, không chạy mã', async (p) => { const x = '<img src=x onerror=window.hacked=1>'; await fillForm(p, { name: x }); await submit(p); is((await names(p))[0], x); await p.waitForTimeout(200); is(await p.evaluate(() => window.hacked ?? null), null); }],
  ['An toàn', 'localStorage đầy → báo cho người dùng', async (p) => { await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await p.click('[data-id="12"] .heart'); is((await p.innerText('#toast')).includes('không lưu được'), true); }],
  ['Bàn phím', 'Phím / đưa con trỏ vào ô tìm kiếm', async (p) => { await p.keyboard.press('/'); is(await p.evaluate(() => document.activeElement.id), 'search'); is(await p.inputValue('#search'), ''); }],
  ...[320, 390, 768, 1024, 1440].map((w) => ['Giao diện', `Rộng ${w}px: không tràn ngang`, async (p) => { await p.setViewportSize({ width: w, height: 844 }); is(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); }]),
];

(async () => {
  const browser = await chromium.launch();
  const results = new Array(tests.length);
  const run = async ([code, title, fn], i) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    page.on('response', (r) => { if (r.url().endsWith('recipes.json')) page.jsonStatus ??= r.status(); });
    let error = '';
    try {
      await page.goto(URL_APP); await cards(page).first().waitFor();
      await fn(page);
      if (errors.length) throw new Error(`lỗi JS: ${errors.join('; ')}`);
    } catch (e) { error = e.message.split('\n')[0]; }
    await context.close();
    results[i] = { code, title, ok: !error, error };
  };
  const queue = tests.map((t, i) => [t, i]);
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await run(...queue.shift()); }));
  await browser.close();
  results.forEach((r, i) => console.log(`${String(i + 1).padStart(2)} ${r.ok ? 'ĐẠT' : 'LỖI'} [${r.code}] ${r.title}${r.error ? ' → ' + r.error : ''}`));
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} ca đạt`);
  process.exitCode = passed === results.length ? 0 : 1;
})();
