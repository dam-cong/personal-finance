/**
 * API mỏng cho Personal Finance (nhiều nhà trên cùng một Google Sheet).
 * Dán file này vào Apps Script gắn với Google Sheet, chạy setup() một lần (và migrate() nếu nâng cấp
 * từ bản một nhà), đặt Script Property TOKEN, rồi Deploy > Web app (Execute as: Me, Access: Anyone).
 *
 * An ninh: chỉ server Vercel (có TOKEN) gọi được. Mọi lệnh nghiệp vụ nhận "auth" do server ký
 * và ở đây được XÁC MINH LẠI (người dùng còn hoạt động, đúng phiên bản mật khẩu); nhà (house_id) luôn
 * lấy từ bản ghi người dùng trong Sheet, không bao giờ tin giá trị client gửi.
 */
var TX_SHEET = 'transactions';
var CFG_SHEET = 'config'; // tab cũ của bản một nhà: chỉ còn để migrate() đọc, app không dùng nữa
var HOUSE_SHEET = 'houses';
var USER_SHEET = 'users';
var SEC_SHEET = 'security_log';
var TZ = 'Asia/Ho_Chi_Minh';
var TX_HEADER = ['id', 'created_at', 'username', 'content', 'amount', 'deleted', 'house_id'];
var HOUSE_HEADER = ['house_id', 'code', 'owner', 'app_name', 'household_name', 'slogan', 'primary_color', 'monthly_budget', 'created_at', 'created_ip'];
var USER_HEADER = ['username', 'pass_hash', 'salt', 'house_id', 'role', 'status', 'pv', 'created_at', 'legacy_pass'];
var SEC_HEADER = ['time', 'event', 'house_id', 'username', 'ip'];
var CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 ký tự, bỏ I, O, 0, 1 dễ nhầm

// Chạy tay một lần: tạo các tab + header (không ghi đè nếu đã có).
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tx = ss.getSheetByName(TX_SHEET) || ss.insertSheet(TX_SHEET);
  if (tx.getLastRow() === 0) tx.appendRow(TX_HEADER);
  tx.getRange('B:D').setNumberFormat('@');
  ensureColumn_(tx, 7, 'house_id');
  ensureSheet_(HOUSE_SHEET, HOUSE_HEADER);
  ensureSheet_(USER_SHEET, USER_HEADER);
  ensureSheet_(SEC_SHEET, SEC_HEADER);
}

function doGet() {
  return json_({ ok: false, error: 'method_not_allowed' }); // token không bao giờ đi qua URL
}

