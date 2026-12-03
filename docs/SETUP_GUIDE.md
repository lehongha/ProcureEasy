# Hướng dẫn cài đặt / Setup guide

Hệ thống chạy hoàn toàn miễn phí trên Google Sheets + Apps Script.
The system runs entirely free on Google Sheets + Apps Script.

Thời gian / Time: ~30 phút / minutes.

---

## 1. Tạo tài khoản dùng chung / Create a shared account (khuyến nghị / recommended)

**VI:** Tạo một Gmail riêng cho phòng Mua hàng, ví dụ `muahang.tencongty@gmail.com`. Mọi bước dưới đây làm bằng tài khoản này. Email thông báo sẽ được gửi từ tài khoản này, và dữ liệu không bị mất khi nhân viên nghỉ việc. Chia sẻ Google Sheet (quyền Editor) cho các thành viên phòng Mua hàng.

**EN:** Create a dedicated Gmail for Procurement, e.g. `procurement.company@gmail.com`. Do every step below with this account. Notification emails are sent from it, and nothing is lost when someone leaves. Share the Google Sheet (Editor) with Procurement members.

## 2. Tạo Google Sheet và dán code / Create the Sheet and paste the code

1. **VI:** Vào sheets.google.com → tạo bảng tính mới, đặt tên `Yêu cầu mua hàng`.
   **EN:** Go to sheets.google.com → create a blank spreadsheet named `Purchase Requests`.
2. **VI:** Menu **Tiện ích mở rộng → Apps Script** (Extensions → Apps Script).
3. **VI:** Trong file `Code.gs`: xóa hết nội dung, dán toàn bộ nội dung file **`dist/Code.gs`**.
   **EN:** In `Code.gs`: delete everything and paste the whole of **`dist/Code.gs`**.
4. **VI:** Bấm **+** cạnh "Tệp" → **HTML** → đặt tên đúng là `Index` → dán nội dung **`dist/Index.html`**.
   **EN:** Click **+** next to "Files" → **HTML** → name it exactly `Index` → paste **`dist/Index.html`**.
5. **VI:** Bánh răng **Cài đặt dự án** → tích **"Hiển thị tệp kê khai appsscript.json"** → quay lại Trình chỉnh sửa, mở `appsscript.json`, dán nội dung **`dist/appsscript.json`**.
   **EN:** Gear icon **Project Settings** → tick **"Show appsscript.json manifest file"** → back in the Editor, open `appsscript.json` and paste **`dist/appsscript.json`**.
6. **VI/EN:** Bấm **Lưu / Save** (Ctrl+S).

## 3. Chạy cài đặt / Run setup

1. **VI:** Quay lại Google Sheet, tải lại trang (F5). Menu **🛒 Mua hàng / Procurement** xuất hiện.
   **EN:** Go back to the Sheet and reload (F5). The **🛒 Mua hàng / Procurement** menu appears.
2. **VI:** Chọn **Cài đặt lần đầu / First-time setup**. Google sẽ hỏi cấp quyền:
   bấm **Tiếp tục** → chọn tài khoản → nếu thấy "Google chưa xác minh ứng dụng này": bấm **Nâng cao → Đi tới … (không an toàn)** → **Cho phép**. (Đây là script của chính bạn nên an toàn.) Sau đó chạy lại menu **Cài đặt lần đầu** nếu cần.
   **EN:** Choose **First-time setup**. Google asks for permissions: **Continue** → pick the account → if you see "Google hasn't verified this app": **Advanced → Go to … (unsafe)** → **Allow**. (It is your own script.) Run **First-time setup** again if needed.
3. **VI:** Hệ thống tạo các sheet: `Requests`, `Items`, `Catalog`, `Departments`, `Settings`, `History`, `Mail Queue`, với 13 bộ phận và 41 mặt hàng lấy từ bảng ngày 1-Nov.
   **EN:** Setup creates the sheets above, pre-filled with 13 departments and 41 items from the 1-Nov sheet.

## 4. Nhập thông tin / Fill in your data

