# Catalogue extractor (PDF -> Catalog sheet + images)

Reads a supplier catalogue PDF (text-based, not scanned) and produces `catalog/Catalog_import.xlsx`, `catalog/images/`, `catalog/preview.html`.

```
pip install pypdfium2 pillow openpyxl
set CATALOG_PDF=path\to\catalogue.pdf            (PowerShell: $env:CATALOG_PDF=...)
python extract.py            # -> rows.json + img/   (about 10 s for 107 pages)
python build_catalog.py catalog
```
Tuned for the "Mai Đến Office 2026-2027" layout (product cards, price tables, colour-variant strips).
Rows that could not be read with confidence are flagged in the `Review` column; codes that were not captured are on the `Not captured` sheet.
