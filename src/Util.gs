/**
 * Shared helpers: spreadsheet access, parsing, formatting, settings.
 */
var _ssMemo = null;
var _settingsMemo = null;

function ss_() {
  if (_ssMemo) return _ssMemo;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  _ssMemo = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!_ssMemo) throw new Error('Chưa chạy Setup / Setup has not been run.');
  return _ssMemo;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Thiếu sheet "' + name + '" — hãy chạy Setup / Missing sheet "' + name + '" — run Setup.');
  return sh;
}

function fail_(vi, en) {
  throw new Error(vi + ' / ' + en);
}

function str_(v, max) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  return max ? s.slice(0, max) : s;
}

/** Prevent formula injection when writing user text into cells. */
function safe_(v) {
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) return "'" + v;
  return v;
}

/** Money in VND: integers. Text like "62.000" or "62,000" -> 62000. */
function money_(v) {
  if (typeof v === 'number') return isFinite(v) ? Math.round(v) : 0;
  var s = String(v == null ? '' : v).replace(/[^\d\-]/g, '');
  var n = Number(s);
  return isFinite(n) ? n : 0;
}

/** VAT as fraction: 8, "8%", 0.08 -> 0.08 */
function vat_(v, def) {
  if (v === '' || v == null) return def == null ? 0 : def;
  var n = typeof v === 'number' ? v : parseFloat(String(v).replace('%', '').replace(',', '.'));
  if (!isFinite(n) || n < 0) return def == null ? 0 : def;
  return n > 1 ? n / 100 : n;
}

function isActive_(v) {
  if (v === false) return false;
  return !/^(false|no|n|0|không|khong)$/i.test(String(v == null ? '' : v).trim());
}

function fmtDate_(d, f) {
  if (d instanceof Date && !isNaN(d.getTime())) return Utilities.formatDate(d, TZ, f);
  return d ? String(d) : '';
}

function fmtMoney_(n) {
  var x = Math.round(Number(n) || 0);
  var neg = x < 0;
  var s = String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + s;
}

/** "yyyy-mm-dd" -> Date (local midnight) or null */
function parseISODate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getMonth() !== Number(m[2]) - 1) return null;
  return d;
}

/** "dd/mm/yyyy" -> Date or null */
function parseVNDate_(s) {
  var m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(String(s || '').trim());
  if (!m) return null;
  var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getMonth() !== Number(m[2]) - 1) return null;
  return d;
}

function esc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function isEmail_(s) {
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(s || ''));
}

function normalizeEmails_(s) {
  return String(s || '').split(/[,;\s]+/).map(function (x) { return x.trim(); })
    .filter(function (x) { return isEmail_(x); }).join(',');
}

function settings_() {
  if (_settingsMemo) return _settingsMemo;
  var m = {};
  var sh = ss_().getSheetByName(SH.SETTINGS);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
      var k = String(r[0] || '').trim();
      if (k) m[k] = r[1];
    });
  }
  DEFAULT_SETTINGS.forEach(function (d) {
    if (m[d[0]] === undefined || m[d[0]] === '') m[d[0]] = d[1];
  });
  _settingsMemo = m;
  return m;
}

function setting_(k, def) {
  var v = settings_()[k];
  return v === undefined || v === '' ? def : v;
}

function threshold_() {
  return money_(setting_('APPROVAL_THRESHOLD', 100000000));
}

function defaultVat_() {
  return vat_(setting_('DEFAULT_VAT', 0.08), 0.08);
}

