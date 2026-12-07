# Hướng dẫn cài đặt

*English version: [SETUP_GUIDE.en.md](SETUP_GUIDE.en.md)*

Hệ thống chạy hoàn toàn miễn phí trên Google Sheets + Apps Script.

Thời gian: ~30 phút.

---

## 1. Tạo tài khoản dùng chung (khuyến nghị)

Tạo một Gmail riêng cho phòng Mua hàng, ví dụ `muahang.tencongty@gmail.com`. Mọi bước dưới đây làm bằng tài khoản này. Email thông báo sẽ được gửi từ tài khoản này, và dữ liệu không bị mất khi nhân viên nghỉ việc. Chia sẻ Google Sheet (quyền Editor) cho các thành viên phòng Mua hàng.

## 2. Tạo Google Sheet và dán code

1. Vào sheets.google.com → tạo bảng tính mới, đặt tên `Yêu cầu mua hàng`.
2. Menu **Tiện ích mở rộng → Apps Script**.
3. Trong file `Code.gs`: xóa hết nội dung, dán toàn bộ nội dung file **`dist/Code.gs`**.
4. Bấm **+** cạnh "Tệp" → **HTML** → đặt tên đúng là `Index` → dán nội dung **`dist/Index.html`**.
5. Bánh răng **Cài đặt dự án** → tích **"Hiển thị tệp kê khai appsscript.json"** → quay lại Trình chỉnh sửa, mở `appsscript.json`, dán nội dung **`dist/appsscript.json`**.
6. Bấm **Lưu** (Ctrl+S).

> **Không mở được Apps Script?** Lỗi "Sorry, unable to open the file at this time" thường do trình duyệt đang đăng nhập nhiều tài khoản Google. Thử mở Sheet trong cửa sổ ẩn danh chỉ đăng nhập đúng một tài khoản.

## 3. Chạy cài đặt

1. Quay lại Google Sheet, tải lại trang (F5). Menu **🛒 Mua hàng** xuất hiện.
2. Chọn **Cài đặt lần đầu**. Google sẽ hỏi cấp quyền:
   bấm **Tiếp tục** → chọn tài khoản → nếu thấy "Google chưa xác minh ứng dụng này": bấm **Nâng cao → Đi tới … (không an toàn)** → **Cho phép**. (Đây là script của chính bạn nên an toàn.) Sau đó chạy lại menu **Cài đặt lần đầu** nếu cần.
3. Hệ thống tạo các sheet: `Requests`, `Items`, `Catalog`, `Departments`, `Settings`, `History`, `Mail Queue`, với 10 bộ phận và 41 mặt hàng mẫu. Hãy thay bằng dữ liệu của công ty bạn.

## 4. Nhập thông tin

| Sheet | Nội dung |
|---|---|
| **Settings** | `PROCUREMENT_EMAILS`: email phòng Mua hàng (cách nhau dấu phẩy). `COMPANY_NAME`: tên công ty. `APPROVAL_THRESHOLD` đã đặt sẵn 100.000.000. |
| **Settings** (tùy chọn) | `SYSTEM_NAME`: tên hệ thống, mặc định **ProcureEasy**. `LOGO`: 1 emoji (vd. 📦) hoặc link ảnh `https://…`; có thể dùng link Google Drive (chia sẻ *Bất kỳ ai có đường liên kết*). Đổi xong chỉ cần tải lại trang; menu cập nhật khi mở lại Sheet. |
| **Departments** | Thêm 2 bộ phận còn thiếu. Nhập **email trưởng bộ phận** cho mỗi bộ phận (dùng để phê duyệt yêu cầu > 100 triệu). Bỏ tích `Active` để ẩn bộ phận. |
| **Catalog** | Dán danh mục đầy đủ. Mỗi mặt hàng cần **Code** (mã không trùng), **Item Name**, **Unit**, **Unit Price**. `VAT %` để trống = 8%. Bỏ tích `Active` để ngừng bán một mặt hàng. Có thể sửa giá bất cứ lúc nào; yêu cầu cũ giữ giá lúc gửi. |

**Bảo vệ sheet Catalog (nên làm).** Ai có quyền chỉnh sửa Google Sheet đều sửa được `Catalog` (và mọi sheet khác). Để chỉ phòng Mua hàng sửa được danh mục: mở tab `Catalog` → nhấp chuột phải vào tab → **Bảo vệ trang tính** → **Đặt quyền** → **Hạn chế người có thể chỉnh sửa phạm vi này** → **Chỉ bạn** hoặc **Tùy chỉnh** và thêm email phòng Mua hàng. Menu **Import catalog** đã giới hạn cho `PROCUREMENT_EMAILS` và chủ sở hữu Sheet. Phòng Mua hàng vẫn có thể sửa nhanh trực tiếp trong `Catalog` (giá, tên, `Active`); dùng **Import catalog** cho cả bảng giá của nhà cung cấp vì có xem trước và ghi thay đổi giá vào `History`.

