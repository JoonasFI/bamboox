// Which filaments are ticked for use, and the user's own filaments. Both are kept
// in the browser, not in design files.

import { BAMBU_PACK_ID, DEFAULT_ENABLED, PACKS, parsePackFilament, type PackFilament } from './filaments';

export const ENABLED_STORAGE_KEY = 'vase-generator:enabled-filaments';
/** An earlier version switched whole packs on and off; its choice is carried over once. */
export const PACKS_STORAGE_KEY = 'vase-generator:filament-packs';
export const CUSTOM_FILAMENTS_STORAGE_KEY = 'vase-generator:custom-filaments';

/** The part of the Web Storage API this module needs; lets tests pass a fake. */
export interface FilamentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function read(storage: FilamentStorage, key: string): unknown {
  try {
    return JSON.parse(storage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(storage: FilamentStorage, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode, quota); the choice then lasts for this visit only.
  }
}

/**
 * The ids of the ticked filaments, in pack order. Until the user chooses, these are
 * a handful of common Bambu filaments (or what an earlier version's pack switches said).
 */
export function loadEnabledFilaments(storage: FilamentStorage): string[] {
  const known = PACKS.flatMap((pack) => pack.filaments.map((filament) => filament.id));
  const stored = read(storage, ENABLED_STORAGE_KEY);
  if (Array.isArray(stored)) return known.filter((id) => stored.includes(id));
  const packs = read(storage, PACKS_STORAGE_KEY);
  if (!Array.isArray(packs)) return [...DEFAULT_ENABLED];
  const enabled = packs.includes(BAMBU_PACK_ID) ? [...DEFAULT_ENABLED] : [];
  for (const pack of PACKS) {
    if (pack.id !== BAMBU_PACK_ID && packs.includes(pack.id)) enabled.push(...pack.filaments.map((f) => f.id));
  }
  return known.filter((id) => enabled.includes(id));
}

export function saveEnabledFilaments(storage: FilamentStorage, ids: readonly string[]): void {
  write(storage, ENABLED_STORAGE_KEY, ids);
}

/** The user's own filaments; anything that does not pass the pack check is dropped. */
export function loadCustomFilaments(storage: FilamentStorage): PackFilament[] {
  const stored = read(storage, CUSTOM_FILAMENTS_STORAGE_KEY);
  if (!Array.isArray(stored)) return [];
  const filaments: PackFilament[] = [];
  for (const raw of stored as unknown[]) {
    const filament = parsePackFilament(raw);
    if (typeof filament !== 'string' && !filaments.some((other) => other.id === filament.id)) filaments.push(filament);
  }
  return filaments;
}

export function saveCustomFilaments(storage: FilamentStorage, filaments: readonly PackFilament[]): void {
  write(storage, CUSTOM_FILAMENTS_STORAGE_KEY, filaments);
}

/** An id for a new own filament that none of the others uses. */
export function newCustomId(existing: readonly PackFilament[]): string {
  for (let n = existing.length + 1; ; n++) {
    const id = `oma-${n}`;
    if (!existing.some((f) => f.id === id)) return id;
  }
}
