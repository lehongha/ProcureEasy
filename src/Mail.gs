/**
 * Email: quota-aware sending, queue, bilingual templates.
 * Free Gmail accounts can send ~100 emails/day from scripts. Anything that
 * cannot be sent now goes to the "Mail Queue" sheet and is retried hourly.
 */

function sendMail_(to, subject, html, opts) {
  opts = opts || {};
  to = normalizeEmails_(to);
  if (!to) return false;
  var recipients = to.split(',').length;
  var reserve = opts.high ? 0 : (Number(setting_('EMAIL_RESERVE', 15)) || 0);
  var left = 0;
  try { left = MailApp.getRemainingDailyQuota(); } catch (e) { left = 0; }
  if (left - recipients < reserve) {
    if (!opts.noQueue) queueMail_(to, subject, html);
    return false;
  }
  try {
    MailApp.sendEmail({ to: to, subject: subject, htmlBody: html, name: senderName_() });
    return true;
  } catch (err) {
    console.error('sendMail failed: ' + err);
    if (!opts.noQueue) queueMail_(to, subject, html);
    return false;
  }
}

function queueMail_(to, subject, html) {
  var sh = sheetIfExists_(SH.MAILQ);
  if (!sh) return;
  sh.appendRow([new Date(), to, subject, String(html).slice(0, 45000), 'Queued', '']);
}

/** Hourly trigger (also available from the menu). */
function flushMailQueue(e) {
  if (!isTrigger_(e) && !hasUi_()) throw new Error('Not allowed');
  var sh = sheetIfExists_(SH.MAILQ);
  if (!sh || sh.getLastRow() < 2) { if (hasUi_() && !isTrigger_(e)) SpreadsheetApp.getUi().alert('Không có email đang chờ / No queued emails.'); return; }
  var reserve = Number(setting_('EMAIL_RESERVE', 15)) || 0;
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  var sent = 0, left = MailApp.getRemainingDailyQuota();
  for (var i = 0; i < data.length; i++) {
    if (data[i][4] !== 'Queued') continue;
    var to = String(data[i][1]);
    var n = to.split(',').length;
    if (left - n < Math.min(reserve, 5)) break;
    try {
      MailApp.sendEmail({ to: to, subject: String(data[i][2]), htmlBody: String(data[i][3]), name: senderName_() });
      sh.getRange(i + 2, 5, 1, 2).setValues([['Sent', new Date()]]);
      sent++; left -= n;
    } catch (err) {
      sh.getRange(i + 2, 5).setValue('Error: ' + String(err).slice(0, 200));
    }
  }
  if (hasUi_() && !isTrigger_(e)) SpreadsheetApp.getUi().alert('Đã gửi ' + sent + ' email / Sent ' + sent + ' emails. Còn lại hạn mức / Quota left: ' + MailApp.getRemainingDailyQuota());
}

/* ---------------- templates ---------------- */

function stLabel_(st) {
  return (ST_VI[st] || st) + ' / ' + st;
}

