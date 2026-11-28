import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  buildProjectSettings,
  encodeBambu3mf,
  processOverrides,
  UnsupportedCombinationError,
  type PrintJob,
  type ProjectSettingsTemplates,
} from '../src/export/threemf';
import { generateBox } from '../src/box/geometry';
import { DEFAULT_BOX_PARAMS } from '../src/box/params';
import { crc32, createZip } from '../src/export/zip';
import { NOZZLE_OPTIONS } from '../src/printer/machine';
import { PACKS, filamentExport, fromPack, supportsNozzle } from '../src/printer/filaments';
import { PRINTER_DATA } from '../src/printer/printerData';
import { NOZZLES, PRINTER_OPTIONS, printerProfile, setPrinter } from '../src/printer/printers';
import rawTemplates from '../src/printer/templates/p2s.json';

const templates = rawTemplates as unknown as ProjectSettingsTemplates;

const job = (overrides: Partial<PrintJob> = {}): PrintJob => ({
  nozzle: '0.4',
  filament: filamentExport('plaBasic', '0.4', null),
  layerHeight: 0.2,
  plate: 'Textured PEI Plate',
  outerWallSpeed: null,
  fuzzySkin: null,
  buildWidth: 256,
  buildDepth: 256,
  ...overrides,
});

/** Reads a ZIP through its central directory. */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let o = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(o, true)).toBe(0x02014b50);
    const method = view.getUint16(o + 10, true);
    const crc = view.getUint32(o + 16, true);
    const compressed = view.getUint32(o + 20, true);
    const size = view.getUint32(o + 24, true);
    const nameLength = view.getUint16(o + 28, true);
    const local = view.getUint32(o + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(o + 46, o + 46 + nameLength));
    const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const body = bytes.subarray(dataStart, dataStart + compressed);
    const data = method === 8 ? new Uint8Array(inflateRawSync(body)) : body;
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    files.set(name, data);
    o += 46 + nameLength;
  }
  return files;
}

const text = (data: Uint8Array | undefined): string => new TextDecoder().decode(data);

