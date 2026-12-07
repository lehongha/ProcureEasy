# Setup guide

*Phiên bản tiếng Việt: [SETUP_GUIDE.vi.md](SETUP_GUIDE.vi.md)*

The system runs entirely free on Google Sheets + Apps Script.

Time: ~30 minutes.

---

## 1. Create a shared account (recommended)

Create a dedicated Gmail for Procurement, e.g. `procurement.company@gmail.com`. Do every step below with this account. Notification emails are sent from it, and nothing is lost when someone leaves. Share the Google Sheet (Editor) with Procurement members.

## 2. Create the Sheet and paste the code

1. Go to sheets.google.com → create a blank spreadsheet named `Purchase Requests`.
2. Menu **Extensions → Apps Script**.
3. In `Code.gs`: delete everything and paste the whole of **`dist/Code.gs`**.
4. Click **+** next to "Files" → **HTML** → name it exactly `Index` → paste **`dist/Index.html`**.
5. Gear icon **Project Settings** → tick **"Show appsscript.json manifest file"** → back in the Editor, open `appsscript.json` and paste **`dist/appsscript.json`**.
6. Click **Save** (Ctrl+S).

> **Can't open Apps Script?** The error "Sorry, unable to open the file at this time" is usually caused by the browser being signed in to several Google accounts. Try opening the Sheet in an Incognito window signed in to just one account.

## 3. Run setup

1. Go back to the Sheet and reload (F5). The **🛒 Procurement** menu appears.
2. Choose **First-time setup**. Google asks for permissions: **Continue** → pick the account → if you see "Google hasn't verified this app": **Advanced → Go to … (unsafe)** → **Allow**. (It is your own script.) Run **First-time setup** again if needed.
3. Setup creates these sheets: `Requests`, `Items`, `Catalog`, `Departments`, `Settings`, `History`, `Mail Queue`, pre-filled with 10 sample departments and 41 sample items. Replace them with your own.

## 4. Fill in your data

| Sheet | Details |
|---|---|
| **Settings** | `PROCUREMENT_EMAILS`: Procurement emails (comma separated). `COMPANY_NAME`. `APPROVAL_THRESHOLD` is preset to 100,000,000. |
| **Settings** (optional) | `SYSTEM_NAME`: system name, default **ProcureEasy**. `LOGO`: one emoji (e.g. 📦) or an `https://…` image link; a Google Drive link works if shared *Anyone with the link*. Changes show on the next page load; the menu updates when the Sheet is reopened. |
| **Departments** | Add the 2 missing departments. Enter each **head's email** (used to approve requests > 100M). Untick `Active` to hide one. |
| **Catalog** | Paste the full catalog. Each item needs a unique **Code**, **Item Name**, **Unit**, **Unit Price**. Blank `VAT %` = 8%. Untick `Active` to retire an item. Prices can change any time; existing requests keep the price at submission. |

**Protect the Catalog sheet (recommended).** Anyone with edit access to the Google Sheet can change `Catalog` (and every other sheet). To limit catalog edits to Procurement: open the `Catalog` tab → right-click the tab → **Protect sheet** → **Set permissions** → **Restrict who can edit this range** → **Only you** or **Custom** and add the Procurement emails. The **Import catalog** menu is already limited to `PROCUREMENT_EMAILS` and the Sheet owner. Procurement may still make small fixes directly in `Catalog` (price, name, `Active`); use **Import catalog** for a whole supplier price list, because it shows a preview and logs price changes in `History`.

## 5. Publish the request page

1. In Apps Script: **Deploy → New deployment** → gear icon → **Web app**.
2. *Execute as*: **Me**. *Who has access*: **Anyone** → **Deploy**.
3. Copy the **Web app URL** (ends with `/exec`) → paste into **Settings → WEB_APP_URL**.
4. Open the link, submit a test request, check the confirmation email.
5. Share the link with the 15 departments (pin it in group chat, email, or print a QR code).

> When updating code later: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The link stays the same.

---

# How to use

## Departments

- **New request:** choose department and needed-by date, type to search the catalog, add several lines. For items not in the catalog, type the name and enter a unit and estimated price.
- After submitting, the requester gets an **email with a private link** to check status, **edit, cancel, reorder**.

| Status | Edit | Cancel |
|---|---|---|
| Pending Approval, New | ✅ | ✅ immediately |
| Processing, Ordered | ❌ (send a message) | Request it, Procurement decides |
| Delivered, Rejected, Cancelled | ❌ | ❌ |

**Reorder** is always available: it creates a new request from an old one.

## Approval (> 100,000,000 incl. VAT)

The department head gets an email with **Approve / Reject**. Rejecting requires a reason. If the requester edits while pending, the old link stops working and a new approval email is sent.

## Procurement

1. **Track:** each row in the **Requests** sheet is one request. Filter by `Status`, `Department`, `Needed By`. Fill `Handled By` / `Procurement Note` as needed. Line items are in **Items**.
2. **Consolidate (e.g. the 1st of each month):** menu **Consolidate orders** → enter a cut-off date (or blank) → **YES** creates sheet `PO dd-mm-yyyy` in a ready-to-order layout (by department, green total rows, VAT) + a **summary by item & supplier** for ordering. Requests become **Processing** (locked). **NO** = preview only.
3. **Ordered / delivered:** open the PO sheet → **Mark batch Ordered** / **Mark batch Delivered**. Each requester gets **one combined email**.
4. **Single request:** change the `Status` cell in Requests; the requester is emailed for Ordered, Delivered, Rejected, Cancelled.
5. **Cancellation requests:** `Status = Cancel Requested`. Accept: set to `Cancelled`. Decline: set back to the value in `Status Before Cancel`.
6. **Daily digest** sent at 08:00 to `PROCUREMENT_EMAILS`: new requests, cancellations, overdue, long-pending approvals, messages.
7. **Archive** (quarterly): menu **Archive closed requests** moves closed requests to `Archive_*` sheets to keep things fast. Old links still work.

> ⚠️ Don't rename, insert or delete columns in `Requests`, `Items`, `Catalog`, `Departments`. You may add columns **after the last column**, create filter views, change colours.

---

# Limits to know

- **Email:** free Gmail sends ~**100 emails/day** from scripts. Confirmation and approval emails get priority; status emails over the limit go to **Mail Queue** and are retried hourly. Check with **Check email quota**.
- **Security:** anyone with the page link can submit (no Google account needed). Each request has its own secret link; lookup needs ID + email. Don't share the page link outside the company.
- **Capacity:** 500 requests/month works fine; archive quarterly to keep the sheet fast.
