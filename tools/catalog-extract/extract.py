import pypdfium2 as pdfium, pypdfium2.raw as raw, re, os, json, sys
from scan import CODE
from cells import page_lines
PRICE = re.compile(r'(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:VN[ĐD]|đ|VND)', re.I)
SCALE = 3.0
os.makedirs('img', exist_ok=True)
pdf = pdfium.PdfDocument(os.environ.get('CATALOG_PDF', 'catalogue.pdf'))
NOISE = re.compile(r'^(VĂN PHÒNG PHẨM|GIẤY IN|GIẤY PHOTO|GIẤY NHẮN|- PHÂN TRANG|- BÌA MÀU|GIẤY DECAL|BÚT CÁC LOẠI|FILE TÀI LIỆU|- TRÌNH KÝ|Giá trong|Giá chưa|Vui lòng|The price|BEST SELLER|\d{1,3}$|Price:?$)')
COLKEY = [('item no','code'),('tên','name'),('kích','size'),('đơn vị','unit'),('đơn giá','price'),('xuất xứ','origin'),('mô tả','description'),('màu','color'),('item','code'),('origin','origin'),('color','color'),('size','size'),('capacity','size'),('weight','size'),('describe','description'),('unit','unit'),
          ('price','price'),('status','status'),('warranty','warranty'),('manufacture','manufacturer'),('dimension','size'),('specification','size')]

def price_text(s):
    s=sq(s)
    if re.search(r'\bCALL\b|liên hệ|lien he',s,re.I): return 'CALL'
    return ''

def money(s):
    m = PRICE.search(s or '')
    return int(re.sub(r'[.,]', '', m.group(1))) if m else None
def sq(s): return re.sub(r'\s+', ' ', s or '').strip()
def cx(b): return (b['x0']+b['x1'])/2

def page_images(p):
    H = p.get_height(); out=[]
    for o in p.get_objects(filter=[raw.FPDF_PAGEOBJ_IMAGE], max_depth=5):
        l,b,r,t = o.get_bounds()
        if (r-l) < 22 or (t-b) < 22: continue
        out.append(dict(x0=l,x1=r,top=H-t,bot=H-b))
    return out
def union(bs): return dict(x0=min(b['x0'] for b in bs), x1=max(b['x1'] for b in bs), top=min(b['top'] for b in bs), bot=max(b['bot'] for b in bs))

def split_fields(txt):
    seq = ['Item No','Manufacture','Color','Origin','Size / Weight','Status','Describe','Unit','Warranty','Price:']
    pos=[]; cur=0
    for lb in seq:
        pat = r'Size\s*/\s*W\s*eight' if lb.startswith('Size') else re.escape(lb)
        if lb in ('Unit','Describe','Color','Size / Weight','Item No','Price:'): pat = r'(?:^|\n)\s*' + pat
        m = re.compile(pat).search(txt, cur)
        if m: pos.append((lb, m.start(), m.end())); cur = m.end()
    f={}
    for k,(lb,s,e) in enumerate(pos):
        end = pos[k+1][1] if k+1 < len(pos) else len(txt)
        f[lb] = sq(txt[e:end])
    return f

