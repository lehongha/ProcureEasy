/**
 * End-to-end flow tests against the built dist/Code.gs using the in-memory GAS mock.
 * Run: node build.js && node --test test/
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv, Button } = require('./gas-mock');

function freshEnv(opts) {
  const env = createEnv(opts);
  env.menu('setup');
  // fill in settings + a head email like Procurement would
  const s = env.ss.getSheetByName('Settings');
  const rows = s.getDataRange().getValues();
  rows.forEach((r, i) => {
    if (r[0] === 'PROCUREMENT_EMAILS') s.getRange(i + 1, 2).setValue('procurement@example.com');
    if (r[0] === 'COMPANY_NAME') s.getRange(i + 1, 2).setValue('ACME');
  });
  const d = env.ss.getSheetByName('Departments');
  d.getRange(2, 3).setValue('head.hanoi@example.com'); // Hanoi Office
  env.outbox.length = 0;
  return env;
}

function tomorrowISO() { const d = new Date(Date.now() + 86400000); return d.toISOString().slice(0, 10); }

function payload(over = {}) {
  return Object.assign({
    department: 'Hanoi Office', requesterName: 'Nguyen Van A', requesterEmail: 'a@example.com',
    neededBy: tomorrowISO(), urgent: false, note: 'Văn phòng tầng 3',
    items: [{ code: 'VPP-001', qty: 40 }, { code: 'PAN-002', qty: 2 }]
  }, over);
}

const reqRow = (env, id) => env.sheetObjects('Requests').find(r => r['Request ID'] === id);

test('setup creates sheets, seeds data, installs triggers', () => {
  const env = freshEnv();
  for (const n of ['Requests', 'Items', 'Catalog', 'Departments', 'Settings', 'History', 'Mail Queue']) assert.ok(env.ss.getSheetByName(n), n);
  assert.equal(env.sheetObjects('Catalog').length, 41);
  assert.equal(env.sheetObjects('Departments').filter(d => d['Department']).length, 13);
  assert.deepEqual(env.triggers.map(t => t.fn).sort(), ['dailyDigest', 'flushMailQueue', 'onRequestsEdit']);
  const boot = env.call('getBootData');
  assert.equal(boot.threshold, 100000000);
  assert.equal(boot.catalog.length, 41);
  assert.equal(boot.company, 'ACME');
});

test('small request: New, server prices, confirmation email with link', () => {
  const env = freshEnv();
  const res = env.call('submitRequest', payload({ items: [{ code: 'VPP-001', qty: 40, price: 1 }] })); // client price ignored
  assert.match(res.id, /^PR\d{4}-0001$/);
  assert.equal(res.status, 'New');
  const r = reqRow(env, res.id);
  assert.equal(r['Subtotal'], 2480000);
  assert.equal(r['Total With VAT'], 2678400); // matches the 1-Nov sheet
  assert.equal(env.outbox.length, 1);
  assert.equal(env.outbox[0].to, 'a@example.com');
  assert.ok(env.outbox[0].htmlBody.includes(res.token));
  const v = env.call('getRequest', res.id, res.token);
  assert.equal(v.items.length, 1);
  assert.equal(v.perms.canEdit, true);
  assert.equal(v.perms.cancelIsRequest, false);
});

test('wrong token is rejected', () => {
  const env = freshEnv();
  const res = env.call('submitRequest', payload());
  assert.throws(() => env.call('getRequest', res.id, 'nope'), /not found|invalid/i);
});

test('above 100M needs approval; approve -> New; old approval link dies after edit', () => {
  const env = freshEnv();
  const big = payload({ items: [{ name: 'Máy photocopy', unit: 'chiếc', price: 95000000, qty: 1 }, { code: 'VPP-001', qty: 100 }] });
  const res = env.call('submitRequest', big);
  assert.equal(res.status, 'Pending Approval');
  const approverMail = env.outbox.find(m => m.to === 'head.hanoi@example.com');
  assert.ok(approverMail, 'approver emailed');
  const at1 = reqRow(env, res.id)['Approval Token'];

  // requester edits while pending -> new approval token
  env.call('updateRequest', res.id, res.token, Object.assign({}, big, { note: 'changed' }));
  const at2 = reqRow(env, res.id)['Approval Token'];
  assert.notEqual(at1, at2);
  assert.throws(() => env.call('decideApproval', res.id, at1, 'approve', ''), /no longer/i);

  const out = env.call('decideApproval', res.id, at2, 'approve', 'ok');
  assert.equal(out.status, 'New');
  assert.equal(reqRow(env, res.id)['Approval'], 'Approved');
  assert.equal(reqRow(env, res.id)['Approved By'], 'head.hanoi@example.com');
  const v = env.call('getApproval', res.id, at2);
  assert.equal(v.decided, true);
});

test('reject requires a reason', () => {
  const env = freshEnv();
  const res = env.call('submitRequest', payload({ items: [{ name: 'Server', unit: 'bộ', price: 150000000, qty: 1 }] }));
  const at = reqRow(env, res.id)['Approval Token'];
  assert.throws(() => env.call('decideApproval', res.id, at, 'reject', ''), /reason/i);
  assert.equal(env.call('decideApproval', res.id, at, 'reject', 'Over budget').status, 'Rejected');
});

test('edit replaces items; cancel directly while New', () => {
  const env = freshEnv();
  const res = env.call('submitRequest', payload());
  env.call('updateRequest', res.id, res.token, payload({ items: [{ code: 'IT-003', qty: 3, note: 'màu đen' }] }));
  const items = env.sheetObjects('Items').filter(i => i['Request ID'] === res.id);
  assert.equal(items.length, 1);
  assert.equal(items[0]['Item Name'], 'Chuột không dây Logitech M185');
  assert.equal(items[0]['Line Note'], 'màu đen');
  const c = env.call('cancelRequest', res.id, res.token, 'Đặt nhầm');
  assert.equal(c.status, 'Cancelled');
  assert.throws(() => env.call('updateRequest', res.id, res.token, payload()), /no longer be edited/i);
});

test('consolidation groups by department, locks requests, then cancel becomes a request', () => {
  const env = freshEnv();
  const a = env.call('submitRequest', payload());
  const b = env.call('submitRequest', payload({ department: 'GOC', requesterEmail: 'b@example.com', items: [{ code: 'VPP-001', qty: 10 }, { code: 'PAN-004', qty: 1 }] }));
  const c = env.call('submitRequest', payload({ items: [{ code: 'VPP-001', qty: 5 }] })); // same dept + item as a -> merged line
  const pending = env.call('submitRequest', payload({ items: [{ name: 'Xe nâng', unit: 'chiếc', price: 200000000, qty: 1 }] }));

  env.menu('createConsolidatedSheet', [''], [Button.YES]);
  const po = env.ss.getSheets().find(s => /^PO /.test(s.getName()));
  assert.ok(po, 'PO sheet created');
  const vals = po.getDataRange().getValues();
  const hanoiPaper = vals.find(r => r[1] === 'Giấy BLC A4 ĐL70' && r[8] === 'Hanoi Office');
  assert.equal(hanoiPaper[3], 45); // 40 + 5 merged
  assert.ok(String(hanoiPaper[9]).includes(a.id) && String(hanoiPaper[9]).includes(c.id));
  assert.ok(vals.some(r => r[1] === 'Cộng / Subtotal' && r[8] === 'GOC'));
  const summaryPaper = vals.find(r => r[1] === 'Giấy BLC A4 ĐL70' && r[8] === 'Mai Đen');
  assert.equal(summaryPaper[3], 55); // 45 + 10 across departments

  assert.equal(reqRow(env, a.id)['Status'], 'Processing');
  assert.equal(reqRow(env, b.id)['Consolidated In'], po.getName());
  assert.equal(reqRow(env, pending.id)['Status'], 'Pending Approval', 'pending approval is not consolidated');

  assert.throws(() => env.call('updateRequest', a.id, a.token, payload()), /no longer be edited/i);
  const cr = env.call('cancelRequest', a.id, a.token, 'Không cần nữa');
  assert.equal(cr.status, 'Cancel Requested');
  assert.ok(env.outbox.some(m => m.to === 'procurement@example.com' && /Cancellation/.test(m.subject)));

  // mark batch ordered -> only Processing ones, grouped email per requester
  env.outbox.length = 0;
  env.menu('markBatchOrdered', [po.getName()], [Button.YES]);
  assert.equal(reqRow(env, b.id)['Status'], 'Ordered');
  assert.equal(reqRow(env, c.id)['Status'], 'Ordered');
  assert.equal(reqRow(env, a.id)['Status'], 'Cancel Requested');
  const toA = env.outbox.filter(m => m.to === 'a@example.com');
  assert.equal(toA.length, 1, 'one email per requester');
});

test('preview consolidation does not change statuses', () => {
  const env = freshEnv();
  const a = env.call('submitRequest', payload());
  env.menu('createConsolidatedSheet', [''], [Button.NO]);
  assert.ok(env.ss.getSheets().some(s => /^Preview /.test(s.getName())));
  assert.equal(reqRow(env, a.id)['Status'], 'New');
});

test('reorder links to the source request', () => {
  const env = freshEnv();
  const a = env.call('submitRequest', payload());
  const b = env.call('submitRequest', payload({ reorderOf: a.id }));
  assert.equal(reqRow(env, b.id)['Reorder Of'], a.id);
  assert.notEqual(a.id, b.id);
});

test('find by id + email', () => {
  const env = freshEnv();
  const a = env.call('submitRequest', payload());
  assert.equal(env.call('findRequest', a.id.toLowerCase(), 'A@example.com').token, a.token);
  assert.throws(() => env.call('findRequest', a.id, 'x@example.com'), /No request/);
});

test('procurement status edit triggers requester email', () => {
  const env = freshEnv();
  const a = env.call('submitRequest', payload());
  env.outbox.length = 0;
  const sh = env.ss.getSheetByName('Requests');
  const row = sh.getDataRange().getValues().findIndex(r => r[0] === a.id) + 1;
  const statusCol = 14;
  sh.getRange(row, statusCol).setValue('Delivered');
  env.call('onRequestsEdit', { range: sh.getRange(row, statusCol), value: 'Delivered', oldValue: 'New' });
  assert.equal(env.outbox.length, 1);
  assert.match(env.outbox[0].subject, /Delivered/);
  assert.equal(env.call('getRequest', a.id, a.token).perms.canMessage, false);
});

test('input is validated and formula injection is neutralised', () => {
  const env = freshEnv();
  assert.throws(() => env.call('submitRequest', payload({ department: 'Nope' })), /department/i);
  assert.throws(() => env.call('submitRequest', payload({ requesterEmail: 'bad' })), /email/i);
  assert.throws(() => env.call('submitRequest', payload({ items: [] })), /item/i);
  assert.throws(() => env.call('submitRequest', payload({ items: [{ code: 'VPP-001', qty: 0 }] })), /quantity/i);
  assert.throws(() => env.call('submitRequest', payload({ items: [{ name: 'X', qty: 1, price: 5 }] })), /unit/i);
  const sh = env.ss.getSheetByName('Requests');
  const orig = sh.set.bind(sh);
  const written = [];
  sh.set = (r, c, v) => { written.push(v); orig(r, c, v); };
  env.call('submitRequest', payload({ note: '=IMPORTXML("http://evil")' }));
  assert.ok(written.includes('\'=IMPORTXML("http://evil")'), 'note written with leading apostrophe');
});

test('admin functions cannot be called from the web app', () => {
  const env = freshEnv();
  for (const fn of ['setup', 'createConsolidatedSheet', 'markBatchOrdered', 'archiveClosedRequests', 'dailyDigest', 'flushMailQueue']) {
    assert.throws(() => env.call(fn, { triggerUid: 'fake' }), /Not allowed|menu/i, fn);
  }
});

test('emails queue when quota is low and flush later', () => {
  const env = freshEnv({ quota: 100 });
  env.state.quota = 10; // below EMAIL_RESERVE (15) for normal mail, but high-priority still sends
  const a = env.call('submitRequest', payload());
  assert.equal(env.outbox.length, 1, 'confirmation is high priority');
  const sh = env.ss.getSheetByName('Requests');
  const row = sh.getDataRange().getValues().findIndex(r => r[0] === a.id) + 1;
  sh.getRange(row, 14).setValue('Ordered');
  env.call('onRequestsEdit', { range: sh.getRange(row, 14), value: 'Ordered', oldValue: 'New' });
  assert.equal(env.outbox.length, 1, 'status mail queued, not sent');
  assert.equal(env.sheetObjects('Mail Queue').length, 1);
  env.state.quota = 100;
  env.menu('flushMailQueue');
  assert.equal(env.outbox.length, 2);
  assert.equal(env.sheetObjects('Mail Queue')[0]['Status'], 'Sent');
});

test('archive moves old closed requests and keeps them viewable', () => {
  const env = freshEnv();
  const a = env.call('submitRequest', payload());
  const b = env.call('submitRequest', payload());
  env.call('cancelRequest', a.id, a.token, 'nhầm');
  env.menu('archiveClosedRequests', ['0']);
  assert.equal(env.sheetObjects('Requests').length, 1);
  assert.equal(env.sheetObjects('Archive_Requests').length, 1);
  assert.equal(env.sheetObjects('Items').filter(i => i['Request ID'] === a.id).length, 0);
  const v = env.call('getRequest', a.id, a.token);
  assert.equal(v.archived, true);
  assert.equal(v.items.length, 2);
  assert.equal(v.perms.canEdit, false);
  assert.ok(env.call('getRequest', b.id, b.token));
});

test('branding: SYSTEM_NAME and LOGO from Settings drive the page, menu and emails', () => {
  const env = freshEnv();
  // defaults
  let b = env.call('getBootData').brand;
  assert.equal(b.name, 'ProcureEasy');
  assert.deepEqual(JSON.parse(JSON.stringify(b.logo)), { type: 'text', text: '🛒' });
  assert.equal(env.call('menuTitle_'), '🛒 ProcureEasy');

  const set = (k, v) => {
    const s = env.ss.getSheetByName('Settings');
    s.getDataRange().getValues().forEach((r, i) => { if (r[0] === k) s.getRange(i + 1, 2).setValue(v); });
  };
  set('SYSTEM_NAME', 'ACME Buy');
  set('LOGO', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing');
  b = env.call('getBootData').brand;
  assert.equal(b.name, 'ACME Buy');
  assert.equal(b.logo.type, 'img');
  assert.equal(b.logo.src, 'https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345');
  assert.equal(env.call('menuTitle_'), 'ACME Buy'); // image logos can't go in a menu label

  env.call('submitRequest', payload());
  const m = env.outbox.at(-1);
  assert.match(m.htmlBody, /ACME Buy/);
  assert.match(m.htmlBody, /lh3\.googleusercontent\.com\/d\/1AbC/);
  assert.equal(m.name, 'ACME Buy'); // SENDER_NAME blank -> system name

  // unsafe values fall back
  assert.equal(env.call('parseLogo_', 'javascript:alert(1)').text, '🛒');
  assert.equal(env.call('parseLogo_', 'http://insecure.example/logo.png').text, '🛒');
  assert.equal(env.call('parseLogo_', 'https://x.example/a.png" onerror="x').type, 'text');
  assert.equal(env.call('parseLogo_', '📦').text, '📦');
});

/* ---------------- catalog import ---------------- */

