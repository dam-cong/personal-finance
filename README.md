# Personal Finance Chat (bản đơn giản)

Quản lý chi tiêu qua giao diện chat. Nhắn `Cafe 45k` → ghi vào Google Sheet;
xem thống kê ở tab Dashboard (tuần / tháng / quý / năm).

- **Giao diện:** một trang HTML tĩnh (`index.html` + `parser.js`), không cần build.
- **API + dữ liệu:** Google Apps Script gắn với Google Sheet
  ([`apps-script/Code.gs`](apps-script/Code.gs)).
- **Nhiều nhà:** mỗi nhà có dữ liệu và cấu hình riêng (tab `houses`), nhà nào chỉ xem được dữ liệu nhà đó.
  Người dùng tự **đăng ký** (tham gia nhà bằng *mã nhà*, hoặc tạo nhà mới), tự **đổi mật khẩu**;
  chủ nhà sửa cấu hình, đổi mã nhà, xoá thành viên. Tài khoản ở tab `users` (mật khẩu băm scrypt + pepper).
- **Truy cập:** phiên đăng nhập nằm trong cookie HttpOnly. URL Apps Script, mã chung và pepper nằm ở biến môi trường Vercel, đi qua `api/pf.js`.
- **Quên mật khẩu:** liên hệ HienDC (xem [hướng dẫn nâng cấp](docs/v2.0/multi-house-accounts-plan.md)).

## Cấu trúc

```
index.html          giao diện (Chat + Dashboard)
api/pf.js           Vercel function: đăng nhập + proxy tới Apps Script
parser.js           phân tích "Cafe 45k" → nội dung + số tiền
icons/, manifest.webmanifest  icon "Thêm vào Màn hình chính" + PWA
apps-script/Code.gs mã dán vào Apps Script của Google Sheet
dev-server.js      chạy thử trên máy: node dev-server.js
tests/              node --test tests/*.test.js (proxy.test.js chạy Code.gs thật trên Sheet giả: test cách ly giữa các nhà)
vercel.json         cấu hình deploy static lên Vercel
docs/               tài liệu (v1.0 đóng băng, v2.0 hiện hành)
```

## Cài đặt

1. Làm theo [hướng dẫn](docs/v2.0/simple-sheets-guide.md): tạo Sheet + Apps Script,
   đặt `TOKEN`, deploy Web app, lấy URL.
2. Chạy `setup()` trong Apps Script. Sheet mới: mở trang web → **Đăng ký → Tạo nhà mới**.
   Nâng cấp từ bản một nhà: làm theo mục "Triển khai lên production" trong
   [docs/v2.0/multi-house-accounts-plan.md](docs/v2.0/multi-house-accounts-plan.md) (chạy `migrate()`).
3. Deploy lên Vercel (mục dưới) và đặt 3 biến môi trường.
4. Mở trang web, đăng nhập.

## Deploy lên Vercel

Site tĩnh + một Vercel function (`api/pf.js`), không cần build.

1. Vercel → **Add New… → Project** → chọn repo này.
2. **Framework Preset:** Other. **Root Directory:** để trống (gốc repo).
3. **Settings → Environment Variables** (Production + Preview):
   - `APPS_SCRIPT_URL` — URL Web app Apps Script
   - `APPS_TOKEN` — đúng giá trị `TOKEN` trong Script Properties (chuỗi ngẫu nhiên ≥ 32 ký tự)
   - `PASSWORD_PEPPER` — chuỗi bí mật ngẫu nhiên ≥ 32 ký tự để băm mật khẩu (không đổi sau khi đã có người dùng, nếu đổi mọi người phải được đặt lại mật khẩu).
     Sinh bằng: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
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
