// Bambu Studio project export (.3mf): the mesh plus a full project_settings.config,
// so the file opens with printer, filament and layer height already in place.
//
// The file layout mirrors a project written by Bambu Studio itself. The settings
// start from templates that Bambu Studio's command line generated from the system
// presets (scripts/gen-3mf-settings.py); only a handful of keys are overridden.

import type { MeshData } from '../geometry/mesh';
import type { Nozzle } from '../printer/types';
import { createZip, type ZipEntry } from './zip';

type ConfigValue = string | string[];
type Config = Record<string, ConfigValue>;
type ConfigDiff = Record<string, ConfigValue | null>;

/** Shape of a file in src/printer/templates: the settings templates of one printer. */
export interface ProjectSettingsTemplates {
  version: string;
  base: Config;
  nozzles: Record<Nozzle, ConfigDiff>;
  /**
   * Filament settings by template key: Bambu's own filaments by their id and the
   * generic presets as "generic:<base>". Combinations without a preset are absent.
   */
  materials: Record<Nozzle, Partial<Record<string, ConfigDiff>>>;
}

/** What the export needs to know about the filament. */
export interface FilamentExport {
  /** Key of the settings template to start from. */
  template: string;
  /**
   * Values written over a generic preset for a filament of another brand; null to
   * use the template as it is.
   */
  overrides: {
    vendor: string;
    /** g/cm³ */
    density: number;
    pricePerKg: number;
    nozzleTempC: number | null;
    bedTempC: number | null;
    /** Maximum volumetric flow on the job's nozzle, mm³/s. */
    maxFlow: number | null;
  } | null;
  /** Colour shown in Bambu Studio, #RRGGBB; null keeps the preset's colour. */
  color: string | null;
}

/** What the project settings need to know about a print. */
export interface PrintJob {
  nozzle: Nozzle;
  filament: FilamentExport;
  layerHeight: number;
  /** Build plate preselected in the project, by Bambu Studio's name for it. */
  plate: string;
  /** Outer wall speed in mm/s, or null to keep the preset's speed. */
  outerWallSpeed: number | null;
  /** Fuzzy skin on outer walls: thickness and point distance in mm, or null for a smooth surface. */
  fuzzySkin: { thickness: number; pointDistance: number } | null;
  buildWidth: number;
  buildDepth: number;
}

/** Thrown when Bambu Studio has no preset for the material on the chosen nozzle. */
export class UnsupportedCombinationError extends Error {
  constructor(template: string, nozzle: Nozzle) {
    super(`No Bambu Studio preset for ${template} on a ${nozzle} mm nozzle`);
    this.name = 'UnsupportedCombinationError';
  }
}

function applyDiff(config: Config, diff: ConfigDiff): void {
  for (const [key, value] of Object.entries(diff)) {
    if (value === null) delete config[key];
    else config[key] = value;
  }
}

/** Formats a number the way the config stores it: plain decimal, no trailing zeros. */
function num(value: number): string {
  return String(Number(value.toFixed(4)));
}

/** Process settings this app controls; everything else comes from the system preset. */
export function processOverrides(job: PrintJob): Record<string, string> {
  const layer = num(job.layerHeight);
  const overrides: Record<string, string> = {
    layer_height: layer,
    initial_layer_print_height: layer,
    // Where each layer's outer wall starts and ends shows as a thin line up the
    // wall. The preset lines it up on a corner, but a rounded corner does not hide
    // it; at the back it is in the same place on every piece and out of sight.
    seam_position: 'back',
  };
  if (job.outerWallSpeed !== null) overrides.outer_wall_speed = num(job.outerWallSpeed);
  if (job.fuzzySkin) {
    // 'external' roughens only the outermost wall of each part: the inside of the
    // box and the inside of the lid's skirt stay smooth.
    overrides.fuzzy_skin = 'external';
    overrides.fuzzy_skin_thickness = num(job.fuzzySkin.thickness);
    overrides.fuzzy_skin_point_distance = num(job.fuzzySkin.pointDistance);
    overrides.fuzzy_skin_first_layer = '0';
  }
  return overrides;
}