function senderName_() {
  return String(setting_('SENDER_NAME', '') || brandName_()).replace(/["<>]/g, '').slice(0, 80);
}

function emailBrandHtml_() {
  var logo = brandLogo_();
  var mark = logo.type === 'img'
    ? '<img src="' + esc_(logo.src) + '" alt="" height="22" style="height:22px;max-width:80px;vertical-align:middle;margin-right:8px;border:0">'
    : '<span style="margin-right:6px">' + esc_(logo.text) + '</span>';
  return '<div style="font-size:12px;font-weight:normal;opacity:.85;margin-bottom:4px">' + mark + esc_(brandName_()) + '</div>';
}

function emailLayout_(heading, body) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2933;max-width:720px">' +
    '<div style="background:#0f5132;color:#fff;padding:14px 18px;border-radius:8px 8px 0 0;font-size:17px;font-weight:bold">' + emailBrandHtml_() + heading + '</div>' +
    '<div style="border:1px solid #d9e2ec;border-top:0;padding:18px;border-radius:0 0 8px 8px">' + body +
    '<p style="color:#7b8794;font-size:12px;margin-top:24px">Email tự động từ ' + esc_(brandName_()) + ' — vui lòng không trả lời.<br>' +
    'Automated email from ' + esc_(brandName_()) + ' — please do not reply.</p></div></div>';
}

function bi_(vi, en) {
  return '<p style="margin:0 0 4px">' + vi + '</p><p style="margin:0 0 14px;color:#52606d"><i>' + en + '</i></p>';
}

function button_(href, label) {
  return '<p style="margin:18px 0"><a href="' + esc_(href) + '" style="background:#0f5132;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block;font-weight:bold">' + label + '</a></p>';
}

function summaryHtml_(req) {
  var rows = [
    ['Mã yêu cầu / Request ID', '<b>' + esc_(req.id) + '</b>'],
    ['Bộ phận / Department', esc_(req.department)],
    ['Người yêu cầu / Requester', esc_(req.requesterName) + ' &lt;' + esc_(req.requesterEmail) + '&gt;'],
    ['Ngày cần hàng / Needed by', esc_(fmtDate_(req.neededBy, 'dd/MM/yyyy')) + (req.urgent ? ' <b style="color:#c62828">GẤP / URGENT</b>' : '')],
    ['Tổng (gồm VAT) / Total incl. VAT', '<b>' + fmtMoney_(req.total) + ' đ</b>'],
    ['Trạng thái / Status', esc_(stLabel_(req.status))]
  ];
  if (req.note) rows.push(['Ghi chú / Note', esc_(req.note)]);
  return '<table style="border-collapse:collapse;margin-bottom:14px">' + rows.map(function (r) {
    return '<tr><td style="padding:4px 12px 4px 0;color:#52606d;vertical-align:top">' + r[0] + '</td><td style="padding:4px 0">' + r[1] + '</td></tr>';
  }).join('') + '</table>';
}

function itemsHtml_(lines) {
  var th = 'style="background:#f0f4f8;text-align:left;padding:6px 8px;border:1px solid #d9e2ec;font-size:13px"';
  var td = 'style="padding:6px 8px;border:1px solid #d9e2ec;font-size:13px"';
  var tdr = 'style="padding:6px 8px;border:1px solid #d9e2ec;font-size:13px;text-align:right"';
  var body = lines.map(function (l, i) {
    return '<tr><td ' + td + '>' + (i + 1) + '</td><td ' + td + '>' + esc_(l.name) + (l.note ? '<br><span style="color:#7b8794">' + esc_(l.note) + '</span>' : '') +
      '</td><td ' + td + '>' + esc_(l.unit) + '</td><td ' + tdr + '>' + l.qty + '</td><td ' + tdr + '>' + fmtMoney_(l.price) +
      '</td><td ' + tdr + '>' + fmtMoney_(l.totalVat) + '</td></tr>';
  }).join('');
  return '<table style="border-collapse:collapse;width:100%;margin-bottom:10px"><tr><th ' + th + '>#</th><th ' + th + '>Mặt hàng / Item</th><th ' + th +
    '>ĐVT / Unit</th><th ' + th + '>SL / Qty</th><th ' + th + '>Đơn giá / Price</th><th ' + th + '>Tổng có VAT / Total</th></tr>' + body + '</table>';
}

/* ---------------- notifications ---------------- */

function notifySubmitted_(req, lines, token) {
  var link = requestLink_(req.id, token);
  var pending = req.status === ST.PENDING;
  var body = bi_('Phòng Mua hàng đã nhận yêu cầu của bạn.' + (pending ? ' Yêu cầu vượt hạn mức nên đang <b>chờ trưởng bộ phận phê duyệt</b>.' : ''),
    'Procurement has received your request.' + (pending ? ' It is above the approval limit and is <b>waiting for your department head</b>.' : '')) +
    summaryHtml_(req) + itemsHtml_(lines) +
    button_(link, 'Xem / Sửa / Hủy / Đặt lại — View / Edit / Cancel / Reorder') +
    bi_('Bạn có thể sửa hoặc hủy cho đến khi Phòng Mua hàng bắt đầu xử lý. Hãy giữ email này để dùng link trên.',
      'You can edit or cancel until Procurement starts processing. Keep this email for the link above.');
  return sendMail_(req.requesterEmail, '[' + req.id + '] Đã nhận yêu cầu mua hàng / Purchase request received',
    emailLayout_('Đã nhận yêu cầu ' + esc_(req.id) + ' / Request received', body), { high: true });
}

function notifyApprover_(req, lines, approvalToken) {
  var head = headEmailFor_(req.department);
  var to = head || normalizeEmails_(setting_('PROCUREMENT_EMAILS', ''));
  if (!to) { logHistory_(req.id, 'Email skipped', 'system', 'No department head email for ' + req.department); return false; }
  var link = approvalLink_(req.id, approvalToken);
  var body = (head ? '' : bi_('<b style="color:#c62828">Bộ phận chưa có email trưởng bộ phận — gửi tới Phòng Mua hàng.</b>',
    '<b style="color:#c62828">No head email set for this department — sent to Procurement instead.</b>')) +
    bi_('Yêu cầu dưới đây có tổng vượt ' + fmtMoney_(threshold_()) + ' đ và cần anh/chị phê duyệt.',
      'The request below exceeds ' + fmtMoney_(threshold_()) + ' VND and needs your approval.') +
    summaryHtml_(req) + itemsHtml_(lines) + button_(link, 'Phê duyệt / Từ chối — Approve / Reject');
  return sendMail_(to, '[' + req.id + '] Cần phê duyệt / Approval needed — ' + fmtMoney_(req.total) + ' đ',
    emailLayout_('Cần phê duyệt ' + esc_(req.id) + ' / Approval needed', body), { high: true });
}

function notifyDecision_(r, status, note) {
  var ok = status === ST.NEW;
  var body = bi_(ok ? 'Yêu cầu của bạn đã được <b>phê duyệt</b> và chuyển tới Phòng Mua hàng.' : 'Yêu cầu của bạn đã bị <b>từ chối</b>.',
    ok ? 'Your request was <b>approved</b> and sent to Procurement.' : 'Your request was <b>rejected</b>.') +
    (note ? '<p><b>Ghi chú / Note:</b> ' + esc_(note) + '</p>' : '') +
    summaryHtml_({ id: r.id, department: r.department, requesterName: r.requesterName, requesterEmail: r.requesterEmail,
      neededBy: r.neededBy, urgent: r.urgent, total: r.total, status: status }) +
    button_(requestLink_(r.id, r.token), 'Xem yêu cầu / View request');
  return sendMail_(r.requesterEmail, '[' + r.id + '] ' + (ok ? 'Đã phê duyệt / Approved' : 'Bị từ chối / Rejected'),
    emailLayout_(esc_(r.id) + ' — ' + esc_(stLabel_(status)), body), { high: true });
}

function notifyStatus_(r, status) {
  var body = bi_('Trạng thái yêu cầu của bạn đã chuyển sang <b>' + esc_(ST_VI[status] || status) + '</b>.',
    'Your request status changed to <b>' + esc_(status) + '</b>.') +
    (r.procurementNote ? '<p><b>Ghi chú mua hàng / Procurement note:</b> ' + esc_(r.procurementNote) + '</p>' : '') +
    summaryHtml_({ id: r.id, department: r.department, requesterName: r.requesterName, requesterEmail: r.requesterEmail,
      neededBy: r.neededBy, urgent: r.urgent, total: r.total, status: status }) +
    button_(requestLink_(r.id, r.token), 'Xem yêu cầu / View request');
  return sendMail_(r.requesterEmail, '[' + r.id + '] ' + stLabel_(status),
    emailLayout_(esc_(r.id) + ' — ' + esc_(stLabel_(status)), body));
}

/** One email per requester for a batch status change. reqs: array of request objects. */
function notifyBatchStatus_(reqs, status) {
  var byEmail = {};
  reqs.forEach(function (r) { if (r.requesterEmail) (byEmail[r.requesterEmail.toLowerCase()] = byEmail[r.requesterEmail.toLowerCase()] || []).push(r); });
  var sent = 0, queued = 0;
  Object.keys(byEmail).forEach(function (email) {
    var list = byEmail[email];
    var rows = list.map(function (r) {
      return '<tr><td style="padding:6px 8px;border:1px solid #d9e2ec"><a href="' + esc_(requestLink_(r.id, r.token)) + '">' + esc_(r.id) +
        '</a></td><td style="padding:6px 8px;border:1px solid #d9e2ec">' + esc_(r.department) +
        '</td><td style="padding:6px 8px;border:1px solid #d9e2ec;text-align:right">' + fmtMoney_(r.total) + ' đ</td></tr>';
    }).join('');
    var body = bi_('Các yêu cầu sau đã chuyển sang <b>' + esc_(ST_VI[status] || status) + '</b>:',
      'The following requests are now <b>' + esc_(status) + '</b>:') +
      '<table style="border-collapse:collapse">' + rows + '</table>';
    var subject = (list.length === 1 ? '[' + list[0].id + '] ' : '[' + list.length + ' yêu cầu / requests] ') + stLabel_(status);
    if (sendMail_(email, subject, emailLayout_(esc_(stLabel_(status)), body))) sent++; else queued++;
  });
  return { sent: sent, queued: queued };
}

function notifyProcurementCancel_(r, reason) {
  var to = normalizeEmails_(setting_('PROCUREMENT_EMAILS', ''));
  if (!to) return false;
  var body = bi_('Người yêu cầu muốn <b>hủy</b> một yêu cầu đang xử lý (' + esc_(ST_VI[r.status] || r.status) + ').',
    'The requester wants to <b>cancel</b> a request that is already ' + esc_(r.status) + '.') +
    '<p><b>Lý do / Reason:</b> ' + esc_(reason) + '</p>' + summaryHtml_(r) +
    bi_('Trong sheet Requests: đổi Status thành <b>Cancelled</b> để chấp nhận, hoặc về <b>' + esc_(r.status) + '</b> để từ chối hủy (người yêu cầu sẽ nhận email).',
      'In the Requests sheet: set Status to <b>Cancelled</b> to accept, or back to <b>' + esc_(r.status) + '</b> to decline (the requester is emailed).');
  return sendMail_(to, '[' + r.id + '] Yêu cầu hủy / Cancellation requested', emailLayout_('Yêu cầu hủy ' + esc_(r.id) + ' / Cancellation requested', body));
}

function notifyProcurementMessage_(r, message) {
  var to = normalizeEmails_(setting_('PROCUREMENT_EMAILS', ''));
  if (!to) return false;
  var body = '<p><b>' + esc_(r.requesterName) + '</b> (' + esc_(r.department) + '):</p>' +
    '<blockquote style="border-left:3px solid #0f5132;margin:0 0 14px;padding:6px 12px;background:#f0f4f8">' + esc_(message) + '</blockquote>' +
    summaryHtml_(r);
  return sendMail_(to, '[' + r.id + '] Tin nhắn từ người yêu cầu / Message from requester', emailLayout_('Tin nhắn ' + esc_(r.id) + ' / Message', body));
}