test('catalog has Image and Specs columns after setup', () => {
  const env = freshEnv();
  const h = env.ss.getSheetByName('Catalog').getRange(1, 1, 1, 10).getValues()[0];
  assert.deepEqual(h.slice(8), ['Image', 'Specs']);
  assert.equal(env.call('getBootData').catalog.length, 41);
});

test('ensureCatalogColumns_ adds headers to an old 8-column sheet', () => {
  const env = freshEnv();
  env.ss.getSheetByName('Catalog').getRange(1, 9, 1, 2).setValues([['', '']]);
  env.call('ensureCatalogColumns_');
  const h = env.ss.getSheetByName('Catalog').getRange(1, 9, 1, 2).getValues()[0];
  assert.deepEqual(h, ['Image', 'Specs']);
});

test('isProcurementUser_: listed email or owner only', () => {
  const env = freshEnv();
  assert.equal(env.call('isProcurementUser_', 'Procurement@Example.com'), true);
  assert.equal(env.call('isProcurementUser_', 'owner@example.com'), true);
  assert.equal(env.call('isProcurementUser_', 'a@example.com'), false);
  assert.equal(env.call('isProcurementUser_', ''), false);
});

test('isProcurementUser_: empty PROCUREMENT_EMAILS means owner only', () => {
  const env = freshEnv();
  const s = env.ss.getSheetByName('Settings');
  s.getDataRange().getValues().forEach((r, i) => { if (r[0] === 'PROCUREMENT_EMAILS') s.getRange(i + 1, 2).setValue(''); });
  assert.equal(env.call('isProcurementUser_', 'procurement@example.com'), false);
  assert.equal(env.call('isProcurementUser_', 'owner@example.com'), true);
});

