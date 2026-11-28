// The filaments the app knows: Bambu's own (with full Bambu Studio presets), the
// packs of other brands in src/filaments/packs, and the user's own filaments.
//
// A pack filament or an own filament builds on one of Bambu Studio's generic presets
// ("Generic PLA", …) and changes only a few values; that is also how it is exported.

import { GENERIC_KEYS, PRINTER_DATA } from './printerData';
import { PRINTER, onPrinterChange } from './printers';
import type { Nozzle } from './types';

export interface FilamentColor {
  name: string;
  /** #RRGGBB */
  hex: string;
  /**
   * How opaque the colour is, from Bambu's own colour list: 0.5 for the translucent
   * colours, 0 for clear ones. Absent for an opaque colour.
   */
  alpha?: number;
}

/** Wall thickness at which a colour is as see-through as its alpha says, mm. */
const REFERENCE_WALL = 1.2;
/** The preview never shows a wall as clearer or as more solid than this, so the shape stays readable. */
const MIN_SHOWN_OPACITY = 0.18;
const MAX_SHOWN_OPACITY = 0.92;

/**
 * How opaque a wall of the given thickness looks in this colour: 1 for an opaque
 * colour. Light is absorbed by the same share in every further millimetre, so a
 * wall twice as thick lets through the square of what one lets through. The alpha
 * is Bambu's; taking it to describe a 1.2 mm wall is this app's estimate.
 */
export function wallOpacity(filament: Filament, color: FilamentColor | undefined, wall: number): number {
  const alpha = color?.alpha ?? (filament.opacity < 1 ? filament.opacity : undefined);
  if (alpha === undefined) return 1;
  // A perfectly clear colour still shows: its surfaces reflect.
  const base = Math.min(0.98, Math.max(0.12, alpha));
  const opacity = 1 - Math.pow(1 - base, wall / REFERENCE_WALL);
  return Math.min(MAX_SHOWN_OPACITY, Math.max(MIN_SHOWN_OPACITY, opacity));
}

/** The generic Bambu Studio preset a filament builds on. */
export type GenericBase = (typeof GENERIC_KEYS)[number];
export const GENERIC_BASES: readonly GenericBase[] = GENERIC_KEYS;

/** A generic preset's name and usual values: the starting point for an own filament. */
export function genericInfo(base: GenericBase): { label: string; density: number; nozzleTempC: number; bedTempC: number } {
  const g = PRINTER_DATA.generics[base];
  return { label: g.label.replace('Generic ', ''), density: g.density, nozzleTempC: g.nozzleTempC, bedTempC: g.bedTempC };
}

/** How shiny the printed surface looks; only used for the preview. */
export type Finish = 'glossy' | 'silk' | 'normal' | 'matte' | 'translucent';
export const FINISHES: readonly Finish[] = ['glossy', 'silk', 'normal', 'matte', 'translucent'];

const FINISH_ROUGHNESS: Record<Finish, number> = { silk: 0.25, glossy: 0.35, normal: 0.55, matte: 0.9, translucent: 0.25 };

/** How much of what is behind a translucent filament is hidden in the preview (1 = all of it). */
export const TRANSLUCENT_OPACITY = 0.5;

/** One filament as a pack file (or the user) describes it. Omitted values come from the base. */
export interface PackFilament {
  /** Unique within the pack: lower-case letters, digits and hyphens. */
  id: string;
  name: string;
  base: GenericBase;
  /** g/cm³ */
  density?: number;
  /** Price per kg. */
  pricePerKg: number;
  nozzleTempC?: number;
  bedTempC?: number;
  /** Maximum volumetric flow on a 0.4 mm nozzle, mm³/s. */
  maxFlow?: number;
  finish?: Finish;
  colors: FilamentColor[];
}

/** A pack file: one manufacturer's filaments. */
export interface FilamentPack {
  id: string;
  vendor: string;
  note?: string;
  filaments: PackFilament[];
}

/** Values written over the generic preset when a filament is exported. */
export interface FilamentOverrides {
  vendor: string;
  density: number;
  pricePerKg: number;
  nozzleTempC: number | null;
  bedTempC: number | null;
  /** Whether the pack gave its own flow limit; the value per nozzle is in `maxFlow`. */
  ownFlow: boolean;
}