function doPost(e) {
  var p;
  try {
    p = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  return handle_(p);
}

// Lệnh cần người dùng đã xác thực (p.auth = {u, h, pv} do server Vercel ký).
var AUTHED = {
  list: 1, add: 1, update: 1, delete: 1, setconfig: 1,
  habit_list: 1, habit_save: 1, habit_delete: 1, habit_check: 1,
  push_save: 1, push_get: 1, push_remove_mine: 1,
  house_info: 1, regenerate_code: 1, remove_member: 1, set_password: 1
};

// Lệnh không ghi gì vào tab users/houses và không cần khoá.
var SENSITIVE = { setconfig: 1, regenerate_code: 1, remove_member: 1, set_password: 1 };
var TOUCHES_USERS = { setconfig: 1, regenerate_code: 1, remove_member: 1, set_password: 1, upgrade_pass: 1, register_join: 1, register_create: 1 };
var READONLY = { list: 1, house_info: 1, push_get: 1, auth_try: 1 };

function handle_(p) {
  memo_ = {}; cacheOff_ = false; // mỗi request bắt đầu sạch (Apps Script thật cũng khởi tạo lại biến toàn cục)
  var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || !safeEq_(p.token, token)) return json_({ ok: false, error: 'unauthorized' });

  var a = p.action;
  // Lệnh chỉ đọc không cần khoá toàn cục (đỡ xếp hàng); lệnh ghi đọc Sheet trực tiếp (không cache) rồi xoá cache khi xong.
  var readOnly = !!READONLY[a];
  var lock = null;
  if (!readOnly) {
    lock = LockService.getScriptLock();
    lock.waitLock(10000);
    cacheOff_ = !AUTHED[a]; // đăng nhập/đăng ký/lệnh nội bộ: đọc thẳng Sheet
  }
  try {
    if (AUTHED[a]) {
      var me = authCheck_(p.auth);
      if (!me) return json_({ ok: false, error: 'unauthorized' });
      if (SENSITIVE[a]) cacheOff_ = true; // lệnh sửa users/houses: đọc lại thẳng Sheet sau khi xác minh
      p.username = me.username; // luôn lấy từ Sheet, bỏ qua mọi giá trị client
      p.house_id = me.house_id;
      p.role = me.role;
      p.pv = me.pv;
      if (a === 'list') return json_({ ok: true, role: me.role, config: houseConfig_(me.house_id), items: readItems_(me.house_id) });
      if (a === 'add') return json_(add_(p));
      if (a === 'update') return json_(update_(p));
      if (a === 'delete') return json_(remove_(p));
      if (a === 'setconfig') return json_(me.role === 'owner' ? setConfig_(p) : { ok: false, error: 'forbidden' });
      if (a === 'habit_list') return json_(habitList_(p));
      if (a === 'habit_save') return json_(habitSave_(p));
      if (a === 'habit_delete') return json_(habitDelete_(p));
      if (a === 'habit_check') return json_(habitCheck_(p));
      if (a === 'push_save') return json_(pushSave_(p));
      if (a === 'push_get') return json_(pushGet_(p));
      if (a === 'push_remove_mine') return json_(pushRemove_(p));
      if (a === 'house_info') return json_(houseInfo_(p));
      if (a === 'regenerate_code') return json_(me.role === 'owner' ? regenerateCode_(p) : { ok: false, error: 'forbidden' });
      if (a === 'remove_member') return json_(me.role === 'owner' ? removeMember_(p) : { ok: false, error: 'forbidden' });
      if (a === 'set_password') return json_(setPassword_(p));
    }
    // Lệnh chưa có phiên (đăng nhập/đăng ký) và lệnh nội bộ của server (cron, thông báo).
    if (a === 'auth_try') return json_(authTry_(p));
    if (a === 'auth_fail') return json_(authFail_(p));
    if (a === 'auth_ok') return json_(authOk_(p));
    if (a === 'upgrade_pass') return json_(upgradePass_(p));
    if (a === 'register_join') return json_(registerJoin_(p));
    if (a === 'register_create') return json_(registerCreate_(p));
    if (a === 'push_list') return json_(pushList_());
    if (a === 'push_remove') return json_(pushRemove_(p)); // dọn đăng ký đã chết (theo endpoint)
    if (a === 'push_mark') return json_(pushMark_(p));
    if (a === 'habit_all') return json_(habitAll_(p));
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: 'server_error' });
  } finally {
    if (lock) {
      if (TOUCHES_USERS[a]) bustCache_(); // chỉ lệnh sửa users/houses mới làm cache cũ
      lock.releaseLock();
    }
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// So sánh chuỗi thời gian hằng định (không thoát sớm).
function safeEq_(a, b) {
  a = String(a == null ? '' : a); b = String(b == null ? '' : b);
  var diff = a.length ^ b.length;
  var n = Math.max(a.length, b.length);
  for (var i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function isoNow_() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function ensureColumn_(sh, col, title) {
  if (String(sh.getRange(1, col).getValue()) !== title) sh.getRange(1, col).setNumberFormat('@').setValue(title);
}

// Ghi một dòng ở dạng text (để "=1+1" hay "=HYPERLINK(...)" lưu thành chữ, không thành công thức).
function appendText_(sh, values) {
  var row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, values.length).setNumberFormat('@').setValues([values]);
  return row;
}

/* ---------- Nhà, người dùng ---------- */
function clean_(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/* ---------- Cache users/houses (giảm đọc Sheet mỗi request) ----------
 * Khoá cache có "phiên bản"; mọi lệnh ghi đổi phiên bản khi xong nên bản cũ không bao giờ được đọc lại.
 * Giới hạn: sửa tay trực tiếp trên Sheet có thể chậm hiệu lực tối đa CACHE_TTL giây (chạy bustCache_() để ép ngay). */
var CACHE_TTL = 120;
var cacheOff_ = false, memo_ = {};
function cacheVer_(c) {
  var v = c.get('pf-ver');
  if (!v) { v = Utilities.getUuid().slice(0, 8); c.put('pf-ver', v, 21600); }
  return v;
}
function cached_(name, loader) {
  if (cacheOff_) return loader();
  if (memo_[name]) return memo_[name];
  var c = null, key = null;
  try {
    c = CacheService.getScriptCache();
    key = 'pf-' + name + '|' + cacheVer_(c);
    var hit = c.get(key);
    if (hit) return (memo_[name] = JSON.parse(hit));
  } catch (e) { c = null; }
  var val = loader();
  memo_[name] = val;
  if (c) { try { c.put(key, JSON.stringify(val), CACHE_TTL); } catch (e) { /* quá lớn: bỏ qua cache */ } }
  return val;
}
function bustCache_() {
  memo_ = {};
  try { CacheService.getScriptCache().put('pf-ver', Utilities.getUuid().slice(0, 8), 21600); } catch (e) { /* bỏ qua */ }
}

function readHouses_() { return cached_('houses', readHousesRaw_); }
function readHousesRaw_() {
  var sh = ensureSheet_(HOUSE_SHEET, HOUSE_HEADER);
  if (sh.getLastRow() < 2) return [];
  var out = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues().forEach(function (r, i) {
    if (r[0] === '') return;
    out.push({ row: i + 2, id: String(r[0]), code: String(r[1]), owner: String(r[2]),
               cfg: { app_name: String(r[3]), household_name: String(r[4]), slogan: String(r[5]), primary_color: String(r[6]), monthly_budget: String(r[7]) },
               created_at: String(r[8]), created_ip: String(r[9]) });
  });
  return out;
}
function getHouse_(id) {
  var hs = readHouses_();
  for (var i = 0; i < hs.length; i++) if (hs[i].id === String(id)) return hs[i];
  return null;
}
function houseConfig_(id) {
  var h = getHouse_(id);
  return h ? h.cfg : {};
}
function normCode_(c) { return String(c == null ? '' : c).toUpperCase().replace(/[\s-]/g, ''); }
function findHouseByCode_(code) {
  var found = null;
  readHouses_().forEach(function (h) { if (normCode_(h.code).length >= 8 && safeEq_(normCode_(h.code), code)) found = h; }); // duyệt hết, không thoát sớm
  return found;
}
// Mã nhà từ UUID ngẫu nhiên của Apps Script (mỗi ký tự 5 bit).
function genCode_() {
  for (var tries = 0; tries < 20; tries++) {
    var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    var bits = '';
    for (var i = 0; i < hex.length; i++) bits += ('0000' + parseInt(hex.charAt(i), 16).toString(2)).slice(-4);
    var code = '';
    for (var j = 0; j < 10; j++) code += CODE_ALPHABET.charAt(parseInt(bits.substr(j * 5, 5), 2));
    if (!findHouseByCode_(code)) return code;
  }
  throw new Error('không sinh được mã nhà');
}

function readUsers_() { return cached_('users', readUsersRaw_); }
function readUsersRaw_() {
  var sh = ensureSheet_(USER_SHEET, USER_HEADER);
  if (sh.getLastRow() < 2) return [];
  var out = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues().forEach(function (r, i) {
    if (r[0] === '') return;
    out.push({ row: i + 2, username: String(r[0]), pass_hash: String(r[1]), salt: String(r[2]), house_id: String(r[3]), role: String(r[4]),
               status: String(r[5]) || 'active', pv: Number(r[6]) || 1, created_at: String(r[7]), legacy_pass: String(r[8]) });
  });
  return out;
}
function findUser_(name) {
  var key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  var us = readUsers_();
  for (var i = 0; i < us.length; i++) if (us[i].username.toLowerCase() === key) return us[i];
  return null;
}
function validUsername_(n) { return /^[a-z0-9._]{3,30}$/.test(n); }

// Xác minh phiên do server gửi: người dùng còn hoạt động, đúng nhà, đúng phiên bản mật khẩu.
function authCheck_(auth) {
  if (!auth || typeof auth !== 'object') return null;
  var u = findUser_(auth.u);
  if (!u || u.status !== 'active') return null;
  if (String(u.pv) !== String(auth.pv) || String(u.house_id) !== String(auth.h)) return null;
  if (!getHouse_(u.house_id)) return null;
  return { username: u.username, house_id: u.house_id, role: u.role, pv: u.pv };
}

/* ---------- Chống dò (CacheService: bộ đếm tạm, chỉ lưu băm) ---------- */
function hk_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s))).slice(0, 32);
}
function rlGet_(key) { return Number(CacheService.getScriptCache().get(key) || 0); }
function rlAdd_(key, ttl) { CacheService.getScriptCache().put(key, String(rlGet_(key) + 1), ttl); }
function rlClear_(key) { CacheService.getScriptCache().remove(key); }