test('assertProcurement_ throws for an outsider', () => {
  const env = freshEnv({ userEmail: 'outsider@example.com' });
  assert.throws(() => env.call('assertProcurement_'), /Procurement/);
});

/* planner: rows = [Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs] */
const J = x => JSON.parse(JSON.stringify(x));
const plan = (env, st, cat) => J(env.call('planCatalogImport_', st, cat));
const CAT = () => [['A1', 'Pen', 'pcs', 1000, 0.08, 'Office', 'S', true, '', ''], ['B2', 'Pad', 'pcs', 2000, 0.08, 'Office', 'S', true, '', '']];

test('planner: new code is created', () => {
  const p = plan(freshEnv(), [['C3', 'Ink', 'bt', 5000, '', 'Office', 'S', '', '', '']], CAT());
  assert.equal(p.creates.length, 1);
  assert.equal(p.creates[0][0], 'C3');
  assert.equal(p.creates[0][7], true);
});

test('planner: price change is an update; identical is unchanged', () => {
  const p = plan(freshEnv(), [['A1', 'Pen', 'pcs', 1100, '', '', '', '', '', ''], ['B2', 'Pad', 'pcs', 2000, '', '', '', '', '', '']], CAT());
  assert.equal(p.updates.length, 1);
  assert.deepEqual([p.updates[0].rowIndex, p.updates[0].priceFrom, p.updates[0].priceTo], [0, 1000, 1100]);
  assert.equal(p.unchanged, 1);
});

