# ProcureEasy — Procurement Request System

Free purchase-request portal for 15 departments, built on Google Sheets + Apps Script (personal Google account, no paid services).

- **Departments:** bilingual (VI/EN) web page; pick items from the catalog (several lines per request); edit / cancel / reorder through a private link; email notifications.
- **Approval:** requests above 100,000,000 VND (incl. VAT) go to the department head by email.
- **Procurement:** works in the Google Sheet; one-click consolidated order sheet in the 1-Nov layout (by department + by item and supplier); batch status updates; daily digest; archive; **Import catalog** and **Import images** menus (Procurement-only; see [docs/CATALOG_IMPORT.en.md](docs/CATALOG_IMPORT.en.md)).

**Name & logo:** set `SYSTEM_NAME` and `LOGO` (emoji, https image, or shared Google Drive link) in the Settings sheet.

**To install:** follow [docs/SETUP_GUIDE.en.md](docs/SETUP_GUIDE.en.md) (English) / [docs/SETUP_GUIDE.vi.md](docs/SETUP_GUIDE.vi.md) (Tiếng Việt) and paste the 3 files from `dist/`.

## Development

```
src/        source (Config, Util, Seed, Setup, Api, Mail, Report .gs + Index/Css/App .html)
dist/       generated, paste-ready: Code.gs, Index.html, appsscript.json
test/       in-memory Apps Script mock, flow tests, local preview server
```

```
node build.js                 # src/ -> dist/
node --test test/flows.test.js
node test/preview-server.js   # http://localhost:8787  (emails at /outbox, sheets at /sheets)
```
