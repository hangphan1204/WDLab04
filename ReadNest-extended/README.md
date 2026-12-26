# ReadNest Extended | WDLab04, Phần 1

Mở rộng từ source ReadNest của tài liệu Instruction, chỉ dùng HTML, CSS và JavaScript thuần.

## Chạy

1. Mở thư mục `ReadNest-extended` bằng VS Code, chuột phải `index.html` → **Open with Live Server**.
2. Địa chỉ phải bắt đầu bằng `http://127.0.0.1:...` hoặc `http://localhost:...` (không mở `file://`).
3. Nếu trình duyệt từng chạy bản cũ, bấm **Khôi phục dữ liệu gốc** để thấy đủ 15 cuốn. Nên **Xuất file JSON** trước nếu muốn giữ dữ liệu.

## Tính năng thêm

| Tính năng | Cách thử |
|---|---|
| Ảnh bìa, 15 cuốn sách | Xem card và nút **Chi tiết** |
| Thêm ảnh bìa | Form thêm sách: **Chọn ảnh từ máy** hoặc **Tìm bìa trên Open Library** |
| Mục tiêu đọc | Nhập số cuốn trong năm, bấm **Lưu** |
| Nhật ký đọc | **Chi tiết** → điền ngày, cảm nhận, trích dẫn → **Lưu nhật ký** |
| Tiến độ linh hoạt (F2) | Card đang đọc: nhập số trang rồi **Lưu**, hoặc **+10** |
| Bộ sưu tập | Tạo bộ sưu tập, vào **Chi tiết** để thêm sách, bấm **Xem sách** để lọc |
| Thống kê, biểu đồ thể loại (F9) | Khu **Thống kê đọc sách** |
| Gợi ý sách | Khu **Nên đọc gì tiếp theo?**, bấm **Bắt đầu đọc** |
| Xuất, nhập JSON (F8) | Khu **Sao lưu và khôi phục** |
| Chế độ tối (F1), phím tắt (F3) | Nút **Chế độ tối**; phím `/` và `Esc` |
| Phân trang (F6), hoàn tác xóa (F7) | **Sau**/**Trước**; xóa một cuốn rồi **Hoàn tác xóa** trong 5 giây |

## Cấu trúc

- `js/app.js`: phần lõi (tải dữ liệu, lọc, render, form, Open Library).
- `js/features.js`: các tính năng mở rộng.
- `data/books.json`: 15 cuốn sách mẫu.
- `assets/covers/`: hình minh họa vẽ bằng SVG với sự hỗ trợ của công cụ AI, không phải bìa của nhà xuất bản.
- `assets/fonts/`: Playfair Display, Be Vietnam Pro (giấy phép SIL OFL).

`localStorage` có các khóa `readnest.books`, `readnest.collections`, `readnest.goal`, `readnest.theme`.

## Kiểm thử

`node kiem-thu/readnest.test.js` (hướng dẫn ở đầu file).

## Cập nhật phiên bản này

Bìa tham chiếu ISBN với fallback cục bộ, F4 debounce, F9 lọc từ biểu đồ. Xem `NGUON-BIA-SACH.md`.
