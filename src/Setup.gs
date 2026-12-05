/**
 * Menu, first-time setup, triggers.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu(menuTitle_())
    .addItem('Cài đặt lần đầu / First-time setup', 'setup')
    .addSeparator()
    .addItem('Nhập danh mục / Import catalog', 'importCatalog')
    .addItem('Nhập ảnh / Import images', 'importImages')
    .addItem('Tổng hợp đơn hàng / Consolidate orders', 'createConsolidatedSheet')
    .addItem('Đánh dấu lô đã đặt hàng / Mark batch Ordered', 'markBatchOrdered')
    .addItem('Đánh dấu lô đã giao / Mark batch Delivered', 'markBatchDelivered')
    .addSeparator()
    .addItem('Gửi báo cáo ngày ngay / Send daily digest now', 'dailyDigest')
    .addItem('Gửi email đang chờ / Send queued emails', 'flushMailQueue')
    .addItem('Kiểm tra hạn mức email / Check email quota', 'checkEmailQuota')
    .addItem('Lưu trữ yêu cầu đã đóng / Archive closed requests', 'archiveClosedRequests')
    .addItem('Link trang yêu cầu / Request page link', 'showWebAppLink')
    .addToUi();
}

/** Menu title from Settings (simple trigger: read the bound sheet directly, never fail). */
function menuTitle_() {
  var name = 'ProcureEasy', logo = '🛒';
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SH.SETTINGS);
    if (sh && sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
        var k = String(r[0] || '').trim(), v = String(r[1] == null ? '' : r[1]).trim();
        if (k === 'SYSTEM_NAME' && v) name = v.slice(0, 40);
        if (k === 'LOGO') logo = parseLogo_(v).type === 'text' ? parseLogo_(v).text : '';
      });
    }
  } catch (e) { /* defaults */ }
  return (logo ? logo + ' ' : '') + name;
}

function ensureSheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  var h = HEADERS[name];
  var first = sh.getRange(1, 1, 1, h.length).getValues()[0];
  if (first.join('') === '') sh.getRange(1, 1, 1, h.length).setValues([h]);
  sh.getRange(1, 1, 1, h.length).setFontWeight('bold').setBackground('#0f5132').setFontColor('#ffffff').setWrap(true);
  sh.setFrozenRows(1);
  return sh;
}

function setup() {
  requireUi_();
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  _ssMemo = ss;
  _settingsMemo = null;
  ss.setSpreadsheetTimeZone(TZ);

  [SH.REQ, SH.ITEMS, SH.CATALOG, SH.DEPTS, SH.SETTINGS, SH.HIST, SH.MAILQ].forEach(function (n) { ensureSheet_(ss, n); });

  // Settings
  var shS = ss.getSheetByName(SH.SETTINGS);
  var have = {};
  if (shS.getLastRow() > 1) shS.getRange(2, 1, shS.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(r[0]).trim()] = true; });
  var add = DEFAULT_SETTINGS.filter(function (d) { return !have[d[0]]; });
  if (add.length) shS.getRange(shS.getLastRow() + 1, 1, add.length, 3).setValues(add);
  shS.setColumnWidth(1, 200); shS.setColumnWidth(2, 320); shS.setColumnWidth(3, 560);

  // Departments
  var shD = ss.getSheetByName(SH.DEPTS);
  if (shD.getLastRow() < 2) {
    var deps = SEED_DEPARTMENTS.map(function (d) { return [d, '', '', true]; });
    shD.getRange(2, 1, deps.length, 4).setValues(deps);
    shD.getRange(2, 4, deps.length + 10, 1).insertCheckboxes();
    shD.getRange(2 + deps.length, 4, 10, 1).uncheck();
  }
  shD.setColumnWidth(1, 200); shD.setColumnWidth(2, 180); shD.setColumnWidth(3, 260);

  // Catalog
  ensureCatalogColumns_();
  var shC = ss.getSheetByName(SH.CATALOG);
  if (shC.getLastRow() < 2) {
    var cat = SEED_CATALOG.map(function (c) { return [c[0], c[1], c[2], c[3], 0.08, c[4], SEED_SUPPLIER, true]; });
    shC.getRange(2, 1, cat.length, 8).setValues(cat);
    shC.getRange(2, 8, cat.length, 1).insertCheckboxes();
  }
  shC.getRange('D2:D').setNumberFormat('#,##0');
  shC.getRange('E2:E').setNumberFormat('0%');
  shC.setColumnWidth(2, 320);
  shC.setColumnWidth(9, 220); shC.setColumnWidth(10, 260);

  // Requests
  var shR = ss.getSheetByName(SH.REQ);
  var maxR = Math.max(shR.getMaxRows(), 2000);
  if (shR.getMaxRows() < maxR) shR.insertRowsAfter(shR.getMaxRows(), maxR - shR.getMaxRows());
  shR.getRange(2, RI['Status'] + 1, maxR - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(ALL_STATUSES, true).setAllowInvalid(false).build());
  shR.getRange(2, RI['Created At'] + 1, maxR - 1, 2).setNumberFormat('dd/mm/yyyy hh:mm');
  shR.getRange(2, RI['Approved At'] + 1, maxR - 1, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  shR.getRange(2, RI['Needed By'] + 1, maxR - 1, 1).setNumberFormat('dd/mm/yyyy');
  shR.getRange(2, RI['Subtotal'] + 1, maxR - 1, 3).setNumberFormat('#,##0');
  shR.hideColumns(RI['Token'] + 1, 2);
  shR.setFrozenColumns(1);
  shR.setColumnWidth(RI['Requester Note'] + 1, 220);
  shR.setColumnWidth(RI['Procurement Note'] + 1, 220);
  addStatusColors_(shR, maxR);

  // Items / History / Mail Queue
  var shI = ss.getSheetByName(SH.ITEMS);
  shI.getRange('G2:H').setNumberFormat('#,##0');
  shI.getRange('I2:I').setNumberFormat('0%');
  shI.getRange('J2:J').setNumberFormat('#,##0');
  shI.setColumnWidth(II['Item Name'] + 1, 300);
  ss.getSheetByName(SH.HIST).getRange('A2:A').setNumberFormat('dd/mm/yyyy hh:mm:ss');
  var shQ = ss.getSheetByName(SH.MAILQ);
  shQ.getRange('A2:A').setNumberFormat('dd/mm/yyyy hh:mm');
  shQ.getRange('F2:F').setNumberFormat('dd/mm/yyyy hh:mm');

  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  ss.setActiveSheet(shR);

  installTriggers_(ss);

  var missingHeads = activeDepartments_().filter(function (d) { return !d.headEmail; }).length;
  ui.alert('Cài đặt xong / Setup complete',
    'Việc tiếp theo / Next steps:\n' +
    '1. Settings: nhập PROCUREMENT_EMAILS, COMPANY_NAME / fill in PROCUREMENT_EMAILS, COMPANY_NAME\n' +
    '2. Departments: thêm 2 bộ phận còn thiếu, nhập email trưởng bộ phận (' + missingHeads + ' bộ phận chưa có) / add the missing departments and head emails (' + missingHeads + ' missing)\n' +
    '3. Catalog: dán danh mục đầy đủ / paste the full catalog\n' +
    '4. Deploy → New deployment → Web app (Execute as: Me, Access: Anyone), rồi dán link vào Settings → WEB_APP_URL / then paste the URL into Settings → WEB_APP_URL',
    ui.ButtonSet.OK);
}

