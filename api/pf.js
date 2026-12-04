// Proxy giữa trình duyệt và Google Apps Script.
// URL + mã chung (TOKEN) + PASSWORD_PEPPER chỉ nằm ở biến môi trường Vercel, không bao giờ gửi xuống trình duyệt.
// Đây là ranh giới an ninh giữa các nhà: nhà (house) và người dùng luôn lấy từ phiên đã ký, không bao giờ từ body.
const crypto = require('crypto');
const { env, gas } = require('./_gas');
const push = require('./_push');

// Chạy việc nền sau khi đã trả lời (Vercel cần waitUntil); chạy máy dev thì tiến trình vẫn sống nên không cần.
let waitUntil = null;
try { waitUntil = require('@vercel/functions').waitUntil; } catch (e) { /* không có thì bỏ qua */ }
function background(promise) {
  const p = Promise.resolve(promise).catch(function () { /* lỗi gửi thông báo không được làm hỏng thao tác chính */ });
  if (waitUntil) { try { waitUntil(p); } catch (e) { /* ngoài môi trường Vercel */ } }
}

const SESSION_DAYS = 14;
const COOKIE = 'pf_s';
const MAX_BODY = 20000; // ký tự JSON tối đa cho mỗi yêu cầu (ảnh chưa được hỗ trợ ở app này)

/* ---------- phiên ký HMAC, lưu trong cookie HttpOnly ---------- */
function key(token) { return crypto.createHash('sha256').update('pf-session|' + token).digest(); }
function b64(buf) { return Buffer.from(buf).toString('base64url'); }
// sess: { u: tên, h: house_id, pv: phiên bản mật khẩu }
function sign(token, sess, now) {
  const payload = b64(JSON.stringify({ u: sess.u, h: sess.h, pv: sess.pv, exp: (now || Date.now()) + SESSION_DAYS * 864e5 }));
  const mac = b64(crypto.createHmac('sha256', key(token)).update(payload).digest());
  return payload + '.' + mac;
}
function verify(token, session, now) {
  if (typeof session !== 'string') return null;
  const parts = session.split('.');
  if (parts.length !== 2) return null;
  const want = crypto.createHmac('sha256', key(token)).update(parts[0]).digest();
  let got;
  try { got = Buffer.from(parts[1], 'base64url'); } catch (e) { return null; }
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!p.u || !p.h || !(p.exp > (now || Date.now()))) return null;
    return { u: String(p.u), h: String(p.h), pv: Number(p.pv) || 0 };
  } catch (e) { return null; }
}
function readCookie(req, name) {
  const raw = String((req.headers || {}).cookie || '');
  const parts = raw.split(';');
  for (let i = 0; i < parts.length; i++) {
    const s = parts[i].trim();
    if (s.indexOf(name + '=') === 0) return s.slice(name.length + 1);
  }
  return '';
}
function isLocal(req) {
  const host = String((req.headers || {}).host || '');
  return /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host);
}
function setCookie(req, res, value, maxAgeSec) {
  const attrs = ['HttpOnly', 'SameSite=Strict', 'Path=/', 'Max-Age=' + maxAgeSec];
  if (!isLocal(req)) attrs.push('Secure'); // http://localhost không có HTTPS để dùng cờ Secure
  res.setHeader('Set-Cookie', COOKIE + '=' + value + '; ' + attrs.join('; '));
}
// Chống CSRF: trình duyệt luôn gửi Origin khi POST; khác nguồn thì từ chối.
function sameOrigin(req) {
  const h = req.headers || {};
  if (!h.origin) return true;
  try { return new URL(h.origin).host === String(h.host || ''); } catch (e) { return false; }
}

