/**
 * Catalog import (Procurement only): staging sheet -> Catalog, upsert by Code.
 */

/** True if the email is in PROCUREMENT_EMAILS or is the spreadsheet owner. */
function isProcurementUser_(email) {
  var e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  var list = normalizeEmails_(setting_('PROCUREMENT_EMAILS', '')).toLowerCase().split(',');
  if (list.indexOf(e) >= 0) return true;
  try {
    var owner = ss_().getOwner();
    return !!owner && String(owner.getEmail() || '').trim().toLowerCase() === e;
  } catch (err) { return false; }
}

function assertProcurement_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail(); } catch (err) { /* unknown user */ }
  if (!isProcurementUser_(email)) {
    fail_('Chỉ phòng Mua hàng được nhập danh mục', 'Only Procurement can import the catalog');
  }
}

/* Column order of the staging sheet and of Catalog:
   0 Code, 1 Name, 2 Unit, 3 Price, 4 VAT %, 5 Category, 6 Supplier, 7 Active, 8 Image, 9 Specs */

function isBlank_(v) { return v === '' || v == null; }

/** Price cell -> {ok, price}: price null = blank or "CALL"; ok=false = unusable. */
function parseImportPrice_(v) {
  if (isBlank_(v) || /^\s*(call|liên hệ|lien he)\s*$/i.test(String(v))) return { ok: true, price: null };
  if (typeof v !== 'number' && /[^\d.,\s\-]/.test(String(v))) return { ok: false };
  var n = money_(v);
  if (n < 0 || !isFinite(n)) return { ok: false };
  return { ok: true, price: n };
}

/** Normalised cell values, so "same data" compares equal whatever the cell type. */
function importCellKey_(i, v) {
  if (i === 3) return String(money_(v));
  if (i === 4) return isBlank_(v) ? '' : String(vat_(v, 0));
  if (i === 7) return String(isActive_(v));
  return str_(v);
}

/**
 * Pure planner. stagingRows / catalogRows: value arrays, no header.
 * Never mutates input. See docs/superpowers/specs/2026-12-05-catalog-import-design.md.
 */
function planCatalogImport_(stagingRows, catalogRows) {
  var plan = { creates: [], updates: [], unchanged: 0, invalid: [], duplicates: [], missing: [], bigChanges: [] };
  var catIdx = {};
  catalogRows.forEach(function (r, i) { var c = str_(r[0]); if (c && !(c in catIdx)) catIdx[c] = i; });

  var staged = {}, order = [];
  stagingRows.forEach(function (r, i) {
    if (r.every(isBlank_)) return;
    var code = str_(r[0]), name = str_(r[1]), pr = parseImportPrice_(r[3]);
    if (!code || !name) { plan.invalid.push({ line: i + 1, reason: 'Thiếu mã hoặc tên / Missing code or name' }); return; }
    if (!pr.ok) { plan.invalid.push({ line: i + 1, reason: 'Giá không hợp lệ / Invalid price' }); return; }
    if (code in staged) plan.duplicates.push(code); else order.push(code);
    staged[code] = { row: r, price: pr.price };
  });

  order.forEach(function (code) {
    var s = staged[code], r = s.row;
    if (!(code in catIdx)) {
      var active = s.price == null ? false : (isBlank_(r[7]) ? true : isActive_(r[7]));
      plan.creates.push([code, str_(r[1]), str_(r[2]), s.price == null ? '' : s.price,
        isBlank_(r[4]) ? '' : vat_(r[4], 0), str_(r[5]), str_(r[6]), active, str_(r[8]), str_(r[9])]);
      return;
    }
    var idx = catIdx[code], old = catalogRows[idx].slice();
    while (old.length < 10) old.push('');
    var nu = old.slice();
    [1, 2, 5, 6, 8, 9].forEach(function (i) { if (!isBlank_(r[i]) && str_(r[i])) nu[i] = str_(r[i]); });
    if (s.price != null) nu[3] = s.price;
    if (!isBlank_(r[4])) nu[4] = vat_(r[4], 0);
    if (!isBlank_(r[7])) nu[7] = isActive_(r[7]);
    var changed = false;
    for (var i = 1; i < 10; i++) if (importCellKey_(i, old[i]) !== importCellKey_(i, nu[i])) changed = true;
    if (!changed) { plan.unchanged++; return; }
    var from = money_(old[3]), to = money_(nu[3]);
    plan.updates.push({ rowIndex: idx, row: nu, priceFrom: from, priceTo: to });
    if (from > 0 && to !== from && Math.abs(to - from) / from > IMPORT_PRICE_ALERT_PCT) {
      plan.bigChanges.push({ code: code, name: str_(nu[1]), from: from, to: to, pct: (to - from) / from });
    }
  });

  catalogRows.forEach(function (r, i) {
    var c = str_(r[0]);
    if (c && !(c in staged) && catIdx[c] === i) plan.missing.push({ rowIndex: i, code: c });
  });
  plan.bigChanges.sort(function (a, b) { return Math.abs(b.pct) - Math.abs(a.pct); });
  return plan;
}