function activeDepartments_() {
  var sh = ss_().getSheetByName(SH.DEPTS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues()
    .filter(function (r) { return str_(r[0]) && isActive_(r[3]); })
    .map(function (r) { return { name: str_(r[0]), headName: str_(r[1]), headEmail: normalizeEmails_(r[2]) }; });
}

function activeCatalog_() {
  var sh = ss_().getSheetByName(SH.CATALOG);
  if (!sh || sh.getLastRow() < 2) return [];
  var dv = defaultVat_();
  var seen = {};
  var w = Math.max(8, Math.min(10, sh.getLastColumn()));
  return sh.getRange(2, 1, sh.getLastRow() - 1, w).getValues()
    .filter(function (r) { return str_(r[0]) && str_(r[1]) && isActive_(r[7]); })
    .filter(function (r) { var c = str_(r[0]); if (seen[c]) return false; seen[c] = true; return true; })
    .map(function (r) {
      return {
        code: str_(r[0]), name: str_(r[1]), unit: str_(r[2]), price: money_(r[3]),
        vat: vat_(r[4], dv), category: str_(r[5]), supplier: str_(r[6]),
        image: validImageUrl_(r[8]), specs: str_(r[9], 300)
      };
    });
}

function logHistory_(id, action, by, details) {
  sheet_(SH.HIST).appendRow([new Date(), id, safe_(str_(action, 200)), safe_(str_(by, 200)), safe_(str_(details, 2000))]);
}

function webAppUrl_() {
  var u = str_(setting_('WEB_APP_URL', ''));
  if (u) return u;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function requestLink_(id, token) {
  return webAppUrl_() + '?id=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(token);
}

function approvalLink_(id, approvalToken) {
  return webAppUrl_() + '?view=approve&id=' + encodeURIComponent(id) + '&a=' + encodeURIComponent(approvalToken);
}

function newToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
}

/** True only when called by one of this project's installed triggers. */
function isTrigger_(e) {
  if (!e || !e.triggerUid) return false;
  var uid = String(e.triggerUid);
  return ScriptApp.getProjectTriggers().some(function (t) { return t.getUniqueId() === uid; });
}

/** True only inside the spreadsheet UI (menu). Web app calls cannot reach the UI. */
function hasUi_() {
  try { SpreadsheetApp.getUi(); return true; } catch (e) { return false; }
}

function requireUi_() {
  if (!hasUi_()) throw new Error('Chỉ chạy từ menu trong Google Sheet / Only available from the Google Sheet menu.');
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) fail_('Hệ thống đang bận, vui lòng thử lại', 'System busy, please try again');
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- Request records ---------- */

function sheetIfExists_(name) {
  return ss_().getSheetByName(name);
}

/** Row numbers (1-based) in column A equal to id. */
function findRowNums_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2 || !id) return [];
  return sh.getRange(2, 1, last - 1, 1).createTextFinder(String(id)).matchEntireCell(true).matchCase(true)
    .findAll().map(function (r) { return r.getRow(); });
}

/** Locate a request in Requests (or Archive). Returns {sh,rowNum,row,archived} or null. */
function getRecord_(id) {
  id = str_(id, 40);
  if (!id) return null;
  var pairs = [[SH.REQ, false], [SH.AREQ, true]];
  for (var p = 0; p < pairs.length; p++) {
    var sh = sheetIfExists_(pairs[p][0]);
    if (!sh) continue;
    var rows = findRowNums_(sh, id);
    if (rows.length) {
      var rowNum = rows[0];
      return { sh: sh, rowNum: rowNum, row: sh.getRange(rowNum, 1, 1, HEADERS[SH.REQ].length).getValues()[0], archived: pairs[p][1] };
    }
  }
  return null;
}

function getItems_(id, archived) {
  var sh = sheetIfExists_(archived ? SH.AITEMS : SH.ITEMS);
  if (!sh) return [];
  var cols = HEADERS[SH.ITEMS].length;
  return findRowNums_(sh, id).sort(function (a, b) { return a - b; }).map(function (n) {
    return sh.getRange(n, 1, 1, cols).getValues()[0];
  }).map(itemRowToObj_).sort(function (a, b) { return a.line - b.line; });
}

