> **Trạng thái:** Đã triển khai code, chưa deploy production - 57 test pass (`node --test tests/*.test.js`, gồm 26 test chạy `Code.gs` thật trên Sheet giả: cách ly nhà, phân quyền, đăng ký, đổi mật khẩu, khoá đăng nhập, migrate...); đã thử giao diện bằng Chrome headless 390px với server giả (đăng nhập tài khoản cũ, đổi mật khẩu, nhà của bạn, đăng ký tham gia/tạo nhà, chế độ Trải nghiệm), không có vi phạm CSP, không tràn ngang. Chưa thử với Google Sheet thật và chưa thử trên iPhone.

### Sai khác so với kế hoạch ban đầu
- Bộ đếm chống dò dùng **CacheService** của Apps Script (nhanh, tối đa 6 giờ), không dùng tab `throttle`. Khoá đăng nhập cố định 15 phút (không tăng dần). Giới hạn "3 nhà/ngày/IP" và "30 nhà/ngày" đếm từ tab `houses` (cột `created_ip` là băm IP) vì CacheService không giữ được 24 giờ; ngoài ra mỗi IP chỉ được thử tạo nhà tối đa 20 lần/6 giờ.
- `id` khoản chi và việc hằng ngày mới dùng UUID v4 (dòng cũ vẫn là số, so sánh dưới dạng chuỗi).
- Session rút còn 14 ngày. Lỗi `forbidden_origin` khi `Origin` khác `Host`.
- Tab `config` cũ giữ nguyên (chỉ `migrate()` đọc). Thêm `tests/gas-harness.js` (Sheet giả) và `tests/security-static.test.js`.
- `doGet` của Apps Script không còn xử lý lệnh (token không bao giờ đi qua URL).
- Chưa làm: cảnh báo tự động từ `security_log`; test thời gian phản hồi (người không tồn tại vẫn băm scrypt giả để cân bằng, nhưng chưa đo).

# Nhiều nhà, đăng ký tài khoản bằng mã nhà, đổi mật khẩu

## Context

Hiện tại cả app là **một nhà duy nhất**:

- Tài khoản nằm trong 1 ô cấu hình `users` (`hiendc:1998,trangdt:1999`) trên tab `config`, **mật khẩu lưu dạng chữ thường**, chỉ sửa tay trong Google Sheet.
- Mọi khoản chi nằm chung 1 tab `transactions`; `list` trả về **toàn bộ** cho bất kỳ ai đăng nhập.
- Cấu hình (tên nhà, màu, hạn mức...) dùng chung toàn app.
- Thông báo đẩy `notifySpend` gửi cho **mọi** người khác đã đăng ký.

Yêu cầu: nhiều nhà dùng chung một app, **dữ liệu nhà nào chỉ nhà đó xem được**; người dùng tự đăng ký (phải nhập mã nhà) và tự đổi mật khẩu.

## Các quyết định đã chốt

1. **Ai cũng tạo nhà được** (màn đăng ký: "Tham gia nhà" bằng mã nhà, hoặc "Tạo nhà mới": app sinh mã, người tạo là chủ nhà). Việc tạo nhà mới **chỉ bị chặn theo IP** (không có mã mời): tối đa 3 nhà/ngày/IP, thêm trần toàn hệ thống (ví dụ 30 nhà/ngày) để chống tạo nhà rác hàng loạt.
2. **Dữ liệu cũ gộp vào 1 nhà cũ**; mã nhà cũ do app sinh, HienDC được sửa tay trong tab `houses` (app chấp nhận mã sửa tay, không phân biệt hoa thường, tối thiểu 8 ký tự).
3. **Mã nhà chỉ nhập khi đăng ký.** Đăng nhập vẫn chỉ tên + mật khẩu. **Một tài khoản chỉ thuộc một nhà**, nên tên đăng nhập **duy nhất toàn hệ thống** (không phân biệt hoa thường).
4. **Tài khoản cũ không bị bắt đổi mật khẩu**; mật khẩu cũ tự nâng cấp lên băm khi đăng nhập lần đầu (app chỉ nhắc nhẹ nên đổi, vì mật khẩu cũ rất yếu).
5. **Đổi mật khẩu thì mọi thiết bị khác tự đăng xuất.**
6. **Session chuyển sang cookie HttpOnly**; mọi người đăng nhập lại một lần sau khi triển khai.
7. **Chỉ chủ nhà sửa được Cấu hình nhà.**
8. **Quên mật khẩu:** người dùng liên hệ **HienDC - 0363729276** (hiện ngay ở màn đăng nhập); HienDC đặt lại bằng hàm trong Apps Script (xem "Quy trình đặt lại mật khẩu").
9. **Chủ nhà được xoá thành viên** khỏi nhà (xem quy tắc bên dưới).