test('planner: CALL price on a new item creates it inactive; on existing keeps old price', () => {
  const p = plan(freshEnv(), [['C3', 'Ink', 'bt', 'call', '', '', '', '', '', ''], ['A1', 'Pen', 'pcs', '', '', '', '', '', '', '']], CAT());
  assert.equal(p.creates[0][7], false);
  assert.equal(p.creates[0][3], '');
  assert.equal(p.updates.length, 0);
  assert.equal(p.unchanged, 1);
});

test('planner: duplicate code in staging, last wins and is reported', () => {
  const p = plan(freshEnv(), [['A1', 'Pen', 'pcs', 1100, '', '', '', '', '', ''], ['A1', 'Pen', 'pcs', 1200, '', '', '', '', '', '']], CAT());
  assert.deepEqual(p.duplicates, ['A1']);
  assert.equal(p.updates[0].priceTo, 1200);
});

test('planner: invalid rows reported with 1-based staging line', () => {
  const p = plan(freshEnv(), [['C3', '', 'bt', 5, '', '', '', '', '', ''], ['D4', 'X', 'bt', 'abc', '', '', '', '', '', ''], ['E5', 'Y', 'bt', -5, '', '', '', '', '', '']], CAT());
  assert.deepEqual(p.invalid.map(i => i.line), [1, 2, 3]);
  assert.equal(p.creates.length, 0);
});

