# WD-Lab04 – Phan Ngọc Minh Hằng (23110081)

Hai ứng dụng HTML/CSS/Vanilla JavaScript: **ReadNest Extended** và **BrewBox**. `ReadNest/` giữ nguyên bốn file source của Instruction để chạy so sánh; không phải ứng dụng thứ ba cần chấm.

## Chạy bằng Python (Windows)

Mở thư mục này trong VS Code. Mở ba terminal PowerShell riêng tại thư mục gốc, chạy lần lượt:

```powershell
py -m http.server 5502 --bind 127.0.0.1 --directory ReadNest
py -m http.server 5501 --bind 127.0.0.1 --directory ReadNest-extended
py -m http.server 5500 --bind 127.0.0.1 --directory BrewBox
```

Mỗi dòng chạy trong một terminal riêng. Nếu `py` không có, thử `python`. Mở trình duyệt:

- Bản gốc: http://localhost:5502/
- ReadNest Extended: http://localhost:5501/
- BrewBox: http://localhost:5500/

Có thể dùng Live Server (mỗi bản ReadNest cần origin riêng vì cùng khóa `readnest.books`). Không mở bằng file://. Nếu dùng XAMPP, có thể chạy hai bản ReadNest qua hai hostname localhost và 127.0.0.1, hoặc sao lưu/xóa riêng localStorage trước khi chụp. Với dữ liệu đã dùng, sao lưu JSON trước khi khôi phục mẫu.

## Bản cập nhật

- Bìa tham chiếu 15 đầu sách được liên kết qua Open Library Covers API theo ISBN. Bản dịch/tái bản có thể khác số trang trong dữ liệu mẫu. Không nhúng file bìa xuất bản vào repo; giữ bìa tự thiết kế khi mất mạng hoặc ảnh không có. Xem `ReadNest-extended/NGUON-BIA-SACH.md`.
- F4: debounce 300 ms, báo đang tìm, Esc hủy lượt chờ.
- F9: chọn thanh biểu đồ để lọc thể loại, bấm lại để bỏ lọc.
- BrewBox: kiểm tra số ly 1–10 và tên trùng khi thêm/sửa bằng form, ghi nguồn ảnh và nguồn dữ liệu API ở chi tiết. 16 ảnh mẫu hiện vẫn là ảnh minh họa tạo bằng AI, không ghi là ảnh thật.
- Giữ toàn bộ nội dung, dữ liệu mẫu, thiết kế và các mở rộng từ ZIP Source_1.

## Kiểm tra

`python kiem-thu/audit_source.py` kiểm tra tĩnh các yêu cầu kỹ thuật. `node --check` kiểm tra cú pháp các file JS; test Playwright cũ trong `kiem-thu/` cần Node.js và Playwright, không dùng thư viện này trong ứng dụng. Các kiểm thử cũ cần chạy lại trên bản mới, không coi 110/110 ca của báo cáo cũ là kết quả của phiên bản hiện tại. Đợt chuẩn bị đã chạy kiểm tra DOM/logic tập trung với JSON và bộ nhớ giả lập trong Chromium, không có kết nối HTTP thật do giới hạn môi trường.

## Nguồn và hỗ trợ

Bản gốc ReadNest từ Instruction do giảng viên cung cấp. Source mở rộng hiện tại kế thừa bản làm trước của Minh Hằng và có ChatGPT hỗ trợ bổ sung, kiểm tra. Không lấy code, hình ảnh hoặc bố cục của báo cáo sinh viên khác. Bìa từ Open Library và ảnh từ TheCocktailDB có thể thuộc quyền của các chủ sở hữu tương ứng. Font đi kèm giấy phép SIL OFL. Các ảnh mẫu BrewBox là ảnh minh họa, không phải ảnh chụp thực tế.