## Quy tắc xoá thành viên

- Chỉ chủ nhà, chỉ xoá thành viên **cùng nhà**, không xoá được chính mình hay chủ nhà. Có hộp xác nhận.
- Người bị xoá: tài khoản chuyển `status=removed` (đăng nhập không được, session đang mở mất hiệu lực ngay nhờ kiểm tra ở `Code.gs`), việc hằng ngày và đăng ký thông báo của họ bị xoá.
- **Khoản chi họ đã nhập vẫn ở lại trong nhà** (giữ nguyên lịch sử/thống kê của gia đình).
- **Tên đăng nhập của người bị xoá bị giữ chỗ vĩnh viễn** để không ai đăng ký trùng tên rồi đứng tên các khoản chi cũ.
- Phiên bản này chưa có chuyển quyền chủ nhà và chưa có "tự rời nhà".

## Quy trình đặt lại mật khẩu (HienDC làm tay)

Hàm `adminResetPassword('ten', 'matkhautam')` trong Apps Script (chạy tay từ editor, không có API công khai): ghi mật khẩu tạm vào `legacy_pass`, xoá hash, tăng `pv` (đăng xuất mọi thiết bị của người đó). Người dùng đăng nhập bằng mật khẩu tạm, app tự băm lại và nhắc đổi mật khẩu. Dùng được cả khi chủ nhà quên mật khẩu.

## Nguyên tắc cách ly (quan trọng nhất)

- Ranh giới an ninh nằm ở **server Vercel (`api/pf.js`)**: session ký HMAC chứa `house_id`; **house_id luôn lấy từ session, không bao giờ nhận từ trình duyệt**.
- Apps Script là lớp thứ hai (phòng thủ nhiều lớp): mọi lệnh đọc/ghi đều nhận `house_id` và tự lọc/kiểm tra, nên một lỗi ở `pf.js` không làm lộ nhà khác.
- Giới hạn cần biết: ai có quyền mở Google Sheet gốc vẫn thấy hết (cách ly ở mức ứng dụng, không phải mức Sheet).

## Mô hình dữ liệu (cùng 1 Google Sheet)

| Tab | Cột | Ghi chú |
|---|---|---|
| `houses` (mới) | `house_id`, `code`, `owner`, `app_name`, `household_name`, `slogan`, `primary_color`, `monthly_budget`, `created_at` | Cấu hình chuyển từ tab `config` sang đây, mỗi nhà một dòng. `code` = mã nhà để tham gia (8 ký tự, bỏ chữ dễ nhầm 0/O/1/I), có thể đổi mã mà `house_id` không đổi. |
| `users` (mới) | `username`, `pass_hash`, `salt`, `house_id`, `role` (`owner`/`member`), `status`, `pv`, `created_at`, `legacy_pass` | Băm bằng `crypto.scrypt` ở Vercel (Apps Script chỉ lưu, không băm). `legacy_pass` chỉ dùng cho tài khoản cũ/đặt lại, xoá ngay sau lần đăng nhập đầu tiên. |
| `transactions` | thêm cột `house_id` (cột G) | Dòng cũ được điền nhà cũ khi migrate. |
| `habits`, `habit_logs` | không đổi | Đã lọc theo `username`; mỗi người thuộc đúng 1 nhà nên tự cách ly. |
| `push_subs` | thêm cột `house_id` | `notifySpend` chỉ gửi trong cùng nhà. |
| `config` (cũ) | giữ nguyên, không xoá | Làm bản sao lưu để quay lại; không còn được app đọc. |

