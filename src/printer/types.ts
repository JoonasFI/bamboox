// Printer-related types shared by every tool.

export type Nozzle = '0.2' | '0.4' | '0.6' | '0.8';
/**
 * A filament's id, as stored in designs: one of Bambu's short ids ("plaBasic"), a
 * pack filament ("polymaker/polylite-pla") or an own one ("custom/oma-1"). See
 * printer/filaments.ts.
 */
export type Material = string;

export interface ProcessPreset {
  name: string;
  layerHeight: number;
}

/** One nozzle size of a printer, with the defaults of its standard process preset. */
export interface NozzleProfile {
  machinePreset: string;
  defaultProcessPreset: string;
  /** Default outer wall line width in mm. */
  lineWidth: number;
  /** Default layer height in mm. */
  layerHeight: number;
  bottomLayers: number;
  /** Speeds in mm/s. */
  wallSpeed: number;
  firstLayerSpeed: number;
  solidInfillSpeed: number;
  processPresets: readonly ProcessPreset[];
}

/** What a printer has for one filament: nozzles without a preset are absent. */
export interface FilamentOnPrinter {
  /** Maximum volumetric flow per nozzle, mm³/s. */
  maxFlow: Partial<Record<Nozzle, number>>;
  /** Bambu Studio filament preset name per nozzle. */
  presets: Partial<Record<Nozzle, string>>;
}

export interface PrinterProfile {
  /** The printer's name in Bambu Studio, e.g. "Bambu Lab P2S". */
  name: string;
  buildWidth: number;
  buildDepth: number;
  buildHeight: number;
  /** Time the printer spends preparing before a print, seconds. */
  prepareTimeS: number;
  nozzles: Record<Nozzle, NozzleProfile>;
  /** Bambu's own filaments this printer has presets for, by filament id. */
  materials: Record<string, FilamentOnPrinter>;
  /** The generic presets this printer has, by base. */
  generics: Record<string, FilamentOnPrinter>;
}

/** Facts about a filament that are the same on every printer. */
export interface FilamentFacts {
  label: string;
  /** Material family as Bambu Studio names it: PLA, PETG, … */
  type: string;
  /** g/cm³ */
  density: number;
  /** Layers faster than this are slowed down for cooling, in seconds. */
  minLayerTimeS: number;
}

export interface BambuFilamentFacts extends FilamentFacts {
  /** List price per kg from the profile. */
  pricePerKg: number;
  /** `alpha` is set for see-through colours: 1 would be opaque. */
  colors: { name: string; hex: string; alpha?: number }[];
}

export interface GenericFacts extends FilamentFacts {
  nozzleTempC: number;
  bedTempC: number;
}

/** Shape of the generated src/printer/printerData.ts. */
export interface PrinterDataFile {
  materials: Record<string, BambuFilamentFacts>;
  generics: Record<string, GenericFacts>;
  printers: Record<string, PrinterProfile>;
}