function log_(event, houseId, username, iph) {
  try {
    appendText_(ensureSheet_(SEC_SHEET, SEC_HEADER), [isoNow_(), event, String(houseId || ''), String(username || ''), String(iph || '')]);
  } catch (e) { /* nhật ký lỗi không được làm hỏng thao tác chính */ }
}

var LOGIN_WIN = 900; // 15 phút
function loginKeys_(p) {
  var iph = String(p.iph || ''), u = String(p.username || '').trim().toLowerCase();
  return { ip: 'lf-ip|' + hk_(iph), pair: 'lf-pair|' + hk_(iph + '|' + u), user: 'lf-user|' + hk_(u) };
}
// Bước 1 đăng nhập: kiểm tra bị khoá chưa và trả bản ghi người dùng (kể cả hash) cho server Vercel kiểm tra mật khẩu.
function authTry_(p) {
  var k = loginKeys_(p);
  if (rlGet_(k.ip) >= 20 || rlGet_(k.pair) >= 5 || rlGet_(k.user) >= 15) return { ok: true, blocked: true };
  var u = findUser_(p.username);
  if (!u) return { ok: true, user: null };
  return { ok: true, user: { username: u.username, pass_hash: u.pass_hash, salt: u.salt, legacy_pass: u.legacy_pass,
                             house_id: u.house_id, role: u.role, status: u.status, pv: u.pv } };
}
function authFail_(p) {
  var k = loginKeys_(p);
  rlAdd_(k.ip, LOGIN_WIN); rlAdd_(k.pair, LOGIN_WIN); rlAdd_(k.user, LOGIN_WIN);
  var u = findUser_(p.username);
  log_('login_fail', u ? u.house_id : '', String(p.username || '').slice(0, 40), hk_(p.iph));
  return { ok: true };
}
function authOk_(p) { rlClear_(loginKeys_(p).pair); return { ok: true }; }

// Server đã xác minh mật khẩu cũ (chữ thường) và gửi băm mới: lưu băm, xoá mật khẩu chữ thường.
function upgradePass_(p) {
  var u = findUser_(p.username);
  if (!u || u.status !== 'active' || !u.legacy_pass) return { ok: false, error: 'not_found' };
  var sh = ensureSheet_(USER_SHEET, USER_HEADER);
  sh.getRange(u.row, 2, 1, 2).setNumberFormat('@').setValues([[String(p.pass_hash), String(p.salt)]]);
  sh.getRange(u.row, 9).setNumberFormat('@').setValue('');
  return { ok: true };
}

function setPassword_(p) {
  var u = findUser_(p.username);
  if (!u) return { ok: false, error: 'not_found' };
  var sh = ensureSheet_(USER_SHEET, USER_HEADER);
  var pv = u.pv + 1; // đăng xuất mọi thiết bị khác
  sh.getRange(u.row, 2, 1, 2).setNumberFormat('@').setValues([[String(p.pass_hash), String(p.salt)]]);
  sh.getRange(u.row, 7).setNumberFormat('@').setValue(String(pv));
  sh.getRange(u.row, 9).setNumberFormat('@').setValue('');
  log_('password_changed', u.house_id, u.username, '');
  return { ok: true, pv: pv };
}

