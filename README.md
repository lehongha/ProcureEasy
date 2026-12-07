# ProcureEasy — Procurement Request System

Free, open-source purchase-request portal for small and medium-sized companies, built on Google Sheets + Apps Script. No server, no subscription: it runs on a Google account and your data stays in your own Google Drive.

*Hệ thống yêu cầu mua hàng nội bộ miễn phí, mã nguồn mở cho doanh nghiệp vừa và nhỏ, chạy trên Google Sheets + Apps Script. Hướng dẫn cài đặt tiếng Việt: [docs/SETUP_GUIDE.vi.md](docs/SETUP_GUIDE.vi.md).*

- **Departments:** bilingual (VI/EN) web page; pick items from the catalog (several lines per request); edit / cancel / reorder through a private link; email notifications.
- **Approval:** requests above 100,000,000 VND (incl. VAT) go to the department head by email.
- **Procurement:** works in the Google Sheet; one-click consolidated order sheet (by department + by item and supplier); batch status updates; daily digest; archive; **Import catalog** menu (Procurement-only, preview + upsert; a PDF-catalogue extractor is in `tools/catalog-extract/`; see [docs/CATALOG_IMPORT.en.md](docs/CATALOG_IMPORT.en.md)).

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

## License

[MIT](LICENSE): free to use, modify and redistribute, including commercially. Provided as is, without warranty.

The starter departments, items and prices in `src/Seed.gs` are samples; replace them with your own after setup.