def process_page(pi, cropper):
    p = pdf[pi]; W,H = p.get_size(); L = page_lines(p); IM = page_images(p); tp = p.get_textpage()
    def text_in(x0,top,x1,bot): return tp.get_text_bounded(x0, H-bot, x1, H-top).replace('\r','')
    halves = [(0,W)] if W < 900 else [(0,W/2),(W/2,W)]
    rows=[]
    for hx0,hx1 in halves:
        LL = [x for x in L if hx0 <= cx(x) < hx1 and not (x['x0']>hx1-45 and x['x1']-x['x0']<20 and x['top']>200)]  # drop side tabs
        II = [x for x in IM if hx0 <= cx(x) < hx1 and not ((x['x1']-x['x0']) > 0.7*(hx1-hx0) and (x['bot']-x['top']) < 60)]
        codes = [x for x in LL if CODE.match(x['text'])]
        labels = [x for x in LL if x['text'].lower().startswith('item no')]
        cards=[]; heads=[]
        for lb in labels:
            manu = [y for y in LL if y['text'].startswith('Manufacture') and abs(y['top']-lb['top'])<5 and y['x0']>lb['x0'] and y['x0']<lb['x0']+260]
            (cards if manu else heads).append(lb)
        used=set()
        blocks=[]   # (b0,b1,top,bot) for exclusion of titles/images
        # ---------- cards
        lefts = sorted(set(round(l['x0']) for l in cards))
        for lb in cards:
            b0 = lb['x0']-6; nxt=[v for v in lefts if v > lb['x0']+150]; b1 = nxt[0]-6 if nxt else min(hx1, lb['x0']+300)
            pr = sorted([y for y in LL if y['text'].startswith('Price') and b0<=y['x0']<b1 and lb['top']<y['top']<lb['top']+110], key=lambda y:y['top'])
            # only the price lines of THIS card: stop at a following card label in the same column
            nxt_lb=[o['top'] for o in cards if o is not lb and b0-8<=o['x0']<b1 and o['top']>lb['top']+10]
            if nxt_lb: pr=[y for y in pr if y['top']<min(nxt_lb)-10]
            bot = (pr[-1]['bot'] if pr else lb['bot']+78)+2
            f = split_fields(text_in(b0, lb['top']-2, b1, bot))
            prices=[]
            for y in pr:
                t_=sq(text_in(y['x0']-1, y['top']-1, b1, y['bot']+1))
                prices.append((t_, money(t_), price_text(t_)))
            f['_prices']=prices
            own = sorted([c for c in codes if lb['top']-4<=c['top']<=lb['top']+28 and lb['x1']-3 <= c['x0'] < b1 and c['x0']<lb['x0']+150], key=lambda c:c['top'])
            variants = [(c,'') for c in own]
            if not own:  # variant strip right below the price line (code field left empty)
                strip = [c for c in codes if b0<=c['x0']<b1 and bot-4 <= c['top'] <= bot+34]
                strip=sorted(strip,key=lambda c:c['x0'])
                for k,c in enumerate(strip):
                    nx=strip[k+1]['x0']-2 if k+1<len(strip) else min(b1,c['x0']+62)
                    col=sq(' '.join(y['text'] for y in LL if c['x0']-3<=y['x0']<nx and c['top']+3<y['top']<c['bot']+18 and not CODE.match(y['text'])))
                    variants.append((c,col))
            for c,_ in variants: used.add(id(c))
            blocks.append(dict(b0=b0,b1=b1,top=lb['top'],bot=bot+(30 if not own else 0),lb=lb,f=f,variants=variants))
        def prefix(c): return re.split(r'-',c)[0]
        for lab in [y for y in LL if y['text'].startswith('Color Code')]:
            rowc=sorted([c for c in codes if id(c) not in used and abs(c['top']-lab['top'])<8 and c['x0']>lab['x0']-2 and c['x0']<lab['x0']+260],key=lambda c:c['x0'])
            for k,c in enumerate(rowc):
                nx=rowc[k+1]['x0']-2 if k+1<len(rowc) else c['x0']+62
                col=sq(' '.join(y['text'] for y in LL if c['x0']-3<=y['x0']<nx and c['top']+3<y['top']<c['bot']+18 and not CODE.match(y['text'])))
                tgt=[q for q in blocks if any(prefix(v[0]['text'])==prefix(c['text']) for v in q['variants'])]
                if not tgt:
                    near=[q for q in blocks if q['b0']-60<=c['x0']<=q['b1']+60]
                    near.sort(key=lambda q: abs(q['top']-c['top']) if q['top']>=c['top'] else abs(c['top']-q['bot'])+500)
                    tgt=near[:1]
                if tgt: tgt[0]['variants'].append((c,col)); used.add(id(c))
        for q in blocks:
            above=[y for y in LL if q['b0']<=y['x0']<q['b1'] and q['top']-38<=y['top']<q['top']-2 and not NOISE.match(y['text']) and not CODE.match(y['text'])
                   and not any(o is not q and o['b0']==q['b0'] and o['top']-2<=y['top']<=o['bot'] for o in blocks)]
            above.sort(key=lambda y:y['top']); title=[]; last=q['top']
            for y in reversed(above):
                if last-y['bot']<9: title.insert(0,y['text']); last=y['top']
                else: break
            q['name']=sq(' '.join(title)); q['title_top']=last
            prevs=[o['bot'] for o in blocks if o is not q and o['b0']==q['b0'] and o['bot']<=q['top']]
            ytop=max(prevs) if prevs else 40
            ims=[i for i in II if q['b0']-12<=cx(i)<q['b1']+12 and i['top']>=ytop-4 and i['bot']<=q['title_top']+6]
            q['img']=union(ims) if ims else None
            f=q['f']; pl=f.get('_prices',[])
            for vi,(c,col) in enumerate(q['variants']):
                pt=pl[vi] if len(pl)>1 and len(pl)==len([v for v in q['variants'] if abs(v[0]['top']-q['lb']['top'])<30]) and vi<len(pl) else (pl[0] if pl else ('',None,''))
                rows.append(dict(page=pi+1, layout='card', code=c['text'], name=q['name'], variant=col or f.get('Color',''), manufacturer=f.get('Manufacture',''),
                    origin=f.get('Origin',''), size=f.get('Size / Weight',''), status=f.get('Status',''), description=f.get('Describe',''), unit=f.get('Unit',''),
                    price=pt[1], price_note=pt[2] or ('' if pt[1] else ''), price_label=pt[0] if len(pl)>1 else '', _img=q['img'], _y=q['top'], _half=(hx0,hx1)))
        # ---------- tables
        heads.sort(key=lambda h:h['top'])
        ext={}
        for h in heads:
            hr=[y for y in LL if abs(y['top']-h['top'])<12 and (y is h or any(k in y['text'].lower() for k,_ in COLKEY)) and not CODE.match(y['text'])]
            hr=sorted(hr,key=lambda y:y['x0']); ci=hr.index(h) if h in hr else 0; lo=ci
            while lo>0 and hr[lo]['x0']-hr[lo-1]['x1']<200: lo-=1
            hi_=ci
            while hi_+1<len(hr) and hr[hi_+1]['x0']-hr[hi_]['x1']<200: hi_+=1
            hr=hr[lo:hi_+1]; ext[id(h)]=(min(y['x0'] for y in hr), max(y['x1'] for y in hr)+14)
        for hi,h in enumerate(heads):
            hrow=[y for y in LL if abs(y['top']-h['top'])<12 or (y['top']<h['top']+14 and y['bot']>h['bot']-2 and y['top']>h['top']-6)]
            hrow=[y for y in hrow if not CODE.match(y['text']) and (y is h or any(k in y['text'].lower() for k,_ in COLKEY))]
            hrow=sorted(hrow,key=lambda y:y['x0'])
            ci=hrow.index(h) if h in hrow else 0
            lo=ci
            while lo>0 and hrow[lo]['x0']-hrow[lo-1]['x1']<200: lo-=1
            hi=ci
            while hi+1<len(hrow) and hrow[hi+1]['x0']-hrow[hi]['x1']<200: hi+=1
            hrow=hrow[lo:hi+1]
            pr=[y for y in hrow if y['text'].lower().startswith('price')]
            right=(max(y['x1'] for y in pr)+14) if pr else max(y['x1'] for y in hrow)+14
            left=max(hx0, min(y['x0'] for y in hrow)-60)
            cols=[]
            for y in hrow:
                if y['x0']>right: continue
                key=next((v for k,v in COLKEY if k in y['text'].lower()),None)
                if key: cols.append((key,cx(y)))
            for o in heads:
                if o is h or abs(o['top']-h['top'])>25: continue
                olo,ohi=ext[id(o)]
                if olo>ext[id(h)][1]-30 and olo<right: right=min(right,olo-2)
                if ohi<ext[id(h)][0]+30 and ohi>left: left=max(left,ohi+2)
            nxt_head=[o['top'] for o in heads if o['top']>h['top']+5 and left-80<=o['x0']<=right]
            nxt_card=[q['top'] for q in blocks if q['top']>h['top']+5 and left-80<=q['b0']<=right]
            limit=min(nxt_head+nxt_card+[H-10])
            tcodes=sorted([c for c in codes if id(c) not in used and left<=c['x0']<right and h['bot']<=c['top']<limit-2], key=lambda c:(c['top'],c['x0']))
            if not tcodes: continue
            # row groups
            groups=[]
            for c in tcodes:
                if groups and abs(groups[-1][0]['top']-c['top'])<7: groups[-1].append(c)
                else: groups.append([c])
            tops=[g[0]['top'] for g in groups]
            # price positions for row bottoms
            title_lines=[y for y in LL if left-10<=y['x0']<right and h['top']-48<=y['top']<h['top']-3 and not NOISE.match(y['text']) and not CODE.match(y['text']) and y['text']!='CALL' and (y['bot']-y['top'])<17 and not re.fullmatch(r'(\S{1,2}\s)+\S{0,2}', y['text']) and not any(k in y['text'].lower() for k in ('đơn vị','đơn giá','kích thước')) and not any(o['b0']-4<=y['x0']<o['b1'] and o['top']-2<=y['top']<=o['bot']+4 for o in blocks)]
            title_lines.sort(key=lambda y:y['top'])
            gname=sq(' '.join(y['text'] for y in title_lines[-2:])) if title_lines else ''
            tbl=[]
            for gi,g in enumerate(groups):
                top=g[0]['top']-8; bot=(tops[gi+1]-8) if gi+1<len(groups) else min(limit-2, g[0]['bot']+45)
                cells=[y for y in LL if top<=y['top']<bot and left<=y['x0']<right and not CODE.match(y['text'])]
                if len(g)>1:
                    gl=min(o['x0'] for o in g); gr=max(o['x1'] for o in g)
                    cells=[y for y in cells if y['x1']<=gl+2 or y['x0']>=gr+18]
                vals={}
                price=None; pnote=''; extra=[]
                for y in sorted(cells,key=lambda y:(round(y['top']/4),y['x0'])):
                    if PRICE.search(y['text']) and cx(y)>cx(cells[0]) : price=money(y['text']) if price is None else price; continue
                    if price_text(y['text'])=='CALL': pnote='CALL'; continue
                    if not cols: extra.append(y['text']); continue
                    key=min(cols,key=lambda k:abs(k[1]-cx(y)))[0]
                    vals.setdefault(key,[]).append(y['text'])
                for c in g:
                    var=''
                    if len(g)>1:  # matrix of variants: cells under each code, same column
                        nx=min([o['x0'] for o in g if o['x0']>c['x0']+5]+[c['x0']+62,right])-2
                        under=[y for y in LL if c['top']+3<y['top']<bot and c['x0']-4<=y['x0']<nx and not CODE.match(y['text'])]
                        var=sq(' '.join(y['text'] for y in sorted(under,key=lambda y:(y['top'],y['x0']))))
                    tbl.append(dict(page=pi+1, y=g[0]['top'], layout='table' if len(g)==1 else 'matrix', code=c['text'], gname=gname, vals={k:sq(' '.join(v)) for k,v in vals.items()}, variant=var, price=price, pnote=pnote, extra=sq(' '.join(extra))))
            # inherit merged-cell values
            for key in ('color','unit','origin','status','manufacturer','description','warranty'):
                have=set(r['vals'][key] for r in tbl if r['vals'].get(key))
                if len(have)==1:
                    v=next(iter(have))
                    for r in tbl: r['vals'].setdefault(key,v)
            for r in tbl:
                v=r['vals']
                core=sq(re.sub(r'(?i)\b(size\s*/?\s*\(?mm\)?|size\s*/\s*weight|item no\.?|tên sản phẩm|kích thước|describe|origin|price)\b','',v.get('code','')+' '+v.get('name','')+' '+v.get('size','') + ' ' + r['extra']))
                rows.append(dict(page=pi+1, layout=r['layout'], code=r['code'], name=sq(r['gname']+(' - '+core if core else '')), variant=r['variant'] or v.get('color',''),
                    manufacturer=v.get('manufacturer',''), origin=v.get('origin',''), size=v.get('size',''), status=v.get('status',''), description=v.get('description',''),
                    unit=v.get('unit',''), price=r['price'], price_note=r.get('pnote',''), price_label='', _img=None, _y=r['y'], _half=(hx0,hx1), _hdr=h, _left=left, _right=right, _ytop=None))
            # group image
            prevb=[q['bot'] for q in blocks if q['bot']<h['top'] and left-80<=q['b0']<=right]
            prevt=[o['top']+60 for o in heads if o['top']<h['top']-5 and left-80<=o['x0']<=right]
            ytop=max(prevb+prevt+[40])
            ims=[i for i in II if left-20<=cx(i)<right+20 and i['top']>=ytop-6 and i['bot']<=h['top']+4]
            if not ims:
                lastbot=max(c['bot'] for c in tcodes)+4
                ims=[i for i in II if (cx(i)<left or cx(i)>=right) and i['top']<lastbot and i['bot']>h['top']-6 and (left-260<=cx(i)<right+260)]
            gi_=union(ims) if ims else None
            for r in rows:
                if r.get('_hdr') is h: r['_img']=gi_
    # section / category per row: nearest big banner (height >= 17.5pt) above it on the same half page
    def clean_cat(t):
        t=re.sub(r'[　-鿿＀-￯゠-ヿ぀-ゟ]+','',t)
        return sq(re.sub(r'\s*[／/]\s*$','',sq(t)))
    for r in rows:
        hx0,hx1=r.pop('_half'); y=r.pop('_y')
        cand=[c for c in L if hx0<=cx(c)<hx1 and c['x0']<hx1-50 and (c['bot']-c['top'])>=17.5 and c['top']<y and c['top']<H-60
              and not any(ch.isdigit() for ch in c['text']) and len(clean_cat(c['text']))>=5 and not NOISE.match(c['text'])]
        cand.sort(key=lambda c:-c['top'])
        r['category']=clean_cat(cand[0]['text']) if cand else ''
    # crops
    page_img=None; cache={}
    for r in rows:
        r['image']=''
        b=r.pop('_img',None)
        for k in ('_hdr','_left','_right','_ytop'): r.pop(k,None)
        if b:
            key=tuple(round(b[k]) for k in ('x0','x1','top','bot'))
            if key not in cache:
                if page_img is None: page_img=p.render(scale=SCALE).to_pil()
                cache[key]=cropper(page_img,b,f"p{pi+1:03d}_{len(cache)+1}")
            r['image']=cache[key]
    return rows

def crop(page_img, box, name, pad=3):
    x0,y0,x1,y1=[int(v*SCALE) for v in (box['x0']-pad,box['top']-pad,box['x1']+pad,box['bot']+pad)]
    im=page_img.crop((max(0,x0),max(0,y0),min(page_img.width,x1),min(page_img.height,y1)))
    im.thumbnail((420,420)); im.convert('RGB').save(f'img/{name}.jpg',quality=80,optimize=True)
    return f'{name}.jpg'

if __name__=='__main__':
    pages=[int(a) for a in sys.argv[1:]] or range(1,len(pdf)+1)
    allrows=[]
    for pn in pages:
        try: allrows+=process_page(pn-1,crop)
        except Exception as e:
            import traceback; print('ERR page',pn,repr(e)); traceback.print_exc()
    json.dump(allrows,open('rows.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
    print(len(allrows),'rows')
