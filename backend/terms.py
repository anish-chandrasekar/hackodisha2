"""Amounts in paise. Every fact links to an original PDF line."""
import re
from decimal import Decimal, ROUND_HALF_UP
from pydantic import BaseModel, Field
from typing import Literal

class Term(BaseModel):
    field: Literal['principal','count','emi','processing','service','takeover','other']
    quote: str = Field(min_length=3,max_length=450)
    page: int = Field(ge=1,le=20)
    value: str | None
    timing: Literal['upfront','included','separate','conditional','recurring','unclear']='unclear'
    base: str=''
    trigger: str=''

class Extraction(BaseModel):
    terms:list[Term]=Field(max_length=80)

labels={'processing':'Processing fee','service':'Service charge','takeover':'Takeover charge',
        'principal':'Principal','count':'Instalment count','emi':'Monthly instalment','other':'Additional fee'}
money=r'(?:₹|INR\b|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)'
def paise(s):
    s=str(s).replace(',','').strip()
    if not re.fullmatch(r'\d{1,11}(?:\.\d{1,2})?',s): raise ValueError("Enter a valid non-negative amount.")
    return int(Decimal(s)*100)

def timing(s):
    if re.search(r'\b(if|upon|when|late|overdue|default)\b',s): return 'conditional'
    if re.search(r'\b(not|may|whether|or)\b',s): return 'unclear'
    if re.search(r'deducted|withheld|netted',s) and re.search(r'up.?front|disburs|from the loan',s): return 'upfront'
    if re.search(r'included in|part of',s) and re.search('emi|instal',s): return 'included'
    if re.search('per month|monthly|recurring',s): return 'recurring'
    if re.search('separately|in addition to',s): return 'separate'
    return 'unclear'

def locate(pages,page,quote):
    if not 1<=page<=len(pages): return None
    q=' '.join(quote.split())
    for row in pages[page-1]:
        if q and q in row['text']: return row

def extract(pages,doc,model=None):
    facts={}
    gaps=[]
    rows=[row for page in pages for row in page]
    def put(key,val,row,when='unclear'):
        fact=dict(**row,doc=doc,value=val,timing=when)
        if key in facts and (facts[key]['value'],facts[key]['timing'])!=(val,when):
            gaps.append(labels.get(key,key)+' has multiple readings.')
            fact.update(value=None,timing='unclear')
        facts[key]=fact
    for i,row in enumerate(rows):
        s=row['text'].lower()
        amounts=re.findall(money,s,re.I)
        v=paise(amounts[0]) if len(amounts)==1 else None
        if re.search(r'fees (and|&) (charges|deductions)|fee schedule|charges and fees',s): put('section',None,row)
        if re.search('sanctioned (principal|amount|loan)|loan amount|principal amount',s): put('principal',v,row)
        count=re.search(r'(\d{1,3})\s*(?:monthly )?(?:install?ments|emis)\b|(?:number of (?:install?ments|emis)|tenure)\s*:?\s*(\d{1,3})',s)
        if count and ('month' in s or 'emi' in s): put('count',int(count[1] or count[2]) or None,row)
        if re.search(r'\b(?:emi|monthly install?ments?)\b',s) and amounts and not re.search('fee|charge',s): put('emi',v,row)
        if re.search(r'\b(?:fee|charge|premium|charges|fees)\b',s) and (amounts or '%' in s):
            key=next((k for k in ('processing','service','takeover') if k in s),'other')
            if re.search('take.?over|switching lender',s): key='takeover'
            if key=='takeover':
                pct=re.search(r'(\d+(?:\.\d{1,2})?)\s*%\s*(?:of|on)\s*(?:the )?outstanding principal',s)
                if i+1<len(rows) and rows[i+1]['page']==row['page'] and rows[i+1]['text'].lower().startswith('if '):
                    row={**row,'text':row['text']+' '+rows[i+1]['text'],'extra':rows[i+1]['box']}
                put(key,paise(pct[1]) if pct and not amounts else None,row,'conditional')
            else: put(key,v if '%' not in s else None,row,timing(s) if key!='other' else 'unclear')
    if model:
        for term in model.terms:
            key=term.field
            row=locate(pages,term.page,term.quote)
            if not row or not term.value:
                gaps.append(labels[key]+': model evidence could not be verified.')
                continue
            try:
                val=int(term.value) if key=='count' else paise(term.value)
            except ValueError:
                gaps.append(labels[key]+': check the amount.')
                continue
            s=row['text'].lower()
            if key in facts:
                if row['page']!=facts[key]['page'] or row['text'] not in facts[key]['text']:
                    gaps.append(labels[key]+': model cited a different line. Check both readings.')
                    continue
                if val!=facts[key]['value']:
                    gaps.append(labels[key]+': model and document readings differ.')
                    facts[key]['value']=None
                else:
                    facts[key]['corroborated']=True
                continue
            matches=re.findall(money,s,re.I)
            if key=='count' or key=='takeover' or len(matches)!=1 or val!=paise(matches[0]) or not re.search(
                {'principal':'amount|principal|sanction','emi':'emi|monthly','processing':'process|origination','service':'servic','other':'fee|charge'}.get(key,'(?!)'),s):
                gaps.append(labels[key]+': check the original wording.')
                continue
            put(key,val,row,term.timing if timing(s)==term.timing else 'unclear')
    return facts,gaps

