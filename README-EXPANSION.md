# Deutsch Coach A1 — Giai đoạn 1

Bản sửa lỗi Giai đoạn 1 cho ứng dụng học tiếng Đức bằng tiếng Việt. Đây là website tĩnh, không có server, không có API key và không gọi API AI bên ngoài.

## Cấu trúc

```text
index.html
styles.css
app.js
data/
  diagnostic.json
  lessons-a1.json
  roadmap.json
  explanations.json
tests/
  validate-phase1.js
  storage-migration.js
```

## Các sửa đổi trong Giai đoạn 1

- Tách HTML, CSS, JavaScript và dữ liệu JSON thành các tệp riêng.
- Giữ nguyên khóa localStorage `deutschCoach90`; nâng schema nội bộ lên v5 và giữ lại bài đã hoàn thành, bài đang làm, lịch ôn, lỗi sai và ngày học khi nâng cấp từ dữ liệu cũ.
- Lưu câu trả lời và thứ tự lựa chọn của bài kiểm tra đầu vào và bài học; khóa toàn bộ lựa chọn sau khi trả lời.
- Trộn thứ tự đáp án bằng hoán vị được lưu cùng phiên làm bài, tránh đổi vị trí sau khi chuyển tab hoặc tải lại trang.
- Khi mở lại tab Kiểm tra đầu vào, câu hỏi được dựng lại từ phiên đang lưu.
- Chế độ sáng có màu chữ/feedback riêng; đáp án đúng/sai không bị giảm opacity sau khi khóa.
- 39 câu trắc nghiệm bài học có 3 lời giải thích riêng: giải thích đơn giản, ví dụ mới và so sánh tiếng Việt.
- Thêm danh sách mở tự do cả 13 bài trong trang Lộ trình.
- Ôn tập ẩn đáp án cho đến khi người học bấm mở; có hai nút tự đánh giá. Lịch lặp lại là 1, 3, 7, 14 ngày; chọn “Chưa nhớ” đặt lại về 1 ngày. Từ vựng được thêm vào lịch ôn khi hoàn thành bài đầu tiên.
- Ngày học và chuỗi học dùng ngày địa phương của thiết bị thay vì UTC.
- Kiểm tra viết hoa danh từ tiếng Đức trong câu trả lời.
- Xóa mục `der Bahnhof` trùng, loại bỏ dấu gạch em-dash giả làm số nhiều cho từ không phải danh từ, sửa thuật ngữ “mạo từ sở hữu giống cái”.

## Chạy thử cục bộ

Vì `app.js` tải dữ liệu bằng `fetch`, hãy chạy website qua một web server cục bộ thay vì mở trực tiếp `file://`.

```bash
python -m http.server 8000
```

Mở `http://localhost:8000`.

## Kiểm thử đã chạy

```bash
node --check app.js
node tests/validate-phase1.js
node tests/storage-migration.js
```

Các bài kiểm tra Node xác nhận cấu trúc dữ liệu, 39 bộ giải thích riêng, dữ liệu đã sửa, tương phản màu theo công thức WCAG và việc chuyển dữ liệu localStorage v4 sang v5 vẫn giữ lại tiến độ.

## Lưu ý

- Giai đoạn này chưa thực hiện cá nhân hóa A2–C1, đánh giá bốn kỹ năng, giao diện mobile navigation, service worker hay bổ sung nội dung mới A1–C1. Những phần đó thuộc Giai đoạn 2–4.
- Bản hiện tại là chương trình biên soạn riêng; không sao chép nguyên văn giáo trình hay đề thi có bản quyền.
- Tiến độ vẫn lưu trong trình duyệt/thiết bị hiện tại như phiên bản trước. Nên xuất JSON trước khi xóa dữ liệu trình duyệt hoặc đổi thiết bị.