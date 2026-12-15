#!/usr/bin/env python3
"""Leser ordrebekreftelser og pakksedler fra LOG (PDF) og legger dem inn som
forventede leveranser i Toppe Drift.

Bruk:
  python3 scripts/log_import.py fil1.pdf fil2.pdf ...            # viser hva som ville blitt lagt inn
  TOPPE_DRIFT_KEY=tdk_... python3 scripts/log_import.py --post fil1.pdf ...

Regler:
  - Én leveranse per ordrenummer og sendedato (ext_key LOG-<ordrenr>-<dato>).
  - Pakkseddel kobles til leveransen for samme ordre med nærmeste dato (innen 10 dager),
    ellers blir den en egen leveranse.
  - Linjer med dato mer enn 2 dager tilbake hoppes over (allerede levert).
Krever pdftotext (poppler-utils).
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys
import urllib.request

BASE = os.environ.get('TOPPE_DRIFT_URL', 'https://drift.toppegartneri.no')


def text_of(pdf):
    return subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, check=True).stdout


def ddmmyy(s):
    d, m, y = s.split('-')
    return f'20{y}-{m}-{d}'


def num(s):
    return float(s.replace(' ', '').replace('.', '').replace(',', '.'))


# Antall og enhet. Vanlige varer: «1 500 STK». Frø: «1,000 250» / «1,000 5K» / «1,000 2.5K»
# (antall pakker med tre desimaler, og pakningsstørrelse i frø som enhet).
QTY_UNIT = r'(\d[\d ]*,\d{3}(?=\s)|\d[\d ]*(?=\s+[A-ZÆØÅ]))\s+([A-ZÆØÅ0-9][A-ZÆØÅ0-9.]*)'


def unit(s):
    # «1 250» i appen ville blitt lest som 1250, så pakningsstørrelser skrives «pk à 250».
    return f'pk à {s}' if s[0].isdigit() else s.lower()


def customer(txt):
    if 'BÆRGEN AS' in txt:
        return 'Bærgen'
    if 'TOPPE GARTNERI' in txt:
        return 'Toppe Gartneri'
    return ''


def parse(pdf):
    txt = text_of(pdf)
    m = re.search(r'Ordrebekreftelse\s+(\d{5,7})', txt)
    if m:
        kind, order = 'ordrebekreftelse', m.group(1)
        lines, notes = [], []
        for ln in txt.splitlines():
            r = re.match(r'^\s*(\d{5,9})\s+(.+?)\s{2,}(\d{2}-\d{2}-\d{2})\s+' + QTY_UNIT + r'(?=\s|$)', ln)
            if r:
                lines.append({'item_no': r.group(1), 'name': re.sub(r'\s{2,}', ' ', r.group(2)).strip().title(),
                              'date': ddmmyy(r.group(3)), 'qty': num(r.group(4)), 'unit': unit(r.group(5))})
            elif re.search(r'kan ikke leveres|utgår|restordre', ln, re.I):
                notes.append(re.sub(r'\s+', ' ', ln).strip())
        return {'kind': kind, 'order_no': order, 'customer': customer(txt), 'lines': lines, 'notes': notes, 'doc_no': order}
    m = re.search(r'Pakkseddel\s+(\d{5,7})', txt)
    if m:
        slip = m.group(1)
        om = re.search(r'Ordrenr\.:.*\n\s*(\d{5,7})', txt)
        order = om.group(1) if om else slip
        lines = []
        for ln in txt.splitlines():
            # Lange frønavn kan gå helt inn i antallet («… ) UB.1,000   250»).
            r = re.match(r'^\s*(\d{4,9})\s+(.+?)(?:\s{2,}|(?=\d+,\d{3}\s))' + QTY_UNIT + r'\s+(\d{2}-\d{2}-\d{2})', ln)
            if r:
                lines.append({'item_no': r.group(1), 'name': re.sub(r'\s{2,}', ' ', r.group(2)).strip().title(),
                              'date': ddmmyy(r.group(5)), 'qty': num(r.group(3)), 'unit': unit(r.group(4))})
        return {'kind': 'pakkseddel', 'order_no': order, 'customer': customer(txt), 'lines': lines, 'notes': [], 'doc_no': slip}
    return None


def api(method, path, body=None):
    key = os.environ['TOPPE_DRIFT_KEY']
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'authorization': 'Bearer ' + key, 'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def build(docs, existing, today):
    cutoff = (today - dt.timedelta(days=2)).isoformat()
    out = {}
    for d in docs:
        by_date = {}
        for l in d['lines']:
            if l['date'] >= cutoff:
                by_date.setdefault(l['date'], []).append(l)
        for date, lines in sorted(by_date.items()):
            ext = f"LOG-{d['order_no']}-{date}"
            if d['kind'] == 'pakkseddel':
                # Koble til eksisterende leveranse for samme ordre med nærmeste dato.
                cands = [e for e in existing if (e.get('ext_key') or '').startswith(f"LOG-{d['order_no']}-")]
                cands += [{'ext_key': k} for k in out if k.startswith(f"LOG-{d['order_no']}-")]
                best = None
                for c in cands:
                    cd = c['ext_key'].split('-', 2)[2]
                    diff = abs((dt.date.fromisoformat(cd) - dt.date.fromisoformat(date)).days)
                    if diff <= 10 and (best is None or diff < best[0]):
                        best = (diff, c['ext_key'])
                if best:
                    ext = best[1]
            qkey = 'qty_ordered' if d['kind'] == 'ordrebekreftelse' else 'qty_packed'
            ref = f"{'Ordrebekreftelse' if d['kind'] == 'ordrebekreftelse' else 'Pakkseddel'} {d['doc_no']}"
            if d['notes']:
                ref += ' – ' + '; '.join(d['notes'])
            entry = out.setdefault(ext, {'ext_key': ext, 'supplier': 'LOG', 'order_no': d['order_no'], 'expected_date': date,
                                         'title': f"LOG {d['order_no']}" + (f" ({d['customer']})" if d['customer'] else ''), 'parts': []})
            entry['parts'].append({'kind': d['kind'], 'source_ref': ref[:300],
                                   'lines': [{'item_no': l['item_no'], 'name': l['name'], 'unit': l['unit'], qkey: l['qty']} for l in lines]})
    # Én API-post per dokumenttype, ordrebekreftelse først.
    payload = []
    for e in out.values():
        for p in sorted(e['parts'], key=lambda p: p['kind'] != 'ordrebekreftelse'):
            payload.append({k: e[k] for k in ('ext_key', 'supplier', 'order_no', 'expected_date', 'title')} | p)
    return payload


def main():
    args = sys.argv[1:]
    post = '--post' in args
    files = [a for a in args if not a.startswith('--')]
    docs = sorted([p for p in (parse(f) for f in files) if p], key=lambda d: d['kind'] != 'ordrebekreftelse')
    existing = api('GET', '/api/integration/deliveries')['deliveries'] if post else []
    payload = build(docs, existing, dt.date.today())
    summary = [{'ext_key': p['ext_key'], 'kind': p['kind'], 'lines': len(p['lines'])} for p in payload]
    if not post:
        print(json.dumps(payload, ensure_ascii=False, indent=1))
        return
    if not payload:
        print(json.dumps({'result': [], 'note': 'ingen nye leveranser'}))
        return
    res = api('POST', '/api/integration/deliveries', {'deliveries': payload})
    print(json.dumps({'sent': summary, 'result': res['result']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
