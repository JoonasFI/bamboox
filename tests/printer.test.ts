import { describe, expect, it } from 'vitest';
import { BOX_SPEC, DEFAULT_BOX_PARAMS } from '../src/box/params';
import { PACKS, getFilament, maxFlow, offeredFilaments, onPrinter, supportsNozzle } from '../src/printer/filaments';
import { DEFAULT_MACHINE, NOZZLE_OPTIONS, buildVolumeOf, validateMachine } from '../src/printer/machine';
import { PRINTER_DATA } from '../src/printer/printerData';
import {
  DEFAULT_PRINTER,
  NOZZLES,
  PRINTER,
  PRINTER_OPTIONS,
  currentPrinter,
  nearestProcessPreset,
  nozzleDiameter,
  printerProfile,
  setPrinter,
} from '../src/printer/printers';

const MATERIALS = PRINTER_DATA.materials;

describe('printer profile data', () => {
  it('has a flow limit and a preset name for every filament and nozzle of every printer', () => {
    for (const id of PRINTER_OPTIONS) {
      const profile = printerProfile(id);
      expect(Object.keys(profile.nozzles).sort()).toEqual([...NOZZLE_OPTIONS].sort());
      expect(Object.keys(profile.materials).length).toBeGreaterThan(20);
      for (const [key, material] of [...Object.entries(profile.materials), ...Object.entries(profile.generics)]) {
        expect(Object.keys(material.presets).length, `${id} ${key}`).toBeGreaterThan(0);
        for (const nozzle of NOZZLE_OPTIONS) {
          const preset = material.presets[nozzle];
          if (preset === undefined) continue;
          expect(material.maxFlow[nozzle]).toBeGreaterThan(0);
          expect(preset).toContain(' @');
        }
      }
      // Every filament a printer has is described in the shared list.
      for (const key of Object.keys(profile.materials)) expect(MATERIALS[key], key).toBeDefined();
      for (const key of Object.keys(profile.generics)) expect(PRINTER_DATA.generics[key], key).toBeDefined();
    }
  });

  it('knows which filaments have no preset for the 0.2 mm nozzle', () => {
    expect(supportsNozzle('plaCF', '0.2')).toBe(false);
    expect(supportsNozzle('plaWood', '0.2')).toBe(false);
    expect(supportsNozzle('plaCF', '0.4')).toBe(true);
    expect(supportsNozzle('plaBasic', '0.2')).toBe(true);
    // Estimates fall back to the lowest known flow instead of failing.
    expect(maxFlow('plaCF', '0.2')).toBe(15);
    expect(maxFlow('plaCF', '0.6')).toBe(18);
  });

  it('lists valid colours for every filament', () => {
    for (const material of Object.values(MATERIALS)) {
      expect(material.colors.length).toBeGreaterThan(0);
      const names = material.colors.map((c) => c.name);
      expect(new Set(names).size).toBe(names.length);
      for (const color of material.colors) expect(color.hex).toMatch(/^#[0-9A-F]{6}$/);
    }
    expect(MATERIALS.plaWood.colors.map((c) => c.name)).toContain('Black Walnut');
  });

  it('makes every Bambu filament valid in a design, whatever the printer', () => {
    expect(PACKS[0].filaments.map((f) => f.id).sort()).toEqual(Object.keys(MATERIALS).sort());
    for (const id of Object.keys(MATERIALS)) expect(BOX_SPEC.material.options).toContain(id);
    expect(nozzleDiameter('0.6')).toBe(0.6);
  });

  it('matches the box parameter defaults', () => {
    expect(DEFAULT_PRINTER).toBe('p2s');
    expect(DEFAULT_BOX_PARAMS.layerHeight).toBe(NOZZLES[DEFAULT_MACHINE.nozzle].layerHeight);
    expect(DEFAULT_BOX_PARAMS.filamentDensity).toBe(getFilament(DEFAULT_BOX_PARAMS.material).density);
    expect(DEFAULT_BOX_PARAMS.filamentPrice).toBe(getFilament(DEFAULT_BOX_PARAMS.material).pricePerKg);
    expect(DEFAULT_MACHINE.buildWidth).toBe(PRINTER.buildWidth);
    expect(DEFAULT_MACHINE.buildDepth).toBe(PRINTER.buildDepth);
    expect(DEFAULT_MACHINE.buildHeight).toBe(PRINTER.buildHeight);
  });

  it('picks the nearest system process preset', () => {
    expect(nearestProcessPreset('0.4', 0.2).name).toBe('0.20mm Standard @BBL P2S');
    expect(nearestProcessPreset('0.4', 0.11).layerHeight).toBe(0.12);
    expect(nearestProcessPreset('0.8', 0.5).layerHeight).toBe(0.4);
  });
});

describe('switching the printer', () => {
  it('changes the nozzle presets, the build volume and what each filament can do', () => {
    try {
      setPrinter('a1mini');
      expect(currentPrinter()).toBe('a1mini');
      expect(PRINTER.name).toBe('Bambu Lab A1 mini');
      expect(NOZZLES['0.4'].machinePreset).toBe('Bambu Lab A1 mini 0.4 nozzle');
      expect(buildVolumeOf('a1mini')).toEqual({ buildWidth: 180, buildDepth: 180, buildHeight: 180 });
      // The flow limit is the printer's own.
      const mini = printerProfile('a1mini').materials.plaBasic.maxFlow['0.4'];
      expect(maxFlow('plaBasic', '0.4')).toBe(mini);
      // A filament the printer has no preset for is known but not offered.
      const missing = Object.keys(MATERIALS).find((key) => printerProfile('a1mini').materials[key] === undefined);
      expect(missing).toBeDefined();
      expect(getFilament(missing as string).id).toBe(missing);
      expect(onPrinter(getFilament(missing as string))).toBe(false);
      expect(supportsNozzle(missing as string, '0.4')).toBe(false);
      expect(maxFlow(missing as string, '0.4')).toBeGreaterThan(0);
      expect(offeredFilaments([missing as string, 'plaBasic']).map((f) => f.id)).toEqual(['plaBasic']);
    } finally {
      setPrinter('p2s');
    }
    expect(PRINTER.name).toBe('Bambu Lab P2S');
    expect(maxFlow('plaBasic', '0.4')).toBe(printerProfile('p2s').materials.plaBasic.maxFlow['0.4']);
  });

  it('is remembered in the printer settings, and settings from before it are a P2S', () => {
    expect(validateMachine({ nozzle: '0.6' }).printer).toBe('p2s');
    expect(validateMachine({ printer: 'nonsense' }).printer).toBe('p2s');
    const h2s = validateMachine({ printer: 'h2s' });
    expect(h2s.printer).toBe('h2s');
    // Without a stored volume the printer's own is used.
    expect(h2s.buildWidth).toBe(340);
    expect(h2s.buildHeight).toBe(340);
    // A volume the user changed by hand is kept.
    expect(validateMachine({ printer: 'h2s', buildWidth: 200 }).buildWidth).toBe(200);
  });
});
