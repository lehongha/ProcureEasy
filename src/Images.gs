/**
 * Catalog images (Procurement only): turn file names in Catalog.Image into Drive thumbnail links.
 */

var IMAGE_URL_RE = /^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]{10,}(=w\d{2,4})?$/;

function imageUrl_(fileId) { return 'https://lh3.googleusercontent.com/d/' + fileId + '=w400'; }

/** Only our own Drive thumbnail links reach the page; anything else (file names, other URLs) is dropped. */
function validImageUrl_(v) {
  var s = str_(v, 300);
  return IMAGE_URL_RE.test(s) ? s : '';
}

/** Folder link or bare ID -> ID ('' if neither). */
function driveFolderId_(raw) {
  var s = str_(raw, 300);
  var m = s.match(/\/folders\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
  if (m) return m[1];
  return /^[\w-]{10,}$/.test(s) ? s : '';
}

/** Adds the Settings row for key (from DEFAULT_SETTINGS) if the sheet predates it. */
function ensureSettingRow_(key) {
  var sh = sheet_(SH.SETTINGS);
  var have = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [];
  if (have.some(function (r) { return String(r[0]).trim() === key; })) return;
  var def = DEFAULT_SETTINGS.filter(function (d) { return d[0] === key; })[0];
  if (def) sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setValues([def]);
  _settingsMemo = null;
}

/** name (lower case) -> {id, shared} for all files in the folder and its subfolders. First one wins. */
function listDriveImages_(folder) {
  var out = {};
  (function walk(f) {
    var files = f.getFiles();
    while (files.hasNext()) {
      var file = files.next(), n = String(file.getName()).toLowerCase();
      if (out[n]) continue;
      var access = file.getSharingAccess();
      out[n] = { id: file.getId(), shared: access === DriveApp.Access.ANYONE || access === DriveApp.Access.ANYONE_WITH_LINK };
    }
    var subs = f.getFolders();
    while (subs.hasNext()) walk(subs.next());
  })(folder);
  return out;
}

/** Menu: link Catalog.Image file names to the Drive folder. Procurement only. */
function importImages() {
  requireUi_();
  var ui = SpreadsheetApp.getUi();
  try { assertProcurement_(); } catch (e) {
    ui.alert('Không có quyền / No access', e.message, ui.ButtonSet.OK);
    return;
  }
  var title = 'Nhập ảnh / Import images';
  ensureSettingRow_('IMAGE_FOLDER_ID');
  var raw = setting_('IMAGE_FOLDER_ID', '');
  var how = 'Tải thư mục ảnh lên Google Drive, chia sẻ "Bất kỳ ai có đường liên kết – Người xem", rồi dán link thư mục vào Settings → IMAGE_FOLDER_ID.\n' +
    'Upload the images folder to Google Drive, share it "Anyone with the link – Viewer", then paste the folder link into Settings → IMAGE_FOLDER_ID.';
  var folderId = driveFolderId_(raw);
  if (!folderId) { ui.alert(title, 'IMAGE_FOLDER_ID đang trống hoặc không hợp lệ / is empty or invalid.\n\n' + how, ui.ButtonSet.OK); return; }
  var folder;
  try { folder = DriveApp.getFolderById(folderId); } catch (e) {
    var why = String(e && e.message || e);
    var perm = /permission|authori[sz]/i.test(why);
    ui.alert(title,
      'Không mở được thư mục / Cannot open the folder (IMAGE_FOLDER_ID).\n' + '\nLỗi / Error: ' + why.slice(0, 300) + '\n\n' +
      (perm
        ? 'Thiếu quyền Drive: dán lại appsscript.json (cần "https://www.googleapis.com/auth/drive.readonly" trong oauthScopes), lưu, rồi chạy lại và bấm Cho phép.\n' +
          'Drive permission is missing: paste the new appsscript.json (it must list "https://www.googleapis.com/auth/drive.readonly" in oauthScopes), save, run again and click Allow.'
        : how),
      ui.ButtonSet.OK);
    return;
  }
  var files = listDriveImages_(folder);
  var shC = sheet_(SH.CATALOG);
  ensureCatalogColumns_();
  var n = shC.getLastRow() - 1;
  var cur = n > 0 ? shC.getRange(2, 9, n, 1).getValues() : [];
  var cells = [], missing = [], linked = 0, already = 0, unshared = 0;
  cur.forEach(function (r, i) {
    var v = str_(r[0]);
    if (!v) return;
    if (/^https?:\/\//i.test(v)) { already++; return; }
    var f = files[v.toLowerCase()];
    if (!f) { missing.push(v); return; }
    if (!f.shared) unshared++;
    linked++;
    cells.push({ row: i + 2, col: 9, value: imageUrl_(f.id), was: v });
  });
  var msg = 'Sẽ gắn link / Will link: ' + linked + '\nĐã có link / Already linked: ' + already +
    '\nKhông thấy file trong thư mục / Not found in the folder: ' + missing.length +
    (missing.length ? ' (' + missing.slice(0, 8).join(', ') + (missing.length > 8 ? ', …' : '') + ')' : '') +
    '\nFile chưa chia sẻ / Files not shared: ' + unshared +
    '\n\nOK để áp dụng / OK to apply.';
  if (!linked) { ui.alert(title, msg, ui.ButtonSet.OK); return; }
  if (ui.alert(title, msg, ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;

  var written = withLock_(function () {
    var now = shC.getRange(2, 9, n, 1).getValues();
    var todo = cells.filter(function (c) { return str_(now[c.row - 2][0]) === c.was; }); // skip cells edited meanwhile
    writeCatalogCells_(shC, todo);
    logHistory_('CATALOG', 'Images linked', currentUserEmail_(), 'linked ' + todo.length + ', not found ' + missing.length + ', not shared ' + unshared);
    return todo.length;
  });
  ui.alert(title, 'Đã gắn / Linked: ' + written, ui.ButtonSet.OK);
}