/**
 * The bed temperature settings a filament's own bed temperature applies to: the
 * textured and the smooth PEI plate. The other plates run cooler (or are not
 * supported at all for some materials) and keep the generic preset's values.
 */
const PLATE_TEMP_KEYS = ['hot_plate_temp', 'textured_plate_temp'];

/** Filament settings a pack or the user's own filament changes in the generic preset. */
export function filamentOverrides(filament: FilamentExport): Record<string, string> {
  const o = filament.overrides;
  if (!o) return {};
  const values: Record<string, string> = {
    filament_vendor: o.vendor,
    filament_density: num(o.density),
    filament_cost: num(o.pricePerKg),
  };
  if (o.nozzleTempC !== null) {
    values.nozzle_temperature = num(o.nozzleTempC);
    values.nozzle_temperature_initial_layer = num(o.nozzleTempC);
  }
  if (o.bedTempC !== null) {
    for (const key of PLATE_TEMP_KEYS) {
      values[key] = num(o.bedTempC);
      values[`${key}_initial_layer`] = num(o.bedTempC);
    }
  }
  if (o.maxFlow !== null) values.filament_max_volumetric_speed = num(o.maxFlow);
  return values;
}

/** Full project settings for the given print job. */
export function buildProjectSettings(p: PrintJob, templates: ProjectSettingsTemplates): Config {
  const config: Config = structuredClone(templates.base);
  const materialDiff = templates.materials[p.nozzle][p.filament.template];
  if (!materialDiff) throw new UnsupportedCombinationError(p.filament.template, p.nozzle);
  applyDiff(config, templates.nozzles[p.nozzle]);
  applyDiff(config, materialDiff);

  /** Sets the keys and returns those whose value changed. */
  const override = (values: Record<string, string>): string[] => {
    const changed: string[] = [];
    for (const [key, value] of Object.entries(values)) {
      // Some settings hold one value per extruder variant; set every entry.
      const current = config[key];
      const next: ConfigValue = Array.isArray(current) ? current.map(() => value) : value;
      if (JSON.stringify(current) !== JSON.stringify(next)) changed.push(key);
      config[key] = next;
    }
    return changed.sort();
  };
  const changed = override(processOverrides(p));
  const filamentChanged = override(filamentOverrides(p.filament));
  config.curr_bed_type = p.plate;
  if (p.filament.color) config.filament_colour = [p.filament.color];

  // Slot 0 lists the process settings that differ from the system preset, so
  // Bambu Studio shows the preset as modified instead of silently changed.
  const different = Array.isArray(config.different_settings_to_system)
    ? [...config.different_settings_to_system]
    : ['', '', ''];
  different[0] = changed.join(';');
  // Slot 1 does the same for the filament preset.
  if (filamentChanged.length > 0) different[1] = filamentChanged.join(';');
  config.different_settings_to_system = different;
  return config;
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';
const MODEL_NAMESPACES =
  'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" ' +
  'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" ' +
  'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';

/** One printable object of the project, e.g. the box body or its lid. */
export interface ModelPart {
  name: string;
  mesh: MeshData;
}

type Vec3 = readonly [number, number, number];

/** Path of part k's mesh file inside the package (k counts from 0). */
function objectPath(k: number): string {
  return `3D/Objects/object_${k + 1}.model`;
}

// Bambu Studio numbers objects in pairs: the mesh gets an odd id and the object
// that wraps it the following even one.
const meshId = (k: number): number => 2 * k + 1;
const wrapperId = (k: number): number => 2 * k + 2;

/** Centre of the mesh's bounding box. */
function meshCenter(mesh: MeshData): Vec3 {
  const p = mesh.positions;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < p.length; v += 3) {
    for (let a = 0; a < 3; a++) {
      if (p[v + a] < min[a]) min[a] = p[v + a];
      if (p[v + a] > max[a]) max[a] = p[v + a];
    }
  }
  return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
}
const CHUNK = 4096;

