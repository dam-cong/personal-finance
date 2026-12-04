> **Trạng thái:** Đã triển khai - 60 test pass; Chrome 390px/360px/1200px với server giả: thanh dưới luôn hiện và nút Tài khoản sáng, Nhà của bạn và Đổi mật khẩu quay lại đúng tab Tài khoản, Đăng xuất, desktop mở ở cột phải với bộ chuyển 4 mục, `?go=acct`, Trải nghiệm ẩn Nhà/Mật khẩu/Thông báo, giao diện sáng và tối, không tràn ngang, không lỗi JS. Sai khác so với kế hoạch: làm lại luôn bố cục theo yêu cầu thêm (thẻ hồ sơ gradient có tên nhà và vai trò, các nhóm Hiển thị / Thông báo / Nhà & bảo mật, hàng thao tác có icon và mô tả, Đăng xuất tách riêng). Chưa thử trên iPhone thật và chưa thử khối bật/tắt thông báo thật (headless không có Web Push).

# Chuyển màn Tài khoản thành tab (có thanh dưới, cùng phong cách các tab khác)

## Context

Màn Tài khoản đang là thẻ nổi trên nền gradient (kiểu màn đăng nhập), che mất thanh dưới và khác hẳn các tab
Chat/Hằng ngày/Thống kê/Cầu nguyện. Cần là một tab thật.

## Phạm vi thay đổi

Chỉ sửa `index.html` (không đổi API).

- Tab **Tài khoản** là panel trong `#main` như Cầu nguyện: thanh dưới luôn hiện, nút Tài khoản sáng khi đang ở tab.
- Bố cục theo thẻ bo `rounded-3xl`: đầu trang (avatar + tên + vai trò/nhà), thẻ *Giao diện*, thẻ *Thông báo*
  (giữ nguyên chức năng), thẻ *Nhà & bảo mật* gồm hàng *Nhà của bạn* và *Đổi mật khẩu* (icon + mũi tên),
  hàng *Đăng xuất* màu đỏ. Bỏ nút Quay lại (đã có thanh dưới).
- Các màn con (Nhà của bạn, Đổi mật khẩu) vẫn là màn riêng, quay lại thì về tab Tài khoản.
- Desktop: Tài khoản mở ở cột phải, bộ chuyển thêm mục *Tài khoản*; avatar/bánh răng ở header mở tab này.
- Vuốt ngang thêm Tài khoản ở cuối; `?go=acct` hoạt động. Trải nghiệm vẫn ẩn Nhà/Đổi mật khẩu.

## Kiểm thử

- `node --test tests/*.test.js` pass.
- Chrome 390/360px và 1200px, server giả: thanh dưới hiện ở tab Tài khoản; đủ chức năng (giao diện, đồng bộ, thông báo,
  Nhà của bạn → Quay lại về tab Tài khoản, Đổi mật khẩu → hủy/đổi xong về tab Tài khoản, Đăng xuất); desktop;
  giao diện tối; không tràn ngang; không lỗi JS.
