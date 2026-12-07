# Catalogue extractor (PDF -> Catalog sheet + images)

Reads a supplier catalogue PDF (text-based, not scanned) and produces `catalog/Catalog_import.xlsx`, `catalog/images/`, `catalog/preview.html`.

```
pip install pypdfium2 pillow openpyxl
set CATALOG_PDF=path\to\catalogue.pdf            (PowerShell: $env:CATALOG_PDF=...)
python extract.py            # -> rows.json + img/   (about 10 s for 107 pages)
python build_catalog.py catalog
```
Tuned for one supplier's layout (product cards, price tables, colour-variant strips); another supplier's PDF will likely need small changes. Set `SUPPLIER=<name>` to fill the Supplier column.

Only import catalogues you have the right to use. The generated `catalog/` folder is git-ignored so supplier photos and price lists are not published by accident.
Rows that could not be read with confidence are flagged in the `Review` column; codes that were not captured are on the `Not captured` sheet.
