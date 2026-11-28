import { describe, expect, it } from 'vitest';
import { validateBoxParams } from '../src/box/params';
import {
  BAMBU_PACK_ID,
  DEFAULT_ENABLED,
  GENERIC_BASES,
  PACKS,
  SHOW_OTHER_VENDORS,
  VISIBLE_PACKS,
  filamentIds,
  findFilament,
  fromPack,
  getFilament,
  maxFlow,
  offeredFilaments,
  onPrinter,
  parsePack,
  parsePackFilament,
  setCustomFilaments,
  supportsNozzle,
  wallOpacity,
  type PackFilament,
} from '../src/printer/filaments';
import {
  CUSTOM_FILAMENTS_STORAGE_KEY,
  ENABLED_STORAGE_KEY,
  PACKS_STORAGE_KEY,
  loadCustomFilaments,
  loadEnabledFilaments,
  newCustomId,
  saveCustomFilaments,
  saveEnabledFilaments,
} from '../src/printer/filamentSettings';
import { PRINTER_DATA } from '../src/printer/printerData';
import { priceOf } from '../src/printer/prices';

const packFiles = import.meta.glob<{ default: unknown }>('../src/filaments/packs/*.json', { eager: true });

const own = (overrides: Partial<PackFilament> = {}): PackFilament => ({
  id: 'oma-1',
  name: 'Sunlu PLA+',
  base: 'pla',
  pricePerKg: 17.5,
  colors: [{ name: '#FF8800', hex: '#FF8800' }],
  ...overrides,
});

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe('filament pack files', () => {
  it('all pass the check and are loaded', () => {
    const paths = Object.keys(packFiles);
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      const pack = parsePack(packFiles[path].default);
      // A string is the reason the file was rejected.
      expect(pack, path).toBeTypeOf('object');
      if (typeof pack === 'string') continue;
      expect(path).toContain(`/${pack.id}.json`);
      expect(PACKS.some((loaded) => loaded.id === pack.id)).toBe(true);
    }
    expect(PACKS[0].id).toBe(BAMBU_PACK_ID);
    expect(PACKS).toHaveLength(paths.length + 1);
  });

  it('give every filament a unique id, colours and a flow limit', () => {
    const ids = PACKS.flatMap((pack) => pack.filaments.map((f) => f.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const pack of PACKS) {
      for (const filament of pack.filaments) {
        expect(filament.colors.length).toBeGreaterThan(0);
        expect(filament.density).toBeGreaterThan(0.8);
        expect(Object.values(filament.maxFlow).every((flow) => (flow as number) > 0)).toBe(true);
        // A filament the printer in use has a preset for prints on at least one nozzle;
        // a few soft ones need a wide one. Some filaments exist for other printers only.
        const printable = (['0.2', '0.4', '0.6', '0.8'] as const).some((nozzle) => supportsNozzle(filament.id, nozzle));
        expect(printable).toBe(onPrinter(filament));
      }
    }
  });

  it('are rejected with a reason when something is wrong', () => {
    const good = { id: 'acme', vendor: 'Acme', filaments: [own({ id: 'pla' })] };
    expect(parsePack(good)).toBeTypeOf('object');
    expect(parsePack({ ...good, id: 'Acme Inc' })).toMatch(/pack id/);
    expect(parsePack({ ...good, id: 'bambu' })).toMatch(/reserved/);
    expect(parsePack({ ...good, filaments: [] })).toMatch(/no filaments/);
    expect(parsePack({ ...good, filaments: [own({ id: 'pla' }), own({ id: 'pla' })] })).toMatch(/twice/);
    expect(parsePackFilament(own({ base: 'unobtainium' as never }))).toMatch(/base/);
    expect(parsePackFilament(own({ pricePerKg: -1 }))).toMatch(/pricePerKg/);
    expect(parsePackFilament(own({ nozzleTempC: 900 }))).toMatch(/nozzleTempC/);
    expect(parsePackFilament(own({ colors: [] }))).toMatch(/colour/);
    expect(parsePackFilament(own({ colors: [{ name: 'Red', hex: 'red' }] }))).toMatch(/#RRGGBB/);
  });
});

describe('filaments built on a generic preset', () => {
  it('take missing values from the preset', () => {
    const filament = fromPack('acme', 'Acme', own({ base: 'petg' }));
    expect(filament.id).toBe('acme/oma-1');
    expect(filament.label).toBe('Acme Sunlu PLA+');
    expect(filament.type).toBe('PETG');
    expect(filament.density).toBe(PRINTER_DATA.generics.petg.density);
    expect(filament.maxFlow).toEqual(PRINTER_DATA.printers.p2s.generics.petg.maxFlow);
    expect(filament.template).toBe('generic:petg');
    expect(filament.overrides?.ownFlow).toBe(false);
  });

  it('scale the flow limit to the other nozzles', () => {
    const filament = fromPack('acme', 'Acme', own({ maxFlow: 18 }));
    // Generic PLA: 12 mm³/s at 0.4 mm and 1.6 at 0.2 mm; the proportion is kept.
    expect(filament.maxFlow['0.4']).toBe(18);
    expect(filament.maxFlow['0.2']).toBeCloseTo(2.4, 5);
  });

  it('exist for every generic preset on a 0.4 mm nozzle', () => {
    for (const base of GENERIC_BASES) expect(fromPack('acme', 'Acme', own({ base })).maxFlow['0.4']).toBeGreaterThan(0);
  });
});

describe("the user's own filaments", () => {
  it('become valid in designs, and fall back to the default once removed', () => {
    setCustomFilaments([own()]);
    expect(findFilament('custom/oma-1')?.label).toBe('Sunlu PLA+');
    expect(filamentIds()).toContain('custom/oma-1');
    expect(validateBoxParams({ material: 'custom/oma-1' }).adjusted).toEqual([]);
    expect(priceOf('custom/oma-1', {})).toBe(17.5);
    expect(maxFlow('custom/oma-1', '0.4')).toBe(12);

    setCustomFilaments([]);
    const { params, adjusted } = validateBoxParams({ material: 'custom/oma-1' });
    expect(params.material).toBe('plaBasic');
    expect(adjusted).toEqual(['material']);
    expect(getFilament('custom/oma-1').id).toBe('plaBasic');
  });

  it('are offered after the ticked filaments', () => {
    setCustomFilaments([own()]);
    expect(offeredFilaments([]).map((f) => f.id)).toEqual(['custom/oma-1']);
    // Pack order, whatever order the ids were ticked in.
    const offered = offeredFilaments(['polymaker/polylite-pla', 'plaBasic']).map((f) => f.id);
    // Other manufacturers' packs are offered only while they are shown at all.
    expect(offered).toEqual(
      SHOW_OTHER_VENDORS ? ['plaBasic', 'polymaker/polylite-pla', 'custom/oma-1'] : ['plaBasic', 'custom/oma-1'],
    );
    expect(VISIBLE_PACKS.map((pack) => pack.id)).toEqual(SHOW_OTHER_VENDORS ? PACKS.map((pack) => pack.id) : [BAMBU_PACK_ID]);
    // Hidden or not, a design that uses such a filament still opens with it.
    expect(validateBoxParams({ material: 'polymaker/polylite-pla' }).adjusted).toEqual([]);
    setCustomFilaments([]);
  });

  it('are stored in the browser, dropping anything invalid', () => {
    const storage = fakeStorage();
    expect(loadCustomFilaments(storage)).toEqual([]);
    saveCustomFilaments(storage, [own(), own({ id: 'oma-2', name: 'Toinen' })]);
    expect(loadCustomFilaments(storage).map((f) => f.id)).toEqual(['oma-1', 'oma-2']);
    storage.data[CUSTOM_FILAMENTS_STORAGE_KEY] = JSON.stringify([own(), { id: 'x', name: 'bad' }, own()]);
    expect(loadCustomFilaments(storage).map((f) => f.id)).toEqual(['oma-1']);
    expect(newCustomId([own(), own({ id: 'oma-2' })])).toBe('oma-3');
  });
});

describe('ticked filaments', () => {
  it('start with a few common Bambu filaments and remember the choice', () => {
    const storage = fakeStorage();
    expect(loadEnabledFilaments(storage).sort()).toEqual([...DEFAULT_ENABLED].sort());
    for (const id of DEFAULT_ENABLED) expect(findFilament(id)).toBeDefined();
    saveEnabledFilaments(storage, ['polymaker/polylite-pla', 'abs']);
    expect(loadEnabledFilaments(storage)).toEqual(['abs', 'polymaker/polylite-pla']);
    // Filaments that no longer exist are forgotten.
    storage.data[ENABLED_STORAGE_KEY] = JSON.stringify(['gone', 'plaBasic']);
    expect(loadEnabledFilaments(storage)).toEqual(['plaBasic']);
    saveEnabledFilaments(storage, []);
    expect(loadEnabledFilaments(storage)).toEqual([]);
  });

  it('carry over the pack switches of the earlier version', () => {
    const both = fakeStorage({ [PACKS_STORAGE_KEY]: JSON.stringify([BAMBU_PACK_ID, 'polymaker']) });
    const enabled = loadEnabledFilaments(both);
    expect(enabled).toContain('plaBasic');
    expect(enabled).toContain('polymaker/polylite-petg');
    expect(enabled).not.toContain('abs');
    const none = fakeStorage({ [PACKS_STORAGE_KEY]: '[]' });
    expect(loadEnabledFilaments(none)).toEqual([]);
  });

  it('has every Bambu filament with a P2S preset, without support materials', () => {
    const labels = PACKS[0].filaments.map((f) => f.label);
    expect(labels.length).toBeGreaterThan(35);
    expect(labels).toContain('Bambu PLA Matte');
    expect(labels).toContain('Bambu PETG HF');
    expect(labels.some((label) => /support|pva/i.test(label))).toBe(false);
  });
});

describe('translucent filaments', () => {
  it("let light through in the preview: Bambu's by name, others by their finish", () => {
    expect(getFilament('plaTranslucent').opacity).toBeLessThan(1);
    expect(getFilament('petgTranslucent').opacity).toBeLessThan(1);
    expect(getFilament('plaBasic').opacity).toBe(1);
    expect(getFilament('plaSilkPlus').opacity).toBe(1);
    expect(fromPack('acme', 'Acme', own({ finish: 'translucent' })).opacity).toBeLessThan(1);
    expect(fromPack('acme', 'Acme', own({ finish: 'glossy' })).opacity).toBe(1);
    expect(parsePackFilament(own({ finish: 'translucent' }))).toBeTypeOf('object');
  });
});

describe('how see-through a wall looks', () => {
  const translucent = getFilament('plaTranslucent');
  const half = translucent.colors.find((color) => color.alpha === 0.5);
  const opaque = getFilament('plaBasic');

  it("uses Bambu's alpha for the colour at a 1.2 mm wall", () => {
    expect(half).toBeDefined();
    expect(wallOpacity(translucent, half, 1.2)).toBeCloseTo(0.5, 9);
    expect(wallOpacity(opaque, opaque.colors[0], 1.2)).toBe(1);
    expect(wallOpacity(opaque, undefined, 5)).toBe(1);
    // Every colour of the translucent filaments carries an alpha.
    for (const id of ['plaTranslucent', 'petgTranslucent']) {
      expect(getFilament(id).colors.every((color) => color.alpha !== undefined && color.alpha < 1)).toBe(true);
    }
    // Some opaque filaments have a see-through colour or two.
    expect(getFilament('pc').colors.some((color) => color.alpha !== undefined)).toBe(true);
    expect(getFilament('pc').colors.some((color) => color.alpha === undefined)).toBe(true);
  });

  it('gets more solid with every millimetre, by the same share each time', () => {
    const thin = wallOpacity(translucent, half, 0.8);
    const reference = wallOpacity(translucent, half, 1.2);
    const double = wallOpacity(translucent, half, 2.4);
    expect(thin).toBeLessThan(reference);
    expect(double).toBeGreaterThan(reference);
    // Twice the wall lets through the square of what one wall lets through.
    expect(1 - double).toBeCloseTo((1 - reference) ** 2, 9);
  });

  it('never shows a wall as invisible or as fully solid', () => {
    const clear = getFilament('petgTranslucent').colors.find((color) => color.alpha === 0);
    expect(clear).toBeDefined();
    expect(wallOpacity(getFilament('petgTranslucent'), clear, 0.8)).toBeGreaterThanOrEqual(0.18);
    expect(wallOpacity(translucent, half, 5)).toBeLessThanOrEqual(0.92);
    expect(wallOpacity(translucent, half, 5)).toBeGreaterThan(0.9);
  });

  it('falls back on the finish for a filament without colour data', () => {
    const custom = fromPack('acme', 'Acme', own({ finish: 'translucent' }));
    expect(wallOpacity(custom, custom.colors[0], 1.2)).toBeCloseTo(0.5, 9);
  });
});