function itemRowToObj_(r) {
  return {
    line: Number(r[II['Line']]) || 0,
    code: str_(r[II['Item Code']]),
    name: str_(r[II['Item Name']]),
    unit: str_(r[II['Unit']]),
    qty: Number(r[II['Qty']]) || 0,
    price: money_(r[II['Unit Price']]),
    amount: money_(r[II['Amount']]),
    vat: vat_(r[II['VAT %']], 0),
    totalVat: money_(r[II['Total With VAT']]),
    dept: str_(r[II['Department']]),
    custom: r[II['Custom Item']] === true || String(r[II['Custom Item']]).toUpperCase() === 'TRUE',
    note: str_(r[II['Line Note']]),
    supplier: str_(r[II['Supplier']])
  };
}

function getHistory_(id) {
  var sh = sheetIfExists_(SH.HIST);
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var nums = sh.getRange(2, 2, last - 1, 1).createTextFinder(String(id)).matchEntireCell(true).matchCase(true)
    .findAll().map(function (r) { return r.getRow(); }).sort(function (a, b) { return a - b; });
  return nums.map(function (n) {
    var r = sh.getRange(n, 1, 1, 5).getValues()[0];
    return { time: fmtDate_(r[0], 'dd/MM/yyyy HH:mm'), action: str_(r[2]), by: str_(r[3]), details: str_(r[4]) };
  });
}

function reqRowToObj_(r) {
  return {
    id: str_(r[RI['Request ID']]),
    createdAt: r[RI['Created At']],
    updatedAt: r[RI['Updated At']],
    department: str_(r[RI['Department']]),
    requesterName: str_(r[RI['Requester Name']]),
    requesterEmail: str_(r[RI['Requester Email']]),
    neededBy: r[RI['Needed By']],
    urgent: r[RI['Urgent']] === true || String(r[RI['Urgent']]).toUpperCase() === 'TRUE',
    note: str_(r[RI['Requester Note']]),
    lines: Number(r[RI['Lines']]) || 0,
    subtotal: money_(r[RI['Subtotal']]),
    vatAmount: money_(r[RI['VAT Amount']]),
    total: money_(r[RI['Total With VAT']]),
    status: str_(r[RI['Status']]),
    approval: str_(r[RI['Approval']]),
    approvedBy: str_(r[RI['Approved By']]),
    approvedAt: r[RI['Approved At']],
    handledBy: str_(r[RI['Handled By']]),
    procurementNote: str_(r[RI['Procurement Note']]),
    cancelReason: str_(r[RI['Cancel Reason']]),
    statusBeforeCancel: str_(r[RI['Status Before Cancel']]),
    consolidatedIn: str_(r[RI['Consolidated In']]),
    reorderOf: str_(r[RI['Reorder Of']]),
    token: str_(r[RI['Token']]),
    approvalToken: str_(r[RI['Approval Token']])
  };
}

function headEmailFor_(dept) {
  var d = activeDepartments_().filter(function (x) { return x.name === dept; })[0];
  return d ? d.headEmail : '';
}

/* ---------- branding (Settings → SYSTEM_NAME, LOGO) ---------- */

function brandName_() {
  return str_(setting_('SYSTEM_NAME', 'ProcureEasy'), 60) || 'ProcureEasy';
}

/**
 * LOGO setting → { type: 'img', src } or { type: 'text', text }.
 * Accepts an emoji/short text, an https image URL, or a Google Drive share link
 * (converted to a direct image URL; the file must be shared "Anyone with the link").
 */
function brandLogo_() {
  return parseLogo_(setting_('LOGO', '🛒'));
}

function parseLogo_(raw) {
  var v = String(raw == null ? '' : raw).trim();
  if (!v) return { type: 'text', text: '🛒' };
  var drive = v.match(/^https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{20,})/);
  if (drive) return { type: 'img', src: 'https://lh3.googleusercontent.com/d/' + drive[1] };
  if (/^https:\/\/[^\s"'<>()\\]+$/.test(v) && v.length <= 2000) return { type: 'img', src: v };
  if (/^[a-z]+:/i.test(v)) return { type: 'text', text: '🛒' }; // http:, javascript:, data: … not allowed
  return { type: 'text', text: v.slice(0, 16) };
}

function brand_() {
  return { name: brandName_(), company: str_(setting_('COMPANY_NAME', ''), 120), logo: brandLogo_() };
}
