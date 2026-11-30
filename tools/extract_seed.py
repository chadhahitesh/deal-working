"""Build server/seed/seed.json from the recalculated KHG price-list workbook (values)."""
import openpyxl, json, sys
WB = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/src/KHG_Price_List_Calculator.xlsx'
wb = openpyxl.load_workbook(WB, data_only=True)
R = wb['Rate Master']; M = wb['Master']; E = wb['EW Prices']; SH = wb['Hyundai Schemes']; A = wb['Accessories']
v = lambda c: R[c].value
ICS = [R.cell(82, j).value for j in range(2, 13)]
def mat(r0, r1):
    out = {}
    for r in range(r0, r1 + 1):
        k = R.cell(r, 1).value
        if not k: continue
        out[k] = {ICS[j]: R.cell(r, 2 + j).value for j in range(11) if isinstance(R.cell(r, 2 + j).value, (int, float))}
    return out
rates = dict(
    dep=v('B5'), gstIns=v('B6'), fix=v('B7'), tcsTh=v('B8'), tcsR=v('B9'), s1=v('B10'), s2=v('B11'), bhSafe=v('B12'), bhMult=v('B13'),
    taxiReg=v('B14'), fastag=v('B15'), cess=v('B16'),
    rto={R.cell(r, 2).value: dict(name=R.cell(r, 1).value, ind=[R.cell(r, c).value for c in (3, 4, 5)], corp=[R.cell(r, c).value for c in (6, 7, 8)],
                                   bh=[R.cell(r, c).value for c in (9, 10, 11)]) for r in range(19, 23)},
    slabs=[dict(name=R.cell(r, 1).value, upto=R.cell(r, 2).value, odB=R.cell(r, 3).value, defAdd=R.cell(r, 4).value, tp3=R.cell(r, 5).value,
                tp1Taxi=R.cell(r, 6).value, odTaxi=R.cell(r, 7).value, odA=R.cell(r, 8).value) for r in range(27, 31)],
    zone=v('B31'),
    covers={k: dict(priv=R.cell(r, 2).value, taxi=R.cell(r, 3).value) for k, r in
            (('cpa', 34), ('paSeat', 35), ('paDriver', 36), ('llDriver', 37), ('cngTp', 38), ('cngOd', 39))},
    taxiAdd=v('B42'), includeBP=v('B44'), insurer=v('B46'), addFixed=v('B47'), includeCPA=v('B48'),
    insurers=ICS, cpaByInsurer={R.cell(r, 1).value: R.cell(r, 2).value for r in range(50, 61)},
    addon=mat(64, 78), bp=mat(83, 84), maxDisc=mat(89, 108),
    perModel={R.cell(r, 1).value: dict(disc=R.cell(r, 2).value or 0, taxiFit=R.cell(r, 3).value or 0) for r in range(113, 128)},
    categories={R.cell(r, 1).value: dict(disc=(R.cell(r, 2).value if isinstance(R.cell(r, 2).value, (int, float)) else 'max'), comm=R.cell(r, 3).value) for r in range(232, 236)},
    ew=dict(type=R['O5'].value, slab=R['O6'].value, plan=R['O7'].value, comm=R['O8'].value), sotComm=R['O9'].value,
    dealTarget=5000, financePct=0, kitPct=0, otherAccPct=0.20,
)
variants = []
for r in range(2, M.max_row + 1):
    c = [x.value for x in M[r]]
    if not c[0]: continue
    variants.append(dict(model=c[0], fuel=c[1], cc=c[2], trans=c[3], variant=c[4], code=c[5], dpc=round(c[6], 2), dm=round(c[7], 2), ex=c[8],
                         sot=c[10] or 0, rmk=c[11] or 0, kit=c[12] or 0, usage=c[13], seats=c[15], ewGroup=c[16], ewFt=c[17], schemeKey=c[18]))
plans = [E.cell(3, c).value for c in range(5, 13)]
ew = {}
for r in range(4, E.max_row + 1):
    k = E.cell(r, 1).value
    if not k: continue
    ew[k] = {plans[i]: E.cell(r, 5 + i).value for i in range(8) if isinstance(E.cell(r, 5 + i).value, (int, float))}
schemes = []
for r in range(10, SH.max_row + 1):
    k = SH.cell(r, 1).value
    if not k or not isinstance(SH.cell(r, 4).value, (int, float)): continue
    x = [SH.cell(r, c).value or 0 for c in range(1, 13)]
    schemes.append(dict(key=x[0], model=x[1], trim=x[2], gst=x[3], cash=x[4], diw=x[5], exch=x[6], scrap=x[7], upg=x[8], govt=x[9], corp=x[10], rur=x[11]))
schemeCfg = dict(includeDiwali=SH['D3'].value, share=SH['D4'].value, share2=SH['D5'].value, rshare=SH['D6'].value,
                 period="Nov'26 circular (1~13 Nov stated) · retail verification by 8 Dec'26")
acc = []
hdr = [c.value for c in A[3]]
for r in range(4, A.max_row + 1):
    m = A.cell(r, 1).value
    if not m or not A.cell(r, 4).value: continue
    acc.append(dict(model=m, category=A.cell(r, 3).value or 'Other', partNo=A.cell(r, 4).value, name=A.cell(r, 5).value, applicable=A.cell(r, 6).value or 'All',
                    ndp=A.cell(r, 8).value or 0, mrp=A.cell(r, 9).value or 0, khg=A.cell(r, 10).value or 0, price=round(A.cell(r, 11).value or 0), margin=round(A.cell(r, 13).value or 0)))
# expected values from the workbook Price List, used by the engine test
P = wb['Price List']; ph = [c.value for c in P[4]]
expect = []
for r in range(5, P.max_row + 1):
    d = dict(zip(ph, [c.value for c in P[r]]))
    if d['Model']: expect.append({k: d[k] for k in ('Model', 'Variant', 'Fuel', 'Insurer', 'INSURANCE (zone selected)', 'RTO Individual', 'RTO Corporate', 'BH passing RTO 2 yr',
                                                     'Ext Warranty (incl GST)', 'ON-ROAD INDIVIDUAL', 'ON-ROAD CORPORATE', 'Insurance commission', 'MAX DISCOUNT AT ZERO MARGIN (excl. insurance payout)',
                                                     'Policy premium as issued (incl GST)', 'TCS 1%', 'GST rate on car')})
json.dump(dict(rates=rates, variants=variants, ewPrices=ew, ewPlans=plans, schemes=schemes, schemeCfg=schemeCfg, accessories=acc), open('/home/claude/khg-app/server/seed/seed.json', 'w'), indent=0, default=str)
json.dump(expect, open('/home/claude/khg-app/tools/expected_pricelist.json', 'w'), default=str)
print(len(variants), len(ew), len(schemes), len(acc), list(rates['categories']), A.cell(3, 9).value, A.cell(3, 10).value, A.cell(3, 11).value, A.cell(3, 13).value)