Tên đăng nhập duy nhất toàn hệ thống (không phân biệt hoa thường). Để hạn chế dò tên: việc kiểm tra "tên đã tồn tại" chỉ xảy ra **sau khi mã nhà đã đúng** và đã qua rate limit khi "Tham gia nhà"; riêng đường "Tạo nhà mới" không có mã nên chỉ dựa vào giới hạn IP (rủi ro còn lại: kẻ lạ vẫn dò được một số ít tên/ngày qua đường này, xem mục G); thông báo trùng tên chung chung ("Tên đăng nhập không dùng được").
`users` có thêm cột `status` (`active`/`removed`) và `pv` (phiên bản mật khẩu, tăng khi đổi/đặt lại mật khẩu).
Mọi `house_id`, `id` khoản chi, `id` việc mới tạo dùng **số ngẫu nhiên 128-bit** (không dùng `Date.now()` đoán được).

## API mới / thay đổi (`api/pf.js`, `apps-script/Code.gs`)

- `register_join {username, password, code}`: qua rate limit → kiểm tra mã nhà → tên chưa dùng → tạo user `member` → trả session (cookie).
- `register_create {house_name, username, password}`: qua rate limit theo IP (và trần toàn hệ thống) → tạo nhà + sinh mã + user `owner` → trả session và mã nhà.
- `login {username, password}`: tra bảng `users` (chỉ `status=active`), so băm scrypt+pepper hằng thời gian; tài khoản `legacy_pass` thì so chữ thường rồi **tự nâng cấp lên băm**. Session `{u, h, pv, exp}` trong cookie.
- `change_password {old_password, new_password}`: xác minh mật khẩu cũ, lưu băm mới, tăng `pv`, cấp lại cookie cho thiết bị hiện tại.
- `house_info`: trả tên nhà, mã nhà, danh sách thành viên (tên, vai trò) **của nhà mình**.
- `regenerate_code` (chủ nhà): đổi sang mã ngẫu nhiên mới khi lộ mã.
- `remove_member {username}` (chủ nhà): xem "Quy tắc xoá thành viên".
- `logout`: xoá cookie.
- `list/add/update/delete/setconfig/habit_*/push_*`: giữ nguyên giao diện (`setconfig` chỉ chủ nhà), nhưng truyền `house_id` từ session xuống Apps Script; `update/delete` kiểm tra khoản chi thuộc đúng nhà (và đúng người, như hiện nay). `publicConfig` chỉ trả tên thành viên của nhà mình.
- Phản hồi lỗi không tiết lộ thông tin nhà khác (mã sai chỉ báo "mã nhà không đúng").
- Chống dò: rate limit (mục B) và trễ khi sai; mã nhà sinh ra 10 ký tự (~50 bit).

## Giao diện (`index.html`)

