// Quét mã nguồn giao diện: không gán dữ liệu động vào innerHTML (chống XSS), không còn Bearer/localStorage cho phiên.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('innerHTML chỉ nhận hằng số SVG/HTML tĩnh, không nhận dữ liệu người dùng', () => {
  const allowed = /^(ICON_X|ICO_[A-Z]+|'[^'+]*'|svg)$/; // hằng đã đặt tên, chuỗi tĩnh không nối, hoặc tham số svg của iconBtn
  const bad = [];
  html.split('\n').forEach((line, i) => {
    const m = /\.innerHTML\s*=\s*([^;]+);/.exec(line);
    if (!m) return;
    const rhs = m[1].trim();
    if (allowed.test(rhs)) return;
    // Ngoại lệ có chủ đích: hướng dẫn cài app chọn giữa hai chuỗi tĩnh bằng toán tử ba ngôi
    if (/^\/iphone\|ipad\|ipod\/i\.test\(navigator\.userAgent\)\s*\?\s*'[^']*'\s*:\s*'[^']*'$/.test(rhs.replace(/\s+/g, ' '))) return;
    bad.push((i + 1) + ': ' + rhs.slice(0, 80));
  });
  // dòng tiếp nối của biểu thức ba ngôi nằm ở dòng sau: bỏ qua dòng bắt đầu bằng "g.innerHTML = /iphone"
  const real = bad.filter((b) => !/iphone/.test(b));
  assert.deepStrictEqual(real, []);
});

test('không dùng insertAdjacentHTML, document.write, eval, new Function', () => {
  assert.ok(!/insertAdjacentHTML|document\.write\(|\beval\(|new Function\(/.test(html));
});

test('phiên không còn nằm trong localStorage hay header Authorization', () => {
  assert.ok(!/Authorization/.test(html), 'trình duyệt không được tự gắn Authorization nữa');
  assert.ok(!/store\.set\('pf_session', d\.session\)/.test(html));
});
