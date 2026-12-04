> **Trạng thái:** Đã triển khai - 62 test pass. Chưa gửi được thông báo thật tới điện thoại từ máy dev (cần khoá VAPID thật và đăng ký thật); đã kiểm chứng bằng test với bộ gửi giả và bằng thư viện web-push thật cho trường hợp cấu hình sai. Nguyên nhân thật ở môi trường của người dùng cần xác nhận sau khi deploy bằng câu thông báo mới của nút Kiểm tra.

# Kiểm tra và sửa chức năng thông báo đẩy

## Context

Nút "Kiểm tra thông báo" báo "Đã gửi" nhưng điện thoại không nhận được gì. Rà soát luồng bật → lưu đăng ký → gửi
thì phát hiện: (1) kết quả gửi bị nuốt (gửi 0 thiết bị vẫn báo "Đã gửi"); (2) `setVapidDetails` ném lỗi khi
`VAPID_SUBJECT` không phải `mailto:`/`https://` hoặc khoá sai, nằm ngoài khối bắt lỗi nên API trả
`upstream_error` ("Không kết nối được Google Sheet" - gây hiểu nhầm) và thông báo khoản chi mất im lặng.

## Phạm vi thay đổi

- `api/_push.js`: bọc khởi tạo VAPID trong try (trả `error:vapid_config`); `deliver` thu mã lỗi (chỉ mã, không nội dung);
  `sendTest` trả `sent/removed/errors` hoặc `push_bad_config`.
- `index.html`: báo đúng kết quả (đã gửi N thiết bị / đăng ký hết hạn / bị từ chối 401-403 / cấu hình VAPID sai) kèm cách xử lý.
- Test: 3 test mới trong `tests/push.test.js`.

## Kiểm thử

- `node --test tests/*.test.js` pass.
- Sau deploy: bấm "Kiểm tra thông báo" trên điện thoại và xem câu báo.
