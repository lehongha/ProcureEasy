# Catalog images — design (approved in conversation 2026-12-05)

## Intent
Show a photo and specs for catalog items on the request page; let Procurement convert the file names in `Catalog.Image` into Drive links.

## Design
1. Procurement uploads `catalog/images/` to a Drive folder shared "Anyone with the link: Viewer" and puts the folder link/ID in Settings → `IMAGE_FOLDER_ID` (row added automatically if missing).
2. Menu **Nhập ảnh / Import images** (Procurement-only, same check as Import catalog; needs `drive.readonly`): matches each `Image` cell that is not yet a URL to a file name in the folder (recursive, case-insensitive), shows matched / missing / already-linked / not-shared counts, on OK rewrites matched cells as `https://lh3.googleusercontent.com/d/<id>=w400` (only the Image cells; cells changed meanwhile are skipped), logs a History row. Idempotent.
3. `getBootData` adds `image` (only values matching the lh3 URL pattern; anything else becomes '') and `specs` (max 300 chars) per item. `activeCatalog_` reads up to 10 columns (min 8, for old sheets).
4. Request page: when a catalog item is selected on a line, a 56px thumbnail and the specs appear under the line; tapping the thumbnail opens a larger photo (`=w900`) in an overlay closed by click or Esc. Items without image/specs look unchanged.

## Non-goals
Category filter/search; uploading images from the script; thumbnails inside the suggestion list (native datalist cannot).

## Decisions (my calls)
- Subfolders of the image folder are searched too. Duplicate file names: first found wins.
- Non-URL Image values that match no file stay untouched and are reported as missing.
- Unshared files are still linked but counted in the report so Procurement can fix sharing.