function registerJoin_(p) {
  var iph = String(p.iph || '');
  var kIp = 'jf-ip|' + hk_(iph), kAll = 'jf-all';
  if (rlGet_(kIp) >= 10 || rlGet_(kAll) >= 300) return { ok: false, error: 'too_many' };
  var fail = function (err, ev) {
    rlAdd_(kIp, 3600); rlAdd_(kAll, 3600);
    log_(ev, '', '', hk_(iph));
    return { ok: false, error: err };
  };
  var code = normCode_(p.code);
  var house = code.length >= 8 ? findHouseByCode_(code) : null;
  if (!house) return fail('bad_code', 'join_bad_code');
  var name = clean_(p.new_username, 30).toLowerCase();
  if (!validUsername_(name) || !p.pass_hash || !p.salt) return { ok: false, error: 'invalid' };
  if (findUser_(name)) return fail('username_unavailable', 'join_name_taken'); // chỉ kiểm tra sau khi mã nhà đúng
  appendText_(ensureSheet_(USER_SHEET, USER_HEADER), [name, String(p.pass_hash), String(p.salt), house.id, 'member', 'active', '1', isoNow_(), '']);
  log_('join', house.id, name, hk_(iph));
  return { ok: true, user: { username: name, house_id: house.id, role: 'member', pv: 1 }, house_name: house.cfg.household_name };
}

function registerCreate_(p) {
  var iph = String(p.iph || '');
  var kTry = 'cf-ip|' + hk_(iph);
  if (rlGet_(kTry) >= 20) return { ok: false, error: 'too_many' };
  var since = Date.now() - 86400000, mine = 0, all = 0;
  readHouses_().forEach(function (h) {
    var t = new Date(h.created_at).getTime();
    if (!isFinite(t) || t < since) return;
    all++;
    if (h.created_ip && h.created_ip === hk_(iph)) mine++;
  });
  if (mine >= 3 || all >= 30) return { ok: false, error: 'too_many' };
  rlAdd_(kTry, 21600); // mọi lần thử đều tính, kể cả thất bại
  var hname = clean_(p.house_name, 60);
  var name = clean_(p.new_username, 30).toLowerCase();
  if (!hname || !validUsername_(name) || !p.pass_hash || !p.salt) return { ok: false, error: 'invalid' };
  if (findUser_(name)) { log_('create_name_taken', '', '', hk_(iph)); return { ok: false, error: 'username_unavailable' }; }
  var id = Utilities.getUuid(), code = genCode_(), now = isoNow_();
  appendText_(ensureSheet_(HOUSE_SHEET, HOUSE_HEADER), [id, code, name, '', hname, '', '', '', now, hk_(iph)]);
  appendText_(ensureSheet_(USER_SHEET, USER_HEADER), [name, String(p.pass_hash), String(p.salt), id, 'owner', 'active', '1', now, '']);
  log_('house_created', id, name, hk_(iph));
  return { ok: true, user: { username: name, house_id: id, role: 'owner', pv: 1 }, house: { name: hname, code: code } };
}

function houseInfo_(p) {
  var h = getHouse_(p.house_id);
  if (!h) return { ok: false, error: 'not_found' };
  var members = readUsers_().filter(function (u) { return u.house_id === h.id && u.status === 'active'; })
    .map(function (u) { return { username: u.username, role: u.role }; });
  return { ok: true, house: { name: h.cfg.household_name, code: h.code }, role: p.role, members: members };
}

function regenerateCode_(p) {
  var h = getHouse_(p.house_id);
  if (!h) return { ok: false, error: 'not_found' };
  var code = genCode_();
  ensureSheet_(HOUSE_SHEET, HOUSE_HEADER).getRange(h.row, 2).setNumberFormat('@').setValue(code);
  log_('code_regenerated', h.id, p.username, '');
  return { ok: true, code: code };
}

// Chủ nhà xoá thành viên: khoá tài khoản (giữ chỗ tên), kết thúc việc hằng ngày, xoá đăng ký thông báo.
// Khoản chi đã nhập vẫn ở lại trong nhà.
function removeMember_(p) {
  var target = findUser_(p.target);
  if (!target || target.house_id !== p.house_id || target.status !== 'active') return { ok: false, error: 'not_found' };
  if (target.role === 'owner' || target.username.toLowerCase() === String(p.username).toLowerCase()) return { ok: false, error: 'forbidden' };
  var sh = ensureSheet_(USER_SHEET, USER_HEADER);
  sh.getRange(target.row, 6).setNumberFormat('@').setValue('removed');
  sh.getRange(target.row, 7).setNumberFormat('@').setValue(String(target.pv + 1));
  readHabits_(target.username).forEach(function (h) {
    if (!h.ended_date) ensureSheet_(HABIT_SHEET, HABIT_HEADER).getRange(h.row, 7).setNumberFormat('@').setValue(todayVN_());
  });
  var ps = ensureSheet_(PUSH_SHEET, PUSH_HEADER);
  var subs = readPush_().filter(function (s) { return s.username.toLowerCase() === target.username.toLowerCase(); });
  subs.sort(function (a, b) { return b.row - a.row; }).forEach(function (s) { ps.deleteRow(s.row); });
  log_('member_removed', p.house_id, target.username, '');
  return { ok: true };
}

/* ---------- Cấu hình nhà ---------- */
var CFG_KEYS = ['app_name', 'household_name', 'slogan', 'primary_color', 'monthly_budget'];
var CFG_COL = { app_name: 4, household_name: 5, slogan: 6, primary_color: 7, monthly_budget: 8 };

