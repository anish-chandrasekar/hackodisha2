"""Generate fictional, text-selectable examples. All amounts are synthetic."""
from pathlib import Path
import os, reportlab
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT = Path(__file__).resolve().parents[1] / 'samples'
font = os.environ.get("KFS_FONT", "/System/Library/Fonts/Supplemental/Georgia.ttf")
pdfmetrics.registerFont(TTFont("Body", font))
pdfmetrics.registerFont(TTFont("Heading", str(Path(reportlab.__file__).parent/'fonts/VeraBd.ttf')))

def make(folder=ROOT, kind="sample", fee="5,000", service="3,500"):
    ref, lender, principal, months, emi, base, ink, tint = {
        "sample": ("026", "Nila Credit", "1,00,000", 12, "9,000", fee, "#135746", "#e7f1ed"),
        "conflict": ("047", "Copperleaf Finance", "2,50,000", 24, "11,900", "2,500", "#89461f", "#faeee5"),
        "clean": ("058", "Coastline Credit", "75,000", 10, "8,000", "1,500", "#225587", "#ebf2fb"),
        "missing": ("063", "Vale Finance", "1,50,000", 18, None, "3,000", "#5e4a83", "#f1edfa"),
    }[kind]
    folder.mkdir(exist_ok=True, parents=True)
    for kfs in (True, False):
        title = "Key Facts Statement" if kfs else "Loan agreement"
        c = Canvas(str(folder / ('kfs.pdf' if kfs else 'agreement.pdf')), pagesize=(600, 800), invariant=1, initialFontName="Body")
        c.setTitle(title + " | Fictional demo")
        def line(y, text, size=12, face="Body", color=ink, x=46):
            c.setFillColor(color)
            c.setFont(face,size)
            c.drawString(x,800-y,text)
        def bar(y,text):
            c.setFillColor(tint)
            c.rect(40,785-y,520,34,fill=1,stroke=0)
            line(y+2,text,11,"Heading")
        def page(num):
            line(54,lender.upper(),13,"Heading")
            line(54,"FICTIONAL DEMO DOCUMENT",10,"Heading",x=385)
            line(109,title,29)
            line(140,f"Reference  FP-{ref}     /     Fixed instalments     /     INR",11)
            c.setStrokeColor("#a8bab6")
            c.line(45,70,555,70)
            line(757,"Illustrative terms only. No offer of credit.",10)
            line(757,f"Page {num} of {1 if kfs else 2}",10,x=485)
        page(1)
        bar(201, "01    Loan terms")
        line(252,f"1.1   Sanctioned principal: ₹{principal}")
        line(294,f"1.2   Repayment: {months} monthly instalments" + (" (amount pending)." if emi is None else f" of ₹{emi} each."))
        line(336,"1.3   Payments fall due on the fifth day of each month.")
        bar(403,"02    Fees and deductions")
        deduction="6,500" if kind=="conflict" and not kfs else base
        line(454,"2.1   Processing "+("fee" if kfs else "charge")+f": ₹{deduction} deducted upfront from the loan.")
        line(496,"2.2   The balance is transferred to the borrower's account.")
        if kfs:
            line(628,"Please read the accompanying agreement before signing.",12)
        else:
            line(628,"Additional terms continue on the following page.")
            c.showPage()
            page(2)
            bar(201,"03    Servicing")
            if kind=="sample":
                line(252,f"3.1   A service charge of ₹{service} applies to this loan.")
                line(303,"The borrower may request a written statement of charges.")
                bar(403,"04    Transfer to another lender")
                line(454,"4.1   A takeover charge of 4% of the outstanding principal applies")
                line(475,"if the borrower switches lenders.")
            else:
                line(252,"3.1   Statements are available on request.")
            line(640,"Borrower signature   ___________________________")
        c.save()

if __name__=="__main__":
    make()
    for kind in ("clean","missing","conflict"):
        make(ROOT/kind,kind)
