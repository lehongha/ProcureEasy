/**
 * Web app entry point + functions called from the request portal (google.script.run).
 * Every public function here is reachable by anyone with the web app link,
 * so each one validates its input and checks the request's secret token.
 */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var boot = {
    view: str_(p.view, 20) || (p.id ? 'request' : 'new'),
    id: str_(p.id, 40),
    token: str_(p.t, 80),
    approvalToken: str_(p.a, 80),
    baseUrl: webAppUrl_(),
    brand: { name: 'ProcureEasy', company: '', logo: { type: 'text', text: '🛒' } }
  };
  try { boot.brand = brand_(); } catch (err) { /* before Setup: keep defaults */ }
  var t = HtmlService.createTemplateFromFile('Index');
  t.boot = JSON.stringify(boot).replace(/</g, '\\u003c');
  return t.evaluate()
    .setTitle(boot.brand.name)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  if (['Css', 'App'].indexOf(name) < 0) return '';
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Data the portal needs on load. */
function getBootData() {
  return {
    company: str_(setting_('COMPANY_NAME', '')),
    brand: brand_(),
    threshold: threshold_(),
    defaultVat: defaultVat_(),
    departments: activeDepartments_().map(function (d) { return d.name; }),
    catalog: activeCatalog_().map(function (c) {
      return { code: c.code, name: c.name, unit: c.unit, price: c.price, vat: c.vat, category: c.category, image: c.image, specs: c.specs };
    })
  };
}

/* ---------------- validation ---------------- */

function validatePayload_(p) {
  if (!p || typeof p !== 'object') fail_('Dữ liệu không hợp lệ', 'Invalid data');
  var depts = activeDepartments_().map(function (d) { return d.name; });
  var department = str_(p.department, 100);
  if (depts.indexOf(department) < 0) fail_('Vui lòng chọn bộ phận', 'Please choose a department');
  var requesterName = str_(p.requesterName, 100);
  if (!requesterName) fail_('Vui lòng nhập tên người yêu cầu', 'Please enter the requester name');
  var requesterEmail = str_(p.requesterEmail, 150).toLowerCase();
  if (!isEmail_(requesterEmail)) fail_('Email không hợp lệ', 'Invalid email');
  var neededBy = parseISODate_(p.neededBy);
  if (!neededBy) fail_('Vui lòng chọn ngày cần hàng', 'Please choose the needed-by date');
  var note = str_(p.note, 1000);

  if (!Array.isArray(p.items) || !p.items.length) fail_('Cần ít nhất 1 mặt hàng', 'At least one item is required');
  if (p.items.length > MAX_LINES) fail_('Tối đa ' + MAX_LINES + ' dòng', 'Maximum ' + MAX_LINES + ' lines');

  var cat = {};
  activeCatalog_().forEach(function (c) { cat[c.code] = c; });
  var dv = defaultVat_();

  var lines = p.items.map(function (it, i) {
    it = it || {};
    var n = i + 1;
    var qty = Number(it.qty);
    if (!(qty > 0) || qty > 1000000) fail_('Dòng ' + n + ': số lượng không hợp lệ', 'Line ' + n + ': invalid quantity');
    qty = Math.round(qty * 1000) / 1000;
    var lineNote = str_(it.note, 300);
    var code = str_(it.code, 40);
    var line;
    if (code && cat[code]) {
      var c = cat[code];
      line = { code: c.code, name: c.name, unit: c.unit, price: c.price, vat: c.vat, supplier: c.supplier, custom: false };
    } else {
      var name = str_(it.name, 200);
      var unit = str_(it.unit, 30);
      var price = Number(it.price);
      if (!name) fail_('Dòng ' + n + ': thiếu tên mặt hàng', 'Line ' + n + ': item name missing');
      if (!unit) fail_('Dòng ' + n + ': thiếu đơn vị tính', 'Line ' + n + ': unit missing');
      if (!(price >= 0) || price > 1e11) fail_('Dòng ' + n + ': đơn giá không hợp lệ', 'Line ' + n + ': invalid unit price');
      line = { code: '', name: name, unit: unit, price: Math.round(price), vat: dv, supplier: '', custom: true };
    }
    line.qty = qty;
    line.note = lineNote;
    line.amount = Math.round(line.price * qty);
    line.totalVat = Math.round(line.amount * (1 + line.vat));
    return line;
  });

  var subtotal = 0, total = 0;
  lines.forEach(function (l) { subtotal += l.amount; total += l.totalVat; });

  return {
    department: department, requesterName: requesterName, requesterEmail: requesterEmail,
    neededBy: neededBy, urgent: p.urgent === true, note: note, lines: lines,
    subtotal: subtotal, total: total, vatAmount: total - subtotal,
    reorderOf: str_(p.reorderOf, 40)
  };
}

