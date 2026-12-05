/**
 * Local preview: serves dist/Index.html backed by the mocked Apps Script server.
 * Run: node build.js && node test/preview-server.js   then open http://localhost:8787
 * Emails "sent" are listed at /outbox, sheets at /sheet/<Name>, PO sheets at /sheets.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createEnv } = require('./gas-mock');

const PORT = Number(process.env.PORT || 8787);
const env = createEnv({ url: `http://localhost:${PORT}/` });
env.menu('setup');
const s = env.ss.getSheetByName('Settings');
s.getDataRange().getValues().forEach((r, i) => {
  if (r[0] === 'PROCUREMENT_EMAILS') s.getRange(i + 1, 2).setValue('procurement@example.com');
  if (r[0] === 'COMPANY_NAME') s.getRange(i + 1, 2).setValue('Demo Company');
  if (r[0] === 'LOGO' && process.env.LOGO) s.getRange(i + 1, 2).setValue(process.env.LOGO);
  if (r[0] === 'SYSTEM_NAME' && process.env.SYSTEM_NAME) s.getRange(i + 1, 2).setValue(process.env.SYSTEM_NAME);
});
if (process.env.PREVIEW_IMAGES) { // demo: first 3 catalog items get an image link (a data-URI-free placeholder) and specs
  const c = env.ss.getSheetByName('Catalog');
  for (let i = 0; i < 3; i++) {
    c.getRange(2 + i, 9).setValue('https://lh3.googleusercontent.com/d/DEMOIMAGEID' + i + 'abcdefghij=w400');
    c.getRange(2 + i, 10).setValue('Demo specs: size A4, 80gsm, 500 sheets per ream, white');
  }
}
env.ss.getSheetByName('Departments').getRange(2, 3).setValue('head.hanoi@example.com');

const SHIM = `<script>
window.google = { script: { run: (function make(ok, fail) {
  return new Proxy({}, { get: function (_, fn) {
    if (fn === 'withSuccessHandler') return function (f) { return make(f, fail); };
    if (fn === 'withFailureHandler') return function (f) { return make(ok, f); };
    return function () {
      var args = Array.prototype.slice.call(arguments);
      fetch('/api/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
        .then(function (r) { return r.json(); })
        .then(function (j) { setTimeout(function () { if (j.error) { fail && fail(new Error(j.error)); } else { ok && ok(j.result); } }, 250); });
    };
  } });
})(null, null) } };
</script>`;

function page(query) {
  const p = Object.fromEntries(new URLSearchParams(query));
  const boot = { view: p.view || (p.id ? 'request' : 'new'), id: p.id || '', token: p.t || '', approvalToken: p.a || '', baseUrl: `http://localhost:${PORT}/`, brand: env.call('brand_') };
  let html = fs.readFileSync(path.join(__dirname, '..', 'dist', 'Index.html'), 'utf8');
  html = html.replace('<?!= boot ?>', JSON.stringify(boot).replace(/</g, '\\u003c'));
  return html.replace('<script>var BOOT', SHIM + '<script>var BOOT');
}

function table(name) {
  const sh = env.ss.getSheetByName(name);
  if (!sh) return 'no sheet';
  const rows = sh.getDataRange().getValues();
  const cell = v => (v instanceof Date ? v.toISOString() : String(v)).replace(/</g, '&lt;');
  return '<table border=1 cellpadding=3 style="border-collapse:collapse;font:12px Arial">' + rows.map(r => '<tr>' + r.map(v => '<td>' + cell(v) + '</td>').join('') + '</tr>').join('') + '</table>';
}

http.createServer((req, res) => {
  const [p, q] = req.url.split('?');
  if (req.method === 'POST' && p.startsWith('/api/')) {
    let body = '';
    req.on('data', c => (body += c));
    req.on('end', () => {
      const fn = p.slice(5);
      let out;
      try {
        if (fn.endsWith('_') || typeof env.ctx[fn] !== 'function') throw new Error('Unknown function ' + fn);
        out = { result: env.call(fn, ...JSON.parse(body || '[]')) };
      } catch (e) { out = { error: e.message }; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (p === '/admin/consolidate') { env.menu('createConsolidatedSheet', [''], ['YES']); res.end('ok'); return; }
  if (p === '/admin/ordered') { const n = (env.ss.getSheets().find(x => /^PO /.test(x.getName())) || {}).name; env.menu('markBatchOrdered', [n], ['YES']); res.end('ok ' + n); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (p === '/outbox') return res.end('<meta charset=utf-8>' + env.outbox.map(m => `<h3>To: ${m.to} — ${m.subject}</h3>${m.htmlBody}<hr>`).join(''));
  if (p === '/sheets') return res.end('<meta charset=utf-8>' + env.ss.getSheets().map(x => `<a href="/sheet/${encodeURIComponent(x.getName())}">${x.getName()}</a>`).join(' | '));
  if (p.startsWith('/sheet/')) return res.end('<meta charset=utf-8>' + table(decodeURIComponent(p.slice(7))));
  res.end(page(q || ''));
}).listen(PORT, () => console.log(`Preview on http://localhost:${PORT}`));
