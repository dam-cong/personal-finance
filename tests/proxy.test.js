// Test api/pf.js chạy cùng Code.gs THẬT (Sheet giả trong bộ nhớ): cách ly giữa các nhà, đăng ký, mật khẩu, bảo mật.
const test = require('node:test');
const assert = require('node:assert');

process.env.APPS_SCRIPT_URL = 'https://example.test/exec';
process.env.APPS_TOKEN = 'token-test-123';
process.env.PASSWORD_PEPPER = 'pepper-test-abc';

const handler = require('../api/pf');
const { createGas } = require('./gas-harness');
const { sign, verify, weakPassword } = handler._test;

let gas;
let ipN = 0;
global.fetch = async (url, opts) => {
  const out = gas.post(JSON.parse(opts.body));
  return { json: async () => JSON.parse(JSON.stringify(out)) };
};

function world() {
  gas = createGas('token-test-123');
  gas.run('setup');
  ipN = 0;
}
// Gửi một yêu cầu tới handler như trình duyệt; mỗi lời gọi mặc định có IP riêng (trừ khi truyền ip).
function call(body, cookie, o) {
  o = o || {};
  const headers = { host: 'app.example.com', 'x-real-ip': o.ip || ('10.0.0.' + (++ipN)) };
  if (cookie) headers.cookie = cookie;
  if (o.origin !== undefined) headers.origin = o.origin;
  return new Promise((resolve) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; },
      end(s) { resolve({ status: this.statusCode, body: JSON.parse(s), setCookie: this.headers['Set-Cookie'] || '' }); } };
    handler({ method: o.method || 'POST', body, headers }, res);
  });
}
const ck = (r) => (r.setCookie.match(/^pf_s=([^;]*)/) || [])[1] ? 'pf_s=' + r.setCookie.match(/^pf_s=([^;]*)/)[1] : '';

async function createHouse(name, user, pw, ip) {
  const r = await call({ action: 'register_create', house_name: name, username: user, password: pw }, '', { ip });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return { cookie: ck(r), code: r.body.house_code };
}
async function join(code, user, pw, ip) {
  const r = await call({ action: 'register_join', code, username: user, password: pw }, '', { ip });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return ck(r);
}
const add = (cookie, content, amount) => call({ action: 'add', content, amount }, cookie);

// Hai nhà: A (alice chủ, bob thành viên), B (carol chủ)
async function twoHouses() {
  world();
  const A = await createHouse('Nhà A', 'alice', 'matkhau-A-1', '1.1.1.1');
  const bob = await join(A.code, 'bob', 'matkhau-B-1', '1.1.1.2');
  const B = await createHouse('Nhà B', 'carol', 'matkhau-C-1', '1.1.1.3');
  return { A, alice: A.cookie, bob, B, carol: B.cookie };
}

test('phiên: ký, sai khoá, bị sửa, hết hạn', () => {
  const s = sign('t', { u: 'a', h: 'H', pv: 2 });
  assert.deepStrictEqual(verify('t', s), { u: 'a', h: 'H', pv: 2 });
  assert.strictEqual(verify('khac', s), null);
  assert.strictEqual(verify('t', s.slice(0, -2) + 'xx'), null);
  assert.strictEqual(verify('t', sign('t', { u: 'a', h: 'H', pv: 1 }, Date.now() - 15 * 864e5)), null);
  assert.strictEqual(verify('t', 'abc'), null);
  assert.strictEqual(verify('t', undefined), null);
});

test('mật khẩu yếu bị từ chối', () => {
  assert.ok(weakPassword('1234567', 'x'));
  assert.ok(weakPassword('12345678', 'x'));
  assert.ok(weakPassword('aaaaaaaaaa', 'x'));
  assert.ok(weakPassword('xin-chao-alice-1', 'alice'));
  assert.strictEqual(weakPassword('mot-mat-khau-tot', 'alice'), '');
});

test('đăng ký tạo nhà: cookie HttpOnly + SameSite=Strict + Secure, trả mã nhà, không trả session trong body', async () => {
  world();
  const r = await call({ action: 'register_create', house_name: 'Nhà A', username: 'Alice', password: 'matkhau-A-1' });
  assert.strictEqual(r.status, 200);
  assert.match(r.setCookie, /HttpOnly/);
  assert.match(r.setCookie, /SameSite=Strict/);
  assert.match(r.setCookie, /Secure/);
  assert.strictEqual(r.body.username, 'alice'); // tên chuẩn hoá chữ thường
  assert.match(r.body.house_code, /^[A-HJ-NP-Z2-9]{10}$/);
  assert.strictEqual(r.body.session, undefined);
});