/* ---------------- items sheet ---------------- */

function itemRows_(id, dept, lines) {
  return lines.map(function (l, i) {
    var r = new Array(HEADERS[SH.ITEMS].length);
    r[II['Request ID']] = id;
    r[II['Line']] = i + 1;
    r[II['Item Code']] = l.code;
    r[II['Item Name']] = safe_(l.name);
    r[II['Unit']] = safe_(l.unit);
    r[II['Qty']] = l.qty;
    r[II['Unit Price']] = l.price;
    r[II['Amount']] = l.amount;
    r[II['VAT %']] = l.vat;
    r[II['Total With VAT']] = l.totalVat;
    r[II['Department']] = dept;
    r[II['Custom Item']] = l.custom;
    r[II['Line Note']] = safe_(l.note);
    r[II['Supplier']] = safe_(l.supplier || '');
    return r;
  });
}

function appendItems_(id, dept, lines) {
  var sh = sheet_(SH.ITEMS);
  var rows = itemRows_(id, dept, lines);
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function deleteRowNums_(sh, nums) {
  nums.sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < nums.length) {
    var end = nums[i], start = end, j = i + 1;
    while (j < nums.length && nums[j] === start - 1) { start = nums[j]; j++; }
    sh.deleteRows(start, end - start + 1);
    i = j;
  }
}

function replaceItems_(id, dept, lines) {
  var sh = sheet_(SH.ITEMS);
  deleteRowNums_(sh, findRowNums_(sh, id));
  appendItems_(id, dept, lines);
}

function nextRequestId_() {
  var props = PropertiesService.getScriptProperties();
  var ym = Utilities.formatDate(new Date(), TZ, 'yyMM');
  var key = 'SEQ_' + ym;
  var n = Number(props.getProperty(key) || 0) + 1;
  props.setProperty(key, String(n));
  return 'PR' + ym + '-' + (n < 10000 ? ('000' + n).slice(-4) : String(n));
}

/* ---------------- view model ---------------- */

function viewModel_(rec, includeHistory) {
  var r = reqRowToObj_(rec.row);
  var st = r.status;
  var items = getItems_(r.id, rec.archived);
  return {
    id: r.id,
    createdAt: fmtDate_(r.createdAt, 'dd/MM/yyyy HH:mm'),
    updatedAt: fmtDate_(r.updatedAt, 'dd/MM/yyyy HH:mm'),
    department: r.department,
    requesterName: r.requesterName,
    requesterEmail: r.requesterEmail,
    neededBy: fmtDate_(r.neededBy, 'yyyy-MM-dd'),
    urgent: r.urgent,
    note: r.note,
    subtotal: r.subtotal,
    vatAmount: r.vatAmount,
    total: r.total,
    status: st,
    approval: r.approval,
    approvedBy: r.approvedBy,
    approvedAt: fmtDate_(r.approvedAt, 'dd/MM/yyyy HH:mm'),
    handledBy: r.handledBy,
    procurementNote: r.procurementNote,
    cancelReason: r.cancelReason,
    reorderOf: r.reorderOf,
    archived: rec.archived,
    items: items.map(function (it) {
      return { code: it.code, name: it.name, unit: it.unit, qty: it.qty, price: it.price, amount: it.amount,
        vat: it.vat, totalVat: it.totalVat, custom: it.custom, note: it.note };
    }),
    history: includeHistory ? getHistory_(r.id) : [],
    perms: {
      canEdit: !rec.archived && EDITABLE_ST.indexOf(st) >= 0,
      canCancel: !rec.archived && (CANCEL_DIRECT_ST.indexOf(st) >= 0 || CANCEL_ASK_ST.indexOf(st) >= 0),
      cancelIsRequest: CANCEL_ASK_ST.indexOf(st) >= 0,
      canMessage: !rec.archived && FINAL_ST.indexOf(st) < 0,
      canReorder: true
    },
    threshold: threshold_()
  };
}

