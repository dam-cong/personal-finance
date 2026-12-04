> **Trạng thái:** Đã triển khai - 57 test pass; Chrome 390px với server giả: nút Quay lại ở header (Nhà của bạn và Đổi mật khẩu), tab Thành viên/Cấu hình, xoá hai bước (Huỷ không xoá, Xoá? mới xoá), gợi ý khi chỉ còn chủ nhà, Mời người thân không lỗi, không tràn ngang, không lỗi JS. Thêm sau yêu cầu: icon ngôi nhà và ổ khoá cho hai nút ở màn Tài khoản. Chưa thử bảng chia sẻ thật trên điện thoại và chưa thử giao diện tối trên máy thật.

# Cải thiện UI/UX màn "Nhà của bạn" (quản lý thành viên) và nút Quay lại ở Header

## Context

Màn Nhà của bạn sau khi gộp cấu hình dài và dồn nhiều thứ trong một cuộn: form cấu hình chiếm gần hết khung nhìn,
danh sách thành viên nằm dưới cùng, nút Xoá/Đổi mã nhà đỏ nổi bật dễ bấm nhầm, "Quay lại" nằm tận đáy.

## Phạm vi thay đổi

Chỉ sửa `index.html`, không đổi API hay quyền.

- **Nút Quay lại ở Header** (nút tròn có mũi tên, nằm bên trái tiêu đề) cho màn Nhà của bạn; áp dụng luôn cho
  màn Đổi mật khẩu để hai màn con của Tài khoản nhất quán. Bỏ nút Quay lại ở đáy màn Nhà của bạn.
- **Mã nhà** lên đầu màn: ô mã + *Sao chép*, dưới có *Mời người thân* (mở bảng chia sẻ của điện thoại, không có thì sao chép
  lời mời kèm mã) và *Đổi mã* (chủ nhà, nút nhỏ, không đỏ; vẫn có hộp xác nhận).
- **Tab trong màn** (chủ nhà): *Thành viên (n)* | *Cấu hình*; mặc định là Thành viên. Thành viên thường chỉ có danh sách,
  không có tab.
- **Danh sách thành viên:** hàng có avatar chữ cái, tên, nhãn *Chủ nhà* / *Bạn*; sắp xếp chủ nhà, bạn, rồi người khác;
  trạng thái đang tải; gợi ý khi chưa có ai ngoài chủ nhà.
- **Xoá thành viên** hai bước ngay tại hàng: bấm *Xoá* → hàng hiện *Xoá?* (đỏ) + *Huỷ*, tự quay lại sau 4 giây;
  không dùng hộp thoại của trình duyệt.

## Kiểm thử

- `node --test tests/*.test.js` còn pass.
- Chrome 390px và 1200px với server giả: nút Quay lại ở header (cả Đổi mật khẩu); chủ nhà có tab, đổi tab, lưu cấu hình,
  xoá thành viên hai bước (bấm Huỷ không xoá, bấm Xoá? mới xoá); thành viên thường không thấy tab/Xoá/Đổi mã;
  Mời người thân không lỗi; không tràn ngang; giao diện tối.
