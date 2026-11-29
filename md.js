// Bộ phân tích Markdown nhỏ cho màn đọc kinh (không đụng DOM, dùng cho trình duyệt và test bằng Node).
// Hỗ trợ: # tiêu đề, đoạn văn, > trích dẫn, danh sách "-" lồng nhau (thụt 2 dấu cách), **đậm**, *nghiêng*, \ thoát ký tự.
// Trả về cây khối; giao diện tự dựng DOM bằng textContent nên không có nguy cơ chèn HTML.
(function (root) {
  var ESCAPABLE = '\\`*_{}[]()#+-.!>';

  // Chuỗi -> mảng đoạn chữ: [{ text, b, i }]
  function inline(s) {
    var out = [], b = false, i = false, buf = '';
    function flush() { if (buf) { out.push({ text: buf, b: b, i: i }); buf = ''; } }
    for (var k = 0; k < s.length; k++) {
      var c = s.charAt(k);
      if (c === '\\' && k + 1 < s.length && ESCAPABLE.indexOf(s.charAt(k + 1)) >= 0) { buf += s.charAt(k + 1); k++; continue; }
      if (c === '*') {
        flush();
        if (s.charAt(k + 1) === '*') { b = !b; k++; } else { i = !i; }
        continue;
      }
      buf += c;
    }
    flush();
    return out;
  }

  var BULLET = /^\s*[-+*]\s+/;
  var HEADING = /^(#{1,6})\s+(.*)$/;
  var COUNTER = /^\{\{counter(?::\s*(.+?))?\}\}\s*$/; // dòng riêng "{{counter: Tên}}" = chèn bộ đếm +/-

  function list(lines) {
    var rootUl = { t: 'ul', items: [] };
    var stack = [{ level: 0, ul: rootUl }];
    lines.forEach(function (line) {
      var m = /^(\s*)[-+*]\s+(.*)$/.exec(line);
      var level = Math.floor(m[1].length / 2);
      var item = { inline: inline(m[2]), children: null };
      while (stack.length > 1 && stack[stack.length - 1].level > level) stack.pop();
      var top = stack[stack.length - 1];
      if (level > top.level) {
        var parent = top.ul.items[top.ul.items.length - 1];
        if (parent) {
          parent.children = parent.children || { t: 'ul', items: [] };
          stack.push({ level: level, ul: parent.children });
          top = stack[stack.length - 1];
        }
      }
      top.ul.items.push(item);
    });
    return rootUl;
  }

  function blocks(lines) {
    var out = [], i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*$/.test(line)) { i++; continue; }
      var h = HEADING.exec(line);
      if (h) { out.push({ t: 'h', level: h[1].length, inline: inline(h[2].trim()) }); i++; continue; }
      if (/^>/.test(line)) {
        var q = [];
        while (i < lines.length && /^>/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, '')); i++; }
        out.push({ t: 'quote', blocks: blocks(q) });
        continue;
      }
      if (BULLET.test(line)) {
        var items = [];
        while (i < lines.length && BULLET.test(lines[i])) { items.push(lines[i]); i++; }
        out.push(list(items));
        continue;
      }
      var cm = COUNTER.exec(line);
      if (cm) { out.push({ t: 'counter', label: (cm[1] || '').trim() }); i++; continue; }
      var p = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !HEADING.test(lines[i]) && !/^>/.test(lines[i]) && !BULLET.test(lines[i]) && !COUNTER.test(lines[i])) {
        p.push(lines[i].trim()); i++;
      }
      out.push({ t: 'p', inline: inline(p.join(' ')) });
    }
    return out;
  }

  function parse(md) {
    return blocks(String(md).replace(/\r\n?/g, '\n').split('\n'));
  }

  var api = { parse: parse, inline: inline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PFMd = api;
})(typeof self !== 'undefined' ? self : this);