/** Menu: preview and apply the staging sheet to Catalog. Procurement only. */
function importCatalog() {
  requireUi_();
  var ui = SpreadsheetApp.getUi();
  try { assertProcurement_(); } catch (e) {
    ui.alert('Không có quyền / No access', e.message, ui.ButtonSet.OK);
    return;
  }
  withLock_(function () { runCatalogImport_(ui); });
}

function importPct_(p) { return (p > 0 ? '+' : '') + Math.round(p * 1000) / 10 + '%'; }
function importMoney_(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

function runCatalogImport_(ui) {
  var ss = ss_();
  var user = '';
  try { user = Session.getActiveUser().getEmail(); } catch (e) { /* unknown */ }
  ensureCatalogColumns_();
  var st = ensureSheet_(ss, CATALOG_IMPORT_SHEET);
  if (st.getLastRow() < 2) {
    ui.alert('Nhập danh mục / Import catalog',
      'Sheet "' + CATALOG_IMPORT_SHEET + '" đang trống. Dán các dòng (Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs) ngay dưới dòng tiêu đề rồi chạy lại.\n' +
      'Sheet "' + CATALOG_IMPORT_SHEET + '" is empty. Paste the rows under the header (Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs) and run this again.',
      ui.ButtonSet.OK);
    return;
  }
  var staging = st.getRange(2, 1, st.getLastRow() - 1, 10).getValues();
  var shC = sheet_(SH.CATALOG);
  var catRows = shC.getLastRow() < 2 ? [] : shC.getRange(2, 1, shC.getLastRow() - 1, 10).getValues();
  var plan = planCatalogImport_(staging, catRows);
  var activeMissing = plan.missing.filter(function (m) { return isActive_(catRows[m.rowIndex][7]); });

  var msg = 'Mới / New: ' + plan.creates.length + '\n' +
    'Thay đổi / Changed: ' + plan.updates.length + '\n' +
    'Không đổi / Unchanged: ' + plan.unchanged + '\n' +
    'Không hợp lệ / Invalid: ' + plan.invalid.length + (plan.invalid.length ? ' (dòng / lines ' + plan.invalid.slice(0, 10).map(function (i) { return i.line; }).join(', ') + ')' : '') + '\n' +
    'Mã trùng / Duplicate codes: ' + plan.duplicates.length + '\n' +
    'Có trong danh mục nhưng không có trong file / In catalog but not in file: ' + plan.missing.length;
  if (plan.bigChanges.length) {
    msg += '\n\nGiá đổi mạnh (>' + Math.round(IMPORT_PRICE_ALERT_PCT * 100) + '%) / Large price changes:\n' +
      plan.bigChanges.slice(0, 10).map(function (b) {
        return b.code + ': ' + importMoney_(b.from) + ' → ' + importMoney_(b.to) + ' (' + importPct_(b.pct) + ')';
      }).join('\n');
    if (plan.bigChanges.length > 10) msg += '\n… +' + (plan.bigChanges.length - 10);
  }
  msg += '\n\nOK để áp dụng / OK to apply. Cancel để hủy / Cancel to abort.';
  if (ui.alert('Nhập danh mục / Import catalog', msg, ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;

  var deactivate = false;
  if (activeMissing.length) {
    deactivate = ui.alert('Ẩn mặt hàng không có trong file? / Deactivate missing items?',
      activeMissing.length + ' mặt hàng đang hoạt động không có trong file. Đặt Active = No?\n' +
      activeMissing.length + ' active items are not in the file. Set Active = No?\n\n(Yes: ẩn / deactivate — No: giữ nguyên / keep as is)',
      ui.ButtonSet.YES_NO) === ui.Button.YES;
  }

  // one write for existing rows, one append for new rows
  var out = catRows.map(function (r) { var c = r.slice(); while (c.length < 10) c.push(''); return c; });
  var clean = function (row) { return row.map(function (v) { return typeof v === 'string' ? safe_(v) : v; }); };
  plan.updates.forEach(function (u) { out[u.rowIndex] = clean(u.row); });
  if (deactivate) activeMissing.forEach(function (m) { out[m.rowIndex][7] = false; });
  if (out.length && (plan.updates.length || deactivate)) shC.getRange(2, 1, out.length, 10).setValues(out);
  if (plan.creates.length) shC.getRange(shC.getLastRow() + 1, 1, plan.creates.length, 10).setValues(plan.creates.map(clean));

  var now = new Date();
  var hist = [[now, 'CATALOG', 'Catalog import', safe_(user),
    'new ' + plan.creates.length + ', changed ' + plan.updates.length + ', unchanged ' + plan.unchanged +
    ', invalid ' + plan.invalid.length + ', deactivated ' + (deactivate ? activeMissing.length : 0)]];
  plan.updates.forEach(function (u) {
    if (u.priceFrom !== u.priceTo) hist.push([now, 'CATALOG', 'Price change', safe_(user), safe_(str_(u.row[0]) + ': ' + u.priceFrom + ' → ' + u.priceTo)]);
  });
  var shH = sheet_(SH.HIST);
  shH.getRange(shH.getLastRow() + 1, 1, hist.length, 5).setValues(hist);

  ui.alert('Xong / Done',
    'Mới / New: ' + plan.creates.length + '\nCập nhật / Updated: ' + plan.updates.length +
    '\nĐã ẩn / Deactivated: ' + (deactivate ? activeMissing.length : 0), ui.ButtonSet.OK);
}
