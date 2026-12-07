/**
 * Procurement-side tools: status-change trigger, consolidated order sheet,
 * batch status updates, daily digest, archive.
 */

/* ---------------- status change by Procurement (installable onEdit) ---------------- */

function onRequestsEdit(e) {
  if (!e || !e.range || typeof e.range.getSheet !== 'function') return;
  var sh = e.range.getSheet();
  if (sh.getName() !== SH.REQ) return;
  var statusCol = RI['Status'] + 1;
  var c1 = e.range.getColumn(), c2 = c1 + e.range.getNumColumns() - 1;
  if (statusCol < c1 || statusCol > c2) return;
  var startRow = Math.max(2, e.range.getRow());
  var endRow = e.range.getRow() + e.range.getNumRows() - 1;
  if (endRow < startRow) return;
  var n = endRow - startRow + 1;
  if (n === 1 && e.oldValue !== undefined && String(e.oldValue) === String(e.value)) return;

  var data = sh.getRange(startRow, 1, n, HEADERS[SH.REQ].length).getValues();
  var editor = '';
  try { editor = e.user && e.user.getEmail ? e.user.getEmail() : ''; } catch (x) { editor = ''; }
  editor = editor || 'Procurement';
  var notify = String(setting_('NOTIFY_STATUSES', '')).split(',').map(function (s) { return s.trim(); });
  var now = new Date();
  var toNotify = [];
  data.forEach(function (row, i) {
    var r = reqRowToObj_(row);
    if (!r.id || ALL_STATUSES.indexOf(r.status) < 0) return;
    sh.getRange(startRow + i, RI['Updated At'] + 1).setValue(now);
    if (r.status !== ST.PENDING && r.approvalToken) sh.getRange(startRow + i, RI['Approval Token'] + 1).setValue('');
    logHistory_(r.id, 'Status → ' + r.status, editor, n === 1 && e.oldValue ? 'from ' + e.oldValue : '');
    if (notify.indexOf(r.status) >= 0) toNotify.push(r);
  });
  if (toNotify.length === 1) notifyStatus_(toNotify[0], toNotify[0].status);
  else if (toNotify.length > 1) {
    var byStatus = {};
    toNotify.forEach(function (r) { (byStatus[r.status] = byStatus[r.status] || []).push(r); });
    Object.keys(byStatus).forEach(function (s) { notifyBatchStatus_(byStatus[s], s); });
  }
}

/* ---------------- consolidated order sheet ---------------- */

function gatherBatch_(cutoff) {
  var shR = sheet_(SH.REQ), shI = sheet_(SH.ITEMS);
  var reqRows = shR.getLastRow() > 1 ? shR.getRange(2, 1, shR.getLastRow() - 1, HEADERS[SH.REQ].length).getValues() : [];
  var picked = {}, reqs = [], total = 0;
  reqRows.forEach(function (row, i) {
    var r = reqRowToObj_(row);
    if (r.id && r.status === ST.NEW && !r.consolidatedIn && r.createdAt instanceof Date && r.createdAt <= cutoff) {
      r.rowNum = i + 2;
      picked[r.id] = true;
      reqs.push(r);
      total += r.total;
    }
  });
  var itemRows = shI.getLastRow() > 1 ? shI.getRange(2, 1, shI.getLastRow() - 1, HEADERS[SH.ITEMS].length).getValues() : [];
  var items = [];
  itemRows.forEach(function (row) {
    if (picked[String(row[II['Request ID']])]) {
      var it = itemRowToObj_(row);
      it.requestId = String(row[II['Request ID']]);
      items.push(it);
    }
  });
  return { reqs: reqs, items: items, total: total };
}

