// Chạy Code.gs THẬT trong Node với Google Sheet giả (trong bộ nhớ) để test cách ly giữa các nhà.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const OPS = { n: 0, by: {} };
function op(name) { OPS.n++; OPS.by[name] = (OPS.by[name] || 0) + 1; }

class Range {
  constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  getValues() {
    op('getValues');
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sh.get(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  getValue() { op('getValue'); return this.sh.get(this.r, this.c); }
  setValues(v) {
    op('setValues');
    for (let i = 0; i < v.length; i++) for (let j = 0; j < v[i].length; j++) this.sh.set(this.r + i, this.c + j, v[i][j]);
    return this;
  }
  setValue(v) { op('setValue'); this.sh.set(this.r, this.c, v); return this; }
  setNumberFormat() { op('setFormat'); return this; }
  setNumberFormats() { op('setFormat'); return this; }
}
class Sheet {
  constructor() { this.rows = []; }
  get(r, c) { const row = this.rows[r - 1]; const v = row ? row[c - 1] : undefined; return v === undefined ? '' : v; }
  set(r, c, v) {
    while (this.rows.length < r) this.rows.push([]);
    const row = this.rows[r - 1];
    while (row.length < c) row.push('');
    row[c - 1] = v;
  }
  getLastRow() {
    op('getLastRow');
    for (let i = this.rows.length; i > 0; i--) if ((this.rows[i - 1] || []).some((x) => x !== '' && x !== undefined)) return i;
    return 0;
  }
  getMaxRows() { return this.getLastRow() + 1000; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }
  appendRow(vals) { const r = this.getLastRow() + 1; vals.forEach((v, j) => this.set(r, j + 1, v)); }
  deleteRow(r) { op('deleteRow'); this.rows.splice(r - 1, 1); }
}

// Tạo một "Google Apps Script" mới. Trả về { post(body), sheets, cache, now(set) }.
function createGas(token) {
  const sheets = {};
  const props = { TOKEN: token };
  const cache = new Map();
  let clock = Date.now();
  const ss = {
    getSheetByName: (n) => { op('getSheetByName'); return sheets[n] || null; },
    insertSheet: (n) => (sheets[n] = new Sheet()),
  };
  const fmt = (d, tz, f) => {
    const t = new Date(d.getTime() + 7 * 3600e3).toISOString(); // giờ VN
    if (f === 'yyyy-MM-dd') return t.slice(0, 10);
    return t.slice(0, 19) + '+07:00';
  };
  const sandbox = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { op('cacheGet'); const e = cache.get(k); return e && e.exp > clock ? e.v : null; },
        put: (k, v, ttl) => { op('cachePut'); cache.set(k, { v: String(v), exp: clock + ttl * 1000 }); },
        remove: (k) => { op('cacheRemove'); cache.delete(k); },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ s, setMimeType() { return this; }, getContent() { return this.s; } }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, s) => [...crypto.createHash('sha256').update(String(s)).digest()],
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
      getUuid: () => crypto.randomUUID(),
      formatDate: fmt,
    },
    Logger: { log() {} },
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } },
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8'), sandbox);
  return {
    sheets, cache, sandbox, ops: OPS,
    resetOps() { OPS.n = 0; OPS.by = {}; },
    advance(ms) { clock += ms; },
    post(body) {
      const out = sandbox.doPost({ postData: { contents: JSON.stringify(body) } });
      return JSON.parse(out.getContent());
    },
    run(fn, ...args) { return sandbox[fn](...args); },
  };
}

module.exports = { createGas };
