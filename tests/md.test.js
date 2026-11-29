const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const MD = require('../md');

const DIR = path.join(__dirname, '..', 'docs', 'v2.0', 'cau-nguyen');
const text = (inl) => inl.map((x) => x.text).join('');

test('inline: đậm, nghiêng và ký tự thoát', () => {
  const r = MD.inline('a **đậm** b *nghiêng* \\+ c');
  assert.deepStrictEqual(r.map((x) => [x.text, !!x.b, !!x.i]), [['a ', false, false], ['đậm', true, false], [' b ', false, false], ['nghiêng', false, true], [' + c', false, false]]);
});

test('blocks: tiêu đề, đoạn, trích dẫn nhiều đoạn', () => {
  const b = MD.parse('# Tiêu đề\n\nĐoạn một\ntiếp dòng\n\n> Câu 1\n>\n> Câu 2\n');
  assert.strictEqual(b[0].t, 'h');
  assert.strictEqual(b[0].level, 1);
  assert.strictEqual(b[1].t, 'p');
  assert.strictEqual(text(b[1].inline), 'Đoạn một tiếp dòng');
  assert.strictEqual(b[2].t, 'quote');
  assert.strictEqual(b[2].blocks.length, 2);
});

test('blocks: danh sách lồng nhau', () => {
  const b = MD.parse('- I. Một\n  - *phụ a*\n  - phụ b\n- II. Hai\n');
  assert.strictEqual(b[0].t, 'ul');
  assert.strictEqual(b[0].items.length, 2);
  assert.strictEqual(b[0].items[0].children.items.length, 2);
  assert.strictEqual(b[0].items[0].children.items[0].inline[0].i, true);
  assert.strictEqual(b[0].items[1].children, null);
});

test('counter: dòng {{counter: Tên}} thành khối bộ đếm, không dính vào đoạn văn', () => {
  const b = MD.parse('Đoạn trước\n{{counter: Kính Mừng}}\nĐoạn sau\n\n{{counter}}\n');
  assert.deepStrictEqual(b.map((x) => x.t), ['p', 'counter', 'p', 'counter']);
  assert.strictEqual(b[1].label, 'Kính Mừng');
  assert.strictEqual(b[3].label, '');
});

test('dòng bắt đầu bằng * dính chữ không bị coi là danh sách', () => {
  const b = MD.parse('*– Sửa lại mọi sự trong ngoài chúng con.*\n');
  assert.strictEqual(b[0].t, 'p');
  assert.strictEqual(b[0].inline[0].i, true);
});

for (const file of ['kinh-toi.md', 'huong-dan-xet-minh-xung-toi.md']) {
  test('file thật ' + file + ': phân tích được, không còn ký hiệu Markdown thô', () => {
    const blocks = MD.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
    assert.ok(blocks.length > 5);
    assert.strictEqual(blocks[0].t, 'h');
    const all = [];
    (function walk(bs) {
      bs.forEach((b) => {
        if (b.inline) all.push(text(b.inline));
        if (b.blocks) walk(b.blocks);
        if (b.items) b.items.forEach((it) => { all.push(text(it.inline)); if (it.children) walk([it.children]); });
      });
    })(blocks);
    const joined = all.join('\n');
    assert.ok(!/\*\*|\\\+/.test(joined), 'còn ký hiệu ** hoặc \\+ chưa xử lý');
    assert.ok(/Amen/.test(joined));
  });
}

test('kinh-toi.md có đủ các mục ## và kinh ăn năn tội', () => {
  const blocks = MD.parse(fs.readFileSync(path.join(DIR, 'kinh-toi.md'), 'utf8'));
  const h2 = blocks.filter((b) => b.t === 'h' && b.level === 2).map((b) => text(b.inline));
  assert.ok(h2.length >= 16);
  assert.ok(h2.some((t) => /Kinh Ăn Năn Tội/.test(t)));
});