- Màn đăng nhập: giữ tên + mật khẩu, thêm link "Chưa có tài khoản? Đăng ký" và dòng **"Quên mật khẩu? Liên hệ HienDC - 0363729276"** (bấm gọi được trên điện thoại, dạng `tel:`).
- Màn **Đăng ký**: chọn "Tham gia nhà" (tên đăng nhập, mật khẩu, nhập lại mật khẩu, **mã nhà**) hoặc "Tạo nhà mới" (tên nhà, tên đăng nhập, mật khẩu). Tạo xong hiện **mã nhà** kèm nút Sao chép để gửi cho người nhà.
- Màn **Tài khoản**: thêm "Đổi mật khẩu" (mật khẩu cũ, mới, nhập lại), khối "Nhà của bạn" (tên nhà, mã nhà + Sao chép, danh sách thành viên). Chủ nhà thấy thêm nút **Đổi mã nhà** và nút **Xoá** cạnh từng thành viên (có xác nhận). Thành viên thường **không thấy** nút Cấu hình nhà.
- Tài khoản cũ còn mật khẩu yếu: hiện dải nhắc "Nên đổi mật khẩu" (không bắt buộc).
- Chế độ Trải nghiệm: ẩn Đổi mật khẩu/Mã nhà (không có tài khoản thật).
- Đúng ngôn ngữ thiết kế hiện có, dùng được ở < 400px và ≥ 1024px.
- Quy tắc: tên đăng nhập 3–30 ký tự `a-z 0-9 . _`; mật khẩu ≥ 8 ký tự, không nằm trong danh sách mật khẩu phổ biến (123456, 12345678, password...), không trùng tên đăng nhập.
- Lỗi sai tên/mật khẩu luôn cùng một câu chung chung.

## Bảo mật (mô hình đe doạ và biện pháp)

Kẻ tấn công giả định: người lạ trên Internet (biết URL app, có thể biết URL Apps Script), một thành viên nhà A có ý đồ xem nhà B, và người nhặt được bản dump Google Sheet.

### A. Chống dò và quét thông tin
| Nguy cơ | Biện pháp |
|---|---|
| Dò tên đăng nhập | Mọi lỗi đăng nhập trả **cùng một thông báo và cùng thời gian xử lý** (tên không tồn tại vẫn chạy một lần băm giả). Kiểm tra trùng tên khi đăng ký chỉ chạy sau khi mã nhà đúng (xem Mô hình dữ liệu). Tài khoản bị xoá/`removed` báo lỗi y như sai mật khẩu. |
| Dò mã nhà (khi đăng ký) | Mã sinh ra 10 ký tự, bảng 31 ký tự (~50 bit); mã HienDC tự sửa nên đặt ≥ 8 ký tự khó đoán. Giới hạn lần thử (mục B). Sai mã chỉ báo "Mã nhà không đúng". |
| Dò `id` (IDOR) | Id ngẫu nhiên 128-bit; **mọi** lệnh đọc/ghi kiểm tra `house_id` ở cả Vercel lẫn Apps Script; khoản chi của nhà khác trả `not_found` (không phải `forbidden`, để không lộ là id tồn tại). |
| Quét `list` để lấy dữ liệu | `list` chỉ trả dữ liệu đúng nhà trong session; không có API nào liệt kê nhà, thành viên hay mã nhà của nhà khác. |
| Mass assignment | Server bỏ qua mọi `house_id`/`username`/`role` do trình duyệt gửi, chỉ lấy từ session. |
| Phản hồi lộ thông tin | Lỗi chung (`upstream_error`...), không trả stack, không trả URL Apps Script, mật khẩu, hash, endpoint push. `publicConfig` lọc theo nhà. |
| Quét file trên website | Giữ `.vercelignore` (loại `apps-script/`, `tests/`, `docs`...) và **kiểm tra lại sau deploy** bằng cách tải thử `/apps-script/Code.gs`, `/api/_gas.js`, `/tests/...`, `/.env.local`: phải 404. |

### B. Chống đoán mật khẩu / mã (rate limit)
- Vercel chạy không trạng thái nên bộ đếm lưu ở tab `throttle` của Sheet (khoá = băm của IP + loại việc, và băm của `nhà+tên`); **không lưu IP thô hay mật khẩu**.
- Đăng nhập: sai 5 lần/15 phút (theo IP, theo tài khoản) thì khoá, thời gian khoá tăng dần. Đăng ký/đoán mã nhà: 10 lần sai/giờ/IP, và trần toàn hệ thống để chặn tấn công phân tán.
- Đánh đổi: khoá theo tài khoản có thể bị lợi dụng để làm phiền (DoS) người dùng thật; chọn khoá theo cặp (IP, tài khoản) là chính, khoá chỉ theo tài khoản ở ngưỡng cao hơn.
- Tạo nhà mới: chỉ giới hạn theo IP (3 nhà/ngày/IP) cộng trần toàn hệ thống (30 nhà/ngày); mỗi lần thử tạo nhà (kể cả thất bại vì trùng tên) đều tính vào bộ đếm, để đường này không dùng để dò tên đăng nhập hàng loạt. Đánh đổi: người dùng sau cùng một mạng chung (cùng IP) có thể chạm giới hạn; kẻ tấn công đổi IP vẫn vượt được giới hạn IP nhưng bị trần toàn hệ thống chặn.