test('planner: missing codes and big price changes', () => {
  const p = plan(freshEnv(), [['A1', 'Pen', 'pcs', 1400, '', '', '', '', '', '']], CAT());
  assert.deepEqual(p.missing.map(m => m.code), ['B2']);
  assert.equal(p.bigChanges.length, 1);
  const q = plan(freshEnv(), [['A1', 'Pen', 'pcs', 1100, '', '', '', '', '', '']], CAT());
  assert.equal(q.bigChanges.length, 0);
});

test('planner: text prices like "62.000" parse to 62000; formulas are not special here', () => {
  const p = plan(freshEnv(), [['C3', 'Ink', 'bt', '62.000', '', '', '', '', '', '']], CAT());
  assert.equal(p.creates[0][3], 62000);
});

/* import flow (menu) */
function setStaging(env, rows) {
  let sh = env.ss.getSheetByName('Catalog Import');
  if (!sh) sh = env.ss.insertSheet('Catalog Import');
  sh.getRange(1, 1, 1, 10).setValues([['Code', 'Name', 'Unit', 'Price', 'VAT %', 'Category', 'Supplier', 'Active', 'Image', 'Specs']]);
  if (rows.length) sh.getRange(2, 1, rows.length, 10).setValues(rows);
}
const cat = (env, code) => env.sheetObjects('Catalog').find(r => r['Code'] === code);
const alertsText = env => env.state.uiLog.filter(l => l[0] === 'alert').map(l => l[1]).join('\n');
const histCount = (env, a) => env.sheetObjects('History').filter(h => h['Action'] === a).length;

