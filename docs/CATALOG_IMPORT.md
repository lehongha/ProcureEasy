# Importing the Mai Đến catalogue (2026-2027) / Nhập danh mục Mai Đến

**Result of the extraction / Kết quả trích xuất** (`catalog/Catalog_import.xlsx`)

| | |
|---|---|
| Product codes in the PDF / Mã hàng trong PDF | 1,253 |
| Captured (unique codes) / Đã trích xuất | 1,187 (94.7 %) |
| With a list price / Có giá niêm yết | 939 |
| "CALL" (price on request) / Giá liên hệ | 187 → imported with `Active = No` |
| With a photo / Có ảnh | 1,000 |
| Ready to use (`Active = Yes`) / Dùng được ngay | 668 |
| Flagged for review / Cần soát lại | 277 (`Review` column) |
| Not captured / Chưa trích xuất | 66 (sheet `Not captured`) |

All prices in the catalogue are **excluding VAT** ("Giá chưa bao gồm VAT") – this matches the system, which adds VAT separately (leave `VAT %` blank to use the default).
Prices "may change" per the catalogue footer, so plan to re-import when the supplier sends a new price list.

## Recommended method (3 steps) / Phương pháp đề xuất

1. **Review in Google Sheets (30–60 min).**
   Upload `Catalog_import.xlsx` to Google Drive → open with Google Sheets. Filter the `Review` column (flags: `name?`, `unit?`, `price?`, `duplicate-in-pdf`). Use `Source page` and `catalog/preview.html` to check against the PDF. Set `Active = Yes` when a row is correct; rows with price "CALL" stay `No` until Procurement enters a price.
2. **Load into the system's `Catalog` sheet.**
   The first 8 columns (Code, Name, Unit, Price, VAT %, Category, Supplier, Active) match the system's Catalog sheet exactly – paste them under the header. Keep the existing 41 items or replace them: 22 of them have a close name match in the new catalogue, so switching to the supplier's item numbers also puts the real item number on the consolidated PO sheet.
3. **Photos.**
   Upload `catalog/images/` to a Drive folder shared *Anyone with the link – Viewer*. A small "Import images" menu function (reads the folder, matches file names in the `Image` column, writes `https://lh3.googleusercontent.com/d/<id>=w400`) lets the request page show a thumbnail next to each item. Needs only the `drive.readonly` scope.

## Suggested system changes (not built yet) / Đề xuất chỉnh hệ thống

- **Import menu** "Import catalog": reads a staging sheet, previews counts (new / changed price / unchanged), then upserts by Code and never deletes.
- **Catalog sheet:** add columns `Image`, `Specs`; show the photo and specs in the item picker.
- **Item picker for ~1,200 items:** add a category filter and search by code/name (the current single list is fine for 41 items but heavy on phones for 1,200).
- **"Price on request" items:** let Procurement quote the price after the request is submitted, instead of blocking the request.

## Known limits of the automatic extraction / Giới hạn

- Names of items in price tables are built from the table title + the size/spec cell, so some read awkwardly – check the flagged ones.
- A photo can be shared by several rows (one photo per table), and a few photos include a thin decorative strip.
- Colour variants are separate codes (e.g. `010105010-2` Yellow, `-3` Pink); the colour is appended to the name.
- Extraction is tuned to this catalogue's layout; another supplier's PDF may need small changes in `tools/catalog-extract/`.
