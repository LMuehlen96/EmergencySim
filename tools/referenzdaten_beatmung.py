"""Referenzdaten Atemmechanik aus VitalDB und eICU-CRD-Demo (Auswertung vom 12.12.2026).

Aufruf: python3 tools/referenzdaten_beatmung.py "/Volumes/TOSHIBA EXT/Claude-Extern"
Benötigt pandas, numpy, pyarrow. Schreibt beatmung_je_fall.csv (VitalDB) und eicu_demo_beatmung_je_patient.csv.
Daten: VitalDB Open Dataset, CC BY 4.0 (Lee HC et al., Sci Data 2022;9:279);
eICU-CRD Demo 2.0.1, ODbL 1.0 (https://doi.org/10.13026/4mxk-na84).
"""
import sys, glob, os, zipfile
import numpy as np, pandas as pd, pyarrow.parquet as pq

B = sys.argv[1] if len(sys.argv) > 1 else "."
# ---- VitalDB: je Fall Median der Primus-Werte unter stabiler kontrollierter Beatmung
TR = ['COMPLIANCE', 'PIP_MBAR', 'PPLAT_MBAR', 'PEEP_MBAR', 'TV', 'MV', 'RR_CO2', 'SET_TV_L', 'SET_RR_IPPV', 'ETCO2', 'SET_INSP_TM', 'SET_INSP_PAUSE']
rows = []
for fp in sorted(glob.glob(B + '/VitalDB/faelle/*.parquet')):
    tb = pq.read_table(fp, columns=['dt', 'tname', 'nval'], filters=[('dname', '=', 'Primus'), ('tname', 'in', TR)]).to_pandas()
    if tb.empty:
        continue
    tb['dt'] = tb.dt.round(0)
    w = tb.pivot_table(index='dt', columns='tname', values='nval', aggfunc='last').sort_index().ffill(limit=30)
    need = ['TV', 'PIP_MBAR', 'PPLAT_MBAR', 'PEEP_MBAR', 'COMPLIANCE', 'RR_CO2', 'SET_TV_L', 'SET_RR_IPPV']
    if not all(c in w for c in need):
        continue
    m = (w.TV.between(200, 1200) & w.PIP_MBAR.between(8, 60) & w.RR_CO2.between(6, 30) & (w.PPLAT_MBAR > w.PEEP_MBAR)
         & (w.PIP_MBAR >= w.PPLAT_MBAR) & w.COMPLIANCE.between(5, 150) & (w.SET_TV_L > 0.15) & (w.SET_RR_IPPV >= 6))
    if 'ETCO2' in w:
        m &= w.ETCO2.between(20, 70)
    s = w[m]
    if len(s) < 30:
        continue
    r = {'caseid': int(os.path.basename(fp)[:-8]), 'n': len(s)}
    for c in ['COMPLIANCE', 'PIP_MBAR', 'PPLAT_MBAR', 'PEEP_MBAR', 'TV', 'MV', 'RR_CO2', 'ETCO2', 'SET_INSP_TM', 'SET_INSP_PAUSE']:
        if c in s:
            r[c] = s[c].median()
    r['DP'] = (s.PPLAT_MBAR - s.PEEP_MBAR).median()
    r['PRES'] = (s.PIP_MBAR - s.PPLAT_MBAR).median()
    rows.append(r)
vent = pd.DataFrame(rows)
cases = pd.read_csv(B + '/VitalDB/cases.csv', compression='gzip')
vent = vent.merge(cases[['caseid', 'age', 'sex', 'height', 'weight', 'bmi', 'approach', 'position']], on='caseid', how='left')
vent['PBW'] = np.where(vent.sex == 'M', 50, 45.5) + 0.91 * (vent.height - 152.4)
vent['VT_PBW'] = vent.TV / vent.PBW
vent.to_csv('beatmung_je_fall.csv', index=False)

# ---- eICU-Demo: je Patient Median aus respiratoryCharting
z = zipfile.ZipFile(B + '/Freie_Datensaetze/eicu-crd-demo-2.0.1.zip')
pre = 'eicu-collaborative-research-database-demo-2.0.1/'
rc = pd.read_csv(z.open(pre + 'respiratoryCharting.csv.gz'), compression='gzip', low_memory=False)
pt = pd.read_csv(z.open(pre + 'patient.csv.gz'), compression='gzip', low_memory=False)
L = {'Plateau Pressure': 'pplat', 'PEEP': 'peep', 'Exhaled TV (patient)': 'vte', 'Tidal Volume (set)': 'vtset',
     'Peak Insp. Pressure': 'pip', 'Pressure Support': 'ps', 'TV/kg IBW': 'vtkg'}
r = rc[rc.respchartvaluelabel.isin(L)].copy()
r['k'] = r.respchartvaluelabel.map(L)
r['val'] = pd.to_numeric(r.respchartvalue, errors='coerce')
w = r.dropna(subset=['val']).pivot_table(index=['patientunitstayid', 'respchartoffset'], columns='k', values='val', aggfunc='median').reset_index()
w['vt'] = w.vte.fillna(w.vtset)
ok = w.pplat.between(8, 50) & w.peep.between(0, 25) & (w.pplat > w.peep) & w.vt.between(150, 1200)
w.loc[ok, 'dp'] = w.pplat - w.peep
w.loc[ok, 'ccalc'] = w.vt / (w.pplat - w.peep)
w.loc[w.pip.between(8, 60) & w.pplat.between(8, 50) & (w.pip >= w.pplat), 'pres'] = w.pip - w.pplat
per = w.groupby('patientunitstayid')[['pplat', 'peep', 'dp', 'ccalc', 'pres', 'ps', 'vtkg']].median()
per = per.join(pt.set_index('patientunitstayid')[['apacheadmissiondx']])
per.to_csv('eicu_demo_beatmung_je_patient.csv')
print(vent.COMPLIANCE.describe(), per.ccalc.describe())