// Cập nhật cấu hình của nhà (chỉ chủ nhà): chỉ nhận key trong CFG_KEYS, kiểm tra giá trị.
function setConfig_(p) {
  var vals = p.values || {};
  var clean = {};
  for (var i = 0; i < CFG_KEYS.length; i++) {
    var k = CFG_KEYS[i];
    if (!Object.prototype.hasOwnProperty.call(vals, k)) continue;
    var v = clean_(vals[k], 201);
    if (v.length > 200) return { ok: false, error: 'invalid_' + k };
    if (k === 'primary_color' && v !== '' && !/^#[0-9a-fA-F]{6}$/.test(v)) return { ok: false, error: 'invalid_' + k };
    if (k === 'monthly_budget') {
      v = v.replace(/[.,\s]/g, '');
      if (!/^\d*$/.test(v)) return { ok: false, error: 'invalid_' + k };
    }
    clean[k] = v;
  }
  var h = getHouse_(p.house_id);
  if (!h) return { ok: false, error: 'not_found' };
  var sh = ensureSheet_(HOUSE_SHEET, HOUSE_HEADER);
  Object.keys(clean).forEach(function (k) { sh.getRange(h.row, CFG_COL[k]).setNumberFormat('@').setValue(clean[k]); });
  return { ok: true, config: houseConfig_(h.id) };
}

/* ---------- Khoản chi (luôn theo nhà) ---------- */
function txSheet_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TX_SHEET);
  if (!sh) throw new Error('chưa chạy setup()');
  return sh;
}

function isDeleted_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }

function readItems_(houseId) {
  var sh = txSheet_();
  if (sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  var items = [];
  rows.forEach(function (r) {
    if (r[0] === '' || isDeleted_(r[5]) || String(r[6]) !== String(houseId)) return;
    var created = r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, "yyyy-MM-dd'T'HH:mm:ssXXX") : String(r[1]);
    items.push({
      id: String(r[0]),
      created_at: created,
      username: String(r[2]),
      content: String(r[3]),
      amount: Number(r[4]),
    });
  });
  return items;
}

// created_at tuỳ chọn khi ghi bù: dạng 2026-10-15T12:00:00+07:00, không ở tương lai, không quá 5 năm.
function validCreatedAt_(s) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/.test(s)) return false;
  var t = new Date(s).getTime();
  var now = Date.now();
  return isFinite(t) && t <= now + 10 * 60 * 1000 && t >= now - 5 * 365 * 86400000;
}

function add_(p) {
  var content = clean_(p.content, 201);
  var amount = Number(p.amount);
  if (!content || content.length > 200 || !isFinite(amount) || amount <= 0 || Math.floor(amount) !== amount) {
    return { ok: false, error: 'invalid' };
  }
  var created = isoNow_();
  if (p.created_at) {
    if (!validCreatedAt_(String(p.created_at))) return { ok: false, error: 'invalid' };
    created = String(p.created_at);
  }
  var item = { id: Utilities.getUuid(), created_at: created, username: p.username, content: content, amount: amount };
  var sh = txSheet_();
  var row = sh.getLastRow() + 1;
  // Định dạng text trước khi ghi để "=1+1" lưu thành chữ, không thành công thức.
  sh.getRange(row, 1, 1, 7).setNumberFormats([['@', '@', '@', '@', '0', 'General', '@']]);
  sh.getRange(row, 1, 1, 7).setValues([[item.id, item.created_at, item.username, item.content, item.amount, false, p.house_id]]);
  return { ok: true, item: item, house_id: p.house_id };
}

// Tìm khoản chi theo id TRONG NHÀ của người gọi. Khác nhà = không tìm thấy (không lộ là id có tồn tại).
function findTx_(sh, p) {
  if (sh.getLastRow() < 2) return null;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r[0]) !== String(p.id) || isDeleted_(r[5]) || String(r[6]) !== String(p.house_id)) continue;
    return { row: i + 2, r: r };
  }
  return null;
}

// Sửa nội dung / số tiền / ngày của một khoản của chính mình (không đổi người nhập).
function update_(p) {
  var content = clean_(p.content, 201);
  var amount = Number(p.amount);
  if (!content || content.length > 200 || !isFinite(amount) || amount <= 0 || Math.floor(amount) !== amount) {
    return { ok: false, error: 'invalid' };
  }
  var created = p.created_at ? String(p.created_at) : '';
  if (created && !validCreatedAt_(created)) return { ok: false, error: 'invalid' };
  var sh = txSheet_();
  var f = findTx_(sh, p);
  if (!f) return { ok: false, error: 'not_found' };
  var r = f.r;
  if (String(r[2]).toLowerCase() !== String(p.username).toLowerCase()) return { ok: false, error: 'forbidden' };
  if (created) sh.getRange(f.row, 2).setNumberFormat('@').setValue(created);
  sh.getRange(f.row, 4).setNumberFormat('@').setValue(content);
  sh.getRange(f.row, 5).setValue(amount);
  var at = created || (r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, "yyyy-MM-dd'T'HH:mm:ssXXX") : String(r[1]));
  return { ok: true, item: { id: String(r[0]), created_at: at, username: String(r[2]), content: content, amount: amount } };
}

function remove_(p) {
  var sh = txSheet_();
  var f = findTx_(sh, p);
  if (!f) return { ok: false, error: 'not_found' };
  if (String(f.r[2]).toLowerCase() !== String(p.username).toLowerCase()) return { ok: false, error: 'forbidden' };
  sh.getRange(f.row, 6).setValue(true);
  return { ok: true };
}

