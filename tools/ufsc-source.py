# SPDX-License-Identifier: GPL-3.0-only
"""Rebuild or check the CC BY 4.0 sample tables from the UFSC Mendeley v1 ZIP.

Python 3.10+, standard library. Never called by the normal offline build.
python tools/ufsc-source.py path/to/archive.zip [--write]
"""
import argparse
import hashlib
import json
import math
import re
import statistics
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'workbench' / 'ufsc-data.js'
DOI = '10.17632/hgzgpcvjxk.1'
# SHA-256 of the sorted file paths and official Mendeley SHA-256 values (CSV only).
DIGEST = '877975fef37ccea367b97eb1cf03bddd878d3e93fee72fed7d8b931bdb400c60'
SAMPLES = {'RD': (7845, 0.53, 0), 'DD': (8135, 0.51, 45), 'TD': (8046, 0.52, 90)}
LOADS = ['0', 'C5', 'C10', 'C15', 'C20', 'T5', 'T10', 'T15', 'T20']
SIGN = {'C': -1, 'T': 1}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def parse_rows(z, name):
    raw = z.read(name).decode('utf-8-sig').replace(',', '.')
    rows = [list(map(float, line.split(';'))) for line in raw.strip().splitlines()]
    require(all(len(row) == 2 and all(map(math.isfinite, row)) for row in rows), name)
    return rows


def amplitude(values):
    return (max(values) - min(values)) / 2


def stats(points):
    h, b = zip(*points)
    # Closed trapezoids in acquisition order, including last -> first.
    e = abs(math.fsum((h[i] + h[i-1]) * (b[i] - b[i-1]) for i in range(len(h)))) / 2
    return amplitude(h), amplitude(b), e


def convert(z):
    files = [p for p in z.namelist() if p.lower().endswith('.csv')]
    require(len(files) == 2157 and len(set(files)) == len(files), 'CSV inventory')
    index = []
    tables, cycles = {}, defaultdict(list)
    for name in sorted(files):
        suffix = '/'.join(name.split('/')[-2:])
        index.append(suffix + ' ' + hashlib.sha256(z.read(name)).hexdigest())
        loss = re.search(r'/([DRT]D)_Losses_(\w+)MPa_(\d+)Hz\.csv$', name)
        if loss:
            direction, stress, frequency = loss.groups()
            key = direction, stress, int(frequency)
            require(key not in tables, name)
            tables[key] = parse_rows(z, name)
        else:
            group = re.fullmatch(r'([DRT]D)_Sample_(\d+)Hz_BH_loop_(\w+)MPa/Bp_(\d+)mT_(\d+)[hH]+[zZ]_H-EXTRAPvsB_?\.csv', suffix)
            require(group, name)
            direction, frequency, stress, nominal, labelled = group.groups()
            cycles[direction, stress, int(frequency)].append((name, int(nominal)/1000, int(labelled)))
    fingerprint = hashlib.sha256('\n'.join(sorted(index)).encode()).hexdigest()
    require(fingerprint == DIGEST, 'Archive differs from the reviewed public version')
    require(len(tables) == 81 and tables.keys() == cycles.keys(), 'Missing conditions')
    excluded, check, samples = Counter(), [], []
    for direction, (rho, thickness, angle) in SAMPLES.items():
        for tag in LOADS:
            stress = 0 if tag == '0' else SIGN[tag[0]] * int(tag[1:])
            sample = {'id': 'ufsc-' + direction.lower() + '-' + tag.lower(),
                      'orientation': direction, 'stressMPa': stress, 'angle': angle,
                      'density': rho, 'thickness': thickness,
                      'lossTable': [], 'amplitudeTable': [], 'cycles': []}
            for hz in [50, 100, 1]:
                key = direction, tag, hz
                tab = tables[key]
                valid = {}
                for name, nominal, labelled in cycles[key]:
                    points = parse_rows(z, name)
                    require(len(points) == {1: 10000, 50: 2000, 100: 1000}[hz], name)
                    hp, bp, energy = stats(points)
                    # The loss grid is the source of Bp. A filename alone is not a match.
                    peak, loss = min(tab, key=lambda row: abs(row[0] - bp))
                    require(peak > 0 and loss > 0 and energy > 0 and hp > 0, name)
                    error = abs(energy / rho / loss - 1)
                    if labelled != hz:
                        excluded[hz, 'frequency'] += 1
                    elif abs(nominal - peak) > 0.002 or abs(peak - bp) > (0.01 if hz == 1 else 0.002):
                        excluded[hz, 'peak'] += 1
                    elif error > 0.05:
                        excluded[hz, 'integral'] += 1
                    else:
                        require(peak not in valid, name)
                        valid[peak] = (name, loss, hp, bp, energy, error)
                # Treat 1 Hz separately. No interpolation across the 1 to 50 Hz gap.
                if hz == 1 and stress != 0:
                    continue
                if hz != 1:
                    prev = [0, 0, 0, 0]
                    for peak, (_, loss, hp, bp, energy, error) in sorted(valid.items()):
                        require(all(x > y for x, y in zip([peak, loss, hp, bp], prev)), str(key))
                        prev = [peak, loss, hp, bp]
                        sample['lossTable'].append([hz, peak, round(loss * hz, 10)])
                        sample['amplitudeTable'].append([hz, peak, round(hp, 9), round(bp, 9),
                                                         round(energy, 10), round(error, 10)])
                        check.append(error)
                # Keep native resolution, not interpolated or sorted loop samples.
                selected = [min(valid, key=lambda p: abs(p-1.0))]
                if stress == 0:
                    selected.extend([min(valid, key=lambda p: abs(p-0.5)), max(valid)])
                for peak in dict.fromkeys(selected):
                    name, loss, _, _, energy, error = valid[peak]
                    sample['cycles'].append({'frequency': hz, 'peakB': peak,
                        'energyJkg': loss, 'relativeError': round(error, 10),
                        'points': parse_rows(z, name)})
            samples.append(sample)
    require(len(check) == 1271 and len(samples) == 27, 'Unexpected sample count')
    print('Rows', len(check), 'grid check: median / max relative difference',
          statistics.median(check), max(check), 'loop exclusions', excluded)
    return samples