/** A filament ready for use, whatever its origin. */
export interface Filament {
  /** Stored in designs. Bambu's keep their short ids; others are "<pack>/<id>". */
  id: string;
  packId: string;
  vendor: string;
  /** Full name, e.g. "Polymaker PolyLite PLA". */
  label: string;
  /** Material family as Bambu Studio names it: PLA, PETG, … */
  type: string;
  density: number;
  pricePerKg: number;
  /** Layers faster than this are slowed down for cooling, in seconds. */
  minLayerTimeS: number;
  /** Preview only: 0 glossy … 1 matte. */
  roughness: number;
  /** Preview only: 1 for an opaque filament, less for one that lets light through. */
  opacity: number;
  colors: readonly FilamentColor[];
  /** Maximum volumetric flow per nozzle, mm³/s; nozzles without a preset are absent. */
  maxFlow: Readonly<Partial<Record<Nozzle, number>>>;
  /** Key of the settings template the export starts from. */
  template: string;
  /** Null for Bambu's own filaments, which use their preset unchanged. */
  overrides: FilamentOverrides | null;
}

export const BAMBU_PACK_ID = 'bambu';
export const CUSTOM_PACK_ID = 'custom';


/** Surface finish of Bambu's filaments where the name does not tell it, for the preview. */
const BAMBU_ROUGHNESS: Partial<Record<string, number>> = {
  plaWood: 0.92,
  plaPure: 0.5,
  plaMarble: 0.85,
};

/** Surface finish guessed from a filament's name: fibre-filled and matte ones scatter light, silk shines. */
function roughnessFromName(label: string): number {
  if (/silk|metal|galaxy|sparkle/i.test(label)) return 0.25;
  if (/translucent|glow|\bPETG (Basic|HF)\b|\bPC\b/i.test(label)) return 0.35;
  if (/matte|-CF|-GF|aero|wood/i.test(label)) return 0.9;
  return 0.55;
}

/** The Bambu filaments that are ticked until the user chooses otherwise. */
export const DEFAULT_ENABLED: readonly string[] = ['plaBasic', 'plaCF', 'plaSilkPlus', 'plaWood', 'plaPure', 'petgMatte'];

/** Bambu's own filaments as the printer in use has them; one without a preset there has no flow limits. */
function bambuFilaments(): Filament[] {
  return Object.entries(PRINTER_DATA.materials).map(([key, m]) => ({
    id: key,
    packId: BAMBU_PACK_ID,
    vendor: 'Bambu Lab',
    label: m.label,
    type: m.type,
    density: m.density,
    pricePerKg: m.pricePerKg,
    minLayerTimeS: m.minLayerTimeS,
    roughness: BAMBU_ROUGHNESS[key] ?? roughnessFromName(m.label),
    opacity: /translucent/i.test(m.label) ? TRANSLUCENT_OPACITY : 1,
    colors: m.colors,
    maxFlow: PRINTER.materials[key]?.maxFlow ?? {},
    template: key,
    overrides: null,
  }));
}

/** Turns a pack's description of a filament into a usable one. */
export function fromPack(packId: string, vendor: string, f: PackFilament): Filament {
  const base = PRINTER_DATA.generics[f.base];
  // A printer without this generic preset cannot print the filament at all.
  const flows: Partial<Record<Nozzle, number>> = PRINTER.generics[f.base]?.maxFlow ?? {};
  // The pack's limit is for a 0.4 mm nozzle; other nozzles keep the base's proportions.
  const scale = f.maxFlow !== undefined && flows['0.4'] ? f.maxFlow / flows['0.4'] : 1;
  const maxFlow: Partial<Record<Nozzle, number>> = {};
  for (const [nozzle, flow] of Object.entries(flows) as [Nozzle, number][]) {
    maxFlow[nozzle] = Math.round(flow * scale * 100) / 100;
  }
  const density = f.density ?? base.density;
  return {
    id: `${packId}/${f.id}`,
    packId,
    vendor,
    label: vendor ? `${vendor} ${f.name}` : f.name,
    type: base.type,
    density,
    pricePerKg: f.pricePerKg,
    minLayerTimeS: base.minLayerTimeS,
    roughness: FINISH_ROUGHNESS[f.finish ?? 'normal'],
    opacity: f.finish === 'translucent' ? TRANSLUCENT_OPACITY : 1,
    colors: f.colors,
    maxFlow,
    template: `generic:${f.base}`,
    overrides: {
      vendor: vendor || 'Generic',
      density,
      pricePerKg: f.pricePerKg,
      nozzleTempC: f.nozzleTempC ?? null,
      bedTempC: f.bedTempC ?? null,
      ownFlow: f.maxFlow !== undefined,
    },
  };
}

// ---------- Reading pack files ----------

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const optional = (value: unknown, min: number, max: number): boolean => value === undefined || inRange(value, min, max);

/**
 * Checks one filament description. Returns the cleaned filament, or a message
 * saying what is wrong with it.
 */
