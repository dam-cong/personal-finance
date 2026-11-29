# Personal Finance Chat (bản đơn giản)

Quản lý chi tiêu qua giao diện chat. Nhắn `Cafe 45k` → ghi vào Google Sheet;
xem thống kê ở tab Dashboard (tuần / tháng / quý / năm).

- **Giao diện:** một trang HTML tĩnh (`index.html` + `parser.js`), không cần build.
- **API + dữ liệu:** Google Apps Script gắn với Google Sheet
  ([`apps-script/Code.gs`](apps-script/Code.gs)).
- **Cấu hình** (tên nhà, khẩu hiệu, màu, danh sách người nhập): tab `config`
  trong chính Google Sheet.
- **Truy cập:** người dùng đăng nhập bằng tài khoản trong dòng `users` của tab `config` (`tên:mật khẩu`). URL Apps Script và mã chung nằm ở biến môi trường Vercel, đi qua `api/pf.js`.

## Cấu trúc

```
index.html          giao diện (Chat + Dashboard)
api/pf.js           Vercel function: đăng nhập + proxy tới Apps Script
parser.js           phân tích "Cafe 45k" → nội dung + số tiền
icons/, manifest.webmanifest  icon "Thêm vào Màn hình chính" + PWA
apps-script/Code.gs mã dán vào Apps Script của Google Sheet
dev-server.js      chạy thử trên máy: node dev-server.js
tests/              node tests/parser.test.js, node tests/proxy.test.js
vercel.json         cấu hình deploy static lên Vercel
docs/               tài liệu (v1.0 đóng băng, v2.0 hiện hành)
```

## Cài đặt

1. Làm theo [hướng dẫn](docs/v2.0/simple-sheets-guide.md): tạo Sheet + Apps Script,
   đặt `TOKEN`, deploy Web app, lấy URL.
2. Trong tab `config` của Sheet, đặt dòng `users` = `tên:mật khẩu,tên2:mật khẩu2`.
3. Deploy lên Vercel (mục dưới) và đặt 2 biến môi trường.
4. Mở trang web, đăng nhập.

## Deploy lên Vercel

Site tĩnh + một Vercel function (`api/pf.js`), không cần build.

1. Vercel → **Add New… → Project** → chọn repo này.
2. **Framework Preset:** Other. **Root Directory:** để trống (gốc repo).
3. **Settings → Environment Variables** (Production + Preview):
   - `APPS_SCRIPT_URL` — URL Web app Apps Script
   - `APPS_TOKEN` — đúng giá trị `TOKEN` trong Script Properties
4. **Deploy** (hoặc **Redeploy** sau khi thêm biến). CLI: `npx vercel --prod`.

URL Apps Script và mã chung chỉ nằm ở server Vercel, không gửi xuống trình duyệt.

## Việc hằng ngày (check-list)

Tab **Hằng ngày** (thanh tab dưới trên điện thoại, nút chuyển *Thống kê | Hằng ngày* trên máy tính): mỗi tài khoản tự lập việc (tập thể dục, đọc sách…), chọn các thứ trong tuần, tích khi xong, xem vòng tiến độ, chuỗi ngày liên tiếp và biểu đồ tỷ lệ hoàn thành 7/30 ngày. Dữ liệu nằm ở 2 tab `habits` và `habit_logs` trong Google Sheet (tự tạo lần đầu). **Cần dán `apps-script/Code.gs` mới và deploy phiên bản mới** để dùng chức năng này.

## Cầu nguyện

Trong **Tài khoản → Cầu nguyện** có 2 nút: *Cầu nguyện kinh tối* và *Xét mình xưng tội*, mở màn đọc từ 2 file Markdown `docs/v2.0/cau-nguyen/kinh-toi.md` và `huong-dan-xet-minh-xung-toi.md` (có chỉnh cỡ chữ, đọc được khi mất mạng sau lần mở đầu). Sửa hai file này là nội dung trong app đổi theo; `.vercelignore` chỉ đưa các file `.md` đó lên khi deploy.

## Thông báo trên điện thoại

Trong **Tài khoản → Thông báo** (chỉ hiện trên điện thoại/máy tính bảng): bật để nhận thông báo khi người khác trong nhà ghi **khoản chi mới**, và **nhắc việc hằng ngày lúc 20:00** nếu còn việc chưa tích. iPhone cần *Thêm vào MH chính* và iOS 16.4 trở lên.

Cần đặt biến môi trường trên Vercel (Production) rồi Redeploy: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (dạng `mailto:ban@example.com`), `CRON_SECRET`. Tạo khoá VAPID bằng `npm install` rồi `npx web-push generate-vapid-keys`. Cron nhắc việc cấu hình trong `vercel.json` (gói Hobby có thể lệch tới ~1 giờ); thử cục bộ: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:8000/api/remind`.

## Dùng như app trên điện thoại

Mở site bằng trình duyệt điện thoại rồi **Thêm vào màn hình chính** (iOS: Chia sẻ → Thêm vào MH chính; Android: nút *Cài app* trong tab Tài khoản). App có thanh tab dưới, mở được khi mất mạng (service worker `sw.js`) và tự gửi các khoản đã nhập lúc offline khi có mạng lại. Cập nhật code không cần cài lại.

## Chạy thử trên máy

Đặt 2 biến trên vào `.env.local` (không commit), rồi:

```
node dev-server.js
```

Trên Windows có thể **bấm đôi `run.bat`** (hoặc `npm start`): script tự kiểm tra Node.js, `.env.local`, cài thư viện lần đầu, rồi chạy server và mở trình duyệt. Chạy cổng khác: `run.bat 3000`.

Mở http://localhost:8000. (Không cần đăng nhập Vercel; hoặc dùng `npx vercel dev` nếu đã đăng nhập.)

## Kiểm thử

```
node tests/parser.test.js
node tests/proxy.test.js
```

## Tài liệu

- [Kế hoạch bản đơn giản](docs/v2.0/simple-sheets-plan.md)
- [Hướng dẫn cài đặt](docs/v2.0/simple-sheets-guide.md)
- [Version 1.0 (Go + React, đã ngừng)](docs/v1.0/README.md)
