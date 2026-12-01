// The owner's own starting values for a new box. They replace the built-in defaults
// for everything except the size, and live in the browser, not in design files.

import { BOX_KEYS, DEFAULT_BOX_PARAMS, validateBoxParams, type BoxKey, type BoxParams } from './params';

export const BOX_DEFAULTS_STORAGE_KEY = 'vase-generator:box-defaults';

/**
 * Parameters that are a matter of the individual box, not of preference: a new box
 * always starts from the built-in size and lid height.
 */
const PER_BOX_KEYS: ReadonlySet<BoxKey> = new Set<BoxKey>([
  'innerWidth',
  'innerDepth',
  'innerHeight',
  'lidHeight',
  'lidText',
  'dividers',
  'dividerColumns',
  'dividerColumnSplits',
  'dividerRowSplits',
  'dividerRows',
  'dividerHeight',
]);

/** The parameters that can be saved as the owner's defaults. */
export const DEFAULTABLE_KEYS: readonly BoxKey[] = BOX_KEYS.filter((key) => !PER_BOX_KEYS.has(key));

export type BoxDefaults = Partial<BoxParams>;

/** The part of the Web Storage API this module needs; lets tests pass a fake. */
export interface DefaultsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Keeps only the defaultable parameters of a box, validated. */
export function defaultsFrom(params: Partial<Record<BoxKey, unknown>>): BoxDefaults {
  const valid = validateBoxParams(params).params;
  const out: Record<string, unknown> = {};
  for (const key of DEFAULTABLE_KEYS) {
    if (params[key] !== undefined) out[key] = valid[key];
  }
  return out as BoxDefaults;
}

export function loadBoxDefaults(storage: DefaultsStorage): BoxDefaults {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(BOX_DEFAULTS_STORAGE_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null ? defaultsFrom(parsed) : {};
  } catch {
    return {};
  }
}

export function saveBoxDefaults(storage: DefaultsStorage, defaults: BoxDefaults): void {
  try {
    if (Object.keys(defaults).length === 0) storage.removeItem(BOX_DEFAULTS_STORAGE_KEY);
    else storage.setItem(BOX_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // Storage may be unavailable (private mode, quota); defaults then last for this visit only.
  }
}

/** Parameters for a brand-new box: built-in values overridden by the owner's defaults. */
export function newBoxParams(defaults: BoxDefaults): BoxParams {
  return { ...DEFAULT_BOX_PARAMS, ...defaults };
}

/** The saved defaults that differ from the built-in ones, in parameter order. */
export function changedDefaults(defaults: BoxDefaults): BoxKey[] {
  return DEFAULTABLE_KEYS.filter((key) => defaults[key] !== undefined && defaults[key] !== DEFAULT_BOX_PARAMS[key]);
}
