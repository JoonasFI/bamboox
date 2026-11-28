#!/usr/bin/env python3
"""Regenerates src/printer/printerData.ts from the Bambu Studio system profiles.

Covers every Bambu Lab printer with a single extruder. For each one: the nozzles
with their process presets, and for every Bambu filament and generic preset the
preset name and flow limit per nozzle. Facts about a filament that do not depend on
the printer (name, density, list price, colours) are stored once.

Usage: python3 scripts/gen-printer-data.py [path to .../profiles/BBL]
Values for the standard direct-drive extruder (first entry of each vector) are used.
"""
import glob, json, os, re, sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else '/Applications/BambuStudio.app/Contents/Resources/profiles/BBL'
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'printer', 'printerData.ts')
NOZZLES = ['0.2', '0.4', '0.6', '0.8']
# The id used in the app's settings, and the printer's name in Bambu Studio. The
# first one is the default. Printers with two extruders are left out, and so is the
# H3C: a project for it also has to say which nozzles are fitted, and one exported
# without that does not slice.
PRINTERS = [
    ('p2s', 'Bambu Lab P2S'), ('p1s', 'Bambu Lab P1S'), ('p1p', 'Bambu Lab P1P'),
    ('x1c', 'Bambu Lab X1 Carbon'), ('x1', 'Bambu Lab X1'), ('x1e', 'Bambu Lab X1E'),
    ('a1', 'Bambu Lab A1'), ('a1mini', 'Bambu Lab A1 mini'), ('a2l', 'Bambu Lab A2L'),
    ('h2s', 'Bambu Lab H2S'),
]
# Bambu Studio's generic presets: the base for filaments of other brands and for the
# user's own filaments. The key is what filament packs call the base.
GENERICS = [
    ('pla', 'Generic PLA'), ('plaHighSpeed', 'Generic PLA High Speed'), ('plaSilk', 'Generic PLA Silk'),
    ('plaCF', 'Generic PLA-CF'), ('petg', 'Generic PETG'), ('petgCF', 'Generic PETG-CF'),
    ('abs', 'Generic ABS'), ('asa', 'Generic ASA'), ('tpu', 'Generic TPU'),
]
# Bambu filaments that are not for printing a part: left out.
EXCLUDED = re.compile(r'Support|PVA|2\.85', re.I)
# The colour list names a few filaments differently from the presets.
COLOR_TYPE_ALIASES = {'ASA-Aero': 'ASA Aero'}


def material_key(base):
    """'Bambu PLA Silk+' -> 'plaSilkPlus', 'Bambu PLA-CF' -> 'plaCF': the id stored in designs."""
    tokens = [t for t in re.split(r'[ \-/]+', base.replace('Bambu ', '').replace('+', ' Plus')) if t]
    head = tokens[0].lower()
    tail = [t if t.isupper() or t[0].isdigit() else t[0].upper() + t[1:] for t in tokens[1:]]
    return head + ''.join(tail)


idx = {}
for sub in ('machine', 'process', 'filament'):
    for p in glob.glob(os.path.join(ROOT, sub, '**', '*.json'), recursive=True):
        try:
            d = json.load(open(p))
        except Exception:
            continue
        if 'name' in d:
            idx[(sub, d['name'])] = d

_resolved = {}


def resolve(sub, name):
    if (sub, name) not in _resolved:
        d = idx[(sub, name)]
        base = dict(resolve(sub, d['inherits'])) if d.get('inherits') else {}
        base.update(d)
        _resolved[(sub, name)] = base
    return _resolved[(sub, name)]


def first(v):
    return float(v[0] if isinstance(v, list) else v)


# Filament presets by the machine preset they are made for and the filament's name.
by_machine = {}
for (sub, name) in idx:
    if sub != 'filament' or ' @' not in name:
        continue
    base = name.split(' @')[0]
    for machine in resolve('filament', name).get('compatible_printers', []):
        by_machine.setdefault((machine, base), []).append(name)


def filament_preset(base, machine, nozzle):
    """The preset for this filament on this machine preset; one named for the nozzle wins."""
    names = by_machine.get((machine, base), [])
    if not names:
        return None
    return sorted(names, key=lambda n: (f'{nozzle} nozzle' not in n, len(n), n))[0]


def flows_and_presets(base, printer_name):
    flows, presets = {}, {}
    for nz in NOZZLES:
        name = filament_preset(base, f'{printer_name} {nz} nozzle', nz)
        if name:
            flows[nz] = first(resolve('filament', name)['filament_max_volumetric_speed'])
            presets[nz] = name
    return flows, presets


def facts(base, preset):
    f = resolve('filament', preset)
    return {'label': base, 'type': f['filament_type'][0], 'density': first(f['filament_density']),
            'pricePerKg': first(f['filament_cost']), 'minLayerTimeS': first(f['slow_down_layer_time'])}


# Every Bambu filament that has a preset for at least one of the printers.
bases = sorted({base for (machine, base) in by_machine
                if base.startswith('Bambu ') and not EXCLUDED.search(base)
                and any(machine.startswith(name + ' ') for _, name in PRINTERS)})
keys = {base: material_key(base) for base in bases}
assert len(set(keys.values())) == len(keys), 'material keys collide'

