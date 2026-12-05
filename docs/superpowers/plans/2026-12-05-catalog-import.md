# Import Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Procurement-only Sheet menu item that previews and applies a supplier price list from a staging sheet into `Catalog` (upsert by Code, optional deactivate-missing).

**Architecture:** New `src/Import.gs` holds a pure planner (`planCatalogImport_`) separated from the menu/UI flow (`importCatalog`). Access is checked by `assertProcurement_()`. Tests run against built `dist/Code.gs` in the existing GAS mock.

**Tech Stack:** Google Apps Script, Node `node:test`, in-memory mock (`test/gas-mock.js`), `node build.js`.

**Spec:** `docs/superpowers/specs/2026-12-05-catalog-import-design.md`

## Global Constraints

- Menu item label: `Nhập danh mục / Import catalog` (bilingual VI / EN like existing items).
- Staging sheet name: `Catalog Import`; columns in this order: `Code, Name, Unit, Price, VAT %, Category, Supplier, Active, Image, Specs`.
- `Catalog` headers become `Code, Item Name, Unit, Unit Price, VAT %, Category, Supplier, Active, Image, Specs`.
- Match by trimmed, case-sensitive Code; never delete rows.
- Large price change flag: `IMPORT_PRICE_ALERT_PCT = 0.30` in `Config.gs`.
- Access: email of active user must be in `PROCUREMENT_EMAILS` or equal the spreadsheet owner; if `PROCUREMENT_EMAILS` is empty only the owner passes.
- `activeCatalog_()` keeps reading 8 columns (unchanged).
- New `.gs` file must be added to `GS_ORDER` in `build.js`. Do not edit `dist/` by hand; run `node build.js`.

## Review Focus

- Price cell `"CALL"` (any case) → treated as blank price; new row gets `Active = No`.
- Blank staging price on an existing code → existing price kept, not zeroed.
- Duplicate Code in staging → last wins, counted as warning.
- Staging sheet missing or empty → friendly alert, catalog untouched.
- Re-running the same import → 0 changes (idempotent).
- Prices like `"62.000"` / `"62,000"` / number → parsed by existing `money_`.
- Codes/text starting with `=` or `+` → written via `safe_` (no formula injection).

---

### Task 1: Catalog columns Image & Specs

**Files:**
- Modify: `src/Config.gs:22` (HEADERS), `src/Setup.gs` (Catalog block of `setup`)
- Test: `test/flows.test.js`

**Interfaces:**
- Produces: `HEADERS[SH.CATALOG]` with 10 columns; `ensureCatalogColumns_(): void` in `src/Setup.gs` that writes headers 9–10 into an existing `Catalog` sheet if missing (for sheets created before this change).

- [ ] **Step 1: Write failing tests** in `test/flows.test.js`: `catalog has Image and Specs columns after setup` (header row of `Catalog` ends with `'Image','Specs'`; `getBootData().catalog.length` still 41); `ensureCatalogColumns_ adds headers to an old 8-column sheet` (overwrite row 1 cols 9–10 with `''`, call `env.call('ensureCatalogColumns_')`, headers restored).
- [ ] **Step 2: Run** `node build.js && node --test test/flows.test.js` — expect the two new tests FAIL.
- [ ] **Step 3: Implement** — extend `HEADERS[SH.CATALOG]`; in `setup()` Catalog block, call `ensureCatalogColumns_()` and set widths for columns 9–10; implement `ensureCatalogColumns_()` (idempotent, header styling same as `ensureSheet_`).
- [ ] **Step 4: Run** the same command — expect all tests PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: add Image and Specs columns to Catalog"`

### Task 2: Procurement-only access check

**Files:**
- Create: `src/Import.gs` (start with this function)
- Modify: `build.js` (`GS_ORDER` add `'Import.gs'` after `'Report.gs'`), `test/gas-mock.js`
- Test: `test/flows.test.js`

**Interfaces:**
- Produces: `isProcurementUser_(email: string): boolean` and `assertProcurement_(): void` (throws via `fail_` with VI/EN message). Mock gains `opts.userEmail` (default `'procurement@example.com'`) exposed as `Session.getActiveUser().getEmail()`, and `MockSpreadsheet.getOwner().getEmail()` returning `opts.ownerEmail` (default `'owner@example.com'`).
- Consumes: `setting_`, `normalizeEmails_` (returns comma-separated string).