/* ---------- Check-list hằng ngày (theo username; mỗi người thuộc đúng một nhà) ---------- */
// Tab habits: id | username | name | emoji | days | created_date | ended_date
// Tab habit_logs: date | habit_id | username (có dòng = đã xong). Mọi truy vấn lọc theo username.
var HABIT_SHEET = 'habits';
var LOG_SHEET = 'habit_logs';
var HABIT_HEADER = ['id', 'username', 'name', 'emoji', 'days', 'created_date', 'ended_date'];
var LOG_HEADER = ['date', 'habit_id', 'username'];

function ensureSheet_(name, header) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, header.length).setNumberFormat('@').setValues([header]);
    sh.getRange(2, 1, sh.getMaxRows() - 1, header.length).setNumberFormat('@'); // chữ thuần: không thành ngày/công thức
  }
  return sh;
}

function todayVN_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dateText_(v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v); }
function dateAdd_(s, n) {
  var t = new Date(s + 'T00:00:00+07:00').getTime() + n * 86400000;
  return Utilities.formatDate(new Date(t), TZ, 'yyyy-MM-dd');
}
function validDays_(s) {
  var parts = String(s).split(',');
  var seen = {};
  for (var i = 0; i < parts.length; i++) {
    if (!/^[1-7]$/.test(parts[i]) || seen[parts[i]]) return false;
    seen[parts[i]] = true;
  }
  return parts.length > 0;
}

function readHabits_(username) {
  var sh = ensureSheet_(HABIT_SHEET, HABIT_HEADER);
  if (sh.getLastRow() < 2) return [];
  var out = [];
  var me = String(username).toLowerCase();
  sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues().forEach(function (r, i) {
    if (r[0] === '' || String(r[1]).toLowerCase() !== me) return;
    out.push({ row: i + 2, id: String(r[0]), name: String(r[2]), emoji: String(r[3]), days: String(r[4]),
               created_date: dateText_(r[5]), ended_date: r[6] === '' ? '' : dateText_(r[6]) });
  });
  return out;
}
function publicHabit_(h) {
  return { id: h.id, name: h.name, emoji: h.emoji, days: h.days, created_date: h.created_date, ended_date: h.ended_date };
}

// Trả về việc của người dùng (cả việc đã kết thúc nếu còn nằm trong khoảng cần xem) và các lần đã tích từ "since".
function habitList_(p) {
  var username = String(p.username || '').trim();
  if (!username) return { ok: false, error: 'invalid' };
  var me = username.toLowerCase();
  var today = todayVN_();
  var since = /^\d{4}-\d{2}-\d{2}$/.test(String(p.since || '')) ? String(p.since) : dateAdd_(today, -120);
  var habits = readHabits_(username).filter(function (h) { return !h.ended_date || h.ended_date > since; }).map(publicHabit_);
  var logs = [];
  var sh = ensureSheet_(LOG_SHEET, LOG_HEADER);
  if (sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
      if (String(r[2]).toLowerCase() !== me) return;
      var d = dateText_(r[0]);
      if (d >= since) logs.push({ date: d, habit_id: String(r[1]) });
    });
  }
  return { ok: true, today: today, habits: habits, logs: logs };
}

// Thêm mới (không có id) hoặc sửa tên/biểu tượng/thứ trong tuần của việc thuộc về chính người dùng.
function habitSave_(p) {
  var username = String(p.username || '').trim();
  var name = clean_(p.name, 61);
  var emoji = clean_(p.emoji, 9);
  var days = String(p.days || '').trim();
  if (!username || !name || name.length > 60 || emoji.length > 8 || !validDays_(days)) return { ok: false, error: 'invalid' };
  var sh = ensureSheet_(HABIT_SHEET, HABIT_HEADER);
  if (p.id) {
    var mine = readHabits_(username).filter(function (h) { return h.id === String(p.id) && !h.ended_date; })[0];
    if (!mine) return { ok: false, error: 'not_found' };
    sh.getRange(mine.row, 3, 1, 3).setNumberFormat('@').setValues([[name, emoji, days]]);
    mine.name = name; mine.emoji = emoji; mine.days = days;
    return { ok: true, habit: publicHabit_(mine) };
  }
  var h = { id: Utilities.getUuid(), name: name, emoji: emoji, days: days, created_date: todayVN_(), ended_date: '' };
  var row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 7).setNumberFormat('@').setValues([[h.id, username, h.name, h.emoji, h.days, h.created_date, '']]);
  return { ok: true, habit: h };
}

// Xoá = ghi ngày kết thúc (hôm nay), giữ lịch sử để tỷ lệ các ngày cũ không đổi.
function habitDelete_(p) {
  var username = String(p.username || '').trim();
  var mine = readHabits_(username).filter(function (h) { return h.id === String(p.id) && !h.ended_date; })[0];
  if (!mine) return { ok: false, error: 'not_found' };
  ensureSheet_(HABIT_SHEET, HABIT_HEADER).getRange(mine.row, 7).setNumberFormat('@').setValue(todayVN_());
  return { ok: true };
}

