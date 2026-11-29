> **Trạng thái:** Đã triển khai - 28 test pass (thêm test cú pháp counter); đã kiểm tra bằng Chrome giả lập 390px/360px: +, -, mục tiêu 5/10/12, đủ mục tiêu, vượt mục tiêu, đặt lại, tải lại vẫn giữ số, sang ngày mới về 0 (mục tiêu được nhớ), giao diện tối, không tràn ngang.

# Bộ đếm +/- dưới Kinh Kính Mừng

## Context

Khi đọc kinh tối, người dùng phải đọc Kinh Kính Mừng 5, 10 hoặc 12 lần tùy ngày và cần một bộ đếm để
khỏi nhẩm: mỗi lần bấm **+** tăng 1 (và **−** để sửa nhầm).

## Phạm vi thay đổi

- `md.js`: nhận dòng riêng `{{counter: Tên}}` thành khối `counter` (có test).
- `docs/v2.0/cau-nguyen/kinh-toi.md`: chèn `{{counter: Kính Mừng}}` ngay dưới Kinh Kính Mừng (2.6).
  Có thể chèn thêm cho bài kinh khác bằng cùng cú pháp.
- `index.html`: dựng bộ đếm trong màn đọc (nút lớn dễ bấm, rung nhẹ, mục tiêu 5/10/12, thanh tiến độ, đặt lại).

## Thiết kế

- Nút **+** to ở giữa, nút **−** nhỏ hơn bên cạnh; số đếm lớn; bấm là tăng ngay, rung nhẹ.
- Mục tiêu nhanh **5 · 10 · 12** (bấm lại để bỏ): hiện "7/10", thanh tiến độ, và thông báo khi đủ.
- Nút **Đặt lại** về 0.
- **Mỗi lần thoát ra vào lại màn đọc là đếm lại từ 0** (số đếm chỉ nhớ trong một lần mở màn đọc). Chỉ **mục tiêu** được lưu trong `localStorage` (mặc định 12).
- Không chọn được chữ khi bấm liên tục (tránh bôi đen/zoom do chạm đúp).

## Kiểm thử

- `node --test tests/*.test.js` (thêm test cú pháp `{{counter}}`).
- Chrome giả lập 360/390px: bấm +, −, chọn mục tiêu, đủ mục tiêu, đặt lại, tải lại trang vẫn giữ số,
  đổi ngày thì về 0, giao diện tối, không tràn ngang.