| Sheet | VI | EN |
|---|---|---|
| **Settings** | `PROCUREMENT_EMAILS`: email phòng Mua hàng (cách nhau dấu phẩy). `COMPANY_NAME`: tên công ty. `APPROVAL_THRESHOLD` đã đặt sẵn 100.000.000. | `PROCUREMENT_EMAILS`: Procurement emails (comma separated). `COMPANY_NAME`. `APPROVAL_THRESHOLD` is preset to 100,000,000. |
| **Settings** (tùy chọn / optional) | `SYSTEM_NAME`: tên hệ thống, mặc định **ProcureEasy**. `LOGO`: 1 emoji (vd. 📦) hoặc link ảnh `https://…`; có thể dùng link Google Drive (chia sẻ *Bất kỳ ai có đường liên kết*). Đổi xong chỉ cần tải lại trang; menu cập nhật khi mở lại Sheet. | `SYSTEM_NAME`: system name, default **ProcureEasy**. `LOGO`: one emoji (e.g. 📦) or an `https://…` image link; a Google Drive link works if shared *Anyone with the link*. Changes show on the next page load; the menu updates when the Sheet is reopened. |
| **Departments** | Thêm 2 bộ phận còn thiếu. Nhập **email trưởng bộ phận** cho mỗi bộ phận (dùng để phê duyệt yêu cầu > 100 triệu). Bỏ tích `Active` để ẩn bộ phận. | Add the 2 missing departments. Enter each **head's email** (used to approve requests > 100M). Untick `Active` to hide one. |
| **Catalog** | Dán danh mục đầy đủ. Mỗi mặt hàng cần **Code** (mã không trùng), **Item Name**, **Unit**, **Unit Price**. `VAT %` để trống = 8%. Bỏ tích `Active` để ngừng bán một mặt hàng. Có thể sửa giá bất cứ lúc nào; yêu cầu cũ giữ giá lúc gửi. | Paste the full catalog. Each item needs a unique **Code**, **Item Name**, **Unit**, **Unit Price**. Blank `VAT %` = 8%. Untick `Active` to retire an item. Prices can change any time; existing requests keep the price at submission. |

## 5. Xuất bản trang yêu cầu / Publish the request page

1. **VI:** Trong Apps Script: **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)** → bánh răng → **Ứng dụng web (Web app)**.
2. **VI:** *Thực thi với tư cách*: **Tôi (Me)**. *Ai có quyền truy cập*: **Bất kỳ ai (Anyone)** → **Triển khai**.
   **EN:** *Execute as*: **Me**. *Who has access*: **Anyone** → **Deploy**.
3. **VI:** Sao chép **URL ứng dụng web** (kết thúc bằng `/exec`) → dán vào sheet **Settings → WEB_APP_URL**.
   **EN:** Copy the **Web app URL** (ends with `/exec`) → paste into **Settings → WEB_APP_URL**.
4. **VI:** Mở link, gửi thử một yêu cầu, kiểm tra email xác nhận.
   **EN:** Open the link, submit a test request, check the confirmation email.
5. **VI:** Gửi link cho 15 bộ phận (ghim trong nhóm chat, email, hoặc in mã QR).
   **EN:** Share the link with the 15 departments (pin it in group chat, email, or print a QR code).

> **VI:** Khi cập nhật code sau này: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. Link giữ nguyên.
> **EN:** When updating code later: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The link stays the same.

---

# Cách sử dụng / How to use

## Bộ phận / Departments

- **Tạo yêu cầu / New request:** chọn bộ phận, ngày cần hàng, gõ để tìm hàng trong danh mục, thêm nhiều dòng. Hàng ngoài danh mục: gõ tên, nhập ĐVT và giá ước tính.
  Choose department and needed-by date, type to search the catalog, add several lines. For items not in the catalog, type the name and enter a unit and estimated price.
- Sau khi gửi, người yêu cầu nhận **email có link riêng** để xem trạng thái, **sửa, hủy, đặt lại**.
  After submitting, the requester gets an **email with a private link** to check status, **edit, cancel, reorder**.

| Trạng thái / Status | Sửa / Edit | Hủy / Cancel |
|---|---|---|
| Chờ duyệt / Pending Approval, Mới / New | ✅ | ✅ ngay / immediately |
| Đang xử lý / Processing, Đã đặt hàng / Ordered | ❌ (nhắn tin / send a message) | Gửi yêu cầu hủy, Mua hàng quyết định / Request it, Procurement decides |
| Đã giao / Delivered, Bị từ chối / Rejected, Đã hủy / Cancelled | ❌ | ❌ |

**Đặt lại / Reorder** luôn dùng được: tạo yêu cầu mới từ yêu cầu cũ. / is always available: creates a new request from an old one.

## Phê duyệt / Approval (> 100.000.000 đ gồm VAT / incl. VAT)

Trưởng bộ phận nhận email có nút **Phê duyệt / Từ chối**. Từ chối phải ghi lý do. Nếu người yêu cầu sửa khi đang chờ duyệt, link cũ hết hiệu lực và email phê duyệt mới được gửi.
The department head gets an email with **Approve / Reject**. Rejecting requires a reason. If the requester edits while pending, the old link stops working and a new approval email is sent.

