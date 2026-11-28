#!/usr/bin/env python3
"""Regenerates src/printer/templates/<printer>.json, one file per printer.

For every nozzle x filament combination this runs the Bambu Studio command line to
export a project 3MF from the system presets, and stores the resulting
Metadata/project_settings.config. To keep the files small, one full config is stored
as the base and every other combination as a diff against it.

Usage: python3 scripts/gen-3mf-settings.py [printer id ...]
Without arguments every printer in src/printer/printerData.ts is done, several at a
time. Requires Bambu Studio installed in /Applications and takes long (about ten
minutes per printer). Re-run after a Bambu Studio update, after gen-printer-data.py.
"""
import glob, json, os, subprocess, sys, tempfile, zipfile
from concurrent.futures import ThreadPoolExecutor

APP = '/Applications/BambuStudio.app/Contents'
BIN = os.path.join(APP, 'MacOS', 'BambuStudio')
ROOT = os.path.join(APP, 'Resources', 'profiles', 'BBL')
HERE = os.path.dirname(os.path.abspath(__file__))
DATA_TS = os.path.join(HERE, '..', 'src', 'printer', 'printerData.ts')
OUT_DIR = os.path.join(HERE, '..', 'src', 'printer', 'templates')
# Printers generated at the same time; each has its own working folder.
PARALLEL = 4

CUBE = """solid cube
facet normal 0 0 -1\nouter loop\nvertex 0 0 0\nvertex 0 10 0\nvertex 10 10 0\nendloop\nendfacet
facet normal 0 0 -1\nouter loop\nvertex 0 0 0\nvertex 10 10 0\nvertex 10 0 0\nendloop\nendfacet
facet normal 0 0 1\nouter loop\nvertex 0 0 10\nvertex 10 10 10\nvertex 0 10 10\nendloop\nendfacet
facet normal 0 0 1\nouter loop\nvertex 0 0 10\nvertex 10 0 10\nvertex 10 10 10\nendloop\nendfacet
facet normal 0 -1 0\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 10 0 10\nendloop\nendfacet
facet normal 0 -1 0\nouter loop\nvertex 0 0 0\nvertex 10 0 10\nvertex 0 0 10\nendloop\nendfacet
facet normal 0 1 0\nouter loop\nvertex 0 10 0\nvertex 10 10 10\nvertex 10 10 0\nendloop\nendfacet
facet normal 0 1 0\nouter loop\nvertex 0 10 0\nvertex 0 10 10\nvertex 10 10 10\nendloop\nendfacet
facet normal -1 0 0\nouter loop\nvertex 0 0 0\nvertex 0 0 10\nvertex 0 10 10\nendloop\nendfacet
facet normal -1 0 0\nouter loop\nvertex 0 0 0\nvertex 0 10 10\nvertex 0 10 0\nendloop\nendfacet
facet normal 1 0 0\nouter loop\nvertex 10 0 0\nvertex 10 10 10\nvertex 10 0 10\nendloop\nendfacet
facet normal 1 0 0\nouter loop\nvertex 10 0 0\nvertex 10 10 0\nvertex 10 10 10\nendloop\nendfacet
endsolid cube
"""

idx = {}
for sub in ('machine', 'process', 'filament'):
    for p in glob.glob(os.path.join(ROOT, sub, '**', '*.json'), recursive=True):
        try:
            d = json.load(open(p))
        except Exception:
            continue
        if 'name' in d:
            idx[(sub, d['name'])] = d

META = ('name', 'type', 'from', 'setting_id', 'instantiation', 'inherits', 'include')

def resolve(sub, name):
    d = idx[(sub, name)]
    base = dict(resolve(sub, d['inherits'])) if d.get('inherits') else {}
    for inc in d.get('include', []):
        base.update({k: v for k, v in resolve(sub, inc).items() if k not in META})
    base.update(d)
    base.pop('include', None)
    return base

def export_settings(work, machine, process, filament):
    paths = {}
    for sub, name in (('machine', machine), ('process', process), ('filament', filament)):
        paths[sub] = os.path.join(work, sub + '.json')
        json.dump(resolve(sub, name), open(paths[sub], 'w'))
    out = os.path.join(work, 'out.3mf')
    if os.path.exists(out):
        os.remove(out)
    subprocess.run(
        [BIN, '--datadir', os.path.join(work, 'datadir'), '--debug', '1',
         '--load-settings', paths['machine'] + ';' + paths['process'], '--load-filaments', paths['filament'],
         '--export-3mf', 'out.3mf', '--outputdir', work, os.path.join(work, 'cube.stl')],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
    with zipfile.ZipFile(out) as z:
        return json.loads(z.read('Metadata/project_settings.config'))

def diff(base, other):
    d = {k: v for k, v in other.items() if base.get(k) != v}
    d.update({k: None for k in base if k not in other})
    return d

src = open(DATA_TS).read()
start = src.index('PrinterDataFile = ') + len('PrinterDataFile = ')
data = json.loads(src[start:src.rindex(';')])


def generate(pid):
    printer = data['printers'][pid]
    result = {'nozzles': {}, 'materials': {}}
    # The owner's Bambu filaments, then the generic presets other filaments build on.
    filaments = list(printer['materials'].items()) + [('generic:' + k, g) for k, g in printer['generics'].items()]
    with tempfile.TemporaryDirectory() as work:
        open(os.path.join(work, 'cube.stl'), 'w').write(CUBE)
        base = None
        for nozzle, n in printer['nozzles'].items():
            configs = {}
            for key, m in filaments:
                if nozzle not in m['presets']:
                    continue  # Bambu has no preset for this filament on this nozzle
                configs[key] = export_settings(work, n['machinePreset'], n['defaultProcessPreset'], m['presets'][nozzle])
            # Any filament will do as the reference the others are diffed against.
            nozzle_base = next(iter(configs.values()))
            if base is None:
                base = nozzle_base
                result['version'] = base['version']
                result['base'] = base
            result['nozzles'][nozzle] = diff(base, nozzle_base)
            result['materials'][nozzle] = {key: diff(nozzle_base, cfg) for key, cfg in configs.items()}
            print(pid, nozzle, len(configs), 'filaments', file=sys.stderr, flush=True)
    out = os.path.join(OUT_DIR, pid + '.json')
    json.dump(result, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', out, os.path.getsize(out), 'bytes', file=sys.stderr, flush=True)


os.makedirs(OUT_DIR, exist_ok=True)
wanted = sys.argv[1:] or list(data['printers'])
with ThreadPoolExecutor(max_workers=PARALLEL) as pool:
    list(pool.map(generate, wanted))