### C. Mật khẩu
- Băm `scrypt` (N=2^15, salt riêng mỗi người) **cộng "pepper" bí mật trong biến môi trường Vercel** (`PASSWORD_PEPPER`): lộ riêng Google Sheet thì không bẻ khoá offline được.
- So sánh bằng `timingSafeEqual`. Không bao giờ ghi log mật khẩu.
- **Tài khoản cũ có mật khẩu rất yếu** (vd. 4 chữ số): theo quyết định, **không bắt đổi**; mật khẩu chữ thường cũ bị xoá khỏi Sheet ngay khi tự nâng lên băm ở lần đăng nhập đầu. Rủi ro còn lại: mật khẩu yếu chỉ bị đoán **online**, bị rate limit chặn; vì có pepper nên lộ riêng Sheet không bẻ offline được. Vẫn khuyên đổi (dải nhắc trong app).
- Từ lúc `migrate()` đến khi mọi người đăng nhập lần đầu, `legacy_pass` vẫn là chữ thường trong Sheet (giống hiện nay); sau đó chạy `purgeLegacy()` để xoá các ô còn sót.

### D. Phiên đăng nhập
- Chuyển từ `Bearer` lưu `localStorage` (XSS đánh cắp được) sang **cookie `HttpOnly; Secure; SameSite=Strict`**, kèm kiểm tra header `Origin` (chống CSRF).
- Session chứa `pv` (phiên bản mật khẩu): **đổi mật khẩu thì mọi thiết bị khác tự đăng xuất**. Để không thêm một lượt gọi Sheet, `pf.js` gửi `{user, house, pv}` kèm lệnh nghiệp vụ và `Code.gs` tự xác minh ngay trong lệnh đó (user còn tồn tại, đúng nhà, đúng `pv`) nên cũng thu hồi tức thì khi user bị xoá.
- Hạn session rút còn 14 ngày; đăng xuất xoá cookie.

