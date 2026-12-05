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

/** Email of the person running the menu. Falls back to the effective user (the clicker, in a container-bound script). */
function currentUserEmail_() {
  var email = '';
  try { email = Session.getActiveUser().getEmail(); } catch (err) { /* scope or account type */ }
  if (!email) { try { email = Session.getEffectiveUser().getEmail(); } catch (err2) { /* unknown */ } }
  return String(email || '');
}

function assertProcurement_() {
  if (!isProcurementUser_(currentUserEmail_())) {
    fail_('Chỉ phòng Mua hàng được nhập danh mục', 'Only Procurement can import the catalog');
  }
}

/* Column order of the staging sheet and of Catalog:
   0 Code, 1 Name, 2 Unit, 3 Price, 4 VAT %, 5 Category, 6 Supplier, 7 Active, 8 Image, 9 Specs */

function isBlank_(v) { return v === '' || v == null; }

/** Price cell -> {ok, price}: price null = blank, 0 or "CALL"; ok=false = unusable (incl. ambiguous separators like "62.5"). */
function parseImportPrice_(v) {
  if (isBlank_(v) || /^\s*(call|liên hệ|lien he)\s*$/i.test(String(v))) return { ok: true, price: null };
  var n;
  if (typeof v === 'number') {
    if (!isFinite(v) || v < 0 || v !== Math.floor(v)) return { ok: false };
    n = v;
  } else {
    var t = String(v).replace(/\s/g, '');
    if (!/^\d+$/.test(t) && !/^\d{1,3}([.,]\d{3})+$/.test(t)) return { ok: false };
    n = Number(t.replace(/[.,]/g, ''));
  }
  return { ok: true, price: n === 0 ? null : n };
}