function createConsolidatedSheet() {
  requireUi_();
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt('Tổng hợp đơn hàng / Consolidate orders',
    'Lấy các yêu cầu trạng thái "New" được tạo đến hết ngày (dd/mm/yyyy). Để trống = đến hiện tại.\n' +
    'Include "New" requests created up to and including (dd/mm/yyyy). Leave blank = up to now.', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var txt = resp.getResponseText().trim();
  var cutoff = new Date();
  if (txt) {
    var d = parseVNDate_(txt);
    if (!d) { ui.alert('Ngày không hợp lệ / Invalid date: ' + txt); return; }
    cutoff = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
  }
  var preview = gatherBatch_(cutoff);
  if (!preview.reqs.length) { ui.alert('Không có yêu cầu "New" nào chưa tổng hợp / No unconsolidated "New" requests.'); return; }

  var choice = ui.alert('Tổng hợp đơn hàng / Consolidate orders',
    'Tìm thấy ' + preview.reqs.length + ' yêu cầu, ' + preview.items.length + ' dòng, tổng ' + fmtMoney_(preview.total) + ' đ.\n' +
    'Found ' + preview.reqs.length + ' requests, ' + preview.items.length + ' lines, total ' + fmtMoney_(preview.total) + ' VND.\n\n' +
    'YES = Tạo bảng và chuyển các yêu cầu sang "Processing" (người yêu cầu không sửa được nữa)\n' +
    '         Create the sheet and set requests to "Processing" (requesters can no longer edit)\n' +
    'NO  = Chỉ xem trước, không đổi trạng thái / Preview only, no status change', ui.ButtonSet.YES_NO_CANCEL);
  if (choice === ui.Button.CANCEL || choice === ui.Button.CLOSE) return;
  var lockIt = choice === ui.Button.YES;
  var label = Utilities.formatDate(cutoff, TZ, 'dd-MM-yyyy');

  var result = withLock_(function () {
    var batch = gatherBatch_(cutoff); // re-read under lock: requesters may have edited meanwhile
    if (!batch.reqs.length) return null;
    var name = uniqueSheetName_((lockIt ? 'PO ' : 'Preview ') + label);
    buildConsolidatedSheet_(name, label, batch);
    if (lockIt) {
      var shR = sheet_(SH.REQ);
      var now = new Date();
      var last = shR.getLastRow();
      var colSt = RI['Status'] + 1, colCons = RI['Consolidated In'] + 1, colUpd = RI['Updated At'] + 1;
      var block = shR.getRange(2, colSt, last - 1, colCons - colSt + 1).getValues();
      var upd = shR.getRange(2, colUpd, last - 1, 1).getValues();
      var hist = [];
      batch.reqs.forEach(function (r) {
        var i = r.rowNum - 2;
        block[i][0] = ST.PROCESSING;
        block[i][colCons - colSt] = name;
        upd[i][0] = now;
        hist.push([now, r.id, 'Status → ' + ST.PROCESSING, 'Procurement', 'Consolidated in ' + name]);
      });
      shR.getRange(2, colSt, last - 1, colCons - colSt + 1).setValues(block);
      shR.getRange(2, colUpd, last - 1, 1).setValues(upd);
      appendHistoryRows_(hist);
    }
    return { name: name, count: batch.reqs.length };
  });
  if (!result) { ui.alert('Không còn yêu cầu phù hợp / No matching requests left.'); return; }
  ss_().getSheetByName(result.name).activate();
  ui.alert('Đã tạo "' + result.name + '" với ' + result.count + ' yêu cầu.\nCreated "' + result.name + '" with ' + result.count + ' requests.' +
    (lockIt ? '\n\nKhi đã đặt hàng: menu → Đánh dấu lô đã đặt hàng.\nWhen ordered: menu → Mark batch Ordered.' : ''));
}

function appendHistoryRows_(rows) {
  if (!rows.length) return;
  var sh = sheet_(SH.HIST);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 5).setValues(rows);
}

function uniqueSheetName_(base) {
  var ss = ss_(), name = base, k = 2;
  while (ss.getSheetByName(name)) name = base + ' (' + (k++) + ')';
  return name;
}