test('tham gia nhà: mã sai bị từ chối, mã đúng (không phân biệt hoa thường/khoảng trắng) vào được, trùng tên bị từ chối', async () => {
  world();
  const A = await createHouse('Nhà A', 'alice', 'matkhau-A-1', '1.1.1.1');
  let r = await call({ action: 'register_join', code: 'SAIMASAIMA', username: 'bob', password: 'matkhau-B-1' });
  assert.strictEqual(r.status, 400); assert.strictEqual(r.body.error, 'bad_code');
  r = await call({ action: 'register_join', code: ' ' + A.code.toLowerCase().slice(0, 5) + '-' + A.code.toLowerCase().slice(5) + ' ', username: 'bob', password: 'matkhau-B-1' });
  assert.strictEqual(r.status, 200);
  r = await call({ action: 'register_join', code: A.code, username: 'BOB', password: 'matkhau-B-2' });
  assert.strictEqual(r.status, 409); assert.strictEqual(r.body.error, 'username_unavailable');
  r = await call({ action: 'register_join', code: A.code, username: 'alice', password: 'matkhau-B-2' });
  assert.strictEqual(r.body.error, 'username_unavailable');
});

test('đăng ký: tên và mật khẩu không hợp lệ bị từ chối; tên chỉ được dò sau khi có mã nhà đúng', async () => {
  world();
  const A = await createHouse('Nhà A', 'alice', 'matkhau-A-1', '1.1.1.1');
  let r = await call({ action: 'register_join', code: A.code, username: 'a b', password: 'matkhau-B-1' });
  assert.strictEqual(r.body.error, 'invalid_username');
  r = await call({ action: 'register_join', code: A.code, username: 'bobby', password: '123' });
  assert.strictEqual(r.body.error, 'weak_password');
  // Không có mã đúng thì không biết được "alice" có tồn tại hay không: cùng một lỗi với tên chưa dùng
  const e1 = await call({ action: 'register_join', code: 'KHONGDUNG1', username: 'alice', password: 'matkhau-B-1' });
  const e2 = await call({ action: 'register_join', code: 'KHONGDUNG1', username: 'khongco', password: 'matkhau-B-1' });
  assert.strictEqual(e1.body.error, 'bad_code');
  assert.deepStrictEqual(e1.body, e2.body);
});

test('đoán mã nhà bị chặn sau 10 lần sai từ cùng IP', async () => {
  world();
  await createHouse('Nhà A', 'alice', 'matkhau-A-1', '1.1.1.1');
  let last;
  for (let i = 0; i < 11; i++) last = await call({ action: 'register_join', code: 'DOAN' + i + 'DOAN9', username: 'bob', password: 'matkhau-B-1' }, '', { ip: '9.9.9.9' });
  assert.strictEqual(last.status, 429);
  assert.strictEqual(last.body.error, 'too_many');
});

test('tạo nhà: tối đa 3 nhà/ngày/IP', async () => {
  world();
  for (let i = 0; i < 3; i++) await createHouse('Nhà ' + i, 'user' + i + 'xx', 'matkhau-tot-1', '7.7.7.7');
  const r = await call({ action: 'register_create', house_name: 'Nhà 4', username: 'user4xx', password: 'matkhau-tot-1' }, '', { ip: '7.7.7.7' });
  assert.strictEqual(r.status, 429);
  const other = await call({ action: 'register_create', house_name: 'Nhà 5', username: 'user5xx', password: 'matkhau-tot-1' }, '', { ip: '7.7.7.8' });
  assert.strictEqual(other.status, 200); // IP khác vẫn tạo được
});