/** VAT cell -> {ok, vat}: vat null = blank. 8, "8%", 0.08 are fine; text, negatives and > 100 are not. */
function parseImportVat_(v) {
  if (isBlank_(v)) return { ok: true, vat: null };
  var n = typeof v === 'number' ? v : parseFloat(String(v).replace('%', '').replace(',', '.'));
  if (!isFinite(n) || n < 0 || n > 100) return { ok: false };
  return { ok: true, vat: vat_(v, 0) };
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
  var invalidCodes = {};
  var catIdx = {};
  catalogRows.forEach(function (r, i) { var c = str_(r[0]); if (c && !(c in catIdx)) catIdx[c] = i; });

  var staged = {}, order = [];
  stagingRows.forEach(function (r, i) {
    if (r.every(isBlank_)) return;
    var code = str_(r[0]), name = str_(r[1]), pr = parseImportPrice_(r[3]), vr = parseImportVat_(r[4]);
    if (code) invalidCodes[code] = true; // a bad row is not an absent row; cleared below when the row is fine
    if (!code || !name) { plan.invalid.push({ line: i + 1, reason: 'Thiếu mã hoặc tên / Missing code or name' }); return; }
    if (!pr.ok) { plan.invalid.push({ line: i + 1, reason: 'Giá không hợp lệ / Invalid price' }); return; }
    if (!vr.ok) { plan.invalid.push({ line: i + 1, reason: 'VAT không hợp lệ / Invalid VAT' }); return; }
    delete invalidCodes[code];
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
    var changedCols = [];
    for (var i = 1; i < 10; i++) if (importCellKey_(i, old[i]) !== importCellKey_(i, nu[i])) changedCols.push(i);
    if (!changedCols.length) { plan.unchanged++; return; }
    var from = money_(old[3]), to = money_(nu[3]);
    plan.updates.push({ rowIndex: idx, row: nu, changed: changedCols, priceFrom: from, priceTo: to });
    if (from > 0 && to !== from && Math.abs(to - from) / from > IMPORT_PRICE_ALERT_PCT) {
      plan.bigChanges.push({ code: code, name: str_(nu[1]), from: from, to: to, pct: (to - from) / from });
    }
  });

  catalogRows.forEach(function (r, i) {
    var c = str_(r[0]);
    if (c && !(c in staged) && !invalidCodes[c] && catIdx[c] === i) plan.missing.push({ rowIndex: i, code: c });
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

/** Write single cells, grouped into one setValues per column run, so untouched cells are never rewritten. */
function writeCatalogCells_(sh, cells) {
  var byCol = {};
  cells.forEach(function (c) { (byCol[c.col] = byCol[c.col] || []).push(c); });
  Object.keys(byCol).forEach(function (col) {
    var list = byCol[col].sort(function (a, b) { return a.row - b.row; });
    var i = 0;
    while (i < list.length) {
      var j = i;
      while (j + 1 < list.length && list[j + 1].row === list[j].row + 1) j++;
      var vals = [];
      for (var k = i; k <= j; k++) vals.push([typeof list[k].value === 'string' ? safe_(list[k].value) : list[k].value]);
      sh.getRange(list[i].row, Number(col), vals.length, 1).setValues(vals);
      i = j + 1;
    }
  });
}

function ensureRows_(sh, needLastRow) {
  var max = sh.getMaxRows();
  if (needLastRow > max) sh.insertRowsAfter(max, needLastRow - max);
}

function readImportInputs_() {
  var st = sheet_(CATALOG_IMPORT_SHEET);
  var staging = st.getLastRow() < 2 ? [] : st.getRange(2, 1, st.getLastRow() - 1, 10).getValues();
  var shC = sheet_(SH.CATALOG);
  var catRows = shC.getLastRow() < 2 ? [] : shC.getRange(2, 1, shC.getLastRow() - 1, 10).getValues();
  var plan = planCatalogImport_(staging, catRows);
  var activeMissing = plan.missing.filter(function (m) { return isActive_(catRows[m.rowIndex][7]); });
  return { plan: plan, catRows: catRows, activeMissing: activeMissing };
}

function runCatalogImport_(ui) {
  var user = currentUserEmail_();
  ensureCatalogColumns_();
  var st = ensureSheet_(ss_(), CATALOG_IMPORT_SHEET);
  if (st.getLastRow() < 2) {
    ui.alert('Nhập danh mục / Import catalog',
      'Sheet "' + CATALOG_IMPORT_SHEET + '" đang trống. Dán các dòng (Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs) ngay dưới dòng tiêu đề rồi chạy lại.\n' +
      'Sheet "' + CATALOG_IMPORT_SHEET + '" is empty. Paste the rows under the header (Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs) and run this again.',
      ui.ButtonSet.OK);
    return;
  }
  // Dialogs run without the lock (they can stay open for minutes); the lock is only taken to write.
  var snap = readImportInputs_();
  var plan = snap.plan, activeMissing = snap.activeMissing;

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

  var applied = withLock_(function () {
    var cur = readImportInputs_();
    if (JSON.stringify(cur.plan) !== JSON.stringify(plan)) return false; // sheets edited while the dialogs were open
    applyCatalogImport_(cur, deactivate, user);
    return true;
  });
  if (!applied) {
    ui.alert('Dữ liệu đã thay đổi / Data changed',
      'Catalog hoặc Catalog Import đã thay đổi trong lúc xem trước; chưa ghi gì. Hãy chạy lại.\n' +
      'Catalog or Catalog Import changed while the preview was open; nothing was written. Run the import again.', ui.ButtonSet.OK);
    return;
  }
  ui.alert('Xong / Done',
    'Mới / New: ' + plan.creates.length + '\nCập nhật / Updated: ' + plan.updates.length +
    '\nĐã ẩn / Deactivated: ' + (deactivate ? activeMissing.length : 0), ui.ButtonSet.OK);
}

function applyCatalogImport_(cur, deactivate, user) {
  var plan = cur.plan, shC = sheet_(SH.CATALOG), shH = sheet_(SH.HIST);
  var deact = deactivate ? cur.activeMissing : [];
  var now = new Date();
  var hist = [[now, 'CATALOG', 'Catalog import', safe_(user),
    'new ' + plan.creates.length + ', changed ' + plan.updates.length + ', unchanged ' + plan.unchanged +
    ', invalid ' + plan.invalid.length + ', deactivated ' + deact.length]];
  plan.updates.forEach(function (u) {
    if (u.priceFrom !== u.priceTo) hist.push([now, 'CATALOG', 'Price change', safe_(user), safe_(str_(u.row[0]) + ': ' + u.priceFrom + ' → ' + u.priceTo)]);
  });
  deact.forEach(function (m) { hist.push([now, 'CATALOG', 'Deactivated', safe_(user), safe_(m.code)]); });

  // make room first, so a full grid cannot cause a half-applied import
  ensureRows_(shC, shC.getLastRow() + plan.creates.length);
  ensureRows_(shH, shH.getLastRow() + hist.length);

  var cells = [];
  plan.updates.forEach(function (u) {
    u.changed.forEach(function (c) { cells.push({ row: u.rowIndex + 2, col: c + 1, value: u.row[c] }); });
  });
  deact.forEach(function (m) { cells.push({ row: m.rowIndex + 2, col: 8, value: false }); });
  writeCatalogCells_(shC, cells);
  if (plan.creates.length) {
    var rows = plan.creates.map(function (r) { return r.map(function (v) { return typeof v === 'string' ? safe_(v) : v; }); });
    shC.getRange(shC.getLastRow() + 1, 1, rows.length, 10).setValues(rows);
  }
  shH.getRange(shH.getLastRow() + 1, 1, hist.length, 5).setValues(hist);
}
