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
