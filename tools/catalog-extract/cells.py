def page_lines(p, gap_split=6.5):
    """Text cells in content-stream order: [{x0,x1,top,bot,text}]. A cell ends at a line change or a horizontal gap,
    so table columns stay separate and overlapping text runs never interleave."""
    tp = p.get_textpage(); H = p.get_height(); n = tp.count_chars(); txt = tp.get_text_range(0, n)
    out = []; cur = None; pend = False
    def close():
        nonlocal cur
        if cur and cur['text'].strip():
            cur['text'] = cur['text'].strip(); out.append(cur)
        cur = None
    for i in range(min(n, len(txt))):
        c = txt[i]
        if c in '\r\n':
            close(); pend = False; continue
        if c.isspace():
            pend = True; continue
        l, b, r, t = tp.get_charbox(i, loose=True)
        if r <= l or t <= b:
            continue
        top, bot = H - t, H - b
        if cur is not None:
            gap = l - cur['x1']; h = max(cur['bot'] - cur['top'], 1)
            if abs(bot - cur['bot']) > 3.2 or gap < -2 or gap > max(gap_split, 0.55 * h):
                close()
        if cur is None:
            cur = dict(x0=l, x1=r, top=top, bot=bot, text=c); pend = False
        else:
            if pend or gap > 1.3: cur['text'] += ' '
            cur['text'] += c; cur['x1'] = max(cur['x1'], r); cur['top'] = min(cur['top'], top); pend = False
    close()
    return out
