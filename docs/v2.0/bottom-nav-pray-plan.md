> **Trạng thái:** Đã triển khai - 57 test pass; Chrome 390/360/320px và 1200px với server giả: thanh dưới đúng thứ tự Chat · Hằng ngày · Thống kê · Cầu nguyện · Tài khoản, mở app vào Thống kê, chuyển được cả 5 mục, Cầu nguyện mở đúng 2 bài và đóng thì quay lại tab Cầu nguyện, Tài khoản không còn mục Cầu nguyện, desktop có bộ chuyển Thống kê | Hằng ngày | Cầu nguyện, `?go=chat|pray|habit` đúng, Trải nghiệm ẩn Xét mình, không tràn ngang, không lỗi JS. Sai khác: ở ≤ 380px thu chữ nhãn thanh dưới còn 10px và không cho xuống dòng vì nhãn "Cầu nguyện" bị xuống dòng ở 360px.

# Đổi thanh điều hướng dưới: Thống kê là Home, thêm tab Cầu nguyện

## Context

Thanh dưới hiện có 4 mục (Chat, Thống kê, Hằng ngày, Tài khoản), app mở vào Chat. Hai bài cầu nguyện (Kinh tối,
Xét mình xưng tội) nằm sâu trong màn Tài khoản. Cần: **Thống kê là trang Home**, thêm tab **Cầu nguyện** và bỏ mục
cầu nguyện khỏi Tài khoản.

## Phạm vi thay đổi

Chỉ sửa `index.html` (và `manifest.webmanifest` nếu cần lối tắt); không đổi API.

- **Thanh dưới (mobile), đúng thứ tự:** Chat · Hằng ngày · Thống kê · Cầu nguyện · Tài khoản (Thống kê nằm giữa).
- **Home = Thống kê:** sau đăng nhập/mở app, tab mặc định là Thống kê (trước là Chat). Lối tắt `?go=chat|dash|habit|pray`
  vẫn hoạt động (thêm `pray`, và `chat` phải được nhận vì mặc định đã đổi).
- **Tab Cầu nguyện:** một trang gồm 2 thẻ lớn: *Cầu nguyện buổi tối* (mở bài Kinh tối) và *Xét mình xưng tội*
  (mở bài Xét mình). Bấm thẻ mở màn đọc sẵn có; đóng màn đọc thì quay lại tab Cầu nguyện.
- **Bỏ khối Cầu nguyện ở màn Tài khoản.**
- **Desktop (≥ 1024px):** không có thanh dưới; cột phải đang chuyển *Thống kê | Hằng ngày*, thêm mục thứ ba
  *Cầu nguyện* vào bộ chuyển đó để desktop cũng truy cập được.
- Vuốt ngang chuyển tab theo đúng thứ tự thanh dưới: Chat, Hằng ngày, Thống kê, Cầu nguyện.
- Chế độ Trải nghiệm: Cầu nguyện vẫn có Kinh tối; thẻ Xét mình xưng tội ẩn (như trước).
- Giao diện đúng ngôn ngữ hiện có (thẻ bo `rounded-3xl`, icon, màu chủ đạo), dùng được < 400px và ≥ 1024px.

## Kiểm thử

- `node --test tests/*.test.js` còn pass.
- Chrome 390px và 1200px với server giả: thứ tự 5 nút đúng; mở app vào Thống kê; chuyển được cả 5 mục; Cầu nguyện mở đúng 2 bài,
  đóng bài quay lại tab Cầu nguyện; Tài khoản không còn mục Cầu nguyện; desktop chuyển Thống kê | Hằng ngày | Cầu nguyện;
  Trải nghiệm ẩn Xét mình; 5 nhãn không tràn ở 360px; `?go=chat`, `?go=pray` hoạt động; không lỗi JS.