test('CÁCH LY: mỗi nhà chỉ thấy khoản chi, cấu hình, thành viên của nhà mình', async () => {
  const w = await twoHouses();
  await add(w.alice, 'Cafe nhà A', 45000);
  await add(w.bob, 'Chợ nhà A', 100000);
  await add(w.carol, 'Bí mật nhà B', 999000);
  await call({ action: 'setconfig', values: { household_name: 'Gia đình A' } }, w.alice);
  let r = await call({ action: 'list' }, w.alice);
  assert.deepStrictEqual(r.body.items.map((x) => x.content).sort(), ['Cafe nhà A', 'Chợ nhà A']);
  assert.strictEqual(r.body.config.household_name, 'Gia đình A');
  r = await call({ action: 'list' }, w.carol);
  assert.deepStrictEqual(r.body.items.map((x) => x.content), ['Bí mật nhà B']);
  assert.strictEqual(r.body.config.household_name, 'Nhà B');
  const all = JSON.stringify(r.body);
  assert.ok(!/alice|bob|Nhà A|Cafe/.test(all), 'nhà B không được thấy gì của nhà A');
  r = await call({ action: 'house_info' }, w.carol);
  assert.deepStrictEqual(r.body.members, [{ username: 'carol', role: 'owner' }]);
  assert.strictEqual(r.body.house.code, w.B.code);
});

test('CÁCH LY: không sửa/xoá được khoản chi của nhà khác dù đoán đúng id; cùng nhà nhưng người khác thì bị cấm', async () => {
  const w = await twoHouses();
  const a = (await add(w.alice, 'Của alice', 50000)).body.item;
  let r = await call({ action: 'update', id: a.id, content: 'Sửa trộm', amount: 1 }, w.carol);
  assert.strictEqual(r.status, 404); // không lộ là id có tồn tại
  r = await call({ action: 'delete', id: a.id }, w.carol);
  assert.strictEqual(r.status, 404);
  r = await call({ action: 'update', id: a.id, content: 'Sửa trộm', amount: 1 }, w.bob);
  assert.strictEqual(r.status, 403);
  r = await call({ action: 'delete', id: a.id }, w.bob);
  assert.strictEqual(r.status, 403);
  r = await call({ action: 'list' }, w.alice);
  assert.strictEqual(r.body.items[0].content, 'Của alice');
  r = await call({ action: 'delete', id: a.id }, w.alice);
  assert.strictEqual(r.status, 200);
});

test('CÁCH LY: body gửi kèm house_id/username/role bị bỏ qua', async () => {
  const w = await twoHouses();
  const r = await call({ action: 'add', content: 'Giả mạo', amount: 1000, house_id: 'nha-khac', username: 'carol', role: 'owner' }, w.alice);
  assert.strictEqual(r.body.item.username, 'alice');
  const mine = await call({ action: 'list' }, w.alice);
  const theirs = await call({ action: 'list' }, w.carol);
  assert.strictEqual(mine.body.items.length, 1);
  assert.strictEqual(theirs.body.items.length, 0);
  const cfg = await call({ action: 'setconfig', values: { household_name: 'X' }, role: 'owner' }, w.bob);
  assert.strictEqual(cfg.status, 403); // thành viên tự xưng chủ nhà vẫn bị cấm
});

test('CÁCH LY: phiên giả (sai chữ ký, đổi nhà, đổi tên) bị từ chối', async () => {
  const w = await twoHouses();
  const real = verify('token-test-123', w.alice.slice(5));
  const houseB = verify('token-test-123', w.carol.slice(5)).h;
  let r = await call({ action: 'list' }, 'pf_s=' + sign('khoa-khac', real));
  assert.strictEqual(r.status, 401);
  r = await call({ action: 'list' }, 'pf_s=' + sign('token-test-123', { u: 'alice', h: houseB, pv: real.pv })); // chữ ký đúng nhưng nhà sai
  assert.strictEqual(r.status, 401);
  r = await call({ action: 'list' }, 'pf_s=' + sign('token-test-123', { u: 'nguoila', h: real.h, pv: 1 }));
  assert.strictEqual(r.status, 401);
  r = await call({ action: 'list' }, 'pf_s=' + sign('token-test-123', { u: 'alice', h: real.h, pv: 99 }));
  assert.strictEqual(r.status, 401);
  r = await call({ action: 'list' }, '');
  assert.strictEqual(r.status, 401);
  r = await call({ action: 'list' }, 'pf_s=rac.rac');
  assert.strictEqual(r.status, 401);
});