function authRecord_(id, token) {
  var rec = getRecord_(id);
  var t = str_(token, 80);
  if (!rec || !t || reqRowToObj_(rec.row).token !== t) {
    fail_('Không tìm thấy yêu cầu hoặc link không đúng', 'Request not found or the link is invalid');
  }
  return rec;
}

/* ---------------- public API ---------------- */

function submitRequest(payload) {
  var c = validatePayload_(payload);
  var needsApproval = c.total > threshold_();
  var out = withLock_(function () {
    var id = nextRequestId_();
    var now = new Date();
    var token = newToken_();
    var approvalToken = needsApproval ? newToken_() : '';
    var row = new Array(HEADERS[SH.REQ].length);
    for (var i = 0; i < row.length; i++) row[i] = '';
    row[RI['Request ID']] = id;
    row[RI['Created At']] = now;
    row[RI['Updated At']] = now;
    row[RI['Department']] = c.department;
    row[RI['Requester Name']] = safe_(c.requesterName);
    row[RI['Requester Email']] = safe_(c.requesterEmail);
    row[RI['Needed By']] = c.neededBy;
    row[RI['Urgent']] = c.urgent;
    row[RI['Requester Note']] = safe_(c.note);
    row[RI['Lines']] = c.lines.length;
    row[RI['Subtotal']] = c.subtotal;
    row[RI['VAT Amount']] = c.vatAmount;
    row[RI['Total With VAT']] = c.total;
    row[RI['Status']] = needsApproval ? ST.PENDING : ST.NEW;
    row[RI['Approval']] = needsApproval ? APPROVAL.PENDING : APPROVAL.NONE;
    row[RI['Reorder Of']] = c.reorderOf && getRecord_(c.reorderOf) ? c.reorderOf : '';
    row[RI['Token']] = token;
    row[RI['Approval Token']] = approvalToken;
    var sh = sheet_(SH.REQ);
    sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setValues([row]);
    appendItems_(id, c.department, c.lines);
    logHistory_(id, 'Created', c.requesterEmail,
      c.lines.length + ' lines, total ' + fmtMoney_(c.total) + (row[RI['Reorder Of']] ? ', reorder of ' + row[RI['Reorder Of']] : ''));
    return { id: id, token: token, approvalToken: approvalToken, status: row[RI['Status']] };
  });

  var req = { id: out.id, department: c.department, requesterName: c.requesterName, requesterEmail: c.requesterEmail,
    neededBy: c.neededBy, urgent: c.urgent, note: c.note, subtotal: c.subtotal, vatAmount: c.vatAmount, total: c.total, status: out.status };
  notifySubmitted_(req, c.lines, out.token);
  if (needsApproval) notifyApprover_(req, c.lines, out.approvalToken);
  return { id: out.id, token: out.token, status: out.status, link: requestLink_(out.id, out.token) };
}

function getRequest(id, token) {
  return viewModel_(authRecord_(id, token), true);
}

function findRequest(id, email) {
  id = str_(id, 40).toUpperCase();
  email = str_(email, 150).toLowerCase();
  var cache = CacheService.getScriptCache();
  var key = 'find_' + id;
  var tries = Number(cache.get(key) || 0);
  if (tries >= 10) fail_('Thử quá nhiều lần, vui lòng đợi 1 giờ', 'Too many attempts, please wait an hour');
  cache.put(key, String(tries + 1), 3600);
  var rec = getRecord_(id);
  if (!rec || reqRowToObj_(rec.row).requesterEmail.toLowerCase() !== email) {
    fail_('Không tìm thấy yêu cầu với mã và email này', 'No request found with this ID and email');
  }
  return { id: id, token: reqRowToObj_(rec.row).token };
}

