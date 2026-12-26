/* Kiểm thử tự động ReadNest Extended bằng trình duyệt Chromium thật qua HTTP.
   1) cd ReadNest-extended && python -m http.server 5501
   2) (cửa sổ khác) npm i playwright && npx playwright install chromium
   3) node kiem-thu/readnest.test.js
   localStorage và books.json là thật. Các ca ghi [API giả lập] và ca 404 / mất mạng chặn request có chủ đích. */
const { chromium } = require('playwright');
const URL_APP = process.env.APP_URL || 'http://localhost:5501/';
const KEY = 'readnest.books';
const cards = (p) => p.locator('.book-card');
const text = (p, s) => p.innerText(s);
const names = (p) => p.locator('.book-card h3').allInnerTexts();
const act = (p, name) => p.locator(`[data-action=${name}]`);
const byTitle = (p, t) => p.locator('.book-card', { hasText: t });
const is = (actual, expected) => {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`nhận ${a}, mong đợi ${b}`);
};
const saved = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const focused = (p) => p.evaluate(() => document.activeElement.id || document.activeElement.dataset.action || document.activeElement.tagName);
async function addBook(p, data = {}) {
  const d = { title: 'Số đỏ', author: 'Vũ Trọng Phụng', category: 'Văn học', year: '1936', pages: '250', ...data };
  await p.fill('#title', d.title); await p.fill('#author', d.author); await p.selectOption('#category', d.category);
  await p.fill('#year', d.year); await p.fill('#pages', d.pages); await p.click('#submit-btn');
}
const search = async (p, q) => { await p.fill('#explore-input', q); await p.press('#explore-input', 'Enter'); };
const results = (p) => p.locator('#explore-list li');
const fakeApi = (p, handler) => p.route('https://openlibrary.org/**', handler);

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const JPEG = { status: 200, contentType: 'image/png', body: PNG };
async function openBook(p, title) { await p.fill('#search-input', title); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); await act(p, 'detail').first().click(); }
async function newCollection(p, name) { await p.fill('#collection-name', name); await p.click('#collection-submit'); }
const importText = (p, text) => p.setInputFiles('#import-data', { name: 'sao-luu.json', mimeType: 'application/json', buffer: Buffer.from(text) });
async function exportText(p) { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export-data')]); return { name: d.suggestedFilename(), text: require('fs').readFileSync(await d.path(), 'utf8') }; }

const tests = [
  ['Gốc', 'Mở trang lần đầu: books.json trả 200, đủ 15 cuốn', async (p) => { is(p.jsonStatus, 200); is(await text(p, '#result-count'), '15/15 cuốn'); is(await text(p, '#stat-total'), '15'); }],
  ['F1', 'Bật chế độ tối, F5 vẫn tối; bấm lại về sáng', async (p) => {
    await p.click('#theme-toggle'); is(await p.evaluate(() => localStorage.getItem('readnest.theme')), 'dark'); await p.reload(); is(await p.getAttribute('body', 'data-theme'), 'dark');
    await p.click('#theme-toggle'); is(await p.getAttribute('body', 'data-theme'), 'light');
  }],
  ['F2', '+10 trang: Clean Code 90 → 100, lưu localStorage, focus giữ ở nút', async (p) => {
    await p.fill('#search-input', 'clean code'); await p.locator('#search-feedback').waitFor({ state: 'hidden' });
    await byTitle(p, 'Clean Code').locator('[data-action=progress]').click(); is(await byTitle(p, 'Clean Code').locator('.progress-caption').innerText(), '100/464 trang · 22%');
    is((await saved(p)).find((b) => b.id === 6).pagesRead, 100); is(await focused(p), 'progress');
  }],
  ['F2', 'Đọc hết trang → tự chuyển Đã đọc, không vượt tổng số trang', async (p) => {
    await p.fill('#search-input', 'clean code'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); await p.evaluate(() => { books.find((b) => b.id === 6).pagesRead = 460; refresh(); }); await byTitle(p, 'Clean Code').locator('[data-action=progress]').click();
    const b = (await saved(p)).find((x) => x.id === 6); is([b.pagesRead, b.status], [464, 'done']); is(await text(p, '#stat-done'), '6'); is(await byTitle(p, 'Clean Code').locator('[data-action=progress]').count(), 0);
  }],
  ['F3', 'Phím / đưa con trỏ vào ô tìm; Esc xóa từ khóa', async (p) => { await p.keyboard.press('/'); is(await focused(p), 'search-input'); await p.keyboard.type('zzz'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); is(await cards(p).count(), 0); await p.keyboard.press('Escape'); is(await p.inputValue('#search-input'), ''); is(await cards(p).count(), 8); }],
  ['F3', 'Gõ / trong ô Ghi chú vẫn ra ký tự /', async (p) => { await p.click('#description'); await p.keyboard.type('1/2'); is(await p.inputValue('#description'), '1/2'); }],
  ['F6', 'Trang 1 có 8 cuốn, trang 2 có 7 cuốn, nút khóa đúng', async (p) => {
    is(await cards(p).count(), 8); is(await p.isDisabled('#page-prev'), true); await p.click('#page-next'); is(await cards(p).count(), 7);
    is(await text(p, '#page-summary'), 'Trang 2/2 · sách 9–15'); is(await p.isDisabled('#page-next'), true);
  }],
  ['F6', 'Đang ở trang 2, lọc Đã đọc → về trang 1', async (p) => { await p.click('#page-next'); await p.click('[data-status=done]'); is(await text(p, '#page-summary'), 'Trang 1/1 · sách 1–5'); }],
  ['F7', 'Xóa → Hoàn tác: đủ 15 cuốn, đúng vị trí cũ trong mảng', async (p) => { await p.fill('#search-input', 'clean code'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); const before = await saved(p); await byTitle(p, 'Clean Code').locator('[data-action=delete]').click(); is(await text(p, '#stat-total'), '14'); await p.click('.toast-action'); is(await saved(p), before); }],
  ['F7', 'Xóa rồi +10 trang cuốn khác → vẫn hoàn tác được', async (p) => { await byTitle(p, 'Sapiens').locator('[data-action=delete]').click(); await act(p, 'progress').first().click(); await p.click('.toast-action'); is(await text(p, '#stat-total'), '15'); }],
  ['F7', 'Quá 5 giây → nút hoàn tác biến mất, cuốn sách đã xóa hẳn', async (p) => { await act(p, 'delete').first().click(); await p.waitForTimeout(5300); is(await p.locator('.toast-action').count(), 0); await p.reload(); is(await text(p, '#stat-total'), '14'); }],
  ['F7', 'Xóa cuốn đang mở form sửa → form về chế độ thêm mới', async (p) => { await act(p, 'edit').first().click(); await act(p, 'delete').first().click(); await p.waitForTimeout(50); is(await text(p, '#form-title'), 'Thêm sách mới'); await p.click('#submit-btn'); is(await text(p, '#stat-total'), '14'); }],
  ['F9', 'Biểu đồ: Văn học 5 cuốn · 33%; xóa 1 cuốn → 4 cuốn · 29%', async (p) => {
    const row = p.locator('.genre-row', { hasText: 'Văn học' }); is(await row.locator('.genre-name span').innerText(), '5 cuốn · 33%'); await p.fill('#search-input', 'nha gia kim'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); await byTitle(p, 'Nhà giả kim').locator('[data-action=delete]').click(); is(await row.locator('.genre-name span').innerText(), '4 cuốn · 29%');
  }],
  ['Gốc', 'Tìm không dấu "nha gia kim" → Nhà giả kim', async (p) => { await p.fill('#search-input', 'nha gia kim'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); is(await names(p), ['Nhà giả kim']); }],
  ['Gốc', 'Lọc trạng thái + thể loại, sắp xếp A–Z', async (p) => { await p.click('[data-status=reading]'); await p.selectOption('#category-filter', 'Công nghệ'); is(await names(p), ['Clean Code']); await p.click('[data-status=all]'); await p.selectOption('#sort-select', 'title'); is(await names(p), ['Clean Code', 'Eloquent JavaScript']); }],
  ['Gốc', 'Xóa cuốn cuối của thể loại đang lọc → về Mọi thể loại', async (p) => { await p.selectOption('#category-filter', 'Tâm lý'); await act(p, 'delete').click(); is(await p.inputValue('#category-filter'), 'all'); is(await text(p, '#result-count'), '14/14 cuốn'); }],
  ['Gốc', 'Form rỗng: 4 lỗi, con trỏ ở ô Tên sách', async (p) => { await p.click('#submit-btn'); is(await p.locator('.error:not(:empty)').count(), 4); is(await focused(p), 'title'); }],
  ['Gốc', 'Thêm sách khi đang lọc → thấy ngay; F5 vẫn còn', async (p) => { await p.fill('#search-input', 'zzz'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); await addBook(p); is((await names(p))[0], 'Số đỏ'); await p.reload(); is((await names(p))[0], 'Số đỏ'); is(await text(p, '#stat-total'), '16'); }],
  ['Gốc', 'Sửa Đã đọc → Đang đọc: số trang đã đọc về 0', async (p) => { await byTitle(p, 'Sapiens').locator('[data-action=edit]').click(); await p.check('[name=status][value=reading]'); await p.click('#submit-btn'); const b = (await saved(p)).find((x) => x.id === 8); is([b.status, b.pagesRead], ['reading', 0]); }],
  ['Gốc', 'Hộp thoại chi tiết mở được, Esc đóng', async (p) => { await act(p, 'detail').first().click(); is(await p.isVisible('#book-dialog'), true); await p.keyboard.press('Escape'); is(await p.isVisible('#book-dialog'), false); }],
  ['Gốc', 'Lần đầu JSON lỗi 404 → báo lỗi; Thử lại → đủ sách', async (p) => { await p.evaluate(() => localStorage.clear()); await p.route('**/books.json', (r) => r.fulfill({ status: 404 })); await p.reload(); await p.locator('#state-box', { hasText: '404' }).waitFor(); is(await p.isVisible('#pagination'), false); await p.unroute('**/books.json'); await p.click('#retry-btn'); await cards(p).first().waitFor(); is(await cards(p).count(), 8); }],
  ['Gốc', 'Khôi phục khi JSON lỗi → không mất dữ liệu', async (p) => { await act(p, 'delete').first().click(); await p.route('**/books.json', (r) => r.fulfill({ status: 404 })); await p.click('#reset-data'); await p.locator('#toast', { hasText: 'giữ nguyên' }).waitFor(); is((await saved(p)).length, 14); is(await cards(p).count(), 8); }],
  ['Gốc', 'Khôi phục dữ liệu gốc → 15 cuốn, bộ lọc về mặc định', async (p) => { await act(p, 'delete').first().click(); await p.fill('#search-input', 'zzz'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); await p.click('#reset-data'); await p.locator('#toast', { hasText: 'khôi phục 15' }).waitFor(); is(await text(p, '#result-count'), '15/15 cuốn'); is(await p.locator('.toast-action').count(), 0); }],
  ...['{bad', '{}', '[null]'].map((v) => ['Gốc', `localStorage hỏng (${v}) → tự tải lại JSON`, async (p) => { await p.evaluate(([k, x]) => localStorage.setItem(k, x), [KEY, v]); await p.reload(); await cards(p).first().waitFor(); is(await text(p, '#stat-total'), '15'); }]),
  ['Gốc', 'localStorage đầy → báo cho người dùng', async (p) => { await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await act(p, 'status').first().click(); is((await text(p, '#toast')).includes('không lưu được'), true); }],
  ['An toàn', 'Tên sách chứa thẻ HTML hiện như chữ, không chạy mã', async (p) => { const x = '<img src=x onerror=window.hacked=1>'; await addBook(p, { title: x }); is((await names(p))[0], x); is(await p.evaluate(() => window.hacked ?? null), null); }],
  ['Bìa', '15 cuốn mẫu đều có ảnh bìa tải được', async (p) => { is(await p.evaluate(async () => (await Promise.all(books.map((b) => fetch(b.cover)))).filter((r) => r.ok).length), 15); }],
  ['Bìa', 'Ảnh bìa hỏng → hiện chữ cái đầu tên sách', async (p) => { await p.evaluate(() => { books[14].cover = 'khong-co.webp'; refresh(); }); const c = cards(p).first(); await c.locator('img').waitFor({ state: 'detached' }); is(await c.locator('.cover-initials').innerText(), 'SV'); }],
  ['Bìa', 'Dữ liệu cũ 10 cuốn chưa có bìa → vẫn mở được, tự bổ sung bìa', async (p) => { await p.evaluate((k) => localStorage.setItem(k, JSON.stringify(books.slice(0, 10).map(({ cover, journal, ...b }) => b))), KEY); await p.reload(); await p.waitForFunction(() => books.length === 10 && books.every((b) => b.cover)); is(await text(p, '#stat-total'), '10'); }],
  ['Tải bìa', 'Chọn ảnh từ máy → xem trước, lưu, F5 vẫn còn', async (p) => { await p.setInputFiles('#cover-file', { name: 'bia.png', mimeType: 'image/png', buffer: PNG }); await p.locator('#cover-preview img').waitFor(); await addBook(p); await p.reload(); is((await saved(p)).at(-1).cover.startsWith('data:image/jpeg'), true); is(await cards(p).first().locator('img').getAttribute('src').then((x) => x.slice(0, 15)), 'data:image/jpeg'); }],
  ['Tải bìa', 'File không phải ảnh → báo lỗi, không nhận', async (p) => { await p.setInputFiles('#cover-file', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }); is(await text(p, '#cover-status'), 'Chỉ nhận file ảnh, tối đa 10 MB.'); is(await p.inputValue('#cover'), ''); }],
  ['Tải bìa', 'Tìm bìa trên Open Library rồi chọn [API giả lập]', async (p) => { await fakeApi(p, (r) => r.fulfill({ json: { docs: [{ title: 'Dune', cover_i: 42 }, { title: 'x' }] } })); await p.route('https://covers.openlibrary.org/**', (r) => r.fulfill(JPEG)); await p.fill('#title', 'Dune'); await p.click('#cover-search'); await p.click('[data-cover-id="42"]'); is(await p.inputValue('#cover'), 'https://covers.openlibrary.org/b/id/42-M.jpg'); }],
  ['Mục tiêu', 'Mặc định 5/12 (42%); đặt 5 → 100%; F5 vẫn còn', async (p) => { await p.clock.setFixedTime(new Date('2026-12-26T10:00:00')); await p.reload(); is(await text(p, '#goal-percent'), '42%'); await p.fill('#goal-input', '5'); await p.click('#goal-form button'); is(await text(p, '#goal-percent'), '100%'); await p.reload(); is(await text(p, '#goal-target'), '5'); }],
  ['Mục tiêu', 'Từ chối 0; 1,5 và 366', async (p) => { for (const v of ['0', '1.5', '366']) { await p.fill('#goal-input', v); await p.click('#goal-form button'); is(await p.locator('#goal-error:not(:empty)').count(), 1); } is(await text(p, '#goal-target'), '12'); }],
  ['Nhật ký', 'Lưu cảm nhận, trích dẫn, hai ngày → hiện ở mục Nhật ký, F5 vẫn còn', async (p) => { await openBook(p, 'sapiens'); await p.fill('[name=note]', 'Rất đáng đọc'); await p.fill('[name=quote]', 'Câu hay'); await p.fill('[name=start]', '2026-02-01'); await p.fill('[name=finish]', '2026-02-20'); await p.click('#journal-form button'); await p.reload(); const row = p.locator('#journal-list article', { hasText: 'Sapiens' }); const t = await row.innerText(); is(['01/02/2026 → 20/02/2026', 'Rất đáng đọc', 'Câu hay'].every((x) => t.includes(x)), true); }],
  ['Nhật ký', 'Ngày hoàn thành trước ngày bắt đầu → báo lỗi, không lưu', async (p) => { await openBook(p, 'sapiens'); await p.fill('[name=start]', '2026-03-01'); await p.fill('[name=finish]', '2026-02-01'); await p.click('#journal-form button'); is(await text(p, '#journal-error'), 'Ngày hoàn thành phải sau ngày bắt đầu.'); is((await saved(p)).find((b) => b.id === 8).journal.start, '2026-04-01'); }],
  ['Tiến độ', 'Nhập đúng 200 trang → 200/464; nhập 464 → Đã đọc', async (p) => { await p.fill('#search-input', 'clean code'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); await p.fill('[name=pagesRead]', '200'); await p.press('[name=pagesRead]', 'Enter'); is((await saved(p)).find((b) => b.id === 6).pagesRead, 200); await p.fill('[name=pagesRead]', '464'); await p.press('[name=pagesRead]', 'Enter'); is((await saved(p)).find((b) => b.id === 6).status, 'done'); }],
  ['Tiến độ', 'Từ chối số âm, số lẻ, ô trống và số vượt tổng trang', async (p) => { await p.fill('#search-input', 'clean code'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); for (const v of ['-1', '10.5', '', '465']) { await p.fill('[name=pagesRead]', v); await p.press('[name=pagesRead]', 'Enter'); is(await p.locator('[name=pagesRead].invalid').count(), 1); } is((await saved(p)).find((b) => b.id === 6).pagesRead, 90); }],
  ['Bộ sưu tập', 'Tạo, thêm sách từ Chi tiết, lọc theo bộ sưu tập, F5 vẫn còn', async (p) => { await newCollection(p, 'Đọc dịp Tết'); await openBook(p, 'sapiens'); await p.check('[data-pick]'); await p.keyboard.press('Escape'); await p.reload(); await p.click('[data-do=view]'); is(await names(p), ['Sapiens: Lược sử loài người']); is(await text(p, '#result-count'), '1/15 cuốn'); }],
  ['Bộ sưu tập', 'Chặn tên trống và tên trùng; đổi tên; xóa vẫn giữ sách', async (p) => { await p.click('#collection-submit'); is(await text(p, '#collection-error'), 'Hãy nhập tên bộ sưu tập.'); await newCollection(p, 'A1'); await newCollection(p, 'a1'); is(await text(p, '#collection-error'), 'Đã có bộ sưu tập trùng tên.'); await p.click('[data-do=rename]'); await newCollection(p, 'B2'); is(await text(p, '.collection-card h3'), 'B2'); await p.click('[data-do=remove]'); is(await p.locator('.collection-card').count(), 0); is(await text(p, '#stat-total'), '15'); }],
  ['Thống kê', 'Tổng trang đã đọc, tỷ lệ hoàn thành, thể loại đọc nhiều khớp dữ liệu', async (p) => { const sum = await p.evaluate(() => books.reduce((s, b) => s + b.pagesRead, 0).toLocaleString('vi-VN')); const t = await text(p, '#reading-stats'); is([sum, '33%', '5 trên 15 cuốn', 'Văn học'].every((x) => t.includes(x)), true); }],
  ['Gợi ý', 'Chỉ gợi ý sách Muốn đọc, ưu tiên Văn học; bấm Bắt đầu đọc', async (p) => { is(await text(p, '#recommend-list h3 >> nth=0'), 'Nhà giả kim'); await p.click('[data-start] >> nth=0'); is((await saved(p)).find((b) => b.id === 3).status, 'reading'); is(await text(p, '#recommend-list').then((t) => t.includes('Nhà giả kim')), false); }],
  ['Sao lưu', 'Xuất JSON → xóa sách → nhập lại: khôi phục đủ sách, bộ sưu tập, mục tiêu', async (p) => { await newCollection(p, 'Tết'); await p.fill('#goal-input', '20'); await p.click('#goal-form button'); const before = await saved(p); const file = await exportText(p); is(/^readnest-\d{4}-\d\d-\d\d\.json$/.test(file.name), true); await act(p, 'delete').first().click(); await p.click('[data-do=remove]'); await p.fill('#goal-input', '9'); await p.click('#goal-form button'); await importText(p, file.text); await p.locator('#toast', { hasText: 'Đã nhập 15' }).waitFor(); is(await saved(p), before); is(await text(p, '.collection-card h3'), 'Tết'); is(await text(p, '#goal-target'), '20'); }],
  ...[['{bad', 'không phải JSON hợp lệ'], ['{"books":[{"title":"x"}]}', 'không đúng cấu trúc']].map(([v, m]) => ['Sao lưu', `Nhập file sai (${m}) → báo lỗi, giữ nguyên tủ sách`, async (p) => { await importText(p, v); await p.locator('#toast', { hasText: m }).waitFor(); is((await saved(p)).length, 15); }]),
  ['API', 'Open Library thật "dune" → có kết quả; thêm 1 cuốn; không thêm trùng', async (p) => {
    // Kết nối tới Open Library đôi khi bị ngắt giữa chừng → thử tối đa 5 lần
    for (let i = 0; i < 5; i += 1) { if (i) await p.waitForTimeout(1000); await search(p, 'dune'); await p.waitForFunction(() => !document.querySelector('#explore-state').classList.contains('loading') || document.querySelector('#explore-state').hidden, null, { timeout: 22000 }); if (await results(p).count()) break; }
    if (!(await results(p).count())) throw new Error(await text(p, '#explore-state'));
    await p.click('#explore-list button >> nth=0'); is(await text(p, '#stat-total'), '16'); is(await p.locator('#explore-list button').first().innerText(), '✓ Đã có'); is((await saved(p)).at(-1).category, 'Khác');
  }],
  ['API', 'Không có kết quả → thông báo rỗng [API giả lập]', async (p) => { await fakeApi(p, (r) => r.fulfill({ json: { docs: [] } })); await search(p, 'zzzzqq'); await p.locator('#explore-state', { hasText: 'Không tìm thấy' }).waitFor(); }],
  ['API', 'Mất mạng → báo lỗi, tủ sách vẫn dùng được', async (p) => { await fakeApi(p, (r) => r.abort()); await search(p, 'dune'); await p.locator('#explore-state', { hasText: 'Không gọi được API' }).waitFor(); await p.fill('#search-input', 'clean'); await p.locator('#search-feedback').waitFor({ state: 'hidden' }); is(await cards(p).count(), 1); }],
  ['API', 'Phản hồi cũ về trễ không đè kết quả mới [API giả lập]', async (p) => {
    await fakeApi(p, async (r) => { const q = new URL(r.request().url()).searchParams.get('q'); await new Promise((z) => setTimeout(z, q === 'cham' ? 800 : 50)); await r.fulfill({ json: { docs: [{ title: q }] } }); });
    await search(p, 'cham'); await search(p, 'nhanh'); await p.waitForTimeout(1200); is(await p.locator('#explore-list strong').allInnerTexts(), ['nhanh']);
  }],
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
    page.on('response', (r) => { if (r.url().endsWith('books.json')) page.jsonStatus ??= r.status(); });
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