export function parsePackFilament(raw: unknown): PackFilament | string {
  if (typeof raw !== 'object' || raw === null) return 'filament is not an object';
  const f = raw as Record<string, unknown>;
  if (typeof f.id !== 'string' || !ID_PATTERN.test(f.id)) return 'id must be lower-case letters, digits and hyphens';
  const where = `filament "${f.id}"`;
  if (typeof f.name !== 'string' || f.name.trim() === '' || f.name.length > 60) return `${where}: name is missing or too long`;
  if (!GENERIC_BASES.includes(f.base as GenericBase)) return `${where}: base must be one of ${GENERIC_BASES.join(', ')}`;
  if (!inRange(f.pricePerKg, 0, 500)) return `${where}: pricePerKg must be 0–500`;
  if (!optional(f.density, 0.8, 2)) return `${where}: density must be 0.8–2 g/cm³`;
  if (!optional(f.nozzleTempC, 150, 350)) return `${where}: nozzleTempC must be 150–350`;
  if (!optional(f.bedTempC, 0, 130)) return `${where}: bedTempC must be 0–130`;
  if (!optional(f.maxFlow, 0.5, 60)) return `${where}: maxFlow must be 0.5–60 mm³/s`;
  if (f.finish !== undefined && !FINISHES.includes(f.finish as Finish)) return `${where}: finish must be one of ${FINISHES.join(', ')}`;
  if (!Array.isArray(f.colors) || f.colors.length === 0) return `${where}: at least one colour is needed`;
  const colors: FilamentColor[] = [];
  for (const c of f.colors as unknown[]) {
    const { name, hex } = (c ?? {}) as { name?: unknown; hex?: unknown };
    if (typeof name !== 'string' || name.trim() === '' || typeof hex !== 'string' || !HEX_PATTERN.test(hex)) {
      return `${where}: every colour needs a name and a #RRGGBB value`;
    }
    if (colors.some((other) => other.name === name.trim())) return `${where}: colour "${name}" is listed twice`;
    colors.push({ name: name.trim(), hex: hex.toUpperCase() });
  }
  return {
    id: f.id,
    name: f.name.trim(),
    base: f.base as GenericBase,
    pricePerKg: f.pricePerKg,
    density: f.density as number | undefined,
    nozzleTempC: f.nozzleTempC as number | undefined,
    bedTempC: f.bedTempC as number | undefined,
    maxFlow: f.maxFlow as number | undefined,
    finish: f.finish as Finish | undefined,
    colors,
  };
}

/** Checks a whole pack file. Returns the pack, or a message saying what is wrong. */
export function parsePack(raw: unknown): FilamentPack | string {
  if (typeof raw !== 'object' || raw === null) return 'pack is not an object';
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || !ID_PATTERN.test(p.id)) return 'pack id must be lower-case letters, digits and hyphens';
  if (p.id === BAMBU_PACK_ID || p.id === CUSTOM_PACK_ID) return `pack id "${p.id}" is reserved`;
  if (typeof p.vendor !== 'string' || p.vendor.trim() === '') return 'vendor is missing';
  if (!Array.isArray(p.filaments) || p.filaments.length === 0) return 'pack has no filaments';
  const filaments: PackFilament[] = [];
  for (const raw of p.filaments as unknown[]) {
    const filament = parsePackFilament(raw);
    if (typeof filament === 'string') return filament;
    if (filaments.some((other) => other.id === filament.id)) return `filament id "${filament.id}" is used twice`;
    filaments.push(filament);
  }
  return { id: p.id, vendor: p.vendor.trim(), note: typeof p.note === 'string' ? p.note : undefined, filaments };
}

// ---------- The registry ----------

export interface PackInfo {
  id: string;
  vendor: string;
  filaments: readonly Filament[];
}

/** Every pack file in src/filaments/packs; a file that does not pass the check is left out. */
function readPackFiles(): FilamentPack[] {
  const files = import.meta.glob<{ default: unknown }>('../filaments/packs/*.json', { eager: true });
  const packs: FilamentPack[] = [];
  for (const path of Object.keys(files).sort()) {
    const pack = parsePack(files[path].default);
    if (typeof pack === 'string') console.error(`Filament pack ${path}: ${pack}`);
    else packs.push(pack);
  }
  return packs;
}

const PACK_FILES = readPackFiles();

/**
 * Whether the packs of other manufacturers are shown. For now the app is aimed at
 * Bambu users only, so they are hidden: their filaments stay known (a design that
 * uses one still opens) but are not listed in the settings or offered in the panel.
 */