function updateRequest(id, token, payload) {
  var c = validatePayload_(payload);
  var needsApproval = c.total > threshold_();
  var res = withLock_(function () {
    var rec = authRecord_(id, token);
    if (rec.archived) fail_('Yêu cầu đã lưu trữ', 'Request is archived');
    var old = reqRowToObj_(rec.row);
    if (EDITABLE_ST.indexOf(old.status) < 0) {
      fail_('Phòng Mua hàng đã bắt đầu xử lý nên không thể sửa. Hãy gửi tin nhắn hoặc yêu cầu hủy.',
        'Procurement has started processing, so it can no longer be edited. Send a message or request cancellation.');
    }
    var row = rec.row.slice();
    var approvalToken = needsApproval ? newToken_() : '';
    row[RI['Updated At']] = new Date();
    row[RI['Department']] = c.department;
    row[RI['Requester Name']] = safe_(c.requesterName);
    row[RI['Requester Email']] = safe_(c.requesterEmail);
    row[RI['Needed By']] = c.neededBy;
    row[RI['Urgent']] = c.urgent;
    row[RI['Requester Note']] = safe_(c.note);
    row[RI['Lines']] = c.lines.length;
    row[RI['Subtotal']] = c.subtotal;
    row[RI['VAT Amount']] = c.vatAmount;
    row[RI['Total With VAT']] = c.total;
    row[RI['Status']] = needsApproval ? ST.PENDING : ST.NEW;
    row[RI['Approval']] = needsApproval ? APPROVAL.PENDING : APPROVAL.NONE;
    row[RI['Approved By']] = '';
    row[RI['Approved At']] = '';
    row[RI['Approval Token']] = approvalToken;
    // keep text cells protected from formula injection when rewriting the whole row
    for (var i = 0; i < row.length; i++) row[i] = safe_(row[i]);
    rec.sh.getRange(rec.rowNum, 1, 1, row.length).setValues([row]);
    replaceItems_(old.id, c.department, c.lines);
    logHistory_(old.id, 'Edited', c.requesterEmail,
      'Total ' + fmtMoney_(old.total) + ' → ' + fmtMoney_(c.total) + ', ' + c.lines.length + ' lines' +
      (needsApproval ? ' (approval required)' : ''));
    return { id: old.id, status: row[RI['Status']], approvalToken: approvalToken };
  });
  if (needsApproval) {
    var req = { id: res.id, department: c.department, requesterName: c.requesterName, requesterEmail: c.requesterEmail,
      neededBy: c.neededBy, urgent: c.urgent, note: c.note, subtotal: c.subtotal, vatAmount: c.vatAmount, total: c.total, status: res.status };
    notifyApprover_(req, c.lines, res.approvalToken);
  }
  return { id: res.id, status: res.status };
}

function cancelRequest(id, token, reason) {
  reason = str_(reason, 500);
  if (reason.length < 3) fail_('Vui lòng nhập lý do hủy', 'Please enter a reason for cancelling');
  var res = withLock_(function () {
    var rec = authRecord_(id, token);
    if (rec.archived) fail_('Yêu cầu đã lưu trữ', 'Request is archived');
    var r = reqRowToObj_(rec.row);
    var sh = rec.sh;
    var now = new Date();
    if (CANCEL_DIRECT_ST.indexOf(r.status) >= 0) {
      sh.getRange(rec.rowNum, RI['Status'] + 1).setValue(ST.CANCELLED);
      sh.getRange(rec.rowNum, RI['Approval Token'] + 1).setValue('');
      sh.getRange(rec.rowNum, RI['Cancel Reason'] + 1).setValue(safe_(reason));
      sh.getRange(rec.rowNum, RI['Updated At'] + 1).setValue(now);
      logHistory_(r.id, 'Cancelled by requester', r.requesterEmail, reason);
      return { req: r, status: ST.CANCELLED, asked: false };
    }
    if (CANCEL_ASK_ST.indexOf(r.status) >= 0) {
      sh.getRange(rec.rowNum, RI['Status Before Cancel'] + 1).setValue(r.status);
      sh.getRange(rec.rowNum, RI['Status'] + 1).setValue(ST.CANCEL_REQ);
      sh.getRange(rec.rowNum, RI['Cancel Reason'] + 1).setValue(safe_(reason));
      sh.getRange(rec.rowNum, RI['Updated At'] + 1).setValue(now);
      logHistory_(r.id, 'Cancellation requested', r.requesterEmail, 'Was ' + r.status + '. ' + reason);
      return { req: r, status: ST.CANCEL_REQ, asked: true };
    }
    fail_('Không thể hủy yêu cầu ở trạng thái này', 'This request can no longer be cancelled');
  });
  if (res.asked) notifyProcurementCancel_(res.req, reason);
  return { id: res.req.id, status: res.status };
}