/** Older sheets have 8 Catalog columns: add the Image and Specs headers. Idempotent. */
function ensureCatalogColumns_() {
  var sh = ss_().getSheetByName(SH.CATALOG);
  if (!sh) return;
  var h = HEADERS[SH.CATALOG];
  if (sh.getMaxColumns() < 10) sh.insertColumnsAfter(sh.getMaxColumns(), 10 - sh.getMaxColumns());
  var cur = sh.getRange(1, 9, 1, 2).getValues()[0];
  if (String(cur[0]) !== h[8] || String(cur[1]) !== h[9]) {
    sh.getRange(1, 9, 1, 2).setValues([[h[8], h[9]]]);
    sh.getRange(1, 9, 1, 2).setFontWeight('bold').setBackground('#0f5132').setFontColor('#ffffff').setWrap(true);
  }
}

function addStatusColors_(sh, maxR) {
  var range = sh.getRange(2, RI['Status'] + 1, maxR - 1, 1);
  var colors = [
    [ST.PENDING, '#fff3cd'], [ST.NEW, '#cfe2ff'], [ST.PROCESSING, '#e2d9f3'], [ST.ORDERED, '#d1ecf1'],
    [ST.DELIVERED, '#d1e7dd'], [ST.REJECTED, '#f8d7da'], [ST.CANCEL_REQ, '#ffe5b4'], [ST.CANCELLED, '#e9ecef']
  ];
  var keep = sh.getConditionalFormatRules().filter(function (r) {
    return !r.getRanges().some(function (x) { return x.getColumn() === RI['Status'] + 1; });
  });
  colors.forEach(function (c) {
    keep.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(c[0]).setBackground(c[1]).setRanges([range]).build());
  });
  sh.setConditionalFormatRules(keep);
}

function installTriggers_(ss) {
  var names = ['onRequestsEdit', 'dailyDigest', 'flushMailQueue'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (names.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  var hour = parseInt(setting_('DIGEST_HOUR', 8), 10);
  if (!(hour >= 0 && hour <= 23)) hour = 8;
  ScriptApp.newTrigger('onRequestsEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('dailyDigest').timeBased().everyDays(1).atHour(hour).inTimezone(TZ).create();
  ScriptApp.newTrigger('flushMailQueue').timeBased().everyHours(1).create();
}

function checkEmailQuota() {
  requireUi_();
  var queued = 0;
  var sh = sheetIfExists_(SH.MAILQ);
  if (sh && sh.getLastRow() > 1) queued = sh.getRange(2, 5, sh.getLastRow() - 1, 1).getValues().filter(function (r) { return r[0] === 'Queued'; }).length;
  SpreadsheetApp.getUi().alert('Email còn gửi được hôm nay / Emails left today: ' + MailApp.getRemainingDailyQuota() +
    '\nĐang chờ gửi / Queued: ' + queued);
}

function showWebAppLink() {
  requireUi_();
  var url = webAppUrl_();
  var html = url
    ? '<p style="font-family:Arial">Gửi link này cho các bộ phận / Share this link with departments:</p>' +
      '<p><input style="width:100%;padding:6px" readonly value="' + esc_(url) + '" onclick="this.select()"></p>' +
      '<p><a href="' + esc_(url) + '" target="_blank">Mở trang / Open page</a></p>'
    : '<p style="font-family:Arial">Chưa Deploy web app. Vào Extensions → Apps Script → Deploy → New deployment → Web app.<br>' +
      'The web app is not deployed yet. Go to Extensions → Apps Script → Deploy → New deployment → Web app.</p>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(520).setHeight(180), 'Link trang yêu cầu / Request page');
}