- [ ] **Step 1: Write failing tests**: `isProcurementUser_` true for listed email (case-insensitive), true for owner, false for others, and with `PROCUREMENT_EMAILS` empty only owner passes; `assertProcurement_` throws `/Procurement/` for outsider.
- [ ] **Step 2: Run** — FAIL (function undefined).
- [ ] **Step 3: Implement** both functions in `src/Import.gs`; wrap owner lookup in try/catch (owner can be null in shared drives → treat as no match). Update mock and `build.js`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat: procurement-only access check`

### Task 3: Import planner (pure logic)

**Files:**
- Modify: `src/Import.gs`, `src/Config.gs` (add `IMPORT_PRICE_ALERT_PCT`)
- Test: `test/flows.test.js`

**Interfaces:**
- Produces: `planCatalogImport_(stagingRows: any[][], catalogRows: any[][]): Plan` where rows are value arrays in the 10-column order (no header). `Plan = { creates: row[], updates: {rowIndex:number /*0-based in catalogRows*/, row: row[], priceFrom:number, priceTo:number}[], unchanged:number, invalid:{line:number, reason:string}[], duplicates:string[], missing:{rowIndex:number, code:string}[], bigChanges:{code,name,from,to,pct}[] }`.
- Rules (spec): trim Code; skip empty Code/Name or non-numeric/negative price as invalid (blank allowed; `CALL` = blank); duplicates → last wins + listed in `duplicates`; new rows: Active from staging (default true), forced false when price blank/`CALL`; existing: blank price keeps old, blank Active keeps old, VAT blank keeps old; `missing` = catalog codes not in staging; `bigChanges` = |to−from|/from > `IMPORT_PRICE_ALERT_PCT` (only when from > 0), sorted by |pct| desc.

- [ ] **Step 1: Write failing tests** (call via `env.call('planCatalogImport_', staging, catalog)`; compare with `JSON.parse(JSON.stringify(...))` because vm arrays): new code → `creates.length===1`; price change → one update with `priceFrom/priceTo` and not in `unchanged`; identical → `unchanged===1`; `CALL` on new → created with Active false; blank price on existing keeps old price; duplicate last-wins + reported; invalid rows (no name, price `abc`, price `-5`) reported with 1-based staging line numbers; `missing` lists absent codes; 40% change appears in `bigChanges`, 10% does not; price `'62.000'` equals 62000.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `planCatalogImport_` using `str_`, `money_`, `isActive_`, `vat_`-free (VAT stored as given, fraction normalised with `vat_` only when non-blank). One pass building a code→index map of catalog rows.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat: catalog import planner`

### Task 4: Menu flow, apply, deactivate-missing, history

**Files:**
- Modify: `src/Import.gs`, `src/Setup.gs` (`onOpen` menu item after `Link trang yêu cầu`… place it in the Procurement group above `Tổng hợp đơn hàng`)
- Test: `test/flows.test.js`

**Interfaces:**
- Produces: `importCatalog(): void` (menu entry). Flow: `requireUi_()` → `assertProcurement_()` (on failure show alert, return) → `withLock_` → `ensureCatalogColumns_()` → get/create `Catalog Import` sheet with headers (if created or has no data rows: alert "paste rows under the header" and return) → `planCatalogImport_` → preview alert (counts, up to 10 `bigChanges`, invalid/duplicate counts, missing count) with OK/CANCEL → apply creates (append, checkbox in col H not required) and updates (batch `setValues` per row range), values through `safe_` for text → if `plan.missing.length` and any active among them, second YES/NO alert "Deactivate N missing items?" (default NO if cancelled) → set `Active=false` on those → write `History` rows via `logHistory_('CATALOG', 'Catalog import', email, summary)` once plus one per price change (`'Price ' + code + ': ' + from + ' → ' + to`) → final alert with result counts.
- Consumes: Task 2 `assertProcurement_`, Task 3 `planCatalogImport_`.

- [ ] **Step 1: Write failing tests** using `env.menu('importCatalog', [], [Button.OK, Button.NO])`: (a) outsider (`createEnv({userEmail:'x@y.com'})` after setup) → alert contains `Procurement`, catalog row count unchanged; (b) happy path: staging with 1 new + 1 price change + 1 unchanged → `Catalog` gains row, price updated, `History` has `Catalog import` row and a `Price` row; (c) re-run same staging → no further `Price` history rows (idempotent); (d) missing codes + `Button.YES` on second prompt → those rows `Active` false; with `Button.NO` → still true; (e) preview `CANCEL` → catalog untouched; (f) no staging sheet → sheet created, alert, catalog untouched; (g) `=cmd` in Name stored with leading `'`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** `importCatalog` and helpers in `src/Import.gs`; add menu item `.addItem('Nhập danh mục / Import catalog', 'importCatalog')` in `onOpen`. Keep UI text bilingual VI / EN.
- [ ] **Step 4: Run** `node build.js && node --test test/` — all PASS.
- [ ] **Step 5: Commit** `feat: Import catalog menu with preview and optional deactivate-missing`

### Task 5: Docs and final build

**Files:**
- Modify: `docs/CATALOG_IMPORT.en.md`, `docs/CATALOG_IMPORT.vi.md`, `README.md`, `dist/*` (generated)

- [ ] **Step 1:** In both CATALOG_IMPORT docs, replace the "Import menu — not built yet" bullet with a short how-to (paste into `Catalog Import`, run menu, read preview, optional deactivate step, who can run it, re-import each price list); update step 2 of the recommended method to use the menu instead of manual paste. README: one line under Procurement.
- [ ] **Step 2:** `node build.js && node --test test/` — expect all PASS; `git status` shows `dist/` regenerated.
- [ ] **Step 3: Commit** `docs: document catalog import` (include `dist/`).

---

## Self-review notes
- Spec coverage: menu item (T4), access (T2), staging + columns (T1,T4), preview incl. big changes/missing (T3,T4), upsert/no delete (T3,T4), optional deactivate (T4), History logging (T4), Image/Specs (T1), docs (T5), idempotency (T4c).
- Names consistent: `planCatalogImport_`, `assertProcurement_`, `isProcurementUser_`, `ensureCatalogColumns_`, `importCatalog`, `IMPORT_PRICE_ALERT_PCT`.