function stagingForHappyPath(env) {
  const p = cat(env, 'VPP-001'), q = cat(env, 'PAN-002');
  return [
    ['VPP-001', p['Item Name'], p['Unit'], p['Unit Price'] + 100, '', '', '', '', '', ''],
    ['PAN-002', q['Item Name'], q['Unit'], q['Unit Price'], '', '', '', '', '', ''],
    ['NEW-1', 'New item', 'pcs', 7000, 0.08, 'Test', 'Sup', '', 'img.jpg', 'spec text']
  ];
}

test('import: outsider is refused and nothing changes', () => {
  const env = freshEnv({ userEmail: 'outsider@example.com' });
  env.menu('importCatalog');
  assert.match(alertsText(env), /Procurement/);
  assert.equal(env.sheetObjects('Catalog').length, 41);
  assert.equal(env.ss.getSheetByName('Catalog Import'), null);
});

test('import: no staging sheet -> created, friendly alert, catalog untouched', () => {
  const env = freshEnv();
  env.menu('importCatalog');
  assert.ok(env.ss.getSheetByName('Catalog Import'));
  assert.match(alertsText(env), /Catalog Import/);
  assert.equal(env.sheetObjects('Catalog').length, 41);
});

test('import: upserts, keeps missing items active when deactivate is declined, logs history', () => {
  const env = freshEnv();
  const before = cat(env, 'VPP-001')['Unit Price'];
  setStaging(env, stagingForHappyPath(env));
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  assert.equal(env.sheetObjects('Catalog').length, 42);
  assert.equal(cat(env, 'VPP-001')['Unit Price'], before + 100);
  assert.equal(cat(env, 'NEW-1')['Image'], 'img.jpg');
  assert.equal(cat(env, 'NEW-1')['Active'], true);
  assert.equal(env.sheetObjects('Catalog').filter(r => r['Active'] === false).length, 0);
  assert.equal(histCount(env, 'Catalog import'), 1);
  assert.equal(histCount(env, 'Price change'), 1);
});

test('import: re-running the same staging changes nothing', () => {
  const env = freshEnv();
  setStaging(env, stagingForHappyPath(env));
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  assert.equal(env.sheetObjects('Catalog').length, 42);
  assert.equal(histCount(env, 'Price change'), 1);
});

test('import: deactivate-missing YES deactivates absent codes only', () => {
  const env = freshEnv();
  setStaging(env, stagingForHappyPath(env));
  env.menu('importCatalog', [], [Button.OK, Button.YES]);
  const rows = env.sheetObjects('Catalog');
  assert.equal(rows.filter(r => r['Active'] === true).length, 3);
  assert.equal(rows.filter(r => r['Active'] === false).length, 39);
  assert.equal(cat(env, 'VPP-001')['Active'], true);
});

test('import: cancelling the preview changes nothing', () => {
  const env = freshEnv();
  setStaging(env, stagingForHappyPath(env));
  env.menu('importCatalog', [], [Button.CANCEL]);
  assert.equal(env.sheetObjects('Catalog').length, 41);
  assert.equal(histCount(env, 'Catalog import'), 0);
});

test('import: text starting with = is written with a leading apostrophe', () => {
  const env = freshEnv();
  setStaging(env, [['NEW-2', '=HYPERLINK("x")', 'pcs', 100, '', '', '', '', '', '']]);
  const sh = env.ss.getSheetByName('Catalog');
  const orig = sh.set.bind(sh);
  const written = [];
  sh.set = (r, c, v) => { written.push(v); orig(r, c, v); };
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  assert.ok(written.includes("'=HYPERLINK(\"x\")"));
  assert.equal(cat(env, 'NEW-2')['Item Name'], '=HYPERLINK("x")'); // stored as text
});

/* review fixes */
test('access: falls back to the effective user when the active user email is empty', () => {
  const env = freshEnv({ userEmail: '', effectiveEmail: 'procurement@example.com' });
  setStaging(env, stagingForHappyPath(env));
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  assert.equal(env.sheetObjects('Catalog').length, 42);
  const env2 = freshEnv({ userEmail: '', effectiveEmail: '' });
  env2.menu('importCatalog');
  assert.match(alertsText(env2), /Procurement/);
});

test('manifest requests the userinfo.email scope', () => {
  const m = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'appsscript.json'), 'utf8'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/userinfo.email'));
});

