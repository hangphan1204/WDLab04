# BrewBox, sổ tay pha chế | WDLab04, Phần 2

Quản lý công thức đồ uống bằng HTML, CSS và JavaScript thuần. Chủ đề thay cho RecipeBox, đáp ứng FR01–FR12 của đề.

## Chạy

- VS Code: mở thư mục `BrewBox`, chuột phải `index.html` → **Open with Live Server**.
- Hoặc chạy lệnh dưới đây trong thư mục `BrewBox`, rồi mở http://localhost:5500

```bash
python -m http.server 5500
```

Không mở bằng `file://` vì trình duyệt chặn `fetch('data/recipes.json')`. Nếu trình duyệt từng chạy bản cũ, bấm **Khôi phục dữ liệu mẫu** để thấy đủ 16 món.

## Chức năng

- FR01–FR12: tải JSON có trạng thái chờ, lỗi, Thử lại; thống kê; tìm, lọc, sắp xếp; yêu thích; chi tiết; thêm, sửa, xóa, khôi phục; tìm trên TheCocktailDB.
- Đồ uống hôm nay; đổi số ly; có gì pha nấy; thực đơn theo dịp; checklist nguyên liệu; đánh giá sao; hẹn giờ; thống kê; ảnh từ máy; in hoặc lưu PDF; xuất và nhập JSON.

## Cấu trúc

| File | Nội dung |
|---|---|
| `index.html` | Khung trang, form, hai `<dialog>`; không có card viết cứng |
| `styles.css` | Giao diện, responsive, bản in |
| `js/app.js` | Phần lõi FR01–FR12 |
| `js/features.js` | Tính năng mở rộng |
| `data/recipes.json` | 16 công thức mẫu, 14 món không cồn |
| `assets/drinks/` | 16 ảnh minh họa tạo bằng công cụ AI, không phải ảnh chụp thực tế |
| `assets/fonts/` | Playfair Display, Be Vietnam Pro (giấy phép SIL OFL) |

`localStorage` có các khóa `brewbox-recipes-v1`, `brewbox-shopping-v1`, `brewbox-checked-v1`, `brewbox-menus-v1`, `brewbox-pantry-v1`, `brewbox-today-v1`.

## Giới hạn

- Dữ liệu chỉ nằm trên trình duyệt hiện tại, khoảng 5 MB.
- Hẹn giờ mất khi tải lại trang.
- Checklist gộp dòng giống nhau nhưng không cộng định lượng khác nhau.
- API không có thời gian, độ khó, số ly; món thêm từ API nhận giá trị ước lượng, có thể bấm **Sửa**. Tên và cách pha là tiếng Anh.

## Kiểm thử

`node kiem-thu/brewbox.test.js` (hướng dẫn ở đầu file).

## Cập nhật phiên bản này

Kiểm tra tên trùng khi lưu form, số ly 1–10; chi tiết ghi nguồn ảnh và nguồn công thức API.