data = {'materials': {}, 'generics': {}, 'printers': {}}
for pid, printer_name in PRINTERS:
    machine = resolve('machine', f'{printer_name} 0.4 nozzle')
    area = [tuple(float(c) for c in pt.split('x')) for pt in machine['printable_area']]
    printer = {
        'name': printer_name,
        'buildWidth': max(p[0] for p in area), 'buildDepth': max(p[1] for p in area),
        'buildHeight': first(machine['printable_height']),
        'prepareTimeS': first(machine['machine_prepare_compensation_time']),
        'nozzles': {}, 'materials': {}, 'generics': {},
    }
    for nz in NOZZLES:
        m = resolve('machine', f'{printer_name} {nz} nozzle')
        default = m['default_print_profile']
        names = sorted(n for (s, n) in idx if s == 'process'
                       and m['name'] in resolve('process', n).get('compatible_printers', []))
        pr = resolve('process', default)
        printer['nozzles'][nz] = {
            'machinePreset': m['name'], 'defaultProcessPreset': default,
            'lineWidth': first(pr['outer_wall_line_width']), 'layerHeight': first(pr['layer_height']),
            'bottomLayers': int(first(pr['bottom_shell_layers'])),
            'wallSpeed': first(pr['outer_wall_speed']), 'firstLayerSpeed': first(pr['initial_layer_speed']),
            'solidInfillSpeed': first(pr['internal_solid_infill_speed']),
            'processPresets': [{'name': n, 'layerHeight': first(resolve('process', n)['layer_height'])} for n in names],
        }
    for base in bases:
        flows, presets = flows_and_presets(base, printer_name)
        if not presets:
            continue
        printer['materials'][keys[base]] = {'maxFlow': flows, 'presets': presets}
        # The first printer in the list that has the filament supplies its facts.
        data['materials'].setdefault(keys[base], facts(base, next(iter(presets.values()))))
    for key, base in GENERICS:
        flows, presets = flows_and_presets(base, printer_name)
        if not presets:
            continue
        printer['generics'][key] = {'maxFlow': flows, 'presets': presets}
        if key not in data['generics']:
            f = resolve('filament', next(iter(presets.values())))
            entry = facts(base, next(iter(presets.values())))
            del entry['pricePerKg']
            # What a pack or the user may change: shown as the starting values.
            entry['nozzleTempC'] = first(f['nozzle_temperature'])
            entry['bedTempC'] = first(f['textured_plate_temp'])
            data['generics'][key] = entry
    data['printers'][pid] = printer

# Official colour list shipped with Bambu Studio. Multi-colour filaments keep their first colour.
color_codes = json.load(open(os.path.join(ROOT, 'filament', 'filaments_color_codes.json')))['data']
for base in bases:
    if keys[base] not in data['materials']:
        continue
    fila_type = base.replace('Bambu ', '')
    fila_type = COLOR_TYPE_ALIASES.get(fila_type, fila_type)
    colors, seen = [], set()
    for item in color_codes:
        name = item['fila_color_name'].get('en', '')
        if item['fila_type'] != fila_type or not name or name in seen or not item.get('fila_color'):
            continue
        seen.add(name)
        code = item['fila_color'][0].upper()
        color = {'name': name, 'hex': code[:7]}
        # Bambu gives see-through colours an alpha: "#FF911A80" is half transparent.
        if len(code) == 9 and code[7:] != 'FF':
            color['alpha'] = round(int(code[7:], 16) / 255, 2)
        colors.append(color)
    if not colors:
        # No entry in the colour list: fibre-filled filaments are black, the rest neutral.
        colors = [{'name': 'Black', 'hex': '#1B1B1D'}] if 'CF' in base else [{'name': 'Natural', 'hex': '#D8D4C8'}]
    data['materials'][keys[base]]['colors'] = colors

with open(OUT, 'w') as fh:
    fh.write('// Generated by scripts/gen-printer-data.py from the Bambu Studio system profiles.\n')
    fh.write('// Do not edit by hand; re-run the script after a Bambu Studio update.\n\n')
    fh.write("import type { PrinterDataFile } from './types';\n\n")
    fh.write('/** The printers, in the order they are offered; the first is the default. */\n')
    fh.write('export const PRINTER_IDS = ' + json.dumps([pid for pid, _ in PRINTERS]) + ' as const;\n\n')
    fh.write('/** The generic presets a filament of another brand can build on. */\n')
    fh.write('export const GENERIC_KEYS = ' + json.dumps([k for k, _ in GENERICS if k in data['generics']]) + ' as const;\n\n')
    fh.write('export const PRINTER_DATA: PrinterDataFile = ' + json.dumps(data, indent=1, ensure_ascii=False) + ';\n')
for pid, printer in data['printers'].items():
    print(pid, printer['name'], f"{printer['buildWidth']:.0f}x{printer['buildDepth']:.0f}x{printer['buildHeight']:.0f}",
          'filaments', len(printer['materials']), 'generics', len(printer['generics']), file=sys.stderr)
print('materials', len(data['materials']), 'written', os.path.getsize(OUT), 'bytes', file=sys.stderr)