test('import: untouched catalog cells are never rewritten', () => {
  const env = freshEnv();
  env.ss.getSheetByName('Catalog').getRange(3, 10).setValue('10-12'); // row of an item that will not change
  const sh = env.ss.getSheetByName('Catalog');
  const orig = sh.set.bind(sh);
  const written = [];
  sh.set = (r, c, v) => { written.push([r, c]); orig(r, c, v); };
  const p = cat(env, 'VPP-001');
  setStaging(env, [['VPP-001', p['Item Name'], p['Unit'], p['Unit Price'] + 100, '', '', '', '', '', '']]);
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  assert.deepEqual(written, [[2, 4]]); // only VPP-001's price cell
});

test('import: a row with a bad price does not make its code "missing"', () => {
  const env = freshEnv();
  const p = cat(env, 'VPP-001');
  setStaging(env, [['VPP-001', p['Item Name'], p['Unit'], 'abc', '', '', '', '', '', '']]);
  env.menu('importCatalog', [], [Button.OK, Button.YES]);
  assert.equal(cat(env, 'VPP-001')['Active'], true);
});

test('import: deactivation is logged per code', () => {
  const env = freshEnv();
  setStaging(env, stagingForHappyPath(env));
  env.menu('importCatalog', [], [Button.OK, Button.YES]);
  assert.equal(histCount(env, 'Deactivated'), 39);
});

test('import: catalog edited while the preview is open -> aborted, nothing written', () => {
  const env = freshEnv();
  setStaging(env, stagingForHappyPath(env));
  const edit = () => { env.ss.getSheetByName('Catalog').getRange(2, 4).setValue(123); return Button.OK; };
  env.menu('importCatalog', [], [edit, Button.NO]);
  assert.equal(env.sheetObjects('Catalog').length, 41);
  assert.equal(histCount(env, 'Catalog import'), 0);
  assert.match(alertsText(env), /changed|thay đổi/i);
});

test('import: grows the sheet when the grid is full', () => {
  const env = freshEnv();
  const sh = env.ss.getSheetByName('Catalog');
  sh.maxRows = sh.data.length; // grid exactly full
  let grown = 0;
  const orig = sh.insertRowsAfter.bind(sh);
  sh.insertRowsAfter = (a, n) => { grown += n; orig(a, n); };
  setStaging(env, [['NEW-9', 'Item', 'pcs', 100, '', '', '', '', '', '']]);
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  assert.ok(grown >= 1);
});

test('planner: invalid VAT is reported; ambiguous or zero prices are handled', () => {
  const env = freshEnv();
  const row = (price, vat) => [['Z9', 'Zed', 'pcs', price, vat, '', '', '', '', '']];
  assert.equal(plan(env, row(100, 'abc'), CAT()).invalid.length, 1);
  assert.equal(plan(env, row(100, -8), CAT()).invalid.length, 1);
  assert.equal(plan(env, row('62.5', ''), CAT()).invalid.length, 1);
  assert.equal(plan(env, row('1,5', ''), CAT()).invalid.length, 1);
  assert.equal(plan(env, row(62.5, ''), CAT()).invalid.length, 1);
  assert.equal(plan(env, row('1.234.567', ''), CAT()).creates[0][3], 1234567);
  const z = plan(env, row(0, ''), CAT());
  assert.equal(z.creates[0][3], '');
  assert.equal(z.creates[0][7], false);
});

/* ---------------- catalog images ---------------- */
const IMG_ID = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4';
const imgUrl = id => 'https://lh3.googleusercontent.com/d/' + id + '=w400';
function imgEnv(extra = {}) {
  const env = freshEnv(Object.assign({ driveFolders: { FOLDER123456789012345: { files: [
    { name: 'p007_1.jpg', id: IMG_ID }, { name: 'P008_1.JPG', id: 'ZZZZZZZZZZZZZZZZZZZZZZ1' }, { name: 'p009_1.jpg', id: 'ZZZZZZZZZZZZZZZZZZZZZZ2', access: 'PRIVATE' }],
    folders: [{ files: [{ name: 'p010_1.jpg', id: 'ZZZZZZZZZZZZZZZZZZZZZZ3' }] }] } } }, extra));
  setStaging(env, [
    ['I-1', 'One', 'pcs', 100, '', '', '', 'Yes', 'p007_1.jpg', 'spec one'],
    ['I-2', 'Two', 'pcs', 100, '', '', '', 'Yes', 'p008_1.jpg', ''],
    ['I-3', 'Three', 'pcs', 100, '', '', '', 'Yes', 'p009_1.jpg', ''],
    ['I-4', 'Four', 'pcs', 100, '', '', '', 'Yes', 'p010_1.jpg', ''],
    ['I-5', 'Five', 'pcs', 100, '', '', '', 'Yes', 'nofile.jpg', ''],
    ['I-6', 'Six', 'pcs', 100, '', '', '', 'Yes', '', '']]);
  env.menu('importCatalog', [], [Button.OK, Button.NO]);
  const s = env.ss.getSheetByName('Settings');
  s.getDataRange().getValues().forEach((r, i) => { if (r[0] === 'IMAGE_FOLDER_ID') s.getRange(i + 1, 2).setValue('https://drive.google.com/drive/folders/FOLDER123456789012345?usp=sharing'); });
  return env;
}