function sendMessage(id, token, message) {
  message = str_(message, 1000);
  if (message.length < 2) fail_('Vui lòng nhập nội dung', 'Please enter a message');
  var rec = authRecord_(id, token);
  var r = reqRowToObj_(rec.row);
  if (rec.archived || FINAL_ST.indexOf(r.status) >= 0) fail_('Yêu cầu đã đóng', 'This request is closed');
  var cache = CacheService.getScriptCache();
  var key = 'msg_' + r.id;
  if (cache.get(key)) fail_('Vui lòng đợi vài phút trước khi gửi tin tiếp', 'Please wait a few minutes before sending another message');
  cache.put(key, '1', 300);
  withLock_(function () { logHistory_(r.id, 'Message', r.requesterEmail, message); });
  notifyProcurementMessage_(r, message);
  return { ok: true };
}

/* ---------------- approval ---------------- */

function authApproval_(id, approvalToken) {
  var rec = getRecord_(id);
  var a = str_(approvalToken, 80);
  if (!rec || rec.archived || !a) fail_('Link phê duyệt không hợp lệ', 'Invalid approval link');
  var r = reqRowToObj_(rec.row);
  return { rec: rec, r: r, valid: r.approvalToken === a };
}

function getApproval(id, approvalToken) {
  var x = authApproval_(id, approvalToken);
  if (!x.valid) {
    // Link from an older version of the request, or already decided.
    if (x.r.status === ST.PENDING) fail_('Yêu cầu đã được sửa, hãy dùng link phê duyệt mới nhất trong email', 'The request was edited; use the newest approval link from your email');
    return { decided: true, status: x.r.status, approval: x.r.approval, id: x.r.id };
  }
  var vm = viewModel_(x.rec, false);
  vm.decided = x.r.status !== ST.PENDING;
  vm.headEmail = headEmailFor_(x.r.department);
  return vm;
}

function decideApproval(id, approvalToken, decision, note) {
  note = str_(note, 500);
  if (decision !== 'approve' && decision !== 'reject') fail_('Lựa chọn không hợp lệ', 'Invalid decision');
  if (decision === 'reject' && note.length < 3) fail_('Vui lòng nhập lý do từ chối', 'Please enter a reason for rejecting');
  var res = withLock_(function () {
    var x = authApproval_(id, approvalToken);
    if (!x.valid || x.r.status !== ST.PENDING) fail_('Yêu cầu không còn chờ duyệt', 'This request is no longer awaiting approval');
    var sh = x.rec.sh, n = x.rec.rowNum, now = new Date();
    var approver = headEmailFor_(x.r.department) || 'department head';
    var approved = decision === 'approve';
    sh.getRange(n, RI['Status'] + 1).setValue(approved ? ST.NEW : ST.REJECTED);
    sh.getRange(n, RI['Approval'] + 1).setValue(approved ? APPROVAL.APPROVED : APPROVAL.REJECTED);
    sh.getRange(n, RI['Approved By'] + 1).setValue(approver);
    sh.getRange(n, RI['Approved At'] + 1).setValue(now);
    sh.getRange(n, RI['Approval Token'] + 1).setValue('');
    sh.getRange(n, RI['Updated At'] + 1).setValue(now);
    if (!approved) sh.getRange(n, RI['Procurement Note'] + 1).setValue(safe_('Từ chối / Rejected: ' + note));
    logHistory_(x.r.id, approved ? 'Approved' : 'Rejected by approver', approver, note);
    return { r: x.r, status: approved ? ST.NEW : ST.REJECTED };
  });
  notifyDecision_(res.r, res.status, note);
  return { id: res.r.id, status: res.status };
}