## 5. Xuất bản trang yêu cầu

1. Trong Apps Script: **Triển khai → Tùy chọn triển khai mới** → bánh răng → **Ứng dụng web**.
2. *Thực thi với tư cách*: **Tôi**. *Ai có quyền truy cập*: **Bất kỳ ai** → **Triển khai**.
3. Sao chép **URL ứng dụng web** (kết thúc bằng `/exec`) → dán vào sheet **Settings → WEB_APP_URL**.
4. Mở link, gửi thử một yêu cầu, kiểm tra email xác nhận.
5. Gửi link cho 15 bộ phận (ghim trong nhóm chat, email, hoặc in mã QR).

> Khi cập nhật code sau này: **Triển khai → Quản lý bản triển khai → ✏️ → Phiên bản: Phiên bản mới → Triển khai**. Link giữ nguyên.

---

# Cách sử dụng

## Bộ phận

- **Tạo yêu cầu:** chọn bộ phận, ngày cần hàng, gõ để tìm hàng trong danh mục, thêm nhiều dòng. Hàng ngoài danh mục: gõ tên, nhập ĐVT và giá ước tính.
- Sau khi gửi, người yêu cầu nhận **email có link riêng** để xem trạng thái, **sửa, hủy, đặt lại**.

| Trạng thái | Sửa | Hủy |
|---|---|---|
| Chờ duyệt, Mới | ✅ | ✅ ngay |
| Đang xử lý, Đã đặt hàng | ❌ (nhắn tin) | Gửi yêu cầu hủy, Mua hàng quyết định |
| Đã giao, Bị từ chối, Đã hủy | ❌ | ❌ |

**Đặt lại** luôn dùng được: tạo yêu cầu mới từ yêu cầu cũ.

## Phê duyệt (> 100.000.000 đ gồm VAT)

Trưởng bộ phận nhận email có nút **Phê duyệt / Từ chối**. Từ chối phải ghi lý do. Nếu người yêu cầu sửa khi đang chờ duyệt, link cũ hết hiệu lực và email phê duyệt mới được gửi.

## Phòng Mua hàng

1. **Theo dõi:** sheet **Requests**: mỗi dòng là một yêu cầu. Lọc theo `Status`, `Department`, `Needed By`. Điền `Handled By`, `Procurement Note` tùy ý. Chi tiết mặt hàng ở sheet **Items**.
2. **Tổng hợp đơn hàng (vd. ngày 1 hằng tháng):** menu **Tổng hợp đơn hàng** → nhập ngày chốt (hoặc để trống) → **YES** tạo sheet `PO dd-mm-yyyy` theo mẫu sẵn sàng đặt hàng (theo bộ phận, dòng cộng màu xanh, VAT) + bảng **tổng hợp theo mặt hàng & nhà cung cấp** để đặt hàng. Các yêu cầu chuyển sang **Processing** (khóa sửa). **NO** = chỉ xem trước.
3. **Đã đặt hàng / đã giao:** mở sheet PO → menu **Đánh dấu lô đã đặt hàng** / **Đánh dấu lô đã giao**. Người yêu cầu nhận **một email gộp**.
4. **Từng yêu cầu:** đổi ô `Status` trong sheet Requests, người yêu cầu nhận email (Ordered, Delivered, Rejected, Cancelled).
5. **Yêu cầu hủy:** `Status = Cancel Requested`. Chấp nhận: đổi thành `Cancelled`. Từ chối: đổi về trạng thái cũ (cột `Status Before Cancel`).
6. **Báo cáo hằng ngày** lúc 8:00 gửi tới `PROCUREMENT_EMAILS`: yêu cầu mới, yêu cầu hủy, quá hạn, chờ duyệt lâu, tin nhắn.
7. **Lưu trữ** (mỗi quý): menu **Lưu trữ yêu cầu đã đóng** chuyển yêu cầu đã đóng sang `Archive_*` để sheet luôn nhanh. Link cũ vẫn xem được.

> ⚠️ Không đổi tên, thêm hay xóa cột trong các sheet `Requests`, `Items`, `Catalog`, `Departments`. Có thể thêm cột **bên phải cột cuối** nếu cần, tạo Filter view, đổi màu.

---

# Giới hạn cần biết

- **Email:** Gmail miễn phí gửi ~**100 email/ngày** từ script. Email quan trọng (xác nhận, phê duyệt) luôn được ưu tiên; email trạng thái vượt hạn mức sẽ vào **Mail Queue** và tự gửi lại mỗi giờ. Xem: menu **Kiểm tra hạn mức email**.
- **Bảo mật:** ai có link trang đều gửi được yêu cầu (không cần tài khoản Google). Mỗi yêu cầu có link bí mật riêng; tra cứu cần mã + email. Không chia sẻ link trang ra ngoài công ty.
- **Dung lượng:** 500 yêu cầu/tháng hoạt động tốt; lưu trữ mỗi quý để sheet nhanh.
