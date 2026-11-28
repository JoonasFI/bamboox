// The owner's own purchase prices per filament. They override the list prices from
// the printer profile and are kept in the browser, not in design files.

import { findFilament, getFilament } from './filaments';
import type { Material } from './types';

export const PRICES_STORAGE_KEY = 'vase-generator:filament-prices';

/** Highest price accepted, per kg. */
export const MAX_PRICE = 500;

export type PriceOverrides = Record<Material, number | undefined>;

/** The part of the Web Storage API this module needs; lets tests pass a fake. */
export interface PriceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isValidPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_PRICE;
}

/** Reads the saved prices, dropping anything that is not a known filament with a sane price. */
export function loadPrices(storage: PriceStorage): PriceOverrides {
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage.getItem(PRICES_STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
  if (typeof parsed !== 'object' || parsed === null) return {};
  const prices: PriceOverrides = {};
  for (const [material, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (findFilament(material) && isValidPrice(value)) prices[material] = value;
  }
  return prices;
}

export function savePrices(storage: PriceStorage, prices: PriceOverrides): void {
  try {
    storage.setItem(PRICES_STORAGE_KEY, JSON.stringify(prices));
  } catch {
    // Storage may be unavailable (private mode, quota); prices then last for this visit only.
  }
}

/** The price to use for a filament: the owner's price if set, else the list price. */
export function priceOf(material: Material, prices: PriceOverrides): number {
  return prices[material] ?? getFilament(material).pricePerKg;
}

/**
 * Returns the prices with one filament changed. An invalid value, or one equal to
 * the list price, removes the override so the list price applies again.
 */
export function withPrice(prices: PriceOverrides, material: Material, value: number | null): PriceOverrides {
  const next = { ...prices };
  if (value === null || !isValidPrice(value) || value === getFilament(material).pricePerKg) delete next[material];
  else next[material] = Math.round(value * 100) / 100;
  return next;
}