test('images: outsider refused; blank folder setting explained', () => {
  const env = freshEnv({ userEmail: 'outsider@example.com' });
  env.menu('importImages');
  assert.match(alertsText(env), /Procurement/);
  const env2 = freshEnv();
  env2.menu('importImages');
  assert.match(alertsText(env2), /IMAGE_FOLDER_ID/);
  assert.ok(env2.sheetObjects('Settings').some(r => r['Key'] === 'IMAGE_FOLDER_ID'));
});

test('images: links matched files (case-insensitive, subfolders), reports missing, idempotent', () => {
  const env = imgEnv();
  env.menu('importImages', [], [Button.OK]);
  assert.equal(cat(env, 'I-1')['Image'], imgUrl(IMG_ID));
  assert.equal(cat(env, 'I-2')['Image'], imgUrl('ZZZZZZZZZZZZZZZZZZZZZZ1'));
  assert.equal(cat(env, 'I-3')['Image'], imgUrl('ZZZZZZZZZZZZZZZZZZZZZZ2'));
  assert.equal(cat(env, 'I-4')['Image'], imgUrl('ZZZZZZZZZZZZZZZZZZZZZZ3'));
  assert.equal(cat(env, 'I-5')['Image'], 'nofile.jpg');
  assert.equal(cat(env, 'I-6')['Image'], '');
  assert.match(alertsText(env), /nofile\.jpg/);
  assert.equal(histCount(env, 'Images linked'), 1);
  env.menu('importImages', [], [Button.OK]);
  assert.equal(histCount(env, 'Images linked'), 1); // nothing new to link -> no new log row
});

test('images: cancel writes nothing; unknown folder gives a friendly alert', () => {
  const env = imgEnv();
  env.menu('importImages', [], [Button.CANCEL]);
  assert.equal(cat(env, 'I-1')['Image'], 'p007_1.jpg');
  const s = env.ss.getSheetByName('Settings');
  s.getDataRange().getValues().forEach((r, i) => { if (r[0] === 'IMAGE_FOLDER_ID') s.getRange(i + 1, 2).setValue('NOSUCHFOLDER1234567890'); });
  env.menu('importImages');
  assert.match(alertsText(env), /IMAGE_FOLDER_ID/);
  assert.match(alertsText(env), /No item with the given ID/); // the underlying error is shown
});

test('images: a permission error explains how to fix the permission', () => {
  const env = imgEnv();
  env.ctx.DriveApp.getFolderById = () => { throw new Error('You do not have permission to call DriveApp.getFolderById. Required permissions: https://www.googleapis.com/auth/drive.readonly'); };
  env.menu('importImages');
  assert.match(alertsText(env), /appsscript\.json/);
  assert.match(alertsText(env), /drive\.readonly/);
});

test('boot data: image and specs only for valid lh3 links', () => {
  const env = imgEnv();
  env.menu('importImages', [], [Button.OK]);
  env.ss.getSheetByName('Catalog').getRange(env.sheetObjects('Catalog').findIndex(r => r['Code'] === 'I-4') + 2, 9).setValue('javascript:alert(1)');
  const boot = env.call('getBootData');
  const b = c => boot.catalog.find(x => x.code === c);
  assert.equal(b('I-1').image, imgUrl(IMG_ID));
  assert.equal(b('I-1').specs, 'spec one');
  assert.equal(b('I-4').image, '');
  assert.equal(b('I-5').image, '');
  assert.equal(b('VPP-001').image, '');
});

test('boot data works with an old 8-column Catalog sheet', () => {
  const env = freshEnv();
  const sh = env.ss.getSheetByName('Catalog');
  sh.data.forEach(r => { r.length = 8; });
  assert.equal(env.call('getBootData').catalog.length, 41);
});

test('manifest requests drive.readonly', () => {
  const m = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'appsscript.json'), 'utf8'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/drive.readonly'));
});