test('CÁCH LY: việc hằng ngày của người này không bị người khác xem hoặc tích', async () => {
  const w = await twoHouses();
  const h = (await call({ action: 'habit_save', name: 'Đọc sách', emoji: '📚', days: '1,2,3,4,5,6,7' }, w.alice)).body.habit;
  let r = await call({ action: 'habit_list' }, w.bob);
  assert.deepStrictEqual(r.body.habits, []);
  r = await call({ action: 'habit_list' }, w.carol);
  assert.deepStrictEqual(r.body.habits, []);
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  r = await call({ action: 'habit_check', habit_id: h.id, date: today, done: true }, w.carol);
  assert.strictEqual(r.status, 404);
  r = await call({ action: 'habit_delete', id: h.id }, w.bob);
  assert.strictEqual(r.status, 404);
  r = await call({ action: 'habit_check', habit_id: h.id, date: today, done: true }, w.alice);
  assert.strictEqual(r.status, 200);
});

test('phân quyền: chỉ chủ nhà sửa cấu hình, đổi mã, xoá thành viên', async () => {
  const w = await twoHouses();
  assert.strictEqual((await call({ action: 'setconfig', values: { slogan: 'x' } }, w.bob)).status, 403);
  assert.strictEqual((await call({ action: 'regenerate_code' }, w.bob)).status, 403);
  assert.strictEqual((await call({ action: 'remove_member', username: 'alice' }, w.bob)).status, 403);
  assert.strictEqual((await call({ action: 'setconfig', values: { slogan: 'Vui' } }, w.alice)).status, 200);
  const l = await call({ action: 'list' }, w.carol);
  assert.strictEqual(l.body.config.slogan, ''); // không đụng nhà B
  assert.strictEqual((await call({ action: 'list' }, w.bob)).body.role, 'member');
});

test('đổi mã nhà: mã cũ không còn dùng để tham gia', async () => {
  const w = await twoHouses();
  const r = await call({ action: 'regenerate_code' }, w.alice);
  assert.match(r.body.code, /^[A-HJ-NP-Z2-9]{10}$/);
  assert.notStrictEqual(r.body.code, w.A.code);
  const old = await call({ action: 'register_join', code: w.A.code, username: 'dave', password: 'matkhau-D-1' });
  assert.strictEqual(old.body.error, 'bad_code');
  const neu = await call({ action: 'register_join', code: r.body.code, username: 'dave', password: 'matkhau-D-1' });
  assert.strictEqual(neu.status, 200);
});

test('xoá thành viên: mất phiên ngay, không đăng nhập lại được, tên bị giữ chỗ, khoản chi cũ vẫn còn', async () => {
  const w = await twoHouses();
  await add(w.bob, 'Bob đã chi', 12000);
  assert.strictEqual((await call({ action: 'remove_member', username: 'alice' }, w.alice)).status, 403); // không xoá chính mình/chủ nhà
  assert.strictEqual((await call({ action: 'remove_member', username: 'carol' }, w.alice)).status, 404); // người nhà khác: không tồn tại
  let r = await call({ action: 'remove_member', username: 'bob' }, w.alice);
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await call({ action: 'list' }, w.bob)).status, 401);
  r = await call({ action: 'login', username: 'bob', password: 'matkhau-B-1' });
  assert.strictEqual(r.status, 401);
  r = await call({ action: 'register_join', code: w.A.code, username: 'bob', password: 'matkhau-B-9' });
  assert.strictEqual(r.body.error, 'username_unavailable');
  const l = await call({ action: 'list' }, w.alice);
  assert.deepStrictEqual(l.body.items.map((x) => x.content), ['Bob đã chi']);
  const info = await call({ action: 'house_info' }, w.alice);
  assert.deepStrictEqual(info.body.members.map((m) => m.username), ['alice']);
});

test('đăng nhập: sai mật khẩu và người không tồn tại cho cùng phản hồi; khoá sau 5 lần sai', async () => {
  const w = await twoHouses();
  const a = await call({ action: 'login', username: 'alice', password: 'sai-mat-khau' }, '', { ip: '5.5.5.5' });
  const b = await call({ action: 'login', username: 'khongton', password: 'sai-mat-khau' }, '', { ip: '5.5.5.6' });
  assert.strictEqual(a.status, 401);
  assert.deepStrictEqual(a.body, b.body);
  assert.strictEqual(a.setCookie, '');
  let last;
  for (let i = 0; i < 5; i++) last = await call({ action: 'login', username: 'alice', password: 'sai-' + i }, '', { ip: '6.6.6.6' });
  assert.strictEqual(last.status, 401);
  last = await call({ action: 'login', username: 'alice', password: 'matkhau-A-1' }, '', { ip: '6.6.6.6' });
  assert.strictEqual(last.status, 429); // bị khoá kể cả khi nhập đúng
  const ok = await call({ action: 'login', username: 'alice', password: 'matkhau-A-1' }, '', { ip: '6.6.6.7' });
  assert.strictEqual(ok.status, 200); // IP khác không bị ảnh hưởng bởi khoá theo cặp
  gas.advance(16 * 60 * 1000);
  last = await call({ action: 'login', username: 'alice', password: 'matkhau-A-1' }, '', { ip: '6.6.6.6' });
  assert.strictEqual(last.status, 200); // hết thời gian khoá
});

