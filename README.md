# Deutsch Coach — Khoá học A1–C1

Ứng dụng tự học tiếng Đức bằng tiếng Việt, chạy hoàn toàn trên GitHub Pages. Website tĩnh, không có server, không chứa API key và không gửi dữ liệu học tập tới API AI bên ngoài.

## Cấu trúc

```text
index.html
styles.css
app.js
data/
  diagnostic.json
  lessons-a1.json
  lessons-expanded-batch1.json
  curriculum-a1-c1.json
  content-manifest.json
  roadmap.json
  explanations.json
tests/
  validate-phase1.js
  storage-migration.js
```

## Nội dung hiện có

- 31 mô-đun đầy đủ: 18 mô-đun A1 (bao gồm hai bài bổ trợ), 3 A2, 3 B1, 3 B2 và 3 C1.
- 56 chủ đề trong khung chương trình: A1 18, A2 10, B1 10, B2 10, C1 8. Hiện có 17/18 chủ đề A1 và 3 chủ đề ở mỗi cấp A2–C1 đã có mô-đun đầy đủ. Các mục còn thiếu được đánh dấu là khung, không mở như bài hoàn chỉnh.
- Mỗi mô-đun có 10–12 từ/cụm từ, 2–3 mẫu câu, hội thoại đọc bằng giọng de-DE của trình duyệt, đoạn đọc, câu hỏi hiểu, 10 câu trắc nghiệm, 3 bài ghép câu, 3 yêu cầu viết và phần tổng kết.
- Giải thích ngữ pháp bằng tiếng Việt và English support. Các câu hỏi có bốn cách giải thích: ngắn gọn, ví dụ mới, đối chiếu tiếng Việt và tiếng Anh.
- Bài kiểm tra đầu vào có 36 câu, gồm ngữ pháp, từ vựng, đọc và nghe (phát giọng đọc qua SpeechSynthesis của trình duyệt).

## Dữ liệu và tiến độ

- Giữ khóa localStorage `deutschCoach90`; schema nội bộ lên v6, có chuyển đổi từ dữ liệu v4/v5 mà không bỏ tiến độ đã hoàn thành, lỗi sai, lịch ôn và ngày học.
- Lưu bài đang làm, câu trả lời, thứ tự đáp án, câu trả lời ghép câu và bản nháp viết.
- Ôn tập ẩn đáp án, lịch giãn cách 1, 3, 7, 14 ngày; chọn “Chưa nhớ” quay về 1 ngày. Từ vựng được đưa vào lịch ôn.
- Ngày học dựa trên giờ địa phương của thiết bị.

## Chạy cục bộ

Do `app.js` tải JSON bằng `fetch`, cần mở qua web server thay vì `file://`:

```bash
python -m http.server 8000
```

Truy cập `http://localhost:8000`.

## Kiểm thử

```bash
node --check app.js
node tests/validate-phase1.js
node tests/storage-migration.js
```

Các test xác nhận 31 mô-đun, 310 câu hỏi, 310 bộ giải thích song ngữ, 36 câu đầu vào, khung 56 chủ đề, cấu trúc bài học, dữ liệu từ vựng, tương phản WCAG và migration localStorage v4→v6.

## Phạm vi và giới hạn

- Đây là chương trình biên soạn riêng, tham chiếu các chủ điểm CEFR; không phải giáo trình hay bài thi chính thức của Goethe-Institut hoặc Đại học Hà Nội.
- Không sao chép bài đọc, bài tập, hình thức đề hay nội dung độc quyền từ giáo trình. Từ/cấu trúc được soạn mới; nhãn sách trong bản đồ chủ đề chỉ dùng làm điểm đối chiếu.
- Giọng đọc phụ thuộc voice de-DE có sẵn trong trình duyệt/hệ điều hành; không phải file audio thu âm sẵn.
- Nội dung C1 có tính chuyên sâu về register/cú pháp nhưng chưa được giáo viên bản ngữ rà soát độc lập; nên xem đây là bản học thử có kiểm chứng cấu trúc, chưa phải tài liệu ôn thi chứng chỉ cuối cùng.
- Dữ liệu học lưu cục bộ trên trình duyệt. Nên xuất JSON trước khi xóa dữ liệu hoặc đổi thiết bị.
- Bản cập nhật hiện được chuẩn bị trên nhánh `content/a1-c1-expansion`; chưa tự động nhập vào `main` hay triển khai GitHub Pages.