export const SHOW_OTHER_VENDORS = false;

/**
 * The packs shipped with the app, as the printer in use has them: Bambu's first,
 * then the others by file name. Live bindings, rebuilt when the printer changes.
 */
export let PACKS: readonly PackInfo[] = [];
/** The packs listed in the settings. */
export let VISIBLE_PACKS: readonly PackInfo[] = [];

/** The filament every design falls back on. */
export const DEFAULT_FILAMENT_ID = 'plaBasic';

let customDefinitions: readonly PackFilament[] = [];
let customFilaments: Filament[] = [];
let byId = new Map<string, Filament>();

/** Builds every filament for the printer in use. */
function rebuild(): void {
  PACKS = [
    { id: BAMBU_PACK_ID, vendor: 'Bambu Lab', filaments: bambuFilaments() },
    ...PACK_FILES.map((pack) => ({
      id: pack.id,
      vendor: pack.vendor,
      filaments: pack.filaments.map((f) => fromPack(pack.id, pack.vendor, f)),
    })),
  ];
  VISIBLE_PACKS = SHOW_OTHER_VENDORS ? PACKS : PACKS.filter((pack) => pack.id === BAMBU_PACK_ID);
  customFilaments = customDefinitions.map((f) => fromPack(CUSTOM_PACK_ID, '', f));
  byId = new Map();
  for (const pack of PACKS) for (const filament of pack.filaments) byId.set(filament.id, filament);
  for (const filament of customFilaments) byId.set(filament.id, filament);
}
rebuild();
onPrinterChange(rebuild);

/** Replaces the user's own filaments. They become known under "custom/<id>". */
export function setCustomFilaments(filaments: readonly PackFilament[]): void {
  customDefinitions = filaments;
  rebuild();
}

export function customFilamentList(): readonly Filament[] {
  return customFilaments;
}

/** Every filament id a design may use, whether or not its pack is switched on. */
export function filamentIds(): string[] {
  return [...byId.keys()];
}

export function findFilament(id: string): Filament | undefined {
  return byId.get(id);
}

/** The filament with this id, or the default one if it is not known (any more). */
export function getFilament(id: string): Filament {
  return byId.get(id) ?? (byId.get(DEFAULT_FILAMENT_ID) as Filament);
}

/** Whether Bambu Studio has a preset to build on for this filament and nozzle. */
export function supportsNozzle(id: string, nozzle: Nozzle): boolean {
  return getFilament(id).maxFlow[nozzle] !== undefined;
}

/**
 * Maximum volumetric flow in mm³/s. For an unsupported nozzle the lowest known
 * value is used, so estimates stay conservative instead of failing.
 */
export function maxFlow(id: string, nozzle: Nozzle): number {
  const flows = getFilament(id).maxFlow;
  const known = Object.values(flows) as number[];
  // A filament the printer has no preset for at all: a cautious guess.
  return flows[nozzle] ?? (known.length > 0 ? Math.min(...known) : FALLBACK_FLOW);
}

/** What the 3MF export needs to know about a filament on the given nozzle. */
export function filamentExport(
  id: string,
  nozzle: Nozzle,
  color: string | null,
): { template: string; overrides: ExportOverrides | null; color: string | null } {
  const filament = getFilament(id);
  const o = filament.overrides;
  return {
    template: filament.template,
    overrides: o && {
      vendor: o.vendor,
      density: o.density,
      pricePerKg: o.pricePerKg,
      nozzleTempC: o.nozzleTempC,
      bedTempC: o.bedTempC,
      maxFlow: o.ownFlow ? (filament.maxFlow[nozzle] ?? null) : null,
    },
    color,
  };
}

interface ExportOverrides {
  vendor: string;
  density: number;
  pricePerKg: number;
  nozzleTempC: number | null;
  bedTempC: number | null;
  maxFlow: number | null;
}

/** Whether the printer in use has a preset for the filament on any nozzle. */
export function onPrinter(filament: Filament): boolean {
  return Object.keys(filament.maxFlow).length > 0;
}

/** Flow limit assumed for a filament the printer in use has no preset for, mm³/s. */
const FALLBACK_FLOW = 10;

/**
 * The filaments to offer: the ticked ones of the visible packs that the printer in
 * use can print, in pack order, then the user's own.
 */
export function offeredFilaments(enabledIds: readonly string[]): Filament[] {
  const enabled = new Set(enabledIds);
  const offered = VISIBLE_PACKS.flatMap((pack) =>
    pack.filaments.filter((filament) => enabled.has(filament.id) && onPrinter(filament)),
  );
  return [...offered, ...customFilaments];
}
