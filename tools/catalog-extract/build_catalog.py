"""rows.json (from extract2.py) -> catalog/Catalog_import.xlsx + catalog/images + catalog/preview.html"""
import json, os, re, shutil, html, collections, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

SUPPLIER = os.environ.get('SUPPLIER', 'Mai Đến')
OUT = sys.argv[1] if len(sys.argv) > 1 else 'catalog'
rows = json.load(open('rows.json', encoding='utf-8'))
os.makedirs(f'{OUT}/images', exist_ok=True)

def clean(s):
    s = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f￾￿​�]', '', s or '')
    return re.sub(r'\s+', ' ', s).strip(' -|')

# fallback category = last known one in document order
last = ''
for r in rows:
    if r['category']: last = r['category']
    else: r['category'] = last

def score(r):
    return (len(clean(r['name'])) > 5) * 3 + bool(r['price']) * 3 + bool(r['unit']) * 2 + bool(r['image']) * 2 + bool(r['category'])

best = {}
dups = collections.Counter(r['code'] for r in rows)
for r in rows:
    k = r['code']
    if k not in best or score(r) > score(best[k]): best[k] = r
items = list(best.values())

def full_name(r):
    n = clean(r['name']); v = clean(r.get('variant', ''))
    v = re.sub(r'\b(Available|Order)\b', '', v).strip()
    if v and v.lower() not in n.lower() and len(v) <= 40 and not re.search(r'\d{6,}', v): n = f'{n} - {v}' if n else v
    return n[:160]

import pypdfium2 as pdfium
_pdf = pdfium.PdfDocument(os.environ.get('CATALOG_PDF', 'catalogue.pdf')); _pt = {}
def page_text(n):
    if n not in _pt: _pt[n] = _pdf[n-1].get_textpage().get_text_range()
    return _pt[n]
out = []
for r in items:
    name = full_name(r); flags = []
    if len(name) < 6 or re.search(r'[^\w\s\-\.,/()&%+×x"“”:;#°*Ø]', name.replace('Đ', 'D')): flags.append('name?')
    if not r['unit']: flags.append('unit?')
    call = r.get('price_note') == 'CALL'
    if not r['price'] and not call: flags.append('price?')
    elif r['price'] and f"{int(r['price']):,}".replace(',', '.') not in page_text(r['page']): flags.append('price?')
    if not r['image']: flags.append('image?')
    if dups[r['code']] > 1: flags.append('duplicate-in-pdf')
    specs = ' | '.join(x for x in (clean(r.get('manufacturer', '')) and 'Hãng: ' + clean(r['manufacturer']),
                                    clean(r.get('origin', '')) and 'Xuất xứ: ' + clean(r['origin']),
                                    clean(r.get('size', '')) and 'Quy cách: ' + clean(r['size']),
                                    clean(r.get('description', ''))) if x)[:300]
    active = 'Yes' if (r['price'] and not flags) else 'No'
    note = 'Giá liên hệ / Price on request' if call else ''
    out.append(dict(code=r['code'], name=name, unit=clean(r['unit']), price=r['price'] or '', vat='', category=r['category'], supplier=SUPPLIER,
                    active=active, image=r['image'], page=r['page'], specs=specs, note=note, flags=', '.join(flags)))

wb = Workbook(); ws = wb.active; ws.title = 'Catalog'
H = ['Code', 'Name', 'Unit', 'Price', 'VAT %', 'Category', 'Supplier', 'Active', 'Image', 'Source page', 'Specs', 'Note', 'Review']
ws.append(H)
for o in sorted(out, key=lambda o: (o['page'], o['code'])):
    ws.append([o['code'], o['name'], o['unit'], o['price'], o['vat'], o['category'], o['supplier'], o['active'], o['image'], o['page'], o['specs'], o['note'], o['flags']])
