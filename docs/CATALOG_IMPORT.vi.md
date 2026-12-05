# Nhập danh mục Mai Đến (2026-2027)

*English version: [CATALOG_IMPORT.en.md](CATALOG_IMPORT.en.md)*

**Kết quả trích xuất** (`catalog/Catalog_import.xlsx`)

| | |
|---|---|
| Mã hàng trong PDF | 1.253 |
| Đã trích xuất (mã không trùng) | 1.187 (94,7 %) |
| Có giá niêm yết | 939 |
| Giá liên hệ ("CALL") | 187 → nhập với `Active = No` |
| Có ảnh | 1.000 |
| Dùng được ngay (`Active = Yes`) | 668 |
| Cần soát lại (cột `Review`) | 277 |
| Chưa trích xuất | 66 (sheet `Not captured`) |

Toàn bộ giá trong danh mục là **chưa bao gồm VAT** ("Giá chưa bao gồm VAT") – khớp với hệ thống, vốn cộng VAT riêng (để trống `VAT %` để dùng mặc định).
Theo chú thích cuối danh mục, giá "có thể thay đổi", nên cần nhập lại khi nhà cung cấp gửi bảng giá mới.

## Phương pháp đề xuất (3 bước)

1. **Soát lại trong Google Sheets (30–60 phút).**
   Tải `Catalog_import.xlsx` lên Google Drive → mở bằng Google Sheets. Lọc cột `Review` (các cờ: `name?`, `unit?`, `price?`, `duplicate-in-pdf`). Dùng `Source page` và `catalog/preview.html` để đối chiếu với PDF. Đặt `Active = Yes` khi dòng đã đúng; các dòng giá "CALL" giữ `No` cho tới khi phòng Mua hàng nhập giá.
2. **Nạp vào hệ thống bằng "Import catalog".**
   Dán các dòng đã soát (cột Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs) dưới dòng tiêu đề của sheet `Catalog Import` (menu tự tạo ở lần đầu), rồi chạy menu **Import catalog**. Xem mục "Nhập bảng giá" bên dưới. Các bước này dùng lại mỗi khi nhà cung cấp gửi bảng giá mới.
   Tệp sẵn sàng để dán với đúng 10 cột này nằm ở `catalog/Catalog_staging.xlsx` (đủ 1.187 dòng; 12 dòng không trích được tên sẽ bị bỏ qua khi nhập và được liệt kê trong bản xem trước).
3. **Ảnh (menu "Import images").**
   1. Tải nội dung thư mục `catalog/images/` lên một thư mục Google Drive và chia sẻ *Bất kỳ ai có đường liên kết – Người xem*.
   2. Trong `Settings`, dán link (hoặc ID) thư mục vào `IMAGE_FOLDER_ID`. Dòng này tự được thêm khi chạy menu lần đầu nếu sheet Settings chưa có.
   3. Chạy menu **Import images** (chỉ phòng Mua hàng; lần đầu sẽ xin quyền chỉ-đọc Drive). Hệ thống khớp tên tệp trong cột `Image` của `Catalog` (không phân biệt hoa thường, gồm cả thư mục con), cho biết sẽ gắn bao nhiêu, tên nào không có trong thư mục, bao nhiêu tệp chưa chia sẻ, rồi ghi lại ô thành `https://lh3.googleusercontent.com/d/<id>=w400`. Chạy lại chỉ xử lý các ô còn là tên tệp; chỉ cột `Image` bị thay đổi.
   4. Trên trang yêu cầu, chọn mặt hàng sẽ hiện ảnh nhỏ và thông số dưới dòng; bấm vào ảnh để phóng to. Mặt hàng không có ảnh/thông số hiển thị như cũ.

## Nhập bảng giá (chỉ phòng Mua hàng)

1. Mở Sheet → menu **Import catalog** lần đầu để tạo sheet `Catalog Import` (hệ thống báo sheet đang trống). Chỉ email trong `PROCUREMENT_EMAILS` và chủ sở hữu Sheet mới chạy được.
2. Xóa dòng cũ, dán bảng giá mới dưới dòng tiêu đề. Giá để trống hoặc `CALL` sẽ giữ giá hiện có (mặt hàng mới bắt đầu ở trạng thái không hoạt động).
3. Chạy **Import catalog**. Bản xem trước hiện số dòng mới / thay đổi / không đổi / không hợp lệ, mã trùng, số mặt hàng trong danh mục nhưng không có trong file, và các giá đổi trên 30 % (kiểm tra lỗi gõ). **OK** để áp dụng, **Cancel** để hủy.
4. Nếu có mặt hàng đang hoạt động không có trong file, hệ thống hỏi có đặt `Active = No` không. Chọn **No** nếu bảng giá chỉ là một phần (ví dụ một nhóm hàng).
   Giá phải là số nguyên VND (`62000`, hoặc dạng chữ `62.000`). Dạng như `62.5` hay `1,5`, số âm hoặc VAT sai sẽ bị đánh dấu không hợp lệ. Giá `0` được coi là để trống. Hãy định dạng sheet `Catalog Import` là *Văn bản thuần túy* trước khi dán để Google Sheets không diễn giải lại `62.000` theo ngôn ngữ/khu vực.
   Lần chạy đầu sẽ yêu cầu cấp quyền mới "xem địa chỉ email của bạn"; chức năng nhập dùng quyền này để kiểm tra bạn thuộc phòng Mua hàng.
5. Khớp theo Code; không bao giờ xóa. Mỗi lần nhập và mỗi thay đổi giá được ghi vào sheet `History` (Request ID `CATALOG`). Nhập lại cùng bảng giá sẽ không thay đổi gì.

## Đề xuất chỉnh hệ thống (chưa làm)

- **Bộ chọn cho ~1.200 mặt hàng:** thêm bộ lọc theo nhóm và tìm theo mã/tên (một danh sách duy nhất ổn với 41 mặt hàng nhưng nặng trên điện thoại với 1.200).
- **Mặt hàng "giá liên hệ":** cho phép phòng Mua hàng báo giá sau khi yêu cầu đã gửi, thay vì chặn yêu cầu.

## Giới hạn của việc trích xuất tự động

- Tên mặt hàng trong bảng giá được ghép từ tiêu đề bảng + ô kích thước/quy cách nên một số tên đọc hơi gượng – hãy kiểm tra các dòng bị gắn cờ.
- Một ảnh có thể dùng chung cho nhiều dòng (mỗi bảng một ảnh), và một vài ảnh có dải trang trí mỏng.
- Các màu là mã riêng (vd. `010105010-2` Vàng, `-3` Hồng); màu được nối vào tên.
- Việc trích xuất được chỉnh theo bố cục của danh mục này; PDF của nhà cung cấp khác có thể cần chỉnh nhỏ trong `tools/catalog-extract/`.