/* ---------- mật khẩu: scrypt + pepper ---------- */
const MAXMEM = 64 * 1024 * 1024;
function pepper() { return process.env.PASSWORD_PEPPER || ''; }
function scrypt(pw, salt) {
  const pre = crypto.createHmac('sha256', pepper()).update(String(pw)).digest(); // pepper: lộ riêng Sheet thì không bẻ offline được
  return new Promise(function (resolve, reject) {
    crypto.scrypt(pre, Buffer.from(salt, 'hex'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: MAXMEM }, function (err, out) {
      if (err) reject(err); else resolve(out);
    });
  });
}
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt: salt, hash: (await scrypt(pw, salt)).toString('base64url') };
}
async function checkPassword(pw, hash, salt) {
  const got = await scrypt(pw, salt);
  const want = Buffer.from(hash, 'base64url');
  return want.length === got.length && crypto.timingSafeEqual(got, want);
}
const DUMMY_SALT = '00'.repeat(16);
function same(a, b) { // so sánh hằng thời gian
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const COMMON = ['12345678', '123456789', '1234567890', '11111111', '00000000', '87654321', 'password', 'password1', 'passw0rd',
  'qwertyui', 'qwerty123', 'iloveyou', 'abc12345', 'abcd1234', '12341234', '1q2w3e4r', 'matkhau123', 'matkhau1', 'admin123', 'letmein1'];
function weakPassword(pw, username) {
  const s = String(pw);
  if (s.length < 8 || s.length > 100) return 'Mật khẩu phải từ 8 đến 100 ký tự.';
  if (COMMON.indexOf(s.toLowerCase()) >= 0 || /^(.)\1+$/.test(s)) return 'Mật khẩu quá dễ đoán, hãy chọn mật khẩu khác.';
  if (username && s.toLowerCase().indexOf(String(username).toLowerCase()) >= 0) return 'Mật khẩu không được chứa tên đăng nhập.';
  return '';
}

function clientIp(req) {
  const h = req.headers || {};
  const v = String(h['x-vercel-forwarded-for'] || h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || '').trim();
  return v || 'unknown';
}
function ipHash(req) { return crypto.createHmac('sha256', pepper() || 'pf').update('ip|' + clientIp(req)).digest('hex').slice(0, 32); }

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
// Ghi log chẩn đoán lên Vercel Logs: chỉ mã lỗi, không bao giờ ghi dữ liệu, mật khẩu hay token.
function diag(where, what) { try { console.error('[pf] ' + where + ': ' + String(what && what.error || what && what.message || what).slice(0, 120)); } catch (e) { /* bỏ qua */ } }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
const str = function (v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; };

// Lỗi nghiệp vụ của Apps Script được phép đi tiếp tới trình duyệt; mọi lỗi khác thu về một mã chung.
const PASS_ERR = { bad_code: 400, username_unavailable: 409, too_many: 429, invalid: 400 };
function upstreamFail(res, d) {
  if (d && PASS_ERR[d.error]) return send(res, PASS_ERR[d.error], { ok: false, error: d.error });
  diag('register', d);
  return send(res, 502, { ok: false, error: 'upstream_error' });
}

async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'method_not_allowed' });
  const e = env();
  if (!e.url || !e.token || !pepper()) return send(res, 500, { ok: false, error: 'not_configured' });
  if (!sameOrigin(req)) return send(res, 403, { ok: false, error: 'forbidden_origin' });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (err) { b = null; } }
  if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > MAX_BODY) return send(res, 400, { ok: false, error: 'bad_request' });

  const iph = ipHash(req);
  try {
    /* ----- chưa có phiên: đăng nhập, đăng ký ----- */
    if (b.action === 'login') {
      const name = str(b.username, 60).trim(), pw = str(b.password, 200);
      const r = await gas({ action: 'auth_try', username: name, iph: iph });
      if (!r || !r.ok) { diag('auth_try', r); return send(res, 502, { ok: false, error: 'upstream_error' }); }
      if (r.blocked) return send(res, 429, { ok: false, error: 'too_many' });
      const u = r.user && r.user.status === 'active' ? r.user : null;
      let ok = false, legacy = false;
      if (u && u.pass_hash && u.salt) ok = await checkPassword(pw, u.pass_hash, u.salt);
      else if (u && u.legacy_pass) { ok = same(pw, u.legacy_pass); legacy = ok; await scrypt(pw, DUMMY_SALT); }
      else await scrypt(pw, DUMMY_SALT); // người không tồn tại tốn thời gian như người có thật
      if (!ok) {
        await gas({ action: 'auth_fail', username: name, iph: iph });
        await sleep(300);
        return send(res, 401, { ok: false, error: 'bad_credentials' });
      }
      if (legacy) { // lần đầu của tài khoản cũ: đổi sang băm, xoá mật khẩu chữ thường
        const hp = await hashPassword(pw);
        await gas({ action: 'upgrade_pass', username: u.username, pass_hash: hp.hash, salt: hp.salt });
      }
      background(gas({ action: 'auth_ok', username: name, iph: iph }));
      setCookie(req, res, sign(e.token, { u: u.username, h: u.house_id, pv: u.pv }), SESSION_DAYS * 86400);
      return send(res, 200, { ok: true, username: u.username, weak: legacy });
    }

    if (b.action === 'register_join' || b.action === 'register_create') {
      const name = str(b.username, 60).trim().toLowerCase(), pw = str(b.password, 200);
      if (!/^[a-z0-9._]{3,30}$/.test(name)) return send(res, 400, { ok: false, error: 'invalid_username' });
      const weak = weakPassword(pw, name);
      if (weak) return send(res, 400, { ok: false, error: 'weak_password', message: weak });
      const hp = await hashPassword(pw);
      let d;
      if (b.action === 'register_join') {
        d = await gas({ action: 'register_join', code: str(b.code, 40), new_username: name, pass_hash: hp.hash, salt: hp.salt, iph: iph });
      } else {
        const hname = str(b.house_name, 60).trim();
        if (!hname) return send(res, 400, { ok: false, error: 'invalid' });
        d = await gas({ action: 'register_create', house_name: hname, new_username: name, pass_hash: hp.hash, salt: hp.salt, iph: iph });
      }
      if (!d || !d.ok) {
        if (d && (d.error === 'bad_code' || d.error === 'username_unavailable')) await sleep(300);
        return upstreamFail(res, d);
      }
      setCookie(req, res, sign(e.token, { u: d.user.username, h: d.user.house_id, pv: d.user.pv }), SESSION_DAYS * 86400);
      return send(res, 200, { ok: true, username: d.user.username, house_code: d.house ? d.house.code : undefined });
    }

    if (b.action === 'logout') {
      setCookie(req, res, '', 0);
      return send(res, 200, { ok: true });
    }

    /* ----- từ đây cần phiên hợp lệ ----- */
    const sess = verify(e.token, readCookie(req, COOKIE));
    if (!sess) return send(res, 401, { ok: false, error: 'unauthorized' });
    const auth = { u: sess.u, h: sess.h, pv: sess.pv };
    const call = async function (action, fields) {
      const d = await gas(Object.assign({}, fields || {}, { action: action, auth: auth }));
      return d;
    };
    const fin = function (d, okBody) { // trả lời, tự đăng xuất khi Apps Script báo phiên không còn hợp lệ
      if (d && d.ok) return send(res, 200, okBody);
      if (d && d.error === 'unauthorized') { setCookie(req, res, '', 0); return send(res, 401, { ok: false, error: 'unauthorized' }); }
      const status = { not_found: 404, forbidden: 403, invalid: 400 }[d && d.error] || (d && /^invalid_/.test(String(d.error)) ? 400 : 0);
      if (status) return send(res, status, { ok: false, error: d.error });
      diag('upstream', d);
      return send(res, 502, { ok: false, error: 'upstream_error' });
    };

    if (b.action === 'list') {
      const d = await call('list');
      return fin(d, d && { ok: true, username: sess.u, role: d.role, config: d.config, items: d.items || [] });
    }
    if (b.action === 'add') {
      const d = await call('add', { content: b.content, amount: b.amount, created_at: b.created_at });
      if (d && d.ok && d.item) background(push.notifySpend(gas, sess.u, d.item, d.house_id)); // báo cho người khác CÙNG NHÀ
      return fin(d, d && { ok: true, item: d.item });
    }
    if (b.action === 'update') {
      const d = await call('update', { id: str(String(b.id == null ? '' : b.id), 80), content: b.content, amount: b.amount, created_at: b.created_at });
      return fin(d, d && { ok: true, item: d.item });
    }
    if (b.action === 'delete') {
      const d = await call('delete', { id: str(String(b.id == null ? '' : b.id), 80) });
      return fin(d, { ok: true });
    }
    if (b.action === 'setconfig') {
      const values = {};
      ['app_name', 'household_name', 'slogan', 'primary_color', 'monthly_budget'].forEach(function (k) {
        if (b.values && Object.prototype.hasOwnProperty.call(b.values, k)) values[k] = b.values[k];
      });
      const d = await call('setconfig', { values: values });
      return fin(d, d && { ok: true, config: d.config });
    }
    // Check-list hằng ngày: username luôn lấy từ phiên (Apps Script tự xác minh), không nhận từ trình duyệt.
    if (b.action === 'habit_list') {
      const d = await call('habit_list', { since: b.since });
      return fin(d, d && { ok: true, today: d.today, habits: d.habits, logs: d.logs });
    }
    if (b.action === 'habit_save') {
      const d = await call('habit_save', { id: b.id == null ? undefined : String(b.id), name: b.name, emoji: b.emoji, days: b.days });
      return fin(d, d && { ok: true, habit: d.habit });
    }
    if (b.action === 'habit_delete') {
      const d = await call('habit_delete', { id: String(b.id == null ? '' : b.id) });
      return fin(d, { ok: true });
    }
    if (b.action === 'habit_check') {
      const d = await call('habit_check', { habit_id: String(b.habit_id == null ? '' : b.habit_id), date: b.date, done: !!b.done });
      return fin(d, { ok: true });
    }

    /* ----- nhà, thành viên, mật khẩu ----- */
    if (b.action === 'house_info') {
      const d = await call('house_info');
      return fin(d, d && { ok: true, house: d.house, role: d.role, members: d.members });
    }
    if (b.action === 'regenerate_code') {
      const d = await call('regenerate_code');
      return fin(d, d && { ok: true, code: d.code });
    }
    if (b.action === 'remove_member') {
      const d = await call('remove_member', { target: str(b.username, 60) });
      return fin(d, { ok: true });
    }
    if (b.action === 'change_password') {
      const oldPw = str(b.old_password, 200), newPw = str(b.new_password, 200);
      const r = await gas({ action: 'auth_try', username: sess.u, iph: iph });
      if (!r || !r.ok) return send(res, 502, { ok: false, error: 'upstream_error' });
      if (r.blocked) return send(res, 429, { ok: false, error: 'too_many' });
      const u = r.user;
      if (!u || u.status !== 'active' || String(u.pv) !== String(sess.pv) || u.house_id !== sess.h) { setCookie(req, res, '', 0); return send(res, 401, { ok: false, error: 'unauthorized' }); }
      let ok = false;
      if (u.pass_hash && u.salt) ok = await checkPassword(oldPw, u.pass_hash, u.salt);
      else if (u.legacy_pass) ok = same(oldPw, u.legacy_pass);
      if (!ok) {
        await gas({ action: 'auth_fail', username: sess.u, iph: iph });
        await sleep(300);
        return send(res, 400, { ok: false, error: 'wrong_password' });
      }
      const weak = weakPassword(newPw, sess.u);
      if (weak) return send(res, 400, { ok: false, error: 'weak_password', message: weak });
      const hp = await hashPassword(newPw);
      const d = await call('set_password', { pass_hash: hp.hash, salt: hp.salt });
      if (!d || !d.ok) return fin(d, null);
      background(gas({ action: 'auth_ok', username: sess.u, iph: iph }));
      setCookie(req, res, sign(e.token, { u: sess.u, h: sess.h, pv: d.pv }), SESSION_DAYS * 86400); // thiết bị này giữ phiên, các thiết bị khác bị đăng xuất
      return send(res, 200, { ok: true });
    }

    // Thông báo đẩy (chỉ thiết bị di động): luôn gắn với người dùng trong phiên
    if (b.action === 'push_key') {
      if (!push.configured()) return send(res, 500, { ok: false, error: 'push_not_configured' });
      return send(res, 200, { ok: true, key: push.config().pub });
    }
    if (b.action === 'push_subscribe') {
      const sub = b.subscription || {}, keys = sub.keys || {};
      if (b.mobile !== true || !sub.endpoint || !keys.p256dh || !keys.auth) return send(res, 400, { ok: false, error: 'invalid' });
      const d = await call('push_save', { endpoint: sub.endpoint, p256dh: keys.p256dh, auth: keys.auth, spend: !!b.spend, habit: !!b.habit });
      return fin(d, { ok: true });
    }
    if (b.action === 'push_unsubscribe') {
      const d = await call('push_remove_mine', { endpoint: String(b.endpoint || '') });
      if (d && d.error === 'unauthorized') return fin(d, null);
      return send(res, 200, { ok: true, removed: !!(d && d.ok) });
    }
    if (b.action === 'push_get') {
      const d = await call('push_get', { endpoint: String(b.endpoint || '') });
      if (d && d.ok) return send(res, 200, { ok: true, spend: d.spend, habit: d.habit });
      return fin(d, null);
    }
    if (b.action === 'push_test') {
      const d = await push.sendTest(gas, sess.u, b.kind === 'spend' || b.kind === 'habit' ? b.kind : 'basic', b.delay ? 5000 : 0);
      return send(res, d.ok ? 200 : (d.error === 'not_found' ? 404 : 400), d);
    }
    return send(res, 400, { ok: false, error: 'unknown_action' });
  } catch (err) {
    diag('exception', err);
    return send(res, 502, { ok: false, error: 'upstream_error' });
  }
}

module.exports = handler;
module.exports._test = { sign, verify, weakPassword, hashPassword, checkPassword };
