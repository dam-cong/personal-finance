> **Trạng thái:** Đã triển khai - 28 test pass; kiểm tra bằng Chrome headless 390px và 1200px: Trải nghiệm vào được, ghi chi/thống kê/hằng ngày/đọc Kinh tối chạy, ẩn Xét mình/Cấu hình nhà/Thông báo, 0 request `/api/pf`, localStorage trống, tải lại về đăng nhập, không tràn ngang. Nút Thêm vào MH chính: Chrome có bắn `beforeinstallprompt` nên đường cài 1 chạm hoạt động (script test bấm giả nên bị chặn do không có thao tác người dùng thật, bình thường). Chưa thử trên iPhone thật và chưa thử đăng nhập thật (gọi Google Sheet thật).

# Chế độ Trải nghiệm + nút Thêm vào màn hình chính ở màn đăng nhập

## Context

Màn đăng nhập hiện chỉ có form tên/mật khẩu. Người chưa có tài khoản không xem thử được app, và
nút cài app chỉ nằm sâu trong màn Tài khoản (sau khi đăng nhập). Cần thêm 2 lối vào ngay màn đăng nhập.

## Phạm vi thay đổi

Chỉ sửa `index.html` (và nâng phiên bản cache trong `sw.js` nếu cần). Không đổi `api/pf.js`, Apps Script.

### 1. Trải nghiệm (demo)

- Nút **Trải nghiệm** dưới nút Đăng nhập.
- Vào app với `state.session = 'demo'`, tên hiển thị "Khách". **Không gọi API, không ghi gì vào
  localStorage/Google Sheet** (không `pf_session`, `pf_cache`, `pf_habits`, `pf_queue`...): tải lại trang là về màn đăng nhập,
  dữ liệu mất hết.
- Hàm `call()` thấy phiên demo thì chuyển sang bộ xử lý trong bộ nhớ (`demoCall`) với dữ liệu mẫu, hỗ trợ:
  `list`, `add`, `update`, `delete`, `habit_list`, `habit_save`, `habit_delete`, `habit_check`.
  Nhờ vậy chat ghi chi, sửa/xoá, thống kê, lọc, check-list hằng ngày hoạt động như thật.
- Dữ liệu mẫu: vài khoản chi trong tuần này + 2–3 việc hằng ngày, để thống kê không trống.
- **Có:** đọc Kinh tối, đổi giao diện sáng/tối, cài app.
- **Ẩn trong demo:** Xét mình xưng tội, Cấu hình nhà, Bật/Kiểm tra thông báo.
- Có dải thông báo "Chế độ trải nghiệm — dữ liệu không được lưu" và nút **Thoát trải nghiệm** (thay cho Đăng xuất).
- Hàng đợi offline, cache, đồng bộ nền, push, `refresh()` đều bỏ qua khi demo.

### 2. Thêm vào màn hình chính

- Nút **Thêm vào màn hình chính** ngay ở màn đăng nhập (ẩn khi đã chạy dạng app/standalone).
- Tên và icon lấy cố định từ `manifest.webmanifest` (đã có sẵn, không đổi).
- Android/Chrome/Edge: bắt `beforeinstallprompt`, bấm nút là hiện hộp xác nhận cài của trình duyệt (1 chạm,
  không cần vào menu). Cài xong tự ẩn nút.
- iOS Safari: **web không có API thêm tự động** (Apple không cho). Bấm nút hiện hướng dẫn 2 bước ngắn
  (Chia sẻ → Thêm vào MH chính), tên/icon vẫn tự điền sẵn từ manifest/apple-touch-icon.
- Trình duyệt khác chưa đủ điều kiện cài: hiện hướng dẫn tương tự thay vì im lặng.
- Dùng chung logic với nút cài trong màn Tài khoản (một hàm `doInstall`).

## Giao diện

Khớp ngôn ngữ thiết kế hiện có: nút `btn` bo tròn, nút phụ kiểu `link`/outline dưới nút chính, dùng được ở
< 400px và ≥ 1024px, không tràn ngang.

## Kiểm thử

- `node --test tests/*.test.js` còn pass.
- Chạy `node dev-server.js`, kiểm tra ở 360/390px và desktop:
  - Trải nghiệm: vào được không cần mật khẩu; ghi chi bằng chat; sửa/xoá; tab Thống kê và Hằng ngày hoạt động;
    đọc Kinh tối được; không thấy Xét mình/Cấu hình nhà/Thông báo; tải lại trang → về đăng nhập, dữ liệu mất;
    localStorage không có `pf_session/pf_cache/pf_habits`; không có request `/api/pf` nào khi demo.
  - Đăng nhập thật không bị ảnh hưởng (không thử bằng tài khoản thật, vì gọi Google Sheet thật).
  - Nút Thêm vào MH chính: hiện ở màn đăng nhập, không lỗi console; hộp hướng dẫn hiện khi không có prompt.
