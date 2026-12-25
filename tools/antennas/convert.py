"""Makes src/data/seed/dishes.json from the open data of the Canadian spectrum register.

    python3 -I tools/antennas/convert.py <folder with the downloaded ZIP files>

Files from https://www.ic.gc.ca/engineering/SMS_TAFL_Files/ :
Antenna_extract.zip, TAFL_LTAF_Fixe.zip, TAFL_LandMobile-LTAF_MobileTerrestre.zip
Contains information licensed under the Open Government Licence - Canada.

Only dishes are taken. The register has horizontal patterns alone. A dish has nearly the same pattern in both
planes; for panels and omnidirectional antennas the vertical pattern would be a guess. Of the licence records,
only the model and the frequency are read, to find the bands in which a model is used.
"""
import collections
import csv
import io
import json
import math
import pathlib
import re
import sys
import zipfile

folder = pathlib.Path(sys.argv[1])
out = pathlib.Path(__file__).resolve().parents[2] / 'src/data/seed/dishes.json'


def rows(name):
    z = zipfile.ZipFile(folder / name)
    return csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]), 'utf-8-sig', errors='replace'))


def number(s):
    return float(s or 0)


patterns = collections.defaultdict(lambda: collections.defaultdict(dict))
for r in rows('Antenna_extract.zip'):
    cut, angle, loss = r[7], number(r[8]), number(r[9])
    p = patterns[tuple(r[:6])][cut]
    p[angle] = min(loss, p.get(angle, math.inf))

used = collections.defaultdict(list)
for name in ('TAFL_LTAF_Fixe.zip', 'TAFL_LandMobile-LTAF_MobileTerrestre.zip'):
    for r in rows(name):
        if len(r) > 25 and r[21] and r[22]:
            try:
                used[r[21], r[22]].append(float(r[1]))
            except ValueError:
                pass


def loss_at(points, a):
    """Straight line between the points of the register; angles run from 0 to 360."""
    a %= 360
    before = max((x for x in points if x <= a), default=None)
    after = min((x for x in points if x >= a), default=None)
    if before is None or after is None:
        return points[after if before is None else before]
    if before == after:
        return points[a]
    return points[before] + (points[after] - points[before]) * (a - before) / (after - before)


def envelope(cuts):
    """Least loss of both sides, both polarizations and half a degree around, for 0..180 degrees."""
    result = []
    for d in range(181):
        near = {d - 0.5, d - 0.25, d, d + 0.25, d + 0.5}
        for points in cuts.values():
            near |= {x for x in points if abs(x - d) <= 0.5} | {360 - x for x in points if abs(360 - x - d) <= 0.5}
        result.append(0 if d == 0 else round(min(loss_at(p, s * a) for p in cuts.values() for a in near for s in (1, -1)), 1))
    return result


def corners(values):
    """Leaves out the points that lie on the line between their neighbours."""
    keep = [0]
    for i in range(1, 180):
        a = keep[-1]
        n = i + 1
        if any(abs(values[a] + (values[n] - values[a]) * (k - a) / (n - a) - values[k]) > 0.051 for k in range(a + 1, n)):
            keep.append(i)
    return [x for i in [*keep, 180] for x in (i, values[i])]


found = []
seen = set()
for (maker, model, kind, gain, size, width), cuts in patterns.items():
    f = sorted(used.get((maker, model), []))
    gain, size, width = number(gain), number(size), number(width)
    if kind not in ('A', 'B') or gain < 20 or size <= 0 or not f or 'HH' not in cuts:
        continue
    low, middle, high = f[len(f) // 20], f[len(f) // 2], f[-1 - len(f) // 20]
    if low <= 0 or high / low > 1.35:
        continue
    wave = 299.792458 / middle
    # Size, gain, beamwidth and band must belong to one dish.
    if not 0.3 <= 10 ** (gain / 10) * (wave / (math.pi * size)) ** 2 <= 0.85:
        continue
    if width and not 0.5 <= width / (70 * wave / size) <= 2:
        continue
    loss = envelope(cuts)
    if min(cuts['HH'].values()) > 0 or max(loss) < 20:
        continue
    maker = re.split(r', *[Dd]iv\b| - | \(', maker)[0].strip()
    maker = {'ERICSSON': 'Ericsson', 'Commscope': 'CommScope'}.get(maker, maker)
    if maker.startswith('*'):
        continue
    if (maker.lower(), model.lower()) in seen:
        continue
    seen.add((maker.lower(), model.lower()))
    found.append((-len(f), {'maker': maker, 'model': model, 'gain': gain, 'width': width or None, 'size': size,
                            'band': [round(low), round(high)], 'loss': corners(loss)}))
found.sort(key=lambda x: (x[0], x[1]['maker'], x[1]['model']))
out.write_text('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for _, x in found) + '\n]\n')
print(len(found), 'dishes,', out.stat().st_size, 'bytes')