function buildConsolidatedSheet_(name, label, batch) {
  var ss = ss_();
  var sh = ss.insertSheet(name, ss.getSheets().length);
  var W = 11;
  var blank = function () { var a = []; for (var i = 0; i < W; i++) a.push(''); return a; };
  var values = [];
  var fmt = { headers: [], subtotals: [], grand: [], titles: [], tables: [] };

  // ---- Part 1: by department (same layout as the manual sheet) ----
  var t1 = blank();
  t1[1] = 'TỔNG HỢP ĐƠN HÀNG / CONSOLIDATED ORDER — ' + label;
  values.push(t1); fmt.titles.push(values.length);
  values.push(['STT / No', 'Mặt hàng / Items', 'ĐVT / Unit', 'SL / Qty', 'Đơn giá / Unit price', 'Thành tiền / Amount',
    'VAT (%)', 'Tổng có VAT / Total with VAT', 'Bộ phận / Department', 'Mã YC / Request ID', 'Ghi chú / Note']);
  fmt.headers.push(values.length);
  var tableStart = values.length;

  var deptOrder = activeDepartments_().map(function (d) { return d.name; });
  var groups = {};
  batch.items.forEach(function (it) {
    if (!groups[it.dept]) { groups[it.dept] = { keys: [], map: {} }; if (deptOrder.indexOf(it.dept) < 0) deptOrder.push(it.dept); }
    var g = groups[it.dept];
    var key = [it.code, it.name, it.unit, it.price, it.vat].join('|');
    if (!g.map[key]) { g.map[key] = { name: it.name, unit: it.unit, price: it.price, vat: it.vat, supplier: it.supplier, code: it.code, qty: 0, ids: [], notes: [] }; g.keys.push(key); }
    var l = g.map[key];
    l.qty = Math.round((l.qty + it.qty) * 1000) / 1000;
    if (l.ids.indexOf(it.requestId) < 0) l.ids.push(it.requestId);
    if (it.note) l.notes.push(it.note);
  });

  var grandA = 0, grandT = 0;
  deptOrder.forEach(function (d) {
    var g = groups[d];
    if (!g) return;
    var sumA = 0, sumT = 0, no = 1;
    g.keys.forEach(function (k) {
      var l = g.map[k];
      var amount = Math.round(l.price * l.qty);
      var tv = Math.round(amount * (1 + l.vat));
      sumA += amount; sumT += tv;
      values.push([no++, l.name, l.unit, l.qty, l.price, amount, l.vat, tv, d, l.ids.join(', '), l.notes.join('; ')]);
    });
    var s = blank();
    s[1] = 'Cộng / Subtotal'; s[5] = sumA; s[7] = sumT; s[8] = d;
    values.push(s); fmt.subtotals.push(values.length);
    grandA += sumA; grandT += sumT;
  });
  var gr = blank();
  gr[1] = 'TỔNG CỘNG / GRAND TOTAL'; gr[5] = grandA; gr[7] = grandT;
  values.push(gr); fmt.grand.push(values.length);
  fmt.tables.push([tableStart, values.length]);

  // ---- Part 2: by item & supplier (for placing orders) ----
  values.push(blank()); values.push(blank());
  var t2 = blank();
  t2[1] = 'TỔNG HỢP THEO MẶT HÀNG & NHÀ CUNG CẤP / SUMMARY BY ITEM & SUPPLIER';
  values.push(t2); fmt.titles.push(values.length);
  values.push(['STT / No', 'Mặt hàng / Items', 'ĐVT / Unit', 'Tổng SL / Total qty', 'Đơn giá / Unit price', 'Thành tiền / Amount',
    'VAT (%)', 'Tổng có VAT / Total with VAT', 'Nhà cung cấp / Supplier', 'Số bộ phận / Depts', 'Mã hàng / Code']);
  fmt.headers.push(values.length);
  var table2Start = values.length;
  var agg = {}, aggKeys = [];
  batch.items.forEach(function (it) {
    var key = [it.code, it.name, it.unit, it.price, it.vat].join('|');
    if (!agg[key]) { agg[key] = { name: it.name, unit: it.unit, price: it.price, vat: it.vat, supplier: it.supplier || '(Chưa có / None)', code: it.code, qty: 0, depts: [] }; aggKeys.push(key); }
    agg[key].qty = Math.round((agg[key].qty + it.qty) * 1000) / 1000;
    if (agg[key].depts.indexOf(it.dept) < 0) agg[key].depts.push(it.dept);
  });
  var bySup = {}, supOrder = [];
  aggKeys.forEach(function (k) {
    var a = agg[k];
    if (!bySup[a.supplier]) { bySup[a.supplier] = []; supOrder.push(a.supplier); }
    bySup[a.supplier].push(a);
  });
  supOrder.sort();
  supOrder.forEach(function (sup) {
    var list = bySup[sup].sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    var sumA = 0, sumT = 0, no = 1;
    list.forEach(function (a) {
      var amount = Math.round(a.price * a.qty);
      var tv = Math.round(amount * (1 + a.vat));
      sumA += amount; sumT += tv;
      values.push([no++, a.name, a.unit, a.qty, a.price, amount, a.vat, tv, sup, a.depts.length, a.code]);
    });
    var s = blank();
    s[1] = 'Cộng NCC / Supplier subtotal'; s[5] = sumA; s[7] = sumT; s[8] = sup;
    values.push(s); fmt.subtotals.push(values.length);
  });
  fmt.tables.push([table2Start, values.length]);

  // ---- write + format ----
  sh.getRange(1, 1, values.length, W).setValues(values.map(function (r) { return r.map(function (v) { return safe_(v); }); }));
  sh.getRange(1, 1, values.length, W).setFontFamily('Times New Roman').setFontSize(11).setVerticalAlignment('middle');
  fmt.titles.forEach(function (r) { sh.getRange(r, 1, 1, W).setFontWeight('bold').setFontSize(13); });
  fmt.headers.forEach(function (r) {
    sh.getRange(r, 1, 1, W).setBackground('#ff0000').setFontColor('#000000').setFontWeight('bold')
      .setHorizontalAlignment('center').setWrap(true);
  });
  fmt.subtotals.forEach(function (r) { sh.getRange(r, 1, 1, W).setBackground('#92d050').setFontWeight('bold'); });
  fmt.grand.forEach(function (r) { sh.getRange(r, 1, 1, W).setBackground('#ffd966').setFontWeight('bold'); });
  fmt.tables.forEach(function (t) {
    var rows = t[1] - t[0] + 1;
    sh.getRange(t[0], 1, rows, W).setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(t[0] + 1, 5, rows - 1, 2).setNumberFormat('#,##0');
    sh.getRange(t[0] + 1, 7, rows - 1, 1).setNumberFormat('0%').setHorizontalAlignment('center');
    sh.getRange(t[0] + 1, 8, rows - 1, 1).setNumberFormat('#,##0');
    sh.getRange(t[0] + 1, 1, rows - 1, 1).setHorizontalAlignment('center');
    sh.getRange(t[0] + 1, 3, rows - 1, 2).setHorizontalAlignment('center');
  });
  var widths = [55, 320, 70, 70, 110, 120, 70, 140, 170, 140, 200];
  widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.setFrozenRows(2);
  return sh;
}