def source(samples):
    data = json.dumps(samples, ensure_ascii=True, separators=(',', ':'), allow_nan=False)
    return """// CC-BY-4.0 measurements, see third-party/ufsc-notices.txt.
// Derived by tools/ufsc-source.py. The dynamic amplitudes are NOT a single-valued BH law.
(function(root){
 'use strict'
 const samples=""" + data + """
 const doi='10.17632/hgzgpcvjxk.1'
 const records=samples.map(m=>{
   const stress=(m.stressMPa>0?'+':'')+m.stressMPa+' MPa'
   const name='UFSC '+m.orientation+' · '+stress
   return Object.freeze({...m,name,kind:'sample',verifiedLoss:true,license:'CC-BY-4.0',
     url:'https://doi.org/'+doi,doi,source:'UFSC / GRUCAD · Silva et al. (2025) · '+doi,
     notes:'无取向 Fe-Si 试片，取样与轧向夹角 '+m.angle+'°。正值为拉应力，负值为压应力。损耗表按每周期能量乘以频率换算。动态回线和幅值只供查阅。',
     notesEn:'Non-oriented Fe-Si sample, '+m.angle+'° from rolling direction. Positive stress is tension. Negative is compression. Energy per cycle × frequency gives power. Dynamic loops and amplitudes are for inspection.'})
 })
 const api=Object.freeze({records:Object.freeze(records)})
 root.MMUFSC=api
 if(typeof module!=='undefined'&&module.exports)module.exports=api
})(globalThis)
"""


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zipfile', type=Path)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    with zipfile.ZipFile(args.zipfile) as archive:
        built = source(convert(archive))
    if args.write:
        TARGET.write_bytes(built.encode())
    else:
        require(TARGET.read_text(encoding='utf-8') == built, 'Material data drift')
    print('Checked', DOI, len(built.encode()), 'bytes')