def reconcile(docs,models=(None,None)):
    (a,ga),(b,gb)=[extract(p,i,models[i]) for i,p in enumerate(docs)]
    gaps=ga+gb
    raw=' '.join(r['text'] for p in docs for page in p for r in page).lower()
    unsupported=bool(re.search(r'floating rate|variable (?:rate|install?ment)|\busd\b|\beur\b|\$|step.up',raw))
    if unsupported: gaps.append('Only fixed monthly INR loans are supported.')
    sources={k:[x[k] for x in (a,b) if k in x] for k in a.keys()|b.keys()}
    def common(k):
        values={x['value'] for x in sources.get(k,[])}
        if len(values)>1: gaps.append(labels[k]+' differs across documents.')
        return next(iter(values)) if len(values)==1 else None
    principal,count,emi=[common(k) for k in ('principal','count','emi')]
    for val,why in [(principal,'Principal'),(count,'Monthly payment count'),(emi,'Monthly payment amount')]:
        if val is None and not any(g.startswith(why+' differs') for g in gaps):
            gaps.append(why+' could not be confirmed.')
    fees=[]
    upfront=separate=0
    coverage='section' in a and any(k in a for k in ('processing','service','other'))
    if not coverage: gaps.append('KFS fee section could not be verified. Check the original for other deductions.')
    for k in ('processing','service','other','takeover'):
        if k not in sources: continue
        items=sources[k]
        v=items[0]['value']
        when=items[0]['timing']
        if len(items)==2 and v!=items[1]['value']:
            status='Amounts differ'
            v=None
        elif v is None: status='Could not verify'
        elif len(items)==2 and when!=items[1]['timing']:
            status='Timing differs'
            when='unclear'
        elif len(items)==1 and k not in a and not coverage: status='Could not verify'
        elif k=='takeover': status='Conditional'
        elif len(items)==1: status='Only found in '+('KFS' if k in a else 'agreement')
        elif when=='unclear': status='Timing unclear'
        else: status='Matches'
        confirmed=status=='Matches'
        if confirmed and when=='upfront': upfront+=v
        if confirmed and when=='separate': separate+=v
        if when=='recurring': gaps.append('Check whether recurring charges are included in each instalment.')
        question=('What outstanding balance and date would you use for the takeover charge if I switch lenders?' if k=='takeover'
                  else f"Is the {labels[k].lower()}"+(f" of {rupees(v)}" if v is not None else "")+" included in my instalments, deducted before disbursal, or payable separately? Please confirm the amount and due date in writing.")
        if status=='Amounts differ' and k!='takeover':
            question=f"The KFS lists {rupees(items[0]['value'])} for the {labels[k].lower()}, but the agreement lists {rupees(items[1]['value'])}. Which amount will you deduct? Please confirm my net deposit in writing."
        fees.append(dict(key=k,name=labels[k],value=v,timing=when,status=status,question=question,
                    refs=items+([a['section']] if k not in a and coverage else [])))
    blocked=any(f['timing']=='upfront' and f['value'] is None or f['status']=='Timing differs' for f in fees)
    net=None if unsupported or blocked or principal is None or not coverage or upfront>principal else principal-upfront
    total=None if unsupported or count is None or emi is None else count*emi
    diff=None if None in (total,net) else total-net
    scenarios=[]
    for f in fees:
        v=f['value']
        if f['key']=='service' and f['timing']=='unclear' and diff is not None and v is not None and v<=net:
            scenarios=[['Included in instalments',net,total+separate],['Deducted upfront',net-v,total+separate],['Paid separately',net,total+separate+v]]
    return dict(principal=principal,count=count,emi=emi,upfront=upfront,separate=separate,net=net,total=total,diff=diff,
                fees=fees,scenarios=scenarios,sources=sources,gaps=list(dict.fromkeys(gaps)),pages=list(map(len,docs)))