// Tích / bỏ tích một việc cho một ngày (idempotent). Chỉ nhận ngày không ở tương lai và không quá 31 ngày trước.
function habitCheck_(p) {
  var username = String(p.username || '').trim();
  var date = String(p.date || '');
  var id = String(p.habit_id);
  var today = todayVN_();
  if (!username || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < dateAdd_(today, -31)) return { ok: false, error: 'invalid' };
  var mine = readHabits_(username).filter(function (h) { return h.id === id; })[0];
  if (!mine) return { ok: false, error: 'not_found' };
  var me = username.toLowerCase();
  var sh = ensureSheet_(LOG_SHEET, LOG_HEADER);
  var found = 0;
  if (sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (dateText_(rows[i][0]) === date && String(rows[i][1]) === id && String(rows[i][2]).toLowerCase() === me) {
        found = i + 2;
        break;
      }
    }
  }
  if (p.done) {
    if (!found) {
      var row = sh.getLastRow() + 1;
      sh.getRange(row, 1, 1, 3).setNumberFormat('@').setValues([[date, id, username]]);
    }
  } else if (found) {
    sh.deleteRow(found);
  }
  return { ok: true };
}

/* ---------- Thông báo đẩy (chỉ server Vercel gọi, có TOKEN) ---------- */
// Tab push_subs: id | username | endpoint | p256dh | auth | spend | habit | created_at | last_habit_date | house_id
// spend / habit = '1' hoặc '0' (người dùng bật loại thông báo nào). last_habit_date để mỗi ngày chỉ nhắc một lần.
var PUSH_SHEET = 'push_subs';
var PUSH_HEADER = ['id', 'username', 'endpoint', 'p256dh', 'auth', 'spend', 'habit', 'created_at', 'last_habit_date', 'house_id'];

function readPush_() {
  var sh = ensureSheet_(PUSH_SHEET, PUSH_HEADER);
  if (sh.getLastRow() < 2) return [];
  var out = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues().forEach(function (r, i) {
    if (r[2] === '') return;
    out.push({ row: i + 2, id: String(r[0]), username: String(r[1]), endpoint: String(r[2]), p256dh: String(r[3]), auth: String(r[4]),
               spend: String(r[5]) === '1', habit: String(r[6]) === '1', last_habit_date: r[8] === '' ? '' : dateText_(r[8]),
               house_id: String(r[9] || '') });
  });
  return out;
}
function findPush_(endpoint, username) {
  var list = readPush_();
  for (var i = 0; i < list.length; i++) {
    if (list[i].endpoint === endpoint && (!username || list[i].username.toLowerCase() === String(username).toLowerCase())) return list[i];
  }
  return null;
}
function publicPush_(s) {
  return { username: s.username, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth, spend: s.spend, habit: s.habit,
           last_habit_date: s.last_habit_date, house_id: s.house_id };
}

// Lưu hoặc cập nhật đăng ký của một thiết bị (khoá theo endpoint).
function pushSave_(p) {
  var username = String(p.username || '').trim();
  var endpoint = String(p.endpoint || '');
  var p256dh = String(p.p256dh || '');
  var auth = String(p.auth || '');
  var b64 = /^[A-Za-z0-9_-]{8,200}$/;
  if (!username || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !b64.test(p256dh) || !b64.test(auth)) {
    return { ok: false, error: 'invalid' };
  }
  var spend = p.spend ? '1' : '0';
  var habit = p.habit ? '1' : '0';
  var sh = ensureSheet_(PUSH_SHEET, PUSH_HEADER);
  var cur = findPush_(endpoint);
  if (cur) {
    sh.getRange(cur.row, 2, 1, 6).setNumberFormat('@').setValues([[username, endpoint, p256dh, auth, spend, habit]]);
    sh.getRange(cur.row, 10).setNumberFormat('@').setValue(p.house_id);
  } else {
    var row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, 10).setNumberFormat('@').setValues([[Utilities.getUuid(), username, endpoint, p256dh, auth, spend, habit, isoNow_(), '', p.house_id]]);
  }
  return { ok: true };
}

// Xoá đăng ký. Có username thì chỉ xoá nếu đăng ký đó thuộc người đó; không có (server dọn đăng ký đã chết) thì xoá theo endpoint.
function pushRemove_(p) {
  var cur = findPush_(String(p.endpoint || ''), p.username ? String(p.username) : '');
  if (!cur) return { ok: false, error: 'not_found' };
  ensureSheet_(PUSH_SHEET, PUSH_HEADER).deleteRow(cur.row);
  return { ok: true };
}

function pushGet_(p) {
  var cur = findPush_(String(p.endpoint || ''), String(p.username || ''));
  if (!cur) return { ok: false, error: 'not_found' };
  return { ok: true, spend: cur.spend, habit: cur.habit };
}

function pushList_() {
  return { ok: true, subs: readPush_().map(publicPush_) };
}

function pushMark_(p) {
  var date = String(p.date || '');
  var cur = findPush_(String(p.endpoint || ''));
  if (!cur || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: 'invalid' };
  ensureSheet_(PUSH_SHEET, PUSH_HEADER).getRange(cur.row, 9).setNumberFormat('@').setValue(date);
  return { ok: true };
}

// Việc và lượt tích của MỌI người từ "since" (dùng cho nhắc việc lúc 20:00 ở server; mỗi người chỉ nhận phần của mình).
function habitAll_(p) {
  var since = /^\d{4}-\d{2}-\d{2}$/.test(String(p.since || '')) ? String(p.since) : dateAdd_(todayVN_(), -3);
  var habits = [];
  var hs = ensureSheet_(HABIT_SHEET, HABIT_HEADER);
  if (hs.getLastRow() >= 2) {
    hs.getRange(2, 1, hs.getLastRow() - 1, 7).getValues().forEach(function (r) {
      if (r[0] === '') return;
      habits.push({ id: String(r[0]), username: String(r[1]), name: String(r[2]), emoji: String(r[3]), days: String(r[4]),
                    created_date: dateText_(r[5]), ended_date: r[6] === '' ? '' : dateText_(r[6]) });
    });
  }
  var logs = [];
  var ls = ensureSheet_(LOG_SHEET, LOG_HEADER);
  if (ls.getLastRow() >= 2) {
    ls.getRange(2, 1, ls.getLastRow() - 1, 3).getValues().forEach(function (r) {
      var d = dateText_(r[0]);
      if (d >= since) logs.push({ date: d, habit_id: String(r[1]), username: String(r[2]) });
    });
  }
  return { ok: true, today: todayVN_(), habits: habits, logs: logs };
}

