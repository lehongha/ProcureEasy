/**
 * Procurement Request System — Google Apps Script
 * Config & constants.
 */
var TZ = 'Asia/Ho_Chi_Minh';

var SH = {
  SETTINGS: 'Settings',
  DEPTS: 'Departments',
  CATALOG: 'Catalog',
  REQ: 'Requests',
  ITEMS: 'Items',
  HIST: 'History',
  MAILQ: 'Mail Queue',
  AREQ: 'Archive_Requests',
  AITEMS: 'Archive_Items'
};

var IMPORT_PRICE_ALERT_PCT = 0.30; // catalog import: flag price changes above this fraction
var CATALOG_IMPORT_SHEET = 'Catalog Import';

var HEADERS = {};
HEADERS[SH.SETTINGS] = ['Key', 'Value', 'Description'];
HEADERS[SH.DEPTS] = ['Department', 'Head Name', 'Head Email', 'Active'];
HEADERS[SH.CATALOG] = ['Code', 'Item Name', 'Unit', 'Unit Price', 'VAT %', 'Category', 'Supplier', 'Active', 'Image', 'Specs'];
HEADERS[CATALOG_IMPORT_SHEET] = ['Code', 'Name', 'Unit', 'Price', 'VAT %', 'Category', 'Supplier', 'Active', 'Image', 'Specs'];
HEADERS[SH.REQ] = [
  'Request ID', 'Created At', 'Updated At', 'Department', 'Requester Name', 'Requester Email',
  'Needed By', 'Urgent', 'Requester Note', 'Lines', 'Subtotal', 'VAT Amount', 'Total With VAT',
  'Status', 'Approval', 'Approved By', 'Approved At', 'Handled By', 'Procurement Note',
  'Cancel Reason', 'Status Before Cancel', 'Consolidated In', 'Reorder Of', 'Token', 'Approval Token'
];
HEADERS[SH.ITEMS] = [
  'Request ID', 'Line', 'Item Code', 'Item Name', 'Unit', 'Qty', 'Unit Price', 'Amount',
  'VAT %', 'Total With VAT', 'Department', 'Custom Item', 'Line Note', 'Supplier'
];
HEADERS[SH.HIST] = ['Time', 'Request ID', 'Action', 'By', 'Details'];
HEADERS[SH.MAILQ] = ['Queued At', 'To', 'Subject', 'Html Body', 'Status', 'Sent At'];
HEADERS[SH.AREQ] = HEADERS[SH.REQ];
HEADERS[SH.AITEMS] = HEADERS[SH.ITEMS];

var ST = {
  PENDING: 'Pending Approval',
  NEW: 'New',
  PROCESSING: 'Processing',
  ORDERED: 'Ordered',
  DELIVERED: 'Delivered',
  REJECTED: 'Rejected',
  CANCEL_REQ: 'Cancel Requested',
  CANCELLED: 'Cancelled'
};
var ALL_STATUSES = [ST.PENDING, ST.NEW, ST.PROCESSING, ST.ORDERED, ST.DELIVERED, ST.REJECTED, ST.CANCEL_REQ, ST.CANCELLED];
var ST_VI = {
  'Pending Approval': 'Chờ duyệt',
  'New': 'Mới',
  'Processing': 'Đang xử lý',
  'Ordered': 'Đã đặt hàng',
  'Delivered': 'Đã giao',
  'Rejected': 'Bị từ chối',
  'Cancel Requested': 'Chờ hủy',
  'Cancelled': 'Đã hủy'
};
var EDITABLE_ST = [ST.PENDING, ST.NEW];        // requester may edit
var CANCEL_DIRECT_ST = [ST.PENDING, ST.NEW];   // requester cancels immediately
var CANCEL_ASK_ST = [ST.PROCESSING, ST.ORDERED]; // requester asks, Procurement decides
var FINAL_ST = [ST.DELIVERED, ST.REJECTED, ST.CANCELLED];

var APPROVAL = { NONE: 'Not required', PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected' };

var MAX_LINES = 60;

function idxMap_(h) {
  var m = {};
  for (var i = 0; i < h.length; i++) m[h[i]] = i;
  return m;
}
var RI = idxMap_(HEADERS[SH.REQ]);
var II = idxMap_(HEADERS[SH.ITEMS]);

var DEFAULT_SETTINGS = [
  ['SYSTEM_NAME', 'ProcureEasy', 'Tên hệ thống (trang web, menu, email) / System name (web page, menu, emails)'],
  ['LOGO', '🛒', 'Logo: 1 emoji, hoặc link ảnh https / link Google Drive đã chia sẻ "Bất kỳ ai có link" / An emoji, or an https image link / Google Drive link shared "Anyone with the link"'],
  ['COMPANY_NAME', 'Công ty', 'Tên hiển thị trên trang yêu cầu / Name shown on the request page'],
  ['APPROVAL_THRESHOLD', 100000000, 'Tổng tiền (gồm VAT) VƯỢT mức này cần trưởng bộ phận duyệt / Total incl. VAT ABOVE this needs department head approval'],
  ['DEFAULT_VAT', 0.08, 'VAT mặc định cho hàng ngoài danh mục / Default VAT for items not in the catalog'],
  ['PROCUREMENT_EMAILS', '', 'Email phòng Mua hàng nhận thông báo, cách nhau dấu phẩy / Procurement emails for notifications, comma separated'],
  ['WEB_APP_URL', '', 'Dán link Web app sau khi Deploy / Paste the Web app URL after deploying'],
  ['NOTIFY_STATUSES', 'Ordered,Delivered,Rejected,Cancelled', 'Trạng thái sẽ gửi email cho người yêu cầu / Statuses that email the requester'],
  ['DIGEST_HOUR', 8, 'Giờ gửi báo cáo hằng ngày (0-23) — chạy lại Setup sau khi đổi / Daily digest hour — re-run Setup after changing'],
  ['EMAIL_RESERVE', 15, 'Số email/ngày giữ lại cho email quan trọng / Daily emails kept in reserve for important mail'],
  ['IMAGE_FOLDER_ID', '', 'Link hoặc ID thư mục Google Drive chứa ảnh danh mục (chia sẻ "Bất kỳ ai có link") / Link or ID of the Drive folder with catalog images (shared "Anyone with the link")'],
  ['SENDER_NAME', '', 'Tên người gửi email, để trống = SYSTEM_NAME / Email sender name, blank = SYSTEM_NAME']
];