def rupees(v):
    if v is None: return 'unknown'
    s=str(abs(v)//100)
    chunks=[s[-3:]]
    s=s[:-3]
    while s: chunks.insert(0,s[-2:]); s=s[:-2]
    return ('−' if v<0 else '')+'₹'+','.join(chunks)+(f'.{abs(v)%100:02}' if v%100 else '')

def answer(r,q,balance=None,intent=''):
    s=q.lower()
    fees={f['key']:f for f in r['fees']}
    if balance is not None or intent=='switch' or re.search('switch|takeover|change bank|transfer|बैंक',s):
        f=fees.get('takeover')
        if not f or f['value'] is None: return 'No verified takeover rate on outstanding principal was found.',[],False
        rate=f['value']
        msg=f"The cited clause specifies {rate/100:g}% of outstanding principal if you switch lenders. This is outside scheduled repayments."
        if balance is None: msg+=' Enter the outstanding principal on the transfer date for an illustration.'
        else:
            p=paise(balance)
            fee=int((Decimal(p)*rate/10000).quantize(Decimal(1),rounding=ROUND_HALF_UP))
            msg+=f" Illustration using your balance: {rupees(p)} × {rate/100:g}% = {rupees(fee)}."
        return msg,f['refs'][:1],True
    if intent=='receive' or re.search('reach|receive|account|disburs|मिले',s):
        return ('Expected deposit after confirmed deductions: '+rupees(r['net'])+'. Unresolved charges could change this.' if r['net'] is not None else 'The principal or upfront deductions could not be verified.'),r['sources'].get('principal',[])[:1]+[f['refs'][0] for f in fees.values() if f['timing']=='upfront'],False
    if intent=='repay' or re.search('repay|how much.*pay|किस्त',s):
        return 'Scheduled instalments total '+rupees(r['total'])+'. This excludes separate and conditional charges.',r['sources'].get('emi',[])[:1]+r['sources'].get('count',[])[:1],False
    if intent in ('service','fees') or re.search('fee|charge|included|service|शुल्क',s):
        selected=[fees['service']] if 'service' in fees and (intent=='service' or re.search('included|service',s)) else list(fees.values())
        def describe(f):
            v=f['value']
            amt=f"{v/100:g}% of outstanding principal" if f['key']=='takeover' and v!=None else rupees(v)
            return f"{f['name']} ({amt}): "+('inclusion is unclear. '+f['question'] if f['timing']=='unclear' else f['timing']+' · '+f['status']+'.')
        return ' '.join(map(describe,selected)) or 'No verified fees found.',[f['refs'][0] for f in selected],False
    return 'I can check the deposit, repayments, fees or switching lenders. I could not verify an answer to that question.',[],False