hdr = PatternFill('solid', fgColor='0F5132')
for c in ws[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = hdr
for i, w in enumerate([16, 60, 10, 12, 7, 30, 12, 8, 18, 8, 60, 28, 22], 1): ws.column_dimensions[get_column_letter(i)].width = w
ws.freeze_panes = 'A2'; ws.auto_filter.ref = ws.dimensions
for row in ws.iter_rows(min_row=2):
    row[3].number_format = '#,##0'
    if row[12].value: row[12].fill = PatternFill('solid', fgColor='FFF4D6')

rv = wb.create_sheet('Review')
rv.append(H)
for o in sorted(out, key=lambda o: (o['page'], o['code'])):
    if o['flags'] and o['flags'] != 'image?': rv.append([o['code'], o['name'], o['unit'], o['price'], o['vat'], o['category'], o['supplier'], o['active'], o['image'], o['page'], o['specs'], o['note'], o['flags']])
for c in rv[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = hdr
for i, w in enumerate([16, 60, 10, 12, 7, 30, 12, 8, 18, 8, 60, 28, 22], 1): rv.column_dimensions[get_column_letter(i)].width = w
# codes that exist in the PDF but were not captured -> manual follow-up
from cells import page_lines
from scan import CODE
seen = {}
for i in range(len(_pdf)):
    for c in page_lines(_pdf[i]):
        if CODE.match(c['text']): seen.setdefault(c['text'], i + 1)
nc = wb.create_sheet('Not captured')
nc.append(['Code', 'PDF page'])
for c, p in sorted(seen.items(), key=lambda kv: (kv[1], kv[0])):
    if c not in best: nc.append([c, p])
for c in nc[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = hdr
print('codes in PDF', len(seen), '| not captured', nc.max_row - 1)
wb.save(f'{OUT}/Catalog_import.xlsx')

used = set(o['image'] for o in out if o['image'])
for f in used:
    if os.path.exists(f'img/{f}'): shutil.copy(f'img/{f}', f'{OUT}/images/{f}')

# HTML preview
cards = []
for o in sorted(out, key=lambda o: (o['page'], o['code'])):
    img = f'<img loading="lazy" src="images/{o["image"]}">' if o['image'] else '<div class="noimg">no image</div>'
    price = f'{o["price"]:,}'.replace(',', '.') + ' đ' if o['price'] else ('CALL' if o['note'] else '—')
    fl = f'<div class="fl">{html.escape(o["flags"])}</div>' if o['flags'] else ''
    cards.append(f'<div class="c" data-s="{html.escape((o["code"]+" "+o["name"]+" "+o["category"]).lower())}">{img}<b>{html.escape(o["name"])}</b>'
                 f'<div>{o["code"]} · {html.escape(o["unit"])} · <strong>{price}</strong></div><div class="m">{html.escape(o["category"])} · p.{o["page"]}</div>{fl}</div>')
open(f'{OUT}/preview.html', 'w', encoding='utf-8').write('''<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Catalog preview</title>
<style>body{font:14px Arial;margin:0;background:#f4f6f8}header{position:sticky;top:0;background:#0f5132;color:#fff;padding:10px 16px}input{width:100%;max-width:420px;padding:7px;border-radius:6px;border:0}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;padding:12px}.c{background:#fff;border:1px solid #dde3ea;border-radius:8px;padding:8px}.c img{width:100%;height:120px;object-fit:contain;background:#fff}
.noimg{height:120px;display:flex;align-items:center;justify-content:center;color:#999;background:#f0f0f0}.m{color:#666;font-size:12px}.fl{margin-top:4px;background:#fff4d6;color:#8a5300;font-size:12px;padding:2px 5px;border-radius:4px}</style>
<header><input id=q placeholder="Search code / name / category" oninput="f()"> <span id=n></span></header><main id=m>''' + ''.join(cards) + '''</main>
<script>function f(){var q=document.getElementById('q').value.toLowerCase(),k=0;document.querySelectorAll('.c').forEach(function(e){var s=e.dataset.s.indexOf(q)>=0;e.style.display=s?'':'none';if(s)k++});document.getElementById('n').textContent=k+' items'}f()</script>''')

n = len(out)
print('items', n, '| with price', sum(1 for o in out if o['price']), '| CALL', sum(1 for o in out if o['note']), '| with image', sum(1 for o in out if o['image']),
      '| active', sum(1 for o in out if o['active'] == 'Yes'), '| needs review', sum(1 for o in out if o['flags'] and o['flags'] != 'image?'))
print(collections.Counter(f for o in out for f in o['flags'].split(', ') if f).most_common())
