# Import catalog — design

## Intent
Procurement receives a new supplier price list repeatedly. They need to load it into the `Catalog` sheet safely, seeing what will change before it happens, without losing manual edits.

## Goals
- Menu item **"Nhập danh mục / Import catalog"** in the Sheet, **Procurement-only**.
- Staging sheet `Catalog Import` (same columns as `catalog/Catalog_import.xlsx`: Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs; other columns ignored).
- Preview before applying: counts of new / price changed / other fields changed / unchanged / invalid, the largest price changes (old → new, %), and how many `Catalog` codes are absent from the staging sheet.
- Apply = upsert by Code. Never deletes rows.
- Optional "deactivate missing" step: after the preview, a second confirm (default No) sets `Active = No` on catalog codes absent from the staging sheet.
- Every price change and every deactivation is logged to `History` (one summary row per import plus one row per price change).
- Add `Image` and `Specs` as columns 9–10 of `Catalog`.

## Non-goals
- Showing photos/specs in the item picker; category filter/search; "price on request" quoting flow (all separate changes).
- Importing from Drive/xlsx files directly; the user pastes into the staging sheet.
- Uploading/matching images (Image is stored as given).

## Anti-goals
- Silent data loss: no deletes, no deactivation without the explicit second confirm.
- A non-Procurement user changing the catalog.

## Constraints
- Apps Script, existing code style (`src/*.gs`, built into `dist/` by `node build.js`), tests with the in-memory mock (`node --test test/flows.test.js`).
- Existing catalog readers use the first 8 columns; adding columns 9–10 must not break `activeCatalog_()`.
- Menu runs as the signed-in user; the web app stays untouched (public).

## Approaches
- **A. Upsert, never delete** — safe, keeps manual edits and links to past requests; stale items remain until deactivated.
- **B. Replace all** — rejected: wipes manual edits and Active flags.
- **C. Upsert + auto-deactivate missing** — rejected as default: a partial price list would hide many items silently.
- **Chosen (by user): A with an optional "deactivate missing" step.**

## Decisions
- **Access control:** the import function checks `Session.getActiveUser().getEmail()` against `PROCUREMENT_EMAILS` (or the spreadsheet owner). If `PROCUREMENT_EMAILS` is empty, only the owner may import. Others get an alert and nothing runs. (My call.)
- **Matching:** by trimmed Code, case-sensitive, as `activeCatalog_()` does. Duplicate codes in staging: the last one wins and is counted/reported as a warning. (My call.)
- **Validation:** rows with empty Code or Name, or a non-numeric/negative Price, are skipped and counted as invalid (price blank is allowed and means "keep the existing price"). Price "CALL" is treated as blank and forces `Active = No` for new rows. (My call.)
- **Active:** for new rows, taken from the staging sheet (default Yes); for existing rows, the staging `Active` is applied only if the column is non-blank. (My call.)
- **Large price changes:** the preview flags changes above ±30% (constant in `Config.gs`). (My call.)
- **Atomicity:** compute the plan first, write in one batch per column range, and use `LockService` to avoid concurrent imports.
- **After apply:** the staging sheet is left as it is, so Procurement can compare or re-run (re-running is idempotent).

## Left to the builder
- Exact preview wording (bilingual VI/EN, like the existing menu texts), whether the preview uses `Ui.alert` or a small HTML dialog, and the helper function layout, as long as the logic is separated from the UI so it can be unit-tested.
- Updating `docs/CATALOG_IMPORT.{en,vi}.md` and the README "Suggested system changes" list.