describe('zip', () => {
  it('round-trips entries with correct checksums', async () => {
    const big = new Uint8Array(50_000).map((_, i) => i % 7);
    const files = unzip(
      await createZip([
        { name: 'a.txt', data: new TextEncoder().encode('hei maailma') },
        { name: 'dir/b.bin', data: big },
      ]),
    );
    expect(text(files.get('a.txt'))).toBe('hei maailma');
    expect(files.get('dir/b.bin')).toEqual(big);
  });

  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('project settings', () => {
  it('has a template for every nozzle and material with the right presets', () => {
    for (const nozzle of NOZZLE_OPTIONS) {
      for (const material of PACKS[0].filaments.map((f) => f.id)) {
        // Each nozzle at its own default layer height, as the panel sets it.
        const print = job({ nozzle, filament: filamentExport(material, nozzle, null), layerHeight: NOZZLES[nozzle].layerHeight });
        if (!supportsNozzle(material, nozzle)) {
          expect(() => buildProjectSettings(print, templates)).toThrow(UnsupportedCombinationError);
          continue;
        }
        const config = buildProjectSettings(print, templates);
        expect(config.printer_model).toBe('Bambu Lab P2S');
        expect(config.printer_settings_id).toBe(NOZZLES[nozzle].machinePreset);
        expect(config.print_settings_id).toBe(NOZZLES[nozzle].defaultProcessPreset);
        expect(config.filament_settings_id).toEqual([PRINTER_DATA.printers.p2s.materials[material].presets[nozzle]]);
        expect(config.nozzle_diameter).toEqual([nozzle]);
        expect(String(config.machine_start_gcode).length).toBeGreaterThan(1000);
      }
    }
  });

  it('overrides only the layer height and the seam position', () => {
    expect(processOverrides(job({ layerHeight: 0.16 }))).toEqual({
      layer_height: '0.16',
      initial_layer_print_height: '0.16',
      seam_position: 'back',
    });
    const config = buildProjectSettings(job({ layerHeight: 0.16 }), templates);
    expect(config).toMatchObject({
      layer_height: '0.16',
      initial_layer_print_height: '0.16',
      seam_position: 'back',
      curr_bed_type: 'Textured PEI Plate',
    });
    // Bambu Studio shows the process preset as modified by exactly these keys.
    const different = (config.different_settings_to_system as string[])[0].split(';');
    expect(different).toContain('layer_height');
    expect(different.sort()).toEqual(['initial_layer_print_height', 'layer_height', 'seam_position']);
  });

  it('leaves the system preset untouched at its own layer height', () => {
    const config = buildProjectSettings(job(), templates);
    expect(config.spiral_mode).toBe('0');
    expect(config.wall_loops).toBe('2');
    // Only the seam, which the app always puts at the back, differs from the preset.
    expect((config.different_settings_to_system as string[])[0]).toBe('seam_position');
  });

  it('preselects the chosen build plate', () => {
    expect(buildProjectSettings(job(), templates).curr_bed_type).toBe('Textured PEI Plate');
    expect(buildProjectSettings(job({ plate: 'High Temp Plate' }), templates).curr_bed_type).toBe('High Temp Plate');
  });

  it('sets the outer wall speed for every extruder variant', () => {
    const config = buildProjectSettings(job({ outerWallSpeed: 80 }), templates);
    const speeds = config.outer_wall_speed as string[];
    expect(speeds.length).toBeGreaterThan(1);
    expect(new Set(speeds)).toEqual(new Set(['80']));
    expect((config.different_settings_to_system as string[])[0].split(';')).toContain('outer_wall_speed');
    // Without the option the preset's own speeds stay.
    expect(buildProjectSettings(job(), templates).outer_wall_speed).not.toEqual(speeds);
  });

  it('turns on fuzzy skin for outer walls only', () => {
    const config = buildProjectSettings(job({ fuzzySkin: { thickness: 0.2, pointDistance: 0.6 } }), templates);
    expect(config).toMatchObject({
      fuzzy_skin: 'external',
      fuzzy_skin_thickness: '0.2',
      fuzzy_skin_point_distance: '0.6',
      fuzzy_skin_first_layer: '0',
    });
    const different = (config.different_settings_to_system as string[])[0].split(';');
    expect(different).toContain('fuzzy_skin');
    expect(buildProjectSettings(job(), templates).fuzzy_skin).toBe('none');
  });

  it('exports a filament of another brand as a generic preset with its own values', () => {
    for (const pack of PACKS.slice(1)) {
      for (const filament of pack.filaments) {
        for (const nozzle of NOZZLE_OPTIONS) {
          const print = job({ nozzle, filament: filamentExport(filament.id, nozzle, '#A1B2C3') });
          if (!supportsNozzle(filament.id, nozzle)) {
            expect(() => buildProjectSettings(print, templates)).toThrow(UnsupportedCombinationError);
            continue;
          }
          const config = buildProjectSettings(print, templates);
          // The preset stays a system one, so Bambu Studio recognises it.
          expect(String((config.filament_settings_id as string[])[0])).toMatch(/^Generic .* @BBL P2S/);
          expect(config.filament_vendor).toEqual([pack.vendor]);
          expect(config.filament_colour).toEqual(['#A1B2C3']);
          expect(Number((config.filament_density as string[])[0])).toBe(filament.density);
          expect(Number((config.filament_max_volumetric_speed as string[])[0])).toBe(filament.maxFlow[nozzle]);
        }
      }
    }
  });

  it('writes temperatures over the generic preset and lists what it changed', () => {
    const own = fromPack('custom', '', {
      id: 'oma-1',
      name: 'Testi PETG',
      base: 'petg',
      pricePerKg: 19,
      nozzleTempC: 240,
      bedTempC: 80,
      colors: [{ name: '#FFFFFF', hex: '#FFFFFF' }],
    });
    const filament = {
      template: own.template,
      overrides: { ...own.overrides!, maxFlow: null },
      color: null,
    };
    const config = buildProjectSettings(job({ filament }), templates);
    expect(config.nozzle_temperature).toEqual(['240', '240', '240']);
    expect(config.textured_plate_temp).toEqual(['80']);
    expect(config.textured_plate_temp_initial_layer).toEqual(['80']);
    // PETG does not print on the cool plate; that stays as the preset has it.
    expect(config.cool_plate_temp).toEqual(['0']);
    // Without a flow limit of its own the preset's limit stays.
    expect(config.filament_max_volumetric_speed).toEqual(['12', '12', '12']);
    const changed = (config.different_settings_to_system as string[])[1].split(';');
    expect(changed).toContain('nozzle_temperature');
    expect(changed).toContain('filament_cost');
    expect(changed).not.toContain('filament_max_volumetric_speed');
    // Bambu's own filaments use their preset untouched.
    expect((buildProjectSettings(job(), templates).different_settings_to_system as string[])[1]).toBe('');
  });

  it('does not modify the templates', () => {
    const before = JSON.stringify(templates);
    buildProjectSettings(job({ nozzle: '0.8', filament: filamentExport('polymaker/polylite-petg', '0.8', '#112233'), layerHeight: 0.3 }), templates);
    expect(JSON.stringify(templates)).toBe(before);
  });
});

describe('other printers', () => {
  const files = import.meta.glob<{ default: unknown }>('../src/printer/templates/*.json', { eager: true });

  it('have a template file each, with every filament the printer has a preset for', () => {
    for (const id of PRINTER_OPTIONS) {
      const file = files[`../src/printer/templates/${id}.json`];
      expect(file, id).toBeDefined();
      const printerTemplates = file.default as ProjectSettingsTemplates;
      const profile = printerProfile(id);
      try {
        setPrinter(id);
        for (const nozzle of NOZZLE_OPTIONS) {
          for (const [key, material] of Object.entries(profile.materials)) {
            const print = job({ nozzle, filament: filamentExport(key, nozzle, null), layerHeight: profile.nozzles[nozzle].layerHeight });
            if (material.presets[nozzle] === undefined) {
              expect(() => buildProjectSettings(print, printerTemplates)).toThrow(UnsupportedCombinationError);
              continue;
            }
            const config = buildProjectSettings(print, printerTemplates);
            expect(config.printer_model).toBe(profile.name);
            expect(config.printer_settings_id).toBe(profile.nozzles[nozzle].machinePreset);
            expect(config.filament_settings_id).toEqual([material.presets[nozzle]]);
          }
          for (const [base, generic] of Object.entries(profile.generics)) {
            const diff = printerTemplates.materials[nozzle][`generic:${base}`];
            expect(diff !== undefined, `${id} ${nozzle} ${base}`).toBe(generic.presets[nozzle] !== undefined);
          }
        }
      } finally {
        setPrinter('p2s');
      }
    }
  });
});

describe('3MF file', () => {
  it('contains the project structure Bambu Studio expects', async () => {
    const { mesh } = generateBox({ ...DEFAULT_BOX_PARAMS });
    const parts = [{ name: 'testi <1>', mesh }];
    const files = unzip(await encodeBambu3mf(parts, job({ buildWidth: 256, buildDepth: 200 }), templates, 'projekti'));
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      '3D/3dmodel.model',
      '3D/_rels/3dmodel.model.rels',
      '3D/Objects/object_1.model',
      'Metadata/project_settings.config',
      'Metadata/model_settings.config',
    ]);

    const object = text(files.get('3D/Objects/object_1.model'));
    expect(object.match(/<vertex /g)?.length).toBe(mesh.positions.length / 3);
    expect(object.match(/<triangle /g)?.length).toBe(mesh.indices.length / 3);

    // The layout's origin is placed at the centre of the plate.
    const root = text(files.get('3D/3dmodel.model'));
    expect(root).toContain('<metadata name="BambuStudio:3mfVersion">1</metadata>');
    expect(root).toContain('transform="1 0 0 0 1 0 0 0 1 128 100 0"');
    expect(root).toContain('<metadata name="Title">projekti</metadata>');

    const settings = JSON.parse(text(files.get('Metadata/project_settings.config')));
    expect(settings).toEqual(buildProjectSettings(job(), templates));
    const model = text(files.get('Metadata/model_settings.config'));
    expect(model).toContain(`face_count="${mesh.indices.length / 3}"`);
    expect(model).toContain('value="testi &lt;1&gt;"');
  });

  it('writes the body and the lid as two separate objects', async () => {
    const { pieces } = generateBox({ ...DEFAULT_BOX_PARAMS });
    const parts = pieces.map((piece) => ({ name: piece.id, mesh: piece.mesh }));
    const files = unzip(await encodeBambu3mf(parts, job(), templates, 'kotelo'));
    expect([...files.keys()].filter((name) => name.startsWith('3D/Objects/'))).toEqual([
      '3D/Objects/object_1.model',
      '3D/Objects/object_2.model',
    ]);

    // Mesh ids are odd, the objects that wrap them even, as Bambu Studio numbers them.
    expect(text(files.get('3D/Objects/object_1.model'))).toContain('<object id="1" ');
    expect(text(files.get('3D/Objects/object_2.model'))).toContain('<object id="3" ');
    const root = text(files.get('3D/3dmodel.model'));
    expect(root.match(/<object id="(\d+)"/g)).toEqual(['<object id="2"', '<object id="4"']);
    expect(root.match(/<item objectid="(\d+)"/g)).toEqual(['<item objectid="2"', '<item objectid="4"']);
    expect(root).toContain('p:path="/3D/Objects/object_2.model" objectid="3"');

    const rels = text(files.get('3D/_rels/3dmodel.model.rels'));
    expect(rels.match(/<Relationship /g)?.length).toBe(2);
    const model = text(files.get('Metadata/model_settings.config'));
    expect(model.match(/<model_instance>/g)?.length).toBe(2);
    expect(model).toContain('<metadata key="name" value="body"/>');
    expect(model).toContain('<metadata key="name" value="lid"/>');
  });

  it('centres each mesh and moves it back with the component transform', async () => {
    const { pieces } = generateBox({ ...DEFAULT_BOX_PARAMS });
    const lid = pieces[1].mesh;
    const files = unzip(await encodeBambu3mf([{ name: 'lid', mesh: lid }], job(), templates, 'kansi'));
    const coords = [...text(files.get('3D/Objects/object_1.model')).matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)];
    const axis = (k: number): number[] => coords.map((m) => Number(m[k + 1]));
    for (const k of [0, 1, 2]) {
      const values = axis(k);
      expect(Math.min(...values) + Math.max(...values)).toBeCloseTo(0, 4);
    }
    // Original position = centred vertex + component translation.
    const transform = text(files.get('3D/3dmodel.model')).match(/<component [^>]*transform="([^"]+)"/)?.[1];
    const shift = transform?.split(' ').slice(9).map(Number) ?? [];
    expect(axis(0)[0] + shift[0]).toBeCloseTo(lid.positions[0], 4);
    expect(axis(2)[0] + shift[2]).toBeCloseTo(lid.positions[2], 4);
  });

  it('refuses a material without a preset for the nozzle', async () => {
    const { mesh } = generateBox({ ...DEFAULT_BOX_PARAMS });
    await expect(
      encodeBambu3mf([{ name: 'x', mesh }], job({ nozzle: '0.2', filament: filamentExport('plaCF', '0.2', null) }), templates, 'x'),
    ).rejects.toThrow(UnsupportedCombinationError);
  });
});
