# Importing the Mai Đến catalogue (2026-2027)

*Phiên bản tiếng Việt: [CATALOG_IMPORT.vi.md](CATALOG_IMPORT.vi.md)*

**Result of the extraction** (`catalog/Catalog_import.xlsx`)

| | |
|---|---|
| Product codes in the PDF | 1,253 |
| Captured (unique codes) | 1,187 (94.7 %) |
| With a list price | 939 |
| "CALL" (price on request) | 187 → imported with `Active = No` |
| With a photo | 1,000 |
| Ready to use (`Active = Yes`) | 668 |
| Flagged for review (`Review` column) | 277 |
| Not captured | 66 (sheet `Not captured`) |

All prices in the catalogue are **excluding VAT** ("Giá chưa bao gồm VAT") – this matches the system, which adds VAT separately (leave `VAT %` blank to use the default).
Prices "may change" per the catalogue footer, so plan to re-import when the supplier sends a new price list.

## Recommended method (3 steps)

1. **Review in Google Sheets (30–60 min).**
   Upload `Catalog_import.xlsx` to Google Drive → open with Google Sheets. Filter the `Review` column (flags: `name?`, `unit?`, `price?`, `duplicate-in-pdf`). Use `Source page` and `catalog/preview.html` to check against the PDF. Set `Active = Yes` when a row is correct; rows with price "CALL" stay `No` until Procurement enters a price.
2. **Load into the system with "Import catalog".**
   Paste the reviewed rows (columns Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs) under the header of the `Catalog Import` sheet (the menu creates it the first time), then run menu **Import catalog**. See "Importing a price list" below. The same steps are used every time the supplier sends a new price list.
   A ready-to-paste file with exactly these 10 columns is in `catalog/Catalog_staging.xlsx` (all 1,187 rows; the 12 rows with no extracted name are skipped by the import and listed in the preview).
3. **Photos (menu "Import images").**
   1. Upload the contents of `catalog/images/` to a Google Drive folder and share it *Anyone with the link – Viewer*.
   2. In `Settings`, paste the folder link (or ID) into `IMAGE_FOLDER_ID`. The row is added automatically the first time you run the menu if your Settings sheet doesn't have it.
   3. Run menu **Import images** (Procurement only; the first run asks for read-only Drive permission). It matches the file names in the `Catalog` → `Image` column (case-insensitive, subfolders included), shows how many it will link, which names aren't in the folder and how many files aren't shared, then rewrites the cells as `https://lh3.googleusercontent.com/d/<id>=w400`. Re-running only handles cells that are still file names; the `Image` cells are the only thing it changes.
   4. On the request page, choosing an item now shows its thumbnail and specs under the line; tapping the thumbnail enlarges it. Items without an image or specs look as before.

## Importing a price list (Procurement only)

1. Open the Sheet → menu **Import catalog** the first time to create the `Catalog Import` sheet (it says it is empty). Only emails in `PROCUREMENT_EMAILS` and the Sheet owner may run it.
2. Clear old rows, paste the new list under the header. A price of blank or `CALL` keeps the existing price (new items start inactive).
3. Run **Import catalog**. The preview shows new / changed / unchanged / invalid rows, duplicate codes, how many catalog items are missing from the file, and price changes above 30 % (check these for typos). **OK** applies, **Cancel** aborts.
4. If active items are missing from the file, you are asked whether to set them `Active = No`. Answer **No** for a partial list (e.g. one category only).
   Prices must be whole VND numbers (`62000`, or text `62.000`). Text such as `62.5` or `1,5`, a negative number, or a bad VAT marks the row invalid. A price of `0` counts as blank. Format the `Catalog Import` sheet as *Plain text* before pasting so Google Sheets does not reinterpret `62.000` using your locale.
   The first run asks you to authorise the new "see your email address" permission; the import uses it to check you are Procurement.
5. Matching is by Code; nothing is ever deleted. Each import and each price change is logged in the `History` sheet (Request ID `CATALOG`). Running the same list again changes nothing.

## Suggested system changes (not built yet)

- **Item picker for ~1,200 items:** add a category filter and search by code/name (the current single list is fine for 41 items but heavy on phones for 1,200).
- **"Price on request" items:** let Procurement quote the price after the request is submitted, instead of blocking the request.

## Known limits of the automatic extraction

- Names of items in price tables are built from the table title + the size/spec cell, so some read awkwardly – check the flagged ones.
- A photo can be shared by several rows (one photo per table), and a few photos include a thin decorative strip.
- Colour variants are separate codes (e.g. `010105010-2` Yellow, `-3` Pink); the colour is appended to the name.
- Extraction is tuned to this catalogue's layout; another supplier's PDF may need small changes in `tools/catalog-extract/`.
