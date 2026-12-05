/**
 * Minimal in-memory mock of the Google Apps Script services this project uses.
 * Lets us run the real server code (dist/Code.gs) in Node for tests and local preview.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function colToNum(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }

function noopChain(target) {
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (typeof prop === 'symbol') return undefined;
      return () => noopChain(t);
    }
  });
}

class MockSheet {
  constructor(ss, name) { this.ss = ss; this.name = name; this.data = []; this.maxRows = 1000; }
  getName() { return this.name; }
  getLastColumn() { return Math.max(0, ...this.data.map(r => { for (let c = (r || []).length - 1; c >= 0; c--) if (r[c] !== '' && r[c] != null) return c + 1; return 0; })); }
  getLastRow() {
    for (let r = this.data.length - 1; r >= 0; r--) if ((this.data[r] || []).some(v => v !== '' && v != null)) return r + 1;
    return 0;
  }
  getMaxRows() { return Math.max(this.maxRows, this.data.length); }
  insertRowsAfter(_, n) { this.maxRows += n; }
  getMaxColumns() { return 26; }
  insertColumnsAfter() { }
  cell(r, c) { const row = this.data[r - 1]; return row && row[c - 1] !== undefined && row[c - 1] !== null ? row[c - 1] : ''; }
  set(r, c, v) {
    while (this.data.length < r) this.data.push([]);
    const row = this.data[r - 1];
    while (row.length < c) row.push('');
    if (typeof v === 'string' && v.startsWith("'")) v = v.slice(1); // Sheets stores 'text as text
    row[c - 1] = v;
  }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const m = /^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/i.exec(a);
      const c1 = colToNum(m[1]), r1 = m[2] ? Number(m[2]) : 1;
      const c2 = m[3] ? colToNum(m[3]) : c1;
      const r2 = m[4] ? Number(m[4]) : (m[3] ? this.getMaxRows() : r1);
      return new MockRange(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
    }
    return new MockRange(this, a, b, c || 1, d || 1);
  }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, ...this.data.map(r => r.length))); }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((v, i) => this.set(r, i + 1, v)); }
  deleteRows(start, n) { this.data.splice(start - 1, n); }
  getConditionalFormatRules() { return []; }
  activate() { this.ss.active = this; return this; }
}
['hideColumns', 'setFrozenRows', 'setFrozenColumns', 'setColumnWidth', 'setConditionalFormatRules'].forEach(m => { MockSheet.prototype[m] = function () { return this; }; });

class MockRange {
  constructor(sh, r, c, nr, nc) {
    if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error(`Invalid range r${r} c${c} ${nr}x${nc} on ${sh.name}`);
    Object.assign(this, { sh, r, c, nr, nc });
    return noopChain(this);
  }
  getSheet() { return this.sh; }
  getRow() { return this.r; }
  getColumn() { return this.c; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(this.sh.cell(this.r + i, this.c + j)); out.push(row); }
    return out;
  }
  getValue() { return this.sh.cell(this.r, this.c); }
  setValues(v) {
    if (v.length !== this.nr || v.some(row => row.length !== this.nc)) throw new Error(`setValues size mismatch: range ${this.nr}x${this.nc}, data ${v.length}x${v[0] && v[0].length}`);
    v.forEach((row, i) => row.forEach((x, j) => this.sh.set(this.r + i, this.c + j, x === undefined ? '' : x)));
    return this;
  }
  setValue(x) { this.sh.set(this.r, this.c, x); return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) if (this.sh.data[this.r + i - 1]) this.sh.set(this.r + i, this.c + j, ''); return this; }
  insertCheckboxes() { for (let i = 0; i < this.nr; i++) if (this.sh.cell(this.r + i, this.c) === '') this.sh.set(this.r + i, this.c, false); return this; }
  uncheck() { return this; }
  createTextFinder(text) {
    const self = this; let entire = false;
    const f = {
      matchEntireCell(v) { entire = v; return f; },
      matchCase() { return f; },
      findAll() {
        const hits = [];
        for (let i = 0; i < self.nr; i++) for (let j = 0; j < self.nc; j++) {
          const v = String(self.sh.cell(self.r + i, self.c + j));
          if (entire ? v === text : v.includes(text)) hits.push(new MockRange(self.sh, self.r + i, self.c + j, 1, 1));
        }
        return hits;
      }
    };
    return f;
  }
}

class MockSpreadsheet {
  constructor() { this.sheets = []; this.active = null; }
  getId() { return 'mock-ss'; }
  getOwner() { return { getEmail: () => this.ownerEmail }; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  insertSheet(n) { if (this.getSheetByName(n)) throw new Error('Sheet exists: ' + n); const s = new MockSheet(this, n); this.sheets.push(s); return s; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); }
  setActiveSheet(s) { this.active = s; return s; }
  getActiveSheet() { return this.active || this.sheets[0]; }
  setSpreadsheetTimeZone() { }
}

function formatDate(d, tz, fmt) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(d).map(p => [p.type, p.value]));
  if (parts.hour === '24') parts.hour = '00';
  return fmt.replace(/yyyy|yy|MM|dd|HH|mm|ss/g, t => ({
    yyyy: parts.year, yy: parts.year.slice(2), MM: parts.month, dd: parts.day, HH: parts.hour, mm: parts.minute, ss: parts.second
  })[t]);
}

/**
 * opts.ui: object { prompts: [string...], alerts: [button...] } to simulate the sheet menu, or null for web-app context.
 */