test('đăng nhập thành công: cookie đúng cờ, không lộ session trong body', async () => {
  const w = await twoHouses();
  const r = await call({ action: 'login', username: 'ALICE', password: 'matkhau-A-1' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.username, 'alice');
  assert.strictEqual(r.body.weak, false);
  assert.match(r.setCookie, /HttpOnly; SameSite=Strict; Path=\/; Max-Age=1209600; Secure/);
  assert.strictEqual((await call({ action: 'list' }, ck(r))).status, 200);
});

test('đổi mật khẩu: kiểm tra mật khẩu cũ, từ chối mật khẩu yếu, đăng xuất thiết bị khác, giữ phiên thiết bị này', async () => {
  const w = await twoHouses();
  const other = ck(await call({ action: 'login', username: 'alice', password: 'matkhau-A-1' }));
  let r = await call({ action: 'change_password', old_password: 'sai-roi', new_password: 'mat-khau-moi-1' }, w.alice);
  assert.strictEqual(r.body.error, 'wrong_password');
  r = await call({ action: 'change_password', old_password: 'matkhau-A-1', new_password: '12345678' }, w.alice);
  assert.strictEqual(r.body.error, 'weak_password');
  r = await call({ action: 'change_password', old_password: 'matkhau-A-1', new_password: 'mat-khau-moi-1' }, w.alice);
  assert.strictEqual(r.status, 200);
  const fresh = ck(r);
  assert.strictEqual((await call({ action: 'list' }, fresh)).status, 200);
  assert.strictEqual((await call({ action: 'list' }, w.alice)).status, 401); // phiên cũ
  assert.strictEqual((await call({ action: 'list' }, other)).status, 401); // thiết bị khác
  assert.strictEqual((await call({ action: 'login', username: 'alice', password: 'matkhau-A-1' })).status, 401);
  assert.strictEqual((await call({ action: 'login', username: 'alice', password: 'mat-khau-moi-1' })).status, 200);
});

test('đổi mật khẩu: đoán mật khẩu cũ cũng bị giới hạn', async () => {
  const w = await twoHouses();
  let r;
  for (let i = 0; i < 6; i++) r = await call({ action: 'change_password', old_password: 'doan' + i, new_password: 'mat-khau-moi-1' }, w.alice, { ip: '4.4.4.4' });
  assert.strictEqual(r.status, 429);
});

// Dựng dữ liệu của bản MỘT NHÀ cũ rồi chạy migrate()
function legacyWorld() {
  world();
  const cfg = gas.sheets.config = new (gas.sheets.transactions.constructor)();
  [['key', 'value'], ['app_name', 'FamFin'], ['household_name', 'Nhà cũ'], ['slogan', ''], ['primary_color', '#2563EB'],
    ['users', 'hiendc:1998,trangdt:1999'], ['monthly_budget', '5000000']].forEach((row) => cfg.appendRow(row));
  const tx = gas.sheets.transactions;
  tx.appendRow(['1700000000001', '2026-11-01T10:00:00+07:00', 'hiendc', 'Cafe cũ', 45000, false]);
  tx.appendRow(['1700000000002', '2026-11-01T11:00:00+07:00', 'trangdt', 'Chợ cũ', 100000, false]);
}

test('migrate: gán dữ liệu cũ vào một nhà, tài khoản cũ đăng nhập được 1 lần rồi tự chuyển sang băm', async () => {
  legacyWorld();
  const code = gas.run('migrate');
  assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
  assert.throws(() => gas.run('migrate'), /Đã có nhà/);
  let r = await call({ action: 'login', username: 'hiendc', password: '1998' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.weak, true);
  const cookie = ck(r);
  const l = await call({ action: 'list' }, cookie);
  assert.strictEqual(l.body.role, 'owner');
  assert.deepStrictEqual(l.body.items.map((x) => x.content), ['Cafe cũ', 'Chợ cũ']);
  assert.strictEqual(l.body.config.household_name, 'Nhà cũ');
  assert.strictEqual(l.body.config.monthly_budget, '5000000');
  // mật khẩu chữ thường đã bị xoá khỏi Sheet, thay bằng băm
  const users = gas.sheets.users.rows;
  const row = users.find((u) => u[0] === 'hiendc');
  assert.ok(row[1] && row[2]); assert.strictEqual(row[8], '');
  assert.ok(!JSON.stringify(users).includes('"1998"') || users.find((u) => u[0] === 'trangdt')[8] === '1999'); // chỉ người chưa đăng nhập còn dạng cũ
  r = await call({ action: 'login', username: 'hiendc', password: '1998' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.weak, false); // lần sau đã là băm
  const t = await call({ action: 'login', username: 'trangdt', password: '1999' });
  assert.strictEqual(t.status, 200);
  assert.strictEqual((await call({ action: 'list' }, ck(t))).body.role, 'member');
  // nhà cũ cách ly với nhà mới
  const N = await createHouse('Nhà mới', 'newbie', 'matkhau-N-1', '2.2.2.2');
  assert.strictEqual((await call({ action: 'list' }, N.cookie)).body.items.length, 0);
  // người dùng cũ tham gia thêm bằng mã nhà cũ
  const j = await call({ action: 'register_join', code: code.toLowerCase(), username: 'thanhvien', password: 'matkhau-T-1' });
  assert.strictEqual(j.status, 200);
  gas.run('purgeLegacy');
  assert.strictEqual(users.find((u) => u[0] === 'hiendc')[8], '');
});

test('adminResetPassword: mật khẩu tạm đăng nhập được, mọi thiết bị cũ bị đăng xuất', async () => {
  const w = await twoHouses();
  gas.run('adminResetPassword', 'bob', 'tam-thoi-123');
  assert.strictEqual((await call({ action: 'list' }, w.bob)).status, 401);
  assert.strictEqual((await call({ action: 'login', username: 'bob', password: 'matkhau-B-1' })).status, 401);
  const r = await call({ action: 'login', username: 'bob', password: 'tam-thoi-123' });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.weak, true);
  assert.strictEqual((await call({ action: 'list' }, ck(r))).status, 200);
  assert.throws(() => gas.run('adminResetPassword', 'bob', 'ngan'), /8 ký tự/);
});

test('chống CSRF: Origin khác bị từ chối, Origin cùng nguồn được phép', async () => {
  const w = await twoHouses();
  let r = await call({ action: 'list' }, w.alice, { origin: 'https://ke-tan-cong.example' });
  assert.strictEqual(r.status, 403);
  r = await call({ action: 'list' }, w.alice, { origin: 'https://app.example.com' });
  assert.strictEqual(r.status, 200);
});

test('phản hồi không lộ token, URL Apps Script, hash, mật khẩu hay mã nhà của người khác', async () => {
  const w = await twoHouses();
  const outs = [
    await call({ action: 'list' }, w.carol),
    await call({ action: 'house_info' }, w.carol),
    await call({ action: 'login', username: 'carol', password: 'sai-mat-khau-1' }),
    await call({ action: 'login', username: 'carol', password: 'matkhau-C-1' }),
    await call({ action: 'xyz' }, w.carol),
  ];
  const all = JSON.stringify(outs.map((o) => [o.body, o.setCookie.replace(/pf_s=[^;]*/, '')]));
  assert.ok(!all.includes('token-test-123') && !all.includes('example.test') && !all.includes('pepper'));
  assert.ok(!all.includes(w.A.code), 'không lộ mã nhà A');
  assert.ok(!/pass_hash|salt|legacy/.test(all));
});

test('yêu cầu bất thường: GET, body rác, body quá lớn, hành động lạ', async () => {
  const w = await twoHouses();
  assert.strictEqual((await call({ action: 'list' }, w.alice, { method: 'GET' })).status, 405);
  assert.strictEqual((await call('khong-phai-json', w.alice)).status, 400);
  assert.strictEqual((await call([1, 2], w.alice)).status, 400);
  assert.strictEqual((await call({ action: 'add', content: 'x'.repeat(30000), amount: 1 }, w.alice)).status, 400);
  assert.strictEqual((await call({ action: 'xyz' }, w.alice)).status, 400);
});

test('đăng xuất xoá cookie; thiếu cấu hình thì báo not_configured', async () => {
  const w = await twoHouses();
  const r = await call({ action: 'logout' }, w.alice);
  assert.match(r.setCookie, /Max-Age=0/);
  const old = process.env.PASSWORD_PEPPER; delete process.env.PASSWORD_PEPPER;
  assert.strictEqual((await call({ action: 'list' }, w.alice)).body.error, 'not_configured');
  process.env.PASSWORD_PEPPER = old;
});

test('Apps Script: thiếu/sai TOKEN bị từ chối, GET không dùng được', () => {
  world();
  assert.strictEqual(gas.post({ action: 'list', auth: { u: 'a', h: 'b', pv: 1 } }).error, 'unauthorized');
  assert.strictEqual(gas.post({ token: 'sai', action: 'push_list' }).error, 'unauthorized');
  assert.strictEqual(JSON.parse(gas.sandbox.doGet().getContent()).error, 'method_not_allowed');
  // lệnh nghiệp vụ gọi thẳng vào Apps Script mà thiếu/giả auth cũng bị từ chối
  assert.strictEqual(gas.post({ token: 'token-test-123', action: 'list' }).error, 'unauthorized');
  assert.strictEqual(gas.post({ token: 'token-test-123', action: 'list', auth: { u: 'x', h: 'y', pv: 1 } }).error, 'unauthorized');
});

/* ---------- Hiệu năng: cache users/houses không được làm chậm hiệu lực quyền ---------- */
test('cache: xoá thành viên và đổi mật khẩu có hiệu lực ngay dù cache đang nóng', async () => {
  world();
  const a = await createHouse('Nhà A', 'chunha', 'matkhau-tot-1', '1.1.1.1');
  const m = { cookie: await join(a.code, 'thanhvien', 'matkhau-tot-2', '1.1.1.2') };
  // làm nóng cache bằng vài lệnh chỉ đọc
  for (let i = 0; i < 3; i++) { await call({ action: 'list' }, m.cookie); await call({ action: 'list' }, a.cookie); }
  assert.strictEqual((await call({ action: 'list' }, m.cookie)).body.ok, true);
  const rm = await call({ action: 'remove_member', username: 'thanhvien' }, a.cookie);
  assert.strictEqual(rm.body.ok, true);
  assert.notStrictEqual((await call({ action: 'list' }, m.cookie)).status, 200); // bị đuổi → hết phiên ngay
  // chủ nhà đổi mật khẩu → phiên cũ (thiết bị khác) mất hiệu lực ngay
  const old = a.cookie;
  const ch = await call({ action: 'change_password', old_password: 'matkhau-tot-1', new_password: 'matkhau-moi-99' }, old);
  assert.strictEqual(ch.body.ok, true, JSON.stringify(ch.body));
  const stale = await call({ action: 'list' }, old);
  assert.notStrictEqual(stale.status, 200);
});

test('cache: cấu hình nhà đổi xong thấy ngay; nhà khác không lẫn', async () => {
  world();
  const a = await createHouse('Nhà A', 'chunha', 'matkhau-tot-1', '2.1.1.1');
  const b = await createHouse('Nhà B', 'chuhai', 'matkhau-tot-1', '2.1.1.2');
  await call({ action: 'list' }, a.cookie); await call({ action: 'list' }, b.cookie);
  const s = await call({ action: 'setconfig', values: { household_name: 'Nhà Mới' } }, a.cookie);
  assert.strictEqual(s.body.ok, true, JSON.stringify(s.body));
  assert.strictEqual((await call({ action: 'list' }, a.cookie)).body.config.household_name, 'Nhà Mới');
  assert.notStrictEqual((await call({ action: 'list' }, b.cookie)).body.config.household_name, 'Nhà Mới');
});

test('hiệu năng: số thao tác Sheet mỗi lệnh nằm trong ngân sách khi cache nóng', async () => {
  world();
  const a = await createHouse('Nhà A', 'chunha', 'matkhau-tot-1', '3.1.1.1');
  const ops = async (body) => { await call(body, a.cookie); gas.resetOps(); await call(body, a.cookie); return gas.ops.n; };
  assert.ok(await ops({ action: 'list' }) <= 10, 'list');
  assert.ok(await ops({ action: 'house_info' }) <= 6, 'house_info');
  assert.ok(await ops({ action: 'add', content: 'Cafe', amount: 1000 }) <= 12, 'add');
});
