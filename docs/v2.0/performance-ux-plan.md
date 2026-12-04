> **Trạng thái:** Đã triển khai - 60 test pass (thêm 3 test: quyền xoá thành viên/đổi mật khẩu/cấu hình có hiệu lực ngay dù cache nóng, ngân sách thao tác). Số thao tác Sheet/cache khi cache nóng (trước → sau): login 9→6, list 19→8, habit_list 22→12, add 14→8, house_info 20→4. Chrome 390px/1200px với server giả: chuyển tab 6 lần trong 30 s không gọi lại `list`, sau 40 s thì gọi lại, quay lại app sau >60 s tự làm mới, tên đăng nhập được nhớ, nút hiện/ẩn mật khẩu, không tràn ngang, không lỗi JS. Chưa đo được độ trễ thật (không có TOKEN thật); `sw.js` timeout 3 s chưa thử trên mạng chậm thật. Lệnh ghi nghiệp vụ (add, habit…) vẫn giữ khoá; chỉ lệnh sửa users/houses xoá cache.

# Cải thiện hiệu năng tải dữ liệu và UX thao tác

## Context

Sau khi hỗ trợ nhiều nhà, mỗi request đọc lại các tab `users`/`houses` nhiều lần và luôn giữ khoá toàn cục
(LockService) kể cả khi chỉ đọc. Đo bằng Sheet giả (mỗi thao tác Sheet thật ≈ 100–300 ms):
login 9, list 19, habit_list 22, add 14, house_info 20 thao tác. Frontend còn tải lại dữ liệu mỗi lần chạm tab.

## Phạm vi thay đổi

- `apps-script/Code.gs`: nhớ tạm (biến toàn cục trong 1 lần chạy + CacheService, TTL ~120 s) danh sách users/houses,
  **xoá cache ngay ở mọi thao tác ghi** (đăng ký, đổi mật khẩu, xoá thành viên, đổi mã, cấu hình, reset mật khẩu);
  không lấy khoá cho các action chỉ đọc.
- Giới hạn đã biết: sửa tay trực tiếp trên Sheet có thể chậm hiệu lực tối đa 120 s.
- `index.html`: không tải lại khi dữ liệu còn mới (< 30 s) lúc chuyển tab; tải lại khi quay lại app sau > 60 s;
  nhớ tên đăng nhập gần nhất; nút hiện/ẩn mật khẩu.
- `sw.js`: ưu tiên mạng, quá ~3 s thì dùng bản đã lưu.

## Các bước

1. Cache users/houses + invalidate; bỏ lock cho action đọc.
2. Test: ngân sách thao tác (list ≤ 8, house_info ≤ 8...), xoá thành viên/đổi mật khẩu có hiệu lực ngay dù có cache.
3. Frontend: guard thời gian, visibilitychange, tiện ích đăng nhập.
4. sw.js timeout fallback.

## Kiểm thử

- `node --test tests/*.test.js` pass (+ test mới).
- Chạy lại `ops.js` so sánh trước/sau.
- Chrome 390/360/1200px với server giả: chuyển tab không gọi lại khi còn mới, không lỗi JS, không tràn ngang.
- Lưu ý: không đo được độ trễ thật nếu không có TOKEN thật; dùng số thao tác Sheet làm thước đo.
