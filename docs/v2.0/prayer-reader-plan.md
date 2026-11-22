> **Trạng thái:** Đã triển khai — 27 test pass (thêm 7 test `md`); đã kiểm tra bằng Chrome giả lập 390px: 2 nút mở đúng nội dung (17 mục + 16 khung kinh ở Kinh tối; 27 mục danh sách ở Xét mình), nút A−/A+ lưu lại cỡ chữ, nút Quay lại đóng màn đọc, giao diện tối, không tràn ngang. Quy tắc `.vercelignore` đã kiểm bằng `git check-ignore`. **Chưa thử trên Vercel:** cần deploy rồi mở thử 2 nút.

# Phần Cầu nguyện: đọc Kinh tối và Xét mình xưng tội ngay trong app

## Context

Người dùng đã chuyển 2 tài liệu cầu nguyện sang Markdown trong `docs/v2.0/cau-nguyen/` và sẽ tiếp tục
thêm nội dung vào đó. Cần một phần **Cầu nguyện** trong màn **Tài khoản** với 2 nút:

- **Cầu nguyện kinh tối** → hiển thị `kinh-toi.md`
- **Xét mình xưng tội** → hiển thị `huong-dan-xet-minh-xung-toi.md`

Nội dung luôn lấy trực tiếp từ 2 file `.md` (không sao chép), nên người dùng sửa file là app đổi theo.

## Phạm vi thay đổi

- `md.js` (mới): bộ phân tích Markdown nhỏ (tiêu đề, đoạn, trích dẫn, danh sách lồng nhau, **đậm**, *nghiêng*),
  dùng chung trình duyệt + Node để test; không dùng `innerHTML` nên an toàn.
- `index.html`: khối "Cầu nguyện" ở màn Tài khoản, màn đọc toàn màn hình (tiêu đề, nút quay lại, chỉnh cỡ chữ).
- `dev-server.js`: cho phép phục vụ `md.js` và các file `.md` trong `docs/v2.0/cau-nguyen/`.
- `.vercelignore`: hiện loại cả `docs/` khi deploy → mở riêng các file `.md` trong `docs/v2.0/cau-nguyen/`
  (vẫn loại `.docx`, `.pdf` và phần còn lại của `docs/`).
- `sw.js`: thêm `md.js` vào bộ nhớ đệm (nội dung `.md` được cache khi đã mở một lần → đọc được khi mất mạng).
- `tests/md.test.js` (mới), `README.md`.

## Thiết kế

- Nút bấm nằm trong khối "Cầu nguyện" của màn Tài khoản, theo style hiện có (`btn withic`, icon).
- Màn đọc phủ toàn màn hình, nền theo giao diện sáng/tối; chữ lớn, dòng thoáng; tiêu đề `##` nổi bật,
  trích dẫn (`>`) là khung bo tròn để nhận ra từng bài kinh; có nút **A− / A+** chỉnh cỡ chữ (nhớ lại).
- Nút Quay lại của điện thoại / cử chỉ vuốt lại đóng màn đọc (dùng `history.pushState`).
- Lỗi mạng/không tìm thấy file → hiện thông báo kèm nút "Thử lại".

## Các bước

1. `md.js` + `tests/md.test.js` (kiểm trên cả 2 file thật).
2. `dev-server.js`, `.vercelignore`, `sw.js`.
3. Giao diện trong `index.html`.
4. Kiểm thử, cập nhật README và trạng thái plan.

## Kiểm thử

- `node --test tests/*.test.js` (thêm test `md`).
- Chạy dev-server, mở Tài khoản → 2 nút → đọc được, cuộn mượt, chữ A−/A+ hoạt động, Back đóng màn đọc.
- Kiểm tra 360px và ≥ 1024px, giao diện sáng và tối, không tràn ngang.
- Kiểm tra quy tắc `.vercelignore` bằng `git check-ignore` trên thư mục thử (cùng cú pháp gitignore).
- Sau deploy: mở 2 nút trên Vercel (không thể kiểm tra từ máy dev).

## Ghi chú

- Nội dung không sao chép: app đọc thẳng `docs/v2.0/cau-nguyen/*.md`, sửa file là app đổi theo (mở lại màn đọc là thấy bản mới).
- Nếu thêm file `.md` mới vào thư mục này và muốn đọc trong app thì thêm một nút + khai báo trong `PRAYERS` ở `index.html`.
- Chưa có mục lục nhảy nhanh tới từng bài kinh (có thể bổ sung nếu cần).

## Chỉnh giao diện lần 2 (đọc dễ hơn, hiện đại hơn)

- Tiêu đề `#` thành banner gradient; mỗi mục `##` thành một thẻ bo tròn, số thứ tự (2.3, III…) tách thành huy hiệu.
- Mỗi điều răn (`###`) là mục thu gọn được, câu hỏi xét mình đánh số tròn; chạm tiêu đề để mở/đóng.
- Chữ có chân cho phần kinh (Noto Serif / Times New Roman). **Không dùng Georgia** vì thiếu các chữ tiếng Việt có hai dấu (dấu bị tách rời).
- Nút **Mục lục** (nhảy nhanh, tự mở mục thu gọn) và thanh tiến độ đọc dưới tiêu đề.
- Nội dung `huong-dan-xet-minh-xung-toi.md` được bổ sung chi tiết từng điều răn (câu hỏi xét mình); điều cuối đánh số **VIII**.
- Đã xóa 2 file gốc `.docx` và `.pdf` theo yêu cầu (bản `.md` là bản chính).

## Chỉnh nội dung hai file kinh (lần 3)

- "Amen" và tên riêng (Maria, Giêsu, Giêsu Kitô, Đức Kitô, Giuse, Phêrô, Giêrađô, Vicente/Vincente, Phanxicô Xaviê Trương Bửu Diệp, Cana, Việt Nam, Gratia) in đậm trong cả hai file.
- Bỏ dấu `/` trong Kinh Khấn Thánh Giêrađô; bỏ toàn bộ dấu ngoặc kép trong `kinh-toi.md` (giữ ngoặc kép của câu Kinh Thánh ở file xét mình).
- Thêm câu gợi ý (đoạn kết thúc bằng dấu `:` hiện in nghiêng) cho các kinh còn thiếu ở cả hai file.