/* ---------- Quản trị (chạy tay trong trình soạn thảo Apps Script, KHÔNG có API công khai) ---------- */

// Nâng cấp từ bản một nhà: tạo nhà đầu tiên từ tab config + users cũ, gán nhà cho dữ liệu cũ.
// Chạy MỘT lần. ownerName: tên chủ nhà (mặc định người đầu tiên trong danh sách cũ). Mã nhà xem trong tab houses (sửa tay được).
function migrate(ownerName) {
  cacheOff_ = true; // chạy tay: luôn đọc Sheet thật, xong thì xoá cache
  setup();
  if (readHouses_().length) throw new Error('Đã có nhà trong tab houses, không migrate lại.');
  var cfg = readConfigLegacy_();
  var legacy = [];
  String(cfg.users || '').split(',').forEach(function (part) {
    var i = part.indexOf(':');
    if (i < 1) return;
    var n = part.slice(0, i).trim(), pw = part.slice(i + 1).trim();
    if (n && pw) legacy.push({ name: n, pass: pw });
  });
  if (!legacy.length) throw new Error('Tab config không có users cũ.');
  var owner = String(ownerName || legacy[0].name).toLowerCase();
  if (!legacy.some(function (u) { return u.name.toLowerCase() === owner; })) throw new Error('Chủ nhà không có trong danh sách users cũ.');
  var id = Utilities.getUuid(), code = genCode_(), now = isoNow_();
  appendText_(ensureSheet_(HOUSE_SHEET, HOUSE_HEADER), [id, code, owner, clean_(cfg.app_name, 200), clean_(cfg.household_name, 200),
    clean_(cfg.slogan, 200), clean_(cfg.primary_color, 20), clean_(cfg.monthly_budget, 20), now, 'migrate']);
  legacy.forEach(function (u) {
    appendText_(ensureSheet_(USER_SHEET, USER_HEADER), [u.name, '', '', id, u.name.toLowerCase() === owner ? 'owner' : 'member', 'active', '1', now, u.pass]);
  });
  var tx = txSheet_();
  ensureColumn_(tx, 7, 'house_id');
  if (tx.getLastRow() >= 2) {
    var n = tx.getLastRow() - 1;
    var ids = tx.getRange(2, 1, n, 1).getValues();
    var col = ids.map(function (r) { return [r[0] === '' ? '' : id]; });
    tx.getRange(2, 7, n, 1).setNumberFormat('@').setValues(col);
  }
  var ps = ensureSheet_(PUSH_SHEET, PUSH_HEADER);
  ensureColumn_(ps, 10, 'house_id');
  if (ps.getLastRow() >= 2) {
    var m = ps.getLastRow() - 1;
    var eps = ps.getRange(2, 3, m, 1).getValues();
    ps.getRange(2, 10, m, 1).setNumberFormat('@').setValues(eps.map(function (r) { return [r[0] === '' ? '' : id]; }));
  }
  Logger.log('Đã migrate. Mã nhà: ' + code + ' | chủ nhà: ' + owner);
  bustCache_();
  return code;
}

function readConfigLegacy_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CFG_SHEET);
  var out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    var k = String(r[0]).trim();
    if (k) out[k] = String(r[1]);
  });
  return out;
}

// Đặt lại mật khẩu cho người quên: mật khẩu tạm được băm lại ở lần đăng nhập đầu; mọi thiết bị cũ bị đăng xuất.
function adminResetPassword(username, tempPassword) {
  cacheOff_ = true; // chạy tay: luôn đọc Sheet thật, xong thì xoá cache
  var u = findUser_(username);
  if (!u) throw new Error('Không có người dùng này.');
  if (!tempPassword || String(tempPassword).length < 8) throw new Error('Mật khẩu tạm phải từ 8 ký tự.');
  var sh = ensureSheet_(USER_SHEET, USER_HEADER);
  sh.getRange(u.row, 2, 1, 2).setNumberFormat('@').setValues([['', '']]);
  sh.getRange(u.row, 6).setNumberFormat('@').setValue('active');
  sh.getRange(u.row, 7).setNumberFormat('@').setValue(String(u.pv + 1));
  sh.getRange(u.row, 9).setNumberFormat('@').setValue(String(tempPassword));
  log_('admin_reset_password', u.house_id, u.username, '');
  bustCache_();
}

// Xoá mật khẩu chữ thường còn sót của tài khoản đã được băm.
function purgeLegacy() {
  cacheOff_ = true; // chạy tay: luôn đọc Sheet thật, xong thì xoá cache
  var sh = ensureSheet_(USER_SHEET, USER_HEADER);
  var n = 0;
  readUsers_().forEach(function (u) {
    if (u.legacy_pass && u.pass_hash) { sh.getRange(u.row, 9).setNumberFormat('@').setValue(''); n++; }
  });
  Logger.log('Đã xoá ' + n + ' mật khẩu chữ thường dư.');
  bustCache_();
}