## Phòng Mua hàng / Procurement

1. **Theo dõi / Track:** sheet **Requests**: mỗi dòng là một yêu cầu. Lọc theo `Status`, `Department`, `Needed By`. Điền `Handled By`, `Procurement Note` tùy ý. Chi tiết mặt hàng ở sheet **Items**.
   Each row in **Requests** is one request. Filter by `Status`, `Department`, `Needed By`. Fill `Handled By` / `Procurement Note` as needed. Line items are in **Items**.
2. **Tổng hợp đơn hàng / Consolidate (vd. ngày 1 hằng tháng / e.g. the 1st of each month):** menu **Tổng hợp đơn hàng** → nhập ngày chốt (hoặc để trống) → **YES** tạo sheet `PO dd-mm-yyyy` giống mẫu 1-Nov (theo bộ phận, dòng cộng màu xanh, VAT) + bảng **tổng hợp theo mặt hàng & nhà cung cấp** để đặt hàng. Các yêu cầu chuyển sang **Processing** (khóa sửa). **NO** = chỉ xem trước.
   Menu **Consolidate orders** → enter a cut-off date (or blank) → **YES** creates sheet `PO dd-mm-yyyy` in the same layout as the 1-Nov sheet + a **summary by item & supplier** for ordering. Requests become **Processing** (locked). **NO** = preview only.
3. **Đã đặt hàng / đã giao — Ordered / delivered:** mở sheet PO → menu **Đánh dấu lô đã đặt hàng** / **Đánh dấu lô đã giao**. Người yêu cầu nhận **một email gộp**.
   Open the PO sheet → **Mark batch Ordered** / **Mark batch Delivered**. Each requester gets **one combined email**.
4. **Từng yêu cầu / Single request:** đổi ô `Status` trong sheet Requests, người yêu cầu nhận email (Ordered, Delivered, Rejected, Cancelled).
   Change the `Status` cell in Requests; the requester is emailed for Ordered, Delivered, Rejected, Cancelled.
5. **Yêu cầu hủy / Cancellation requests:** `Status = Cancel Requested`. Chấp nhận: đổi thành `Cancelled`. Từ chối: đổi về trạng thái cũ (cột `Status Before Cancel`).
   Accept: set to `Cancelled`. Decline: set back to the value in `Status Before Cancel`.
6. **Báo cáo hằng ngày / Daily digest** lúc 8:00 gửi tới `PROCUREMENT_EMAILS`: yêu cầu mới, yêu cầu hủy, quá hạn, chờ duyệt lâu, tin nhắn.
   Sent at 08:00 to `PROCUREMENT_EMAILS`: new requests, cancellations, overdue, long-pending approvals, messages.
7. **Lưu trữ / Archive** (mỗi quý / quarterly): menu **Lưu trữ yêu cầu đã đóng** chuyển yêu cầu đã đóng sang `Archive_*` để sheet luôn nhanh. Link cũ vẫn xem được.
   Menu **Archive closed requests** moves closed requests to `Archive_*` sheets to keep things fast. Old links still work.

> ⚠️ **VI:** Không đổi tên, thêm hay xóa cột trong các sheet `Requests`, `Items`, `Catalog`, `Departments`. Có thể thêm cột **bên phải cột cuối** nếu cần, tạo Filter view, đổi màu.
> **EN:** Don't rename, insert or delete columns in `Requests`, `Items`, `Catalog`, `Departments`. You may add columns **after the last column**, create filter views, change colours.

---

# Giới hạn cần biết / Limits to know

- **Email:** Gmail miễn phí gửi ~**100 email/ngày** từ script. Email quan trọng (xác nhận, phê duyệt) luôn được ưu tiên; email trạng thái vượt hạn mức sẽ vào **Mail Queue** và tự gửi lại mỗi giờ. Xem: menu **Kiểm tra hạn mức email**.
  Free Gmail sends ~**100 emails/day** from scripts. Confirmation and approval emails get priority; status emails over the limit go to **Mail Queue** and are retried hourly. Check with **Check email quota**.
- **Bảo mật / Security:** ai có link trang đều gửi được yêu cầu (không cần tài khoản Google). Mỗi yêu cầu có link bí mật riêng; tra cứu cần mã + email. Không chia sẻ link trang ra ngoài công ty.
  Anyone with the page link can submit (no Google account needed). Each request has its own secret link; lookup needs ID + email. Don't share the page link outside the company.
- **Dung lượng / Capacity:** 500 yêu cầu/tháng hoạt động tốt; lưu trữ mỗi quý để sheet nhanh.
  500 requests/month works fine; archive quarterly to keep the sheet fast.
