> **Trạng thái:** Đã triển khai - 57 test pass; Chrome 390px với server giả: chủ nhà thấy cấu hình + mã + thành viên, lưu xong ở lại màn và tên nhà/khẩu hiệu trên đầu app đổi ngay; thành viên không thấy cấu hình/Đổi mã/Xoá; bánh răng mở đúng màn và Quay lại về app; Trải nghiệm ẩn nút; không tràn ngang, không lỗi JS.

# Gộp "Cấu hình nhà" và "Nhà của bạn" thành một màn

## Context

Màn **Cấu hình nhà** (sửa tên ứng dụng, tên nhà, khẩu hiệu, màu, hạn mức; chỉ chủ nhà) và màn
**Nhà của bạn** (mã nhà, thành viên, đổi mã, xoá thành viên) cùng nói về một đối tượng là cái nhà,
nhưng đang là hai nút và hai màn riêng ở Tài khoản, gây rối.

## Phạm vi thay đổi

Chỉ sửa `index.html` (không đổi API, không đổi quyền).

- Một nút **Nhà của bạn** ở màn Tài khoản (bỏ nút **Cấu hình nhà**).
- Một màn **Nhà của bạn**, theo thứ tự:
  1. **Cấu hình** (tên ứng dụng, tên nhà, khẩu hiệu, màu chủ đạo, hạn mức + nút *Lưu cấu hình*): **chỉ chủ nhà** thấy.
  2. **Mã nhà** + Sao chép (+ *Đổi mã nhà* cho chủ nhà).
  3. **Thành viên** (+ *Xoá* cho chủ nhà).
  4. *Quay lại*.
- Thành viên thường chỉ thấy phần 2 và 3 (xem mã, xem danh sách), không thấy phần cấu hình.
- Lưu cấu hình xong ở lại màn này và báo "Đã lưu", tên nhà/màu trên đầu app cập nhật ngay.
- Nút bánh răng ở đầu app (`btnSettings`) cũng mở màn này.
- Chế độ Trải nghiệm: vẫn ẩn (không có nhà thật).

## Kiểm thử

- `node --test tests/*.test.js` còn pass (quyền setconfig chỉ chủ nhà đã có test sẵn).
- Chrome 390px với server giả: chủ nhà thấy cấu hình + mã + thành viên và lưu được; thành viên không thấy cấu hình;
  không tràn ngang; Trải nghiệm không thấy nút.
