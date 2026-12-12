"""Run PDFium in a short-lived process. No files written."""
import sys, json, re
import pypdfium2 as pdf

def read(data, number):
    doc=pdf.PdfDocument(data)
    if not 1 <= len(doc) <= 20:
        raise ValueError("Use a PDF with 1 to 20 pages.")
    out=[]
    for n in ([number] if number>=0 else range(len(doc))):
        page=doc[n]
        w,h=page.get_size()
        if min(w,h)<50 or max(w,h)>5000:
            raise ValueError("Unsupported page dimensions. Export a standard PDF.")
        if number>=0:
            page.render(scale=min(1600/w,2200/h)).to_pil().save(sys.stdout.buffer,format="PNG")
            return
        tp=page.get_textpage()
        if tp.count_chars()>18000:
            raise ValueError(f"Page {n+1} has too much text. Export a simpler PDF.")
        raw=tp.get_text_range()
        if len(raw.strip())<12:
            raise ValueError(f"Page {n+1} needs readable text. Run OCR or replace this scan.")
        rows=[]
        for m in re.finditer(r'[^\r\n]+',raw):
            s=' '.join(m.group().split())
            if not s: continue
            box=None
            if not page.get_rotation() and len(raw)==tp.count_chars():
                boxes=[tp.get_rect(i) for i in range(tp.count_rects(m.start(),len(m.group())))]
                if boxes:
                    x,b,r,t=zip(*boxes)
                    box=[round(v,5) for v in (min(x)/w,1-max(t)/h,(max(r)-min(x))/w,(max(t)-min(b))/h)]
            rows.append(dict(text=s,box=box,page=n+1))
        out.append(rows)
        page.close()
    print(json.dumps(out))

if __name__=="__main__":
    try: read(sys.stdin.buffer.read(),int(sys.argv[1]))
    except ValueError as e: print(json.dumps({"error":str(e)}))
    except Exception: print(json.dumps({"error":"Cannot open this PDF. Replace damaged or password-protected files."}))
