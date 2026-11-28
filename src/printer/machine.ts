// Things that describe the owner's printer and rarely change: the model, the nozzle
// fitted, the plate and the build volume. Kept in the browser, not in design files.

import { DEFAULT_PRINTER, isPrinterId, printerProfile, type PrinterId } from './printers';
import type { Nozzle } from './types';

export const MACHINE_STORAGE_KEY = 'vase-generator:machine';

export const NOZZLE_OPTIONS: readonly Nozzle[] = ['0.2', '0.4', '0.6', '0.8'];

/**
 * Build plates, by the names Bambu Studio uses for them in a project. Not every
 * printer supports the plain Cool Plate, so it is not offered.
 */
export const PLATE_OPTIONS = ['Textured PEI Plate', 'High Temp Plate', 'Engineering Plate', 'Supertack Plate'] as const;
export type Plate = (typeof PLATE_OPTIONS)[number];

/** Allowed range of each build volume dimension, mm. */
export const BUILD_SIZE_RANGE = { min: 100, max: 500 } as const;

export interface MachineSettings {
  /** The printer model; decides the presets of exported projects. */
  printer: PrinterId;
  nozzle: Nozzle;
  /** The plate the owner prints on; preselected in exported 3MF projects. */
  plate: Plate;
  buildWidth: number;
  buildDepth: number;
  buildHeight: number;
}

/** The build volume of a printer model, as whole millimetres. */
export function buildVolumeOf(printer: PrinterId): Pick<MachineSettings, 'buildWidth' | 'buildDepth' | 'buildHeight'> {
  const profile = printerProfile(printer);
  return {
    buildWidth: Math.round(profile.buildWidth),
    buildDepth: Math.round(profile.buildDepth),
    buildHeight: Math.round(profile.buildHeight),
  };
}

export const DEFAULT_MACHINE: Readonly<MachineSettings> = Object.freeze({
  printer: DEFAULT_PRINTER,
  nozzle: '0.4',
  // The plate the printers come with.
  plate: 'Textured PEI Plate',
  ...buildVolumeOf(DEFAULT_PRINTER),
});

/** The part of the Web Storage API this module needs; lets tests pass a fake. */
export interface MachineStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function validSize(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(BUILD_SIZE_RANGE.max, Math.max(BUILD_SIZE_RANGE.min, value)));
}

/** Returns complete, in-range settings; anything missing or unusable falls back to the default. */
export function validateMachine(input: Partial<Record<keyof MachineSettings, unknown>>): MachineSettings {
  const nozzle = NOZZLE_OPTIONS.find((option) => option === input.nozzle) ?? DEFAULT_MACHINE.nozzle;
  // Settings saved before other printers were offered are a P2S.
  const printer = isPrinterId(input.printer) ? input.printer : DEFAULT_PRINTER;
  const volume = buildVolumeOf(printer);
  return {
    printer,
    nozzle,
    plate: PLATE_OPTIONS.find((option) => option === input.plate) ?? DEFAULT_MACHINE.plate,
    buildWidth: validSize(input.buildWidth, volume.buildWidth),
    buildDepth: validSize(input.buildDepth, volume.buildDepth),
    buildHeight: validSize(input.buildHeight, volume.buildHeight),
  };
}

export function loadMachine(storage: MachineStorage): MachineSettings {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(MACHINE_STORAGE_KEY) ?? '{}');
    return validateMachine(typeof parsed === 'object' && parsed !== null ? parsed : {});
  } catch {
    return { ...DEFAULT_MACHINE };
  }
}

export function saveMachine(storage: MachineStorage, machine: MachineSettings): void {
  try {
    storage.setItem(MACHINE_STORAGE_KEY, JSON.stringify(machine));
  } catch {
    // Storage may be unavailable (private mode, quota); settings then last for this visit only.
  }
}
