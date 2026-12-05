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
2. **Nạp vào sheet `Catalog` của hệ thống.**
   8 cột đầu (Code, Name, Unit, Price, VAT %, Category, Supplier, Active) khớp hoàn toàn với sheet Catalog của hệ thống – dán dưới dòng tiêu đề. Có thể giữ 41 mặt hàng hiện có hoặc thay thế: 22 mặt hàng trong số đó có tên gần giống trong danh mục mới, nên chuyển sang mã hàng của nhà cung cấp cũng đưa mã hàng thật vào sheet PO tổng hợp.
3. **Ảnh.**
   Tải `catalog/images/` lên một thư mục Drive chia sẻ *Bất kỳ ai có đường liên kết – Người xem*. Một hàm menu nhỏ "Import images" (đọc thư mục, khớp tên tệp trong cột `Image`, ghi `https://lh3.googleusercontent.com/d/<id>=w400`) giúp trang yêu cầu hiện ảnh nhỏ cạnh mỗi mặt hàng. Chỉ cần quyền `drive.readonly`.

## Đề xuất chỉnh hệ thống (chưa làm)

- **Menu nhập** "Import catalog": đọc một sheet tạm, xem trước số lượng (mới / đổi giá / không đổi), rồi upsert theo Code và không bao giờ xóa.
- **Sheet Catalog:** thêm cột `Image`, `Specs`; hiện ảnh và thông số trong bộ chọn mặt hàng.
- **Bộ chọn cho ~1.200 mặt hàng:** thêm bộ lọc theo nhóm và tìm theo mã/tên (một danh sách duy nhất ổn với 41 mặt hàng nhưng nặng trên điện thoại với 1.200).
- **Mặt hàng "giá liên hệ":** cho phép phòng Mua hàng báo giá sau khi yêu cầu đã gửi, thay vì chặn yêu cầu.

## Giới hạn của việc trích xuất tự động

- Tên mặt hàng trong bảng giá được ghép từ tiêu đề bảng + ô kích thước/quy cách nên một số tên đọc hơi gượng – hãy kiểm tra các dòng bị gắn cờ.
- Một ảnh có thể dùng chung cho nhiều dòng (mỗi bảng một ảnh), và một vài ảnh có dải trang trí mỏng.
- Các màu là mã riêng (vd. `010105010-2` Vàng, `-3` Hồng); màu được nối vào tên.
- Việc trích xuất được chỉnh theo bố cục của danh mục này; PDF của nhà cung cấp khác có thể cần chỉnh nhỏ trong `tools/catalog-extract/`.