### E. Apps Script và Vercel
- `TOKEN` chung: đặt lại thành chuỗi ngẫu nhiên ≥ 32 byte, so sánh hằng thời gian trong `Code.gs`; nên **xoay (đổi) token một lần** khi triển khai bản này vì Apps Script đang để "Anyone".
- Các lệnh nhạy cảm xuyên nhà (`push_list`, `habit_all`) chỉ server cron/Vercel gọi được (cần TOKEN) và luôn trả kèm `house_id` để `_push.js` lọc.
- Header an toàn thêm vào `vercel.json`: `Content-Security-Policy` (`frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `object-src 'none'`, `connect-src 'self'`), `Strict-Transport-Security`, `Permissions-Policy`, `Cache-Control: no-store` cho `/api/*`. Giới hạn thực tế: app dùng script nội tuyến nên CSP phải có `'unsafe-inline'` cho script; bù lại tuyệt đối không dùng `innerHTML` với dữ liệu người dùng (đã rà: hiện chỉ gán SVG/HTML tĩnh; sẽ thêm test chặn tái phạm).
- Chặn **chèn công thức vào Sheet** (`=HYPERLINK(...)`): mọi ô ghi vào Sheet đặt định dạng text trước (như đang làm) và thêm kiểm tra độ dài/ký tự cho tên nhà, tên đăng nhập.
- Giới hạn kích thước body, độ dài mọi trường; từ chối JSON dị dạng.

### F. Nhật ký và theo dõi
- Tab `security_log` (ghi: thời điểm, loại sự kiện, nhà, tên, băm IP) cho: đăng nhập sai, bị khoá, đăng ký, đổi mật khẩu, đổi mã nhà. Không ghi mật khẩu, mã nhà, token.
- Đề nghị bạn xem tab này định kỳ; chưa làm cảnh báo tự động.

### G. Rủi ro còn lại (nói thẳng)
- Ai có quyền mở Google Sheet gốc hoặc có TOKEN/pepper thì vẫn đọc được hết (cách ly ở mức ứng dụng). Hãy hạn chế người được chia sẻ Sheet và bảo vệ tài khoản Google/Vercel bằng xác thực 2 bước.
- Không có mã mời tạo nhà nên ai cũng tạo được nhà; chỉ có giới hạn IP chặn lạm dụng. Nếu thấy nhà rác trong tab `houses`, có thể thêm mã mời sau.
- Quên mật khẩu chưa tự khôi phục được (không có email): phải liên hệ HienDC, nên HienDC là điểm tin cậy duy nhất và cần xác minh danh tính người nhờ đặt lại.
- Không thể đảm bảo tuyệt đối 100% an toàn; plan này giảm bề mặt tấn công và có test cho từng nguy cơ ở trên.

## Các bước triển khai

1. Plan đã chốt (file này).
2. `Code.gs`: tab `houses`/`users`/`throttle`/`security_log`, thêm `house_id` cho giao dịch và push, các lệnh mới, lọc theo nhà ở mọi lệnh; hàm `migrate()` chạy tay một lần (tạo nhà cũ với mã app sinh, chuyển `config`→`houses`, `config.users`→`users` với `legacy_pass`, đặt chủ nhà là `hiendc` trừ khi chỉ định khác, điền `house_id` cho dữ liệu cũ); `adminResetPassword()`, `purgeLegacy()`.
3. `api/pf.js`: băm scrypt + pepper, session cookie có `house_id`/`pv`, các action mới, truyền `house_id` xuống mọi lệnh, rate limit, nhật ký; `api/_push.js`: lọc theo nhà; `vercel.json`: header bảo mật.
4. `index.html`: màn đăng ký, đổi mật khẩu, thông tin nhà, quản lý thành viên, dòng liên hệ quên mật khẩu.
5. Test (xem dưới), cập nhật `README`/`DEPLOY`.

## Triển khai lên production (bạn phải làm tay, tôi không làm được)

`Code.gs` và `pf.js` phụ thuộc nhau, nên có khoảng gián đoạn ngắn giữa bước 4 và 6. Làm đúng thứ tự:

1. **Sao lưu** Google Sheet (File → Make a copy).
2. **Sinh bí mật mới** (chạy trên máy bạn, không gửi cho ai):
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` chạy 2 lần: một cho `TOKEN` mới, một cho `PASSWORD_PEPPER`.
3. Trong Apps Script: dán toàn bộ `apps-script/Code.gs` mới → chạy `setup()` → chạy `migrate()` (hoặc `migrate('hiendc')` để chỉ định chủ nhà) → xem **Execution log** lấy mã nhà (cũng xem/sửa được trong tab `houses`, cột `code`; mã sửa tay cần ≥ 8 ký tự, A–Z và 0–9).
4. Đổi Script Property `TOKEN` thành giá trị mới, **Deploy → Manage deployments → Edit → New version**.
5. Trên Vercel đặt biến môi trường (Production): `APPS_TOKEN` = TOKEN mới, `PASSWORD_PEPPER` = chuỗi mới (giữ bí mật, đừng đổi sau này).
6. Deploy Vercel bản mới (push code hoặc `npx vercel --prod`). Mọi người sẽ phải đăng nhập lại một lần.
7. **Kiểm tra sau deploy:** mở thử các đường dẫn sau, tất cả phải ra 404: `/apps-script/Code.gs`, `/api/_gas.js`, `/tests/proxy.test.js`, `/.env.local`, `/dev-server.js`; kiểm tra `/` có header `Content-Security-Policy`.
8. Đăng nhập thử bằng tài khoản cũ (`hiendc` / mật khẩu cũ), đổi mật khẩu ngay. Khi mọi người đã đăng nhập ít nhất một lần, chạy `purgeLegacy()` trong Apps Script để xoá mật khẩu chữ thường còn sót.
9. Quên mật khẩu của ai đó: chạy `adminResetPassword('tenuser', 'matkhautam8kytu')` trong Apps Script rồi báo mật khẩu tạm cho họ.
10. **Quay lại nếu có sự cố:** trả `TOKEN` về giá trị cũ, deploy lại phiên bản Apps Script trước đó và deploy Vercel bản cũ; tab `config` và dữ liệu cũ vẫn nguyên (cột `house_id` thêm vào không ảnh hưởng bản cũ).

Chạy thử trên máy (`node dev-server.js`) vẫn nối vào Google Sheet THẬT qua `.env.local`: chỉ làm sau khi bước 3–4 xong và `.env.local` có `PASSWORD_PEPPER`.

## Kiểm thử

- `tests/proxy.test.js` mở rộng với Sheet giả nhiều nhà, bắt buộc có các ca cách ly:
  - Người nhà A không thấy khoản chi/cấu hình/thành viên nhà B ở `list`; không `update`/`delete` được khoản của nhà B kể cả khi đoán đúng `id`.
  - Session sửa `house_id` (giả mạo) bị từ chối; body gửi kèm `house_id` bị bỏ qua.
  - `setconfig` chỉ đổi nhà mình. `notifySpend` chỉ gửi đúng nhà.
  - Đăng ký: mã sai bị từ chối; trùng tên (khác hoa/thường) bị từ chối; mật khẩu ngắn/phổ biến bị từ chối; tạo nhà quá 3 lần/ngày/IP và vượt trần toàn hệ thống bị từ chối; thử tạo nhà thất bại vẫn tính vào bộ đếm.
  - Phân quyền: thành viên thường gọi `setconfig`/`regenerate_code`/`remove_member` bị từ chối; chủ nhà A không xoá được thành viên nhà B; không xoá được chủ nhà/chính mình; người bị xoá mất session ngay, tên bị giữ chỗ, khoản chi cũ vẫn còn.
  - Đổi mật khẩu: sai mật khẩu cũ bị từ chối; đổi xong đăng nhập bằng mật khẩu mới, mật khẩu cũ không còn dùng được.
  - Tài khoản cũ đăng nhập được lần đầu (không bị bắt đổi) và được nâng lên băm; `adminResetPassword` hoạt động và đăng xuất thiết bị cũ.
  - **Test bảo mật:** đăng nhập tên không tồn tại và sai mật khẩu cho cùng thông báo/thời gian xấp xỉ; khoá sau 5 lần sai; đoán mã nhà bị chặn sau ngưỡng; id nhà khác trả `not_found`; body có `house_id`/`role` giả bị bỏ qua; cookie có đủ cờ `HttpOnly/Secure/SameSite`; sai `Origin` bị từ chối; đổi mật khẩu làm session cũ mất hiệu lực; giá trị bắt đầu bằng `=` lưu thành chữ; phản hồi lỗi không chứa URL Apps Script/hash/token; quét mã nguồn không còn `innerHTML` nhận dữ liệu người dùng; sau deploy các đường dẫn nhạy cảm trả 404.
- `node --test tests/*.test.js` pass.
- Chạy `node dev-server.js`, kiểm tra tay bằng Chrome 390px/1200px các màn mới. Không thử bằng dữ liệu/tài khoản thật (gọi Google Sheet thật); dùng một Sheet thử nếu bạn có.

## Việc còn lại trước khi code

Không còn câu hỏi mở. Chỉ cần bạn ra lệnh "triển khai" để bắt đầu. Khi lên production bạn cần chuẩn bị `PASSWORD_PEPPER` (tôi sẽ hướng dẫn cách sinh chuỗi ngẫu nhiên).