function createEnv(opts = {}) {
  const ss = new MockSpreadsheet();
  ss.ownerEmail = opts.ownerEmail || 'owner@example.com';
  const props = {};
  const cache = {};
  const outbox = [];
  const triggers = [];
  const state = { quota: opts.quota == null ? 100 : opts.quota, ui: opts.ui || null, uiLog: [] };
  const Button = { OK: 'OK', CANCEL: 'CANCEL', YES: 'YES', NO: 'NO', CLOSE: 'CLOSE' };
  const ui = {
    Button, ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL', YES_NO: 'YES_NO', YES_NO_CANCEL: 'YES_NO_CANCEL' },
    prompt(title, msg) {
      state.uiLog.push(['prompt', title]);
      const text = state.ui.prompts.length ? state.ui.prompts.shift() : '';
      return { getSelectedButton: () => (text === null ? Button.CANCEL : Button.OK), getResponseText: () => text || '' };
    },
    alert(a, b) {
      state.uiLog.push(['alert', b === undefined || typeof b !== 'string' ? a : a + ' | ' + b]);
      const entry = state.ui.alerts.length ? state.ui.alerts.shift() : Button.OK;
      return typeof entry === 'function' ? entry() : entry; // a function entry lets a test act while the dialog is open
    },
    createMenu() { return noopChain({}); },
    showModalDialog() { }
  };

  const sandbox = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      openById: () => ss,
      getActiveSheet: () => ss.getActiveSheet(),
      getUi: () => { if (!state.ui) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); return ui; },
      newDataValidation: () => noopChain({}),
      newConditionalFormatRule: () => noopChain({}),
      BorderStyle: { SOLID: 'SOLID' }
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); } }) },
    DriveApp: {
      Access: { ANYONE: 'ANYONE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE', DOMAIN: 'DOMAIN' },
      getFolderById: id => {
        const f = (opts.driveFolders || {})[id];
        if (!f) throw new Error('No item with the given ID could be found');
        const mk = fo => ({
          getFiles: () => { let i = 0; return { hasNext: () => i < fo.files.length, next: () => { const x = fo.files[i++]; return { getName: () => x.name, getId: () => x.id, getSharingAccess: () => x.access || 'ANYONE_WITH_LINK' }; } }; },
          getFolders: () => { let i = 0; const subs = fo.folders || []; return { hasNext: () => i < subs.length, next: () => mk(subs[i++]) }; }
        });
        return mk(f);
      }
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => (opts.effectiveEmail === undefined ? 'procurement@example.com' : opts.effectiveEmail) }), getActiveUser: () => ({ getEmail: () => (opts.userEmail === undefined ? 'procurement@example.com' : opts.userEmail) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => { }, releaseLock: () => { } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; } }) },
    Utilities: { formatDate, getUuid: () => crypto.randomUUID() },
    MailApp: {
      getRemainingDailyQuota: () => state.quota,
      sendEmail: m => { if (state.quota <= 0) throw new Error('quota'); state.quota -= m.to.split(',').length; outbox.push(m); }
    },
    ScriptApp: {
      getService: () => ({ getUrl: () => opts.url || 'https://script.google.com/macros/s/MOCK/exec' }),
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: t => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: fn => {
        const b = new Proxy({}, { get: (_, p) => p === 'create' ? () => { const t = { fn, uid: 'trg-' + (triggers.length + 1), getHandlerFunction: () => fn, getUniqueId: () => t.uid }; triggers.push(t); return t; } : () => b });
        return b;
      }
    },
    HtmlService: { createHtmlOutput: () => noopChain({}), createTemplateFromFile: () => noopChain({}), createHtmlOutputFromFile: () => noopChain({}) }
  };
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(__dirname, '..', 'dist', 'Code.gs'), 'utf8');
  vm.runInContext(code, sandbox, { filename: 'Code.gs' });

  const env = {
    ss, props, outbox, triggers, state, ctx: sandbox,
    /** Call a server function as the web app would (no UI). Resets per-execution memo like a fresh Apps Script run. */
    call(fn, ...args) {
      sandbox._ssMemo = null; sandbox._settingsMemo = null;
      vm.runInContext('_ssMemo = null; _settingsMemo = null;', sandbox);
      return sandbox[fn](...args);
    },
    /** Run a menu function with scripted prompt answers / alert buttons. */
    menu(fn, prompts = [], alerts = []) {
      const prev = state.ui;
      state.ui = { prompts: prompts.slice(), alerts: alerts.slice() };
      try { return env.call(fn); } finally { state.ui = prev; }
    },
    sheetObjects(name) {
      const sh = ss.getSheetByName(name);
      if (!sh) return [];
      const [h, ...rows] = sh.getDataRange().getValues();
      return rows.filter(r => r.some(v => v !== '')).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
    }
  };
  return env;
}

module.exports = { createEnv, Button: { OK: 'OK', CANCEL: 'CANCEL', YES: 'YES', NO: 'NO' } };