function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let o = 0;
  for (const chunk of chunks) {
    out.set(chunk, o);
    o += chunk.length;
  }
  return out;
}

/** A UUID in Bambu Studio's style: a four-digit hex counter followed by a fixed tail. */
function uuid(counter: number, tail: string): string {
  return counter.toString(16).padStart(4, '0') + tail;
}

/** Shortest decimal that round-trips a float32 coordinate. */
function coord(value: number): string {
  return String(Number(value.toPrecision(9)));
}

/**
 * A mesh as a 3MF object file, encoded in chunks to keep string sizes bounded.
 * Vertices are written relative to `center`, as Bambu Studio stores them; the
 * object that wraps the mesh moves it back.
 */
export function meshObjectXml(mesh: MeshData, id = 1, center: Vec3 = [0, 0, 0]): Uint8Array {
  const { positions: p, indices } = mesh;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let buffer: string[] = [];
  const flush = (): void => {
    chunks.push(encoder.encode(buffer.join('')));
    buffer = [];
  };

  buffer.push(
    XML_HEADER,
    `<model unit="millimeter" xml:lang="en-US" ${MODEL_NAMESPACES}>\n`,
    ' <metadata name="BambuStudio:3mfVersion">1</metadata>\n',
    ' <resources>\n',
    `  <object id="${id}" p:UUID="${uuid(id, '0000-81cb-4c03-9d28-80fed5dfa1dc')}" type="model">\n`,
    '   <mesh>\n    <vertices>\n',
  );
  for (let v = 0; v < p.length; v += 3) {
    const x = coord(p[v] - center[0]);
    const y = coord(p[v + 1] - center[1]);
    const z = coord(p[v + 2] - center[2]);
    buffer.push(`     <vertex x="${x}" y="${y}" z="${z}"/>\n`);
    if (buffer.length >= CHUNK) flush();
  }
  buffer.push('    </vertices>\n    <triangles>\n');
  for (let t = 0; t < indices.length; t += 3) {
    buffer.push(`     <triangle v1="${indices[t]}" v2="${indices[t + 1]}" v3="${indices[t + 2]}"/>\n`);
    if (buffer.length >= CHUNK) flush();
  }
  buffer.push('    </triangles>\n   </mesh>\n  </object>\n </resources>\n <build/>\n</model>\n');
  flush();
  return concat(chunks);
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const CONTENT_TYPES =
  XML_HEADER +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
  ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
  ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n' +
  ' <Default Extension="png" ContentType="image/png"/>\n' +
  ' <Default Extension="gcode" ContentType="text/x.gcode"/>\n' +
  '</Types>\n';

const RELS =
  XML_HEADER +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
  ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n' +
  '</Relationships>\n';

function modelRelsXml(count: number): string {
  let out = XML_HEADER + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n';
  for (let k = 0; k < count; k++) {
    out += ` <Relationship Target="/${objectPath(k)}" Id="rel-${k + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n`;
  }
  return out + '</Relationships>\n';
}

/** Translation-only 3MF transform. */
const translate = (v: Vec3): string => `1 0 0 0 1 0 0 0 1 ${num(v[0])} ${num(v[1])} ${num(v[2])}`;

function rootModelXml(version: string, title: string, centers: readonly Vec3[], plateX: number, plateY: number): string {
  const meta = (name: string, value = ''): string => ` <metadata name="${name}">${escapeXml(value)}</metadata>\n`;
  let resources = '';
  let items = '';
  centers.forEach((center, k) => {
    resources +=
      `  <object id="${wrapperId(k)}" p:UUID="${uuid(k + 1, '-61cb-4c03-9d28-80fed5dfa1dc').padStart(36, '0')}" type="model">\n` +
      '   <components>\n' +
      `    <component p:path="/${objectPath(k)}" objectid="${meshId(k)}" p:UUID="${uuid(k + 1, '0000-b206-40ff-9872-83e8017abed1')}" transform="${translate(center)}"/>\n` +
      '   </components>\n' +
      '  </object>\n';
    // Every part keeps its place in the layout; the layout's origin goes to the plate's centre.
    items += `  <item objectid="${wrapperId(k)}" p:UUID="${uuid(wrapperId(k), '-b1ec-4553-aec9-835e5b724bb4').padStart(36, '0')}" transform="${translate([plateX, plateY, 0])}" printable="1"/>\n`;
  });
  return (
    XML_HEADER +
    `<model unit="millimeter" xml:lang="en-US" ${MODEL_NAMESPACES}>\n` +
    meta('Application', `BambuStudio-${version}`) +
    meta('BambuStudio:3mfVersion', '1') +
    meta('Title', title) +
    ' <resources>\n' +
    resources +
    ' </resources>\n' +
    ' <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">\n' +
    items +
    ' </build>\n' +
    '</model>\n'
  );
}

function modelSettingsXml(parts: readonly ModelPart[], centers: readonly Vec3[]): string {
  let objects = '';
  let instances = '';
  parts.forEach((part, k) => {
    const name = escapeXml(part.name);
    const faces = part.mesh.indices.length / 3;
    const c = centers[k];
    objects +=
      `  <object id="${wrapperId(k)}">\n` +
      `    <metadata key="name" value="${name}"/>\n` +
      '    <metadata key="extruder" value="1"/>\n' +
      `    <metadata face_count="${faces}"/>\n` +
      `    <part id="${meshId(k)}" subtype="normal_part">\n` +
      `      <metadata key="name" value="${name}"/>\n` +
      `      <metadata key="matrix" value="1 0 0 ${num(c[0])} 0 1 0 ${num(c[1])} 0 0 1 ${num(c[2])} 0 0 0 1"/>\n` +
      `      <mesh_stat face_count="${faces}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n` +
      '    </part>\n' +
      '  </object>\n';
    instances +=
      '    <model_instance>\n' +
      `      <metadata key="object_id" value="${wrapperId(k)}"/>\n` +
      '      <metadata key="instance_id" value="0"/>\n' +
      `      <metadata key="identify_id" value="${15 + k * 11}"/>\n` +
      '    </model_instance>\n';
  });
  return (
    XML_HEADER +
    '<config>\n' +
    objects +
    '  <plate>\n' +
    '    <metadata key="plater_id" value="1"/>\n' +
    '    <metadata key="plater_name" value=""/>\n' +
    '    <metadata key="locked" value="false"/>\n' +
    instances +
    '  </plate>\n' +
    '  <assemble>\n' +
    '  </assemble>\n' +
    '</config>\n'
  );
}

/**
 * Builds the complete .3mf file. Every part becomes its own object in Bambu
 * Studio, so parts can be moved, coloured or printed separately. `title` names
 * the project.
 */
export async function encodeBambu3mf(
  parts: readonly ModelPart[],
  job: PrintJob,
  templates: ProjectSettingsTemplates,
  title: string,
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const text = (entryName: string, content: string): ZipEntry => ({ name: entryName, data: encoder.encode(content) });
  const settings = buildProjectSettings(job, templates);
  const centers = parts.map((part) => meshCenter(part.mesh));

  return createZip([
    text('[Content_Types].xml', CONTENT_TYPES),
    text('_rels/.rels', RELS),
    text('3D/3dmodel.model', rootModelXml(templates.version, title, centers, job.buildWidth / 2, job.buildDepth / 2)),
    text('3D/_rels/3dmodel.model.rels', modelRelsXml(parts.length)),
    ...parts.map((part, k) => ({ name: objectPath(k), data: meshObjectXml(part.mesh, meshId(k), centers[k]) })),
    text('Metadata/project_settings.config', JSON.stringify(settings, null, 4)),
    text('Metadata/model_settings.config', modelSettingsXml(parts, centers)),
  ]);
}
