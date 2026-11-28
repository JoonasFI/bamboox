// The printers the app knows, from the data generated out of the Bambu Studio
// profiles, and which one is in use. Everything that depends on the printer (nozzle
// presets, which filaments it has presets for, their flow limits) follows the
// printer chosen here.

import { PRINTER_DATA, PRINTER_IDS } from './printerData';
import type { Nozzle, NozzleProfile, PrinterProfile, ProcessPreset } from './types';

export type PrinterId = (typeof PRINTER_IDS)[number];
export const PRINTER_OPTIONS: readonly PrinterId[] = PRINTER_IDS;
export const DEFAULT_PRINTER: PrinterId = PRINTER_IDS[0];

export function isPrinterId(value: unknown): value is PrinterId {
  return PRINTER_IDS.some((id) => id === value);
}

/** The profile of any printer, whether or not it is the one in use. */
export function printerProfile(id: PrinterId): PrinterProfile {
  return PRINTER_DATA.printers[id];
}

let current: PrinterId = DEFAULT_PRINTER;
const listeners: (() => void)[] = [];

// Live bindings: importers always see the printer in use.
export let PRINTER: PrinterProfile = printerProfile(current);
export let NOZZLES: Readonly<Record<Nozzle, NozzleProfile>> = PRINTER.nozzles;

export function currentPrinter(): PrinterId {
  return current;
}

/** Switches the printer in use. Modules that derive data from it are told. */
export function setPrinter(id: PrinterId): void {
  if (id === current) return;
  current = id;
  PRINTER = printerProfile(id);
  NOZZLES = PRINTER.nozzles;
  for (const listener of listeners) listener();
}

/** Calls `listener` whenever the printer in use changes. */
export function onPrinterChange(listener: () => void): void {
  listeners.push(listener);
}

export type { NozzleProfile, ProcessPreset };

export function nozzleDiameter(nozzle: Nozzle): number {
  return Number(nozzle);
}

/** The system process preset whose layer height is closest to the requested one. */
export function nearestProcessPreset(nozzle: Nozzle, layerHeight: number): ProcessPreset {
  const profile = NOZZLES[nozzle];
  let best = profile.processPresets[0];
  for (const preset of profile.processPresets) {
    const better = Math.abs(preset.layerHeight - layerHeight) < Math.abs(best.layerHeight - layerHeight) - 1e-9;
    // On a tie prefer the nozzle's default preset.
    const tie = Math.abs(Math.abs(preset.layerHeight - layerHeight) - Math.abs(best.layerHeight - layerHeight)) <= 1e-9;
    if (better || (tie && preset.name === profile.defaultProcessPreset)) best = preset;
  }
  return best;
}