/* ---------------- batch status ---------------- */

function markBatchOrdered() { markBatch_(ST.ORDERED, [ST.PROCESSING]); }
function markBatchDelivered() { markBatch_(ST.DELIVERED, [ST.PROCESSING, ST.ORDERED]); }

function markBatch_(newStatus, fromStatuses) {
  requireUi_();
  var ui = SpreadsheetApp.getUi();
  var active = SpreadsheetApp.getActiveSheet().getName();
  var def = /^PO /.test(active) ? active : '';
  var resp = ui.prompt('Cập nhật lô / Update batch → ' + newStatus,
    'Nhập tên sheet tổng hợp (vd: PO 01-11-2026).' + (def ? ' Để trống = "' + def + '".' : '') + '\n' +
    'Enter the consolidated sheet name (e.g. PO 01-11-2026).' + (def ? ' Blank = "' + def + '".' : ''), ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var name = resp.getResponseText().trim() || def;
  if (!name) return;

  var matches = function () {
    var shR = sheet_(SH.REQ);
    if (shR.getLastRow() < 2) return [];
    return shR.getRange(2, 1, shR.getLastRow() - 1, HEADERS[SH.REQ].length).getValues()
      .map(function (row, i) { var r = reqRowToObj_(row); r.rowNum = i + 2; return r; })
      .filter(function (r) { return r.consolidatedIn === name && fromStatuses.indexOf(r.status) >= 0; });
  };
  var found = matches();
  if (!found.length) { ui.alert('Không có yêu cầu nào trong lô "' + name + '" ở trạng thái ' + fromStatuses.join('/') + '.\nNo requests in batch "' + name + '" with status ' + fromStatuses.join('/') + '.'); return; }
  if (ui.alert('Xác nhận / Confirm', 'Chuyển ' + found.length + ' yêu cầu sang "' + newStatus + '"?\nSet ' + found.length + ' requests to "' + newStatus + '"?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  var changed = withLock_(function () {
    var list = matches();
    if (!list.length) return [];
    var shR = sheet_(SH.REQ);
    var last = shR.getLastRow();
    var st = shR.getRange(2, RI['Status'] + 1, last - 1, 1).getValues();
    var upd = shR.getRange(2, RI['Updated At'] + 1, last - 1, 1).getValues();
    var now = new Date(), hist = [];
    list.forEach(function (r) {
      st[r.rowNum - 2][0] = newStatus;
      upd[r.rowNum - 2][0] = now;
      hist.push([now, r.id, 'Status → ' + newStatus, 'Procurement', 'Batch ' + name]);
      r.status = newStatus;
    });
    shR.getRange(2, RI['Status'] + 1, last - 1, 1).setValues(st);
    shR.getRange(2, RI['Updated At'] + 1, last - 1, 1).setValues(upd);
    appendHistoryRows_(hist);
    return list;
  });
  var mail = { sent: 0, queued: 0 };
  var notify = String(setting_('NOTIFY_STATUSES', '')).split(',').map(function (s) { return s.trim(); });
  if (changed.length && notify.indexOf(newStatus) >= 0) mail = notifyBatchStatus_(changed, newStatus);
  ui.alert('Đã cập nhật ' + changed.length + ' yêu cầu. Email: gửi ' + mail.sent + ', chờ gửi ' + mail.queued + '.\n' +
    'Updated ' + changed.length + ' requests. Emails: sent ' + mail.sent + ', queued ' + mail.queued + '.');
}

/* ---------------- daily digest ---------------- */

function dailyDigest(e) {
  var fromMenu = !isTrigger_(e) && hasUi_();
  if (!isTrigger_(e) && !fromMenu) throw new Error('Not allowed');
  var to = normalizeEmails_(setting_('PROCUREMENT_EMAILS', ''));
  if (!to) { if (fromMenu) SpreadsheetApp.getUi().alert('Chưa nhập PROCUREMENT_EMAILS trong Settings / PROCUREMENT_EMAILS is empty in Settings.'); return; }
  var shR = sheet_(SH.REQ);
  var rows = shR.getLastRow() > 1 ? shR.getRange(2, 1, shR.getLastRow() - 1, HEADERS[SH.REQ].length).getValues() : [];
  var now = new Date();
  var dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
  var twoDaysAgo = new Date(now.getTime() - 48 * 3600 * 1000);
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var sec = { fresh: [], waiting: [], cancel: [], overdue: [] };
  rows.forEach(function (row) {
    var r = reqRowToObj_(row);
    if (!r.id) return;
    if (r.createdAt instanceof Date && r.createdAt >= dayAgo && (r.status === ST.NEW || r.status === ST.PENDING)) sec.fresh.push(r);
    if (r.status === ST.PENDING && r.createdAt instanceof Date && r.createdAt < twoDaysAgo) sec.waiting.push(r);
    if (r.status === ST.CANCEL_REQ) sec.cancel.push(r);
    if (r.neededBy instanceof Date && r.neededBy < today && [ST.NEW, ST.PROCESSING, ST.ORDERED].indexOf(r.status) >= 0) sec.overdue.push(r);
  });
  var msgs = [];
  var shH = sheet_(SH.HIST);
  if (shH.getLastRow() > 1) {
    var start = Math.max(2, shH.getLastRow() - 2000);
    shH.getRange(start, 1, shH.getLastRow() - start + 1, 5).getValues().forEach(function (h) {
      if (h[2] === 'Message' && h[0] instanceof Date && h[0] >= dayAgo) msgs.push(h);
    });
  }
  var newCount = rows.filter(function (row) { return row[RI['Status']] === ST.NEW && !row[RI['Consolidated In']]; }).length;
  if (!sec.fresh.length && !sec.waiting.length && !sec.cancel.length && !sec.overdue.length && !msgs.length) {
    if (fromMenu) SpreadsheetApp.getUi().alert('Không có gì mới / Nothing to report.');
    return;
  }
  var table = function (list) {
    if (!list.length) return '<p style="color:#7b8794">—</p>';
    return '<table style="border-collapse:collapse;width:100%;margin-bottom:12px">' + list.map(function (r) {
      return '<tr><td style="padding:5px 8px;border:1px solid #d9e2ec"><b>' + esc_(r.id) + '</b></td><td style="padding:5px 8px;border:1px solid #d9e2ec">' + esc_(r.department) +
        '</td><td style="padding:5px 8px;border:1px solid #d9e2ec">' + esc_(r.requesterName) + '</td><td style="padding:5px 8px;border:1px solid #d9e2ec;text-align:right">' + fmtMoney_(r.total) +
        ' đ</td><td style="padding:5px 8px;border:1px solid #d9e2ec">' + esc_(fmtDate_(r.neededBy, 'dd/MM')) + (r.urgent ? ' <b style="color:#c62828">GẤP</b>' : '') +
        '</td><td style="padding:5px 8px;border:1px solid #d9e2ec">' + esc_(ST_VI[r.status] || r.status) + '</td></tr>';
    }).join('') + '</table>';
  };
  var h = function (vi, en, n) { return '<h3 style="margin:18px 0 6px">' + vi + ' / ' + en + ' (' + n + ')</h3>'; };
  var body = '<p>Yêu cầu "New" chưa tổng hợp / Unconsolidated "New" requests: <b>' + newCount + '</b></p>' +
    h('Yêu cầu mới 24h qua', 'New in the last 24h', sec.fresh.length) + table(sec.fresh) +
    h('Yêu cầu hủy cần xử lý', 'Cancellation requests', sec.cancel.length) + table(sec.cancel) +
    h('Quá ngày cần hàng', 'Past needed-by date', sec.overdue.length) + table(sec.overdue) +
    h('Chờ duyệt quá 2 ngày', 'Waiting for approval > 2 days', sec.waiting.length) + table(sec.waiting) +
    h('Tin nhắn 24h qua', 'Messages in the last 24h', msgs.length) +
    (msgs.length ? msgs.map(function (m) { return '<p><b>' + esc_(m[1]) + '</b> — ' + esc_(m[3]) + ': ' + esc_(m[4]) + '</p>'; }).join('') : '<p style="color:#7b8794">—</p>');
  sendMail_(to, 'Báo cáo mua hàng ' + Utilities.formatDate(now, TZ, 'dd/MM') + ' / Procurement digest', emailLayout_('Báo cáo hằng ngày / Daily digest', body));
  if (fromMenu) SpreadsheetApp.getUi().alert('Đã gửi báo cáo / Digest sent (or queued).');
}

/* ---------------- archive ---------------- */

function archiveClosedRequests() {
  requireUi_();
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt('Lưu trữ / Archive',
    'Chuyển yêu cầu Delivered / Cancelled / Rejected cũ hơn bao nhiêu ngày? (mặc định 90)\nMove Delivered / Cancelled / Rejected requests older than how many days? (default 90)', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var days = parseInt(resp.getResponseText(), 10);
  if (!(days >= 0)) days = 90;
  var cutoff = new Date(Date.now() - days * 24 * 3600 * 1000);
  var moved = withLock_(function () {
    var ss = ss_();
    var shR = sheet_(SH.REQ), shI = sheet_(SH.ITEMS);
    var aR = ss.getSheetByName(SH.AREQ) || ensureSheet_(ss, SH.AREQ);
    var aI = ss.getSheetByName(SH.AITEMS) || ensureSheet_(ss, SH.AITEMS);
    var cR = HEADERS[SH.REQ].length, cI = HEADERS[SH.ITEMS].length;
    var reqRows = shR.getLastRow() > 1 ? shR.getRange(2, 1, shR.getLastRow() - 1, cR).getValues() : [];
    var keep = [], move = [], ids = {};
    reqRows.forEach(function (row) {
      var st = row[RI['Status']], upd = row[RI['Updated At']];
      if (FINAL_ST.indexOf(st) >= 0 && upd instanceof Date && upd <= cutoff) { move.push(row); ids[row[RI['Request ID']]] = true; } else keep.push(row);
    });
    if (!move.length) return 0;
    var itemRows = shI.getLastRow() > 1 ? shI.getRange(2, 1, shI.getLastRow() - 1, cI).getValues() : [];
    var keepI = [], moveI = [];
    itemRows.forEach(function (row) { (ids[row[II['Request ID']]] ? moveI : keepI).push(row); });
    var sanit = function (rows) { return rows.map(function (r) { return r.map(function (v) { return safe_(v); }); }); };
    aR.getRange(aR.getLastRow() + 1, 1, move.length, cR).setValues(sanit(move));
    if (moveI.length) aI.getRange(aI.getLastRow() + 1, 1, moveI.length, cI).setValues(sanit(moveI));
    shR.getRange(2, 1, reqRows.length, cR).clearContent();
    if (keep.length) shR.getRange(2, 1, keep.length, cR).setValues(sanit(keep));
    if (itemRows.length) shI.getRange(2, 1, itemRows.length, cI).clearContent();
    if (keepI.length) shI.getRange(2, 1, keepI.length, cI).setValues(sanit(keepI));
    return move.length;
  });
  ui.alert('Đã lưu trữ ' + moved + ' yêu cầu / Archived ' + moved + ' requests.');
}
